import {
  entity,
  role,
  text,
  decimal,
  date,
  uuid,
} from '@microsoft/rayfin-core';

/**
 * Player presence and identity. One row per Fabric user; the client
 * heartbeats position + `lastSeenAt` about once a second, and everyone
 * polls for rows seen in the last few seconds to render remote avatars.
 *
 * Row-level security: everyone authenticated can see who's online, but a
 * player can only create/update their own row.
 */
@entity()
@role('authenticated', 'read')
@role('authenticated', ['create', 'update'], {
  policy: (claims, item) => claims.sub.eq(item.user_id),
})
export class Player {
  @uuid() id!: string;
  @text({ unique: true, max: 255 }) user_id!: string;
  @text({ min: 1, max: 64 }) displayName!: string;
  @decimal() posX!: number;
  @decimal() posY!: number;
  @decimal() posZ!: number;
  @decimal() yaw!: number;
  @decimal({ optional: true }) pitch?: number;
  @date() lastSeenAt!: Date;
}
