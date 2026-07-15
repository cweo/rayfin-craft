/**
 * Sync layer contract. Two implementations:
 *
 * - {@link RayfinGameSync} — production. The attached Fabric SQL database is
 *   the *only* backend: world deltas and presence sync through the generated
 *   GraphQL API by polling. "The database is the multiplayer server."
 * - {@link LocalGameSync} — local sandbox. BroadcastChannel + localStorage so
 *   two tabs on the same machine can co-build without any backend.
 */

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
  /** Currently-online remote players (self excluded). */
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

export interface IGameSync {
  /**
   * Connect, replay the existing world delta log, and begin polling.
   * Resolves with the world seed — and, when this player has been seen
   * before, their last saved pose — once the initial catch-up is applied.
   */
  start(
    callbacks: GameSyncCallbacks
  ): Promise<{ seed: number; restore?: RestorePose }>;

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

  /** Per-user game history, newest first. */
  fetchHistory(): Promise<HistorySummary>;
}
