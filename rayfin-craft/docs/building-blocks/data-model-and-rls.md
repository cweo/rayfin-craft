# Data model & row-level security

> **Use this when** you want your tables, API, and per-user authorization to come
> from one source of truth — TypeScript — with no hand-written SQL or GraphQL.

## The idea

In a Rayfin App you don't write SQL DDL or GraphQL resolvers. You declare
**entities** as decorated TypeScript classes in `rayfin/data/`, export them from a
schema, and Rayfin generates the Fabric SQL tables **and** a typed GraphQL CRUD
API from them. Authorization is declared right on the entity with `@role`.

## Declaring an entity

[`rayfin/data/BlockEvent.ts`](../../rayfin/data/BlockEvent.ts) — the append-only
world-delta log that doubles as per-user history:

```ts
import { entity, role, text, int, date, uuid, set } from '@microsoft/rayfin-core';

@entity()
@role('authenticated', 'read')
@role('authenticated', 'create', {
  policy: (claims, item) => claims.sub.eq(item.user_id),
})
export class BlockEvent {
  @uuid() id!: string;
  @text() world_id!: string;
  @int() x!: number;
  @int() y!: number;
  @int() z!: number;
  @text({ min: 1, max: 32 }) blockType!: string;
  @set('place', 'dig') action!: 'place' | 'dig';
  @text() user_id!: string;
  @date() createdAt!: Date;
}
```

Column decorators (`@uuid`, `@text`, `@int`, `@decimal`, `@date`, `@set`) map to
SQL types and to validation. Constraints like `{ unique: true, max: 255 }` and
`{ optional: true }` are enforced at the data plane.

## Row-level security — the create-own pattern

The workhorse rule across this app is **"anyone can read, but you can only write
your own rows."** It appears on every player-owned entity:

```ts
@role('authenticated', 'read')
@role('authenticated', ['create', 'update'], {
  policy: (claims, item) => claims.sub.eq(item.user_id),
})
```

`claims.sub` is the signed-in user's id (Microsoft Entra `sub` claim, from the
auth flow — see [auth.md](auth.md)). The backend rejects any insert/update whose
`user_id` ≠ the caller's `sub`. This is what makes the game history genuinely
"attached to the user": you cannot forge someone else's build events.

Variations used in the demo:

| Entity | Rule | Why |
|---|---|---|
| [`Player`](../../rayfin/data/Player.ts), [`PlayerWorldState`](../../rayfin/data/PlayerWorldState.ts), [`QuestProgress`](../../rayfin/data/QuestProgress.ts) | read all; `['create','update']` own | presence & leaderboard are public; writes are yours |
| [`BlockEvent`](../../rayfin/data/BlockEvent.ts), [`AgentExchange`](../../rayfin/data/AgentExchange.ts) | read all; `create` own | append-only; no updates |
| [`ShowcaseSnapshot`](../../rayfin/data/ShowcaseSnapshot.ts) | `read` only | rows are produced by a notebook at the DB level, never via the app ([live-snapshots.md](live-snapshots.md)) |
| [`World`](../../rayfin/data/World.ts) | `['read','create']` for all authenticated | shared catalog of worlds |

## Registering the schema

Every entity must be exported from
[`rayfin/data/schema.ts`](../../rayfin/data/schema.ts) — both as a type map (for
the typed client) and as a runtime array (for codegen/deploy):

```ts
export type CraftAppSchema = {
  World: World;
  Player: Player;
  PlayerWorldState: PlayerWorldState;
  QuestProgress: QuestProgress;
  BlockEvent: BlockEvent;
  ShowcaseSnapshot: ShowcaseSnapshot;
  AgentExchange: AgentExchange;
};

export const schema = [World, Player, PlayerWorldState, QuestProgress,
  BlockEvent, ShowcaseSnapshot, AgentExchange];
```

`CraftAppSchema` is the generic parameter for `RayfinClient<CraftAppSchema>`, which
gives you fully typed `.data.BlockEvent.select([...])` / `.create({...})` calls.

## Synthetic unique keys (a Fabric Apps constraint)

Fabric Apps supports a **single UUID primary key named `id`** and **no composite
unique keys**. When you need "one row per (user, world)", synthesize a unique text
column instead. `PlayerWorldState` does exactly this:

```ts
@text({ unique: true, max: 255 }) key!: string;   // 'user_id:world_id'
```

…and the client computes `` `${userId}:${worldId}` `` before upserting. Keep a
`max` bound on unique text columns — unbounded `NVARCHAR(MAX)`-style unique
columns fail schema apply on the Fabric SQL side (see the gotcha in
[`fabric/README.md`](../../../fabric/README.md)).

## Gotchas

- **No `count()` / `totalCount`** on the fluent client — count client-side by
  paging (see [multiplayer-sync.md](multiplayer-sync.md#history) for the paging
  loop).
- **No many-to-many / relationships** — model links as plain foreign-key text
  columns and join in code.
- **Schema is owned by code.** Never edit tables in the portal; change the entity
  and redeploy. You also can't attach a pre-existing database.
