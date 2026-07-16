# Data-agent relay

> **Use this when** you need to call a Fabric **data agent** (or any workspace
> capability that has **no browser SDK and no user-token path**) from a stateless
> app. The pattern generalizes to "let a notebook/job do privileged work the
> browser can't."

## The problem

Fabric **data agents are not browser-callable.** There is no client SDK and no
way to mint a user token for them from the SPA. So the app can't ask an agent a
question directly.

## The solution — relay through the database

Use the one backend you *do* have (the Fabric SQL DB) as a message queue:

1. The **browser** appends a request row (`AgentExchange`, `status: pending`) via
   the normal GraphQL data plane, stamped with the player's id (RLS create-own).
2. A **workspace notebook** polls for pending rows over T-SQL, calls the real
   agent under its **own (owner) identity**, and writes the answer back.
3. The **browser** polls the same row until it's `done`/`error`.

The player identity is *recorded* but the agent runs as the **owner** — so the UI
labels it honestly ("request by you, executed by the workspace relay").

```mermaid
sequenceDiagram
    participant U as Player (browser)
    participant GQL as Rayfin GraphQL
    participant DB as Fabric SQL DB
    participant NB as showcase_refresh notebook (Owner)
    participant DA as Fabric data agent

    U->>GQL: create AgentExchange {pending, user_id: me}
    GQL->>DB: insert (RLS create-own)
    par app polls
        loop every 2.5s
            U->>GQL: read status by id
        end
    and relay works
        NB->>DB: SELECT ... WHERE status='pending'
        NB->>DB: UPDATE ... status='running'
        NB->>DA: FabricOpenAI(agent).ask(question)
        DA-->>NB: answer
        NB->>DB: UPDATE ... status='done', answer
    end
    U->>GQL: status=done → render (labeled "executed by relay")
```

## The request entity

[`rayfin/data/AgentExchange.ts`](../../rayfin/data/AgentExchange.ts):

```ts
@entity()
@role('authenticated', 'read')
@role('authenticated', 'create', {
  policy: (claims, item) => claims.sub.eq(item.user_id),
})
export class AgentExchange {
  @uuid() id!: string;
  @text({ max: 255 }) user_id!: string;
  @text({ max: 64 }) agent!: string;         // 'gold-agent' | 'ontology-agent'
  @text({ max: 1000 }) question!: string;
  @set('pending', 'running', 'done', 'error') status!:
    | 'pending' | 'running' | 'done' | 'error';
  @text({ optional: true }) answer?: string;
  @date() createdAt!: Date;
  @date({ optional: true }) answeredAt?: Date;
}
```

## Browser side — enqueue and poll

[`src/services/fabricLive.ts`](../../src/services/fabricLive.ts), `askAgentLive()`:

```ts
export async function askAgentLive(
  agent: 'gold-agent' | 'ontology-agent',
  question: string,
  userId: string,
  onStatus: (s: string) => void
): Promise<AgentAnswer> {
  const data = getRayfinClient().data;
  const created = await data.AgentExchange.create({
    user_id: userId, agent, question, status: 'pending', createdAt: new Date(),
  });
  const id = created.id;
  onStatus('queued for the relay…');
  const deadline = Date.now() + 150_000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 2500));
    const rows = await data.AgentExchange.select(['status', 'answer'])
      .where({ id: { eq: id } }).first(1).executePaginated();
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
```

Gate the UI on a **heartbeat** so users can't fire questions when the relay isn't
running:

```ts
export async function relayAlive(): Promise<boolean> {
  const snap = await snapshot<{ alive_until: number }>('relay-heartbeat');
  return !!snap && snap.payload.alive_until * 1000 > Date.now();
}
```

## Notebook side — the relay loop

[`fabric/notebooks/showcase_refresh.py`](../../../fabric/notebooks/showcase_refresh.py).
It authenticates to the game DB with its **own** identity (see [auth.md](auth.md)
Flow C) and calls the agent via the assistants-style API:

```python
def ask_agent(agent_name, question, timeout_s=120):
    from fabric.dataagent.client import FabricOpenAI
    client = FabricOpenAI(artifact_name=agent_name)
    assistant = client.beta.assistants.create(model="not used")
    thread = client.beta.threads.create()
    client.beta.threads.messages.create(thread_id=thread.id, role="user", content=question)
    client.beta.threads.runs.create_and_poll(
        thread_id=thread.id, assistant_id=assistant.id, timeout=timeout_s)
    messages = client.beta.threads.messages.list(thread_id=thread.id, order="desc")
    for m in messages:
        if m.role == "assistant":
            return "".join(c.text.value for c in m.content
                           if getattr(c, "type", "") == "text")
    return "(no answer)"

deadline = time.time() + RELAY_MINUTES * 60
while time.time() < deadline:
    upsert_snapshot(cur, "relay-heartbeat", {"alive_until": deadline})
    cur.execute("SELECT TOP 5 id, agent, question FROM AgentExchanges "
                "WHERE status = 'pending' ORDER BY createdAt ASC")
    for row_id, agent, question in cur.fetchall():
        cur.execute("UPDATE AgentExchanges SET status='running' WHERE id = ?", row_id)
        try:
            answer, status = ask_agent(agent, question), "done"
        except Exception as e:
            answer, status = f"Agent error: {e}", "error"
        cur.execute("UPDATE AgentExchanges SET status=?, answer=?, answeredAt=? WHERE id=?",
                    status, answer[:8000], datetime.now(timezone.utc), row_id)
    time.sleep(3)
```

Run it on a schedule (or before demos) with `RELAY_MINUTES > 0`. It writes the
heartbeat every iteration, so `relayAlive()` flips true within seconds.

## Gotchas

- **Owner ≠ user.** The agent answers under the notebook's identity, not the
  player's. Label it in the UI; don't imply per-user governance on this path.
- **Table name vs entity name.** The generated SQL table is pluralized
  (`AgentExchanges`) even though the entity is `AgentExchange` — match it in raw
  T-SQL.
- **Cap the answer length** before writing (`answer[:8000]`) to fit the column.
- **Precompute the common questions** as snapshots too (see
  [live-snapshots.md](live-snapshots.md)) so the demo has instant, real answers
  even before the relay warms up.
