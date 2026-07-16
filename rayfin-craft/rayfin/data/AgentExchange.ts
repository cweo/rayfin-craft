import { entity, role, text, date, uuid, set } from '@microsoft/rayfin-core';

/**
 * A question for one of the workspace data agents, relayed through the
 * database: the game appends a pending row; the `agent_relay` notebook in
 * the workspace polls for pending rows, calls the real Fabric data agent,
 * and writes the answer back (direct T-SQL, outside the GraphQL API).
 *
 * The player identity is stamped on the request; the agent itself runs
 * under the relay's identity — the UI says so explicitly.
 */
@entity()
@role('authenticated', 'read')
@role('authenticated', 'create', {
  policy: (claims, item) => claims.sub.eq(item.user_id),
})
export class AgentExchange {
  @uuid() id!: string;
  @text({ max: 255 }) user_id!: string;
  /** Which agent: 'gold-agent' (direct) or 'ontology-agent'. */
  @text({ max: 64 }) agent!: string;
  @text({ max: 1000 }) question!: string;
  @set('pending', 'running', 'done', 'error') status!:
    | 'pending'
    | 'running'
    | 'done'
    | 'error';
  @text({ optional: true }) answer?: string;
  @date() createdAt!: Date;
  @date({ optional: true }) answeredAt?: Date;
}
