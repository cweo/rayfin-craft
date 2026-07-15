import { getRayfinClient, isLocalBackend } from './rayfinClient';
import { LOCAL_WORLDS } from './LocalGameSync';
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

/**
 * Restart the learning tour: mark this player's QuestProgress rows as not
 * done and zero their XP. Rows are updated rather than deleted — the RLS
 * policy grants create/update on own rows only, and the world's block
 * events are shared, so they stay.
 */
export async function resetLearningProgress(
  worldId: string,
  userId: string
): Promise<void> {
  if (isLocalBackend()) {
    localStorage.removeItem(`rayfin-craft-quests-${worldId}-${userId}`);
    return;
  }
  const data = getRayfinClient().data;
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
}
