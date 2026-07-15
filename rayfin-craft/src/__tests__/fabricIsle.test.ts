import { describe, expect, it } from 'vitest';

import { blockIdOf } from '@/game/blocks';
import {
  BRONZE_ROW,
  COSMOS_PEDESTAL,
  CUSTOM_ENDPOINT,
  DASHBOARD_PILLAR,
  EVENTHOUSE_BRONZE,
  EVENTHOUSE_GOLD,
  EVENTHOUSE_SILVER,
  EVENTSTREAM_PILLAR,
  fabricIsleGenerator,
  GOLD_STEP_SLOTS,
  HOT_VALVE,
  ISLANDS,
  isleSpawn,
  ISLE_GROUND,
  LAKE_LEVEL,
  OBELISKS,
  ONELAKE_POST,
  PURVIEW_POST,
  SEMANTIC_MODEL,
  SILVER_SLOTS,
  SOURCE_ISLETS,
  SQL_ENDPOINT,
  VAULT_SLOTS,
  zoneAt,
} from '@/game/fabricIsle';

describe('Fabric Isle generator', () => {
  const gen = fabricIsleGenerator(4242);

  it('is deterministic', () => {
    const gen2 = fabricIsleGenerator(4242);
    for (let i = 0; i < 200; i++) {
      const x = (i * 13) % 96;
      const y = (i * 5) % 48;
      const z = (i * 29) % 96;
      expect(gen(x, y, z)).toBe(gen2(x, y, z));
    }
  });

  it('fills the OneLake with water between islands', () => {
    // A point far from every island/islet centre.
    expect(gen(48, LAKE_LEVEL, 44)).toBe(blockIdOf('water'));
  });

  it('raises grass islands at the tour stops', () => {
    for (const island of ISLANDS) {
      const surface = gen(island.center.x, ISLE_GROUND, island.center.z);
      expect(surface).not.toBe(0); // solid ground (grass/sand/structure)
    }
  });

  it('places the Mirror Bay obelisks (with the SAP ingestion choice)', () => {
    expect(OBELISKS).toHaveLength(3);
    expect(OBELISKS.map((o) => o.mode).sort()).toEqual([
      'choice',
      'mirror',
      'shortcut',
    ]);
    for (const ob of OBELISKS) {
      expect(gen(ob.pos.x, ob.pos.y, ob.pos.z)).toBe(blockIdOf('obelisk'));
    }
  });

  it('pre-builds the Eventstream pillar and Eventhouse medallion on Hot Path Isle', () => {
    expect(
      gen(EVENTSTREAM_PILLAR.x, EVENTSTREAM_PILLAR.y, EVENTSTREAM_PILLAR.z)
    ).toBe(blockIdOf('obelisk'));
    expect(
      gen(EVENTHOUSE_BRONZE.x, EVENTHOUSE_BRONZE.y, EVENTHOUSE_BRONZE.z)
    ).toBe(blockIdOf('bronze'));
    expect(
      gen(EVENTHOUSE_SILVER.x, EVENTHOUSE_SILVER.y, EVENTHOUSE_SILVER.z)
    ).toBe(blockIdOf('silver'));
    expect(gen(EVENTHOUSE_GOLD.x, EVENTHOUSE_GOLD.y, EVENTHOUSE_GOLD.z)).toBe(
      blockIdOf('gold')
    );
  });

  it('places the four consumption stations on Intelligence Isle', () => {
    for (const station of [
      SEMANTIC_MODEL,
      SQL_ENDPOINT,
      CUSTOM_ENDPOINT,
      DASHBOARD_PILLAR,
    ]) {
      expect(gen(station.x, station.y, station.z)).toBe(blockIdOf('obelisk'));
    }
  });

  it('builds the governance posts (Purview + OneLake security)', () => {
    for (const post of [PURVIEW_POST, ONELAKE_POST]) {
      expect(gen(post.x, post.y, post.z)).toBe(blockIdOf('obelisk'));
      expect(gen(post.x, post.y + 1, post.z)).toBe(blockIdOf('obelisk'));
    }
  });

  it('builds the medallion terraces: bronze pre-placed, silver/gold empty', () => {
    for (const c of BRONZE_ROW) {
      expect(gen(c.x, c.y, c.z)).toBe(blockIdOf('bronze'));
    }
    for (const c of [...SILVER_SLOTS, ...GOLD_STEP_SLOTS]) {
      expect(gen(c.x, c.y, c.z)).toBe(0); // player fills these
      expect(gen(c.x, c.y - 1, c.z)).toBe(blockIdOf('marble')); // terrace step
    }
    expect(gen(HOT_VALVE.x, HOT_VALVE.y, HOT_VALVE.z)).toBe(
      blockIdOf('obelisk')
    );
    expect(gen(COSMOS_PEDESTAL.x, COSMOS_PEDESTAL.y, COSMOS_PEDESTAL.z)).toBe(
      blockIdOf('obelisk')
    );
  });

  it('places vendor totems on the unreachable source islets', () => {
    for (const islet of SOURCE_ISLETS) {
      expect(gen(islet.center.x, ISLE_GROUND + 1, islet.center.z)).toBe(
        islet.totem
      );
    }
  });

  it('keeps the vault slots empty for the player to fill', () => {
    for (const slot of VAULT_SLOTS) {
      expect(gen(slot.x, slot.y, slot.z)).toBe(0);
    }
  });

  it('spawns on the Welcome Plaza island', () => {
    const spawn = isleSpawn();
    expect(zoneAt(spawn.x, spawn.z)?.id).toBe('plaza');
    // Ground below the spawn is solid.
    expect(
      gen(Math.floor(spawn.x), ISLE_GROUND, Math.floor(spawn.z))
    ).not.toBe(0);
  });
});
