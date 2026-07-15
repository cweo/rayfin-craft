import { AIR, blockIdOf } from './blocks';
import { fbm2, hash2 } from './noise';

/** World bounds — a cosy bounded island keeps the demo (and the DB) small. */
export const WORLD_SIZE_X = 96;
export const WORLD_SIZE_Z = 96;
export const WORLD_HEIGHT = 48;

const SEA_LEVEL = 14;
const ID_GRASS = blockIdOf('grass');
const ID_DIRT = blockIdOf('dirt');
const ID_STONE = blockIdOf('stone');
const ID_SAND = blockIdOf('sand');
const ID_WOOD = blockIdOf('wood');
const ID_LEAVES = blockIdOf('leaves');

export function inBounds(x: number, y: number, z: number): boolean {
  return (
    x >= 0 &&
    x < WORLD_SIZE_X &&
    y >= 0 &&
    y < WORLD_HEIGHT &&
    z >= 0 &&
    z < WORLD_SIZE_Z
  );
}

/** Deterministic terrain height for a column, in [1, WORLD_HEIGHT - 12]. */
export function terrainHeight(seed: number, x: number, z: number): number {
  const n = fbm2(seed, x / 28, z / 28, 4);
  const hills = fbm2(seed + 7919, x / 90, z / 90, 3);
  const h = 8 + n * 14 + hills * 12;
  return Math.max(1, Math.min(WORLD_HEIGHT - 12, Math.floor(h)));
}

/** Deterministic tree placement: returns tree height (0 = no tree). */
export function treeAt(seed: number, x: number, z: number): number {
  if (
    x < 3 ||
    z < 3 ||
    x >= WORLD_SIZE_X - 3 ||
    z >= WORLD_SIZE_Z - 3 ||
    x % 2 !== 0 ||
    z % 2 !== 0
  ) {
    return 0;
  }
  const r = hash2(seed + 4241, x, z);
  if (r > 0.03) return 0;
  const h = terrainHeight(seed, x, z);
  if (h <= SEA_LEVEL) return 0; // no trees on beaches
  return 4 + Math.floor(hash2(seed + 631, x, z) * 3);
}

/**
 * Base (pre-player) block at a world position — a pure function of the seed.
 */
export function baseBlockAt(
  seed: number,
  x: number,
  y: number,
  z: number
): number {
  if (!inBounds(x, y, z)) return AIR;
  const h = terrainHeight(seed, x, z);

  if (y < h - 3) return ID_STONE;
  if (y < h) return h <= SEA_LEVEL + 1 ? ID_SAND : ID_DIRT;
  if (y === h) return h <= SEA_LEVEL + 1 ? ID_SAND : ID_GRASS;

  // Trees: trunk directly above the column, canopy from nearby trunks.
  const t = treeAt(seed, x, z);
  if (t > 0 && y > h && y <= h + t) return ID_WOOD;

  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      const tx = x + dx;
      const tz = z + dz;
      const th = treeAt(seed, tx, tz);
      if (th === 0) continue;
      const base = terrainHeight(seed, tx, tz);
      const canopyY = y - (base + th);
      const manhattan = Math.abs(dx) + Math.abs(dz);
      if (canopyY >= -1 && canopyY <= 1 && manhattan <= 3 - canopyY) {
        if (!(dx === 0 && dz === 0 && y <= base + th)) return ID_LEAVES;
      }
    }
  }
  return AIR;
}

/** Generator for classic sandbox worlds. */
export function sandboxGenerator(
  seed: number
): (x: number, y: number, z: number) => number {
  return (x, y, z) => baseBlockAt(seed, x, y, z);
}

/** A good spawn point: centre of the map, on top of the terrain. */
export function spawnPoint(seed: number): { x: number; y: number; z: number } {
  const x = Math.floor(WORLD_SIZE_X / 2);
  const z = Math.floor(WORLD_SIZE_Z / 2);
  const y = terrainHeight(seed, x, z) + 2;
  return { x: x + 0.5, y, z: z + 0.5 };
}
