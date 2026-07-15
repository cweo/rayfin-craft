import { AIR, blockIdOf } from './blocks';
import { hash2 } from './noise';
import { inBounds, WORLD_SIZE_X, WORLD_SIZE_Z } from './terrain';
import type { BlockGenerator } from './world';

/**
 * Fabric Isle — the learning world. The geography IS the Fabric
 * architecture diagram: OneLake is the literal central lake, and each
 * island teaches one concept of the guided tour:
 *
 *   Welcome Plaza → Mirror Bay (shortcuts/mirroring) → Ingest Docks
 *   (pipelines) → Engine Forge (compute engines) → The Vault (databases)
 *   → Agent Observatory (data agents + ontologies)
 *
 * Everything here is deterministic code — no database seeding. Only
 * player actions (BlockEvents) and QuestProgress rows are persisted.
 */

const ID_GRASS = blockIdOf('grass');
const ID_DIRT = blockIdOf('dirt');
const ID_STONE = blockIdOf('stone');
const ID_SAND = blockIdOf('sand');
const ID_WATER = blockIdOf('water');
const ID_PLANK = blockIdOf('plank');
const ID_MARBLE = blockIdOf('marble');
const ID_OBELISK = blockIdOf('obelisk');
const ID_CRATE = blockIdOf('crate');
const ID_FORGE = blockIdOf('forge');
const ID_BRICKS = blockIdOf('bricks');
const ID_WOOD = blockIdOf('wood');
const ID_BRONZE = blockIdOf('bronze');

export const LAKE_LEVEL = 12; // water surface y
export const ISLE_GROUND = 13; // island walking surface is at y = ISLE_GROUND

export interface IsleZone {
  id: string;
  label: string;
  center: { x: number; z: number };
  radius: number;
}

/** Main islands, in tour order. */
export const ISLANDS: IsleZone[] = [
  { id: 'plaza', label: 'Welcome Plaza', center: { x: 48, z: 14 }, radius: 9 },
  { id: 'mirror-bay', label: 'Mirror Bay', center: { x: 20, z: 30 }, radius: 11 },
  { id: 'cold-path', label: 'Cold Path Isle', center: { x: 22, z: 62 }, radius: 10 },
  { id: 'hot-path', label: 'Hot Path Isle', center: { x: 40, z: 88 }, radius: 7 },
  { id: 'engine-forge', label: 'Engine Forge', center: { x: 56, z: 76 }, radius: 10 },
  { id: 'vault', label: 'The Vault', center: { x: 76, z: 58 }, radius: 10 },
  { id: 'observatory', label: 'Agent Observatory', center: { x: 78, z: 22 }, radius: 10 },
];

/** Unreachable source islets across the water (Mirror Bay quest). */
export const SOURCE_ISLETS: Array<IsleZone & { totem: number }> = [
  { id: 'src-s3', label: 'Amazon S3', center: { x: 5, z: 16 }, radius: 3, totem: ID_WOOD },
  { id: 'src-sqldb', label: 'Azure SQL Database', center: { x: 4, z: 34 }, radius: 3, totem: ID_BRICKS },
  { id: 'src-sap', label: 'SAP', center: { x: 6, z: 52 }, radius: 3, totem: ID_STONE },
  { id: 'src-iot', label: 'IoT Sensors', center: { x: 10, z: 68 }, radius: 3, totem: ID_OBELISK },
];

/** Bridges (plank paths at ISLE_GROUND) connecting islands in tour order. */
const BRIDGES: Array<[{ x: number; z: number }, { x: number; z: number }]> =
  [];
for (let i = 0; i < ISLANDS.length - 1; i++) {
  BRIDGES.push([ISLANDS[i].center, ISLANDS[i + 1].center]);
}

// ----- quest anchors (used by the generator AND the quest manifest) --------

/** Mirror Bay: obelisks on the west shore, one per source islet. */
export const OBELISKS = SOURCE_ISLETS.map((islet, i) => ({
  sourceId: islet.id,
  sourceLabel: islet.label,
  /** Kind of ingestion this obelisk demonstrates. */
  mode: (islet.id === 'src-s3'
    ? 'shortcut'
    : islet.id === 'src-iot'
      ? 'stream'
      : 'mirror') as 'shortcut' | 'mirror' | 'stream',
  pos: { x: 14, y: ISLE_GROUND + 1, z: 22 + i * 5 },
  /** Where the ghost hologram replica materializes. */
  ghostAt: { x: 16, y: ISLE_GROUND + 1, z: 22 + i * 5 },
}));

/**
 * Cold Path Isle — batch ingestion + medallion. A pipeline feeds the
 * bronze terrace in big scheduled batches; the player refines upward
 * (bronze → silver → gold).
 */
export const PIPE_ROUTE: Array<{ x: number; y: number; z: number }> = [
  { x: 22, y: ISLE_GROUND + 1, z: 58 },
  { x: 23, y: ISLE_GROUND + 1, z: 59 },
  { x: 24, y: ISLE_GROUND + 1, z: 60 },
  { x: 25, y: ISLE_GROUND + 1, z: 61 },
];

/** Bronze terrace: raw data pre-placed by the pipeline (generator). */
export const BRONZE_ROW: Array<{ x: number; y: number; z: number }> = [
  { x: 26, y: ISLE_GROUND + 1, z: 62 },
  { x: 27, y: ISLE_GROUND + 1, z: 62 },
  { x: 28, y: ISLE_GROUND + 1, z: 62 },
];

/** Silver terrace slots (one step up): cleaned data. */
export const SILVER_SLOTS: Array<{ x: number; y: number; z: number }> = [
  { x: 26, y: ISLE_GROUND + 2, z: 64 },
  { x: 27, y: ISLE_GROUND + 2, z: 64 },
  { x: 28, y: ISLE_GROUND + 2, z: 64 },
];

/** Gold terrace slots (top step): curated, business-ready data. */
export const GOLD_STEP_SLOTS: Array<{ x: number; y: number; z: number }> = [
  { x: 26, y: ISLE_GROUND + 3, z: 66 },
  { x: 27, y: ISLE_GROUND + 3, z: 66 },
  { x: 28, y: ISLE_GROUND + 3, z: 66 },
];

/**
 * Hot Path Isle — streaming. The valve opens a continuous trickle of
 * small event packets from the IoT islet straight to the live dashboard.
 */
export const HOT_VALVE = { x: 37, y: ISLE_GROUND + 1, z: 87 };
export const DASHBOARD_PILLAR = { x: 43, y: ISLE_GROUND + 1, z: 88 };

/** The Vault's NoSQL neighbour: Cosmos DB document pedestal. */
export const COSMOS_PEDESTAL = { x: 80, y: ISLE_GROUND + 1, z: 63 };

/** Animated data-flow paths (batch vs stream — the whole point!). */
export const COLD_FLOW_PATH = [
  { x: 16, y: ISLE_GROUND + 1.6, z: 66 },
  { x: 21, y: ISLE_GROUND + 1.6, z: 66 },
  { x: 22, y: ISLE_GROUND + 1.8, z: 58 },
  { x: 25, y: ISLE_GROUND + 1.8, z: 61 },
  { x: 27, y: ISLE_GROUND + 1.8, z: 62 },
];

export const HOT_FLOW_PATH = [
  { x: 10, y: ISLE_GROUND + 4, z: 68 },
  { x: 22, y: ISLE_GROUND + 7, z: 80 },
  { x: 37, y: ISLE_GROUND + 3, z: 87 },
  { x: 43, y: ISLE_GROUND + 3, z: 88 },
];

/** Engine Forge: three forges fed by one shared hopper. */
export const FORGES = [
  { engine: 'Spark', inlet: { x: 47, y: ISLE_GROUND + 1, z: 72 } },
  { engine: 'SQL', inlet: { x: 52, y: ISLE_GROUND + 1, z: 70 } },
  { engine: 'KQL', inlet: { x: 57, y: ISLE_GROUND + 1, z: 72 } },
].map((f) => ({ ...f }));

export const HOPPER = { x: 52, y: ISLE_GROUND + 1, z: 78 };

/** The Vault: 3×3 shelf slots to fill with gold blocks. */
export const VAULT_SLOTS: Array<{ x: number; y: number; z: number }> = [];
for (let dy = 0; dy < 3; dy++) {
  for (let dx = 0; dx < 3; dx++) {
    VAULT_SLOTS.push({ x: 73 + dx, y: ISLE_GROUND + 1 + dy, z: 61 });
  }
}

/** Agent Observatory: the agent pillar and the ontology pedestal slots. */
export const AGENT_PILLAR = { x: 78, y: ISLE_GROUND + 1, z: 20 };
export const ONTOLOGY_SLOTS: Array<{ x: number; y: number; z: number }> = [
  { x: 75, y: ISLE_GROUND + 1, z: 25 },
  { x: 77, y: ISLE_GROUND + 1, z: 26 },
  { x: 79, y: ISLE_GROUND + 1, z: 25 },
];

export function isleSpawn(): { x: number; y: number; z: number } {
  return {
    x: ISLANDS[0].center.x + 0.5,
    y: ISLE_GROUND + 2,
    z: ISLANDS[0].center.z + 0.5,
  };
}

// ----- structure map --------------------------------------------------------

function buildStructures(): Map<string, number> {
  const s = new Map<string, number>();
  const put = (x: number, y: number, z: number, id: number) =>
    s.set(`${x},${y},${z}`, id);
  const g = ISLE_GROUND;

  // Welcome Plaza: marble circle + signpost pillar.
  {
    const { x, z } = ISLANDS[0].center;
    for (let dx = -2; dx <= 2; dx++)
      for (let dz = -2; dz <= 2; dz++)
        if (Math.abs(dx) + Math.abs(dz) <= 3) put(x + dx, g, z + dz, ID_MARBLE);
    put(x, g + 1, z - 3, ID_WOOD);
    put(x, g + 2, z - 3, ID_WOOD);
  }

  // Mirror Bay: obelisk pillars on marble pads.
  for (const ob of OBELISKS) {
    put(ob.pos.x, g, ob.pos.z, ID_MARBLE);
    put(ob.pos.x, g + 1, ob.pos.z, ID_OBELISK);
    put(ob.pos.x, g + 2, ob.pos.z, ID_OBELISK);
    put(ob.pos.x, g + 3, ob.pos.z, ID_OBELISK);
  }
  // "The ETL era" ruin: rusted half-built conveyor of stone/planks.
  for (let i = 0; i < 5; i++) {
    put(12 + i, g + (i % 2 === 0 ? 1 : 0), 42, i % 2 === 0 ? ID_STONE : ID_PLANK);
  }

  // Cold Path Isle: plank pier + crates, batch trench, medallion terraces.
  {
    for (let i = 0; i < 6; i++) put(20 - i, g, 66, ID_PLANK);
    put(21, g + 1, 65, ID_CRATE);
    put(21, g + 1, 67, ID_CRATE);
    put(21, g + 2, 66, ID_CRATE);
    put(20, g + 1, 66, ID_CRATE);
    // Trench markers: dirt outline under each pipe cell.
    for (const c of PIPE_ROUTE) put(c.x, c.y - 1, c.z, ID_DIRT);
    // Bronze terrace: raw data already delivered by the pipeline.
    for (const c of BRONZE_ROW) put(c.x, c.y, c.z, ID_BRONZE);
    // Silver + gold terraces: marble steps with empty slots on top.
    for (const c of SILVER_SLOTS) put(c.x, c.y - 1, c.z, ID_MARBLE);
    for (const c of GOLD_STEP_SLOTS) {
      put(c.x, c.y - 1, c.z, ID_MARBLE);
      put(c.x, c.y - 2, c.z, ID_MARBLE);
    }
  }

  // Hot Path Isle: the valve and the live dashboard it feeds.
  {
    put(HOT_VALVE.x, g, HOT_VALVE.z, ID_BRICKS);
    put(HOT_VALVE.x, g + 1, HOT_VALVE.z, ID_OBELISK);
    put(DASHBOARD_PILLAR.x, g + 1, DASHBOARD_PILLAR.z, ID_MARBLE);
    put(DASHBOARD_PILLAR.x, g + 2, DASHBOARD_PILLAR.z, ID_OBELISK);
  }

  // Engine Forge: three 3×3×3 forge shells with an opening, + hopper crates.
  for (const f of FORGES) {
    const { x, z } = { x: f.inlet.x, z: f.inlet.z - 2 };
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dy = 0; dy < 3; dy++) {
          const edge = Math.abs(dx) === 1 || Math.abs(dz) === 1 || dy === 2;
          const isOpening = dz === 1 && dx === 0 && dy < 2;
          if (edge && !isOpening) put(x + dx, g + 1 + dy, z + dz, ID_FORGE);
        }
      }
    }
  }
  put(HOPPER.x - 1, ISLE_GROUND + 1, HOPPER.z, ID_CRATE);
  put(HOPPER.x + 1, ISLE_GROUND + 1, HOPPER.z, ID_CRATE);
  put(HOPPER.x, ISLE_GROUND + 1, HOPPER.z + 1, ID_CRATE);

  // The Vault: marble shell wall behind the 3×3 slot grid, plus the
  // Cosmos DB document pedestal next door.
  {
    for (let dx = -1; dx <= 3; dx++) {
      for (let dy = 0; dy <= 4; dy++) {
        put(73 + dx, g + dy, 62, ID_MARBLE); // back wall
      }
    }
    for (let dx = 0; dx < 3; dx++) put(73 + dx, g, 61, ID_MARBLE); // floor strip
    put(COSMOS_PEDESTAL.x, g, COSMOS_PEDESTAL.z, ID_MARBLE);
    put(COSMOS_PEDESTAL.x, COSMOS_PEDESTAL.y, COSMOS_PEDESTAL.z, ID_OBELISK);
  }

  // Agent Observatory: marble platform, agent pillar, ontology pedestal.
  {
    const { x, z } = ISLANDS[5].center;
    for (let dx = -3; dx <= 3; dx++)
      for (let dz = -3; dz <= 3; dz++)
        if (dx * dx + dz * dz <= 10) put(x + dx, g, z + dz, ID_MARBLE);
    put(AGENT_PILLAR.x, g + 1, AGENT_PILLAR.z, ID_OBELISK);
    put(AGENT_PILLAR.x, g + 2, AGENT_PILLAR.z, ID_OBELISK);
    for (const slot of ONTOLOGY_SLOTS) put(slot.x, slot.y - 1, slot.z, ID_MARBLE);
  }

  // Source islet totems (unreachable, decorative).
  for (const islet of SOURCE_ISLETS) {
    const { x, z } = islet.center;
    put(x, g + 1, z, islet.totem);
    put(x, g + 2, z, islet.totem);
    put(x, g + 3, z, ID_OBELISK);
  }

  // Bridges: 2-wide plank paths between island centers.
  for (const [a, b] of BRIDGES) {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z));
    for (let i = 0; i <= steps; i++) {
      const x = Math.round(a.x + ((b.x - a.x) * i) / steps);
      const z = Math.round(a.z + ((b.z - a.z) * i) / steps);
      put(x, g, z, ID_PLANK);
      put(x + 1, g, z, ID_PLANK);
    }
  }

  return s;
}

let structureCache: Map<string, number> | null = null;

function islandAt(x: number, z: number, seed: number): IsleZone | null {
  for (const island of [...ISLANDS, ...SOURCE_ISLETS]) {
    const dx = x - island.center.x;
    const dz = z - island.center.z;
    const wobble = hash2(seed, x, z) * 1.5;
    if (Math.hypot(dx, dz) <= island.radius - wobble * 0.4) return island;
  }
  return null;
}

/** Generator for the Fabric Isle learning world. */
export function fabricIsleGenerator(seed: number): BlockGenerator {
  if (!structureCache) structureCache = buildStructures();
  const structures = structureCache;

  return (x, y, z) => {
    if (!inBounds(x, y, z)) return AIR;

    const structure = structures.get(`${x},${y},${z}`);
    if (structure !== undefined) return structure;

    const island = islandAt(x, z, seed);
    if (island) {
      if (y < ISLE_GROUND - 3) return ID_STONE;
      if (y < ISLE_GROUND) return ID_DIRT;
      if (y === ISLE_GROUND) {
        // Beach fringe near the water line.
        const edge =
          Math.hypot(x - island.center.x, z - island.center.z) >
          island.radius - 2.2;
        return edge ? ID_SAND : ID_GRASS;
      }
      return AIR;
    }

    // OneLake: water everywhere else up to the lake level.
    if (y <= LAKE_LEVEL) return y < 3 ? ID_STONE : ID_WATER;
    return AIR;
  };
}

/** All zones (for HUD labels), islands first. */
export function zoneAt(x: number, z: number): IsleZone | null {
  for (const island of ISLANDS) {
    if (
      Math.hypot(x - island.center.x, z - island.center.z) <= island.radius
    ) {
      return island;
    }
  }
  return null;
}

export { WORLD_SIZE_X, WORLD_SIZE_Z };
