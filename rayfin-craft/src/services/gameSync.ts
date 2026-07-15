/**
 * Sync layer contract. Two implementations:
 *
 * - {@link RayfinGameSync} — production. The attached Fabric SQL database is
 *   the *only* backend: world deltas, presence, XP and quest progress sync
 *   through the generated GraphQL API by polling. "The database is the
 *   multiplayer server."
 * - {@link LocalGameSync} — local sandbox. BroadcastChannel + localStorage so
 *   two tabs on the same machine can co-build without any backend.
 *
 * All state is scoped to a single world (`worldId`), selected in the lobby.
 */

import type { WorldKind } from '../game/worldDefs';

export interface WireBlockEvent {
  id: string;
  x: number;
  y: number;
  z: number;
  blockType: string;
  action: 'place' | 'dig';
  userId: string;
  createdAt: Date;
}

export interface WirePlayer {
  userId: string;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface HistoryEntry {
  action: 'place' | 'dig';
  blockType: string;
  createdAt: Date;
}

export interface HistorySummary {
  placed: number;
  dug: number;
  recent: HistoryEntry[];
}

export interface GameSyncCallbacks {
  /** New world deltas from other players (and echoes of our own — idempotent). */
  onRemoteBlockEvents(events: WireBlockEvent[]): void;
  /** Currently-online remote players in this world (self excluded). */
  onPlayers(players: WirePlayer[]): void;
}

export interface GameSyncIdentity {
  userId: string;
  displayName: string;
}

/** Last saved character pose, restored on the next session. */
export interface RestorePose {
  pos: { x: number; y: number; z: number };
  yaw: number;
  pitch: number;
}

export interface WorldStartInfo {
  seed: number;
  kind: WorldKind;
  restore?: RestorePose;
  /** Quest ids already completed by this player in this world. */
  completedQuestIds: string[];
  xp: number;
}

export interface IGameSync {
  /**
   * Connect to a world, replay its delta log, and begin polling.
   * Resolves once the initial catch-up is applied.
   */
  start(callbacks: GameSyncCallbacks): Promise<WorldStartInfo>;

  stop(): void;

  /** Append a world delta (fire-and-forget; errors are logged). */
  pushBlockEvent(event: {
    x: number;
    y: number;
    z: number;
    blockType: string;
    action: 'place' | 'dig';
  }): void;

  /** Report the local player pose; implementations throttle internally. */
  updatePresence(
    pos: { x: number; y: number; z: number },
    yaw: number,
    pitch: number
  ): void;

  /** Persist a completed quest and award XP. Resolves with the new XP total. */
  completeQuest(questId: string, xpAwarded: number): Promise<number>;

  /** Per-user game history in this world, newest first. */
  fetchHistory(): Promise<HistorySummary>;
}
