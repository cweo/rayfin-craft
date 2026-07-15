import { AIR, isSolidBlock } from './blocks';
import {
  inBounds,
  WORLD_HEIGHT,
  WORLD_SIZE_X,
  WORLD_SIZE_Z,
} from './terrain';

export const CHUNK = 16;
export const CHUNKS_X = Math.ceil(WORLD_SIZE_X / CHUNK);
export const CHUNKS_Z = Math.ceil(WORLD_SIZE_Z / CHUNK);

/** Deterministic base-terrain function: (x, y, z) → block id. */
export type BlockGenerator = (x: number, y: number, z: number) => number;

export function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

/**
 * Chunked voxel store. Base terrain comes from a deterministic generator;
 * player edits (local or replayed from the Fabric event log) are applied
 * on top. Chunks touched since the last `drainDirty()` are tracked so the
 * renderer only re-meshes what changed.
 */
export class VoxelWorld {
  private readonly chunks = new Map<string, Uint8Array>();
  private readonly dirty = new Set<string>();
  private readonly generator: BlockGenerator;

  constructor(generator: BlockGenerator) {
    this.generator = generator;
  }

  private generateChunk(cx: number, cz: number): Uint8Array {
    const data = new Uint8Array(CHUNK * CHUNK * WORLD_HEIGHT);
    const baseX = cx * CHUNK;
    const baseZ = cz * CHUNK;
    let i = 0;
    for (let z = 0; z < CHUNK; z++) {
      for (let y = 0; y < WORLD_HEIGHT; y++) {
        for (let x = 0; x < CHUNK; x++) {
          data[i++] = this.generator(baseX + x, y, baseZ + z);
        }
      }
    }
    return data;
  }

  private chunkAt(cx: number, cz: number): Uint8Array {
    const key = chunkKey(cx, cz);
    let chunk = this.chunks.get(key);
    if (!chunk) {
      chunk = this.generateChunk(cx, cz);
      this.chunks.set(key, chunk);
    }
    return chunk;
  }

  getBlock(x: number, y: number, z: number): number {
    if (!inBounds(x, y, z)) return AIR;
    const cx = x >> 4;
    const cz = z >> 4;
    const lx = x & 15;
    const lz = z & 15;
    return this.chunkAt(cx, cz)[(lz * WORLD_HEIGHT + y) * CHUNK + lx];
  }

  setBlock(x: number, y: number, z: number, id: number): void {
    if (!inBounds(x, y, z)) return;
    const cx = x >> 4;
    const cz = z >> 4;
    const lx = x & 15;
    const lz = z & 15;
    const chunk = this.chunkAt(cx, cz);
    const idx = (lz * WORLD_HEIGHT + y) * CHUNK + lx;
    if (chunk[idx] === id) return;
    chunk[idx] = id;
    this.dirty.add(chunkKey(cx, cz));
    // Border blocks affect the neighbouring chunk's face culling.
    if (lx === 0 && cx > 0) this.dirty.add(chunkKey(cx - 1, cz));
    if (lx === CHUNK - 1 && cx < CHUNKS_X - 1) this.dirty.add(chunkKey(cx + 1, cz));
    if (lz === 0 && cz > 0) this.dirty.add(chunkKey(cx, cz - 1));
    if (lz === CHUNK - 1 && cz < CHUNKS_Z - 1) this.dirty.add(chunkKey(cx, cz + 1));
  }

  isSolid(x: number, y: number, z: number): boolean {
    return isSolidBlock(
      this.getBlock(Math.floor(x), Math.floor(y), Math.floor(z))
    );
  }

  /** Returns and clears the set of chunks needing a re-mesh. */
  drainDirty(): string[] {
    const keys = [...this.dirty];
    this.dirty.clear();
    return keys;
  }

  markAllDirty(): void {
    for (let cx = 0; cx < CHUNKS_X; cx++) {
      for (let cz = 0; cz < CHUNKS_Z; cz++) {
        this.dirty.add(chunkKey(cx, cz));
      }
    }
  }
}
