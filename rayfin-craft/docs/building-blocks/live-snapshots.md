# Live snapshots

> **Use this when** a screen must show **real Fabric results** but the live query
> path isn't available (standalone window outside the portal, local sandbox, or
> a preview surface with no browser API). A scheduled job writes real results
> into the game DB; the app reads them back.

## Why

The game runs in three contexts:

| Context | Live DAX? | Data agents? |
| --- | --- | --- |
| Inside the Fabric portal | ✅ user identity | ❌ (relay only) |
| Standalone app URL | ❌ (embed-only) | ❌ |
| Local sandbox | ❌ | ❌ |

Snapshots are the **common floor**: every context can read a `ShowcaseSnapshot`
row over the ordinary GraphQL data plane, so every screen has *something real*
to show — and the same reader is the graceful-degradation fallback for the live
paths (see [dax-live-queries.md](dax-live-queries.md) and
[data-agent-relay.md](data-agent-relay.md)).

## The entity — read-only by design

[`rayfin/data/ShowcaseSnapshot.ts`](../../rayfin/data/ShowcaseSnapshot.ts):

```ts
@entity()
@role('authenticated', 'read')      // READ ONLY — no create/update policy
export class ShowcaseSnapshot {
  @uuid() id!: string;
  @text({ unique: true, max: 255 }) key!: string;   // 'mirror-top10', ...
  @text() payload!: string;                          // JSON, shape per key
  @date() refreshedAt!: Date;
}
```

There is **no create/update role** on this entity, so the app can never forge a
snapshot. Rows are produced at the **database level** by the workspace notebook
(`showcase_refresh`) — which connects with its own identity and writes straight
to the table, bypassing GraphQL entirely.

## The reader

[`src/services/fabricLive.ts`](../../src/services/fabricLive.ts) — one generic
helper deserializes any snapshot:

```ts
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
```

Typed accessors wrap it per key, e.g. medallion layer samples:

```ts
export async function fetchMedallionSample(
  layer: 'bronze' | 'silver' | 'gold'
): Promise<LayerSample | null> {
  const snap = await snapshot<{ table: string; columns: string[]; rows: string[][] }>(
    `medallion-${layer}-sample`);
  return snap ? { ...snap.payload, refreshedAt: snap.refreshedAt } : null;
}
```

## The keys

The notebook writes these keys (each `payload` is JSON):

| Key | Payload | Read by |
| --- | --- | --- |
| `mirror-top10` | `{columns, rows, source}` | mirror terminal |
| `medallion-state` | `{counts, top_players}` | medallion dashboard |
| `medallion-{bronze,silver,gold}-sample` | `{table, columns, rows}` | layer inspector |
| `agent-direct-samples` | `{agent, samples[]}` | direct agent console |
| `agent-ontology-samples` | `{agent, samples[]}` | ontology agent console |
| `relay-heartbeat` | `{alive_until}` | relay liveness gate |

## The fallback pattern

Live-first, snapshot-second — the caller tries the live path, and on any failure
falls through to the snapshot with honest provenance:

```ts
export async function fetchMirrorTop10(): Promise<TableResult> {
  if (liveMode() === 'live') {
    try {
      const live = await daxTable(/* ... */);
      if (live) return live;                    // "executed as YOU"
    } catch { /* fall through */ }
  }
  const snap = await snapshot<{ columns; rows; source }>('mirror-top10');
  if (snap) return { ...snap.payload,
    provenance: `REAL result from the workspace notebook (${snap.payload.source})`,
    refreshedAt: snap.refreshedAt };
  throw new Error('No mirror data yet — the showcase notebook has not run.');
}
```

## Gotchas

- **Snapshots are periodic, not live.** Always surface `refreshedAt` so viewers
  know how stale the data is.
- **Keep the payload small.** It's a single `NVARCHAR(MAX)` column round-tripped
  through GraphQL — store a top-N sample, not a full table.
- **The notebook writes raw T-SQL** against the pluralized table name
  (`ShowcaseSnapshots`) with an upsert keyed on `key`; the app only ever reads.
- **`liveMode()` decides the path** (`'live' | 'snapshot' | 'local'`) from
  `isRunningInFabric()` / `isLocalBackend()` — one switch, every screen.
