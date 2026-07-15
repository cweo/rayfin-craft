import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/services/rayfinClient', () => ({
  isLocalBackend: () => true,
  getRayfinClient: vi.fn(),
}));

import { PIPE_ROUTE, SILVER_SLOTS } from '@/game/fabricIsle';
import { resetLearningProgress } from '@/services/worlds';

const WORLD_ID = 'local-fabric-isle';
const USER = 'u1';

describe('resetLearningProgress (local mode)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('clears quest progress and appends dig events for filled stations', async () => {
    // Player completed some quests and filled pipe + silver stations.
    localStorage.setItem(
      `rayfin-craft-quests-${WORLD_ID}-${USER}`,
      JSON.stringify({ done: ['q1-shortcuts', 'q2-pipelines'], xp: 250 })
    );
    const events = [
      ...PIPE_ROUTE.map((c, i) => ({
        id: `p${i}`,
        ...c,
        blockType: 'pipe',
        action: 'place',
        userId: USER,
        createdAt: new Date(Date.now() - 10_000).toISOString(),
      })),
      ...SILVER_SLOTS.map((c, i) => ({
        id: `s${i}`,
        ...c,
        blockType: 'silver',
        action: 'place',
        userId: USER,
        createdAt: new Date(Date.now() - 9_000).toISOString(),
      })),
      // One pipe cell was later dug out again → already empty, no dig needed.
      {
        id: 'undo',
        ...PIPE_ROUTE[0],
        blockType: 'pipe',
        action: 'dig',
        userId: USER,
        createdAt: new Date(Date.now() - 8_000).toISOString(),
      },
    ];
    localStorage.setItem(
      `rayfin-craft-events-${WORLD_ID}`,
      JSON.stringify(events)
    );

    await resetLearningProgress(WORLD_ID, USER);

    // Quest progress is gone.
    expect(
      localStorage.getItem(`rayfin-craft-quests-${WORLD_ID}-${USER}`)
    ).toBeNull();

    // Compensating dig events cleared exactly the filled station cells:
    // 3 pipes still filled (one was already dug) + 3 silver = 6 digs.
    const after = JSON.parse(
      localStorage.getItem(`rayfin-craft-events-${WORLD_ID}`)!
    ) as Array<{ x: number; y: number; z: number; action: string }>;
    const appended = after.slice(events.length);
    expect(appended.every((e) => e.action === 'dig')).toBe(true);
    expect(appended).toHaveLength(PIPE_ROUTE.length - 1 + SILVER_SLOTS.length);

    // Final state: every pipe/silver station cell resolves to air.
    const state = new Map<string, string>();
    for (const e of after) {
      state.set(
        `${e.x},${e.y},${e.z}`,
        e.action === 'place' ? 'filled' : ''
      );
    }
    for (const c of [...PIPE_ROUTE, ...SILVER_SLOTS]) {
      expect(state.get(`${c.x},${c.y},${c.z}`)).toBe('');
    }
  });
});
