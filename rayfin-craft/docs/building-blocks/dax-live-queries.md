# DAX live queries (as the signed-in user)

> **Use this when** you want the browser to read live analytics from a Fabric
> **semantic model**, executed under the **player's own identity** — so RLS and
> governance on the model apply to what each user can see.

## The idea

A Rayfin App embedded in the Fabric portal can query a semantic model over a
**postMessage proxy** that the host frame provides. No token handling in your
code: the portal mints a Power BI token for the signed-in user
(audience `https://analysis.windows.net/powerbi/api`) and the SDK forwards your
`executeDax` calls. Because it runs as the user, *governance applies to AI /
analytics too* — a point the game makes explicitly at the Agent Observatory.

Only **DAX reads** are available over this channel (no writes, no GraphQL). It is
**portal-embedded only**; standalone windows fall back to snapshots
(see [live-snapshots.md](live-snapshots.md)).

## Building the client

From [`src/services/fabricLive.ts`](../../src/services/fabricLive.ts):

```ts
import { FabricClient } from '@microsoft/fabric-app-data';
import { SemanticModelMessageClient, isRunningInFabric }
  from '@microsoft/fabric-app-data-embed-client';
import { EmbedFabricApiProxy } from '@microsoft/fabric-app-data-proxy';

// Never hardcode ids — they change on every redeploy.
// VITE_FABRIC_WORKSPACE_ID is injected by `rayfin env`; VITE_FABRIC_GOLD_MODEL_ID
// is written to .env.production.local by fabric/provision-fabric.ps1.
const WORKSPACE_ID = import.meta.env.VITE_FABRIC_WORKSPACE_ID as string | undefined;
const GOLD_MODEL_ID = import.meta.env.VITE_FABRIC_GOLD_MODEL_ID as string | undefined;
const liveConfigured = () => Boolean(WORKSPACE_ID && GOLD_MODEL_ID);

let fabricClient: FabricClient | null = null;

function getLiveClient(): FabricClient | null {
  // portal-embedded only, and only when both ids are configured
  if (!isRunningInFabric() || !liveConfigured()) return null;
  if (!fabricClient) {
    const proxy = new EmbedFabricApiProxy(new SemanticModelMessageClient());
    fabricClient = new FabricClient({
      proxy,
      semanticModels: { gold: { workspaceId: WORKSPACE_ID!, itemId: GOLD_MODEL_ID! } },
    });
  }
  return fabricClient;
}
```

`SemanticModelMessageClient` does the postMessage handshake with the parent
portal frame; `EmbedFabricApiProxy` adapts it to the `FabricClient`. You register
each semantic model once by workspace + item id under a friendly alias (`gold`).

## Running a query

```ts
async function daxTable(query: string): Promise<TableResult | null> {
  const client = getLiveClient();
  if (!client) return null;                          // not embedded → caller falls back
  const result = await client.semanticModel('gold').query(query);
  if (result.status !== 'success') throw new Error(result.error.message);
  return {
    columns: result.table.columns.map((c) => c.name.replace(/^.*\[(.*)\]$/, '$1')),
    rows: result.table.rows.map((r) => r.map((v) => String(v ?? ''))),
    provenance:
      'LIVE — DAX on semantic model isle_gold_model, executed as YOU via the Fabric portal session',
  };
}
```

Notes:

- The result is `{ status, table | error }` — always check `status`.
- Column names come back fully qualified (`table[col]`); the regex trims them to
  just `col`.
- Keep a **provenance** string so the UI can show *who* executed the query — this
  app distinguishes "executed as YOU" (DAX) from notebook-produced snapshots.

A real query used by the medallion dashboard:

```ts
await daxTable(
  `EVALUATE ROW(
     "bronze", COUNTROWS(bronze_blockevents),
     "gold_player_stats", COUNTROWS(gold_player_stats),
     "gold_world_activity", COUNTROWS(gold_world_activity),
     "silver", [Total Events])`
);
```

## Mode detection & fallback

`liveMode()` picks the path per load, and every live function tries DAX first and
falls through to a snapshot so the screen always shows *real* data:

```ts
export function liveMode(): LiveMode {
  if (isLocalBackend()) return 'local';
  return isRunningInFabric() ? 'live' : 'snapshot';
}
```

```ts
export async function fetchMirrorTop10(): Promise<TableResult> {
  if (liveMode() === 'live') {
    try {
      const live = await daxTable(/* EVALUATE TOPN(10, …) */);
      if (live) return live;
    } catch { /* fall through to snapshot */ }
  }
  // …read ShowcaseSnapshot instead (see live-snapshots.md)
}
```

## Gotchas

- **Direct Lake needs an initial reframe.** Right after deploying the model, a
  DAX query can fail with *"not refreshed and fallback to DirectQuery is
  disabled"*. Trigger one refresh (`POST /datasets/{id}/refreshes`) after deploy
  — see [`fabric/README.md`](../../../fabric/README.md) step 4.
- **Portal-embedded only.** `isRunningInFabric()` is false in a standalone
  browser tab, so `getLiveClient()` returns `null` — design the fallback in from
  the start.
- **Reads only.** There is no create/update over this proxy; app writes go through
  GraphQL ([data-model-and-rls.md](data-model-and-rls.md)).
