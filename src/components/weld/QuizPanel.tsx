import { useEffect, useState } from "react";
import { QUIZ, type Question } from "@/lib/weld/data";

const ROUND = 14;

function shuffle(list: Question[]) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const cur = a[i];
    const swap = a[j];
    if (cur && swap) {
      a[i] = swap;
      a[j] = cur;
    }
  }
  return a;
}

function deal(list: Question[]) {
  const fast = shuffle(list.filter((q) => q.fast));
  const rest = shuffle(list.filter((q) => !q.fast));
  return shuffle([...fast.slice(0, 2), ...rest]).slice(0, ROUND);
}

export function QuizPanel({ onBest }: { onBest: (score: number, total: number) => void }) {
  const [round, setRound] = useState(0);
  return <QuizRound key={round} onBest={onBest} onRetry={() => setRound((n) => n + 1)} />;
}

function QuizRound({
  onBest,
  onRetry,
}: {
  onBest: (score: number, total: number) => void;
  onRetry: () => void;
}) {
  const [order] = useState(() => deal(QUIZ));
  const [idx, setIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [left, setLeft] = useState(8);
  const q = order[idx];
  const done = idx >= order.length;

  useEffect(() => {
    if (!q?.fast || picked !== null || done) return;
    const id = window.setInterval(() => {
      setLeft((t) => (t <= 1 ? 0 : t - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [q, picked, done, idx]);

  useEffect(() => {
    if (q?.fast && left === 0 && picked === null) setPicked(-1);
  }, [left, picked, q]);

  useEffect(() => {
    if (done) onBest(score, order.length);
  }, [done, score, order.length, onBest]);

  if (!q || done) {
    const ok = score / order.length >= 0.7;
    return (
      <div className="quiz">
        <div className="quiz-card panel">
          <h2>
            Quiz concluído: {score}/{order.length}
          </h2>
          <p className={ok ? "ok" : "bad"}>
            {ok
              ? "Aprovado. O conhecimento teórico acompanha a mão na bancada."
              : "Revise gás, posição e defeitos e tente de novo."}
          </p>
          <button type="button" className="btn btn-primary" onClick={onRetry}>
            Refazer
          </button>
        </div>
      </div>
    );
  }

  const choose = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    if (i === q.a) setScore((s) => s + 1);
  };

  return (
    <div className="quiz">
      <div className="quiz-card panel">
        <p className="help">
          {q.c} · Pergunta {idx + 1}/{order.length} · Acertos {score}
          {q.fast ? <b className="bad"> · {Math.max(0, left)} s</b> : null}
        </p>
        <h2>{q.q}</h2>
        {q.o.map((option, i) => (
          <button key={option} type="button" className="btn opt" disabled={picked !== null} onClick={() => choose(i)}>
            {String.fromCharCode(65 + i)}) {option}
          </button>
        ))}
        {picked !== null ? (
          <div>
            <p className={picked === q.a ? "ok" : "bad"}>
              {picked === q.a ? "Correto. " : picked < 0 ? "Tempo esgotado. " : "Incorreto. "}
              {q.e}
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setIdx((n) => n + 1);
                setPicked(null);
                setLeft(8);
              }}
            >
              Próxima
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
