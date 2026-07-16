import { entity, role, text, date, uuid } from '@microsoft/rayfin-core';

/**
 * Live-showcase snapshots: real results produced by the workspace notebook
 * (mirror TOP-10, medallion layer counts, sample agent answers), written
 * directly into the SQL database by the Fabric-side jobs and read by the
 * in-game screens when a live query path isn't available (standalone
 * window, sandbox).
 *
 * GraphQL exposes READ ONLY — rows are produced at the database level by
 * the workspace notebook, never through the app API.
 */
@entity()
@role('authenticated', 'read')
export class ShowcaseSnapshot {
  @uuid() id!: string;
  /** Snapshot key, e.g. 'mirror-top10', 'medallion-state'. */
  @text({ unique: true, max: 255 }) key!: string;
  /** JSON payload — shape depends on the key. */
  @text() payload!: string;
  @date() refreshedAt!: Date;
}
