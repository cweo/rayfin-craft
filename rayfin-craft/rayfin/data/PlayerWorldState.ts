import {
  entity,
  role,
  text,
  decimal,
  int,
  date,
  uuid,
} from '@microsoft/rayfin-core';

/**
 * Per-world player state: pose, presence heartbeat, and earned XP.
 * One row per (user, world) — Fabric Apps doesn't support composite unique
 * keys, so `key` is the synthetic unique 'user_id:world_id'.
 *
 * RLS: anyone authenticated can read (presence + leaderboard); players can
 * only create/update their own rows.
 */
@entity()
@role('authenticated', 'read')
@role('authenticated', ['create', 'update'], {
  policy: (claims, item) => claims.sub.eq(item.user_id),
})
export class PlayerWorldState {
  @uuid() id!: string;
  @text({ unique: true, max: 255 }) key!: string;
  @text({ max: 255 }) user_id!: string;
  @text({ max: 64 }) world_id!: string;
  @text({ min: 1, max: 64 }) displayName!: string;
  @decimal() posX!: number;
  @decimal() posY!: number;
  @decimal() posZ!: number;
  @decimal() yaw!: number;
  @decimal({ optional: true }) pitch?: number;
  @int() xp!: number;
  @date() lastSeenAt!: Date;
}
