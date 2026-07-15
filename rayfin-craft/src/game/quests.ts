import {
  AGENT_PILLAR,
  COSMOS_PEDESTAL,
  CUSTOM_ENDPOINT,
  DASHBOARD_PILLAR,
  EVENTHOUSE_ANCHOR,
  GOLD_STEP_SLOTS,
  HOT_VALVE,
  ISLANDS,
  OBELISKS,
  ONTOLOGY_SLOTS,
  PIPE_ROUTE,
  SEMANTIC_MODEL,
  SILVER_SLOTS,
  SQL_ENDPOINT,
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
        text: 'Activate the three obelisks (press E at each): shortcut Amazon S3, mirror Azure SQL Database — and for SAP, you get to choose how',
        kind: 'interact',
        interactAt: OBELISKS.map((o) => ({
          ...o.pos,
          label: `${
            o.mode === 'shortcut'
              ? 'Shortcut'
              : o.mode === 'choice'
                ? 'Your choice'
                : 'Mirror'
          }: ${o.sourceLabel}`,
        })),
        hudNote: 'Shortcut: 0 blocks copied · Mirror: replicating',
      },
    ],
    card: {
      heading: 'Shortcuts, Mirroring — and a real choice for SAP',
      text: 'The S3 shortcut copied NOTHING — a metadata pointer lets OneLake query it in place. The SQL Database mirror DOES replicate: its hologram filled layer by layer as a near-real-time copy landed in OneLake (open Delta format). And SAP now offers both worlds: classic mirroring, or zero-copy data-product sharing via SAP Business Data Cloud Connect for Fabric (Delta Sharing) — semantics preserved, nothing duplicated.',
      learnUrl:
        'https://learn.microsoft.com/en-us/fabric/onelake/onelake-shortcuts',
    },
  },
  {
    id: 'q2-pipelines',
    title: 'Cold Path Isle — the Lakehouse medallion',
    islandId: 'cold-path',
    xp: 125,
    badge: 'Medallion Smith',
    objectives: [
      {
        id: 'q2-visit',
        text: 'Head south to the Cold Path Isle — home of the LAKEHOUSE',
        kind: 'enter-zone',
        zoneId: 'cold-path',
      },
      {
        id: 'q2-pipes',
        text: 'Lay 4 Pipe blocks (slot 1) on the glowing markers — the pipeline then hauls BIG batches into the Lakehouse bronze terrace on a schedule',
        kind: 'place-blocks',
        cells: PIPE_ROUTE,
        blockType: 'pipe',
      },
      {
        id: 'q2-silver',
        text: 'Refine! Place 3 Silver blocks (slot 3) on the Lakehouse middle terrace — cleaned, validated data (Spark/dataflow transformations)',
        kind: 'place-blocks',
        cells: SILVER_SLOTS,
        blockType: 'silver',
      },
      {
        id: 'q2-gold',
        text: 'Curate! Place 3 Gold blocks (slot 4) on the top terrace — business-ready Lakehouse gold',
        kind: 'place-blocks',
        cells: GOLD_STEP_SLOTS,
        blockType: 'gold',
      },
    ],
    card: {
      heading: 'The cold path — Lakehouse + batch pipelines',
      text: 'This island is a LAKEHOUSE: files and tables in OneLake, refined through the medallion. Data Factory pipelines haul data in large scheduled batches — watch the heavy crates arrive every few seconds — landing raw on BRONZE. Spark notebooks and dataflows refine it to SILVER (clean, validated), and curation lifts it to GOLD (business-ready). Batch is the right tool when completeness and cost beat seconds.',
      learnUrl:
        'https://learn.microsoft.com/en-us/fabric/data-engineering/tutorial-lakehouse-introduction',
    },
  },
  {
    id: 'q3-hotpath',
    title: 'Hot Path Isle — Eventstream into Eventhouse',
    islandId: 'hot-path',
    xp: 125,
    badge: 'Realtime Ranger',
    objectives: [
      {
        id: 'q3h-visit',
        text: 'Take the parallel bridge from Mirror Bay to the Hot Path Isle — cold and hot run side by side',
        kind: 'enter-zone',
        zoneId: 'hot-path',
      },
      {
        id: 'q3h-valve',
        text: 'Open the valve (E): IoT events start flowing through the EVENTSTREAM into the Eventhouse — a continuous trickle of tiny packets',
        kind: 'interact',
        interactAt: [{ ...HOT_VALVE, label: 'Hot-path valve' }],
      },
      {
        id: 'q3h-eventhouse',
        text: 'Inspect the Eventhouse medallion (E): bronze → silver → gold refine AUTOMATICALLY as events land (update policies)',
        kind: 'interact',
        interactAt: [
          { ...EVENTHOUSE_ANCHOR, label: 'Eventhouse — auto-refined medallion' },
        ],
      },
    ],
    card: {
      heading: 'The hot path — Eventstream, Eventhouse, and its own medallion',
      text: 'Events never touch a batch pipeline: IoT signals flow through an EVENTSTREAM into an EVENTHOUSE, arriving within seconds. And notice the medallion exists here too — Eventhouse update policies refine streams through bronze/silver/gold automatically as data lands. Compare the two islands: big scheduled batches vs a continuous trickle. Hot vs cold is about latency, never about skipping quality — real solutions run both, side by side, on the same OneLake.',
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
        text: 'Cross to The Vault',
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
    id: 'q5-intelligence',
    title: 'Intelligence Isle — from data to answers',
    islandId: 'intelligence',
    xp: 125,
    badge: 'Insight Architect',
    objectives: [
      {
        id: 'q5i-visit',
        text: 'Cross to the Intelligence Isle — the consumption layer',
        kind: 'enter-zone',
        zoneId: 'intelligence',
      },
      {
        id: 'q5i-stations',
        text: 'Power up the four stations (press E at each): the Semantic Model, the SQL endpoint, the custom API endpoint, and the live dashboard',
        kind: 'interact',
        interactAt: [
          { ...SEMANTIC_MODEL, label: 'Semantic model (Power BI)' },
          { ...SQL_ENDPOINT, label: 'SQL analytics endpoint' },
          { ...CUSTOM_ENDPOINT, label: 'Custom endpoints (GraphQL/REST)' },
          { ...DASHBOARD_PILLAR, label: 'Live dashboard' },
        ],
      },
    ],
    card: {
      heading: 'The intelligence layer — where data becomes answers',
      text: 'Everything you built flows here. SEMANTIC MODELS give Power BI a governed business view with measures and relationships. Every Lakehouse and Warehouse exposes a SQL ANALYTICS ENDPOINT for plain T-SQL. CUSTOM ENDPOINTS (like the GraphQL API this game runs on) serve applications and agents. And LIVE DASHBOARDS stay lit by the hot path, updating in seconds. One OneLake below, many ways to consume above.',
      learnUrl:
        'https://learn.microsoft.com/en-us/fabric/fundamentals/building-reports',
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
