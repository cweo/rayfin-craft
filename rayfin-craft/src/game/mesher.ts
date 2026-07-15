import { AIR, blockById, isSolidBlock, TILE_COUNT } from './blocks';
import { WORLD_HEIGHT } from './terrain';
import { CHUNK, type VoxelWorld } from './world';

export interface ChunkMesh {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
  faceCount: number;
}

// Face definitions: [normal, 4 corner offsets] per face direction.
// Corners are wound counter-clockwise looking at the face from outside.
const FACES: Array<{
  dir: [number, number, number];
  corners: Array<[number, number, number]>;
  /** 0 = top tile, 1 = bottom tile, 2 = side tile */
  tileSlot: 0 | 1 | 2;
  shade: number;
}> = [
  { dir: [0, 1, 0], corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], tileSlot: 0, shade: 1.0 },
  { dir: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], tileSlot: 1, shade: 0.55 },
  { dir: [1, 0, 0], corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], tileSlot: 2, shade: 0.8 },
  { dir: [-1, 0, 0], corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], tileSlot: 2, shade: 0.8 },
  { dir: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], tileSlot: 2, shade: 0.7 },
  { dir: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], tileSlot: 2, shade: 0.7 },
];

/**
 * Naive culled mesher: emits one quad per solid-block face adjacent to air.
 * Plenty fast for a bounded 96×48×96 world and easy to reason about.
 * Face shading is baked into the UV-less vertex colors via the normal, and
 * texture tiles are selected from a horizontal atlas strip.
 */
export function meshChunk(
  world: VoxelWorld,
  cx: number,
  cz: number
): ChunkMesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let faceCount = 0;

  const baseX = cx * CHUNK;
  const baseZ = cz * CHUNK;
  const tileW = 1 / TILE_COUNT;

  for (let lz = 0; lz < CHUNK; lz++) {
    for (let y = 0; y < WORLD_HEIGHT; y++) {
      for (let lx = 0; lx < CHUNK; lx++) {
        const x = baseX + lx;
        const z = baseZ + lz;
        const id = world.getBlock(x, y, z);
        if (id === AIR) continue;
        const def = blockById(id);
        if (!def) continue;
        const solid = isSolidBlock(id);

        for (const face of FACES) {
          const nx = x + face.dir[0];
          const ny = y + face.dir[1];
          const nz = z + face.dir[2];
          const neighbor = world.getBlock(nx, ny, nz);
          // Solid faces show against air AND water (otherwise the world is
          // see-through from underwater); water only shows against air.
          const visible = solid
            ? !isSolidBlock(neighbor)
            : neighbor === AIR;
          if (!visible) continue;

          const tile = def.tiles[face.tileSlot];
          const u0 = tile * tileW;
          const u1 = u0 + tileW;
          const vertexBase = positions.length / 3;

          for (const [ox, oy, oz] of face.corners) {
            positions.push(x + ox, y + oy, z + oz);
            normals.push(...face.dir);
          }
          uvs.push(u0, 0, u1, 0, u1, 1, u0, 1);
          indices.push(
            vertexBase,
            vertexBase + 1,
            vertexBase + 2,
            vertexBase,
            vertexBase + 2,
            vertexBase + 3
          );
          faceCount++;
        }
      }
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices),
    faceCount,
  };
}
