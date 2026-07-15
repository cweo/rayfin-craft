import { entity, role, text, int, date, uuid } from '@microsoft/rayfin-core';

/**
 * World metadata. The base terrain is regenerated deterministically on every
 * client from `seed` — only deltas (BlockEvent rows) are persisted, which
 * keeps the app fully stateless: the Fabric SQL database is the only backend.
 */
@entity()
@role('authenticated', ['read', 'create'])
export class World {
  @uuid() id!: string;
  @text({ min: 1, max: 64 }) name!: string;
  @int() seed!: number;
  @date() createdAt!: Date;
}
