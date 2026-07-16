import { describe, expect, it, vi } from 'vitest';

import {
  AGENT_PILLAR,
  EVENTHOUSE_ANCHOR,
  EVENTSTREAM_PILLAR,
  GOLD_STEP_SLOTS,
  ISLANDS,
  OBELISKS,
  ONELAKE_POST,
  ONTOLOGY_SLOTS,
  PIPE_ROUTE,
  PURVIEW_POST,
  SILVER_SLOTS,
} from '@/game/fabricIsle';
import { QUESTS } from '@/game/quests';
import { QuestRuntime, type QuestRuntimeCallbacks } from '@/game/questRuntime';
import { governanceTags } from '@/game/questVisuals';

function makeRuntime() {
  const callbacks: QuestRuntimeCallbacks = {
    onQuestComplete: vi.fn(),
    onObjectiveComplete: vi.fn(),
    onAllComplete: vi.fn(),
    onProgressChanged: vi.fn(),
    onAnchorActivated: vi.fn(),
  };
  return { rt: new QuestRuntime(callbacks), callbacks };
}

const mirrorBay = ISLANDS.find((i) => i.id === 'mirror-bay')!;

describe('QuestRuntime', () => {
  it('starts on the first quest', () => {
    const { rt } = makeRuntime();
    expect(rt.currentQuest?.id).toBe('q1-shortcuts');
  });

  it('hydrates previously completed quests', () => {
    const { rt } = makeRuntime();
    rt.hydrate(['q1-shortcuts', 'q2-pipelines']);
    expect(rt.currentQuest?.id).toBe('q3-hotpath');
    expect(rt.completedCount).toBe(2);
  });

  it('completes enter-zone objectives from position signals', () => {
    const { rt, callbacks } = makeRuntime();
    rt.notePosition({ x: mirrorBay.center.x, y: 15, z: mirrorBay.center.z });
    expect(callbacks.onObjectiveComplete).toHaveBeenCalledTimes(1);
  });

  it('completes quest 1 after the obelisks AND the Purview labeling post', () => {
    const { rt, callbacks } = makeRuntime();
    rt.notePosition({ x: mirrorBay.center.x, y: 15, z: mirrorBay.center.z });
    for (const ob of OBELISKS) {
      rt.noteInteract({ x: ob.pos.x, y: ob.pos.y + 1, z: ob.pos.z });
    }
    // Every activation announces itself so the host can show a description
    // card; the shortcut/mirror obelisks carry station info (SAP's choice
    // modal explains itself, so its target has none).
    expect(callbacks.onAnchorActivated).toHaveBeenCalledTimes(OBELISKS.length);
    const infos = vi
      .mocked(callbacks.onAnchorActivated!)
      .mock.calls.map(([t]) => t.info?.title ?? null);
    expect(infos).toContain('Shortcut created — Amazon S3');
    expect(infos).toContain('Mirroring started — Azure SQL Database');
    expect(infos).toContain(null); // the SAP choice obelisk
    // Repeat interaction doesn't re-announce.
    const first = OBELISKS[0];
    rt.noteInteract({ x: first.pos.x, y: first.pos.y + 1, z: first.pos.z });
    expect(callbacks.onAnchorActivated).toHaveBeenCalledTimes(OBELISKS.length);
    // Sources linked, but the data isn't labeled yet.
    expect(callbacks.onQuestComplete).not.toHaveBeenCalled();
    rt.noteInteract(PURVIEW_POST);
    expect(rt.isObjectiveDone('q1-label')).toBe(true);
    expect(callbacks.onQuestComplete).toHaveBeenCalledTimes(1);
    expect(rt.currentQuest?.id).toBe('q2-pipelines');
  });

  it('walks the cold and hot path quests end to end', () => {
    const { rt, callbacks } = makeRuntime();
    rt.hydrate(['q1-shortcuts']);
    const cold = ISLANDS.find((i) => i.id === 'cold-path')!;
    rt.notePosition({ x: cold.center.x, y: 15, z: cold.center.z });

    // Markers point at the pipe route; pipe is the required block.
    expect(rt.requiredBlockType()).toBe('pipe');
    expect(rt.activeMarkerCells()).toHaveLength(PIPE_ROUTE.length);

    for (const cell of PIPE_ROUTE.slice(0, -1)) {
      rt.noteBlockChange(cell.x, cell.y, cell.z, 'pipe', 'place');
    }
    expect(rt.activeMarkerCells()).toHaveLength(1);

    // Wrong block type doesn't count.
    const last = PIPE_ROUTE[PIPE_ROUTE.length - 1];
    rt.noteBlockChange(last.x, last.y, last.z, 'stone', 'place');
    expect(rt.requiredBlockType()).toBe('pipe');
    rt.noteBlockChange(last.x, last.y, last.z, 'stone', 'dig');
    rt.noteBlockChange(last.x, last.y, last.z, 'pipe', 'place');

    // The pipeline is live — flow visuals key off this objective.
    expect(rt.isObjectiveDone('q2-pipes')).toBe(true);

    // Silver, then gold completes the cold quest.
    expect(rt.requiredBlockType()).toBe('silver');
    for (const c of SILVER_SLOTS) {
      rt.noteBlockChange(c.x, c.y, c.z, 'silver', 'place');
    }
    expect(rt.requiredBlockType()).toBe('gold');
    for (const c of GOLD_STEP_SLOTS) {
      rt.noteBlockChange(c.x, c.y, c.z, 'gold', 'place');
    }
    // Medallion built — now secure it at the OneLake security post.
    expect(callbacks.onQuestComplete).not.toHaveBeenCalled();
    rt.noteInteract(ONELAKE_POST);
    expect(rt.isObjectiveDone('q2-onelake')).toBe(true);
    expect(callbacks.onQuestComplete).toHaveBeenCalledTimes(1);
    expect(rt.currentQuest?.id).toBe('q3-hotpath');

    // Hot path: visit, open the stream at the Eventstream pillar, then
    // inspect the shining Eventhouse silver stone. Interact targets are
    // highlighted so it's always clear where to go.
    const hot = ISLANDS.find((i) => i.id === 'hot-path')!;
    rt.notePosition({ x: hot.center.x, y: 15, z: hot.center.z });
    expect(rt.activeMarkerCells()).toMatchObject([
      { x: EVENTSTREAM_PILLAR.x, z: EVENTSTREAM_PILLAR.z },
    ]);
    rt.noteInteract(EVENTSTREAM_PILLAR);
    expect(rt.isObjectiveDone('q3h-stream')).toBe(true);
    expect(callbacks.onQuestComplete).toHaveBeenCalledTimes(1);
    // Now the marker shine moves to the Eventhouse silver anchor.
    expect(rt.activeMarkerCells()).toMatchObject([
      { x: EVENTHOUSE_ANCHOR.x, z: EVENTHOUSE_ANCHOR.z },
    ]);
    rt.noteInteract(EVENTHOUSE_ANCHOR);
    expect(callbacks.onQuestComplete).toHaveBeenCalledTimes(2);
    expect(rt.currentQuest?.id).toBe('q3-engines');
  });

  it('opens bridges as quests complete and fires onAllComplete at the end', () => {
    const { rt, callbacks } = makeRuntime();
    const before = rt.barriers().length;
    expect(before).toBeGreaterThan(0);

    rt.hydrate(QUESTS.map((q) => q.id));
    expect(rt.barriers()).toHaveLength(0);
    expect(rt.currentQuest).toBeNull();

    // hydrate() doesn't toast, but a live completion of the last quest does.
    const { rt: rt2, callbacks: cb2 } = makeRuntime();
    rt2.hydrate(QUESTS.slice(0, -1).map((q) => q.id));
    const last = QUESTS[QUESTS.length - 1];
    const observatory = ISLANDS.find((i) => i.id === last.islandId)!;
    rt2.notePosition({
      x: observatory.center.x,
      y: 15,
      z: observatory.center.z,
    });
    for (const objective of last.objectives) {
      if (objective.kind === 'interact' && objective.interactAt) {
        for (const t of objective.interactAt) rt2.noteInteract(t);
      }
      if (objective.kind === 'place-blocks' && objective.cells) {
        for (const c of objective.cells) {
          rt2.noteBlockChange(c.x, c.y, c.z, objective.blockType!, 'place');
        }
      }
    }
    expect(cb2.onAllComplete).toHaveBeenCalledTimes(1);
    expect(callbacks.onAllComplete).not.toHaveBeenCalled();
  });

  it('re-syncs barriers immediately after a quest completes (stuck-wall regression)', () => {    const calls: string[] = [];
    const rt = new QuestRuntime({
      onQuestComplete: () => calls.push('quest-complete'),
      onObjectiveComplete: () => calls.push('objective-complete'),
      onAllComplete: () => calls.push('all-complete'),
      onProgressChanged: () => calls.push('progress'),
    });

    // Complete quest 1 live.
    rt.notePosition({ x: mirrorBay.center.x, y: 15, z: mirrorBay.center.z });
    for (const ob of OBELISKS) {
      rt.noteInteract({ x: ob.pos.x, y: ob.pos.y + 1, z: ob.pos.z });
    }
    rt.noteInteract(PURVIEW_POST);

    // A progress notification MUST arrive after the quest transition so the
    // host refreshes barriers/tracker for the new quest.
    const lastQuestComplete = calls.lastIndexOf('quest-complete');
    expect(lastQuestComplete).toBeGreaterThanOrEqual(0);
    const progressAfter = calls
      .slice(lastQuestComplete + 1)
      .includes('progress');
    expect(progressAfter).toBe(true);

    // And the barriers now reflect quest 2: the bridge from Mirror Bay to
    // Cold Path Isle must be open, while the hot-path hop stays gated.
    expect(rt.currentQuest?.id).toBe('q2-pipelines');
    const ids = rt.barriers().map((b) => b.id);
    expect(ids).not.toContain('bridge-mirror-bay-cold-path');
    expect(ids).toContain('bridge-mirror-bay-hot-path');
  });

  it('inherits the governance label downstream as quests complete', () => {
    const { rt } = makeRuntime();
    // No label applied yet — nothing to show.
    expect(governanceTags(rt)).toHaveLength(0);
    // Quest 1 done: the three labeled sources carry the tag.
    rt.hydrate(['q1-shortcuts']);
    expect(governanceTags(rt)).toHaveLength(3);
    // Lakehouse gold + Eventhouse gold inherit as the paths complete.
    const { rt: rt2 } = makeRuntime();
    rt2.hydrate(['q1-shortcuts', 'q2-pipelines', 'q3-hotpath']);
    expect(governanceTags(rt2)).toHaveLength(5);
    // Semantic model + ontology inherit at the end of the tour.
    const { rt: rt3 } = makeRuntime();
    rt3.hydrate(QUESTS.map((q) => q.id));
    expect(governanceTags(rt3)).toHaveLength(7);
  });

  it('finishes the tour only after the ontology comparison demo', () => {
    const { rt, callbacks } = makeRuntime();
    rt.hydrate(QUESTS.slice(0, -1).map((q) => q.id));
    const observatory = ISLANDS.find((i) => i.id === 'observatory')!;
    rt.notePosition({
      x: observatory.center.x,
      y: 15,
      z: observatory.center.z,
    });
    rt.noteInteract(AGENT_PILLAR);
    expect(rt.isObjectiveDone('q5-direct')).toBe(true);
    for (const c of ONTOLOGY_SLOTS) {
      rt.noteBlockChange(c.x, c.y, c.z, 'link', 'place');
    }
    expect(rt.isObjectiveDone('q5-ontology')).toBe(true);
    // Not done yet — the ontology-grounded consultation is the finale.
    expect(callbacks.onAllComplete).not.toHaveBeenCalled();
    rt.noteInteract(ONTOLOGY_SLOTS[1]);
    expect(rt.isObjectiveDone('q5-compare')).toBe(true);
    expect(callbacks.onAllComplete).toHaveBeenCalledTimes(1);
  });

  it('accepts the upgraded pillar for the finale too (anyTarget)', () => {
    const { rt, callbacks } = makeRuntime();
    rt.hydrate(QUESTS.slice(0, -1).map((q) => q.id));
    const observatory = ISLANDS.find((i) => i.id === 'observatory')!;
    rt.notePosition({
      x: observatory.center.x,
      y: 15,
      z: observatory.center.z,
    });
    rt.noteInteract(AGENT_PILLAR);
    for (const c of ONTOLOGY_SLOTS) {
      rt.noteBlockChange(c.x, c.y, c.z, 'link', 'place');
    }
    // Asking at the pillar again — now ontology-grounded — completes it.
    rt.noteInteract(AGENT_PILLAR);
    expect(rt.isObjectiveDone('q5-compare')).toBe(true);
    expect(callbacks.onAllComplete).toHaveBeenCalledTimes(1);
  });
});
