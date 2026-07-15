import { getRayfinClient, isLocalBackend } from './rayfinClient';
import { LOCAL_WORLDS } from './LocalGameSync';
import { QUESTS } from '../game/quests';
import type { WorldKind } from '../game/worldDefs';

export interface WorldCard {
  id: string;
  name: string;
  kind: WorldKind;
  description: string;
  seed: number;
  playersOnline: number;
  /** Your XP in this world (learning worlds). */
  yourXp: number;
}

export interface LeaderboardRow {
  displayName: string;
  xp: number;
  isYou: boolean;
}

const CURATED: Array<{
  name: string;
  kind: WorldKind;
  seed: number;
  description: string;
}> = [
  {
    name: 'Sandbox Island',
    kind: 'sandbox',
    seed: 1337,
    description: 'Free build — dig, place, hang out.',
  },
  {
    name: 'Fabric Isle',
    kind: 'learning',
    seed: 4242,
    description: 'A guided tour of Microsoft Fabric, one island at a time.',
  },
];

const PRESENCE_WINDOW_MS = 10000;

/**
 * Lobby data. In local mode the two curated worlds come from constants;
 * against Fabric they're ensured idempotently in the Worlds table
 * (create-then-requery so concurrent first launches converge).
 */
export async function listWorlds(userId: string): Promise<WorldCard[]> {
  if (isLocalBackend()) {
    return LOCAL_WORLDS.map((w) => {
      let xp = 0;
      try {
        const raw = localStorage.getItem(
          `rayfin-craft-quests-${w.worldId}-${userId}`
        );
        xp = raw ? (JSON.parse(raw).xp ?? 0) : 0;
      } catch {
        xp = 0;
      }
      return {
        id: w.worldId,
        name: w.name,
        kind: w.kind,
        description: w.description,
        seed: w.seed,
        playersOnline: 0,
        yourXp: xp,
      };
    });
  }

  const data = getRayfinClient().data;
  const existing = await data.World.select([
    'id',
    'name',
    'seed',
    'kind',
    'description',
    'createdAt',
  ])
    .orderBy({ createdAt: 'asc' })
    .first(50)
    .executePaginated();
  let worlds = existing.items ?? [];

  // Ensure both curated worlds exist (by name), then re-list to converge.
  let createdAny = false;
  for (const curated of CURATED) {
    const match = worlds.find(
      (w) => w.name === curated.name || (w.kind ?? 'sandbox') === curated.kind
    );
    if (!match) {
      await data.World.create({
        name: curated.name,
        seed: curated.seed,
        kind: curated.kind,
        description: curated.description,
        createdAt: new Date(),
      });
      createdAny = true;
    }
  }
  if (createdAny) {
    const relisted = await data.World.select([
      'id',
      'name',
      'seed',
      'kind',
      'description',
      'createdAt',
    ])
      .orderBy({ createdAt: 'asc' })
      .first(50)
      .executePaginated();
    worlds = relisted.items ?? [];
  }

  // Deduplicate per kind (oldest wins) so create races converge for everyone.
  const byKind = new Map<string, (typeof worlds)[number]>();
  for (const w of worlds) {
    const kind = (w.kind ?? 'sandbox') as WorldKind;
    if (!byKind.has(kind)) byKind.set(kind, w);
  }

  const [states, myStates] = await Promise.all([
    data.PlayerWorldState.select(['world_id', 'lastSeenAt'])
      .where({ lastSeenAt: { gt: new Date(Date.now() - PRESENCE_WINDOW_MS) } })
      .first(200)
      .executePaginated(),
    data.PlayerWorldState.select(['world_id', 'xp'])
      .where({ user_id: { eq: userId } })
      .first(50)
      .executePaginated(),
  ]);

  return [...byKind.values()].map((w) => {
    const kind = (w.kind ?? 'sandbox') as WorldKind;
    return {
      id: w.id,
      name: w.name,
      kind,
      description:
        w.description ??
        (kind === 'learning' ? 'Learn Fabric by playing.' : 'Free build.'),
      seed: w.seed,
      playersOnline: (states.items ?? []).filter((s) => s.world_id === w.id)
        .length,
      yourXp:
        (myStates.items ?? []).find((s) => s.world_id === w.id)?.xp ?? 0,
    };
  });
}

/** Top players by XP in a world (the lobby leaderboard). */
export async function fetchLeaderboard(
  worldId: string,
  userId: string
): Promise<LeaderboardRow[]> {
  if (isLocalBackend()) {
    try {
      const raw = localStorage.getItem(
        `rayfin-craft-quests-${worldId}-${userId}`
      );
      const xp = raw ? (JSON.parse(raw).xp ?? 0) : 0;
      return xp > 0 ? [{ displayName: 'you', xp, isYou: true }] : [];
    } catch {
      return [];
    }
  }
  const data = getRayfinClient().data;
  const rows = await data.PlayerWorldState.select([
    'user_id',
    'displayName',
    'xp',
  ])
    .where({ world_id: { eq: worldId } })
    .orderBy({ xp: 'desc' })
    .first(10)
    .executePaginated();
  return (rows.items ?? [])
    .filter((r) => (r.xp ?? 0) > 0)
    .map((r) => ({
      displayName: r.displayName,
      xp: r.xp ?? 0,
      isYou: r.user_id === userId,
    }));
}

/** All quest station cells and the block type each expects. */
function questStationCells(): Array<{
  x: number;
  y: number;
  z: number;
  blockType: string;
}> {
  const cells: Array<{ x: number; y: number; z: number; blockType: string }> =
    [];
  for (const quest of QUESTS) {
    for (const objective of quest.objectives) {
      if (objective.kind === 'place-blocks' && objective.cells) {
        for (const c of objective.cells) {
          cells.push({ ...c, blockType: objective.blockType! });
        }
      }
    }
  }
  return cells;
}

/**
 * Compute which quest cells are currently filled with their quest block
 * (final state = last event per cell), given the world's event log in
 * chronological order.
 */
function filledStationCells(
  events: Array<{
    x: number;
    y: number;
    z: number;
    blockType: string;
    action: string;
  }>
): Array<{ x: number; y: number; z: number; blockType: string }> {
  const stations = questStationCells();
  const stationKey = new Map(
    stations.map((s) => [`${s.x},${s.y},${s.z}`, s.blockType])
  );
  const state = new Map<string, string>(); // cell -> current block ('' = air)
  for (const e of events) {
    const key = `${e.x},${e.y},${e.z}`;
    if (!stationKey.has(key)) continue;
    state.set(key, e.action === 'place' ? e.blockType : '');
  }
  return stations.filter(
    (s) => state.get(`${s.x},${s.y},${s.z}`) === s.blockType
  );
}

/**
 * Restart the learning tour: mark this player's QuestProgress rows as not
 * done, zero their XP, and clear the quest stations by appending
 * compensating dig events (the block log is append-only by design — the
 * RLS policy grants create/update on own rows, never delete).
 */
export async function resetLearningProgress(
  worldId: string,
  userId: string
): Promise<void> {
  if (isLocalBackend()) {
    localStorage.removeItem(`rayfin-craft-quests-${worldId}-${userId}`);
    const eventsKey = `rayfin-craft-events-${worldId}`;
    try {
      const raw = localStorage.getItem(eventsKey);
      const events = raw ? (JSON.parse(raw) as Array<Record<string, unknown>>) : [];
      const filled = filledStationCells(
        events as Array<{
          x: number;
          y: number;
          z: number;
          blockType: string;
          action: string;
        }>
      );
      for (const cell of filled) {
        events.push({
          id: crypto.randomUUID(),
          x: cell.x,
          y: cell.y,
          z: cell.z,
          blockType: cell.blockType,
          action: 'dig',
          userId,
          createdAt: new Date().toISOString(),
        });
      }
      localStorage.setItem(eventsKey, JSON.stringify(events));
    } catch {
      // Station cleanup is best-effort in the sandbox.
    }
    return;
  }

  const data = getRayfinClient().data;

  // 1. Un-complete quest progress + zero XP.
  const rows = await data.QuestProgress.select(['id'])
    .where({ user_id: { eq: userId }, world_id: { eq: worldId } })
    .first(100)
    .executePaginated();
  for (const row of rows.items ?? []) {
    await data.QuestProgress.update(
      { id: row.id },
      { status: 'active', xpAwarded: 0 }
    );
  }
  const states = await data.PlayerWorldState.select(['id'])
    .where({ key: { eq: `${userId}:${worldId}` } })
    .first(1)
    .executePaginated();
  const state = states.items?.[0];
  if (state) {
    await data.PlayerWorldState.update({ id: state.id }, { xp: 0 });
  }

  // 2. Clear the quest stations with compensating dig events.
  const log: Array<{
    x: number;
    y: number;
    z: number;
    blockType: string;
    action: string;
  }> = [];
  let cursor: string | undefined;
  for (let page = 0; page < 20; page++) {
    let query = data.BlockEvent.select([
      'id',
      'x',
      'y',
      'z',
      'blockType',
      'action',
      'createdAt',
    ])
      .where({ world_id: { eq: worldId } })
      .orderBy({ createdAt: 'asc' })
      .first(500);
    if (cursor) query = query.after(cursor);
    const pageResult = await query.executePaginated();
    log.push(...(pageResult.items ?? []));
    if (!pageResult.hasNextPage || !pageResult.endCursor) break;
    cursor = pageResult.endCursor;
  }
  for (const cell of filledStationCells(log)) {
    await data.BlockEvent.create({
      world_id: worldId,
      x: cell.x,
      y: cell.y,
      z: cell.z,
      blockType: cell.blockType,
      action: 'dig',
      user_id: userId,
      createdAt: new Date(),
    });
  }
}
