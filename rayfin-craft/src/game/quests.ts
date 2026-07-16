import {
  AGENT_PILLAR,
  COSMOS_PEDESTAL,
  CUSTOM_ENDPOINT,
  DASHBOARD_PILLAR,
  EVENTHOUSE_ANCHOR,
  EVENTSTREAM_PILLAR,
  GOLD_STEP_SLOTS,
  ISLANDS,
  OBELISKS,
  ONELAKE_POST,
  ONTOLOGY_SLOTS,
  PIPE_ROUTE,
  PURVIEW_POST,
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

export interface StationInfo {
  title: string;
  text: string;
}

export interface QuestObjective {
  id: string;
  text: string;
  kind: 'enter-zone' | 'interact' | 'place-blocks';
  /** enter-zone: island id from ISLANDS. */
  zoneId?: string;
  /** interact: world positions the player must use (E) — all of them. */
  interactAt?: Array<{
    x: number;
    y: number;
    z: number;
    label: string;
    /** Description card shown when this station is activated. */
    info?: StationInfo;
  }>;
  /** interact: complete on ANY one target instead of all of them. */
  anyTarget?: boolean;
  /** place-blocks: exact cells to fill with a given block type. */
  cells?: Array<{ x: number; y: number; z: number }>;
  blockType?: string;
  /** Description card shown when this objective completes. */
  completionInfo?: StationInfo;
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
          // SAP ('choice') explains itself in its own decision modal.
          info:
            o.mode === 'shortcut'
              ? {
                  title: 'Shortcut created — Amazon S3',
                  text: 'A OneLake shortcut is a live metadata pointer: the data stays in S3, NOTHING is copied, and every Fabric engine can query it in place as if it lived in OneLake. Create it once — no pipeline, no schedule, no duplication.',
                }
              : o.mode === 'mirror'
                ? {
                    title: 'Mirroring started — Azure SQL Database',
                    text: "Mirroring keeps a continuously synced replica of the operational database in OneLake, in open Delta format — watch the hologram fill layer by layer. It stays near-real-time automatically, so analytics runs at full speed without ever touching the source. And this one is REAL: the terminal that just opened queries the actual OneLake replica of this game's own Fabric SQL database.",
                  }
                : undefined,
        })),
        hudNote: 'Shortcut: 0 blocks copied · Mirror: replicating',
      },
      {
        id: 'q1-label',
        text: 'Govern at the door: press E at the purple Purview post to stamp a Confidential sensitivity label on the incoming data',
        kind: 'interact',
        interactAt: [
          {
            ...PURVIEW_POST,
            label: 'Purview labeling post',
            info: {
              title: 'Sensitivity label applied',
              text: 'Microsoft Purview classifies data the moment it lands — these sources are now marked Confidential. The label travels WITH the data, inherits downstream (lakehouse → semantic model → report), and can drive protection policies that control who opens what.',
            },
          },
        ],
      },
    ],
    card: {
      heading: 'Shortcuts, Mirroring — and a real choice for SAP',
      text: 'The S3 shortcut copied NOTHING — a metadata pointer lets OneLake query it in place. The SQL Database mirror DOES replicate: its hologram filled layer by layer as a near-real-time copy landed in OneLake (open Delta format). SAP now offers both worlds: classic mirroring, or zero-copy data-product sharing via SAP Business Data Cloud Connect (Delta Sharing). And you governed the data at the door: the Purview sensitivity label you stamped classifies these sources — watch it follow the data downstream through the whole tour, inherited automatically from lakehouse to semantic model to report.',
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
        completionInfo: {
          title: 'Pipeline live — batches rolling',
          text: 'Data Factory pipelines haul data in big scheduled batches — watch the heavy crates arrive every few seconds and land RAW on the bronze terrace. Batch is the right tool when completeness and cost matter more than seconds.',
        },
      },
      {
        id: 'q2-silver',
        text: 'Refine! Place 3 Silver blocks (slot 3) on the Lakehouse middle terrace — cleaned, validated data (Spark/dataflow transformations)',
        kind: 'place-blocks',
        cells: SILVER_SLOTS,
        blockType: 'silver',
        completionInfo: {
          title: 'Silver — cleaned & validated',
          text: 'Spark notebooks and dataflows standardize, deduplicate and validate raw bronze into trustworthy silver. Same OneLake, one step closer to business-ready.',
        },
      },
      {
        id: 'q2-gold',
        text: 'Curate! Place 3 Gold blocks (slot 4) on the top terrace — business-ready Lakehouse gold',
        kind: 'place-blocks',
        cells: GOLD_STEP_SLOTS,
        blockType: 'gold',
        completionInfo: {
          title: 'Gold — business-ready',
          text: 'Curated, modelled, ready for BI and AI — gold is what the rest of the platform consumes. Notice your Confidential label just inherited onto it.',
        },
      },
      {
        id: 'q2-onelake',
        text: 'Secure the medallion: press E at the OneLake security post — decide who can read gold, down to rows and columns, enforced by every engine',
        kind: 'interact',
        interactAt: [
          {
            ...ONELAKE_POST,
            label: 'OneLake security post',
            info: {
              title: 'OneLake security defined',
              text: 'You just wrote the access rules ON the data itself: OneLake security roles scope down to folders, tables, rows and columns — and every engine (Spark, SQL, Power BI) enforces the same rules. Define once, govern everywhere. Dynamic row-level rules can even filter by who is asking.',
            },
          },
        ],
      },
    ],
    card: {
      heading: 'The cold path — Lakehouse, pipelines, and layered access',
      text: 'This island is a LAKEHOUSE: files and tables in OneLake, refined through the medallion. Data Factory pipelines haul data in large scheduled batches, landing raw on BRONZE; Spark and dataflows refine to SILVER; curation lifts it to GOLD. And access is LAYERED: workspace roles decide who is on the team, item permissions share individual artifacts, and OneLake security defines roles on the data itself — folder, table, even row and column — written once and enforced by Spark, SQL and Power BI alike. Need attribute-style rules? Dynamic row-level security filters by who is asking. Notice your Confidential label already inherited onto the gold.',
      learnUrl:
        'https://learn.microsoft.com/en-us/fabric/onelake/security/get-started-security',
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
        id: 'q3h-stream',
        text: 'Open the stream: press E at the glowing EVENTSTREAM pillar — IoT events start flowing into the Eventhouse, a continuous trickle of tiny packets',
        kind: 'interact',
        interactAt: [
          {
            ...EVENTSTREAM_PILLAR,
            label: 'Eventstream',
            info: {
              title: 'Eventstream opened',
              text: 'An Eventstream ingests events the moment they happen and routes them — filtered and transformed in flight if you like — to destinations like the Eventhouse. No batch schedule: watch the continuous trickle of tiny green packets, then follow them to the shining SILVER stone.',
            },
          },
        ],
      },
      {
        id: 'q3h-eventhouse',
        text: 'Walk to the shining SILVER stone and inspect the Eventhouse medallion (E): bronze → silver → gold refine AUTOMATICALLY as events land (update policies)',
        kind: 'interact',
        interactAt: [
          {
            ...EVENTHOUSE_ANCHOR,
            label: 'Eventhouse — auto-refined medallion',
            info: {
              title: 'Eventhouse — the medallion that runs itself',
              text: 'An Eventhouse stores and queries streaming data with KQL at seconds-fresh latency. Update policies refine events through bronze → silver → gold AUTOMATICALLY as they land — the medallion exists on the hot path too, it just needs no shovel. Row-level security applies to these queries as well.',
            },
          },
        ],
      },
    ],
    card: {
      heading: 'The hot path — Eventstream, Eventhouse, and its own medallion',
      text: 'Events never touch a batch pipeline: IoT signals flow through an EVENTSTREAM into an EVENTHOUSE, arriving within seconds. And notice the medallion exists here too — Eventhouse update policies refine streams through bronze/silver/gold automatically as data lands. Compare the two islands: big scheduled batches vs a continuous trickle. Hot vs cold is about latency, never about skipping quality — and never about skipping governance: your label followed the stream, and Eventhouse enforces row-level security on queries too.',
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
          info:
            f.engine === 'Spark'
              ? {
                  title: 'Spark engine fired up',
                  text: 'Notebooks and jobs for data engineering and data science — Python, Scala, R, SQL — running at scale over the very same OneLake copy the other engines read. No engine-private data silo.',
                }
              : f.engine === 'SQL'
                ? {
                    title: 'SQL engine fired up',
                    text: 'The warehouse engine speaks full T-SQL for modelling and serving. Same data, no copies — just a different tool for a different job, with the same OneLake security applied.',
                  }
                : {
                    title: 'KQL engine fired up',
                    text: 'The real-time engine behind the Eventhouse — built to slice through billions of fresh events in seconds. Same hopper, third engine: one copy of data, many ways to compute.',
                  },
        })),
      },
    ],
    card: {
      heading: 'Compute engines over shared data',
      text: 'Three engines, one hopper: Spark notebooks, T-SQL warehouses and KQL for real-time all execute over the same OneLake data. You pick the engine per job — the data never gets copied per engine. One copy also means ONE security model: the OneLake security roles you defined on the medallion travel with the data into every engine, so Spark, SQL and KQL all see exactly what the asking user is allowed to see.',
      learnUrl:
        'https://learn.microsoft.com/en-us/fabric/fundamentals/microsoft-fabric-overview',
    },
  },
  {
    id: 'q4-databases',
    title: 'The Vault — SaaS databases, relational and document',
    islandId: 'vault',
    xp: 100,
    badge: 'Vault Keeper',
    objectives: [
      {
        id: 'q4-visit',
        text: "Cross to The Vault — home of Fabric's SaaS databases",
        kind: 'enter-zone',
        zoneId: 'vault',
      },
      {
        id: 'q4-shelves',
        text: 'SQL: fill the rigid 3×3 shelf grid with Gold blocks (slot 4, press G on the glowing slots) — rows and columns, a fixed schema',
        kind: 'place-blocks',
        cells: VAULT_SLOTS,
        blockType: 'gold',
        completionInfo: {
          title: 'SQL database in Fabric — SaaS, schema on write',
          text: 'Rows, columns, transactions — and pure SaaS: provisioned in seconds inside your Fabric capacity, patched, backed up and kept highly available without you lifting a finger. This very game stores every block you place as rows in its Fabric SQL database, and that data mirrors into OneLake automatically for analytics — zero ETL.',
        },
      },
      {
        id: 'q4-cosmos',
        text: 'NoSQL: press E on the Cosmos DB pedestal — watch loosely-shaped documents float free of the grid',
        kind: 'interact',
        interactAt: [
          {
            ...COSMOS_PEDESTAL,
            label: 'Cosmos DB — documents',
            info: {
              title: 'Cosmos DB in Fabric — SaaS documents',
              text: 'Schema-flexible JSON for operational apps, chat history and AI agents — no rigid grid, documents float free. As SaaS there are no servers to size or patch, autoscale and high availability are built in, Entra ID is the default door — and documents mirror into OneLake for analytics with zero ETL.',
            },
          },
        ],
      },
    ],
    card: {
      heading: 'Databases in Fabric — SaaS all the way down',
      text: 'Two operational databases, one island — and both are pure SaaS, living inside the Fabric capacity you already have. That means: provisioned in seconds, no servers to size, no patching, no backup jobs — high availability and autoscale are built in, and Entra ID guards the door by default. The shelf grid is SQL database in Fabric (rows, columns, transactions — this game keeps every block you place in one). The floating documents are Cosmos DB in Fabric (schema-flexible JSON for apps and AI agents). And the killer benefit: both mirror their data into OneLake automatically, so analytics runs with ZERO ETL. The classic toolbox is still there too: GRANT/DENY, row/column-level security, dynamic data masking.',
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
          {
            ...SEMANTIC_MODEL,
            label: 'Semantic model (Power BI)',
            info: {
              title: 'Semantic model powered',
              text: 'The governed business view for Power BI: measures, relationships — and row-level security roles, so two viewers of the same report can legitimately see different numbers. Your Confidential label inherits into it too.',
            },
          },
          {
            ...SQL_ENDPOINT,
            label: 'SQL analytics endpoint',
            info: {
              title: 'SQL analytics endpoint',
              text: 'Every Lakehouse and Warehouse exposes plain T-SQL for free — connect any tool that speaks SQL and query the gold tables directly, with OneLake security still enforced.',
            },
          },
          {
            ...CUSTOM_ENDPOINT,
            label: 'Custom endpoints (GraphQL/REST)',
            info: {
              title: 'Custom endpoints — apps & agents',
              text: 'APIs for applications: this very game talks to its Fabric SQL database through exactly this kind of GraphQL endpoint. Your data products become services other software can build on.',
            },
          },
          {
            ...DASHBOARD_PILLAR,
            label: 'Live dashboard',
            info: {
              title: 'Live dashboard lit',
              text: 'Real-Time dashboards stay lit by the hot path, updating within seconds of each event — no refresh button, no schedule. The stream you opened feeds it.',
            },
          },
        ],
      },
    ],
    card: {
      heading: 'The intelligence layer — where data becomes answers',
      text: 'Everything you built flows here. SEMANTIC MODELS give Power BI a governed business view — and apply row-level security roles, so two viewers of the same report can legitimately see different numbers. Every Lakehouse and Warehouse exposes a SQL ANALYTICS ENDPOINT for plain T-SQL. CUSTOM ENDPOINTS (like the GraphQL API this game runs on) serve applications and agents. LIVE DASHBOARDS stay lit by the hot path. And look up: your Confidential label inherited all the way into the model — reports built on it carry it too.',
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
        text: 'Ask the Agent a question about the gold data (press E at the glowing pillar) — the console shows REAL answers from the published gold-agent',
        kind: 'interact',
        interactAt: [
          {
            ...AGENT_PILLAR,
            label: 'Data agent',
            info: {
              title: 'Data agent consulted',
              text: 'The agent answers natural-language questions by querying governed data — under a real Fabric identity, so row-level and OneLake security still apply to AI. It can never reveal data that identity could not query itself; the console shows which identity ran the query.',
            },
          },
        ],
      },
      {
        id: 'q5-ontology',
        text: 'Teach it your business language: place 3 Link blocks (slot 5) on the ontology pedestal',
        kind: 'place-blocks',
        cells: ONTOLOGY_SLOTS,
        blockType: 'link',
        completionInfo: {
          title: 'Ontology wired',
          text: 'You just gave the agent a business vocabulary: Player and World entities, linked by what was built where. Now consult it again at the pedestal and compare the answers.',
        },
      },
      {
        id: 'q5-compare',
        text: 'Now ask THROUGH the ontology (press E at the pedestal or the agent again): same data, business-grounded answers — see the difference side by side',
        kind: 'interact',
        anyTarget: true,
        interactAt: [
          {
            ...ONTOLOGY_SLOTS[1],
            label: 'Ontology-grounded agent',
          },
          {
            ...AGENT_PILLAR,
            label: 'Ontology-grounded agent',
          },
        ],
      },
    ],
    card: {
      heading: 'Data agents & ontologies',
      text: 'The agent first queried raw tables directly. With the ontology in place it reasons in your business terms — entities and relationships — so answers stay grounded in governed data. That is Fabric data agents plus Fabric IQ ontologies. And governance guards AI too: a data agent executes under a real Fabric identity, so row-level and OneLake security still apply — it can never reveal data that identity could not query itself. (In this standalone demo the console labels which identity ran each query — here a workspace relay, since the browser has no direct user-token path to agents.)',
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
