import { describe, expect, it } from 'vitest';

import { AIR, blockIdOf } from '@/game/blocks';
import { meshChunk } from '@/game/mesher';
import { raycastVoxel } from '@/game/raycast';
import { sandboxGenerator, WORLD_HEIGHT } from '@/game/terrain';
import { VoxelWorld } from '@/game/world';

/** Seed 0 world is still procedural, so tests build explicit structures. */
function emptyish(): VoxelWorld {
  // Use a world and clear a known area far above the terrain.
  return new VoxelWorld(sandboxGenerator(1337));
}

describe('VoxelWorld', () => {
  it('applies edits on top of the generated base terrain', () => {
    const world = emptyish();
    const y = WORLD_HEIGHT - 2; // guaranteed air this high up
    expect(world.getBlock(8, y, 8)).toBe(AIR);
    world.setBlock(8, y, 8, blockIdOf('stone'));
    expect(world.getBlock(8, y, 8)).toBe(blockIdOf('stone'));
    world.setBlock(8, y, 8, AIR);
    expect(world.getBlock(8, y, 8)).toBe(AIR);
  });

  it('tracks dirty chunks including neighbours at chunk borders', () => {
    const world = emptyish();
    world.drainDirty();
    const y = WORLD_HEIGHT - 2;
    world.setBlock(16, y, 8, blockIdOf('dirt')); // x=16 → chunk (1,0), border with (0,0)
    const dirty = world.drainDirty();
    expect(dirty).toContain('1,0');
    expect(dirty).toContain('0,0');
    expect(world.drainDirty()).toEqual([]);
  });
});

describe('meshChunk', () => {
  it('emits 6 faces for an isolated block and culls shared faces', () => {
    const world = emptyish();
    const y = WORLD_HEIGHT - 4;

    const before = meshChunk(world, 0, 0).faceCount;
    world.setBlock(4, y, 4, blockIdOf('stone'));
    const single = meshChunk(world, 0, 0).faceCount;
    expect(single - before).toBe(6);

    world.setBlock(5, y, 4, blockIdOf('stone'));
    const pair = meshChunk(world, 0, 0).faceCount;
    // Two adjacent cubes share one face: 12 - 2 = 10 total new faces.
    expect(pair - before).toBe(10);
  });
});

describe('raycastVoxel', () => {
  it('hits a block and reports the adjacent placement cell', () => {
    const world = emptyish();
    const y = WORLD_HEIGHT - 6;
    world.setBlock(10, y, 10, blockIdOf('bricks'));

    const hit = raycastVoxel(
      world,
      { x: 10.5, y: y + 0.5, z: 6.5 },
      { x: 0, y: 0, z: 1 },
      8
    );
    expect(hit).not.toBeNull();
    expect(hit!.block).toEqual({ x: 10, y, z: 10 });
    expect(hit!.adjacent).toEqual({ x: 10, y, z: 9 });
  });

  it('returns null when nothing is in range', () => {
    const world = emptyish();
    const y = WORLD_HEIGHT - 2;
    const hit = raycastVoxel(
      world,
      { x: 8.5, y: y + 0.5, z: 8.5 },
      { x: 0, y: 1, z: 0 }, // straight up into the sky
      6
    );
    expect(hit).toBeNull();
  });
});
