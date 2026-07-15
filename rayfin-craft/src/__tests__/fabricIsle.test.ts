import { describe, expect, it } from 'vitest';

import { blockIdOf } from '@/game/blocks';
import {
  fabricIsleGenerator,
  ISLANDS,
  isleSpawn,
  ISLE_GROUND,
  LAKE_LEVEL,
  OBELISKS,
  SOURCE_ISLETS,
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

  it('places the Mirror Bay obelisks', () => {
    for (const ob of OBELISKS) {
      expect(gen(ob.pos.x, ob.pos.y, ob.pos.z)).toBe(blockIdOf('obelisk'));
    }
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
