import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '@/hooks/AuthContext';
import { BLOCKS } from '@/game/blocks';
import { GameEngine } from '@/game/engine';
import type {
  HistorySummary,
  IGameSync,
  WirePlayer,
} from '@/services/gameSync';
import { LocalGameSync } from '@/services/LocalGameSync';
import { RayfinGameSync } from '@/services/RayfinGameSync';
import { isLocalBackend } from '@/services/rayfinClient';

export function GamePage() {
  const { user, signOut } = useAuth();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const syncRef = useRef<IGameSync | null>(null);

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading'
  );
  const [errorMessage, setErrorMessage] = useState('');
  const [slot, setSlot] = useState(0);
  const [view, setView] = useState<'first' | 'third'>(
    () => (localStorage.getItem('rayfin-craft-view') as 'first' | 'third') ?? 'third'
  );
  const [showHelp, setShowHelp] = useState(true);
  const [players, setPlayers] = useState<WirePlayer[]>([]);
  const [history, setHistory] = useState<HistorySummary | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  const localMode = isLocalBackend();

  useEffect(() => {
    if (!user || !canvasRef.current) return;
    const canvas = canvasRef.current;
    let disposed = false;

    const identity = { userId: user.id, displayName: user.name };
    const sync: IGameSync = localMode
      ? new LocalGameSync(identity)
      : new RayfinGameSync(identity);
    syncRef.current = sync;

    // The catch-up replay arrives while sync.start() is still running —
    // before the engine exists — so buffer events until it's ready.
    const pendingEvents: Parameters<GameEngine['applyRemoteEvents']>[0] = [];
    let eventsApplied = 0;
    const applyToEngine = (
      engine: GameEngine,
      events: Parameters<GameEngine['applyRemoteEvents']>[0]
    ) => {
      engine.applyRemoteEvents(events);
      eventsApplied += events.length;
      canvas.dataset.eventsApplied = String(eventsApplied);
    };

    sync
      .start({
        onRemoteBlockEvents: (events) => {
          const engine = engineRef.current;
          if (engine) applyToEngine(engine, events);
          else pendingEvents.push(...events);
        },
        onPlayers: (remote) => {
          setPlayers(remote);
          engineRef.current?.setRemotePlayers(remote);
        },
      })
      .then(({ seed, restore }) => {
        if (disposed) return;
        let lastPoseWrite = 0;
        const engine = new GameEngine(
          canvas,
          seed,
          {
            onBlockAction: (action) => sync.pushBlockEvent(action),
            onMove: (pos, yaw, pitch) => {
              sync.updatePresence(pos, yaw, pitch);
              const now = Date.now();
              if (now - lastPoseWrite > 500) {
                lastPoseWrite = now;
                canvas.dataset.pose = `${pos.x.toFixed(1)},${pos.y.toFixed(1)},${pos.z.toFixed(1)},${yaw.toFixed(2)}`;
              }
            },
            onSlotChange: setSlot,
            onPointerLockChange: () => {},
            onViewChange: (v) => {
              setView(v);
              localStorage.setItem('rayfin-craft-view', v);
            },
          },
          {
            restore,
            initialView:
              (localStorage.getItem('rayfin-craft-view') as
                | 'first'
                | 'third') ?? 'third',
          }
        );
        engineRef.current = engine;
        if (pendingEvents.length > 0) {
          applyToEngine(engine, pendingEvents.splice(0));
        }
        engine.start();
        setStatus('ready');
      })
      .catch((err: unknown) => {
        console.error('Failed to start game:', err);
        setErrorMessage(err instanceof Error ? err.message : String(err));
        setStatus('error');
      });

    return () => {
      disposed = true;
      engineRef.current?.dispose();
      engineRef.current = null;
      sync.stop();
      syncRef.current = null;
    };
  }, [user, localMode]);

  const refreshHistory = useCallback(async () => {
    const sync = syncRef.current;
    if (!sync) return;
    try {
      setHistory(await sync.fetchHistory());
    } catch (err) {
      console.error('Failed to fetch history:', err);
    }
  }, []);

  useEffect(() => {
    if (historyOpen) void refreshHistory();
  }, [historyOpen, refreshHistory]);

  const selectSlot = (i: number) => {
    setSlot(i);
    engineRef.current?.setSelectedSlot(i);
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-slate-900 select-none">
      <canvas ref={canvasRef} className="block h-full w-full" />

      {/* Crosshair */}
      {status === 'ready' && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-2xl font-light text-white/80">
          +
        </div>
      )}

      {/* Top bar */}
      <div className="absolute left-0 right-0 top-0 z-20 flex items-start justify-between p-3">
        <div className="rounded-xl bg-black/50 px-4 py-2 text-white backdrop-blur">
          <div className="text-sm font-bold">Rayfin Craft</div>
          <div className="text-xs text-white/70">
            {localMode
              ? 'Local sandbox — no backend'
              : 'Backend: Fabric SQL DB via GraphQL'}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="rounded-xl bg-black/50 px-4 py-2 text-xs text-white backdrop-blur">
            <div className="font-semibold">
              {players.length + 1} player{players.length !== 0 ? 's' : ''}{' '}
              online
            </div>
            <div className="text-white/70">
              you{players.map((p) => `, ${p.name}`).join('')}
            </div>
          </div>
          <button
            onClick={() => setHistoryOpen((v) => !v)}
            className="rounded-xl bg-black/50 px-4 py-2 text-xs font-medium text-white backdrop-blur transition-colors hover:bg-black/70"
          >
            My history
          </button>
          <button
            onClick={() => void signOut()}
            className="rounded-xl bg-black/50 px-4 py-2 text-xs font-medium text-white backdrop-blur transition-colors hover:bg-black/70"
            title={user?.email}
          >
            Sign out{user?.name ? ` (${user.name})` : ''}
          </button>
        </div>
      </div>

      {/* History panel */}
      {historyOpen && (
        <div className="absolute right-3 top-16 z-20 w-72 rounded-xl bg-black/60 p-4 text-white backdrop-blur">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-bold">Your game history</h2>
            <button
              onClick={() => void refreshHistory()}
              className="text-xs text-white/60 hover:text-white"
            >
              Refresh
            </button>
          </div>
          {history ? (
            <>
              <div className="mb-3 flex gap-3 text-center">
                <div className="flex-1 rounded-lg bg-white/10 py-2">
                  <div className="text-lg font-bold">{history.placed}</div>
                  <div className="text-[10px] uppercase tracking-wide text-white/60">
                    placed
                  </div>
                </div>
                <div className="flex-1 rounded-lg bg-white/10 py-2">
                  <div className="text-lg font-bold">{history.dug}</div>
                  <div className="text-[10px] uppercase tracking-wide text-white/60">
                    dug
                  </div>
                </div>
              </div>
              <ul className="space-y-1 text-xs text-white/80">
                {history.recent.length === 0 && (
                  <li className="text-white/50">
                    No blocks yet — go build something!
                  </li>
                )}
                {history.recent.map((e, i) => (
                  <li key={i}>
                    {e.action === 'place' ? '🧱 placed' : '⛏️ dug'}{' '}
                    <span className="font-medium">{e.blockType}</span>{' '}
                    <span className="text-white/40">
                      {e.createdAt.toLocaleTimeString()}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[10px] leading-snug text-white/40">
                {localMode
                  ? 'Stored in localStorage (local sandbox).'
                  : 'Read from the BlockEvent table in the attached Fabric SQL database, scoped to your Fabric identity by row-level security.'}
              </p>
            </>
          ) : (
            <p className="text-xs text-white/50">Loading…</p>
          )}
        </div>
      )}

      {/* Hotbar */}
      {status === 'ready' && (
        <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1 rounded-xl bg-black/50 p-1.5 backdrop-blur">
          {BLOCKS.map((b, i) => (
            <button
              key={b.id}
              onClick={() => selectSlot(i)}
              className={`flex h-12 w-12 flex-col items-center justify-center rounded-lg border-2 transition-colors ${
                i === slot
                  ? 'border-white bg-white/20'
                  : 'border-transparent hover:border-white/40'
              }`}
              title={`${b.label} (${i + 1})`}
            >
              <span
                className="h-6 w-6 rounded"
                style={{ backgroundColor: b.color }}
              />
              <span className="mt-0.5 text-[9px] text-white/70">{i + 1}</span>
            </button>
          ))}
        </div>
      )}

      {/* Overlays */}
      {status === 'loading' && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-900/80">
          <div className="text-center text-white">
            <div className="text-lg font-semibold">Loading world…</div>
            <div className="mt-1 text-sm text-white/60">
              {localMode
                ? 'Starting local sandbox'
                : 'Replaying the world delta log from the Fabric database'}
            </div>
          </div>
        </div>
      )}

      {status === 'error' && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-900/90">
          <div className="max-w-md rounded-xl bg-red-950/80 p-6 text-center text-white">
            <div className="text-lg font-semibold">Couldn't start the game</div>
            <p className="mt-2 break-words text-sm text-white/70">
              {errorMessage}
            </p>
          </div>
        </div>
      )}

      {status === 'ready' && showHelp && (
        <div className="absolute bottom-3 left-3 z-20 w-64 rounded-xl bg-black/60 p-4 text-white backdrop-blur">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-bold">Controls</h2>
            <button
              onClick={() => setShowHelp(false)}
              className="text-xs text-white/60 hover:text-white"
              aria-label="Hide controls"
            >
              Hide
            </button>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-white/80">
            <span>Move</span>
            <span className="font-mono">W A S D</span>
            <span>Look</span>
            <span className="font-mono">Arrow keys</span>
            <span>Jump</span>
            <span className="font-mono">Space</span>
            <span>Dig</span>
            <span className="font-mono">F</span>
            <span>Place</span>
            <span className="font-mono">G</span>
            <span>Block</span>
            <span className="font-mono">1–8 / wheel</span>
            <span>Camera</span>
            <span className="font-mono">V ({view})</span>
          </div>
          <p className="mt-2 text-[10px] leading-snug text-white/40">
            Mouse-look also works where the browser allows pointer lock
            (click the world). Dig/place then map to left/right click.
          </p>
        </div>
      )}
      {status === 'ready' && !showHelp && (
        <button
          onClick={() => setShowHelp(true)}
          className="absolute bottom-3 left-3 z-20 rounded-xl bg-black/50 px-4 py-2 text-xs font-medium text-white backdrop-blur hover:bg-black/70"
        >
          Controls
        </button>
      )}
    </div>
  );
}
