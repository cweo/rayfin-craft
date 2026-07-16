import { useCallback, useEffect, useRef, useState } from 'react';

import {
  fetchAgentSamples,
  fetchMedallionState,
  fetchMirrorTop10,
  liveMode,
  relayAlive,
  askAgentLive,
  type AgentAnswer,
  type MedallionState,
  type TableResult,
} from '@/services/fabricLive';
import type { LiveScreenKind } from '@/game/liveStations';

const TITLES: Record<LiveScreenKind, string> = {
  'mirror-terminal': 'Mirror replica — SQL terminal',
  'medallion-dashboard': 'Medallion — live refinement state',
  'agent-direct': 'Data agent — gold tables (no ontology)',
  'agent-ontology': 'Data agent — ontology-grounded',
};

/** Canned content for the local sandbox (no backend at all). */
const SANDBOX_NOTE =
  'Local sandbox — this screen shows real Fabric data when the app runs against its Fabric backend.';

function Typed({ text, speed = 8 }: { text: string; speed?: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    setShown(0);
    const timer = setInterval(
      () => setShown((s) => (s >= text.length ? s : s + 3)),
      speed
    );
    return () => clearInterval(timer);
  }, [text, speed]);
  return <>{text.slice(0, shown)}</>;
}

function MirrorTerminal() {
  const [result, setResult] = useState<TableResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetchMirrorTop10().then(setResult).catch((e) => setError(String(e)));
  }, []);
  return (
    <div className="font-mono text-[11px] leading-relaxed">
      <div className="text-emerald-400">
        $ SELECT TOP 10 * FROM BlockEvents ORDER BY createdAt DESC;
      </div>
      {!result && !error && (
        <div className="mt-2 animate-pulse text-white/60">querying the OneLake replica…</div>
      )}
      {error && <div className="mt-2 text-rose-400">{error}</div>}
      {result && (
        <>
          <div className="mt-2 grid gap-x-3 overflow-x-auto">
            <table className="text-left">
              <thead>
                <tr>
                  {result.columns.map((c) => (
                    <th key={c} className="pr-3 text-sky-300">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.rows.map((r, i) => (
                  <tr key={i} className="text-white/80">
                    {r.map((v, j) => (
                      <td key={j} className="pr-3 whitespace-nowrap">
                        <Typed text={String(v).slice(0, 28)} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 text-[10px] text-purple-300">
            {result.provenance}
            {result.refreshedAt ? ` · refreshed ${result.refreshedAt}` : ''}
          </div>
        </>
      )}
    </div>
  );
}

function MedallionDashboard() {
  const [state, setState] = useState<MedallionState | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetchMedallionState().then(setState).catch((e) => setError(String(e)));
  }, []);
  const layers: Array<[string, string]> = [
    ['bronze', 'bg-amber-700'],
    ['silver', 'bg-slate-300'],
    ['gold_player_stats', 'bg-yellow-400'],
    ['gold_world_activity', 'bg-yellow-500'],
  ];
  const max = Math.max(1, ...Object.values(state?.counts ?? {}));
  return (
    <div className="text-sm">
      {!state && !error && (
        <div className="animate-pulse text-white/60">reading isle_lakehouse…</div>
      )}
      {error && <div className="text-rose-400 text-xs">{error}</div>}
      {state && (
        <>
          <div className="space-y-2">
            {layers.map(([k, color]) => (
              <div key={k} className="flex items-center gap-2">
                <div className="w-40 text-xs text-white/70">{k}</div>
                <div className="h-4 flex-1 rounded bg-white/10">
                  <div
                    className={`h-4 rounded ${color}`}
                    style={{
                      width: `${Math.max(3, ((state.counts[k] ?? 0) / max) * 100)}%`,
                    }}
                  />
                </div>
                <div className="w-16 text-right font-mono text-xs">
                  {state.counts[k] ?? 0}
                </div>
              </div>
            ))}
          </div>
          {state.topPlayers.length > 0 && (
            <div className="mt-4">
              <div className="mb-1 text-xs font-bold text-white/80">
                gold_player_stats — top builders
              </div>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-sky-300">
                    {Object.keys(state.topPlayers[0]).map((c) => (
                      <th key={c} className="pr-2">{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {state.topPlayers.map((p, i) => (
                    <tr key={i} className="text-white/80">
                      {Object.values(p).map((v, j) => (
                        <td key={j} className="pr-2">{String(v).slice(0, 24)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="mt-3 text-[10px] text-purple-300">
            {state.provenance}
            {state.refreshedAt ? ` · refreshed ${state.refreshedAt}` : ''}
          </div>
        </>
      )}
    </div>
  );
}

function AgentConsole({
  agent,
  userId,
}: {
  agent: 'gold-agent' | 'ontology-agent';
  userId: string;
}) {
  const [samples, setSamples] = useState<AgentAnswer[]>([]);
  const [directSamples, setDirectSamples] = useState<AgentAnswer[]>([]);
  const [live, setLive] = useState(false);
  const [question, setQuestion] = useState('');
  const [statusLine, setStatusLine] = useState<string | null>(null);
  const [answer, setAnswer] = useState<AgentAnswer | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    void fetchAgentSamples(agent).then(setSamples);
    // The ontology console shows the improvement side by side.
    if (agent === 'ontology-agent') {
      void fetchAgentSamples('gold-agent').then(setDirectSamples);
    }
    // Keep polling the relay heartbeat — the console upgrades to live
    // free-text the moment the workspace relay wakes up.
    let cancelled = false;
    const check = () => {
      void relayAlive().then((alive) => {
        if (!cancelled) setLive(alive);
      });
    };
    check();
    const timer = setInterval(check, 8000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [agent]);

  const ask = useCallback(
    async (q: string) => {
      if (busyRef.current || !q.trim()) return;
      busyRef.current = true;
      setAnswer(null);
      setStatusLine('sending to the relay…');
      try {
        const a = await askAgentLive(agent, q.trim(), userId, setStatusLine);
        setAnswer(a);
      } catch (e) {
        setAnswer({
          question: q,
          answer: `${e}`,
          provenance: 'relay error',
        });
      } finally {
        setStatusLine(null);
        busyRef.current = false;
      }
    },
    [agent, userId]
  );

  return (
    <div className="text-sm">
      <div className="mb-2 text-[11px] text-white/60">
        {agent === 'gold-agent'
          ? 'This agent queries the LAKEHOUSE GOLD TABLES directly.'
          : 'This agent reasons through the ISLE ONTOLOGY (business entities over gold).'}{' '}
        {live ? (
          <span className="font-semibold text-emerald-300">
            ● Relay LIVE — ask anything below.
          </span>
        ) : (
          <span className="text-amber-300/90">
            ● Waiting for the workspace relay heartbeat… free-text unlocks
            automatically. Real captured answers below.
          </span>
        )}
      </div>

      {samples.length === 0 && (
        <div className="text-xs text-white/50">
          No sample answers yet — run the showcase_refresh notebook in the
          workspace.
        </div>
      )}

      {agent === 'ontology-agent' && directSamples.length > 0 && (
        <div className="mb-3 rounded-lg bg-white/5 p-3 ring-1 ring-white/10">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-white/50">
            Before — direct on tables (no ontology)
          </div>
          <div className="text-xs font-semibold text-sky-300">
            Q: {directSamples[0].question}
          </div>
          <div className="mt-1 whitespace-pre-wrap text-xs text-white/60">
            {directSamples[0].answer}
          </div>
        </div>
      )}

      {samples.map((s, i) => (
        <div
          key={i}
          className={
            agent === 'ontology-agent'
              ? 'mb-3 rounded-lg bg-emerald-500/10 p-3 ring-1 ring-emerald-400/30'
              : 'mb-3 rounded-lg bg-white/5 p-3'
          }
        >
          {agent === 'ontology-agent' && i === 0 && (
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
              After — grounded by the isle ontology
            </div>
          )}
          <div className="text-xs font-semibold text-sky-300">Q: {s.question}</div>
          <div className="mt-1 whitespace-pre-wrap text-xs text-white/85">
            <Typed text={s.answer} speed={4} />
          </div>
          <div className="mt-1 text-[10px] text-purple-300">{s.provenance}</div>
        </div>
      ))}

      {agent === 'ontology-agent' && (
        <div className="mb-3 text-[11px] leading-relaxed text-white/60">
          Same lakehouse underneath — but the ontology models{' '}
          <em>Players, Guilds, Build Sessions and Worlds</em> plus their
          relationships (memberOf, performed, builtIn). Multi-hop questions
          like &ldquo;which guild built the most bridges&rdquo; need that
          graph — a flat gold table simply doesn&apos;t know what a guild is.
        </div>
      )}

      {live && (
        <div className="mt-3">
          <div className="flex gap-2">
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') void ask(question);
              }}
              placeholder="Ask the agent…"
              className="flex-1 rounded-lg bg-white/10 px-3 py-2 text-xs text-white outline-none ring-1 ring-white/20"
            />
            <button
              onClick={() => void ask(question)}
              className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold"
            >
              Ask
            </button>
          </div>
          {statusLine && (
            <div className="mt-2 animate-pulse text-xs text-emerald-300">
              ⚙ {statusLine}
            </div>
          )}
          {answer && (
            <div className="mt-3 rounded-lg bg-emerald-500/10 p-3 ring-1 ring-emerald-400/30">
              <div className="text-xs font-semibold text-sky-300">
                Q: {answer.question}
              </div>
              <div className="mt-1 whitespace-pre-wrap text-xs text-white/90">
                <Typed text={answer.answer} speed={4} />
              </div>
              <div className="mt-1 text-[10px] text-purple-300">
                {answer.provenance}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Fullscreen overlay for a live station screen. Esc/E closes. */
export function LiveScreenOverlay({
  kind,
  userId,
  onClose,
}: {
  kind: LiveScreenKind;
  userId: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const local = liveMode() === 'local';

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/70">
      <div className="max-h-[85vh] w-[42rem] max-w-[94vw] overflow-y-auto rounded-2xl bg-slate-950 p-6 text-white shadow-2xl ring-1 ring-emerald-400/30">
        <div className="mb-1 flex items-center justify-between">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
            Live Fabric resource
          </div>
          <button
            onClick={onClose}
            className="rounded-lg bg-white/10 px-3 py-1 text-xs hover:bg-white/20"
          >
            Close (Esc)
          </button>
        </div>
        <h2 className="mb-4 text-lg font-bold">{TITLES[kind]}</h2>
        {local ? (
          <div className="rounded-lg bg-white/5 p-4 text-sm text-white/70">
            {SANDBOX_NOTE}
          </div>
        ) : kind === 'mirror-terminal' ? (
          <MirrorTerminal />
        ) : kind === 'medallion-dashboard' ? (
          <MedallionDashboard />
        ) : (
          <AgentConsole
            agent={kind === 'agent-direct' ? 'gold-agent' : 'ontology-agent'}
            userId={userId}
          />
        )}
      </div>
    </div>
  );
}
