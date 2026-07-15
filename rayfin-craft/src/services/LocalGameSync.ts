import type {
  GameSyncCallbacks,
  GameSyncIdentity,
  HistorySummary,
  IGameSync,
  RestorePose,
  WireBlockEvent,
  WirePlayer,
} from './gameSync';

const LOCAL_SEED = 1337;
const CHANNEL_NAME = 'rayfin-craft-local';
const STORAGE_KEY = 'rayfin-craft-local-events';
const POSE_KEY_PREFIX = 'rayfin-craft-local-pose-';
const PRESENCE_TTL_MS = 6000;

/** Wire/storage form with an ISO-string timestamp. */
type StoredBlockEvent = Omit<WireBlockEvent, 'createdAt'> & {
  createdAt: string;
};

interface ChannelMessage {
  kind: 'block' | 'presence';
  block?: StoredBlockEvent;
  presence?: WirePlayer & { at: number };
}

/**
 * Local-sandbox sync: no backend at all. World deltas persist to
 * localStorage (shared across tabs) and fan out live over a
 * BroadcastChannel, so opening two windows demos multiplayer on one
 * machine. Mirrors the template's "fully functional without a database"
 * local mode.
 */
export class LocalGameSync implements IGameSync {
  private channel: BroadcastChannel | null = null;
  private callbacks: GameSyncCallbacks | null = null;
  private readonly presence = new Map<string, WirePlayer & { at: number }>();
  private presenceTimer: ReturnType<typeof setInterval> | null = null;
  private lastPresencePush = 0;
  private lastPoseSave = 0;
  private pose: (WirePlayer & { at: number }) | null = null;
  /**
   * Local dev signs every tab in as the same fixture account, so presence
   * uses a per-tab id — otherwise two tabs would filter each other out.
   */
  private readonly tabId = crypto.randomUUID().slice(0, 8);

  constructor(private readonly identity: GameSyncIdentity) {}

  private get presenceId(): string {
    return `${this.identity.userId}#${this.tabId}`;
  }

  private loadEvents(): StoredBlockEvent[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as StoredBlockEvent[]) : [];
    } catch {
      return [];
    }
  }

  private saveEvents(events: StoredBlockEvent[]): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(events.slice(-5000)));
    } catch {
      // Storage full or unavailable — the live channel still works.
    }
  }

  async start(
    callbacks: GameSyncCallbacks
  ): Promise<{ seed: number; restore?: RestorePose }> {
    this.callbacks = callbacks;

    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(CHANNEL_NAME);
      this.channel.onmessage = (msg: MessageEvent<ChannelMessage>) => {
        const data = msg.data;
        if (data.kind === 'block' && data.block) {
          callbacks.onRemoteBlockEvents([
            { ...data.block, createdAt: new Date(data.block.createdAt) },
          ]);
        } else if (data.kind === 'presence' && data.presence) {
          if (data.presence.userId !== this.presenceId) {
            this.presence.set(data.presence.userId, data.presence);
            this.emitPlayers();
          }
        }
      };
    }

    // Replay the persisted delta log.
    const events = this.loadEvents();
    if (events.length > 0) {
      callbacks.onRemoteBlockEvents(
        events.map((e) => ({ ...e, createdAt: new Date(e.createdAt) }))
      );
    }

    this.presenceTimer = setInterval(() => {
      // Expire stale players and rebroadcast our own pose.
      const now = Date.now();
      let changed = false;
      for (const [userId, p] of this.presence) {
        if (now - p.at > PRESENCE_TTL_MS) {
          this.presence.delete(userId);
          changed = true;
        }
      }
      if (changed) this.emitPlayers();
      if (this.pose && this.channel) {
        this.channel.postMessage({
          kind: 'presence',
          presence: this.pose,
        } satisfies ChannelMessage);
      }
    }, 1000);

    // Restore this user's last saved pose, if any.
    let restore: RestorePose | undefined;
    try {
      const raw = localStorage.getItem(POSE_KEY_PREFIX + this.identity.userId);
      if (raw) restore = JSON.parse(raw) as RestorePose;
    } catch {
      restore = undefined;
    }

    return { seed: LOCAL_SEED, restore };
  }

  stop(): void {
    if (this.presenceTimer) clearInterval(this.presenceTimer);
    this.presenceTimer = null;
    this.channel?.close();
    this.channel = null;
    this.callbacks = null;
  }

  pushBlockEvent(event: {
    x: number;
    y: number;
    z: number;
    blockType: string;
    action: 'place' | 'dig';
  }): void {
    const wire: StoredBlockEvent = {
      id: crypto.randomUUID(),
      ...event,
      userId: this.identity.userId,
      createdAt: new Date().toISOString(),
    };
    const events = this.loadEvents();
    events.push(wire);
    this.saveEvents(events);
    this.channel?.postMessage({
      kind: 'block',
      block: wire,
    } satisfies ChannelMessage);
  }

  updatePresence(
    pos: { x: number; y: number; z: number },
    yaw: number,
    pitch: number
  ): void {
    this.pose = {
      userId: this.presenceId,
      name: this.identity.displayName,
      x: pos.x,
      y: pos.y,
      z: pos.z,
      yaw,
      at: Date.now(),
    };
    const now = Date.now();
    if (now - this.lastPresencePush > 150 && this.channel) {
      this.lastPresencePush = now;
      this.channel.postMessage({
        kind: 'presence',
        presence: this.pose,
      } satisfies ChannelMessage);
    }
    // Persist the pose (throttled by the same timer) for session restore.
    if (now - this.lastPoseSave > 500) {
      this.lastPoseSave = now;
      try {
        localStorage.setItem(
          POSE_KEY_PREFIX + this.identity.userId,
          JSON.stringify({ pos, yaw, pitch } satisfies RestorePose)
        );
      } catch {
        // Storage unavailable — restore just won't work.
      }
    }
  }

  async fetchHistory(): Promise<HistorySummary> {
    const mine = this.loadEvents().filter(
      (e) => e.userId === this.identity.userId
    );
    return {
      placed: mine.filter((e) => e.action === 'place').length,
      dug: mine.filter((e) => e.action === 'dig').length,
      recent: mine
        .slice(-10)
        .reverse()
        .map((e) => ({
          action: e.action,
          blockType: e.blockType,
          createdAt: new Date(e.createdAt),
        })),
    };
  }

  private emitPlayers(): void {
    this.callbacks?.onPlayers(
      [...this.presence.values()].map(({ at: _at, ...p }) => p)
    );
  }
}
