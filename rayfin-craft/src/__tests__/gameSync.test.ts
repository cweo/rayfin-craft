import { beforeEach, describe, expect, it } from 'vitest';

import { LocalGameSync, LOCAL_WORLDS } from '@/services/LocalGameSync';

const SANDBOX = LOCAL_WORLDS[0];
const ISLE = LOCAL_WORLDS[1];
const identity = { userId: 'u1', displayName: 'Dev' };

describe('LocalGameSync (sandbox mode)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('starts with the selected world seed and kind', async () => {
    const sync = new LocalGameSync(identity, SANDBOX);
    const info = await sync.start({
      onRemoteBlockEvents: () => {},
      onPlayers: () => {},
    });
    expect(info.seed).toBe(1337);
    expect(info.kind).toBe('sandbox');
    expect(info.completedQuestIds).toEqual([]);
    sync.stop();

    const isle = new LocalGameSync(identity, ISLE);
    const isleInfo = await isle.start({
      onRemoteBlockEvents: () => {},
      onPlayers: () => {},
    });
    expect(isleInfo.seed).toBe(4242);
    expect(isleInfo.kind).toBe('learning');
    isle.stop();
  });

  it('persists block events and reports per-user history', async () => {
    const sync = new LocalGameSync(identity, SANDBOX);
    await sync.start({ onRemoteBlockEvents: () => {}, onPlayers: () => {} });

    sync.pushBlockEvent({ x: 1, y: 2, z: 3, blockType: 'stone', action: 'place' });
    sync.pushBlockEvent({ x: 1, y: 3, z: 3, blockType: 'dirt', action: 'dig' });

    const history = await sync.fetchHistory();
    expect(history.placed).toBe(1);
    expect(history.dug).toBe(1);
    expect(history.recent[0]?.blockType).toBe('dirt');
    sync.stop();
  });

  it('replays the persisted delta log to a new session', async () => {
    const writer = new LocalGameSync(identity, SANDBOX);
    await writer.start({ onRemoteBlockEvents: () => {}, onPlayers: () => {} });
    writer.pushBlockEvent({ x: 5, y: 6, z: 7, blockType: 'plank', action: 'place' });
    writer.stop();

    const replayed: Array<{ x: number; blockType: string }> = [];
    const reader = new LocalGameSync(
      { userId: 'u2', displayName: 'Guest' },
      SANDBOX
    );
    await reader.start({
      onRemoteBlockEvents: (events) => replayed.push(...events),
      onPlayers: () => {},
    });
    expect(replayed).toHaveLength(1);
    expect(replayed[0]).toMatchObject({ x: 5, blockType: 'plank' });
    reader.stop();
  });

  it('keeps worlds isolated from each other', async () => {
    const sandbox = new LocalGameSync(identity, SANDBOX);
    await sandbox.start({ onRemoteBlockEvents: () => {}, onPlayers: () => {} });
    sandbox.pushBlockEvent({ x: 1, y: 2, z: 3, blockType: 'stone', action: 'place' });
    sandbox.stop();

    const replayed: unknown[] = [];
    const isle = new LocalGameSync(identity, ISLE);
    await isle.start({
      onRemoteBlockEvents: (events) => replayed.push(...events),
      onPlayers: () => {},
    });
    expect(replayed).toHaveLength(0);
    isle.stop();
  });

  it('scopes history to the current session', async () => {
    // An event from a previous session already sits in storage.
    localStorage.setItem(
      `rayfin-craft-events-${SANDBOX.worldId}`,
      JSON.stringify([
        {
          id: 'old-1',
          x: 1,
          y: 2,
          z: 3,
          blockType: 'stone',
          action: 'place',
          userId: identity.userId,
          createdAt: new Date(Date.now() - 60_000).toISOString(),
        },
      ])
    );
    const sync = new LocalGameSync(identity, SANDBOX);
    await sync.start({ onRemoteBlockEvents: () => {}, onPlayers: () => {} });

    // The old event replays into the world but is NOT session history.
    expect((await sync.fetchHistory()).placed).toBe(0);

    sync.pushBlockEvent({ x: 2, y: 2, z: 3, blockType: 'dirt', action: 'place' });
    const history = await sync.fetchHistory();
    expect(history.placed).toBe(1);
    expect(history.recent[0]?.blockType).toBe('dirt');
    sync.stop();
  });

  it('persists quest completions and XP per world', async () => {
    const isle = new LocalGameSync(identity, ISLE);
    await isle.start({ onRemoteBlockEvents: () => {}, onPlayers: () => {} });
    const xp = await isle.completeQuest('q1-shortcuts', 100);
    expect(xp).toBe(100);
    // Completing twice doesn't double-award.
    expect(await isle.completeQuest('q1-shortcuts', 100)).toBe(100);
    isle.stop();

    const again = new LocalGameSync(identity, ISLE);
    const info = await again.start({
      onRemoteBlockEvents: () => {},
      onPlayers: () => {},
    });
    expect(info.completedQuestIds).toEqual(['q1-shortcuts']);
    expect(info.xp).toBe(100);
    again.stop();
  });
});
