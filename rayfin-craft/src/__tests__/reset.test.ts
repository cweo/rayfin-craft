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

  it('clears quest progress and appends dig events for every cell the player left filled', async () => {
    // Player completed some quests, filled stations, AND freestyle-built a
    // block outside any quest layout; another player also placed one.
    localStorage.setItem(
      `rayfin-craft-quests-${WORLD_ID}-${USER}`,
      JSON.stringify({ done: ['q1-shortcuts', 'q2-pipelines'], xp: 250 })
    );
    // A saved pose that must be forgotten so the player respawns at the plaza.
    localStorage.setItem(
      `rayfin-craft-pose-${WORLD_ID}-${USER}`,
      JSON.stringify({ x: 20, y: 15, z: 30, yaw: 1.2, pitch: -0.1 })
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
      // Freestyle block far away from any quest station (old-layout case).
      {
        id: 'free',
        x: 50,
        y: 20,
        z: 50,
        blockType: 'plank',
        action: 'place',
        userId: USER,
        createdAt: new Date(Date.now() - 8_500).toISOString(),
      },
      // Player also dug a hole in the terrain and never refilled it.
      {
        id: 'hole',
        x: 30,
        y: 14,
        z: 30,
        blockType: 'grass',
        action: 'dig',
        userId: USER,
        createdAt: new Date(Date.now() - 8_200).toISOString(),
      },
      // One pipe cell was later dug out again → already empty, no dig needed.
      {
        id: 'undo',
        ...PIPE_ROUTE[0],
        blockType: 'pipe',
        action: 'dig',
        userId: USER,
        createdAt: new Date(Date.now() - 8_000).toISOString(),
      },
      // Another player's block must survive the reset.
      {
        id: 'other',
        x: 60,
        y: 20,
        z: 60,
        blockType: 'gold',
        action: 'place',
        userId: 'u2',
        createdAt: new Date(Date.now() - 7_000).toISOString(),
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
    // The saved pose is gone too (fresh spawn at the plaza on next load).
    expect(
      localStorage.getItem(`rayfin-craft-pose-${WORLD_ID}-${USER}`)
    ).toBeNull();

    const after = JSON.parse(
      localStorage.getItem(`rayfin-craft-events-${WORLD_ID}`)!
    ) as Array<{
      x: number;
      y: number;
      z: number;
      blockType: string;
      action: string;
      userId: string;
    }>;
    const appended = after.slice(events.length);
    expect(appended.every((e) => e.userId === USER)).toBe(true);
    // 3 pipes still filled (one already dug) + 3 silver + 1 freestyle = 7
    // digs, plus 1 place to refill the dug hole.
    expect(appended.filter((e) => e.action === 'dig')).toHaveLength(
      PIPE_ROUTE.length - 1 + SILVER_SLOTS.length + 1
    );
    const refills = appended.filter((e) => e.action === 'place');
    expect(refills).toHaveLength(1);
    expect(refills[0]).toMatchObject({
      x: 30,
      y: 14,
      z: 30,
      blockType: 'grass',
    });

    // Final state: every cell the player built on is air again…
    const state = new Map<string, { userId: string; blockType: string }>();
    for (const e of after) {
      state.set(
        `${e.x},${e.y},${e.z}`,
        e.action === 'place'
          ? { userId: e.userId, blockType: e.blockType }
          : { userId: '', blockType: '' }
      );
    }
    for (const c of [...PIPE_ROUTE, ...SILVER_SLOTS]) {
      expect(state.get(`${c.x},${c.y},${c.z}`)?.blockType).toBe('');
    }
    expect(state.get('50,20,50')?.blockType).toBe('');
    // …the hole is refilled with the original terrain block…
    expect(state.get('30,14,30')?.blockType).toBe('grass');
    // …and the other player's block still stands.
    expect(state.get('60,20,60')?.userId).toBe('u2');

    // Running reset again appends nothing — the island is already pristine.
    await resetLearningProgress(WORLD_ID, USER);
    const after2 = JSON.parse(
      localStorage.getItem(`rayfin-craft-events-${WORLD_ID}`)!
    ) as unknown[];
    expect(after2).toHaveLength(after.length);
  });
});
