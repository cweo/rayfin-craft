import { FabricClient } from '@microsoft/fabric-app-data';
import { SemanticModelMessageClient, isRunningInFabric } from '@microsoft/fabric-app-data-embed-client';
import { EmbedFabricApiProxy } from '@microsoft/fabric-app-data-proxy';

import { getRayfinClient, isLocalBackend } from './rayfinClient';

/**
 * Live bridge to the REAL Fabric items behind the game.
 *
 * Two paths, best available wins:
 *  - LIVE  — when the app runs inside the Fabric portal, DAX queries execute
 *    through the host's postMessage proxy **under the player's identity**
 *    against the `isle_gold_model` semantic model (Direct Lake over the
 *    medallion lakehouse + the SQL DB's OneLake replica).
 *  - SNAPSHOT — real results periodically written into the game DB by the
 *    `showcase_refresh` workspace notebook (also the only path for the data
 *    agents, which have no browser-callable API; the relay executes them).
 */

// Both are injected at build time (never hardcoded — they change on every
// redeploy). WORKSPACE_ID comes from `rayfin env` (same value the auth flow
// uses). GOLD_MODEL_ID is the id of the `isle_gold_model` semantic model,
// written to `.env.production.local` by `fabric/provision-fabric.ps1` after the
// model is (re)created. If either is missing the live bridge degrades to
// SNAPSHOT instead of querying a stale/wrong model id.
const WORKSPACE_ID = import.meta.env.VITE_FABRIC_WORKSPACE_ID as
  | string
  | undefined;
const GOLD_MODEL_ID = import.meta.env.VITE_FABRIC_GOLD_MODEL_ID as
  | string
  | undefined;

/** True only when both Fabric ids needed for live DAX are configured. */
function liveConfigured(): boolean {
  return Boolean(WORKSPACE_ID && GOLD_MODEL_ID);
}

export type LiveMode = 'live' | 'snapshot' | 'local';

export interface TableResult {
  columns: string[];
  rows: string[][];
  /** Where this data came from + which identity executed. */
  provenance: string;
  refreshedAt?: string;
}

export interface MedallionState {
  counts: Record<string, number>;
  topPlayers: Array<Record<string, string>>;
  provenance: string;
  refreshedAt?: string;
}

export interface AgentAnswer {
  question: string;
  answer: string;
  provenance: string;
}

let fabricClient: FabricClient | null = null;

function getLiveClient(): FabricClient | null {
  if (!isRunningInFabric() || !liveConfigured()) return null;
  if (!fabricClient) {
    const proxy = new EmbedFabricApiProxy(new SemanticModelMessageClient());
    fabricClient = new FabricClient({
      proxy,
      semanticModels: {
        gold: { workspaceId: WORKSPACE_ID!, itemId: GOLD_MODEL_ID! },
      },
    });
  }
  return fabricClient;
}

/** Which mode the live screens run in right now. */
export function liveMode(): LiveMode {
  if (isLocalBackend()) return 'local';
  // Live DAX needs both the portal host AND the model ids; otherwise SNAPSHOT.
  return isRunningInFabric() && liveConfigured() ? 'live' : 'snapshot';
}

// ---------------------------------------------------------------------------

async function daxTable(query: string): Promise<TableResult | null> {
  const client = getLiveClient();
  if (!client) return null;
  const result = await client.semanticModel('gold').query(query);
  if (result.status !== 'success') {
    throw new Error(result.error.message);
  }
  return {
    columns: result.table.columns.map((c) =>
      c.name.replace(/^.*\[(.*)\]$/, '$1')
    ),
    rows: result.table.rows.map((r) => r.map((v) => String(v ?? ''))),
    provenance:
      'LIVE — DAX on semantic model isle_gold_model, executed as YOU via the Fabric portal session',
  };
}

async function snapshot<T>(key: string): Promise<{ payload: T; refreshedAt: string } | null> {
  const data = getRayfinClient().data;
  const rows = await data.ShowcaseSnapshot.select(['payload', 'refreshedAt'])
    .where({ key: { eq: key } })
    .first(1)
    .executePaginated();
  const row = rows.items?.[0];
  if (!row) return null;
  return {
    payload: JSON.parse(row.payload) as T,
    refreshedAt: new Date(row.refreshedAt as unknown as string).toLocaleString(),
  };
}

// ---------------------------------------------------------------------------

/** The mirror terminal: latest 10 events from the OneLake replica. */
export async function fetchMirrorTop10(): Promise<TableResult> {
  if (liveMode() === 'live') {
    try {
      const live = await daxTable(
        `EVALUATE TOPN(10, SELECTCOLUMNS(bronze_blockevents, "world", [world_id], "x", [x], "y", [y], "z", [z], "block", [blockType], "action", [action], "player", [user_id], "at", [createdAt]), [at], DESC)`
      );
      if (live) return live;
    } catch {
      // fall through to snapshot
    }
  }
  const snap = await snapshot<{
    columns: string[];
    rows: string[][];
    source: string;
  }>('mirror-top10');
  if (snap) {
    return {
      columns: snap.payload.columns,
      rows: snap.payload.rows,
      provenance: `REAL result from the workspace notebook (${snap.payload.source})`,
      refreshedAt: snap.refreshedAt,
    };
  }
  throw new Error('No mirror data yet — the showcase notebook has not run.');
}

/** The medallion dashboard: real per-layer row counts + top players. */
export async function fetchMedallionState(): Promise<MedallionState> {
  if (liveMode() === 'live') {
    try {
      const counts = await daxTable(
        `EVALUATE ROW("bronze", COUNTROWS(bronze_blockevents), "gold_player_stats", COUNTROWS(gold_player_stats), "gold_world_activity", COUNTROWS(gold_world_activity), "silver", [Total Events])`
      );
      const top = await daxTable(
        `EVALUATE TOPN(5, SELECTCOLUMNS(gold_player_stats, "player", [player_name], "placed", [blocks_placed], "dug", [blocks_dug], "xp", [xp], "quests", [quests_completed]), [placed], DESC)`
      );
      if (counts && top) {
        const rec: Record<string, number> = {};
        counts.columns.forEach((c, i) => {
          rec[c] = Number(counts.rows[0]?.[i] ?? 0);
        });
        return {
          counts: rec,
          topPlayers: top.rows.map((r) =>
            Object.fromEntries(top.columns.map((c, i) => [c, r[i]]))
          ),
          provenance: counts.provenance,
        };
      }
    } catch {
      // fall through to snapshot
    }
  }
  const snap = await snapshot<{
    counts: Record<string, number>;
    top_players: Array<Record<string, string>>;
  }>('medallion-state');
  if (snap) {
    return {
      counts: snap.payload.counts,
      topPlayers: snap.payload.top_players,
      provenance: 'REAL medallion state written by the workspace notebook',
      refreshedAt: snap.refreshedAt,
    };
  }
  throw new Error('No medallion data yet — the showcase notebook has not run.');
}

/** One REAL sample of a medallion layer (from the workspace notebook). */
export interface LayerSample {
  table: string;
  columns: string[];
  rows: string[][];
  refreshedAt?: string;
}

export async function fetchMedallionSample(
  layer: 'bronze' | 'silver' | 'gold'
): Promise<LayerSample | null> {
  const snap = await snapshot<{
    table: string;
    columns: string[];
    rows: string[][];
  }>(`medallion-${layer}-sample`);
  if (!snap) return null;
  return { ...snap.payload, refreshedAt: snap.refreshedAt };
}

// ---------------------------------------------------------------------------

/** Whether the live agent relay is currently answering free-text questions. */
export async function relayAlive(): Promise<boolean> {
  try {
    const snap = await snapshot<{ alive_until: number }>('relay-heartbeat');
    return !!snap && snap.payload.alive_until * 1000 > Date.now();
  } catch {
    return false;
  }
}

/** Pre-computed (but REAL) agent Q&A samples for instant display. */
export async function fetchAgentSamples(
  agent: 'gold-agent' | 'ontology-agent'
): Promise<AgentAnswer[]> {
  const key =
    agent === 'gold-agent' ? 'agent-direct-samples' : 'agent-ontology-samples';
  const snap = await snapshot<{
    samples: Array<{ question: string; answer: string }>;
  }>(key);
  if (!snap) return [];
  return snap.payload.samples.map((s) => ({
    ...s,
    provenance: `REAL answer from the published '${agent}' Fabric data agent (via workspace notebook)`,
  }));
}

/**
 * Ask a live free-text question via the relay. Appends a pending
 * AgentExchange row (stamped with the player identity) and polls until the
 * relay notebook answers. The AGENT runs under the relay's identity — the
 * console says so.
 */
export async function askAgentLive(
  agent: 'gold-agent' | 'ontology-agent',
  question: string,
  userId: string,
  onStatus: (s: string) => void
): Promise<AgentAnswer> {
  const data = getRayfinClient().data;
  const created = await data.AgentExchange.create({
    user_id: userId,
    agent,
    question,
    status: 'pending',
    createdAt: new Date(),
  });
  const id = created.id;
  onStatus('queued for the relay…');
  const deadline = Date.now() + 150_000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 2500));
    const rows = await data.AgentExchange.select(['status', 'answer'])
      .where({ id: { eq: id } })
      .first(1)
      .executePaginated();
    const row = rows.items?.[0];
    if (row?.status === 'running') onStatus('agent is thinking…');
    if (row?.status === 'done' || row?.status === 'error') {
      return {
        question,
        answer: row.answer ?? '(no answer)',
        provenance: `LIVE answer from '${agent}' — request by you, executed by the workspace relay`,
      };
    }
  }
  throw new Error('The relay did not answer in time.');
}
