# Stateless world

> **Use this when** you want a large shared world (or any large generated state)
> but a tiny database. **Generate the base deterministically from a seed; persist
> only the diffs.** The DB never stores the world — just what players changed.

## The split

| Layer | Where it lives | Cost |
| --- | --- | --- |
| **Base terrain** (millions of blocks) | pure functions of `World.seed`, recomputed on every client | **0 rows** |
| **Player edits** (place/dig) | append-only `BlockEvent` rows | 1 row per edit |

The world any player sees = `baseBlockAt(seed, …)` **with** the `BlockEvent`
deltas replayed on top. Two clients with the same seed + same delta log render an
identical world, so the DB only ever needs to move the deltas
(see [multiplayer-sync.md](multiplayer-sync.md)).

## The seed

[`rayfin/data/World.ts`](../../rayfin/data/World.ts) stores one integer that
defines the entire base world:

```ts
@entity()
export class World {
  @uuid() id!: string;
  @text({ max: 255 }) name!: string;
  @int() seed!: number;         // ← the whole base terrain, in one number
  // kind, description, createdAt...
}
```

## Deterministic generation

[`src/game/terrain.ts`](../../src/game/terrain.ts) — every function is pure:
same `(seed, x, z)` in, same block out, on any machine, forever. Bounds are kept
small so both the render and the delta log stay cheap:

```ts
export const WORLD_SIZE_X = 96;
export const WORLD_SIZE_Z = 96;
export const WORLD_HEIGHT = 48;
const SEA_LEVEL = 14;

/** Deterministic terrain height for a column. */
export function terrainHeight(seed: number, x: number, z: number): number {
  const n = fbm2(seed, x / 28, z / 28, 4);
  const hills = fbm2(seed + 7919, x / 90, z / 90, 3);
  const h = 8 + n * 14 + hills * 12;
  return Math.max(1, Math.min(WORLD_HEIGHT - 12, Math.floor(h)));
}

/** Deterministic tree placement: returns tree height (0 = no tree). */
export function treeAt(seed: number, x: number, z: number): number {
  // edge margins + even-grid gating, then a hashed probability
  const r = hash2(seed + 4241, x, z);
  if (r > 0.03) return 0;
  const h = terrainHeight(seed, x, z);
  if (h <= SEA_LEVEL) return 0;                 // no trees on beaches
  return 4 + Math.floor(hash2(seed + 631, x, z) * 3);
}
```

Trees, ore, beaches, etc. all derive from `hash2`/`fbm2`
([`src/game/noise.ts`](../../src/game/noise.ts)) offset by fixed salts — no RNG
state, no server, no storage.

## The reconstruction rule

To know the block at a cell:

1. Start from `baseBlockAt(seed, x, y, z)` (pure).
2. Apply every `BlockEvent` for that cell in `createdAt` order (a later `dig`
   clears it; a later `place` overrides its type).

Because base terrain is reproducible, a **reset** doesn't need stored originals
either — it just appends compensating events that restore each touched cell back
to its `baseBlockAt` value (idempotent, and it leaves other players' edits alone).

## Gotchas

- **Determinism is load-bearing.** Any nondeterminism (float mode differences,
  `Date.now()`, unsalted `Math.random()`) desyncs clients. Keep generators pure
  and seed-driven.
- **Bound the world.** Unbounded terrain means an unbounded delta log and render
  cost; `96×48×96` keeps the demo and the DB small.
- **Salt every derived feature** with a distinct constant (`seed + 7919`,
  `seed + 4241`, …) so features don't correlate.
- **Only diffs persist.** Never write base terrain to the DB — that would throw
  away the entire point (and blow the row budget).
- **Version the generator carefully.** Changing `terrainHeight`/`treeAt` reshapes
  every existing world, because nothing is stored. Treat it as a migration.
