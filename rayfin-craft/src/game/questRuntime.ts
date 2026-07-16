import { BRIDGES, ISLANDS, ISLE_GROUND, zoneAt } from './fabricIsle';
import { QUESTS, type QuestDef, type QuestObjective } from './quests';

/**
 * Client-side quest tracker for the Fabric Isle. Pure logic (no three.js,
 * no network) so it's unit-testable. The host feeds it signals — position,
 * own block placements, E-interactions — and it reports objective progress,
 * quest completions, and which bridge barriers are still closed.
 *
 * (Fabric Apps has no custom server logic, so validation is client-side —
 * a cheater only cheats their own learning.)
 */

export interface QuestSnapshot {
  quest: QuestDef;
  index: number;
  total: number;
  objectives: Array<{
    objective: QuestObjective;
    done: boolean;
    progress: number; // 0..1
    detail: string;
  }>;
}

export interface QuestRuntimeCallbacks {
  onQuestComplete(quest: QuestDef): void;
  onObjectiveComplete(quest: QuestDef, objective: QuestObjective): void;
  onAllComplete(): void;
  onProgressChanged(): void;
  /** A station (interact target) was activated for the first time. */
  onAnchorActivated?(
    target: NonNullable<QuestObjective['interactAt']>[number]
  ): void;
}

const INTERACT_TOLERANCE = 1.6;

export class QuestRuntime {
  private readonly doneQuests = new Set<string>();
  private readonly doneObjectives = new Set<string>();
  private readonly interacted = new Set<string>();
  private readonly placedCells = new Map<string, string>(); // "x,y,z" -> blockType
  private allCompleteFired = false;

  constructor(private readonly callbacks: QuestRuntimeCallbacks) {}

  /** Mark quests already completed in a previous session. */
  hydrate(completedQuestIds: string[]): void {
    for (const id of completedQuestIds) {
      this.doneQuests.add(id);
      const quest = QUESTS.find((q) => q.id === id);
      quest?.objectives.forEach((o) => this.doneObjectives.add(o.id));
    }
    this.checkAllComplete(false);
  }

  get currentQuest(): QuestDef | null {
    return QUESTS.find((q) => !this.doneQuests.has(q.id)) ?? null;
  }

  get completedCount(): number {
    return this.doneQuests.size;
  }

  isDone(questId: string): boolean {
    return this.doneQuests.has(questId);
  }

  /** Whether a specific objective has been completed (for flow visuals). */
  isObjectiveDone(objectiveId: string): boolean {
    return this.doneObjectives.has(objectiveId);
  }

  /** Signal: player moved. */
  notePosition(pos: { x: number; y: number; z: number }): void {
    const quest = this.currentQuest;
    if (!quest) return;
    const zone = zoneAt(pos.x, pos.z);
    for (const objective of quest.objectives) {
      if (this.doneObjectives.has(objective.id)) continue;
      if (objective.kind === 'enter-zone' && zone?.id === objective.zoneId) {
        this.completeObjective(quest, objective);
      }
      break; // objectives complete in order
    }
  }

  /** Signal: player pressed E on a block. */
  noteInteract(block: { x: number; y: number; z: number }): void {
    const quest = this.currentQuest;
    if (!quest) return;
    const objective = this.nextObjective(quest);
    if (!objective || objective.kind !== 'interact' || !objective.interactAt) {
      return;
    }
    for (const target of objective.interactAt) {
      const key = `${objective.id}:${target.x},${target.y},${target.z}`;
      if (this.interacted.has(key)) continue;
      const d = Math.hypot(
        block.x - target.x,
        block.y - target.y,
        block.z - target.z
      );
      // The anchor is a pillar: accept hits on any of its blocks.
      if (d <= INTERACT_TOLERANCE + 2) {
        this.interacted.add(key);
        this.callbacks.onAnchorActivated?.(target);
        this.callbacks.onProgressChanged();
        if (
          objective.anyTarget ||
          objective.interactAt.every((t) =>
            this.interacted.has(`${objective.id}:${t.x},${t.y},${t.z}`)
          )
        ) {
          this.completeObjective(quest, objective);
        }
        return;
      }
    }
  }

  /** Which interact anchor (if any) a given E-press matched — for visuals. */
  matchAnchor(block: {
    x: number;
    y: number;
    z: number;
  }): { x: number; y: number; z: number; label: string } | null {
    const quest = this.currentQuest;
    const objective = quest ? this.nextObjective(quest) : null;
    if (!objective?.interactAt) return null;
    for (const target of objective.interactAt) {
      const d = Math.hypot(
        block.x - target.x,
        block.y - target.y,
        block.z - target.z
      );
      if (d <= INTERACT_TOLERANCE + 2) return target;
    }
    return null;
  }

  /** Whether a matched anchor target was already used (repeat E-press). */
  wasInteracted(target: { x: number; y: number; z: number }): boolean {
    const quest = this.currentQuest;
    const objective = quest ? this.nextObjective(quest) : null;
    if (!objective?.interactAt) return false;
    return objective.interactAt.some(
      (t) =>
        t.x === target.x &&
        t.y === target.y &&
        t.z === target.z &&
        this.interacted.has(`${objective.id}:${t.x},${t.y},${t.z}`)
    );
  }

  /** Signal: player placed/dug a block (own actions only). */
  noteBlockChange(
    x: number,
    y: number,
    z: number,
    blockType: string,
    action: 'place' | 'dig'
  ): void {
    const cellKey = `${x},${y},${z}`;
    if (action === 'place') this.placedCells.set(cellKey, blockType);
    else this.placedCells.delete(cellKey);

    const quest = this.currentQuest;
    if (!quest) return;
    const objective = this.nextObjective(quest);
    if (!objective || objective.kind !== 'place-blocks' || !objective.cells) {
      return;
    }
    this.callbacks.onProgressChanged();
    this.evaluatePlacedObjective();
  }

  /** Snapshot for the HUD. */
  snapshot(): QuestSnapshot | null {
    const quest = this.currentQuest;
    if (!quest) return null;
    return {
      quest,
      index: QUESTS.indexOf(quest),
      total: QUESTS.length,
      objectives: quest.objectives.map((objective) => {
        const done = this.doneObjectives.has(objective.id);
        let progress = done ? 1 : 0;
        let detail = '';
        if (!done && objective.kind === 'interact' && objective.interactAt) {
          const hit = objective.interactAt.filter((t) =>
            this.interacted.has(`${objective.id}:${t.x},${t.y},${t.z}`)
          ).length;
          progress = hit / objective.interactAt.length;
          detail = `${hit}/${objective.interactAt.length}${
            objective.hudNote ? ` · ${objective.hudNote}` : ''
          }`;
        }
        if (!done && objective.kind === 'place-blocks' && objective.cells) {
          const filled = objective.cells.filter(
            (c) =>
              this.placedCells.get(`${c.x},${c.y},${c.z}`) ===
              objective.blockType
          ).length;
          progress = filled / objective.cells.length;
          detail = `${filled}/${objective.cells.length}`;
        }
        return { objective, done, progress, detail };
      }),
    };
  }

  /**
   * Closed bridges: with the explicit (parallel-capable) bridge topology,
   * a bridge stays walled while it leads to an island beyond the current
   * quest's island in tour order.
   */
  barriers(): Array<{
    id: string;
    min: { x: number; y: number; z: number };
    max: { x: number; y: number; z: number };
  }> {
    const current = this.currentQuest;
    if (!current) return [];
    const currentIslandIdx = ISLANDS.findIndex(
      (i) => i.id === current.islandId
    );
    const result: Array<{
      id: string;
      min: { x: number; y: number; z: number };
      max: { x: number; y: number; z: number };
    }> = [];
    for (const [fromId, toId] of BRIDGES) {
      const ai = ISLANDS.findIndex((i) => i.id === fromId);
      const bi = ISLANDS.findIndex((i) => i.id === toId);
      if (Math.max(ai, bi) <= currentIslandIdx) continue; // both reachable
      const a = ISLANDS[ai].center;
      const b = ISLANDS[bi].center;
      const mx = (a.x + b.x) / 2;
      const mz = (a.z + b.z) / 2;
      result.push({
        id: `bridge-${fromId}-${toId}`,
        min: { x: mx - 3, y: ISLE_GROUND, z: mz - 3 },
        max: { x: mx + 3, y: ISLE_GROUND + 5, z: mz + 3 },
      });
    }
    return result;
  }

  /**
   * Cells to highlight for the active objective: unfilled slots of a
   * place-blocks objective, or the remaining targets of an interact
   * objective — so it's always obvious where to go.
   */
  activeMarkerCells(): Array<{ x: number; y: number; z: number }> {
    const quest = this.currentQuest;
    const objective = quest ? this.nextObjective(quest) : null;
    if (!objective) return [];
    if (objective.kind === 'place-blocks' && objective.cells) {
      return objective.cells.filter(
        (c) =>
          this.placedCells.get(`${c.x},${c.y},${c.z}`) !== objective.blockType
      );
    }
    if (objective.kind === 'interact' && objective.interactAt) {
      return objective.interactAt.filter(
        (t) =>
          !this.interacted.has(`${objective.id}:${t.x},${t.y},${t.z}`)
      );
    }
    return [];
  }

  /** Block type the active objective needs, if any (for hotbar auto-select). */
  requiredBlockType(): string | null {
    const quest = this.currentQuest;
    const objective = quest ? this.nextObjective(quest) : null;
    return objective?.kind === 'place-blocks'
      ? (objective.blockType ?? null)
      : null;
  }

  // ----- internals ---------------------------------------------------------

  private nextObjective(quest: QuestDef): QuestObjective | null {
    return (
      quest.objectives.find((o) => !this.doneObjectives.has(o.id)) ?? null
    );
  }

  private completeObjective(quest: QuestDef, objective: QuestObjective): void {
    this.doneObjectives.add(objective.id);
    this.callbacks.onObjectiveComplete(quest, objective);
    this.callbacks.onProgressChanged();
    if (quest.objectives.every((o) => this.doneObjectives.has(o.id))) {
      this.doneQuests.add(quest.id);
      this.callbacks.onQuestComplete(quest);
      this.checkAllComplete(true);
      // The active quest just changed: notify again so the host re-syncs
      // barriers, markers and the tracker for the NEW quest — otherwise
      // the old bridge wall stays up and the player is stuck.
      this.callbacks.onProgressChanged();
    }
    // The next objective may already be satisfied (cells filled earlier or
    // replayed from the event log) — evaluate it immediately.
    this.evaluatePlacedObjective();
  }

  /** Complete the active place-blocks objective if its cells are all filled. */
  private evaluatePlacedObjective(): void {
    const quest = this.currentQuest;
    if (!quest) return;
    const objective = this.nextObjective(quest);
    if (!objective || objective.kind !== 'place-blocks' || !objective.cells) {
      return;
    }
    const allFilled = objective.cells.every(
      (c) =>
        this.placedCells.get(`${c.x},${c.y},${c.z}`) === objective.blockType
    );
    if (allFilled) this.completeObjective(quest, objective);
  }

  private checkAllComplete(notify: boolean): void {
    if (
      !this.allCompleteFired &&
      QUESTS.every((q) => this.doneQuests.has(q.id))
    ) {
      this.allCompleteFired = true;
      if (notify) this.callbacks.onAllComplete();
    }
  }
}
