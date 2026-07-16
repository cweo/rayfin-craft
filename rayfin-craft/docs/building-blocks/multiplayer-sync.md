# Multiplayer sync

> **Use this when** you need real-time-ish multiplayer (shared world edits +
> presence) but your backend is **only a database with generated GraphQL** — no
> WebSockets, no push, no server compute. **The database *is* the multiplayer
> server.**

## The idea

Two polling loops over two tables, ~1 s cadence:

- **World edits** — every block place/dig is an append-only `BlockEvent` row.
  Clients poll for new rows since a cursor and apply them locally.
- **Presence** — every client heartbeats its pose into `PlayerWorldState`.
  Clients poll for rows seen recently and render them as remote avatars.

```mermaid
flowchart LR
  A[Player A] -- append BlockEvent --> DB[(Fabric SQL DB)]
  A -- heartbeat PlayerWorldState --> DB
  DB -- poll new events (cursor) --> B[Player B]
  DB -- poll recent presence --> B
```

All logic lives in
[`src/services/RayfinGameSync.ts`](../../src/services/RayfinGameSync.ts) behind
the [`IGameSync`](../../src/services/gameSync.ts) contract, so the engine never
touches GraphQL directly.

## The cadence constants

```ts
const POLL_INTERVAL_MS = 1000;       // world + presence poll
const HEARTBEAT_INTERVAL_MS = 1000;  // publish own pose
const PRESENCE_WINDOW_MS = 8000;     // "online" if seen within 8s
const CURSOR_OVERLAP_MS = 3000;      // re-scan a 3s window to catch late rows
```

## World edits — cursor polling with overlap + dedup

The poll re-reads a small **overlap window** behind the cursor (clocks and commit
order aren't perfectly monotonic) and de-dupes by id, so no event is missed or
applied twice:

```ts
private async pollOnce(): Promise<void> {
  const since = new Date(this.cursorMs - CURSOR_OVERLAP_MS);
  const [events, players] = await Promise.all([
    this.data.BlockEvent.select(['id','x','y','z','blockType','action','user_id','createdAt'])
      .where({ world_id: { eq: this.worldId }, createdAt: { gt: since } })
      .orderBy({ createdAt: 'asc' })
      .first(500)
      .executePaginated(),
    this.data.PlayerWorldState.select(['user_id','displayName','posX','posY','posZ','yaw','lastSeenAt'])
      .where({ world_id: { eq: this.worldId },
               lastSeenAt: { gt: new Date(Date.now() - PRESENCE_WINDOW_MS) } })
      .first(64)
      .executePaginated(),
  ]);
  if (events.items?.length) this.deliver(events.items);
  this.callbacks.onPlayers(
    (players.items ?? [])
      .filter((p) => p.user_id !== this.identity.userId)   // never render yourself
      .map((p) => ({ userId: p.user_id, name: p.displayName,
                     x: p.posX, y: p.posY, z: p.posZ, yaw: p.yaw })));
}
```

`deliver()` advances the cursor and filters seen ids:

```ts
private deliver(rows): void {
  const fresh: WireBlockEvent[] = [];
  for (const row of rows) {
    const at = asDate(row.createdAt);
    this.cursorMs = Math.max(this.cursorMs, at.getTime());   // monotonic cursor
    if (this.seenEventIds.has(row.id)) continue;             // dedup
    this.seenEventIds.add(row.id);
    fresh.push({ id: row.id, /* ... */, createdAt: at });
  }
  if (fresh.length) this.callbacks?.onRemoteBlockEvents(fresh);
}
```

## Presence — heartbeat + window

Each client updates its own `PlayerWorldState` row ~1/s. A player is "online" if
their `lastSeenAt` falls inside `PRESENCE_WINDOW_MS`; the poll query above filters
on exactly that, so stale avatars disappear automatically.

```ts
private async heartbeat(): Promise<void> {
  if (!this.stateRowId || !this.latestPose) return;
  const { pos, yaw, pitch } = this.latestPose;
  await this.data.PlayerWorldState.update({ id: this.stateRowId }, {
    displayName: this.identity.displayName,
    posX: pos.x, posY: pos.y, posZ: pos.z, yaw, pitch,
    lastSeenAt: new Date(),
  });
}
```

## Catch-up on join

`start()` first **replays the full delta log** (`catchUp()`) so a joiner sees the
world exactly as previous players left it — deterministic terrain (see
[stateless-world.md](stateless-world.md)) plus every `BlockEvent` ever appended
for the world. Only then do the poll + heartbeat timers start. Both timers skip
work when `document.hidden` to save capacity.

## History — client-side counting {#history}

Fabric Apps has **no `count()`/`totalCount`** (see
[data-model-and-rls.md](data-model-and-rls.md#gotchas)). `fetchHistory()` pages
the log (up to 10 × 500 rows) and counts in JS, scoped to the current session via
`sessionStartMs`:

```ts
// page until exhausted or cap; tally placed/dug in memory
while (pages < 10) {
  const page = await this.data.BlockEvent.select([...])
    .where({ world_id: { eq: this.worldId }, user_id: { eq: me },
             createdAt: { gt: sessionStart } })
    .orderBy({ createdAt: 'asc' }).first(500).executePaginated();
  // accumulate counts, follow the page cursor...
}
```

## Gotchas

- **Overlap must exceed clock skew / commit lag**, or you'll drop events. 3 s is
  comfortable for a 1 s poll.
- **Dedup set grows unbounded** over a very long session — fine for a demo; cap
  or prune it for production.
- **Writes are fire-and-forget** (append a `BlockEvent`, don't await UI); the
  poll reconciles the authoritative order for everyone, including the author.
- **Presence and edits share one poll** (`Promise.all`) to halve round-trips.
- **Keep intervals ≥ 1 s.** Every poll is capacity on the SQL DB; tighter loops
  buy little at voxel scale.
