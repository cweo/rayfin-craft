import { describe, expect, it, vi } from 'vitest';

import { ISLANDS, OBELISKS, PIPE_ROUTE } from '@/game/fabricIsle';
import { QUESTS } from '@/game/quests';
import { QuestRuntime, type QuestRuntimeCallbacks } from '@/game/questRuntime';

function makeRuntime() {
  const callbacks: QuestRuntimeCallbacks = {
    onQuestComplete: vi.fn(),
    onObjectiveComplete: vi.fn(),
    onAllComplete: vi.fn(),
    onProgressChanged: vi.fn(),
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
    expect(rt.currentQuest?.id).toBe('q3-engines');
    expect(rt.completedCount).toBe(2);
  });

  it('completes enter-zone objectives from position signals', () => {
    const { rt, callbacks } = makeRuntime();
    rt.notePosition({ x: mirrorBay.center.x, y: 15, z: mirrorBay.center.z });
    expect(callbacks.onObjectiveComplete).toHaveBeenCalledTimes(1);
  });

  it('completes the interact objective after all obelisks are used', () => {
    const { rt, callbacks } = makeRuntime();
    rt.notePosition({ x: mirrorBay.center.x, y: 15, z: mirrorBay.center.z });
    for (const ob of OBELISKS) {
      rt.noteInteract({ x: ob.pos.x, y: ob.pos.y + 1, z: ob.pos.z });
    }
    expect(callbacks.onQuestComplete).toHaveBeenCalledTimes(1);
    expect(rt.currentQuest?.id).toBe('q2-pipelines');
  });

  it('tracks place-block objectives cell by cell', () => {
    const { rt, callbacks } = makeRuntime();
    rt.hydrate(['q1-shortcuts']);
    const docks = ISLANDS.find((i) => i.id === 'ingest-docks')!;
    rt.notePosition({ x: docks.center.x, y: 15, z: docks.center.z });

    for (const cell of PIPE_ROUTE.slice(0, -1)) {
      rt.noteBlockChange(cell.x, cell.y, cell.z, 'pipe', 'place');
    }
    expect(callbacks.onQuestComplete).not.toHaveBeenCalled();

    // Wrong block type doesn't count.
    const last = PIPE_ROUTE[PIPE_ROUTE.length - 1];
    rt.noteBlockChange(last.x, last.y, last.z, 'stone', 'place');
    expect(callbacks.onQuestComplete).not.toHaveBeenCalled();

    rt.noteBlockChange(last.x, last.y, last.z, 'stone', 'dig');
    rt.noteBlockChange(last.x, last.y, last.z, 'pipe', 'place');
    expect(callbacks.onQuestComplete).toHaveBeenCalledTimes(1);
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
});
