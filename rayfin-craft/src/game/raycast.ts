import { isSolidBlock } from './blocks';
import type { VoxelWorld } from './world';

export interface RayHit {
  /** The solid block that was hit. */
  block: { x: number; y: number; z: number };
  /** The empty cell adjacent to the hit face (where a new block goes). */
  adjacent: { x: number; y: number; z: number };
  distance: number;
}

/**
 * Voxel DDA raycast (Amanatides & Woo). Steps cell-by-cell from `origin`
 * along `dir` until it hits a solid block or exceeds `maxDistance`.
 */
export function raycastVoxel(
  world: VoxelWorld,
  origin: { x: number; y: number; z: number },
  dir: { x: number; y: number; z: number },
  maxDistance = 6
): RayHit | null {
  const len = Math.hypot(dir.x, dir.y, dir.z);
  if (len === 0) return null;
  const dx = dir.x / len;
  const dy = dir.y / len;
  const dz = dir.z / len;

  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);

  const stepX = dx > 0 ? 1 : -1;
  const stepY = dy > 0 ? 1 : -1;
  const stepZ = dz > 0 ? 1 : -1;

  const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
  const tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;

  const fracX = origin.x - x;
  const fracY = origin.y - y;
  const fracZ = origin.z - z;
  let tMaxX = dx !== 0 ? (dx > 0 ? (1 - fracX) * tDeltaX : fracX * tDeltaX) : Infinity;
  let tMaxY = dy !== 0 ? (dy > 0 ? (1 - fracY) * tDeltaY : fracY * tDeltaY) : Infinity;
  let tMaxZ = dz !== 0 ? (dz > 0 ? (1 - fracZ) * tDeltaZ : fracZ * tDeltaZ) : Infinity;

  let prevX = x;
  let prevY = y;
  let prevZ = z;
  let t = 0;

  while (t <= maxDistance) {
    if (isSolidBlock(world.getBlock(x, y, z)) && t > 0) {
      return {
        block: { x, y, z },
        adjacent: { x: prevX, y: prevY, z: prevZ },
        distance: t,
      };
    }
    prevX = x;
    prevY = y;
    prevZ = z;
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      x += stepX;
      t = tMaxX;
      tMaxX += tDeltaX;
    } else if (tMaxY < tMaxZ) {
      y += stepY;
      t = tMaxY;
      tMaxY += tDeltaY;
    } else {
      z += stepZ;
      t = tMaxZ;
      tMaxZ += tDeltaZ;
    }
  }
  return null;
}
