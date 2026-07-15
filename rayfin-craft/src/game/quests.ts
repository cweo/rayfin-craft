import {
  AGENT_PILLAR,
  GOLD_STEP_SLOTS,
  HOT_VALVE,
  ISLANDS,
  OBELISKS,
  ONTOLOGY_SLOTS,
  PIPE_ROUTE,
  SILVER_SLOTS,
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
  /** Extra flavor line shown in the HUD while the objective is active. */
  hudNote?: string;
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
    title: 'Mirror Bay — connect the sources',
    islandId: 'mirror-bay',
    xp: 100,
    badge: 'Zero-ETL Hero',
    objectives: [
      {
        id: 'q1-visit',
        text: 'Cross the bridge west to Mirror Bay',
        kind: 'enter-zone',
        zoneId: 'mirror-bay',
      },
      {
        id: 'q1-link',
        text: 'Activate the four obelisks (press E at each): shortcut S3, mirror Azure SQL Database and SAP, and stream the IoT sensors',
        kind: 'interact',
        interactAt: OBELISKS.map((o) => ({
          ...o.pos,
          label: `${
            o.mode === 'shortcut'
              ? 'Shortcut'
              : o.mode === 'stream'
                ? 'Eventstream'
                : 'Mirror'
          }: ${o.sourceLabel}`,
        })),
        hudNote:
          'Shortcut: 0 blocks copied · Mirrors: replicating · Stream: flowing',
      },
    ],
    card: {
      heading: 'Shortcuts, Mirroring & Eventstream',
      text: 'Three ways in, no ETL project: the S3 shortcut copied NOTHING — a metadata pointer lets OneLake query it in place. The SQL Database and SAP mirrors DO replicate — their holograms fill layer by layer as near-real-time copies land in OneLake (open Delta format) and stay in sync. And the IoT obelisk never stops pulsing: an Eventstream delivers a continuous flow of events as they happen.',
      learnUrl:
        'https://learn.microsoft.com/en-us/fabric/onelake/onelake-shortcuts',
    },
  },
  {
    id: 'q2-pipelines',
    title: 'Ingest Docks — refine the medallion',
    islandId: 'ingest-docks',
    xp: 150,
    badge: 'Medallion Smith',
    objectives: [
      {
        id: 'q2-visit',
        text: 'Head north to the Ingest Docks',
        kind: 'enter-zone',
        zoneId: 'ingest-docks',
      },
      {
        id: 'q2-pipes',
        text: 'Cold path, step 1 — lay 4 Pipe blocks (slot 1) on the glowing markers: the pipeline delivers raw data to the bronze terrace',
        kind: 'place-blocks',
        cells: PIPE_ROUTE,
        blockType: 'pipe',
      },
      {
        id: 'q2-silver',
        text: 'Refine! Place 3 Silver blocks (slot 3) on the middle terrace — cleaned, validated data',
        kind: 'place-blocks',
        cells: SILVER_SLOTS,
        blockType: 'silver',
      },
      {
        id: 'q2-gold',
        text: 'Curate! Place 3 Gold blocks (slot 4) on the top terrace — business-ready data',
        kind: 'place-blocks',
        cells: GOLD_STEP_SLOTS,
        blockType: 'gold',
      },
      {
        id: 'q2-hot',
        text: 'Hot path — press E on the valve: some events can’t wait for refinement and go straight to the live dashboard',
        kind: 'interact',
        interactAt: [{ ...HOT_VALVE, label: 'Hot-path valve' }],
      },
    ],
    card: {
      heading: 'Medallion architecture — hot and cold paths',
      text: 'You built the COLD path: pipelines land raw data on the BRONZE terrace, transformations refine it to SILVER (clean, validated), curation lifts it to GOLD (business-ready). The valve showed the HOT path: Real-Time Intelligence delivers events to dashboards and alerts in seconds — and it applies the same medallion pattern, refining streams through bronze/silver/gold layers in Eventhouse as they flow. Hot vs cold is about latency, never about skipping quality; most solutions run both on the same OneLake.',
      learnUrl:
        'https://learn.microsoft.com/en-us/fabric/onelake/onelake-medallion-lakehouse-architecture',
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
        text: 'Fill the 3×3 shelf grid with Gold blocks (slot 4, press G on the glowing slots)',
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
        text: 'Teach it your business language: place 3 Link blocks (slot 5) on the ontology pedestal',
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
