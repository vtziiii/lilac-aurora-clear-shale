import { JOINT_L } from "@/lib/weld/frame";
import { DRIFT, WEIGHTS, type Position, type ProcessId, type Scenario, type Settings } from "@/lib/weld/data";

export type RegLine = { name: string; detail: string; ok: boolean };

export type RunStats = {
  t: number;
  losses: number;
  sticks: number;
  pores: number;
  spatter: number;
  filled: number;
  widths: number[];
  devSum: number;
  devN: number;
  regScore: number;
  regLines: RegLine[];
  zoneTime: number;
  weldTime: number;
  posTime: number;
  speedSum: number;
  speedN: number;
  switches: number;
  pos: Position;
};

export type Note = { title: string; text: string; good?: boolean };

export type WeldResult = {
  total: number;
  passed: boolean;
  tempo: number;
  erros: number;
  cordao: number;
  reg: number;
  cont: number;
  unif: number;
  align: number;
  arco: number;
  t: number;
  goal: number;
  losses: number;
  sticks: number;
  pores: number;
  spatter: number;
  weights: { tempo: number; cordao: number; erros: number; reg: number };
  regLines: RegLine[];
  notes: Note[];
};

export function rangeMid(r: [number, number]) {
  return (r[0] + r[1]) / 2;
}

export function regulation(scenario: Scenario, settings: Settings): { score: number; lines: RegLine[] } {
  const rows: number[] = [];
  const lines: RegLine[] = [];
  const chk = (name: string, val: number, rng: [number, number], unit: string) => {
    let sc = 100;
    if (val < rng[0] || val > rng[1]) {
      const dist = val < rng[0] ? rng[0] - val : val - rng[1];
      sc = Math.max(0, 100 - (dist / (rng[1] - rng[0])) * 60);
    }
    rows.push(sc);
    const shown = Number.isInteger(val) ? String(val) : val.toFixed(1);
    lines.push({
      name,
      ok: sc === 100,
      detail: `${shown} ${unit} · ideal ${rng[0]}–${rng[1]}`,
    });
  };

  chk("Corrente", settings.amps, scenario.A, "A");
  if (scenario.V) chk("Tensão", settings.volts, scenario.V, "V");
  if (scenario.W) chk("Arame", settings.wire, scenario.W, "m/min");
  if (scenario.G) {
    const ok = scenario.G.includes(settings.gas);
    rows.push(ok ? 100 : 0);
    lines.push({
      name: "Gás",
      ok,
      detail: ok ? settings.gas : `${settings.gas} · use ${scenario.G.join(" ou ")}`,
    });
  }

  const score = rows.reduce((a, b) => a + b, 0) / Math.max(1, rows.length);
  return { score, lines };
}

export function arcDrift(pos: Position) {
  return DRIFT[pos];
}

function band(value: number, low: number, high: number, fall: number) {
  if (value < low) return Math.max(0, 100 - (low - value) * fall);
  if (value > high) return Math.max(0, 100 - (value - high) * fall);
  return 100;
}

export function evaluate(scenario: Scenario, level: number, settings: Settings, stats: RunStats): WeldResult {
  const W = WEIGHTS[level] ?? WEIGHTS[0];
  const cont = (stats.filled / 60) * 100;
  const ratio = stats.t / Math.max(1, scenario.t);
  const clock = band(ratio, 0.68, 1.45, ratio < 0.68 ? 150 : 80);
  const ideal = JOINT_L / scenario.t;
  let pace = 75;
  if (stats.speedN >= 4 && ideal > 0) {
    pace = band(stats.speedSum / stats.speedN / ideal, 0.55, 1.65, 110);
  }
  let tempo = clock * 0.55 + pace * 0.45;
  tempo *= 0.4 + 0.6 * Math.min(1, cont / 70);

  const arco = stats.weldTime < 0.35 ? 0 : Math.max(0, Math.min(100, (stats.zoneTime / stats.weldTime) * 100));
  const defect = Math.max(
    0,
    100 - stats.losses * 12 - stats.sticks * 11 - stats.pores * 2.1 - Math.min(34, stats.spatter * 0.5),
  );
  const erros = Math.max(0, Math.min(100, defect * 0.6 + arco * 0.4));

  const n = stats.widths.length;
  const proc: ProcessId = settings.proc;
  const bandW: [number, number] =
    proc === "TIG" ? [0.0046, 0.011] : proc === "Eletrodo Revestido" ? [0.008, 0.02] : [0.0064, 0.016];
  let unif = 0;
  let fusion = n >= 5 ? 100 : 0;
  if (n >= 5) {
    const mw = stats.widths.reduce((a, b) => a + b, 0) / n;
    const sd = Math.sqrt(stats.widths.reduce((a, b) => a + (b - mw) ** 2, 0) / n);
    unif = Math.max(0, 100 - (sd / (mw || 1)) * 190);
    if (mw < bandW[0]) fusion = Math.max(0, 100 - ((bandW[0] - mw) / bandW[0]) * 120);
    else if (mw > bandW[1]) fusion = Math.max(0, 100 - ((mw - bandW[1]) / bandW[1]) * 100);
  }
  const off = stats.devN < 8 ? 0.02 : stats.devSum / stats.devN;
  const tol = scenario.pos.endsWith("F") ? 0.008 : 0.0048;
  const align = stats.devN < 8 ? 0 : Math.max(0, 100 - (off / tol) ** 1.2 * 46);
  const cordao = cont * 0.42 + unif * 0.22 + align * 0.2 + fusion * 0.16;

  const lines = stats.regLines.map((line) => ({ ...line }));
  const reg = stats.regScore;
  const posScore = stats.weldTime < 0.35 ? 0 : (stats.posTime / stats.weldTime) * 100;
  const posKnown = stats.weldTime >= 0.35;
  lines.push({
    name: "Posição",
    ok: posKnown && posScore >= 85 && stats.switches === 0,
    detail: !posKnown
      ? "arco curto demais para avaliar"
      : `${Math.round(posScore)}% do arco em ${scenario.pos}${stats.switches ? ` · ${stats.switches} troca(s) no passe` : ""}`,
  });

  let total = tempo * W.tempo + erros * W.erros + cordao * W.cordao + reg * W.reg;
  if (posKnown && posScore < 100) total *= 0.72 + 0.28 * (posScore / 100);
  if (posKnown && stats.switches > 0) total -= Math.min(6, stats.switches * 2);
  total = Math.round(Math.max(0, Math.min(100, total)));

  const fA = settings.amps / rangeMid(scenario.A);
  const notes: Note[] = [];

  if (stats.pores > 4) {
    notes.push({
      title: "Porosidade",
      text: "Gás inadequado, vazão errada, arco longo ou superfície suja. Confira o gás da EPS, encurte o arco e limpe o metal.",
    });
  }
  if (stats.spatter > 12) {
    notes.push({
      title: "Respingos excessivos",
      text: "Tensão, arame ou arco fora da faixa. No MIG, acerte a relação tensão/arame e mantenha o stick-out curto.",
    });
  }
  if (fA > 1.12) {
    notes.push({
      title: "Risco de mordedura ou perfuração",
      text: "Corrente acima da EPS. Reduza a corrente ou acelere um pouco o avanço.",
    });
  }
  if (fA < 0.88) {
    notes.push({
      title: "Falta de fusão ou penetração",
      text: "Corrente abaixo da EPS. Aumente a corrente e não corra com a tocha.",
    });
  }
  if (ratio < 0.8 && cont > 35) {
    notes.push({
      title: "Passe rápido demais",
      text: "Terminar muito antes do tempo da EPS costuma ser avanço alto: cordão estreito e fusão rasa. O tempo ideal fica perto da meta, não o mais curto.",
    });
  }
  if (ratio > 1.28 && cont > 40) {
    notes.push({
      title: "Passe lento demais",
      text: "Tocha parada demais alarga o cordão, aumenta o aporte e pode furar chapa fina.",
    });
  }
  if (fusion < 60 && n >= 5) {
    notes.push({
      title: "Largura fora do esperado",
      text: "Cordão fino demais (pouca fusão) ou largo demais (avanço lento ou arco longo). Mire numa largura contínua, sem oscilar o ritmo.",
    });
  }
  if (unif < 62 && n >= 5) {
    notes.push({
      title: "Largura irregular",
      text: "Velocidade ou altura do arco inconstante. Segure o mesmo ritmo e o mesmo ângulo ao longo da junta.",
    });
  }
  if (align < 60 && stats.devN >= 8) {
    notes.push({
      title: "Cordão fora da junta",
      text: scenario.pos.endsWith("F")
        ? "No filete, aponte para o canto (bissetriz). Um leve tecimento cabe; sair da raiz não."
        : "Mantenha o arco no eixo da junta. Desvio lateral vira falta de fusão na margem.",
    });
  }
  if (cont < 88) {
    notes.push({
      title: "Descontinuidade",
      text: "Trechos sem cordão. Percorra a junta inteira e, ao reabrir, sobreponha o reinício na cratera.",
    });
  }
  if (arco < 55 && stats.weldTime >= 0.35) {
    notes.push({
      title: "Comprimento de arco fora da faixa",
      text: "Pouco tempo na faixa verde. Aproximar (W) encurta; Afastar (S) aumenta. Um toque já move a tocha — segure para ir mais longe.",
    });
  }
  if (posKnown && posScore < 80) {
    notes.push({
      title: "Posição diferente da EPS",
      text: `Este módulo qualifica ${scenario.pos}. ${Math.round(posScore)}% do arco foi nessa posição. Pode girar a peça quando quiser; a nota acompanha o tempo real na posição pedida.`,
    });
  }
  if (stats.switches > 0) {
    notes.push({
      title: "Troca com a poça aberta",
      text: "Mudar 1G–4F no meio do cordão corta a poça. Para a nota da EPS, escolha a posição e mantenha até extinguir o arco.",
    });
  }
  if (stats.sticks) {
    notes.push({
      title: proc === "TIG" ? `Contaminação do tungstênio (${stats.sticks}×)` : `Eletrodo colado (${stats.sticks}×)`,
      text: "Tocha perto demais. Afaste antes de encostar. No TIG, tungstênio contaminado pede nova afiação.",
    });
  }
  if (stats.losses) {
    notes.push({
      title: `Perda de arco (${stats.losses}×)`,
      text: "Arco longo demais, ou a posição puxou a tocha para fora. Corrija a altura o tempo todo — 4G e 4F afastam mais.",
    });
  }
  if (cont >= 94 && unif >= 72 && fusion >= 70 && align >= 70 && stats.pores <= 2 && stats.spatter <= 6 && posScore >= 90 && n >= 5) {
    notes.push({
      title: "Excelente",
      text: "Cordão contínuo, no eixo, com ritmo e arco dentro da faixa da EPS.",
      good: true,
    });
  }
  if (notes.length === 0) {
    notes.push({
      title: "Dentro do aceitável",
      text: "Sem defeito dominante neste módulo. Ainda dá para apertar ritmo, arco e alinhamento.",
    });
  }

  return {
    total,
    passed: total >= 70,
    tempo,
    erros,
    cordao,
    reg,
    cont,
    unif,
    align,
    arco,
    t: stats.t,
    goal: scenario.t,
    losses: stats.losses,
    sticks: stats.sticks,
    pores: stats.pores,
    spatter: stats.spatter,
    weights: W,
    regLines: lines,
    notes,
  };
}
