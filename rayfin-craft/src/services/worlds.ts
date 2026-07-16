import { getRayfinClient, isLocalBackend } from './rayfinClient';
import { LOCAL_WORLDS } from './LocalGameSync';
import { blockNameOf } from '../game/blocks';
import { defineWorld, type WorldKind } from '../game/worldDefs';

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

/**
 * Compensating events that reconcile every cell this player last touched
 * with the CURRENT world generator — the single source of truth for what
 * a pristine isle looks like. Cells whose final event belongs to another
 * player are left alone; cells already pristine produce nothing (so reset
 * is idempotent). Judging by the generator (not by event history) also
 * heals cells that older island layouts left behind.
 */
function compensatingEvents(
  events: Array<{
    x: number;
    y: number;
    z: number;
    blockType: string;
    action: string;
    userId: string;
  }>,
  userId: string,
  pristine: (x: number, y: number, z: number) => string
): Array<{
  x: number;
  y: number;
  z: number;
  blockType: string;
  action: 'place' | 'dig';
}> {
  const finalState = new Map<
    string,
    { blockType: string; action: string; userId: string }
  >();
  for (const e of events) {
    finalState.set(`${e.x},${e.y},${e.z}`, e);
  }
  const result: Array<{
    x: number;
    y: number;
    z: number;
    blockType: string;
    action: 'place' | 'dig';
  }> = [];
  for (const [key, e] of finalState) {
    if (e.userId !== userId) continue; // another player's build/hole
    const [x, y, z] = key.split(',').map(Number);
    const want = pristine(x, y, z); // '' = air
    const have = e.action === 'place' ? e.blockType : '';
    if (have === want) continue; // already pristine
    if (want === '') {
      result.push({ x, y, z, blockType: have, action: 'dig' });
    } else {
      result.push({ x, y, z, blockType: want, action: 'place' });
    }
  }
  return result;
}

/** Pristine-terrain lookup for a world: generator block name or '' (air). */
function pristineLookup(
  kind: WorldKind | null | undefined,
  seed: number
): (x: number, y: number, z: number) => string {
  const generator = defineWorld(kind, seed).generator;
  return (x, y, z) => {
    const id = generator(x, y, z);
    return id === 0 ? '' : blockNameOf(id);
  };
}

/**
 * Restart the learning tour: mark this player's QuestProgress rows as not
 * done, zero their XP and pose, and restore the island by appending
 * compensating events — digs for blocks the player left behind, places to
 * refill holes they dug (the block log is append-only by design — the RLS
 * policy grants create/update on own rows, never delete). Other players'
 * builds are untouched.
 */
export async function resetLearningProgress(
  worldId: string,
  userId: string
): Promise<void> {
  if (isLocalBackend()) {
    localStorage.removeItem(`rayfin-craft-quests-${worldId}-${userId}`);
    // Forget the saved pose so the player respawns at the plaza.
    localStorage.removeItem(`rayfin-craft-pose-${worldId}-${userId}`);
    const eventsKey = `rayfin-craft-events-${worldId}`;
    try {
      const raw = localStorage.getItem(eventsKey);
      const events = raw
        ? (JSON.parse(raw) as Array<{
            x: number;
            y: number;
            z: number;
            blockType: string;
            action: string;
            userId: string;
          }>)
        : [];
      const stamp = new Date().toISOString();
      const local = LOCAL_WORLDS.find((w) => w.worldId === worldId);
      const pristine = pristineLookup(local?.kind, local?.seed ?? 4242);
      const restored = compensatingEvents(events, userId, pristine).map(
        (cell) => ({
          id: crypto.randomUUID(),
          x: cell.x,
          y: cell.y,
          z: cell.z,
          blockType: cell.blockType,
          action: cell.action,
          userId,
          createdAt: stamp,
        })
      );
      localStorage.setItem(
        eventsKey,
        JSON.stringify([...events, ...restored])
      );
    } catch {
      // Station cleanup is best-effort in the sandbox.
    }
    return;
  }

  const data = getRayfinClient().data;

  // 0. The world's kind/seed drive the pristine-terrain lookup.
  const worldRows = await data.World.select(['id', 'kind', 'seed'])
    .where({ id: { eq: worldId } })
    .first(1)
    .executePaginated();
  const world = worldRows.items?.[0];
  const pristine = pristineLookup(
    (world?.kind ?? 'learning') as WorldKind,
    world?.seed ?? 4242
  );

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
    // Zero XP *and* the saved pose — an all-zero pose means "no saved
    // position", so the player respawns at the plaza on next load.
    await data.PlayerWorldState.update(
      { id: state.id },
      { xp: 0, posX: 0, posY: 0, posZ: 0, yaw: 0, pitch: 0 }
    );
  }

  // 2. Clear every cell this player left a block in.
  const log: Array<{
    x: number;
    y: number;
    z: number;
    blockType: string;
    action: string;
    userId: string;
  }> = [];
  let cursor: string | undefined;
  for (let page = 0; page < 40; page++) {
    let query = data.BlockEvent.select([
      'id',
      'x',
      'y',
      'z',
      'blockType',
      'action',
      'user_id',
      'createdAt',
    ])
      .where({ world_id: { eq: worldId } })
      .orderBy({ createdAt: 'asc' })
      .first(500);
    if (cursor) query = query.after(cursor);
    const pageResult = await query.executePaginated();
    log.push(
      ...(pageResult.items ?? []).map((e) => ({
        x: e.x,
        y: e.y,
        z: e.z,
        blockType: e.blockType,
        action: e.action,
        userId: e.user_id,
      }))
    );
    if (!pageResult.hasNextPage || !pageResult.endCursor) break;
    cursor = pageResult.endCursor;
  }
  for (const cell of compensatingEvents(log, userId, pristine)) {
    await data.BlockEvent.create({
      world_id: worldId,
      x: cell.x,
      y: cell.y,
      z: cell.z,
      blockType: cell.blockType,
      action: cell.action,
      user_id: userId,
      createdAt: new Date(),
    });
  }
}
