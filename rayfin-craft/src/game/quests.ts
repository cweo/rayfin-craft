import {
  AGENT_PILLAR,
  ISLANDS,
  OBELISKS,
  ONTOLOGY_SLOTS,
  PIPE_ROUTE,
  FORGES,
  VAULT_SLOTS,
} from './fabricIsle';

/**
 * The Fabric Isle quest manifest — pure code, no database seeding.
 * Objectives are verifiable from client-side signals: player position,
 * the player's own block placements, and E-key interactions on anchors.
 */

export interface QuestObjective {
  id: string;
  text: string;
  kind: 'enter-zone' | 'interact' | 'place-blocks';
  /** enter-zone: island id from ISLANDS. */
  zoneId?: string;
  /** interact: world positions the player must use (E) — all of them. */
  interactAt?: Array<{ x: number; y: number; z: number; label: string }>;
  /** place-blocks: exact cells to fill with a given block type. */
  cells?: Array<{ x: number; y: number; z: number }>;
  blockType?: string;
}

export interface QuestDef {
  id: string;
  title: string;
  islandId: string;
  xp: number;
  badge: string;
  objectives: QuestObjective[];
  /** Concept card shown on completion. */
  card: { heading: string; text: string; learnUrl: string };
}

export const QUESTS: QuestDef[] = [
  {
    id: 'q1-shortcuts',
    title: 'Mirror Bay — link the sources',
    islandId: 'mirror-bay',
    xp: 100,
    badge: 'Zero-Copy Hero',
    objectives: [
      {
        id: 'q1-visit',
        text: 'Cross the bridge west to Mirror Bay',
        kind: 'enter-zone',
        zoneId: 'mirror-bay',
      },
      {
        id: 'q1-link',
        text: 'Activate the three obelisks (press E at each) to link Amazon S3, Azure SQL Database and SAP',
        kind: 'interact',
        interactAt: OBELISKS.map((o) => ({
          ...o.pos,
          label: `${o.mode === 'shortcut' ? 'Shortcut' : 'Mirror'}: ${o.sourceLabel}`,
        })),
      },
    ],
    card: {
      heading: 'Shortcuts & Mirroring — zero copies',
      text: 'Watch the holograms: no blocks crossed the water, only metadata. OneLake shortcuts reference data where it lives (S3, ADLS, ...), and mirroring keeps a near-real-time replica of operational sources like Azure SQL Database or SAP. Either way there is one logical copy in OneLake — and every Fabric engine can query it.',
      learnUrl:
        'https://learn.microsoft.com/en-us/fabric/onelake/onelake-shortcuts',
    },
  },
  {
    id: 'q2-pipelines',
    title: 'Ingest Docks — lay the pipeline',
    islandId: 'ingest-docks',
    xp: 100,
    badge: 'Pipeline Plumber',
    objectives: [
      {
        id: 'q2-visit',
        text: 'Head north to the Ingest Docks',
        kind: 'enter-zone',
        zoneId: 'ingest-docks',
      },
      {
        id: 'q2-pipes',
        text: 'Lay 6 pipe blocks along the marked trench from the dock (select Pipe, press G on the dirt markers)',
        kind: 'place-blocks',
        cells: PIPE_ROUTE,
        blockType: 'pipe',
      },
    ],
    card: {
      heading: 'Pipelines — Data Factory',
      text: 'Your pipeline now moves crates from the dock without anyone carrying them. Data Factory pipelines do the same for data: scheduled, monitored ingestion and transformation into OneLake, with hundreds of connectors.',
      learnUrl:
        'https://learn.microsoft.com/en-us/fabric/data-factory/data-factory-overview',
    },
  },
  {
    id: 'q3-engines',
    title: 'Engine Forge — one copy, many engines',
    islandId: 'engine-forge',
    xp: 100,
    badge: 'Engine Master',
    objectives: [
      {
        id: 'q3-visit',
        text: 'Follow the bridge to the Engine Forge',
        kind: 'enter-zone',
        zoneId: 'engine-forge',
      },
      {
        id: 'q3-fire',
        text: 'Fire up Spark, SQL and KQL (press E at each forge inlet) — they all read the same hopper',
        kind: 'interact',
        interactAt: FORGES.map((f) => ({
          ...f.inlet,
          label: `${f.engine} engine`,
        })),
      },
    ],
    card: {
      heading: 'Compute engines over shared data',
      text: 'Three engines, one hopper: Spark notebooks, T-SQL warehouses and KQL for real-time all execute over the same OneLake data. You pick the engine per job — the data never gets copied per engine.',
      learnUrl:
        'https://learn.microsoft.com/en-us/fabric/fundamentals/microsoft-fabric-overview',
    },
  },
  {
    id: 'q4-databases',
    title: 'The Vault — structured storage',
    islandId: 'vault',
    xp: 100,
    badge: 'Vault Keeper',
    objectives: [
      {
        id: 'q4-visit',
        text: 'Cross east to The Vault',
        kind: 'enter-zone',
        zoneId: 'vault',
      },
      {
        id: 'q4-shelves',
        text: 'Fill the 3×3 shelf grid with Gold blocks (select Gold, press G on each empty slot)',
        kind: 'place-blocks',
        cells: VAULT_SLOTS,
        blockType: 'gold',
      },
    ],
    card: {
      heading: 'Databases in Fabric',
      text: 'Rows and columns, transactional and governed: SQL databases in Fabric serve operational apps — in fact, this very game stores every block you just placed as rows in its own Fabric SQL database.',
      learnUrl:
        'https://learn.microsoft.com/en-us/fabric/database/sql/overview',
    },
  },
  {
    id: 'q5-agents',
    title: 'Agent Observatory — ask your data',
    islandId: 'observatory',
    xp: 150,
    badge: 'Agent Whisperer',
    objectives: [
      {
        id: 'q5-visit',
        text: 'Climb to the Agent Observatory',
        kind: 'enter-zone',
        zoneId: 'observatory',
      },
      {
        id: 'q5-direct',
        text: 'Ask the Agent a question about the Vault data (press E at the glowing pillar)',
        kind: 'interact',
        interactAt: [{ ...AGENT_PILLAR, label: 'Data agent' }],
      },
      {
        id: 'q5-ontology',
        text: 'Teach it your business language: place 3 Link blocks on the ontology pedestal',
        kind: 'place-blocks',
        cells: ONTOLOGY_SLOTS,
        blockType: 'link',
      },
    ],
    card: {
      heading: 'Data agents & ontologies',
      text: 'The agent first queried raw tables directly. With the ontology in place it reasons in your business terms — entities and relationships — so answers stay grounded in governed data. That is Fabric data agents plus Fabric IQ ontologies.',
      learnUrl:
        'https://learn.microsoft.com/en-us/fabric/data-science/concept-data-agent',
    },
  },
];

export const GRADUATE_BADGE = 'Fabric Isle Graduate';
export const TOTAL_XP = QUESTS.reduce((sum, q) => sum + q.xp, 0);

export function questById(id: string): QuestDef | undefined {
  return QUESTS.find((q) => q.id === id);
}

export function islandForQuest(id: string) {
  const quest = questById(id);
  return ISLANDS.find((i) => i.id === quest?.islandId);
}
