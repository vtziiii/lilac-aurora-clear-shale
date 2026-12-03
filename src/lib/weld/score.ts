import { DRIFT, WEIGHTS, type ProcessId, type Scenario, type Settings } from "@/lib/weld/data";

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

export function arcDrift(pos: Scenario["pos"]) {
  return DRIFT[pos];
}

export function evaluate(scenario: Scenario, level: number, settings: Settings, stats: RunStats): WeldResult {
  const W = WEIGHTS[level] ?? WEIGHTS[0];
  const tempo = stats.t <= scenario.t ? 100 : Math.max(0, 100 - ((stats.t - scenario.t) / scenario.t) * 100);
  const erros = Math.max(0, 100 - stats.losses * 12 - stats.sticks * 10 - stats.pores * 1.5 - stats.spatter * 0.3);
  const cont = (stats.filled / 60) * 100;
  const n = stats.widths.length;
  let unif = 0;
  if (n >= 5) {
    const mw = stats.widths.reduce((a, b) => a + b, 0) / n;
    const sd = Math.sqrt(stats.widths.reduce((a, b) => a + (b - mw) ** 2, 0) / n);
    unif = Math.max(0, 100 - (sd / (mw || 1)) * 250);
  }
  const align = stats.devN < 5 ? 0 : Math.max(0, 100 - (stats.devSum / stats.devN) * 8000);
  const cordao = cont * 0.45 + unif * 0.3 + align * 0.25;
  const reg = stats.regScore;
  const total = Math.round(tempo * W.tempo + erros * W.erros + cordao * W.cordao + reg * W.reg);
  const fA = settings.amps / rangeMid(scenario.A);
  const proc: ProcessId = settings.proc;
  const notes: Note[] = [];

  if (stats.pores > 5) {
    notes.push({
      title: "Porosidade",
      text: "Gás inadequado ou insuficiente, arco longo, contaminação ou corrente de ar. Verifique o gás e a vazão, encurte o arco e limpe o metal.",
    });
  }
  if (stats.spatter > 15) {
    notes.push({
      title: "Respingos excessivos",
      text: "Tensão ou velocidade do arame desreguladas, arco longo ou corrente alta. Ajuste a relação tensão/arame e mantenha o arco curto.",
    });
  }
  if (fA > 1.15) {
    notes.push({
      title: "Risco de mordedura ou perfuração",
      text: "Corrente acima do ideal. Reduza a corrente ou aumente um pouco a velocidade de avanço.",
    });
  }
  if (fA < 0.85) {
    notes.push({
      title: "Falta de fusão ou penetração",
      text: "Corrente abaixo do ideal. Aumente a corrente e reduza a velocidade.",
    });
  }
  if (unif < 60) {
    notes.push({
      title: "Largura irregular",
      text: "Velocidade de avanço inconstante. Mantenha ritmo e ângulo constantes ao longo da junta.",
    });
  }
  if (cont < 90) {
    notes.push({
      title: "Descontinuidade",
      text: "Trechos sem cordão. Sobreponha o reinício sobre a cratera anterior e percorra a junta inteira.",
    });
  }
  if (stats.sticks) {
    notes.push({
      title:
        proc === "TIG"
          ? `Contaminação do tungstênio (${stats.sticks}×)`
          : `Eletrodo colado (${stats.sticks}×)`,
      text: "Tocha perto demais. Mantenha a distância. No TIG, afie ou troque o tungstênio.",
    });
  }
  if (stats.losses) {
    notes.push({
      title: `Perda de arco (${stats.losses}×)`,
      text: "Arco longo demais. Corrija a altura o tempo todo — a posição mais difícil puxa o arco para fora.",
    });
  }
  if (cont >= 95 && unif >= 75 && stats.pores <= 2 && stats.spatter <= 5 && n >= 5) {
    notes.push({
      title: "Excelente",
      text: "Cordão liso, uniforme, alinhado à junta e sem respingos relevantes.",
      good: true,
    });
  }
  if (notes.length === 0) {
    notes.push({ title: "Sem defeitos relevantes", text: "O cordão ficou dentro do aceitável para este módulo." });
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
    t: stats.t,
    goal: scenario.t,
    losses: stats.losses,
    sticks: stats.sticks,
    pores: stats.pores,
    spatter: stats.spatter,
    weights: W,
    regLines: stats.regLines,
    notes,
  };
}
