import { describe, expect, it } from 'vitest';

import { blockIdOf } from '@/game/blocks';
import { meshChunk } from '@/game/mesher';
import { stepPlayer, type PlayerState } from '@/game/physics';
import { VoxelWorld } from '@/game/world';

const WATER = blockIdOf('water');
const STONE = blockIdOf('stone');
const GRASS = blockIdOf('grass');

/**
 * A tiny lake scenario: stone floor at y<2, water up to y=12 everywhere,
 * except an island column at x>=8 whose ground surface is y=13 (grass on
 * top of stone) — exactly the Fabric Isle shoreline geometry.
 */
function lakeWorld(): VoxelWorld {
  return new VoxelWorld((x, y, z) => {
    if (x < 0 || x >= 96 || z < 0 || z >= 96 || y < 0 || y >= 48) return 0;
    if (x >= 8) {
      if (y < 13) return STONE;
      if (y === 13) return GRASS;
      return 0;
    }
    if (y < 2) return STONE;
    if (y <= 12) return WATER;
    return 0;
  });
}

function makePlayer(x: number, y: number, z: number): PlayerState {
  return { pos: { x, y, z }, vel: { x: 0, y: 0, z: 0 }, onGround: false };
}

describe('water gameplay (regression: fell in and stuck)', () => {
  it('does not treat water as solid ground', () => {
    const world = lakeWorld();
    expect(world.isSolid(4, 10, 4)).toBe(false);
    expect(world.isSolid(10, 13, 4)).toBe(true);
  });

  it('lets a player swim up and breach above the surface', () => {
    const world = lakeWorld();
    const player = makePlayer(4.5, 3, 4.5);
    let maxY = player.pos.y;
    // Hold Space for four seconds.
    for (let t = 0; t < 4; t += 1 / 60) {
      stepPlayer(
        world,
        player,
        { forward: 0, strafe: 0, jump: true, yaw: 0 },
        1 / 60
      );
      maxY = Math.max(maxY, player.pos.y);
    }
    // Water surface is y=13 (top of the y=12 water cell). The shoreline
    // walking surface is y=14 — the player must be able to breach above it.
    expect(maxY).toBeGreaterThan(14.2);
  });

  it('can swim to shore and climb out onto the island', () => {
    const world = lakeWorld();
    // Facing -Z... movement forward along look; use yaw so forward = +X:
    // forward vector is (-sin(yaw), -cos(yaw)); yaw = -PI/2 → (+1, 0).
    const player = makePlayer(6.0, 3, 4.5);
    for (let t = 0; t < 8; t += 1 / 60) {
      stepPlayer(
        world,
        player,
        { forward: 1, strafe: 0, jump: true, yaw: -Math.PI / 2 },
        1 / 60
      );
    }
    // Release the keys and let the player settle on land.
    for (let t = 0; t < 1; t += 1 / 60) {
      stepPlayer(
        world,
        player,
        { forward: 0, strafe: 0, jump: false, yaw: -Math.PI / 2 },
        1 / 60
      );
    }
    // Out of the water, standing on the island surface (y = 14).
    expect(player.pos.x).toBeGreaterThan(8);
    expect(player.pos.y).toBeGreaterThanOrEqual(13.9);
    expect(player.onGround).toBe(true);
  });
});

describe('underwater rendering (regression: see-through world)', () => {
  it('draws solid faces against water so the lake bed is visible', () => {
    const world = lakeWorld();
    // Chunk 0,0 contains the stone floor under water at y=1/y=2 boundary.
    const mesh = meshChunk(world, 0, 0);
    expect(mesh.faceCount).toBeGreaterThan(0);
    // Sanity: the stone floor top face (adjacent to water) must be drawn.
    // Count faces at y=2 (top of floor): positions include y=2 quads.
    let floorTopFaces = 0;
    for (let f = 0; f < mesh.faceCount; f++) {
      const vy = mesh.positions[f * 12 + 1]; // first vertex y of the quad
      const ny = mesh.normals[f * 12 + 1]; // normal y
      if (vy === 2 && ny === 1) floorTopFaces++;
    }
    expect(floorTopFaces).toBeGreaterThan(0);
  });

  it('still culls water-to-water faces', () => {
    const world = lakeWorld();
    const mesh = meshChunk(world, 0, 0);
    // Water top faces exist only at the surface (y=13 quads with +Y normal
    // over water columns), never below it.
    let submergedWaterTops = 0;
    for (let f = 0; f < mesh.faceCount; f++) {
      const vy = mesh.positions[f * 12 + 1];
      const ny = mesh.normals[f * 12 + 1];
      if (ny === 1 && vy > 2 && vy < 13) submergedWaterTops++;
    }
    expect(submergedWaterTops).toBe(0);
  });
});
