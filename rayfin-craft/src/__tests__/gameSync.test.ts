import { beforeEach, describe, expect, it } from 'vitest';

import { LocalGameSync } from '@/services/LocalGameSync';

describe('LocalGameSync (sandbox mode)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('starts with the fixed local seed', async () => {
    const sync = new LocalGameSync({ userId: 'u1', displayName: 'Dev' });
    const { seed } = await sync.start({
      onRemoteBlockEvents: () => {},
      onPlayers: () => {},
    });
    expect(seed).toBe(1337);
    sync.stop();
  });

  it('persists block events and reports per-user history', async () => {
    const sync = new LocalGameSync({ userId: 'u1', displayName: 'Dev' });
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
    const writer = new LocalGameSync({ userId: 'u1', displayName: 'Dev' });
    await writer.start({ onRemoteBlockEvents: () => {}, onPlayers: () => {} });
    writer.pushBlockEvent({ x: 5, y: 6, z: 7, blockType: 'plank', action: 'place' });
    writer.stop();

    const replayed: Array<{ x: number; blockType: string }> = [];
    const reader = new LocalGameSync({ userId: 'u2', displayName: 'Guest' });
    await reader.start({
      onRemoteBlockEvents: (events) => replayed.push(...events),
      onPlayers: () => {},
    });
    expect(replayed).toHaveLength(1);
    expect(replayed[0]).toMatchObject({ x: 5, blockType: 'plank' });
    reader.stop();
  });
});
