import type { GameEngine } from './engine';
import {
  AGENT_PILLAR,
  BRONZE_ROW,
  COSMOS_PEDESTAL,
  DASHBOARD_PILLAR,
  FORGES,
  GOLD_STEP_SLOTS,
  HOPPER,
  HOT_VALVE,
  ISLANDS,
  ISLE_GROUND,
  OBELISKS,
  ONTOLOGY_SLOTS,
  SILVER_SLOTS,
  SOURCE_ISLETS,
  VAULT_SLOTS,
} from './fabricIsle';

/** Floating labels for the Fabric Isle: islands, totems, quest stations. */
export function isleLabels() {
  return [
    ...ISLANDS.map((i) => ({
      x: i.center.x,
      y: ISLE_GROUND + 6,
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
          : o.mode === 'stream'
            ? 'Eventstream'
            : 'Mirror',
      scale: 2,
    })),
    { x: BRONZE_ROW[1].x, y: ISLE_GROUND + 3.4, z: BRONZE_ROW[1].z, text: 'Bronze — raw', scale: 2.4 },
    { x: SILVER_SLOTS[1].x, y: ISLE_GROUND + 4.4, z: SILVER_SLOTS[1].z, text: 'Silver — cleaned', scale: 2.4 },
    { x: GOLD_STEP_SLOTS[1].x, y: ISLE_GROUND + 5.4, z: GOLD_STEP_SLOTS[1].z, text: 'Gold — curated', scale: 2.4 },
    { x: HOT_VALVE.x, y: ISLE_GROUND + 4, z: HOT_VALVE.z, text: 'Hot-path valve', scale: 2.2 },
    { x: DASHBOARD_PILLAR.x, y: ISLE_GROUND + 4.6, z: DASHBOARD_PILLAR.z, text: 'Live dashboard', scale: 2.2 },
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
 * Trigger the zero-copy visuals when a quest anchor is activated:
 * beams for metadata links, ghost holograms for shortcut/mirror replicas.
 */
export function playAnchorVisuals(
  engine: GameEngine,
  anchor: { x: number; y: number; z: number },
  currentGhosts: Set<string>
): void {
  // Mirror Bay obelisks → beam from the source islet + ghost replica.
  const obelisk = OBELISKS.find(
    (o) =>
      Math.hypot(o.pos.x - anchor.x, o.pos.z - anchor.z) < 2 &&
      Math.abs(o.pos.y - anchor.y) < 4
  );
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
    engine.addGhostStacks(
      OBELISKS.filter((o) => currentGhosts.has(o.sourceId)).map((o) => ({
        id: o.sourceId,
        x: o.ghostAt.x,
        y: o.ghostAt.y,
        z: o.ghostAt.z,
        height: 3,
        mode:
          o.mode === 'shortcut'
            ? 'instant'
            : o.mode === 'stream'
              ? 'stream'
              : 'progressive',
      }))
    );
    return;
  }

  // Hot-path valve → events race from the IoT islet past the terraces
  // straight to the live dashboard.
  const isValve =
    Math.hypot(HOT_VALVE.x - anchor.x, HOT_VALVE.z - anchor.z) < 3;
  if (isValve) {
    const iot = SOURCE_ISLETS.find((s) => s.id === 'src-iot');
    if (iot) {
      engine.triggerBeam(
        { x: iot.center.x, y: ISLE_GROUND + 3, z: iot.center.z },
        { x: HOT_VALVE.x, y: HOT_VALVE.y + 1, z: HOT_VALVE.z },
        '#ff6b4a',
        2500
      );
    }
    engine.triggerBeam(
      { x: HOT_VALVE.x, y: HOT_VALVE.y + 1, z: HOT_VALVE.z },
      {
        x: DASHBOARD_PILLAR.x,
        y: DASHBOARD_PILLAR.y + 2,
        z: DASHBOARD_PILLAR.z,
      },
      '#ff6b4a',
      2500
    );
    // The dashboard starts streaming the moment the valve opens.
    engine.addGhostStacks([
      {
        id: 'dashboard-stream',
        x: DASHBOARD_PILLAR.x,
        y: DASHBOARD_PILLAR.y + 2,
        z: DASHBOARD_PILLAR.z,
        height: 2,
        mode: 'stream',
      },
    ]);
    return;
  }

  // Live dashboard → pulse of fresh green beams: seconds-old events.
  const isDashboard =
    Math.hypot(
      DASHBOARD_PILLAR.x - anchor.x,
      DASHBOARD_PILLAR.z - anchor.z
    ) < 3;
  if (isDashboard) {
    engine.addGhostStacks([
      {
        id: 'dashboard-stream',
        x: DASHBOARD_PILLAR.x,
        y: DASHBOARD_PILLAR.y + 2,
        z: DASHBOARD_PILLAR.z,
        height: 2,
        mode: 'stream',
      },
    ]);
    engine.triggerBeam(
      { x: HOT_VALVE.x, y: HOT_VALVE.y + 1, z: HOT_VALVE.z },
      {
        x: DASHBOARD_PILLAR.x,
        y: DASHBOARD_PILLAR.y + 2,
        z: DASHBOARD_PILLAR.z,
      },
      '#39ff14',
      2000
    );
    return;
  }

  // Cosmos DB pedestal → floating schema-flexible documents + a beam
  // from the rigid SQL grid to its NoSQL neighbour.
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
