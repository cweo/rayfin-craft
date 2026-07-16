import {
  AGENT_PILLAR,
  BRONZE_ROW,
  GOLD_STEP_SLOTS,
  OBELISKS,
  ONTOLOGY_SLOTS,
  SILVER_SLOTS,
} from './fabricIsle';

/**
 * The four in-game stations backed by REAL Fabric items in the workspace:
 * pressing E near them opens the corresponding live screen.
 */
export type LiveScreenKind =
  | 'mirror-terminal'
  | 'medallion-dashboard'
  | 'agent-direct'
  | 'agent-ontology';

/** Which live Fabric screen a block interaction should open, if any. */
export function liveScreenAt(block: {
  x: number;
  y: number;
  z: number;
}): LiveScreenKind | null {
  const near = (p: { x: number; z: number }, tol: number) =>
    Math.hypot(p.x - block.x, p.z - block.z) <= tol;
  const sqlObelisk = OBELISKS.find((o) => o.sourceId === 'src-sqldb');
  if (sqlObelisk && near(sqlObelisk.pos, 2.5)) return 'mirror-terminal';
  if (
    [...BRONZE_ROW, ...SILVER_SLOTS, ...GOLD_STEP_SLOTS].some((c) => near(c, 2))
  ) {
    return 'medallion-dashboard';
  }
  // The pedestal wins over the pillar when the player is close to both —
  // the ontology comparison is the finale objective.
  if (ONTOLOGY_SLOTS.some((c) => near(c, 2.5))) return 'agent-ontology';
  if (near(AGENT_PILLAR, 2.5)) return 'agent-direct';
  return null;
}
