import { describe, expect, it } from 'vitest';

import {
  AGENT_PILLAR,
  GOLD_STEP_SLOTS,
  OBELISKS,
  ONTOLOGY_SLOTS,
} from '@/game/fabricIsle';
import { liveScreenAt } from '@/game/liveStations';

describe('liveScreenAt — stations backed by real Fabric items', () => {
  it('opens the mirror terminal at the SQL DB obelisk only', () => {
    const sqlObelisk = OBELISKS.find((o) => o.sourceId === 'src-sqldb')!;
    expect(
      liveScreenAt({ ...sqlObelisk.pos, y: sqlObelisk.pos.y + 1 })
    ).toBe('mirror-terminal');
    const s3 = OBELISKS.find((o) => o.sourceId === 'src-s3')!;
    expect(liveScreenAt({ ...s3.pos, y: s3.pos.y + 1 })).toBeNull();
  });

  it('opens the medallion dashboard on the terrace slots', () => {
    expect(liveScreenAt(GOLD_STEP_SLOTS[0])).toBe('medallion-dashboard');
  });

  it('opens the agent consoles at the pillar and the ontology pedestal', () => {
    expect(liveScreenAt(AGENT_PILLAR)).toBe('agent-direct');
    expect(liveScreenAt(ONTOLOGY_SLOTS[0])).toBe('agent-ontology');
  });

  it('upgrades the pillar to the ontology agent once the ontology is wired', () => {
    expect(liveScreenAt(AGENT_PILLAR, true)).toBe('agent-ontology');
    expect(liveScreenAt(ONTOLOGY_SLOTS[0], true)).toBe('agent-ontology');
  });

  it('returns null away from any station', () => {
    expect(liveScreenAt({ x: 48, y: 14, z: 12 })).toBeNull();
  });
});
