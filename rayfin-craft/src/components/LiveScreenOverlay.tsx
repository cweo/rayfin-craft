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
      <div className="mb-3 rounded-lg bg-sky-500/10 p-3 font-sans ring-1 ring-sky-400/30">
        <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-sky-300">
          What is mirroring?
        </div>
        <div className="text-xs leading-relaxed text-white/75">
          The game writes every block event to its{' '}
          <span className="font-semibold text-white/90">
            Fabric SQL Database
          </span>{' '}
          (operational). Fabric <em>mirrors</em> those tables into OneLake as
          open Delta tables — automatically, near-real-time, zero ETL: no
          pipelines to build, no load on the source. This terminal queries
          the <span className="font-semibold text-white/90">replica</span>,
          so analytics never touch the live game database — and the same
          Delta tables feed the medallion, the semantic model and the agents
          downstream.
        </div>
      </div>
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

const CHIP_SUFFIX = ' Reply in plain text, no files.';

/** Demo questions — click one to run it LIVE against the published agent. */
const SHOWCASE_QUESTIONS = [
  'Which guild built the most bridges?',
  'Who placed the most blocks?',
  'Which region do the Pipeline Pirates operate from, and what do they build most?',
];

/** Answers remembered across console opens: question → per-mode answer. */
const answerCache = new Map<
  string,
  { direct?: AgentAnswer; ontology?: AgentAnswer }
>();

function TagChip({ mode }: { mode: 'direct' | 'ontology' }) {
  return mode === 'direct' ? (
    <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300 ring-1 ring-amber-400/40">
      without ontology
    </span>
  ) : (
    <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-400/40">
      with ontology
    </span>
  );
}

function AnswerCard({
  mode,
  answer,
  pending,
  placeholder,
}: {
  mode: 'direct' | 'ontology';
  answer?: AgentAnswer;
  pending?: string | null;
  placeholder?: string;
}) {
  return (
    <div
      className={
        mode === 'ontology'
          ? 'rounded-lg bg-emerald-500/10 p-3 ring-1 ring-emerald-400/30'
          : 'rounded-lg bg-white/5 p-3 ring-1 ring-white/10'
      }
    >
      <div className="mb-2">
        <TagChip mode={mode} />
      </div>
      {answer ? (
        <>
          <div className="whitespace-pre-wrap text-xs text-white/90">
            <Typed text={answer.answer} speed={4} />
          </div>
          <div className="mt-2 text-[10px] text-purple-300">
            {answer.provenance}
          </div>
        </>
      ) : pending ? (
        <div className="animate-pulse text-xs text-emerald-300">
          ⚙ {pending}
        </div>
      ) : (
        <div className="text-xs italic text-white/45">{placeholder}</div>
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
  const mode: 'direct' | 'ontology' =
    agent === 'gold-agent' ? 'direct' : 'ontology';
  const [directSamples, setDirectSamples] = useState<AgentAnswer[]>([]);
  const [live, setLive] = useState(false);
  const [question, setQuestion] = useState('');
  const [statusLine, setStatusLine] = useState<string | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [exchanges, setExchanges] = useState<
    Record<string, { direct?: AgentAnswer; ontology?: AgentAnswer }>
  >(() => Object.fromEntries(answerCache));
  const busyRef = useRef(false);

  useEffect(() => {
    // Snapshot answers from the direct agent — the "without ontology" side
    // of the comparison when the pillar wasn't consulted live.
    if (agent === 'ontology-agent') {
      void fetchAgentSamples('gold-agent').then(setDirectSamples);
    }
    // Keep polling the relay heartbeat — the console unlocks the moment the
    // workspace relay wakes up.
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
    async (clean: string) => {
      if (busyRef.current || !clean.trim()) return;
      busyRef.current = true;
      const q = clean.trim().replace(/\s+/g, ' ');
      setActive(q);
      setStatusLine('sending to the relay…');
      try {
        const a = await askAgentLive(
          agent,
          q + CHIP_SUFFIX,
          userId,
          setStatusLine
        );
        const entry = answerCache.get(q) ?? {};
        entry[mode] = { ...a, question: q };
        answerCache.set(q, entry);
        setExchanges(Object.fromEntries(answerCache));
      } catch (e) {
        const entry = answerCache.get(q) ?? {};
        entry[mode] = { question: q, answer: `${e}`, provenance: 'relay error' };
        answerCache.set(q, entry);
        setExchanges(Object.fromEntries(answerCache));
      } finally {
        setStatusLine(null);
        busyRef.current = false;
      }
    },
    [agent, mode, userId]
  );

  /** Snapshot fallback for the "without ontology" column. */
  const directFallback = (q: string): AgentAnswer | undefined =>
    directSamples.find((s) => s.question.startsWith(q));

  const exchange = active ? exchanges[active] : undefined;

  return (
    <div className="text-sm">
      <div className="mb-3 rounded-lg bg-sky-500/10 p-3 ring-1 ring-sky-400/30">
        <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-sky-300">
          What is a Fabric data agent?
        </div>
        <div className="text-xs leading-relaxed text-white/75">
          A <span className="font-semibold text-white/90">data agent</span> is
          a conversational AI you publish over governed Fabric data — it
          translates plain-language questions into real queries against its
          data sources and answers with live numbers, no SQL or DAX needed.
          {mode === 'direct' ? (
            <>
              {' '}
              This one is wired <em>directly</em> to the lakehouse gold
              tables: great for facts the tables hold, but it has no business
              context beyond raw columns — watch it stumble on guild
              questions.
            </>
          ) : (
            <>
              {' '}
              This one is wired to the <em>ontology</em>: it reasons over
              business entities and relationships projected on the same
              lakehouse, so multi-hop questions finally connect.
            </>
          )}
        </div>
      </div>
      <div className="mb-2 text-[11px] text-white/60">
        {mode === 'direct'
          ? 'This agent queries the LAKEHOUSE GOLD TABLES directly.'
          : 'This agent reasons through the ISLE ONTOLOGY (business entities over gold).'}{' '}
        {live ? (
          <span className="font-semibold text-emerald-300">
            ● Relay LIVE — click a question or ask your own.
          </span>
        ) : (
          <span className="text-amber-300/90">
            ● Waiting for the workspace relay heartbeat… questions unlock
            automatically.
          </span>
        )}
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        {SHOWCASE_QUESTIONS.map((q) => (
          <button
            key={q}
            disabled={!live}
            onClick={() => void ask(q)}
            className={`rounded-full px-3 py-1.5 text-left text-[11px] font-medium ring-1 transition ${
              active === q
                ? 'bg-sky-500/30 text-white ring-sky-400/60'
                : 'bg-white/5 text-sky-200 ring-white/15 hover:bg-white/10'
            } ${live ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'}`}
          >
            {q}
          </button>
        ))}
      </div>

      {active && (
        <div className="mb-3">
          <div className="mb-2 text-xs font-semibold text-sky-300">
            Q: {active}
          </div>
          {mode === 'direct' ? (
            <AnswerCard
              mode="direct"
              answer={exchange?.direct}
              pending={statusLine}
            />
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              <AnswerCard
                mode="direct"
                answer={exchange?.direct ?? directFallback(active)}
                placeholder="Not asked without the ontology yet — this is the answer you'd have gotten at the pillar before the upgrade."
              />
              <AnswerCard
                mode="ontology"
                answer={exchange?.ontology}
                pending={statusLine}
                placeholder="…"
              />
            </div>
          )}
        </div>
      )}

      {mode === 'ontology' && (
        <div className="mb-3 text-[11px] leading-relaxed text-white/60">
          Same lakehouse underneath — but the ontology models{' '}
          <em>Players, Guilds, Build Sessions and Worlds</em> plus their
          relationships (memberOf, performed, builtIn). Multi-hop questions
          like &ldquo;which guild built the most bridges&rdquo; need that
          graph — a flat gold table simply doesn&apos;t know what a guild is.
          Click the same question you tried at the pillar and compare.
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
                if (e.key === 'Enter') {
                  void ask(question);
                  setQuestion('');
                }
              }}
              placeholder="Ask the agent…"
              className="flex-1 rounded-lg bg-white/10 px-3 py-2 text-xs text-white outline-none ring-1 ring-white/20"
            />
            <button
              onClick={() => {
                void ask(question);
                setQuestion('');
              }}
              className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold"
            >
              Ask
            </button>
          </div>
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
