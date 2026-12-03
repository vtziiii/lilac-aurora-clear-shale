import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Flame, Lock } from "lucide-react";
import {
  GASES,
  LEVEL_TIER,
  LEVELS,
  POS_LABEL,
  POS_SHORT,
  POSITIONS,
  PROCESSES,
  QUIZ,
  SCENARIOS,
  freshSettings,
  isLocked,
  loadProgress,
  saveProgress,
  type ProcessId,
  type Settings,
} from "@/lib/weld/data";
import type { CamMode } from "@/lib/weld/frame";
import { unlockArcAudio } from "@/lib/weld/audio";
import { weldInput } from "@/lib/weld/input";
import type { WeldResult } from "@/lib/weld/score";
import { QuizPanel } from "@/components/weld/QuizPanel";

const Viewport = lazy(() => import("@/components/weld/Viewport").then((m) => ({ default: m.Viewport })));

type Phase = "setup" | "running" | "done";

export function AppShell() {
  const [tab, setTab] = useState<"sim" | "quiz">("sim");
  const [settings, setSettings] = useState<Settings>(() => freshSettings());
  const [phase, setPhase] = useState<Phase>("setup");
  const [result, setResult] = useState<WeldResult | null>(null);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [camMode, setCamMode] = useState<CamMode>("work");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setProgress(loadProgress());
    setReady(true);
  }, []);

  const scenario = SCENARIOS[settings.proc][settings.level];
  const lockedRun = phase === "running";

  const onFinish = useCallback((next: WeldResult) => {
    setResult(next);
    setPhase("done");
    setProgress((prev) => {
      const key = settings.proc + settings.level;
      const copy = { ...prev };
      if (next.total > (copy[key] || 0)) copy[key] = next.total;
      saveProgress(copy);
      return copy;
    });
  }, [settings.proc, settings.level]);

  const onBest = useCallback((score: number, total: number) => {
    const pct = Math.round((score / Math.max(1, total)) * 100);
    setProgress((prev) => {
      const copy = { ...prev, quizPct: Math.max(prev.quizPct || 0, pct) };
      saveProgress(copy);
      return copy;
    });
  }, []);

  const selectProc = (proc: ProcessId) => {
    setSettings(freshSettings(proc, 0));
    setPhase("setup");
    setResult(null);
    setCamMode("work");
  };

  const selectLevel = (level: number) => {
    if (isLocked(progress, settings.proc, level)) return;
    setSettings(freshSettings(settings.proc, level));
    setPhase("setup");
    setResult(null);
    setCamMode("work");
  };

  const best = progress[settings.proc + settings.level] || 0;

  return (
    <main className="app">
      <aside className="side">
        <header>
          <div className="brand-kicker">Oficina</div>
          <div className="flex items-center gap-2">
            <Flame className="text-amber" size={22} aria-hidden />
            <h1 className="font-display text-2xl font-semibold tracking-wide">Simulador de Soldagem</h1>
          </div>
          <p className="help">TIG, MIG/MAG e eletrodo — regule, conduza o arco e leia o cordão.</p>
        </header>

        <div className="tabs">
          <button type="button" className={tab === "sim" ? "btn on" : "btn"} onClick={() => setTab("sim")}>
            Simulador
          </button>
          <button type="button" className={tab === "quiz" ? "btn on" : "btn"} onClick={() => setTab("quiz")}>
            Quizzes
          </button>
        </div>

        {tab === "quiz" ? (
          <p className="help">
            Cada série sorteia 14 de {QUIZ.length}. Decisões rápidas têm 8 segundos. Melhor:{" "}
            {progress.quizPct || 0}%.
          </p>
        ) : (
          <>
            <section className="panel">
              <h2>Cenário</h2>
              <label className="field">
                <span>Processo</span>
                <select
                  value={settings.proc}
                  disabled={lockedRun}
                  onChange={(e) => selectProc(e.target.value as ProcessId)}
                >
                  {PROCESSES.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Módulo</span>
                <select
                  value={settings.level}
                  disabled={lockedRun}
                  onChange={(e) => selectLevel(Number(e.target.value))}
                >
                  {LEVELS.map((name, i) => {
                    const lock = isLocked(progress, settings.proc, i);
                    const hi = progress[settings.proc + i] || 0;
                    return (
                      <option key={name} value={i} disabled={lock}>
                        {name} · {LEVEL_TIER[i]}
                        {hi ? ` · melhor ${hi}` : ""}
                        {lock ? " · bloqueado" : ""}
                      </option>
                    );
                  })}
                </select>
              </label>
              {isLocked(progress, settings.proc, settings.level) ? null : scenario ? (
                <>
                  <p className="note">
                    <b>{scenario.mat}</b>
                    <br />
                    Posição {scenario.pos} · {POS_LABEL[scenario.pos]}
                    <br />
                    {scenario.goal}
                  </p>
                  <dl className="eps">
                    <div>
                      <dt>Corrente EPS</dt>
                      <dd>
                        {scenario.A[0]}–{scenario.A[1]} A
                      </dd>
                    </div>
                    {scenario.V ? (
                      <div>
                        <dt>Tensão</dt>
                        <dd>
                          {scenario.V[0]}–{scenario.V[1]} V
                        </dd>
                      </div>
                    ) : null}
                    {scenario.W ? (
                      <div>
                        <dt>Arame</dt>
                        <dd>
                          {scenario.W[0]}–{scenario.W[1]} m/min
                        </dd>
                      </div>
                    ) : null}
                    {scenario.G ? (
                      <div>
                        <dt>Gás</dt>
                        <dd>{scenario.G.join(" ou ")}</dd>
                      </div>
                    ) : (
                      <div>
                        <dt>Proteção</dt>
                        <dd>Revestimento</dd>
                      </div>
                    )}
                  </dl>
                  <p className="help">Melhor neste módulo: {best || "—"} · aprove com 70.</p>
                </>
              ) : null}
            </section>

            <section className="panel">
              <h2>Posição da peça</h2>
              <p className="help">
                Troca em qualquer momento, com ou sem arco. A nota deste módulo usa o tempo de arco em{" "}
                {scenario?.pos ?? "1G"}.
              </p>
              <div className="pos-grid">
                {POSITIONS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={settings.pos === p ? "btn on" : "btn"}
                    onClick={() => setSettings((s) => ({ ...s, pos: p }))}
                  >
                    {p}
                    <small>{POS_SHORT[p]}</small>
                  </button>
                ))}
              </div>
              {scenario ? (
                <p className={settings.pos === scenario.pos ? "ok" : "bad"}>
                  {settings.pos === scenario.pos
                    ? `Na posição da EPS (${scenario.pos} · ${POS_LABEL[scenario.pos]}).`
                    : `EPS pede ${scenario.pos}. Agora: ${settings.pos}.`}
                </p>
              ) : null}
            </section>

            <section className="panel">
              <h2>Máquina</h2>
              <div className="readouts">
                <div className="readout">
                  <b>{settings.amps}</b>
                  <small>ampère</small>
                </div>
                {scenario?.V ? (
                  <div className="readout">
                    <b>{settings.volts.toFixed(1)}</b>
                    <small>volts</small>
                  </div>
                ) : null}
                {scenario?.W ? (
                  <div className="readout">
                    <b>{settings.wire.toFixed(1)}</b>
                    <small>m/min</small>
                  </div>
                ) : null}
              </div>
              <label className="field">
                <span>
                  Corrente <b>{settings.amps} A</b>
                </span>
                <input
                  type="range"
                  min={30}
                  max={250}
                  step={1}
                  value={settings.amps}
                  disabled={lockedRun}
                  onChange={(e) => setSettings((s) => ({ ...s, amps: Number(e.target.value) }))}
                />
              </label>
              {scenario?.V ? (
                <label className="field">
                  <span>
                    Tensão <b>{settings.volts.toFixed(1)} V</b>
                  </span>
                  <input
                    type="range"
                    min={10}
                    max={30}
                    step={0.5}
                    value={settings.volts}
                    disabled={lockedRun}
                    onChange={(e) => setSettings((s) => ({ ...s, volts: Number(e.target.value) }))}
                  />
                </label>
              ) : null}
              {scenario?.W ? (
                <label className="field">
                  <span>
                    Velocidade do arame <b>{settings.wire.toFixed(1)} m/min</b>
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={12}
                    step={0.1}
                    value={settings.wire}
                    disabled={lockedRun}
                    onChange={(e) => setSettings((s) => ({ ...s, wire: Number(e.target.value) }))}
                  />
                </label>
              ) : null}
              {GASES[settings.proc].length > 0 ? (
                <label className="field">
                  <span>Gás de proteção</span>
                  <select
                    value={settings.gas}
                    disabled={lockedRun}
                    onChange={(e) => setSettings((s) => ({ ...s, gas: e.target.value }))}
                  >
                    {GASES[settings.proc].map((g) => (
                      <option key={g}>{g}</option>
                    ))}
                  </select>
                </label>
              ) : null}
              <div className="row-btns">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={lockedRun}
                  onClick={() => {
                    unlockArcAudio();
                    setResult(null);
                    setPhase("running");
                  }}
                >
                  Iniciar soldagem
                </button>
                <button
                  type="button"
                  className="btn btn-oxide"
                  disabled={!lockedRun}
                  onClick={() => {
                    weldInput.stop = true;
                  }}
                >
                  Finalizar
                </button>
              </div>
            </section>

            <section className="panel">
              <h2>Como soldar</h2>
              <p className="help">
                1. A máquina abre fora da EPS — regule corrente, tensão, arame e gás.
                <br />
                2. <b>Iniciar</b> e segure o ponteiro sobre a junta tracejada, do marcador âmbar até o fim.
                <br />
                3. <b>W</b> ou <b>Aproximar</b> encurta o arco; <b>S</b> ou <b>Afastar</b> aumenta. Um toque já move; segure para ir mais longe. Mantenha a faixa verde.
                <br />
                4. A posição (1G a 4F) pode mudar a qualquer momento. Para a nota, solde na posição da EPS.
                <br />
                5. O tempo ideal fica perto da meta — rápido demais também perde ponto. 4G e 4F puxam o arco para longe.
              </p>
              {settings.level > 0 && isLocked(progress, settings.proc, settings.level) ? (
                <p className="help">
                  <Lock size={14} /> Módulo bloqueado até 70 no anterior.
                </p>
              ) : null}
            </section>

            {result ? <ResultCard result={result} nextOpen={settings.level < 2 && result.passed} /> : null}

            <button
              type="button"
              className="linkish"
              onClick={() => {
                saveProgress({});
                setProgress({});
                setResult(null);
                setPhase("setup");
                setSettings(freshSettings(settings.proc, 0));
              }}
            >
              Zerar progresso neste navegador
            </button>
          </>
        )}
      </aside>

      <section className="stage">
        {tab === "quiz" ? (
          <QuizPanel onBest={onBest} />
        ) : ready ? (
          <Suspense fallback={<div className="viewport-loading">Preparando a bancada…</div>}>
            <Viewport
              settings={settings}
              phase={phase}
              camMode={camMode}
              onCam={setCamMode}
              onFinish={onFinish}
            />
          </Suspense>
        ) : (
          <div className="viewport-loading">Preparando a bancada…</div>
        )}
      </section>
    </main>
  );
}

function ResultCard({ result, nextOpen }: { result: WeldResult; nextOpen: boolean }) {
  const rows = [
    ["Tempo", result.tempo, result.weights.tempo, `${result.t.toFixed(1)} s / meta ${result.goal} s`],
    ["Erros", result.erros, result.weights.erros, `${result.losses} perdas · ${result.sticks} colagens · arco na faixa ${Math.round(result.arco)}%`],
    [
      "Cordão",
      result.cordao,
      result.weights.cordao,
      `contin. ${Math.round(result.cont)}% · unif. ${Math.round(result.unif)}% · alinh. ${Math.round(result.align)}%`,
    ],
    ["Regulagem", result.reg, result.weights.reg, "conferida no início do passe"],
  ] as const;

  return (
    <section className="panel">
      <div className="score-head">
        <h2>Resultado</h2>
        <b>{result.total}</b>
      </div>
      <p className={result.passed ? "ok" : "bad"}>
        {result.passed ? "Aprovado" : "Abaixo de 70 — refaça o passe"}
        {nextOpen ? " · módulo seguinte liberado" : ""}
      </p>
      {rows.map(([name, value, weight, detail]) => (
        <div key={name} className="note">
          <div className="flex justify-between gap-2">
            <span>{name}</span>
            <span>
              {Math.round(value)} <small className="text-muted">· peso {Math.round(weight * 100)}%</small>
            </span>
          </div>
          <div className="meter">
            <span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
          </div>
          <p className="help">{detail}</p>
        </div>
      ))}
      <div className="note">
        {result.regLines.map((line) => (
          <div key={line.name} className={line.ok ? "ok" : "bad"}>
            {line.name}: {line.detail}
          </div>
        ))}
      </div>
      <h2>Defeitos</h2>
      {result.notes.map((note) => (
        <p key={note.title} className="note">
          <strong className={note.good ? "ok" : undefined}>{note.title}. </strong>
          {note.text}
        </p>
      ))}
      <p className="help">
        Poros {result.pores} · respingos {result.spatter} · perdas de arco {result.losses} · colagens {result.sticks}
      </p>
    </section>
  );
}
