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
const WALK_SPEED = 5.5;
const FLY_EPSILON = 0.001;

export interface MoveInput {
  forward: number; // -1..1
  strafe: number; // -1..1
  jump: boolean;
  yaw: number; // radians
}

function collides(world: VoxelWorld, px: number, py: number, pz: number): boolean {
  const half = PLAYER_WIDTH / 2;
  const minX = Math.floor(px - half);
  const maxX = Math.floor(px + half);
  const minY = Math.floor(py);
  const maxY = Math.floor(py + PLAYER_HEIGHT);
  const minZ = Math.floor(pz - half);
  const maxZ = Math.floor(pz + half);
  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        if (world.getBlock(x, y, z) !== 0) return true;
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
  dt: number
): void {
  const sin = Math.sin(input.yaw);
  const cos = Math.cos(input.yaw);
  // Forward is -Z in camera space.
  const wishX = (-sin * input.forward + cos * input.strafe) * WALK_SPEED;
  const wishZ = (-cos * input.forward - sin * input.strafe) * WALK_SPEED;

  state.vel.x = wishX;
  state.vel.z = wishZ;
  state.vel.y -= GRAVITY * dt;
  if (input.jump && state.onGround) {
    state.vel.y = JUMP_SPEED;
    state.onGround = false;
  }

  const { pos, vel } = state;

  // X axis
  const nx = pos.x + vel.x * dt;
  if (!collides(world, nx, pos.y, pos.z)) {
    pos.x = nx;
  } else {
    vel.x = 0;
  }

  // Z axis
  const nz = pos.z + vel.z * dt;
  if (!collides(world, pos.x, pos.y, nz)) {
    pos.z = nz;
  } else {
    vel.z = 0;
  }

  // Y axis
  const ny = pos.y + vel.y * dt;
  if (!collides(world, pos.x, ny, pos.z)) {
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
