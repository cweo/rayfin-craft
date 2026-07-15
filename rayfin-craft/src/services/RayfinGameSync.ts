import { getRayfinClient } from './rayfinClient';
import type {
  GameSyncCallbacks,
  GameSyncIdentity,
  HistorySummary,
  IGameSync,
  RestorePose,
  WireBlockEvent,
  WorldStartInfo,
} from './gameSync';
import type { WorldKind } from '../game/worldDefs';

const POLL_INTERVAL_MS = 1000;
const HEARTBEAT_INTERVAL_MS = 1000;
const PRESENCE_WINDOW_MS = 8000;
/** Re-read a small overlap window to tolerate clock skew between writers. */
const CURSOR_OVERLAP_MS = 3000;

type RayfinDataClient = ReturnType<typeof getRayfinClient>['data'];

function asDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

/**
 * Production sync: the attached Fabric SQL database is the only backend.
 *
 * - World deltas: `BlockEvent` rows appended via the generated GraphQL API
 *   and polled with a `createdAt` cursor (+overlap, deduped by id).
 * - Presence/pose/XP: one `PlayerWorldState` row per (user, world),
 *   heartbeated ~1/s; "online" = rows seen in the last few seconds.
 * - Quest progress: `QuestProgress` rows, one per completed quest.
 * - Row-level security scopes all writes to the signed-in user.
 */
export class RayfinGameSync implements IGameSync {
  private callbacks: GameSyncCallbacks | null = null;
  private stateRowId: string | null = null;
  private xp = 0;
  private cursorMs = 0;
  private readonly seenEventIds = new Set<string>();
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private latestPose: {
    pos: { x: number; y: number; z: number };
    yaw: number;
    pitch: number;
  } | null = null;
  private polling = false;
  /** History is scoped to the current play session. */
  private sessionStartMs = Date.now();

  constructor(
    private readonly identity: GameSyncIdentity,
    private readonly worldId: string,
    private readonly worldKind: WorldKind,
    private readonly worldSeed: number
  ) {}

  private get data(): RayfinDataClient {
    return getRayfinClient().data;
  }

  private get stateKey(): string {
    return `${this.identity.userId}:${this.worldId}`;
  }

  async start(callbacks: GameSyncCallbacks): Promise<WorldStartInfo> {
    this.callbacks = callbacks;
    this.sessionStartMs = Date.now();

    await this.catchUp();
    const restore = await this.ensureStateRow();
    const completedQuestIds = await this.fetchCompletedQuests();

    this.pollTimer = setInterval(() => {
      if (document.hidden) return;
      void this.pollOnce();
    }, POLL_INTERVAL_MS);

    this.heartbeatTimer = setInterval(() => {
      if (document.hidden) return;
      void this.heartbeat();
    }, HEARTBEAT_INTERVAL_MS);

    return {
      seed: this.worldSeed,
      kind: this.worldKind,
      restore,
      completedQuestIds,
      xp: this.xp,
    };
  }

  stop(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.pollTimer = null;
    this.heartbeatTimer = null;
    this.callbacks = null;
  }

  pushBlockEvent(event: {
    x: number;
    y: number;
    z: number;
    blockType: string;
    action: 'place' | 'dig';
  }): void {
    void (async () => {
      try {
        const created = await this.data.BlockEvent.create({
          world_id: this.worldId,
          x: event.x,
          y: event.y,
          z: event.z,
          blockType: event.blockType,
          action: event.action,
          user_id: this.identity.userId,
          createdAt: new Date(),
        });
        if (created?.id) this.seenEventIds.add(created.id);
      } catch (err) {
        console.error('Failed to push block event:', err);
      }
    })();
  }

  updatePresence(
    pos: { x: number; y: number; z: number },
    yaw: number,
    pitch: number
  ): void {
    this.latestPose = { pos, yaw, pitch };
  }

  async completeQuest(questId: string, xpAwarded: number): Promise<number> {
    try {
      const key = `${this.stateKey}:${questId}`;
      // Upsert: after a "restart tour" reset the row still exists with
      // status 'active', and the unique key forbids a second create.
      const existing = await this.data.QuestProgress.select(['id', 'status'])
        .where({ key: { eq: key } })
        .first(1)
        .executePaginated();
      const row = existing.items?.[0];
      if (row) {
        if (row.status === 'done') return this.xp; // already counted
        await this.data.QuestProgress.update(
          { id: row.id },
          { status: 'done', completedAt: new Date(), xpAwarded }
        );
      } else {
        await this.data.QuestProgress.create({
          key,
          user_id: this.identity.userId,
          world_id: this.worldId,
          quest_id: questId,
          status: 'done',
          completedAt: new Date(),
          xpAwarded,
        });
      }
      this.xp += xpAwarded;
      if (this.stateRowId) {
        await this.data.PlayerWorldState.update(
          { id: this.stateRowId },
          { xp: this.xp }
        );
      }
    } catch (err) {
      console.error('Failed to persist quest completion:', err);
    }
    return this.xp;
  }

  async fetchHistory(): Promise<HistorySummary> {
    // Scoped to the current session. The fluent client has no count()
    // (see Fabric Apps FAQ), so page through and count client-side.
    const recent: HistorySummary['recent'] = [];
    let placed = 0;
    let dug = 0;
    let cursor: string | undefined;
    for (let page = 0; page < 10; page++) {
      let query = this.data.BlockEvent.select([
        'id',
        'action',
        'blockType',
        'createdAt',
      ])
        .where({
          user_id: { eq: this.identity.userId },
          world_id: { eq: this.worldId },
          createdAt: { gt: new Date(this.sessionStartMs) },
        })
        .orderBy({ createdAt: 'desc' })
        .first(500);
      if (cursor) query = query.after(cursor);
      const rows = await query.executePaginated();
      const items = rows.items ?? [];
      for (const e of items) {
        if (e.action === 'place') placed++;
        else dug++;
        if (recent.length < 10) {
          recent.push({
            action: e.action as 'place' | 'dig',
            blockType: e.blockType,
            createdAt: asDate(e.createdAt),
          });
        }
      }
      if (!rows.hasNextPage || !rows.endCursor) break;
      cursor = rows.endCursor;
    }
    return { placed, dug, recent };
  }

  // ----- internals --------------------------------------------------------

  /** Replay the whole delta log once at startup. */
  private async catchUp(): Promise<void> {
    if (!this.callbacks) return;
    let cursor: string | undefined;
    for (;;) {
      let query = this.data.BlockEvent.select([
        'id',
        'x',
        'y',
        'z',
        'blockType',
        'action',
        'user_id',
        'createdAt',
      ])
        .where({ world_id: { eq: this.worldId } })
        .orderBy({ createdAt: 'asc' })
        .first(500);
      if (cursor) query = query.after(cursor);
      const page = await query.executePaginated();
      const items = page.items ?? [];
      if (items.length > 0) {
        this.deliver(items);
      }
      if (!page.hasNextPage || !page.endCursor) break;
      cursor = page.endCursor;
    }
  }

  /** Find or create this user's per-world state row. */
  private async ensureStateRow(): Promise<RestorePose | undefined> {
    const rows = await this.data.PlayerWorldState.select([
      'id',
      'posX',
      'posY',
      'posZ',
      'yaw',
      'pitch',
      'xp',
    ])
      .where({ key: { eq: this.stateKey } })
      .first(1)
      .executePaginated();
    const existing = rows.items?.[0];
    if (existing) {
      this.stateRowId = existing.id;
      this.xp = existing.xp ?? 0;
      const moved =
        existing.posX !== 0 || existing.posY !== 0 || existing.posZ !== 0;
      if (!moved) return undefined;
      return {
        pos: { x: existing.posX, y: existing.posY, z: existing.posZ },
        yaw: existing.yaw,
        pitch: existing.pitch ?? -0.2,
      };
    }
    const created = await this.data.PlayerWorldState.create({
      key: this.stateKey,
      user_id: this.identity.userId,
      world_id: this.worldId,
      displayName: this.identity.displayName,
      posX: 0,
      posY: 0,
      posZ: 0,
      yaw: 0,
      xp: 0,
      lastSeenAt: new Date(),
    });
    this.stateRowId = created.id;
    this.xp = 0;
    return undefined;
  }

  private async fetchCompletedQuests(): Promise<string[]> {
    const rows = await this.data.QuestProgress.select(['quest_id', 'status'])
      .where({
        user_id: { eq: this.identity.userId },
        world_id: { eq: this.worldId },
      })
      .first(100)
      .executePaginated();
    return (rows.items ?? [])
      .filter((r) => r.status === 'done')
      .map((r) => r.quest_id);
  }

  private async pollOnce(): Promise<void> {
    if (this.polling || !this.callbacks) return;
    this.polling = true;
    try {
      const since = new Date(this.cursorMs - CURSOR_OVERLAP_MS);
      const [events, players] = await Promise.all([
        this.data.BlockEvent.select([
          'id',
          'x',
          'y',
          'z',
          'blockType',
          'action',
          'user_id',
          'createdAt',
        ])
          .where({
            world_id: { eq: this.worldId },
            createdAt: { gt: since },
          })
          .orderBy({ createdAt: 'asc' })
          .first(500)
          .executePaginated(),
        this.data.PlayerWorldState.select([
          'user_id',
          'displayName',
          'posX',
          'posY',
          'posZ',
          'yaw',
          'lastSeenAt',
        ])
          .where({
            world_id: { eq: this.worldId },
            lastSeenAt: { gt: new Date(Date.now() - PRESENCE_WINDOW_MS) },
          })
          .first(64)
          .executePaginated(),
      ]);

      if (events.items && events.items.length > 0) {
        this.deliver(events.items);
      }

      this.callbacks.onPlayers(
        (players.items ?? [])
          .filter((p) => p.user_id !== this.identity.userId)
          .map((p) => ({
            userId: p.user_id,
            name: p.displayName,
            x: p.posX,
            y: p.posY,
            z: p.posZ,
            yaw: p.yaw,
          }))
      );
    } catch (err) {
      console.error('Sync poll failed:', err);
    } finally {
      this.polling = false;
    }
  }

  private deliver(
    rows: Array<{
      id: string;
      x: number;
      y: number;
      z: number;
      blockType: string;
      action: string;
      user_id: string;
      createdAt: Date | string;
    }>
  ): void {
    const fresh: WireBlockEvent[] = [];
    for (const row of rows) {
      const at = asDate(row.createdAt);
      this.cursorMs = Math.max(this.cursorMs, at.getTime());
      if (this.seenEventIds.has(row.id)) continue;
      this.seenEventIds.add(row.id);
      fresh.push({
        id: row.id,
        x: row.x,
        y: row.y,
        z: row.z,
        blockType: row.blockType,
        action: row.action as 'place' | 'dig',
        userId: row.user_id,
        createdAt: at,
      });
    }
    if (fresh.length > 0) {
      this.callbacks?.onRemoteBlockEvents(fresh);
    }
  }

  private async heartbeat(): Promise<void> {
    if (!this.stateRowId || !this.latestPose) return;
    const { pos, yaw, pitch } = this.latestPose;
    try {
      await this.data.PlayerWorldState.update(
        { id: this.stateRowId },
        {
          displayName: this.identity.displayName,
          posX: pos.x,
          posY: pos.y,
          posZ: pos.z,
          yaw,
          pitch,
          lastSeenAt: new Date(),
        }
      );
    } catch (err) {
      console.error('Presence heartbeat failed:', err);
    }
  }
}
