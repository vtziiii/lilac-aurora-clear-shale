export type ProcessId = "MIG/MAG" | "TIG" | "Eletrodo Revestido";
export type Position = "1G" | "2G" | "3G" | "4G" | "1F" | "2F" | "3F" | "4F";

export type Scenario = {
  mat: string;
  pos: Position;
  A: [number, number];
  V?: [number, number];
  W?: [number, number];
  G?: string[];
  t: number;
  goal: string;
};

export type Settings = {
  proc: ProcessId;
  level: number;
  pos: Position;
  amps: number;
  volts: number;
  wire: number;
  gas: string;
};

export const PROCESSES: ProcessId[] = ["MIG/MAG", "TIG", "Eletrodo Revestido"];

export const LEVELS = [
  "Módulo 1 — Fundamentos",
  "Módulo 2 — Técnicas",
  "Módulo 3 — Aplicações",
];

export const LEVEL_TIER = ["Básico", "Intermediário", "Avançado"];

export const POSITIONS: Position[] = ["1G", "2G", "3G", "4G", "1F", "2F", "3F", "4F"];

export const POS_LABEL: Record<Position, string> = {
  "1G": "Plana",
  "2G": "Horizontal",
  "3G": "Vertical",
  "4G": "Sobrecabeça",
  "1F": "Filete plano",
  "2F": "Filete horizontal",
  "3F": "Filete vertical",
  "4F": "Filete sobrecabeça",
};

export const GASES: Record<ProcessId, string[]> = {
  "MIG/MAG": ["Ar 75% + CO2 25%", "CO2 100%", "Ar 98% + CO2 2%", "Argônio 100%", "Ar 98% + O2 2%"],
  TIG: ["Argônio 100%", "Ar 75% + He 25%", "CO2 100%", "Ar 75% + CO2 25%"],
  "Eletrodo Revestido": [],
};

export const SCENARIOS: Record<ProcessId, Scenario[]> = {
  "MIG/MAG": [
    {
      mat: "Aço carbono 3 mm",
      pos: "1G",
      A: [110, 130],
      V: [17, 19],
      W: [4, 5],
      G: ["Ar 75% + CO2 25%", "CO2 100%"],
      t: 45,
      goal: "Cordão contínuo, largura uniforme e sem poros.",
    },
    {
      mat: "Aço carbono 6 mm",
      pos: "3G",
      A: [130, 160],
      V: [18, 20],
      W: [5, 6.5],
      G: ["Ar 75% + CO2 25%"],
      t: 60,
      goal: "Vertical ascendente, penetração total e respingos mínimos.",
    },
    {
      mat: "Alumínio 4 mm",
      pos: "2G",
      A: [140, 170],
      V: [20, 23],
      W: [7, 9],
      G: ["Argônio 100%"],
      t: 40,
      goal: "Cordão limpo, sem porosidade, velocidade alta e constante.",
    },
  ],
  TIG: [
    {
      mat: "Aço carbono 2 mm (CC-)",
      pos: "1G",
      A: [70, 90],
      G: ["Argônio 100%"],
      t: 60,
      goal: "Arco curto e estável, cordão estreito e regular.",
    },
    {
      mat: "Aço inox 1,5 mm (CC-)",
      pos: "2G",
      A: [45, 65],
      G: ["Argônio 100%"],
      t: 60,
      goal: "Sem oxidação excessiva e sem mordedura.",
    },
    {
      mat: "Alumínio 3 mm (CA)",
      pos: "4G",
      A: [110, 135],
      G: ["Argônio 100%", "Ar 75% + He 25%"],
      t: 70,
      goal: "Sobrecabeça: poça controlada, sem escorrimento.",
    },
  ],
  "Eletrodo Revestido": [
    {
      mat: "Aço carbono 6 mm – E6013 Ø3,25",
      pos: "1G",
      A: [100, 130],
      t: 45,
      goal: "Abrir o arco sem colar e manter o cordão contínuo.",
    },
    {
      mat: "Aço carbono 8 mm – E7018 Ø3,25",
      pos: "3G",
      A: [90, 120],
      t: 70,
      goal: "Vertical ascendente, sem inclusão de escória.",
    },
    {
      mat: "Aço carbono 10 mm – E7018 Ø4,0",
      pos: "4G",
      A: [130, 160],
      t: 70,
      goal: "Sobrecabeça: arco curtíssimo, sem escorrimento.",
    },
  ],
};

export const DRIFT: Record<Position, number> = {
  "1G": 0.25,
  "2G": 0.4,
  "3G": 0.55,
  "4G": 0.7,
  "1F": 0.32,
  "2F": 0.48,
  "3F": 0.62,
  "4F": 0.82,
};

export const WEIGHTS = [
  { tempo: 0.35, cordao: 0.35, erros: 0.15, reg: 0.15 },
  { tempo: 0.15, cordao: 0.35, erros: 0.3, reg: 0.2 },
  { tempo: 0.1, cordao: 0.3, erros: 0.25, reg: 0.35 },
] as const;

export type Question = {
  c: string;
  q: string;
  o: string[];
  a: number;
  e: string;
  fast?: boolean;
};

export const QUIZ: Question[] = [
  {
    c: "Segurança",
    q: "Qual tonalidade mínima de filtro é indicada para MIG/MAG em torno de 150 A?",
    o: ["DIN 5", "DIN 8", "DIN 11", "Óculos escuros comuns"],
    a: 2,
    e: "Para MIG/MAG entre 100 e 175 A usa-se cerca de DIN 10–11.",
  },
  {
    c: "Segurança",
    fast: true,
    q: "DECISÃO RÁPIDA: você vê fumaça saindo de um pano com óleo perto da bancada. O que fazer primeiro?",
    o: [
      "Continuar soldando",
      "Interromper o arco e afastar ou abafar o material",
      "Jogar água na máquina",
      "Chamar o supervisor depois",
    ],
    a: 1,
    e: "Interrompa o arco e elimine a fonte de ignição. Mantenha o extintor por perto.",
  },
  {
    c: "Segurança",
    fast: true,
    q: "DECISÃO RÁPIDA: o cabo-obra está com isolamento danificado. Você:",
    o: ["Isola com fita e solda", "Desliga a máquina e substitui o cabo", "Solda com luva molhada", "Ignora"],
    a: 1,
    e: "Cabos danificados trazem risco de choque. Desenergize e substitua.",
  },
  {
    c: "Processos",
    q: "Qual gás é adequado para MIG em alumínio?",
    o: ["CO2 100%", "Ar 75% + CO2 25%", "Argônio 100%", "Ar + O2 2%"],
    a: 2,
    e: "Gases ativos (CO2/O2) oxidam o alumínio. Use gás inerte: Ar ou Ar+He.",
  },
  {
    c: "Processos",
    q: "No TIG em alumínio, utiliza-se normalmente:",
    o: ["CC eletrodo negativo", "CC eletrodo positivo", "Corrente alternada (CA)", "Qualquer uma"],
    a: 2,
    e: "A CA promove a limpeza catódica da camada de óxido.",
  },
  {
    c: "Processos",
    q: "No eletrodo revestido, a proteção da poça vem de:",
    o: ["Cilindro de argônio", "Gases e escória do revestimento", "CO2 externo", "Não há proteção"],
    a: 1,
    e: "O revestimento gera gases protetores e escória.",
  },
  {
    c: "Defeitos",
    q: "Poros espalhados no cordão MIG. Causa mais provável:",
    o: ["Corrente baixa", "Falta ou contaminação do gás de proteção", "Velocidade lenta", "Chanfro grande"],
    a: 1,
    e: "Porosidade costuma indicar proteção gasosa deficiente, vento ou superfície suja.",
  },
  {
    c: "Defeitos",
    q: "Mordedura na borda do cordão. Correção:",
    o: [
      "Aumentar a corrente",
      "Reduzir a corrente e ajustar o ângulo e a velocidade",
      "Usar CO2",
      "Aumentar o arco",
    ],
    a: 1,
    e: "Mordedura vem de corrente excessiva, arco longo ou ângulo incorreto.",
  },
  {
    c: "Defeitos",
    q: "Trinca de cratera no fim do cordão. Causa:",
    o: [
      "Extinção brusca do arco sem preencher a cratera",
      "Gás excessivo",
      "Arame fino",
      "Posição 1G",
    ],
    a: 0,
    e: "Preencha a cratera ou retorne sobre o cordão antes de extinguir.",
  },
  {
    c: "Conhecimento geral",
    q: "O que significa a posição 3G?",
    o: ["Plana", "Horizontal", "Vertical", "Sobrecabeça"],
    a: 2,
    e: "1G plana, 2G horizontal, 3G vertical, 4G sobrecabeça (juntas de topo).",
  },
  {
    c: "Conhecimento geral",
    q: "No E7018, o “70” indica:",
    o: ["Diâmetro", "Resistência à tração mínima de 70 ksi", "Corrente máxima", "Posições"],
    a: 1,
    e: "Classificação AWS A5.1: 70 ksi (cerca de 480 MPa) de resistência à tração.",
  },
  {
    c: "Conhecimento geral",
    q: "Qual documento define os parâmetros qualificados de uma solda?",
    o: ["EPS/WPS", "Nota fiscal", "Manual da máquina", "Ficha de EPI"],
    a: 0,
    e: "A EPS (Especificação de Procedimento de Soldagem) define as variáveis qualificadas.",
  },
];

export const PROGRESS_KEY = "soldaProg";

export function freshSettings(proc: ProcessId = "MIG/MAG", level = 0): Settings {
  const gases = GASES[proc];
  return {
    proc,
    level,
    amps: 200,
    volts: 26,
    wire: 10,
    gas: gases.length ? gases[gases.length - 1] : "",
  };
}

export function isLocked(prog: Record<string, number>, proc: ProcessId, level: number) {
  if (level <= 0) return false;
  return (prog[proc + (level - 1)] || 0) < 70;
}

export function loadProgress(): Record<string, number> {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = JSON.parse(localStorage.getItem(PROGRESS_KEY) || "{}") as Record<string, number>;
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

export function saveProgress(prog: Record<string, number>) {
  localStorage.setItem(PROGRESS_KEY, JSON.stringify(prog));
}
