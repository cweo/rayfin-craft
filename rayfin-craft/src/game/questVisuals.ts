import type { GameEngine } from './engine';
import {
  AGENT_PILLAR,
  BRONZE_ROW,
  COSMOS_PEDESTAL,
  CUSTOM_ENDPOINT,
  DASHBOARD_PILLAR,
  EVENTHOUSE_BRONZE,
  EVENTHOUSE_GOLD,
  EVENTHOUSE_SILVER,
  EVENTSTREAM_PILLAR,
  FORGES,
  GOLD_STEP_SLOTS,
  HOPPER,
  HOT_VALVE,
  ISLANDS,
  ISLE_GROUND,
  OBELISKS,
  ONELAKE_POST,
  ONTOLOGY_SLOTS,
  PURVIEW_POST,
  SEMANTIC_MODEL,
  SILVER_SLOTS,
  SOURCE_ISLETS,
  SQL_ENDPOINT,
  VAULT_SLOTS,
} from './fabricIsle';
import type { QuestRuntime } from './questRuntime';

/** Floating labels for the Fabric Isle: islands, totems, quest stations. */
export function isleLabels() {
  return [
    ...ISLANDS.map((i) => ({
      x: i.center.x,
      y: ISLE_GROUND + 6.5,
      z: i.center.z,
      text: i.label,
      scale: 4,
    })),
    ...SOURCE_ISLETS.map((s) => ({
      x: s.center.x,
      y: ISLE_GROUND + 5.2,
      z: s.center.z,
      text: s.label,
      scale: 3.4,
    })),
    ...FORGES.map((f) => ({
      x: f.inlet.x,
      y: ISLE_GROUND + 4.6,
      z: f.inlet.z - 2,
      text: f.engine,
      scale: 2.2,
    })),
    ...OBELISKS.map((o) => ({
      x: o.pos.x,
      y: ISLE_GROUND + 5,
      z: o.pos.z,
      text:
        o.mode === 'shortcut'
          ? 'Shortcut'
          : o.mode === 'choice'
            ? 'Mirror or zero-copy?'
            : 'Mirror',
      scale: 2.4,
    })),
    // Cold Path Isle — the Lakehouse medallion.
    { x: BRONZE_ROW[1].x, y: ISLE_GROUND + 3.4, z: BRONZE_ROW[1].z, text: 'Bronze — raw', scale: 2.2 },
    { x: SILVER_SLOTS[1].x, y: ISLE_GROUND + 4.4, z: SILVER_SLOTS[1].z, text: 'Silver — cleaned', scale: 2.2 },
    { x: GOLD_STEP_SLOTS[1].x, y: ISLE_GROUND + 5.4, z: GOLD_STEP_SLOTS[1].z, text: 'Gold — curated', scale: 2.2 },
    { x: SILVER_SLOTS[1].x, y: ISLE_GROUND + 5.6, z: SILVER_SLOTS[1].z - 1, text: 'Lakehouse', scale: 3 },
    // Hot Path Isle — Eventstream → Eventhouse with its own medallion.
    { x: EVENTSTREAM_PILLAR.x, y: ISLE_GROUND + 4.6, z: EVENTSTREAM_PILLAR.z, text: 'Eventstream', scale: 2.4 },
    { x: HOT_VALVE.x, y: ISLE_GROUND + 3.6, z: HOT_VALVE.z, text: 'Hot-path valve', scale: 2 },
    { x: EVENTHOUSE_SILVER.x, y: ISLE_GROUND + 6, z: EVENTHOUSE_SILVER.z, text: 'Eventhouse — auto-refined', scale: 3 },
    { x: EVENTHOUSE_BRONZE.x, y: ISLE_GROUND + 3.2, z: EVENTHOUSE_BRONZE.z, text: 'Bronze', scale: 1.8 },
    { x: EVENTHOUSE_SILVER.x, y: ISLE_GROUND + 4.2, z: EVENTHOUSE_SILVER.z, text: 'Silver', scale: 1.8 },
    { x: EVENTHOUSE_GOLD.x, y: ISLE_GROUND + 5.2, z: EVENTHOUSE_GOLD.z, text: 'Gold', scale: 1.8 },
    // Intelligence Isle — the consumption layer.
    { x: SEMANTIC_MODEL.x, y: ISLE_GROUND + 4, z: SEMANTIC_MODEL.z, text: 'Semantic model', scale: 2.2 },
    { x: SQL_ENDPOINT.x, y: ISLE_GROUND + 4, z: SQL_ENDPOINT.z, text: 'SQL endpoint', scale: 2.2 },
    { x: CUSTOM_ENDPOINT.x, y: ISLE_GROUND + 4, z: CUSTOM_ENDPOINT.z, text: 'Custom endpoints', scale: 2.2 },
    { x: DASHBOARD_PILLAR.x, y: ISLE_GROUND + 4.8, z: DASHBOARD_PILLAR.z, text: 'Live dashboard', scale: 2.2 },
    // Governance posts.
    { x: PURVIEW_POST.x, y: ISLE_GROUND + 4.2, z: PURVIEW_POST.z, text: 'Purview labeling post', scale: 2.6 },
    { x: ONELAKE_POST.x, y: ISLE_GROUND + 4.2, z: ONELAKE_POST.z, text: 'OneLake security', scale: 2.4 },
    // Vault + Observatory stations.
    { x: COSMOS_PEDESTAL.x, y: ISLE_GROUND + 4.2, z: COSMOS_PEDESTAL.z, text: 'Cosmos DB', scale: 2.2 },
    {
      x: AGENT_PILLAR.x,
      y: ISLE_GROUND + 4.4,
      z: AGENT_PILLAR.z,
      text: 'Data agent',
      scale: 2.2,
    },
  ];
}

/**
 * Governance tags to render right now, derived from quest progress: the
 * Confidential label applied at the Purview post visibly inherits
 * downstream as the tour advances (lakehouse → eventhouse → semantic
 * model → ontology).
 */
export function governanceTags(
  quests: QuestRuntime
): Array<{ x: number; y: number; z: number; text: string }> {
  if (!quests.isObjectiveDone('q1-label')) return [];
  const tags = OBELISKS.map((o) => ({
    x: o.ghostAt.x,
    y: o.ghostAt.y + 4.2,
    z: o.ghostAt.z,
    text: '🔒 Confidential',
  }));
  if (quests.isObjectiveDone('q2-gold')) {
    const gold = GOLD_STEP_SLOTS[1];
    tags.push({
      x: gold.x,
      y: gold.y + 2.6,
      z: gold.z,
      text: '🔒 Confidential',
    });
  }
  if (quests.isObjectiveDone('q3h-eventhouse')) {
    tags.push({
      x: EVENTHOUSE_GOLD.x,
      y: EVENTHOUSE_GOLD.y + 2.4,
      z: EVENTHOUSE_GOLD.z,
      text: '🔒 Confidential',
    });
  }
  if (quests.isObjectiveDone('q5i-stations')) {
    tags.push({
      x: SEMANTIC_MODEL.x,
      y: SEMANTIC_MODEL.y + 2.8,
      z: SEMANTIC_MODEL.z,
      text: '🔒 Inherited label',
    });
  }
  if (quests.isObjectiveDone('q5-ontology')) {
    tags.push({
      x: ONTOLOGY_SLOTS[1].x,
      y: ONTOLOGY_SLOTS[1].y + 2.6,
      z: ONTOLOGY_SLOTS[1].z,
      text: '🔒 Governed AI',
    });
  }
  return tags;
}

/** The obelisk (if any) whose pillar contains the given block. */
export function obeliskAt(anchor: { x: number; y: number; z: number }) {
  return (
    OBELISKS.find(
      (o) =>
        Math.hypot(o.pos.x - anchor.x, o.pos.z - anchor.z) < 2 &&
        Math.abs(o.pos.y - anchor.y) < 4
    ) ?? null
  );
}

/**
 * Trigger the visuals when a quest anchor is activated: beams for
 * metadata links, ghost holograms for replicas, streams for events.
 * For the SAP obelisk, `sapMode` carries the player's choice.
 */
export function playAnchorVisuals(
  engine: GameEngine,
  anchor: { x: number; y: number; z: number },
  currentGhosts: Set<string>,
  sapMode?: 'mirror' | 'zerocopy'
): void {
  // Mirror Bay obelisks → beam from the source islet + ghost replica.
  const obelisk = obeliskAt(anchor);
  if (obelisk) {
    const islet = SOURCE_ISLETS.find((s) => s.id === obelisk.sourceId);
    if (islet) {
      engine.triggerBeam(
        { x: islet.center.x, y: ISLE_GROUND + 3, z: islet.center.z },
        { x: obelisk.pos.x, y: obelisk.pos.y + 2, z: obelisk.pos.z },
        '#7ce7ff',
        3000
      );
    }
    currentGhosts.add(obelisk.sourceId);
    const ghostMode = (o: (typeof OBELISKS)[number]) => {
      if (o.mode === 'shortcut') return 'instant' as const;
      if (o.mode === 'choice') {
        return sapMode === 'zerocopy'
          ? ('instant' as const)
          : ('progressive' as const);
      }
      return 'progressive' as const;
    };
    engine.addGhostStacks(
      OBELISKS.filter((o) => currentGhosts.has(o.sourceId)).map((o) => ({
        id: o.sourceId,
        x: o.ghostAt.x,
        y: o.ghostAt.y,
        z: o.ghostAt.z,
        height: 3,
        mode: ghostMode(o),
      }))
    );
    return;
  }

  // Purview labeling post → purple beams stamp the label onto each source.
  const isPurview =
    Math.hypot(PURVIEW_POST.x - anchor.x, PURVIEW_POST.z - anchor.z) < 3;
  if (isPurview) {
    for (const o of OBELISKS) {
      engine.triggerBeam(
        { x: PURVIEW_POST.x, y: PURVIEW_POST.y + 2, z: PURVIEW_POST.z },
        { x: o.ghostAt.x, y: o.ghostAt.y + 3, z: o.ghostAt.z },
        '#a78bfa',
        2800
      );
    }
    return;
  }

  // OneLake security post → shield beams sweep over the gold terrace:
  // access defined once at the data layer.
  const isOneLake =
    Math.hypot(ONELAKE_POST.x - anchor.x, ONELAKE_POST.z - anchor.z) < 3;
  if (isOneLake) {
    for (const slot of GOLD_STEP_SLOTS) {
      engine.triggerBeam(
        { x: ONELAKE_POST.x, y: ONELAKE_POST.y + 2, z: ONELAKE_POST.z },
        { x: slot.x, y: slot.y + 1, z: slot.z },
        '#a78bfa',
        2800
      );
    }
    return;
  }

  // Hot-path valve → the whole chain lights up: IoT → Eventstream →
  // Eventhouse medallion (the persistent packet flow is driven by the
  // quest state in GamePage).
  const isValve =
    Math.hypot(HOT_VALVE.x - anchor.x, HOT_VALVE.z - anchor.z) < 3;
  if (isValve) {
    const iot = SOURCE_ISLETS.find((s) => s.id === 'src-iot');
    if (iot) {
      engine.triggerBeam(
        { x: iot.center.x, y: ISLE_GROUND + 3, z: iot.center.z },
        {
          x: EVENTSTREAM_PILLAR.x,
          y: EVENTSTREAM_PILLAR.y + 2,
          z: EVENTSTREAM_PILLAR.z,
        },
        '#39ff14',
        2500
      );
    }
    engine.triggerBeam(
      {
        x: EVENTSTREAM_PILLAR.x,
        y: EVENTSTREAM_PILLAR.y + 2,
        z: EVENTSTREAM_PILLAR.z,
      },
      { x: EVENTHOUSE_BRONZE.x, y: EVENTHOUSE_BRONZE.y + 1, z: EVENTHOUSE_BRONZE.z },
      '#39ff14',
      2500
    );
    return;
  }

  // Eventhouse anchor → show the automatic refinement climbing the layers.
  const isEventhouse =
    Math.hypot(
      EVENTHOUSE_SILVER.x - anchor.x,
      EVENTHOUSE_SILVER.z - anchor.z
    ) < 3;
  if (isEventhouse) {
    engine.triggerBeam(
      { x: EVENTHOUSE_BRONZE.x, y: EVENTHOUSE_BRONZE.y + 1, z: EVENTHOUSE_BRONZE.z },
      { x: EVENTHOUSE_SILVER.x, y: EVENTHOUSE_SILVER.y + 1, z: EVENTHOUSE_SILVER.z },
      '#c7ccd4',
      2000
    );
    engine.triggerBeam(
      { x: EVENTHOUSE_SILVER.x, y: EVENTHOUSE_SILVER.y + 1, z: EVENTHOUSE_SILVER.z },
      { x: EVENTHOUSE_GOLD.x, y: EVENTHOUSE_GOLD.y + 1, z: EVENTHOUSE_GOLD.z },
      '#e0b53c',
      2000
    );
    return;
  }

  // Engine Forge inlets → beam from the shared hopper (one copy of data).
  const forge = FORGES.find(
    (f) => Math.hypot(f.inlet.x - anchor.x, f.inlet.z - anchor.z) < 3
  );
  if (forge) {
    engine.triggerBeam(
      { x: HOPPER.x, y: HOPPER.y + 1, z: HOPPER.z },
      { x: forge.inlet.x, y: forge.inlet.y + 1, z: forge.inlet.z },
      '#ffb347',
      2500
    );
    return;
  }

  // Cosmos DB pedestal → floating schema-flexible documents + beam from
  // the rigid SQL grid to its NoSQL neighbour.
  const isCosmos =
    Math.hypot(COSMOS_PEDESTAL.x - anchor.x, COSMOS_PEDESTAL.z - anchor.z) < 3;
  if (isCosmos) {
    engine.addGhostStacks([
      {
        id: 'cosmos-documents',
        x: COSMOS_PEDESTAL.x,
        y: COSMOS_PEDESTAL.y + 1,
        z: COSMOS_PEDESTAL.z,
        height: 3,
        mode: 'documents',
      },
    ]);
    const vaultCenter = VAULT_SLOTS[4];
    engine.triggerBeam(
      { x: vaultCenter.x, y: vaultCenter.y, z: vaultCenter.z },
      {
        x: COSMOS_PEDESTAL.x,
        y: COSMOS_PEDESTAL.y + 2,
        z: COSMOS_PEDESTAL.z,
      },
      '#8b5cd6',
      2500
    );
    return;
  }

  // Intelligence Isle stations → each lights up with its own signature.
  const stations: Array<{
    pos: { x: number; y: number; z: number };
    color: string;
    ghost?: 'stream';
  }> = [
    { pos: SEMANTIC_MODEL, color: '#f2c811' }, // Power BI yellow
    { pos: SQL_ENDPOINT, color: '#7cc7ff' },
    { pos: CUSTOM_ENDPOINT, color: '#8b5cd6' },
    { pos: DASHBOARD_PILLAR, color: '#39ff14', ghost: 'stream' },
  ];
  for (const station of stations) {
    if (
      Math.hypot(station.pos.x - anchor.x, station.pos.z - anchor.z) < 2.5
    ) {
      // Beam up from the lake below — everything consumes from OneLake.
      engine.triggerBeam(
        { x: station.pos.x, y: ISLE_GROUND - 4, z: station.pos.z + 3 },
        { x: station.pos.x, y: station.pos.y + 2, z: station.pos.z },
        station.color,
        2500
      );
      if (station.ghost === 'stream') {
        engine.addGhostStacks([
          {
            id: 'dashboard-stream',
            x: station.pos.x,
            y: station.pos.y + 2,
            z: station.pos.z,
            height: 2,
            mode: 'stream',
          },
        ]);
      }
      return;
    }
  }

  // Agent pillar → beam to the Vault (direct query over governed data).
  const isAgent =
    Math.hypot(AGENT_PILLAR.x - anchor.x, AGENT_PILLAR.z - anchor.z) < 3;
  if (isAgent) {
    const vault = VAULT_SLOTS[4];
    engine.triggerBeam(
      { x: AGENT_PILLAR.x, y: AGENT_PILLAR.y + 2, z: AGENT_PILLAR.z },
      { x: vault.x, y: vault.y, z: vault.z },
      '#c99bff',
      3000
    );
    for (const slot of ONTOLOGY_SLOTS) {
      engine.triggerBeam(
        { x: AGENT_PILLAR.x, y: AGENT_PILLAR.y + 2, z: AGENT_PILLAR.z },
        { x: slot.x, y: slot.y, z: slot.z },
        '#8b5cd6',
        2000
      );
    }
  }
}
