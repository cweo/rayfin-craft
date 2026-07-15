import { blockIdOf, isSolidBlock } from './blocks';
import { WORLD_HEIGHT, WORLD_SIZE_X, WORLD_SIZE_Z } from './terrain';
import type { VoxelWorld } from './world';

export interface PlayerState {
  pos: { x: number; y: number; z: number };
  vel: { x: number; y: number; z: number };
  onGround: boolean;
}

export const PLAYER_WIDTH = 0.6;
export const PLAYER_HEIGHT = 1.8;
export const EYE_HEIGHT = 1.62;

const GRAVITY = 24;
const JUMP_SPEED = 8.5;
/** Fast enough to breach the surface and land on a 1-block shoreline. */
const SWIM_UP_SPEED = 9;
const WALK_SPEED = 5.5;
const FLY_EPSILON = 0.001;

export interface MoveInput {
  forward: number; // -1..1
  strafe: number; // -1..1
  jump: boolean;
  yaw: number; // radians
}

/** Extra collision test (e.g. quest barrier walls). */
export type ExtraCollider = (
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number
) => boolean;

function collides(
  world: VoxelWorld,
  px: number,
  py: number,
  pz: number,
  extra?: ExtraCollider
): boolean {
  const half = PLAYER_WIDTH / 2;
  if (
    extra &&
    extra(px - half, py, pz - half, px + half, py + PLAYER_HEIGHT, pz + half)
  ) {
    return true;
  }
  const minX = Math.floor(px - half);
  const maxX = Math.floor(px + half);
  const minY = Math.floor(py);
  const maxY = Math.floor(py + PLAYER_HEIGHT);
  const minZ = Math.floor(pz - half);
  const maxZ = Math.floor(pz + half);
  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        if (isSolidBlock(world.getBlock(x, y, z))) return true;
      }
    }
  }
  return false;
}

/**
 * Axis-separated AABB movement: integrate velocity, then resolve each axis
 * independently so the player slides along walls minetest-style.
 */
export function stepPlayer(
  world: VoxelWorld,
  state: PlayerState,
  input: MoveInput,
  dt: number,
  extra?: ExtraCollider
): void {
  const sin = Math.sin(input.yaw);
  const cos = Math.cos(input.yaw);
  // Forward is -Z in camera space.
  const wishX = (-sin * input.forward + cos * input.strafe) * WALK_SPEED;
  const wishZ = (-cos * input.forward - sin * input.strafe) * WALK_SPEED;

  // Swimming: buoyant, slow sink, Space swims up strongly enough to breach
  // the surface and climb onto a 1-block shoreline — the lake can't trap you.
  const waterId = blockIdOf('water');
  const blockAtOffset = (dy: number) =>
    world.getBlock(
      Math.floor(state.pos.x),
      Math.floor(state.pos.y + dy),
      Math.floor(state.pos.z)
    );
  const inWater =
    blockAtOffset(0.2) === waterId || blockAtOffset(0.9) === waterId;

  state.vel.x = inWater ? wishX * 0.7 : wishX;
  state.vel.z = inWater ? wishZ * 0.7 : wishZ;
  if (inWater) {
    state.vel.y = input.jump ? SWIM_UP_SPEED : Math.max(state.vel.y - 8 * dt, -2.5);
    state.onGround = false;
  } else {
    state.vel.y -= GRAVITY * dt;
    if (input.jump && state.onGround) {
      state.vel.y = JUMP_SPEED;
      state.onGround = false;
    }
  }

  const { pos, vel } = state;

  // X axis
  const nx = pos.x + vel.x * dt;
  if (!collides(world, nx, pos.y, pos.z, extra)) {
    pos.x = nx;
  } else {
    vel.x = 0;
  }

  // Z axis
  const nz = pos.z + vel.z * dt;
  if (!collides(world, pos.x, pos.y, nz, extra)) {
    pos.z = nz;
  } else {
    vel.z = 0;
  }

  // Y axis
  const ny = pos.y + vel.y * dt;
  if (!collides(world, pos.x, ny, pos.z, extra)) {
    pos.y = ny;
    state.onGround = false;
  } else {
    if (vel.y < 0) state.onGround = true;
    vel.y = 0;
  }

  // Keep inside world bounds; respawn if fallen out.
  const half = PLAYER_WIDTH / 2 + FLY_EPSILON;
  pos.x = Math.min(Math.max(pos.x, half), WORLD_SIZE_X - half);
  pos.z = Math.min(Math.max(pos.z, half), WORLD_SIZE_Z - half);
  if (pos.y < -12) {
    pos.y = WORLD_HEIGHT + 2;
    vel.y = 0;
  }
}
