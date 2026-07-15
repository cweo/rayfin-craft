import {
  entity,
  role,
  text,
  int,
  date,
  uuid,
  set,
} from '@microsoft/rayfin-core';

/**
 * Append-only log of world changes. Doubles as the per-user game history:
 * every dig/place is stamped with the Fabric user id (`claims.sub`).
 *
 * Row-level security: any authenticated player can read the shared world,
 * but can only append events as themselves.
 */
@entity()
@role('authenticated', 'read')
@role('authenticated', 'create', {
  policy: (claims, item) => claims.sub.eq(item.user_id),
})
export class BlockEvent {
  @uuid() id!: string;
  @text() world_id!: string;
  @int() x!: number;
  @int() y!: number;
  @int() z!: number;
  /** Block placed, or for digs the block that was removed. */
  @text({ min: 1, max: 32 }) blockType!: string;
  @set('place', 'dig') action!: 'place' | 'dig';
  @text() user_id!: string;
  @date() createdAt!: Date;
}
