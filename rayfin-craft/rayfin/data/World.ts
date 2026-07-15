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
 * World metadata. The base terrain is regenerated deterministically on every
 * client from `seed` (and `kind` selects the generator) — only deltas
 * (BlockEvent rows) are persisted, which keeps the app fully stateless: the
 * Fabric SQL database is the only backend.
 */
@entity()
@role('authenticated', ['read', 'create'])
export class World {
  @uuid() id!: string;
  @text({ min: 1, max: 64 }) name!: string;
  @int() seed!: number;
  /** 'sandbox' = free build; 'learning' = the Fabric Isle guided tour. Null (pre-existing rows) = sandbox. */
  @set({ optional: true }, 'sandbox', 'learning') kind?:
    | 'sandbox'
    | 'learning';
  @text({ optional: true, max: 256 }) description?: string;
  @date() createdAt!: Date;
}
