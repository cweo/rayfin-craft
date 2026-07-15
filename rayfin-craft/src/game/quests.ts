import {
  AGENT_PILLAR,
  COSMOS_PEDESTAL,
  DASHBOARD_PILLAR,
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
    title: 'Cold Path Isle — refine the medallion',
    islandId: 'cold-path',
    xp: 125,
    badge: 'Medallion Smith',
    objectives: [
      {
        id: 'q2-visit',
        text: 'Head north to the Cold Path Isle',
        kind: 'enter-zone',
        zoneId: 'cold-path',
      },
      {
        id: 'q2-pipes',
        text: 'Lay 4 Pipe blocks (slot 1) on the glowing markers — then watch the pipeline haul BIG batches to the bronze terrace on a schedule',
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
    ],
    card: {
      heading: 'The cold path — batch pipelines + medallion',
      text: 'See those heavy crates arriving every few seconds? That is the COLD path: Data Factory pipelines move data in large scheduled batches into OneLake, landing raw on the BRONZE terrace. Transformations refine it to SILVER (clean, validated) and curation lifts it to GOLD (business-ready) — the medallion architecture. Perfect when completeness and cost matter more than seconds.',
      learnUrl:
        'https://learn.microsoft.com/en-us/fabric/onelake/onelake-medallion-lakehouse-architecture',
    },
  },
  {
    id: 'q3-hotpath',
    title: 'Hot Path Isle — act in seconds',
    islandId: 'hot-path',
    xp: 125,
    badge: 'Realtime Ranger',
    objectives: [
      {
        id: 'q3h-visit',
        text: 'Cross the bridge to the Hot Path Isle',
        kind: 'enter-zone',
        zoneId: 'hot-path',
      },
      {
        id: 'q3h-valve',
        text: 'Open the valve (E) — a continuous trickle of tiny event packets starts flowing in from the IoT sensors',
        kind: 'interact',
        interactAt: [{ ...HOT_VALVE, label: 'Hot-path valve' }],
      },
      {
        id: 'q3h-dashboard',
        text: 'Check the live dashboard (E): it lights up seconds after each event happens',
        kind: 'interact',
        interactAt: [{ ...DASHBOARD_PILLAR, label: 'Live dashboard' }],
      },
    ],
    card: {
      heading: 'The hot path — streaming with Real-Time Intelligence',
      text: 'Compare the flows: the cold isle receives big batches every few seconds; here, tiny packets arrive CONTINUOUSLY. That is the HOT path: Eventstreams carry events into Eventhouse, dashboards update within seconds, and Activator fires alerts and actions. The medallion pattern applies here too — Eventhouse refines streams through bronze/silver/gold in real time. Hot vs cold is about latency, never about skipping quality; most solutions run both on the same OneLake.',
      learnUrl:
        'https://learn.microsoft.com/en-us/fabric/real-time-intelligence/overview',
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
    title: 'The Vault — databases, relational and document',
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
        text: 'SQL: fill the rigid 3×3 shelf grid with Gold blocks (slot 4, press G on the glowing slots) — rows and columns, a fixed schema',
        kind: 'place-blocks',
        cells: VAULT_SLOTS,
        blockType: 'gold',
      },
      {
        id: 'q4-cosmos',
        text: 'NoSQL: press E on the Cosmos DB pedestal — watch loosely-shaped documents float free of the grid',
        kind: 'interact',
        interactAt: [{ ...COSMOS_PEDESTAL, label: 'Cosmos DB — documents' }],
      },
    ],
    card: {
      heading: 'Databases in Fabric — SQL and Cosmos DB',
      text: 'Two operational databases, one island. The shelf grid is SQL database in Fabric: rows, columns, transactions, a fixed schema — this very game stores every block you placed as rows in its own Fabric SQL database. The floating documents are Cosmos DB in Fabric: schema-flexible JSON for apps, chat history and AI agents. Both are fully managed, and both land their data in OneLake for analytics — no export pipelines.',
      learnUrl:
        'https://learn.microsoft.com/en-us/fabric/database/cosmos-db/overview',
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
