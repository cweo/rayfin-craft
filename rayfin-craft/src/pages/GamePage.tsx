import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { useAuth } from '@/hooks/AuthContext';
import {
  blockById,
  HOTBAR_BLOCKS,
  LEARNING_HOTBAR_BLOCKS,
} from '@/game/blocks';
import { GameEngine, type DataFlow } from '@/game/engine';
import { GRADUATE_BADGE, QUESTS, TOTAL_XP, type QuestDef } from '@/game/quests';
import { QuestRuntime, type QuestSnapshot } from '@/game/questRuntime';
import { COLD_FLOW_PATH, HOT_FLOW_PATH, ISLE_GROUND, BRONZE_ROW, GOLD_STEP_SLOTS, SILVER_SLOTS, AGENT_PILLAR } from '@/game/fabricIsle';
import { liveScreenAt, type LiveScreenKind } from '@/game/liveStations';
import { isleLabels, governanceTags, obeliskAt, playAnchorVisuals } from '@/game/questVisuals';
import { LiveScreenOverlay } from '@/components/LiveScreenOverlay';
import { fetchMedallionSample, liveMode, type LayerSample } from '@/services/fabricLive';
import { defineWorld } from '@/game/worldDefs';
import type {
  HistorySummary,
  IGameSync,
  WirePlayer,
} from '@/services/gameSync';
import { LocalGameSync, LOCAL_WORLDS } from '@/services/LocalGameSync';
import { RayfinGameSync } from '@/services/RayfinGameSync';
import { isLocalBackend } from '@/services/rayfinClient';
import { listWorlds } from '@/services/worlds';

interface CompletionCard {
  quest: QuestDef;
  graduate: boolean;
}

/** Paint helper for the in-world screen panels. */
function paintPanel(
  title: string,
  lines: string[],
  accent = '#34d399'
): (ctx: CanvasRenderingContext2D, w: number, h: number) => void {
  return (ctx, w, h) => {
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.fillStyle = accent;
    ctx.font = 'bold 28px monospace';
    ctx.fillText(title, 20, 44);
    ctx.font = '20px monospace';
    lines.slice(0, 9).forEach((line, i) => {
      ctx.fillStyle = i === lines.length - 1 ? '#a78bfa' : '#d7e3f4';
      ctx.fillText(line.slice(0, 42), 20, 84 + i * 26);
    });
  };
}

export function GamePage() {
  const { user, signOut } = useAuth();
  const { worldId } = useParams<{ worldId: string }>();
  const navigate = useNavigate();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const syncRef = useRef<IGameSync | null>(null);
  const questsRef = useRef<QuestRuntime | null>(null);

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading'
  );
  const [errorMessage, setErrorMessage] = useState('');
  const [slot, setSlot] = useState(0);
  const [view, setView] = useState<'first' | 'third'>(
    () =>
      (localStorage.getItem('rayfin-craft-view') as 'first' | 'third') ??
      'third'
  );
  const [showHelp, setShowHelp] = useState(true);
  const [players, setPlayers] = useState<WirePlayer[]>([]);
  const [history, setHistory] = useState<HistorySummary | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [isLearning, setIsLearning] = useState(false);
  const [hotbar, setHotbar] = useState<number[]>(HOTBAR_BLOCKS);
  const [questSnapshot, setQuestSnapshot] = useState<QuestSnapshot | null>(
    null
  );
  const [xp, setXp] = useState(0);
  const [card, setCard] = useState<CompletionCard | null>(null);
  const [badgeToast, setBadgeToast] = useState<string | null>(null);
  const [requiredBlock, setRequiredBlock] = useState<string | null>(null);
  /** Pending SAP obelisk interaction awaiting a mirror/zero-copy choice. */
  const [sapChoice, setSapChoice] = useState<{
    x: number;
    y: number;
    z: number;
  } | null>(null);
  /** Description card for the station just activated (SAP-modal style). */
  const [stationCard, setStationCard] = useState<{
    title: string;
    text: string;
  } | null>(null);
  /** Live Fabric screen currently open (mirror terminal, agent console…). */
  const [liveScreen, setLiveScreen] = useState<LiveScreenKind | null>(null);
  const suppressCardRef = useRef(false);
  const ghostSourcesRef = useRef<Set<string>>(new Set());

  const localMode = isLocalBackend();



  /**
   * Only the Agent Observatory keeps a persistent in-world sign; the mirror
   * terminal pops up on interact, and the medallion panel is stage-driven
   * (one screen per layer, swapped by syncMedallionScreen).
   */
  const mountLiveScreens = useCallback((engine: GameEngine) => {
    const g = ISLE_GROUND;
    engine.setLiveScreen(
      'agents',
      { x: AGENT_PILLAR.x - 3, y: g + 3, z: AGENT_PILLAR.z },
      'south',
      paintPanel('DATA AGENTS', ['Press E at the pillar', 'to consult the agent'], '#c99bff')
    );
  }, []);

  /** Cached per-layer samples for the medallion stage panel. */
  const layerSamplesRef = useRef<
    Partial<Record<'bronze' | 'silver' | 'gold', LayerSample | null>>
  >({});
  const medallionStageRef = useRef<string | null>(null);

  /**
   * Cold Path Isle: one screen per medallion layer. Once the pipeline is
   * live → bronze sample; silver placed → the bronze screen disappears and
   * the silver query result takes its place one terrace up; gold placed →
   * the gold screen. Real rows from isle_lakehouse every time.
   */
  const syncMedallionScreen = useCallback((quests: QuestRuntime) => {
    const engine = engineRef.current;
    if (!engine) return;
    const g = ISLE_GROUND;
    const stage = quests.isObjectiveDone('q2-gold')
      ? 'gold'
      : quests.isObjectiveDone('q2-silver')
        ? 'silver'
        : quests.isObjectiveDone('q2-pipes')
          ? 'bronze'
          : null;
    if (stage === medallionStageRef.current) return;
    medallionStageRef.current = stage;
    if (!stage) {
      engine.removeLiveScreen('medallion');
      return;
    }
    const spot = {
      bronze: { at: { x: BRONZE_ROW[2].x + 4, y: g + 2.5, z: BRONZE_ROW[2].z - 1 }, title: 'BRONZE — RAW', accent: '#b45309', query: 'SELECT * FROM bronze_blockevents' },
      silver: { at: { x: SILVER_SLOTS[2].x + 4, y: g + 3.5, z: SILVER_SLOTS[2].z - 1 }, title: 'SILVER — CLEANED', accent: '#cbd5e1', query: 'SELECT * FROM silver_block_events' },
      gold: { at: { x: GOLD_STEP_SLOTS[2].x + 4, y: g + 4.5, z: GOLD_STEP_SLOTS[2].z - 1 }, title: 'GOLD — CURATED', accent: '#f59e0b', query: 'SELECT * FROM gold_player_stats' },
    }[stage];

    const paint = (sample: LayerSample | null) => {
      const lines = [spot.query];
      if (sample) {
        lines.push(sample.columns.slice(0, 5).join(' | ').slice(0, 42));
        for (const row of sample.rows.slice(0, 4)) {
          lines.push(row.slice(0, 5).map((v) => String(v).slice(0, 9)).join(' | ').slice(0, 42));
        }
        lines.push('', 'REAL isle_lakehouse rows');
      } else {
        lines.push(
          liveMode() === 'local' ? 'local sandbox' : 'loading real rows…'
        );
      }
      engine.setLiveScreen('medallion', spot.at, 'north', paintPanel(spot.title, lines, spot.accent));
    };

    const cached = layerSamplesRef.current[stage];
    paint(cached ?? null);
    if (cached === undefined && liveMode() !== 'local') {
      void fetchMedallionSample(stage)
        .then((sample) => {
          layerSamplesRef.current[stage] = sample;
          // Repaint only if this stage is still the active one.
          if (medallionStageRef.current === stage) paint(sample);
        })
        .catch(() => {
          layerSamplesRef.current[stage] = null;
        });
    }
  }, []);
  // Keyboard dismissal for the station card (the game is keyboard-first).
  useEffect(() => {
    if (!stationCard) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Escape' || e.code === 'KeyE') {
        setStationCard(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stationCard]);

  // Enter/Escape advance the quest-completion card too ("Next quest").
  useEffect(() => {
    if (!card) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Escape') {
        e.preventDefault();
        setCard(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [card]);

  useEffect(() => {
    if (!user || !canvasRef.current || !worldId) return;
    const canvas = canvasRef.current;
    let disposed = false;

    const identity = { userId: user.id, displayName: user.name };

    const boot = async () => {
      // Resolve the world (kind + seed) from the lobby data.
      let kind: 'sandbox' | 'learning';
      let seed: number;
      if (localMode) {
        const world = LOCAL_WORLDS.find((w) => w.worldId === worldId);
        if (!world) throw new Error('Unknown world — back to the lobby.');
        kind = world.kind;
        seed = world.seed;
      } else {
        const cards = await listWorlds(user.id);
        const world = cards.find((w) => w.id === worldId);
        if (!world) throw new Error('Unknown world — back to the lobby.');
        kind = world.kind;
        seed = world.seed;
      }

      const sync: IGameSync = localMode
        ? new LocalGameSync(identity, { worldId, kind, seed })
        : new RayfinGameSync(identity, worldId, kind, seed);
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

      const info = await sync.start({
        onRemoteBlockEvents: (events) => {
          const engine = engineRef.current;
          if (engine) applyToEngine(engine, events);
          else pendingEvents.push(...events);
          // Own events also drive quest place-block objectives.
          for (const e of events) {
            if (e.userId === identity.userId) {
              questsRef.current?.noteBlockChange(
                e.x,
                e.y,
                e.z,
                e.blockType,
                e.action
              );
            }
          }
        },
        onPlayers: (remote) => {
          setPlayers(remote);
          engineRef.current?.setRemotePlayers(remote);
        },
      });
      if (disposed) return;

      const learning = info.kind === 'learning';
      setIsLearning(learning);
      setXp(info.xp);
      const bar = learning ? LEARNING_HOTBAR_BLOCKS : HOTBAR_BLOCKS;
      setHotbar(bar);

      // Quest runtime (learning worlds only).
      ghostSourcesRef.current = new Set<string>();
      const ghostSources = ghostSourcesRef.current;
      let quests: QuestRuntime | null = null;
      let syncQuestUi: (() => void) | null = null;
      if (learning) {
        let lastRequired: string | null = null;
        syncQuestUi = () => {
          if (!quests) return;
          setQuestSnapshot(quests.snapshot());
          const engine = engineRef.current;
          if (!engine) return;
          engine.setBarriers(quests.barriers());
          engine.setQuestMarkers(quests.activeMarkerCells());
          // Persistent flow animations reflect what's been built: the cold
          // pipeline hauls big batches; the hot valve streams tiny packets.
          const flows: DataFlow[] = [];
          if (quests.isObjectiveDone('q2-pipes')) {
            flows.push({
              id: 'cold-batches',
              path: COLD_FLOW_PATH,
              kind: 'batch' as const,
            });
          }
          if (quests.isObjectiveDone('q3h-stream')) {
            flows.push({
              id: 'hot-stream',
              path: HOT_FLOW_PATH,
              kind: 'stream' as const,
            });
          }
          engine.setFlows(flows);
          // Governance tags: the Confidential label inherits downstream.
          engine.setGovernanceTags(governanceTags(quests));
          // Cold Path: one live screen per completed medallion layer.
          syncMedallionScreen(quests);
          // Auto-select the block the objective needs, once per objective.
          const needed = quests.requiredBlockType();
          setRequiredBlock(needed);
          if (needed && needed !== lastRequired) {
            const idx = bar.findIndex((id) => blockById(id)?.name === needed);
            if (idx >= 0) {
              engine.setSelectedSlot(idx);
              setSlot(idx);
            }
          }
          lastRequired = needed;
        };
        quests = new QuestRuntime({
          onObjectiveComplete: (_quest, objective) => {
            if (objective.completionInfo) {
              setStationCard(objective.completionInfo);
            }
          },
          onAnchorActivated: (target) => {
            if (target.info && !suppressCardRef.current) {
              setStationCard(target.info);
            }
          },
          onProgressChanged: () => syncQuestUi?.(),
          onQuestComplete: (quest) => {
            void sync.completeQuest(quest.id, quest.xp).then(setXp);
            setBadgeToast(`🏅 Badge earned: ${quest.badge}`);
            setTimeout(() => setBadgeToast(null), 5000);
            setStationCard(null); // the concept card takes the stage
            setCard({ quest, graduate: false });
          },
          onAllComplete: () => {
            setBadgeToast(`🎓 ${GRADUATE_BADGE}!`);
            setTimeout(() => setBadgeToast(null), 8000);
          },
        });
        quests.hydrate(info.completedQuestIds);
        questsRef.current = quests;
      }

      const definition = defineWorld(info.kind, info.seed);
      let lastPoseWrite = 0;
      const engine = new GameEngine(
        canvas,
        definition,
        {
          onBlockAction: (action) => {
            sync.pushBlockEvent(action);
            quests?.noteBlockChange(
              action.x,
              action.y,
              action.z,
              action.blockType,
              action.action
            );
          },
          onMove: (pos, yaw, pitch) => {
            sync.updatePresence(pos, yaw, pitch);
            quests?.notePosition(pos);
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
          onInteract: (block) => {
            if (!quests) return;
            const anchor = quests.matchAnchor(block);
            // Once the ontology is wired, the agent itself is upgraded —
            // the pillar console switches to the ontology-grounded agent.
            const screen = liveScreenAt(
              block,
              quests.isObjectiveDone('q5-ontology')
            );
            if (!anchor) {
              // Not a pending objective — live stations still open their
              // screen on repeat visits / after the tour.
              if (screen) setLiveScreen(screen);
              quests.noteInteract(block);
              return;
            }
            // The SAP obelisk asks HOW to bring the data in first.
            const obelisk = obeliskAt(anchor);
            if (obelisk?.mode === 'choice') {
              setSapChoice(anchor);
              return;
            }
            if (engineRef.current) {
              playAnchorVisuals(engineRef.current, anchor, ghostSources);
            }
            // Live stations pop their REAL screen right on interact (the
            // screen replaces the station card — richer content).
            if (screen) {
              suppressCardRef.current = true;
              setLiveScreen(screen);
            }
            quests.noteInteract(block);
            suppressCardRef.current = false;
          },
        },
        {
          restore: info.restore,
          initialView:
            (localStorage.getItem('rayfin-craft-view') as
              | 'first'
              | 'third') ?? 'third',
          hotbar: bar,
        }
      );
      engineRef.current = engine;
      if (pendingEvents.length > 0) {
        applyToEngine(engine, pendingEvents.splice(0));
      }
      if (learning && quests) {
        engine.setLabels(isleLabels());
        syncQuestUi?.();
      }
      // In-world live screens (real Fabric data) at three stations.
      if (learning) {
        mountLiveScreens(engine);
      }
      // Visual showcase for demos/tests: set localStorage key
      // 'rayfin-craft-ghost-demo' to line up the four ingestion visuals
      // (shortcut/mirror/stream/documents) at spawn.
      if (learning && localStorage.getItem('rayfin-craft-ghost-demo')) {
        const s = definition.spawn;
        const gx = Math.floor(s.x);
        const gz = Math.floor(s.z) + 4;
        engine.addGhostStacks([
          { id: 'demo-shortcut', x: gx - 4, y: s.y - 1, z: gz, height: 3, mode: 'instant' },
          { id: 'demo-mirror', x: gx - 1, y: s.y - 1, z: gz, height: 3, mode: 'progressive' },
          { id: 'demo-stream', x: gx + 2, y: s.y - 1, z: gz, height: 3, mode: 'stream' },
          { id: 'demo-docs', x: gx + 5, y: s.y - 1, z: gz, height: 3, mode: 'documents' },
        ]);
      }
      engine.start();
      setStatus('ready');
    };

    boot().catch((err: unknown) => {
      console.error('Failed to start game:', err);
      setErrorMessage(err instanceof Error ? err.message : String(err));
      setStatus('error');
    });

    return () => {
      disposed = true;
      engineRef.current?.dispose();
      engineRef.current = null;
      syncRef.current?.stop();
      syncRef.current = null;
      questsRef.current = null;
    };
  }, [user, localMode, worldId, mountLiveScreens, syncMedallionScreen]);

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

  const chooseSap = (mode: 'mirror' | 'zerocopy') => {
    const anchor = sapChoice;
    setSapChoice(null);
    if (!anchor) return;
    if (engineRef.current) {
      playAnchorVisuals(
        engineRef.current,
        anchor,
        ghostSourcesRef.current,
        mode
      );
    }
    questsRef.current?.noteInteract(anchor);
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
        <div className="flex items-center gap-2">
          <button
            onClick={() => navigate('/')}
            className="rounded-xl bg-black/50 px-4 py-2 text-xs font-medium text-white backdrop-blur hover:bg-black/70"
          >
            ← Lobby
          </button>
          <div className="rounded-xl bg-black/50 px-4 py-2 text-white backdrop-blur">
            <div className="text-sm font-bold">
              {isLearning ? 'Fabric Isle' : 'Rayfin Craft'}
            </div>
            <div className="text-xs text-white/70">
              {localMode
                ? 'Local sandbox — no backend'
                : 'Backend: Fabric SQL DB via GraphQL'}
            </div>
          </div>
          {isLearning && (
            <div className="rounded-xl bg-amber-400/20 px-4 py-2 text-xs font-bold text-amber-200 backdrop-blur">
              {xp} / {TOTAL_XP} XP
            </div>
          )}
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
            Sign out
          </button>
        </div>
      </div>

      {/* Quest tracker */}
      {status === 'ready' && isLearning && questSnapshot && (
        <div className="absolute right-3 top-16 z-20 w-80 rounded-xl bg-black/60 p-4 text-white backdrop-blur">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-purple-300">
            Quest {questSnapshot.index + 1} of {questSnapshot.total}
          </div>
          <h2 className="mb-3 text-sm font-bold">
            {questSnapshot.quest.title}
          </h2>
          <ul className="space-y-2">
            {questSnapshot.objectives.map(({ objective, done, progress, detail }) => (
              <li key={objective.id} className="flex items-start gap-2 text-xs">
                <span
                  className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                    done
                      ? 'border-emerald-400 bg-emerald-400 text-black'
                      : 'border-white/40'
                  }`}
                >
                  {done ? '✓' : ''}
                </span>
                <span className={done ? 'text-white/40 line-through' : 'text-white/90'}>
                  {objective.text}
                  {!done && detail && (
                    <span className="mt-1 block font-mono text-[10px] text-sky-300">
                      {detail}
                    </span>
                  )}
                  {!done && progress > 0 && progress < 1 && (
                    <span className="mt-1 block h-1 w-full overflow-hidden rounded bg-white/10">
                      <span
                        className="block h-full bg-sky-400"
                        style={{ width: `${Math.round(progress * 100)}%` }}
                      />
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {status === 'ready' && isLearning && !questSnapshot && (
        <div className="absolute right-3 top-16 z-20 w-80 rounded-xl bg-black/60 p-4 text-white backdrop-blur">
          <h2 className="text-sm font-bold">🎓 {GRADUATE_BADGE}</h2>
          <p className="mt-2 text-xs text-white/70">
            You completed the tour! Explore freely, help other players, or
            head back to the lobby to check the leaderboard.
          </p>
        </div>
      )}

      {/* Badge toast */}
      {badgeToast && (
        <div className="absolute left-1/2 top-20 z-30 -translate-x-1/2 rounded-2xl bg-amber-400/90 px-6 py-3 text-sm font-bold text-black shadow-xl">
          {badgeToast}
        </div>
      )}

      {/* Concept card modal */}
      {card && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/60">
          <div className="w-[28rem] max-w-[90vw] rounded-2xl bg-slate-900 p-6 text-white shadow-2xl ring-1 ring-white/20">
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-purple-300">
              Concept unlocked · +{card.quest.xp} XP · {card.quest.badge}
            </div>
            <h2 className="mb-3 text-lg font-bold">{card.quest.card.heading}</h2>
            <p className="text-sm leading-relaxed text-white/80">
              {card.quest.card.text}
            </p>
            <div className="mt-5 flex items-center justify-between">
              <a
                href={card.quest.card.learnUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-semibold text-sky-400 hover:text-sky-300"
              >
                Deep dive on Microsoft Learn →
              </a>
              <button
                onClick={() => setCard(null)}
                className="rounded-xl bg-sky-500 px-5 py-2 text-sm font-semibold text-white hover:bg-sky-400"
              >
                {QUESTS.indexOf(card.quest) === QUESTS.length - 1
                  ? 'Finish'
                  : 'Next quest'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live Fabric screen overlay */}
      {liveScreen && user && (
        <LiveScreenOverlay
          kind={liveScreen}
          userId={user.id}
          onClose={() => setLiveScreen(null)}
        />
      )}

      {/* Station description card (shown when a station activates) */}
      {stationCard && !card && !sapChoice && !liveScreen && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/50">
          <div className="w-[28rem] max-w-[90vw] rounded-2xl bg-slate-900 p-6 text-white shadow-2xl ring-1 ring-white/20">
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-sky-300">
              Station activated
            </div>
            <h2 className="mb-3 text-lg font-bold">{stationCard.title}</h2>
            <p className="text-sm leading-relaxed text-white/80">
              {stationCard.text}
            </p>
            <div className="mt-5 flex justify-end">
              <button
                onClick={() => setStationCard(null)}
                className="rounded-xl bg-sky-500 px-5 py-2 text-sm font-semibold text-white hover:bg-sky-400"
              >
                Continue
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SAP ingestion choice modal */}
      {sapChoice && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/60">
          <div className="w-[30rem] max-w-[92vw] rounded-2xl bg-slate-900 p-6 text-white shadow-2xl ring-1 ring-white/20">
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-purple-300">
              SAP source · pick your ingestion strategy
            </div>
            <h2 className="mb-3 text-lg font-bold">
              How should SAP data reach OneLake?
            </h2>
            <button
              onClick={() => chooseSap('mirror')}
              className="mb-3 block w-full rounded-xl bg-white/5 p-4 text-left ring-1 ring-white/15 hover:bg-white/10"
            >
              <div className="text-sm font-bold text-sky-300">Mirroring</div>
              <p className="mt-1 text-xs leading-relaxed text-white/75">
                A continuously synced replica lands in OneLake (open
                mirroring). Data <em>is</em> copied — but kept near-real-time
                automatically, queryable even if the source is busy or
                offline.
              </p>
            </button>
            <button
              onClick={() => chooseSap('zerocopy')}
              className="block w-full rounded-xl bg-white/5 p-4 text-left ring-1 ring-white/15 hover:bg-white/10"
            >
              <div className="text-sm font-bold text-emerald-300">
                Zero-copy share (SAP BDC Connect)
              </div>
              <p className="mt-1 text-xs leading-relaxed text-white/75">
                SAP Business Data Cloud shares governed data products via
                Delta Sharing — nothing is duplicated, business semantics are
                preserved, and the data stays fresh at the source. (Announced
                at Ignite 2025; GA planned 2026.)
              </p>
            </button>
            <p className="mt-3 text-[11px] text-white/50">
              Both are valid — mirroring favors Fabric-local performance,
              zero-copy sharing avoids duplication. Pick one to link SAP.
            </p>
          </div>
        </div>
      )}

      {/* History panel */}
      {historyOpen && (
        <div className="absolute right-3 top-16 z-30 w-72 rounded-xl bg-black/70 p-4 text-white backdrop-blur">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-bold">This session</h2>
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
                  ? 'Blocks you placed or dug since entering this world (local sandbox).'
                  : 'Blocks you placed or dug since entering this world — read from the BlockEvent table in the attached Fabric SQL database, scoped to your Fabric identity by row-level security.'}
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
          {hotbar.map((id, i) => {
            const def = blockById(id);
            if (!def) return null;
            const isNeeded = requiredBlock === def.name;
            return (
              <button
                key={id}
                onClick={() => selectSlot(i)}
                className={`flex h-14 w-14 flex-col items-center justify-center rounded-lg border-2 transition-colors ${
                  i === slot
                    ? 'border-white bg-white/20'
                    : isNeeded
                      ? 'border-amber-400/80'
                      : 'border-transparent hover:border-white/40'
                }`}
                title={`${def.label} (${i + 1})`}
              >
                <span
                  className={`h-6 w-6 rounded ${isNeeded ? 'ring-2 ring-amber-300' : ''}`}
                  style={{ backgroundColor: def.color }}
                />
                <span className="mt-0.5 text-[9px] leading-tight text-white/80">
                  {def.label}
                </span>
                <span className="text-[8px] text-white/50">{i + 1}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Controls hint */}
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
            <span>Jump / swim</span>
            <span className="font-mono">Space</span>
            <span>Dig</span>
            <span className="font-mono">F</span>
            <span>Place</span>
            <span className="font-mono">G</span>
            {isLearning && (
              <>
                <span>Interact</span>
                <span className="font-mono">E</span>
              </>
            )}
            <span>Block</span>
            <span className="font-mono">1–{hotbar.length} / wheel</span>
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
            <button
              onClick={() => navigate('/')}
              className="mt-4 rounded-xl bg-white/10 px-5 py-2 text-sm hover:bg-white/20"
            >
              Back to lobby
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
