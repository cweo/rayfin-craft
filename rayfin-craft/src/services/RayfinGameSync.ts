import { getRayfinClient } from './rayfinClient';
import type {
  GameSyncCallbacks,
  GameSyncIdentity,
  HistorySummary,
  IGameSync,
  RestorePose,
  WireBlockEvent,
} from './gameSync';

const DEFAULT_SEED = 1337;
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
 * - Presence: one `Player` row per Fabric user, heartbeated ~1/s; players
 *   "online" are rows seen within the last few seconds.
 * - History: the caller's own `BlockEvent` rows — row-level security scopes
 *   writes to the signed-in user (`claims.sub`), so history is trustworthy.
 */
export class RayfinGameSync implements IGameSync {
  private callbacks: GameSyncCallbacks | null = null;
  private worldId: string | null = null;
  private playerRowId: string | null = null;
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

  constructor(private readonly identity: GameSyncIdentity) {}

  private get data(): RayfinDataClient {
    return getRayfinClient().data;
  }

  async start(
    callbacks: GameSyncCallbacks
  ): Promise<{ seed: number; restore?: RestorePose }> {
    this.callbacks = callbacks;

    const seed = await this.ensureWorld();
    await this.catchUp();
    const restore = await this.ensurePlayerRow();

    this.pollTimer = setInterval(() => {
      if (document.hidden) return;
      void this.pollOnce();
    }, POLL_INTERVAL_MS);

    this.heartbeatTimer = setInterval(() => {
      if (document.hidden) return;
      void this.heartbeat();
    }, HEARTBEAT_INTERVAL_MS);

    return { seed, restore };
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
    if (!this.worldId) return;
    const worldId = this.worldId;
    void (async () => {
      try {
        const created = await this.data.BlockEvent.create({
          world_id: worldId,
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

  async fetchHistory(): Promise<HistorySummary> {
    // The fluent client has no count() (see Fabric Apps FAQ), so page
    // through the caller's own rows and count client-side (bounded).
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
        .where({ user_id: { eq: this.identity.userId } })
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

  /** Find the shared world row, creating it on first launch. */
  private async ensureWorld(): Promise<number> {
    const oldest = async () => {
      const worlds = await this.data.World.select(['id', 'seed', 'createdAt'])
        .orderBy({ createdAt: 'asc' })
        .first(1)
        .executePaginated();
      return worlds.items?.[0];
    };

    let world = await oldest();
    if (!world) {
      await this.data.World.create({
        name: 'demo-world',
        seed: DEFAULT_SEED,
        createdAt: new Date(),
      });
      // Re-resolve so concurrent first launches converge on one world
      // even if several clients raced the create.
      world = await oldest();
    }
    if (!world) throw new Error('Could not create or resolve the world.');
    this.worldId = world.id;
    return world.seed ?? DEFAULT_SEED;
  }

  /** Replay the whole delta log once at startup. */
  private async catchUp(): Promise<void> {
    if (!this.worldId || !this.callbacks) return;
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

  /**
   * Find or create this user's Player row. Returns the last saved pose
   * when the player has been here before (and has moved off the origin).
   */
  private async ensurePlayerRow(): Promise<RestorePose | undefined> {
    const rows = await this.data.Player.select([
      'id',
      'user_id',
      'posX',
      'posY',
      'posZ',
      'yaw',
      'pitch',
    ])
      .where({ user_id: { eq: this.identity.userId } })
      .first(1)
      .executePaginated();
    const existing = rows.items?.[0];
    if (existing) {
      this.playerRowId = existing.id;
      const moved =
        existing.posX !== 0 || existing.posY !== 0 || existing.posZ !== 0;
      if (!moved) return undefined;
      return {
        pos: { x: existing.posX, y: existing.posY, z: existing.posZ },
        yaw: existing.yaw,
        pitch: existing.pitch ?? -0.2,
      };
    }
    const created = await this.data.Player.create({
      user_id: this.identity.userId,
      displayName: this.identity.displayName,
      posX: 0,
      posY: 0,
      posZ: 0,
      yaw: 0,
      lastSeenAt: new Date(),
    });
    this.playerRowId = created.id;
    return undefined;
  }

  private async pollOnce(): Promise<void> {
    if (this.polling || !this.worldId || !this.callbacks) return;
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
        this.data.Player.select([
          'user_id',
          'displayName',
          'posX',
          'posY',
          'posZ',
          'yaw',
          'lastSeenAt',
        ])
          .where({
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
    if (!this.playerRowId || !this.latestPose) return;
    const { pos, yaw, pitch } = this.latestPose;
    try {
      await this.data.Player.update(
        { id: this.playerRowId },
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
