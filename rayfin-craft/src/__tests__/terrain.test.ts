import { describe, expect, it } from 'vitest';

import {
  baseBlockAt,
  spawnPoint,
  terrainHeight,
  WORLD_HEIGHT,
  WORLD_SIZE_X,
  WORLD_SIZE_Z,
} from '@/game/terrain';

describe('terrain generation', () => {
  it('is deterministic for a given seed', () => {
    for (let i = 0; i < 50; i++) {
      const x = (i * 7) % WORLD_SIZE_X;
      const z = (i * 13) % WORLD_SIZE_Z;
      expect(terrainHeight(1337, x, z)).toBe(terrainHeight(1337, x, z));
      expect(baseBlockAt(1337, x, 10, z)).toBe(baseBlockAt(1337, x, 10, z));
    }
  });

  it('differs between seeds', () => {
    let differences = 0;
    for (let x = 0; x < WORLD_SIZE_X; x += 8) {
      for (let z = 0; z < WORLD_SIZE_Z; z += 8) {
        if (terrainHeight(1, x, z) !== terrainHeight(2, x, z)) differences++;
      }
    }
    expect(differences).toBeGreaterThan(0);
  });

  it('keeps heights within world bounds', () => {
    for (let x = 0; x < WORLD_SIZE_X; x += 4) {
      for (let z = 0; z < WORLD_SIZE_Z; z += 4) {
        const h = terrainHeight(1337, x, z);
        expect(h).toBeGreaterThanOrEqual(1);
        expect(h).toBeLessThan(WORLD_HEIGHT);
      }
    }
  });

  it('spawns the player above solid ground', () => {
    const spawn = spawnPoint(1337);
    const ground = terrainHeight(
      1337,
      Math.floor(spawn.x),
      Math.floor(spawn.z)
    );
    expect(spawn.y).toBeGreaterThan(ground);
  });

  it('returns air outside the world bounds', () => {
    expect(baseBlockAt(1337, -1, 5, 5)).toBe(0);
    expect(baseBlockAt(1337, 5, WORLD_HEIGHT + 1, 5)).toBe(0);
    expect(baseBlockAt(1337, 5, 5, WORLD_SIZE_Z)).toBe(0);
  });
});
