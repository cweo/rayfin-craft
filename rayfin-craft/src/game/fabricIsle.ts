import { AIR, blockIdOf } from './blocks';
import { hash2 } from './noise';
import { inBounds, WORLD_SIZE_X, WORLD_SIZE_Z } from './terrain';
import type { BlockGenerator } from './world';

/**
 * Fabric Isle — the learning world. The geography IS the Fabric
 * architecture diagram: OneLake is the literal central lake, and each
 * island teaches one concept of the guided tour:
 *
 *   Welcome Plaza → Mirror Bay (sources: shortcut / mirror / zero-copy
 *   share / eventstream) → in PARALLEL: Cold Path Isle (Lakehouse
 *   medallion) and Hot Path Isle (Eventstream → Eventhouse medallion) →
 *   Engine Forge (compute engines) → The Vault (SQL + Cosmos DB) →
 *   Intelligence Isle (semantic model, SQL endpoint, custom endpoints,
 *   live dashboard) → Agent Observatory (data agents + ontologies)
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
const ID_SILVER = blockIdOf('silver');
const ID_GOLD = blockIdOf('gold');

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
  { id: 'plaza', label: 'Welcome Plaza', center: { x: 48, z: 12 }, radius: 8 },
  { id: 'mirror-bay', label: 'Mirror Bay', center: { x: 20, z: 32 }, radius: 11 },
  { id: 'cold-path', label: 'Cold Path Isle — Lakehouse', center: { x: 18, z: 64 }, radius: 10 },
  { id: 'hot-path', label: 'Hot Path Isle — Real-Time', center: { x: 44, z: 60 }, radius: 10 },
  { id: 'engine-forge', label: 'Engine Forge', center: { x: 56, z: 86 }, radius: 9 },
  { id: 'vault', label: 'The Vault', center: { x: 80, z: 70 }, radius: 9 },
  { id: 'intelligence', label: 'Intelligence Isle', center: { x: 82, z: 44 }, radius: 9 },
  { id: 'observatory', label: 'Agent Observatory', center: { x: 78, z: 16 }, radius: 9 },
];

/**
 * Bridges — explicit topology: Mirror Bay fans out to BOTH the cold and
 * hot paths in parallel (that's the lesson), the two paths link to each
 * other, and the tour continues from the hot isle.
 */
export const BRIDGES: Array<[string, string]> = [
  ['plaza', 'mirror-bay'],
  ['mirror-bay', 'cold-path'],
  ['mirror-bay', 'hot-path'],
  ['cold-path', 'hot-path'],
  ['hot-path', 'engine-forge'],
  ['engine-forge', 'vault'],
  ['vault', 'intelligence'],
  ['intelligence', 'observatory'],
];

export function islandById(id: string): IsleZone {
  const island = ISLANDS.find((i) => i.id === id);
  if (!island) throw new Error(`Unknown island: ${id}`);
  return island;
}

/** Unreachable source islets across the water. */
export const SOURCE_ISLETS: Array<IsleZone & { totem: number }> = [
  { id: 'src-s3', label: 'Amazon S3', center: { x: 4, z: 18 }, radius: 3, totem: ID_WOOD },
  { id: 'src-sqldb', label: 'Azure SQL Database', center: { x: 3, z: 32 }, radius: 3, totem: ID_BRICKS },
  { id: 'src-sap', label: 'SAP', center: { x: 5, z: 46 }, radius: 3, totem: ID_STONE },
  // The IoT sensors sit right off the Hot Path Isle's shore.
  { id: 'src-iot', label: 'IoT Sensors', center: { x: 44, z: 44 }, radius: 3, totem: ID_OBELISK },
];

// ----- quest anchors (used by the generator AND the quest manifest) --------

/** Mirror Bay: obelisks on the west shore, one per lake-side source. */
export const OBELISKS = SOURCE_ISLETS.filter((s) => s.id !== 'src-iot').map(
  (islet, i) => ({
    sourceId: islet.id,
    sourceLabel: islet.label,
    /** Kind of ingestion this obelisk demonstrates. */
    mode: (islet.id === 'src-s3'
      ? 'shortcut'
      : islet.id === 'src-sap'
        ? 'choice' // mirror OR zero-copy share (SAP BDC Connect)
        : 'mirror') as 'shortcut' | 'mirror' | 'choice',
    pos: { x: 13, y: ISLE_GROUND + 1, z: 26 + i * 6 },
    /** Where the ghost hologram replica materializes. */
    ghostAt: { x: 15, y: ISLE_GROUND + 1, z: 26 + i * 6 },
  })
);

/**
 * Cold Path Isle — the LAKEHOUSE. A pipeline feeds big scheduled batches
 * into the Lakehouse medallion terraces the player refines by hand.
 */
export const PIPE_ROUTE: Array<{ x: number; y: number; z: number }> = [
  { x: 12, y: ISLE_GROUND + 1, z: 60 },
  { x: 13, y: ISLE_GROUND + 1, z: 61 },
  { x: 14, y: ISLE_GROUND + 1, z: 62 },
  { x: 15, y: ISLE_GROUND + 1, z: 63 },
];

/** Bronze terrace: raw data pre-placed by the pipeline (generator). */
export const BRONZE_ROW: Array<{ x: number; y: number; z: number }> = [
  { x: 16, y: ISLE_GROUND + 1, z: 64 },
  { x: 17, y: ISLE_GROUND + 1, z: 64 },
  { x: 18, y: ISLE_GROUND + 1, z: 64 },
];

/** Silver terrace slots (one step up): cleaned data. */
export const SILVER_SLOTS: Array<{ x: number; y: number; z: number }> = [
  { x: 16, y: ISLE_GROUND + 2, z: 66 },
  { x: 17, y: ISLE_GROUND + 2, z: 66 },
  { x: 18, y: ISLE_GROUND + 2, z: 66 },
];

/** Gold terrace slots (top step): curated, business-ready data. */
export const GOLD_STEP_SLOTS: Array<{ x: number; y: number; z: number }> = [
  { x: 16, y: ISLE_GROUND + 3, z: 68 },
  { x: 17, y: ISLE_GROUND + 3, z: 68 },
  { x: 18, y: ISLE_GROUND + 3, z: 68 },
];

/**
 * Hot Path Isle — Real-Time Intelligence. Events flow IoT → Eventstream →
 * Eventhouse, where update policies refine the stream through its OWN
 * medallion layers automatically (pre-built bronze/silver/gold columns).
 */
export const EVENTSTREAM_PILLAR = { x: 44, y: ISLE_GROUND + 1, z: 53 };
export const HOT_VALVE = { x: 44, y: ISLE_GROUND + 1, z: 56 };
/** Eventhouse medallion columns (auto-refined — the player just watches). */
export const EVENTHOUSE_BRONZE = { x: 41, y: ISLE_GROUND + 1, z: 61 };
export const EVENTHOUSE_SILVER = { x: 44, y: ISLE_GROUND + 2, z: 63 };
export const EVENTHOUSE_GOLD = { x: 47, y: ISLE_GROUND + 3, z: 65 };
export const EVENTHOUSE_ANCHOR = EVENTHOUSE_SILVER;

/** Engine Forge: three forges fed by one shared hopper. */
export const FORGES = [
  { engine: 'Spark', inlet: { x: 51, y: ISLE_GROUND + 1, z: 82 } },
  { engine: 'SQL', inlet: { x: 56, y: ISLE_GROUND + 1, z: 80 } },
  { engine: 'KQL', inlet: { x: 61, y: ISLE_GROUND + 1, z: 82 } },
].map((f) => ({ ...f }));

export const HOPPER = { x: 56, y: ISLE_GROUND + 1, z: 88 };

/** The Vault: 3×3 shelf slots to fill with gold blocks. */
export const VAULT_SLOTS: Array<{ x: number; y: number; z: number }> = [];
for (let dy = 0; dy < 3; dy++) {
  for (let dx = 0; dx < 3; dx++) {
    VAULT_SLOTS.push({ x: 77 + dx, y: ISLE_GROUND + 1 + dy, z: 73 });
  }
}

/** The Vault's NoSQL neighbour: Cosmos DB document pedestal. */
export const COSMOS_PEDESTAL = { x: 84, y: ISLE_GROUND + 1, z: 68 };

/**
 * Intelligence Isle — how refined data becomes answers: semantic models
 * for BI, SQL endpoints for queries, custom endpoints (GraphQL/REST) for
 * apps, and the live dashboard.
 */
export const SEMANTIC_MODEL = { x: 78, y: ISLE_GROUND + 1, z: 47 };
export const SQL_ENDPOINT = { x: 82, y: ISLE_GROUND + 1, z: 41 };
export const CUSTOM_ENDPOINT = { x: 86, y: ISLE_GROUND + 1, z: 45 };
export const DASHBOARD_PILLAR = { x: 82, y: ISLE_GROUND + 1, z: 48 };

/** Agent Observatory: the agent pillar and the ontology pedestal slots. */
export const AGENT_PILLAR = { x: 78, y: ISLE_GROUND + 1, z: 14 };
export const ONTOLOGY_SLOTS: Array<{ x: number; y: number; z: number }> = [
  { x: 75, y: ISLE_GROUND + 1, z: 19 },
  { x: 77, y: ISLE_GROUND + 1, z: 20 },
  { x: 79, y: ISLE_GROUND + 1, z: 19 },
];

// ----- governance stations ------------------------------------------------

/**
 * Mirror Bay's Purview labeling post: classify data as it lands. The
 * sensitivity label applied here visibly inherits downstream (lakehouse →
 * semantic model → report) as the tour progresses.
 */
export const PURVIEW_POST = { x: 20, y: ISLE_GROUND + 1, z: 36 };

/**
 * Cold Path Isle's OneLake security post: where the layered access model
 * is taught — workspace roles → item permissions → OneLake security,
 * defined once at the data layer and enforced by every engine.
 */
export const ONELAKE_POST = { x: 22, y: ISLE_GROUND + 1, z: 66 };

/** Animated data-flow paths (batch vs stream — the whole point!). */
export const COLD_FLOW_PATH = [
  { x: 10, y: ISLE_GROUND + 1.6, z: 68 },
  { x: 12, y: ISLE_GROUND + 1.8, z: 60 },
  { x: 15, y: ISLE_GROUND + 1.8, z: 63 },
  { x: 17, y: ISLE_GROUND + 1.8, z: 64 },
];

export const HOT_FLOW_PATH = [
  { x: 44, y: ISLE_GROUND + 3, z: 44 }, // IoT sensors islet
  { x: 44, y: ISLE_GROUND + 2.5, z: 53 }, // Eventstream
  { x: 44, y: ISLE_GROUND + 2.2, z: 56 }, // valve
  { x: 41, y: ISLE_GROUND + 2.2, z: 61 }, // Eventhouse bronze
  { x: 44, y: ISLE_GROUND + 3.2, z: 63 }, // Eventhouse silver
  { x: 47, y: ISLE_GROUND + 4.2, z: 65 }, // Eventhouse gold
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

  // Mirror Bay: obelisk pillars on marble pads + "the ETL era" ruin.
  for (const ob of OBELISKS) {
    put(ob.pos.x, g, ob.pos.z, ID_MARBLE);
    put(ob.pos.x, g + 1, ob.pos.z, ID_OBELISK);
    put(ob.pos.x, g + 2, ob.pos.z, ID_OBELISK);
    put(ob.pos.x, g + 3, ob.pos.z, ID_OBELISK);
  }
  for (let i = 0; i < 5; i++) {
    put(14 + i, g + (i % 2 === 0 ? 1 : 0), 40, i % 2 === 0 ? ID_STONE : ID_PLANK);
  }
  // Purview labeling post: marble pad + short obelisk pillar.
  put(PURVIEW_POST.x, g, PURVIEW_POST.z, ID_MARBLE);
  put(PURVIEW_POST.x, g + 1, PURVIEW_POST.z, ID_OBELISK);
  put(PURVIEW_POST.x, g + 2, PURVIEW_POST.z, ID_OBELISK);

  // Cold Path Isle (Lakehouse): pier + crates, batch trench, medallion.
  {
    for (let i = 0; i < 5; i++) put(10 - i, g, 68, ID_PLANK);
    put(11, g + 1, 67, ID_CRATE);
    put(11, g + 1, 69, ID_CRATE);
    put(11, g + 2, 68, ID_CRATE);
    for (const c of PIPE_ROUTE) put(c.x, c.y - 1, c.z, ID_DIRT);
    for (const c of BRONZE_ROW) put(c.x, c.y, c.z, ID_BRONZE);
    for (const c of SILVER_SLOTS) put(c.x, c.y - 1, c.z, ID_MARBLE);
    for (const c of GOLD_STEP_SLOTS) {
      put(c.x, c.y - 1, c.z, ID_MARBLE);
      put(c.x, c.y - 2, c.z, ID_MARBLE);
    }
    // OneLake security post beside the medallion terraces.
    put(ONELAKE_POST.x, g, ONELAKE_POST.z, ID_MARBLE);
    put(ONELAKE_POST.x, g + 1, ONELAKE_POST.z, ID_OBELISK);
    put(ONELAKE_POST.x, g + 2, ONELAKE_POST.z, ID_OBELISK);
  }

  // Hot Path Isle: Eventstream pillar, valve, and the Eventhouse's own
  // pre-built medallion columns (update policies refine automatically).
  {
    put(EVENTSTREAM_PILLAR.x, g, EVENTSTREAM_PILLAR.z, ID_MARBLE);
    put(EVENTSTREAM_PILLAR.x, g + 1, EVENTSTREAM_PILLAR.z, ID_OBELISK);
    put(EVENTSTREAM_PILLAR.x, g + 2, EVENTSTREAM_PILLAR.z, ID_OBELISK);
    put(HOT_VALVE.x, g, HOT_VALVE.z, ID_BRICKS);
    put(HOT_VALVE.x, g + 1, HOT_VALVE.z, ID_OBELISK);
    // Eventhouse medallion: rising bronze → silver → gold columns.
    put(EVENTHOUSE_BRONZE.x, g + 1, EVENTHOUSE_BRONZE.z, ID_BRONZE);
    put(EVENTHOUSE_SILVER.x, g + 1, EVENTHOUSE_SILVER.z, ID_MARBLE);
    put(EVENTHOUSE_SILVER.x, g + 2, EVENTHOUSE_SILVER.z, ID_SILVER);
    put(EVENTHOUSE_GOLD.x, g + 1, EVENTHOUSE_GOLD.z, ID_MARBLE);
    put(EVENTHOUSE_GOLD.x, g + 2, EVENTHOUSE_GOLD.z, ID_MARBLE);
    put(EVENTHOUSE_GOLD.x, g + 3, EVENTHOUSE_GOLD.z, ID_GOLD);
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

  // The Vault: marble shell wall behind the 3×3 slot grid + Cosmos pedestal.
  {
    for (let dx = -1; dx <= 3; dx++) {
      for (let dy = 0; dy <= 4; dy++) {
        put(77 + dx, g + dy, 74, ID_MARBLE); // back wall
      }
    }
    for (let dx = 0; dx < 3; dx++) put(77 + dx, g, 73, ID_MARBLE);
    put(COSMOS_PEDESTAL.x, g, COSMOS_PEDESTAL.z, ID_MARBLE);
    put(COSMOS_PEDESTAL.x, COSMOS_PEDESTAL.y, COSMOS_PEDESTAL.z, ID_OBELISK);
  }

  // Intelligence Isle: four consumption stations on marble pads.
  for (const station of [
    SEMANTIC_MODEL,
    SQL_ENDPOINT,
    CUSTOM_ENDPOINT,
    DASHBOARD_PILLAR,
  ]) {
    put(station.x, g, station.z, ID_MARBLE);
    put(station.x, station.y, station.z, ID_OBELISK);
  }
  put(DASHBOARD_PILLAR.x, DASHBOARD_PILLAR.y + 1, DASHBOARD_PILLAR.z, ID_OBELISK);

  // Agent Observatory: marble platform, agent pillar, ontology pedestal.
  {
    const { x, z } = islandById('observatory').center;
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

  // Bridges: 2-wide plank paths between connected islands.
  for (const [fromId, toId] of BRIDGES) {
    const a = islandById(fromId).center;
    const b = islandById(toId).center;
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

/** All zones (for HUD labels and quest checks), islands only. */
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
