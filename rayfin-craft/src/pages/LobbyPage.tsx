import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAuth } from '@/hooks/AuthContext';
import { TOTAL_XP } from '@/game/quests';
import {
  fetchLeaderboard,
  listWorlds,
  resetLearningProgress,
  type LeaderboardRow,
  type WorldCard,
} from '@/services/worlds';
import { isLocalBackend } from '@/services/rayfinClient';

export function LobbyPage() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [worlds, setWorlds] = useState<WorldCard[] | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[]>([]);
  const [error, setError] = useState('');
  const [resetting, setResetting] = useState(false);

  const refresh = useCallback(async () => {
    if (!user) return;
    try {
      const cards = await listWorlds(user.id);
      setWorlds(cards);
      const learning = cards.find((w) => w.kind === 'learning');
      if (learning) {
        setLeaderboard(await fetchLeaderboard(learning.id, user.id));
      }
    } catch (err) {
      console.error('Failed to load worlds:', err);
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleReset = async (world: WorldCard) => {
    if (!user) return;
    if (
      !window.confirm(
        `Restart the ${world.name} tour? Your quest progress and XP reset to zero (the shared world itself is untouched).`
      )
    ) {
      return;
    }
    setResetting(true);
    try {
      await resetLearningProgress(world.id, user.id);
      await refresh();
    } catch (err) {
      console.error('Reset failed:', err);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-900 to-slate-800 text-white">
      <header className="flex items-center justify-between px-8 py-5">
        <div>
          <h1 className="text-2xl font-bold">Rayfin Craft</h1>
          <p className="text-sm text-white/60">
            {isLocalBackend()
              ? 'Local sandbox — no backend'
              : 'Running on Microsoft Fabric — SQL DB via GraphQL'}
          </p>
        </div>
        <button
          onClick={() => void signOut()}
          className="rounded-xl bg-white/10 px-4 py-2 text-sm hover:bg-white/20"
          title={user?.email}
        >
          Sign out{user?.name ? ` (${user.name})` : ''}
        </button>
      </header>

      <main className="mx-auto max-w-4xl px-6 pb-16">
        <h2 className="mb-4 mt-6 text-lg font-semibold text-white/90">
          Choose a world
        </h2>

        {error && (
          <p className="mb-4 rounded-xl bg-red-900/50 p-4 text-sm">{error}</p>
        )}

        {!worlds ? (
          <p className="text-white/50">Loading worlds…</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {worlds.map((world) => (
              <div
                key={world.id}
                role="button"
                tabIndex={0}
                onClick={() => navigate(`/world/${world.id}`)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') navigate(`/world/${world.id}`);
                }}
                className="group cursor-pointer rounded-2xl border border-white/10 bg-white/5 p-6 text-left transition-all hover:border-white/30 hover:bg-white/10"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-lg font-bold">{world.name}</span>
                  <span
                    className={`rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-wide ${
                      world.kind === 'learning'
                        ? 'bg-purple-500/30 text-purple-200'
                        : 'bg-emerald-500/30 text-emerald-200'
                    }`}
                  >
                    {world.kind === 'learning' ? 'Learn Fabric' : 'Sandbox'}
                  </span>
                </div>
                <p className="mb-4 text-sm text-white/60">
                  {world.description}
                </p>
                <div className="flex items-center justify-between text-xs text-white/50">
                  <span>
                    {world.playersOnline > 0
                      ? `${world.playersOnline} online now`
                      : 'Nobody online'}
                  </span>
                  {world.kind === 'learning' && (
                    <span className="font-semibold text-amber-300">
                      {world.yourXp} / {TOTAL_XP} XP
                    </span>
                  )}
                </div>
                <div className="mt-4 flex items-center justify-between">
                  <span className="text-sm font-semibold text-sky-300 opacity-0 transition-opacity group-hover:opacity-100">
                    Enter world →
                  </span>
                  {world.kind === 'learning' && world.yourXp > 0 && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleReset(world);
                      }}
                      disabled={resetting}
                      className="rounded-lg bg-white/10 px-3 py-1.5 text-xs text-white/70 transition-colors hover:bg-red-500/30 hover:text-white disabled:opacity-40"
                    >
                      {resetting ? 'Resetting…' : '↺ Restart tour'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <h2 className="mb-3 mt-10 text-lg font-semibold text-white/90">
          Fabric Isle leaderboard
        </h2>
        <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
          {leaderboard.length === 0 ? (
            <p className="text-sm text-white/50">
              No explorers yet — be the first to earn XP on Fabric Isle!
            </p>
          ) : (
            <ol className="space-y-1">
              {leaderboard.map((row, i) => (
                <li
                  key={i}
                  className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm ${
                    row.isYou ? 'bg-amber-400/10 text-amber-200' : 'text-white/80'
                  }`}
                >
                  <span>
                    <span className="mr-3 inline-block w-5 text-white/40">
                      {i + 1}.
                    </span>
                    {row.displayName}
                    {row.isYou ? ' (you)' : ''}
                  </span>
                  <span className="font-semibold">{row.xp} XP</span>
                </li>
              ))}
            </ol>
          )}
        </div>

        <p className="mt-8 text-center text-xs text-white/30">
          World state, presence, XP and quest progress live in the app's
          Fabric SQL database — the database is the multiplayer server.
        </p>
      </main>
    </div>
  );
}
