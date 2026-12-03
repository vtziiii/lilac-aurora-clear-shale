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

export const POS_SHORT: Record<Position, string> = {
  "1G": "Plana",
  "2G": "Horiz.",
  "3G": "Vert.",
  "4G": "Teto",
  "1F": "Fil. plano",
  "2F": "Fil. horiz.",
  "3F": "Fil. vert.",
  "4F": "Fil. teto",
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
  {
    c: "Posições",
    q: "A posição 1F é:",
    o: ["Topo plana", "Filete na posição plana", "Vertical ascendente", "Sobrecabeça em chanfro"],
    a: 1,
    e: "A letra F é filete (canto). 1F é o filete com a face para cima, na posição plana.",
  },
  {
    c: "Posições",
    q: "Qual a diferença entre 2G e 2F?",
    o: [
      "2G é topo horizontal e 2F é filete horizontal",
      "São a mesma junta",
      "2F é sobrecabeça",
      "2G só existe em alumínio",
    ],
    a: 0,
    e: "G = groove (topo/chanfro). F = fillet (filete). O número 2 é a posição horizontal.",
  },
  {
    c: "Posições",
    q: "No 3G ascendente, por que se sobe e não se desce em chapa grossa?",
    o: [
      "Para a poça não corra e a penetração fique na raiz",
      "Porque o gás só sobe",
      "Para gastar menos eletrodo",
      "A norma proíbe descer em qualquer espessura",
    ],
    a: 0,
    e: "Na subida a poça fica atrás do arco e a raiz funde. A descida é rasa e serve mais a chapa fina.",
  },
  {
    c: "Posições",
    q: "No filete 2F, o ângulo de trabalho típico é:",
    o: ["90° com as duas chapas", "Cerca de 45° na bissetriz, ajustado se as espessuras diferem", "Quase deitado na mesa", "Sempre empurrando a 10°"],
    a: 1,
    e: "O eletrodo aponta para o canto, na bissetriz. Se uma chapa é mais grossa, aponte um pouco mais para ela.",
  },
  {
    c: "Técnica",
    q: "Arco curto demais no TIG costuma:",
    o: ["Aumentar a poça sem tocar", "Contaminar o tungstênio", "Eliminar todo gás", "Gerar só porosidade"],
    a: 1,
    e: "Se o tungstênio toca a poça, ele contamina e a inclusão de W aparece no cordão.",
  },
  {
    c: "Técnica",
    q: "Stick-out longo no MIG tende a:",
    o: [
      "Pré-aquecer o arame por resistência, cair a penetração e subir o respingo",
      "Aumentar a vazão de gás automaticamente",
      "Baixar a tensão da fonte sem mudar o arco",
      "Melhorar a molhabilidade em chapa grossa",
    ],
    a: 0,
    e: "Mais arame fora do bico aumenta a resistência: o arame chega quente, o arco instável e a penetração menor. No curto-circuito, uns 10–15 mm.",
  },
  {
    c: "Processos",
    q: "No TIG de aço carbono, a polaridade usual é:",
    o: ["CC+", "CC− (eletrodo negativo)", "CA", "Pulsada obrigatória"],
    a: 1,
    e: "CC− concentra calor na peça e preserva o tungstênio. CA é o usual no alumínio, pela limpeza do óxido.",
  },
  {
    c: "Processos",
    q: "O E7018, em relação ao E6013, é:",
    o: [
      "Eletrodo de alto hidrogênio para chapa fina",
      "Baixo hidrogênio, arco curto, escória que pede limpeza",
      "Só para alumínio",
      "Um arame tubular",
    ],
    a: 1,
    e: "70 ksi, baixo hidrogênio, todas as posições. Guarde seco. O 6013 é mais fácil, mas não é baixo hidrogênio.",
  },
  {
    c: "Defeitos",
    q: "Sobreposição (overlap) na margem do cordão indica:",
    o: [
      "Falta de fusão na margem: corrente baixa ou avanço lento",
      "Gás em excesso",
      "Tungstênio afiado demais",
      "Chanfro largo demais apenas",
    ],
    a: 0,
    e: "O metal de adição deita sobre a chapa sem fundir a margem. Aumente um pouco a energia ou acelere menos.",
  },
  {
    c: "Defeitos",
    q: "Aporte térmico alto demais favorece:",
    o: ["Cordão estreito", "Grão grosseiro, distorção e ZTA larga", "Menos penetração sempre", "Sumiço da escória"],
    a: 1,
    e: "Mais joules por milímetro crescem a zona termicamente afetada e empenam a peça.",
  },
  {
    c: "Segurança",
    q: "Além do filtro, o que mais protege quem está ao lado do arco?",
    o: ["Óculos escuros comuns", "Biombo opaco à radiação UV e EPI de quem observa", "Só distância de 30 cm", "Lente incolor"],
    a: 1,
    e: "O UV queima córnea e pele (flash). Biombo e filtro na tonalidade certa. Óculos de sol não bastam.",
  },
  {
    c: "Conhecimento geral",
    q: "4F significa:",
    o: ["Topo sobrecabeça", "Filete sobrecabeça", "Filete vertical", "Topo plano"],
    a: 1,
    e: "4 = sobrecabeça. F = filete. 4G seria o topo (chanfro) sobrecabeça.",
  },
  {
    c: "Posições",
    q: "1G descreve:",
    o: [
      "Topo (chanfro) na posição plana, face da solda para cima",
      "Filete na parede",
      "Qualquer junta feita sentado",
      "Solda só de alumínio",
    ],
    a: 0,
    e: "G é groove (topo/chanfro). 1 é a posição plana. 1F é o filete plano, não o topo.",
  },
  {
    c: "Posições",
    q: "No 4G, a poça tende a:",
    o: ["Subir para a raiz", "Escorrer para baixo, na direção do soldador", "Solidificar mais rápido sempre", "Sumir por falta de gás"],
    a: 1,
    e: "Sobrecabeça: a gravidade puxa a poça. Arco curto, poça pequena e avanço constante evitam o escorrimento.",
  },
  {
    c: "Posições",
    q: "3F é:",
    o: ["Topo vertical", "Filete vertical", "Filete plano", "Topo horizontal"],
    a: 1,
    e: "F = filete. 3 = vertical. 3G seria o chanfro na vertical.",
  },
  {
    c: "Posições",
    q: "No filete 4F, a conduta mais segura da poça é:",
    o: [
      "Arco curto e poça pequena, sem encher demais o canto",
      "Tecer largo e devagar para encher de uma vez",
      "Arco longo para ver a raiz",
      "Descer rápido como em chapa fina plana",
    ],
    a: 0,
    e: "No teto o metal cai se a poça cresce. Mantenha o arco curtíssimo e deposite pouco de cada vez.",
  },
  {
    c: "Técnica",
    q: "Empurrar o cordão (forehand) no MIG de aço, em relação a puxar, em geral:",
    o: [
      "Achata o cordão e reduz a penetração",
      "Aumenta sempre a penetração na raiz",
      "Elimina a necessidade de gás",
      "Só existe no eletrodo revestido",
    ],
    a: 0,
    e: "Empurrar (tocha inclinada para a frente) molha mais e penetra menos. Puxar concentra calor e aumenta a penetração.",
  },
  {
    c: "Processos",
    q: "A transferência por curto-circuito no MIG é típica de:",
    o: [
      "Chapa fina e todas as posições, com baixo aporte",
      "Só sobrecabeça com spray",
      "Alumínio em alta corrente, arco globular",
      "Eletrodo revestido com CC−",
    ],
    a: 0,
    e: "No curto-circuito o arame toca a poça dezenas de vezes por segundo. Serve a chapa fina e fora de posição. O spray pede mais corrente e, no aço, posição plana ou horizontal.",
  },
  {
    c: "Processos",
    q: "Arame sólido de aço no MIG/MAG usa, na prática, polaridade:",
    o: ["CC− (eletrodo negativo)", "CC+ / DCEP (eletrodo positivo)", "Sempre CA", "Polaridade indiferente"],
    a: 1,
    e: "DCEP põe mais calor na peça e estabiliza o arco do arame sólido. CC− aparece em alguns tubulares autoprotegidos, não no sólido com gás.",
  },
  {
    c: "Processos",
    q: "Vazão de gás muito alta no MIG costuma:",
    o: [
      "Gerar turbulência que aspira ar e causa porosidade",
      "Eliminar todo respingo",
      "Aumentar a corrente sozinha",
      "Resfriar o tungstênio",
    ],
    a: 0,
    e: "Pouco gás não protege; gás demais turbilhona e puxa o ar para a poça. A faixa usual fica em torno de 10–18 L/min, conforme o bocal.",
  },
  {
    c: "Processos",
    q: "A mistura clássica MAG para aço carbono é:",
    o: ["Argônio 100%", "Ar 75% + CO2 25%", "Hélio 100%", "CO2 + O2 sem argônio, sempre"],
    a: 1,
    e: "C25 (75/25) é a mistura de referência em aço. CO2 100% penetra mais e respinga mais. Argônio puro é para alumínio, não para aço.",
  },
  {
    c: "Processos",
    q: "O E7018, depois de aberto, deve:",
    o: [
      "Ficar em estufa, porque umidade vira hidrogênio na poça",
      "Ser molhado para abrir o arco",
      "Ser guardado no congelador",
      "Ser usado só com argônio",
    ],
    a: 0,
    e: "Baixo hidrogênio pede eletrodo seco (estufa por volta de 100–150 °C após a abertura). Umidade aumenta o risco de trinca.",
  },
  {
    c: "Defeitos",
    q: "Inclusão de escória entre passes vem, sobretudo, de:",
    o: [
      "Não limpar a escória antes do passe seguinte",
      "Argônio em excesso no TIG",
      "Corrente baixa demais apenas no 1G",
      "Filtro DIN alto",
    ],
    a: 0,
    e: "Escória presa no primeiro passe fica ilhada no seguinte. Pique, escove e confira o canto do filete antes de reabrir o arco.",
  },
  {
    c: "Defeitos",
    q: "Abertura de raiz grande demais favorece:",
    o: [
      "Perfuração e reforço difícil de controlar",
      "Falta de penetração garantida",
      "Sumiço do gás de proteção",
      "Cordão mais estreito sempre",
    ],
    a: 0,
    e: "Junta aberta demais não sustenta a poça: fura ou escorre. Junta fechada demais deixa falta de penetração na raiz.",
  },
  {
    c: "Técnica",
    q: "Na vertical descendente, em relação à ascendente, o cordão tende a:",
    o: [
      "Ser mais raso e rápido — útil em chapa fina",
      "Penetrar mais na raiz de chapa grossa",
      "Eliminar a escória do E7018",
      "Ser obrigatório no 4G",
    ],
    a: 0,
    e: "Descer empurra a poça à frente e reduz a penetração. Em chapa grossa e em raiz estrutural, o usual é subir.",
  },
  {
    c: "Segurança",
    q: "O flash do arco (areia nos olhos horas depois) é causado por:",
    o: ["Infravermelho apenas", "Radiação ultravioleta na córnea", "Gás argônio no olho", "Faísca sólida obrigatória"],
    a: 1,
    e: "É fotoceratite: UV queima a córnea. Óculos escuros comuns não filtram o bastante. Use filtro e biombo.",
  },
  {
    c: "Segurança",
    fast: true,
    q: "DECISÃO RÁPIDA: o cilindro de argônio está sem corrente e sem capacete. Você:",
    o: [
      "Deita o cilindro para soldar mais perto",
      "Interrompe e prende o cilindro em pé, com o capacete, antes de usar",
      "Abre a válvula no máximo para testar",
      "Rola o cilindro até a junta",
    ],
    a: 1,
    e: "Cilindro sob pressão fica em pé, acorrentado, com o capacete quando não está em uso. Válvula aberta sem regulador é risco de chicote.",
  },
  {
    c: "Técnica",
    q: "No simulador, a faixa verde do arco corresponde a:",
    o: [
      "Comprimento curto o bastante para fundir sem colar nem perder o arco",
      "A maior tensão que a máquina alcança",
      "Só a posição 1G",
      "A vazão do gás em L/min",
    ],
    a: 0,
    e: "Aproximar (W) encurta; Afastar (S) aumenta. Fora da faixa o arco cola ou apaga, e a nota de erros cai.",
  },
  {
    c: "Posições",
    q: "A letra da posição AWS indica o tipo de junta. G e F são:",
    o: ["Gás e fluxo", "Chanfro (groove) e filete (fillet)", "Grande e fino", "Horizontal e vertical"],
    a: 1,
    e: "1G–4G são topos/chanfros. 1F–4F são filetes. O número é a posição: 1 plana, 2 horizontal, 3 vertical, 4 sobrecabeça.",
  },
  {
    c: "Processos",
    q: "Subir a tensão no MIG, com a mesma velocidade de arame, em geral:",
    o: [
      "Achata o arco e aumenta respingo ou corte se passar do ponto",
      "Sempre aumenta a penetração na raiz",
      "Desliga o gás",
      "Transforma o processo em TIG",
    ],
    a: 0,
    e: "Tensão comanda o comprimento do arco. Arame comanda a corrente, no modo tensão constante. Os dois precisam casar.",
  },
  {
    c: "Processos",
    q: "Tungstênio com óxido de cério ou lantânio, em aço, é usado para:",
    o: [
      "Abrir e manter o arco em CC com ponta afiada",
      "Soldar só alumínio em CA, sem ponta",
      "Substituir o gás argônio",
      "Virar metal de adição",
    ],
    a: 0,
    e: "No aço (CC−) a ponta fica afiada. No alumínio (CA) a ponta boleia. O tungstênio não deve entrar na poça.",
  },
  {
    c: "Defeitos",
    q: "Falta de fusão na margem, com o cordão ao lado do chanfro, costuma ser:",
    o: [
      "Arco fora do eixo ou energia baixa naquela margem",
      "Filtro DIN alto demais",
      "Cilindro cheio demais",
      "Eletrodo baixo hidrogênio seco",
    ],
    a: 0,
    e: "Mire no centro da junta (ou na bissetriz, no filete) e dê energia bastante para molhar as duas bordas.",
  },
  {
    c: "Segurança",
    fast: true,
    q: "DECISÃO RÁPIDA: um colega sem máscara olha o arco para “ver rápido”. Você:",
    o: [
      "Apaga o arco e manda ele usar filtro ou biombo",
      "Continua, porque um segundo não queima",
      "Empresta o óculos de sol",
      "Aumenta a corrente para ele ver melhor",
    ],
    a: 0,
    e: "O UV queima a córnea em fração de segundo (flash). Sem filtro adequado, não se olha o arco.",
  },
  {
    c: "Conhecimento geral",
    q: "Por que a nota deste módulo cai se você solda em outra posição?",
    o: [
      "A EPS qualifica uma posição; o tempo de arco fora dela não conta como o passe pedido",
      "O simulador só desenha 1G",
      "Porque 4F não existe na AWS",
      "Porque o gás muda sozinho com a posição",
    ],
    a: 0,
    e: "Dá para girar a peça quando quiser (1G a 4F). A nota usa a fração do arco na posição escrita na EPS.",
  },
  {
    c: "Técnica",
    q: "Antes de soldar alumínio, a limpeza mecânica importa porque:",
    o: [
      "A alumina funde bem mais alto que o metal e vira inclusão se não sair",
      "O alumínio não conduz calor",
      "O argônio ataca o óxido sozinho, sem arco",
      "A escova de aço carbono é a mais indicada",
    ],
    a: 0,
    e: "Óxido de alumínio funde perto de 2000 °C; o metal, perto de 660 °C. Escova de aço inox ou química, e no TIG a CA ajuda a quebrar o filme.",
  },
];

export const PROGRESS_KEY = "soldaProg";

export function freshSettings(proc: ProcessId = "MIG/MAG", level = 0): Settings {
  const gases = GASES[proc];
  return {
    proc,
    level,
    pos: SCENARIOS[proc][level]?.pos ?? "1G",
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
