import type {
  GameSyncCallbacks,
  GameSyncIdentity,
  HistorySummary,
  IGameSync,
  RestorePose,
  WireBlockEvent,
  WirePlayer,
  WorldStartInfo,
} from './gameSync';
import type { WorldKind } from '../game/worldDefs';

const CHANNEL_PREFIX = 'rayfin-craft-local-';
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

export interface LocalWorldConfig {
  worldId: string;
  kind: WorldKind;
  seed: number;
}

/** The two curated local worlds, mirroring the Fabric setup. */
export const LOCAL_WORLDS: Array<
  LocalWorldConfig & { name: string; description: string }
> = [
  {
    worldId: 'local-sandbox',
    kind: 'sandbox',
    seed: 1337,
    name: 'Sandbox Island',
    description: 'Free build — dig, place, hang out.',
  },
  {
    worldId: 'local-fabric-isle',
    kind: 'learning',
    seed: 4242,
    name: 'Fabric Isle',
    description: 'A guided tour of Microsoft Fabric, one island at a time.',
  },
];

/**
 * Local-sandbox sync: no backend at all. World deltas persist to
 * localStorage (shared across tabs) and fan out live over a
 * BroadcastChannel, so opening two windows demos multiplayer on one
 * machine.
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
  /** History is scoped to the current play session. */
  private sessionStartMs = Date.now();

  constructor(
    private readonly identity: GameSyncIdentity,
    private readonly world: LocalWorldConfig
  ) {}

  private get presenceId(): string {
    return `${this.identity.userId}#${this.tabId}`;
  }

  private get eventsKey(): string {
    return `rayfin-craft-events-${this.world.worldId}`;
  }

  private get poseKey(): string {
    return `rayfin-craft-pose-${this.world.worldId}-${this.identity.userId}`;
  }

  private get questsKey(): string {
    return `rayfin-craft-quests-${this.world.worldId}-${this.identity.userId}`;
  }

  private loadEvents(): StoredBlockEvent[] {
    try {
      const raw = localStorage.getItem(this.eventsKey);
      return raw ? (JSON.parse(raw) as StoredBlockEvent[]) : [];
    } catch {
      return [];
    }
  }

  private saveEvents(events: StoredBlockEvent[]): void {
    try {
      localStorage.setItem(this.eventsKey, JSON.stringify(events.slice(-5000)));
    } catch {
      // Storage full or unavailable — the live channel still works.
    }
  }

  private loadQuests(): { done: string[]; xp: number } {
    try {
      const raw = localStorage.getItem(this.questsKey);
      return raw ? JSON.parse(raw) : { done: [], xp: 0 };
    } catch {
      return { done: [], xp: 0 };
    }
  }

  async start(callbacks: GameSyncCallbacks): Promise<WorldStartInfo> {
    this.callbacks = callbacks;
    this.sessionStartMs = Date.now();

    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(CHANNEL_PREFIX + this.world.worldId);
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

    let restore: RestorePose | undefined;
    try {
      const raw = localStorage.getItem(this.poseKey);
      if (raw) restore = JSON.parse(raw) as RestorePose;
    } catch {
      restore = undefined;
    }

    const quests = this.loadQuests();
    return {
      seed: this.world.seed,
      kind: this.world.kind,
      restore,
      completedQuestIds: quests.done,
      xp: quests.xp,
    };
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
    if (now - this.lastPoseSave > 500) {
      this.lastPoseSave = now;
      try {
        localStorage.setItem(
          this.poseKey,
          JSON.stringify({ pos, yaw, pitch } satisfies RestorePose)
        );
      } catch {
        // Storage unavailable — restore just won't work.
      }
    }
  }

  async completeQuest(questId: string, xpAwarded: number): Promise<number> {
    const quests = this.loadQuests();
    if (!quests.done.includes(questId)) {
      quests.done.push(questId);
      quests.xp += xpAwarded;
      try {
        localStorage.setItem(this.questsKey, JSON.stringify(quests));
      } catch {
        // Best effort.
      }
    }
    return quests.xp;
  }

  async fetchHistory(): Promise<HistorySummary> {
    // Scoped to the current play session.
    const mine = this.loadEvents().filter(
      (e) =>
        e.userId === this.identity.userId &&
        new Date(e.createdAt).getTime() >= this.sessionStartMs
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
