import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import { EffectComposer, Bloom, SSAO } from "@react-three/postprocessing";
import * as THREE from "three";
import {
  POS_LABEL,
  SCENARIOS,
  type Position,
  type ProcessId,
  type Settings,
} from "@/lib/weld/data";
import { setArcSound, suspendArcAudio } from "@/lib/weld/audio";
import {
  GAP,
  JOINT_L,
  PLATE_D,
  PLATE_INSET,
  isFillet,
  placeCamera,
  TABLE_TOP,
  THICK,
  viewFamily,
  type CamMode,
  type Frame,
} from "@/lib/weld/frame";
import { makeFrame } from "@/lib/weld/frame";
import { HeatMap } from "@/lib/weld/heat";
import { arcCloser, arcFarther, weldInput } from "@/lib/weld/input";
import { arcDrift, evaluate, rangeMid, regulation, type RegLine, type WeldResult } from "@/lib/weld/score";
import { migHandle, migNeck, migNozzle, stickGrip, stickHead, tigBody, tigCup } from "@/lib/weld/torch-geo";

const MAX_BEADS = 1600;
const MAX_RINGS = 720;
const COLS = 9;
const MAX_PORES = 80;
const MAX_SPAT = 180;
const MAX_SPARKS = 120;

export type HudApi = {
  arcMarker: HTMLDivElement | null;
  arcLabel: HTMLElement | null;
  time: HTMLDivElement | null;
  speed: HTMLDivElement | null;
  cover: HTMLDivElement | null;
  status: HTMLDivElement | null;
  lens: HTMLDivElement | null;
  title: HTMLDivElement | null;
};

type Spark = {
  alive: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
};

type Run = {
  running: boolean;
  locked: boolean;
  t: number;
  arc: number;
  losses: number;
  sticks: number;
  poreN: number;
  spatN: number;
  bins: Uint8Array;
  widths: number[];
  devSum: number;
  devN: number;
  lastS: number | null;
  speed: number;
  beadN: number;
  prevBeadS: number;
  prevBeadD: number;
  born: Float32Array;
  ringN: number;
  coolN: number;
  breaks: Uint8Array;
  normTick: number;
  regScore: number;
  regLines: RegLine[];
  fail: "long" | "stick" | null;
  relight: number;
  weldTime: number;
  zoneTime: number;
  posTime: number;
  speedSum: number;
  speedN: number;
  switches: number;
  pos: Position;
  welding: boolean;
  aimS: number;
  aimD: number;
};

function makeRun(): Run {
  return {
    running: false,
    locked: false,
    t: 0,
    arc: 1,
    losses: 0,
    sticks: 0,
    poreN: 0,
    spatN: 0,
    bins: new Uint8Array(60),
    widths: [],
    devSum: 0,
    devN: 0,
    lastS: null,
    speed: 0,
    beadN: 0,
    prevBeadS: 0,
    prevBeadD: 0,
    born: new Float32Array(MAX_RINGS),
    ringN: 0,
    coolN: 0,
    breaks: new Uint8Array(MAX_RINGS),
    normTick: 0,
    regScore: 0,
    regLines: [],
    fail: null,
    relight: 0,
    weldTime: 0,
    zoneTime: 0,
    posTime: 0,
    speedSum: 0,
    speedN: 0,
    switches: 0,
    pos: "1G",
    welding: false,
    aimS: 0.02,
    aimD: 0,
  };
}

function makeLabel(text: string, sub: string) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#10140f";
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = "#e2a122";
  ctx.font = "700 48px sans-serif";
  ctx.fillText(text, 14, 62);
  ctx.fillStyle = "#8fd18f";
  ctx.font = "22px sans-serif";
  ctx.fillText(sub, 14, 100);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function profile(proc: ProcessId) {
  if (proc === "TIG") return { spacing: 0.0042, metal: 0.9, rough: 0.22, spark: 10 };
  if (proc === "Eletrodo Revestido") return { spacing: 0.0052, metal: 0.22, rough: 0.78, spark: 28 };
  return { spacing: 0.0034, metal: 0.8, rough: 0.34, spark: 18 };
}

function canvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  const tex = new THREE.CanvasTexture(c);
  if (!ctx) return tex;
  draw(ctx, w, h);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function brushedMetal(base: string, scratchAlpha: number) {
  return canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 220; i++) {
      const y = Math.random() * h;
      ctx.strokeStyle = `rgba(255,255,255,${0.015 + Math.random() * scratchAlpha})`;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y + (Math.random() - 0.5) * 3);
      ctx.stroke();
    }
    for (let i = 0; i < 50; i++) {
      ctx.fillStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.18})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 8 + Math.random() * 40, 1 + Math.random() * 2);
    }
  });
}

function cooledColor(proc: ProcessId, heat: number, dome: number, edge: number, out: THREE.Color) {
  const h = THREE.MathUtils.clamp(heat, 0, 1);
  const e = THREE.MathUtils.clamp(edge, 0, 1);
  const toe = e * e;
  if (proc === "Eletrodo Revestido") {
    if (h > 0.55) out.setRGB(0.42 + 0.55 * h, 0.16 + 0.22 * h, 0.04);
    else if (h > 0.22) out.setRGB(0.38 + h * 0.2, 0.22 + h * 0.05, 0.12);
    else out.setRGB(0.34 - toe * 0.1, 0.3 - toe * 0.08, 0.26 - toe * 0.06);
    return;
  }
  if (proc === "TIG") {
    if (h > 0.7) out.setRGB(1, 0.93, 0.72 + h * 0.2);
    else if (h > 0.38) out.setRGB(0.92, 0.62 + (1 - h) * 0.1, 0.28);
    else if (h > 0.14) out.setRGB(0.55 + h, 0.62, 0.78);
    else out.setRGB(0.78 - toe * 0.22, 0.8 - toe * 0.12, 0.84 - toe * 0.06);
    return;
  }
  if (h > 0.68) out.setRGB(1, 0.78 + h * 0.15, 0.35 + h * 0.4);
  else if (h > 0.34) out.setRGB(0.85, 0.48 + h * 0.15, 0.18);
  else if (h > 0.12) out.setRGB(0.45 + h, 0.5, 0.72 - toe * 0.1);
  else out.setRGB(0.62 - toe * 0.2, 0.66 - toe * 0.12, 0.7 - toe * 0.08);
}

type Melt = { ds: number; dd: number; skew: number; hang: number; run: number; sag: number };

function meltBias(frame: Frame, width: number, arc: number, speedRatio: number): Melt {
  const gAlong = -frame.along.y;
  const gNorm = -frame.normal.y;
  const gAcross = -frame.across.y;
  const fat = THREE.MathUtils.clamp(width / 0.009, 0.35, 2.4);
  const slow = THREE.MathUtils.clamp(1.45 - speedRatio, 0.2, 1.8);
  const hot = arc > 1.2 ? 1.35 : arc < 0.7 ? 0.72 : 1;
  const sag = Math.min(0.016, fat * slow * hot * 0.0058);
  return {
    ds: gAlong * sag * (Math.abs(gAlong) > 0.45 ? 1.05 : 0.15),
    dd: gAcross * sag * (Math.abs(gAcross) > 0.45 ? 1.2 : 0.2),
    skew: THREE.MathUtils.clamp(gAcross, -1, 1) * Math.min(1, sag / 0.0055),
    hang: Math.max(0, gNorm),
    run: Math.abs(gAlong) * Math.min(1, sag / 0.0045),
    sag,
  };
}

function paintRing(
  posAttr: THREE.BufferAttribute,
  colAttr: THREE.BufferAttribute,
  ring: number,
  s: number,
  d: number,
  w: number,
  proc: ProcessId,
  heat: number,
  color: THREE.Color,
  melt: Melt,
) {
  const crown = w * (proc === "TIG" ? 0.3 : proc === "Eletrodo Revestido" ? 0.62 : 0.44);
  const freq = proc === "TIG" ? 230 : proc === "Eletrodo Revestido" ? 52 : 108;
  const amp = proc === "TIG" ? 0.62 : proc === "Eletrodo Revestido" ? 0.34 : 0.2;
  const dime = (Math.sin(s * freq) + 0.35 * Math.sin(s * freq * 0.47 + 1.3)) * crown * amp;
  for (let c = 0; c < COLS; c++) {
    const x = (c / (COLS - 1)) * 2 - 1;
    const edge = Math.abs(x);
    const x2 = THREE.MathUtils.clamp(x - melt.skew * 0.55, -1, 1);
    const dome = Math.max(0, Math.cos(x2 * Math.PI * 0.5));
    const pile = Math.max(0, x * melt.skew);
    let y = Math.max(0.00015, dome * crown * (1 - melt.hang * 0.2) + dime * dome * dome);
    y += pile * crown * 0.7;
    y += dome * crown * melt.hang * 0.9;
    const i = ring * COLS + c;
    posAttr.setXYZ(i, s + melt.ds * 0.35, y, d + melt.dd + x * w * 0.5);
    cooledColor(proc, heat * (0.42 + 0.58 * dome), dome, edge, color);
    const shade = 0.9 + 0.1 * Math.sin(s * freq + c);
    colAttr.setXYZ(i, color.r * shade, color.g * shade, color.b * shade);
  }
}

function paintCold(colAttr: THREE.BufferAttribute, ring: number, proc: ProcessId, color: THREE.Color) {
  for (let c = 0; c < COLS; c++) {
    const x = (c / (COLS - 1)) * 2 - 1;
    const dome = Math.cos(x * Math.PI * 0.5);
    cooledColor(proc, 0.02 * dome, dome, Math.abs(x), color);
    colAttr.setXYZ(ring * COLS + c, color.r, color.g, color.b);
  }
}

function linkRibbon(index: THREE.BufferAttribute, breaks: Uint8Array, n: number) {
  const arr = index.array as Uint32Array;
  let k = 0;
  for (let r = 0; r < n - 1; r++) {
    if (breaks[r + 1]) continue;
    for (let c = 0; c < COLS - 1; c++) {
      const a = r * COLS + c;
      const b = a + COLS;
      arr[k++] = a;
      arr[k++] = b;
      arr[k++] = a + 1;
      arr[k++] = a + 1;
      arr[k++] = b;
      arr[k++] = b + 1;
    }
  }
  index.needsUpdate = true;
  return k;
}

function makeRibbon() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX_RINGS * COLS * 3), 3));
  geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(MAX_RINGS * COLS * 3), 3));
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array((MAX_RINGS - 1) * (COLS - 1) * 6), 1));
  geo.setDrawRange(0, 0);
  return geo;
}

export function WeldWorld({
  settings,
  phase,
  camMode,
  hud,
  onFinish,
}: {
  settings: Settings;
  phase: "setup" | "running" | "done";
  camMode: CamMode;
  hud: MutableRefObject<HudApi>;
  onFinish: (result: WeldResult) => void;
}) {
  const scenario = SCENARIOS[settings.proc][0];
  const frame = useMemo(() => makeFrame(settings.pos), [settings.pos]);
  const heat = useMemo(() => new HeatMap(), []);
  const glowTex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const g = c.getContext("2d");
    if (!g) return new THREE.CanvasTexture(c);
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.22, "rgba(190,225,255,0.9)");
    grd.addColorStop(0.5, "rgba(90,150,255,0.25)");
    grd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);

  const screen = useMemo(
    () => makeLabel(`${settings.amps} A`, scenario.V ? `${settings.volts.toFixed(1)} V` : "CC"),
    [settings.amps, settings.volts, scenario.V],
  );
  const gasTex = useMemo(() => {
    const label = settings.gas || "sem gás";
    return makeLabel(label.slice(0, 16), settings.proc === "Eletrodo Revestido" ? "revestido" : "gás");
  }, [settings.gas, settings.proc]);

  const joint = useRef<THREE.Group>(null);
  const torch = useRef<THREE.Group>(null);
  const beadMesh = useRef<THREE.Mesh>(null);
  const pores = useRef<THREE.InstancedMesh>(null);
  const spats = useRef<THREE.InstancedMesh>(null);
  const arcCol = useRef<THREE.Group>(null);
  const glow = useRef<THREE.Sprite>(null);
  const pool = useRef<THREE.Group>(null);
  const rod = useRef<THREE.Mesh>(null);
  const wire = useRef<THREE.Mesh>(null);
  const spot = useRef<THREE.SpotLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const amb = useRef<THREE.AmbientLight>(null);
  const arcLight = useRef<THREE.PointLight>(null);
  const bounce = useRef<THREE.PointLight>(null);
  const sparkGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX_SPARKS * 3), 3));
    g.setDrawRange(0, 0);
    return g;
  }, []);
  const cable = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(8 * 3), 3));
    return new THREE.Line(g, new THREE.LineBasicMaterial({ color: "#1c1c1c" }));
  }, []);

  const run = useRef<Run>(makeRun());
  const settingsRef = useRef(settings);
  const phaseRef = useRef(phase);
  const frameRef = useRef(frame);
  const onFinishRef = useRef(onFinish);
  settingsRef.current = settings;
  phaseRef.current = phase;
  frameRef.current = frame;
  onFinishRef.current = onFinish;

  const ndc = useRef(new THREE.Vector2(0, 0));
  const snapped = useRef(false);
  const plane = useMemo(() => new THREE.Plane(), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  const v = useMemo(
    () => ({
      hit: new THREE.Vector3(),
      rel: new THREE.Vector3(),
      pool: new THREE.Vector3(),
      tip: new THREE.Vector3(),
      aim: new THREE.Vector3(),
      want: new THREE.Vector3(),
      tgt: new THREE.Vector3(),
      dir: new THREE.Vector3(),
      axisZ: new THREE.Vector3(0, 0, 1),
      up: new THREE.Vector3(0, 1, 0),
    }),
    [],
  );
  const ribbon = useMemo(() => makeRibbon(), []);
  const poreGeo = useMemo(() => new THREE.SphereGeometry(1, 8, 6), []);
  const spatGeo = useMemo(() => new THREE.SphereGeometry(1, 6, 5), []);
  const beadMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        metalness: 0.74,
        roughness: 0.36,
        envMapIntensity: 1,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    [],
  );
  const poreMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#141210", roughness: 1, metalness: 0 }),
    [],
  );
  const spatMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#6b5344", roughness: 0.8, metalness: 0.2 }),
    [],
  );
  const arcMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
        uniforms: {
          uTime: { value: 0 },
          uProc: { value: 0 },
        },
        vertexShader: `
          varying vec2 vUv;
          uniform float uTime;
          void main() {
            vUv = uv;
            vec3 p = position;
            float jag = sin(uv.y * 46.0 + uTime * 58.0) * 0.07 + sin(uv.y * 18.0 - uTime * 33.0) * 0.045;
            p.x += jag * (uv.x - 0.5) * 2.0;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: `
          varying vec2 vUv;
          uniform float uTime;
          uniform float uProc;
          void main() {
            float x = abs(vUv.x - 0.5) * 2.0;
            float y = vUv.y;
            float jag = sin(y * 70.0 - uTime * 95.0) * 0.08;
            x = abs(x + jag * (0.5 - abs(y - 0.5)));
            float core = exp(-x * x * 48.0);
            float mid = exp(-x * x * 10.0);
            float sheath = exp(-x * x * 2.2);
            float flick = 0.72 + 0.28 * sin(uTime * 110.0 + y * 40.0);
            float n = 0.78 + 0.22 * sin(y * 90.0 - uTime * 80.0);
            float along = smoothstep(0.0, 0.04, y) * smoothstep(1.0, 0.86, y);
            vec3 mig = mix(vec3(0.05, 0.28, 1.0), vec3(0.72, 0.9, 1.0), mid);
            mig = mix(mig, vec3(1.0, 0.98, 0.95), core);
            vec3 tig = mix(vec3(0.15, 0.45, 1.0), vec3(0.85, 0.95, 1.0), mid);
            tig = mix(tig, vec3(1.0), core);
            vec3 stk = mix(vec3(0.85, 0.12, 0.0), vec3(1.0, 0.55, 0.05), mid);
            stk = mix(stk, vec3(1.0, 0.92, 0.55), core);
            float tigW = step(0.5, uProc) * (1.0 - step(1.5, uProc));
            float stkW = step(1.5, uProc);
            vec3 col = mix(mix(mig, tig, tigW), stk, stkW);
            float alpha = (sheath * 0.28 + mid * 0.55 + core) * flick * n * along;
            if (alpha < 0.04) discard;
            gl_FragColor = vec4(col * (1.15 + 2.1 * core), alpha);
          }
        `,
      }),
    [],
  );
  const poolMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
        uniforms: {
          uTime: { value: 0 },
          uProc: { value: 0 },
          uFlow: { value: new THREE.Vector2() },
          uHang: { value: 0 },
        },
        vertexShader: `
          varying vec2 vUv;
          uniform float uTime;
          uniform vec2 uFlow;
          uniform float uHang;
          void main() {
            vUv = uv;
            vec2 c = uv - 0.5 - uFlow * 0.28;
            float r = length(c) * 2.0;
            float dome = pow(clamp(1.0 - r, 0.0, 1.0), mix(1.4, 0.65, uHang));
            float conv = sin((uv.x + uFlow.x) * 26.0 + uTime * 8.5) * sin((uv.y + uFlow.y) * 22.0 - uTime * 6.4);
            vec3 p = position;
            p.xy += uFlow * dome * 0.42;
            p.z += dome * (0.38 + 0.16 * conv) * (1.0 + uHang * 1.1);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: `
          varying vec2 vUv;
          uniform float uTime;
          uniform float uProc;
          void main() {
            vec2 c = vUv - 0.5;
            float r = length(c) * 2.0;
            float ang = atan(c.y, c.x);
            float conv = 0.5 + 0.5 * sin(ang * 5.0 + uTime * 8.0) * sin(r * 22.0 - uTime * 6.0);
            float core = smoothstep(0.42, 0.0, r);
            float skin = smoothstep(1.05, 0.55, r);
            vec3 slag = vec3(0.45, 0.18, 0.05);
            vec3 org = vec3(0.95, 0.28, 0.02);
            vec3 yel = vec3(1.0, 0.72, 0.12);
            vec3 hot = vec3(1.0, 0.97, 0.82);
            vec3 col = mix(org, yel, smoothstep(0.95, 0.35, r));
            col = mix(col, hot, core * (0.75 + 0.25 * conv));
            float stk = step(1.5, uProc);
            col = mix(col, mix(slag, yel, core), stk * 0.55);
            float rim = smoothstep(0.72, 0.98, r) * (1.0 - smoothstep(0.98, 1.08, r));
            col = mix(col, vec3(0.15, 0.08, 0.05), rim * 0.65);
            float alpha = skin * (0.92 - rim * 0.25);
            if (alpha < 0.04) discard;
            gl_FragColor = vec4(col, alpha);
          }
        `,
      }),
    [],
  );
  const steelTex = useMemo(() => brushedMetal("#8a929a", 0.08), []);
  const sparks = useMemo<Spark[]>(
    () =>
      Array.from({ length: MAX_SPARKS }, () => ({
        alive: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
      })),
    [],
  );
  const sparkCursor = useRef(0);
  const liq = useRef<Melt>({ ds: 0, dd: 0, skew: 0, hang: 0, run: 0, sag: 0 });
  const dropsMesh = useRef<THREE.InstancedMesh>(null);
  const dropGeo = useMemo(() => new THREE.SphereGeometry(1, 8, 6), []);
  const dropMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#ff6a14",
        emissive: "#ff3b00",
        emissiveIntensity: 1.8,
        metalness: 0.55,
        roughness: 0.22,
        toneMapped: false,
      }),
    [],
  );
  const drops = useMemo(
    () =>
      Array.from({ length: 20 }, () => ({
        alive: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        r: 0.002,
      })),
    [],
  );
  const dropCursor = useRef(0);
  const camModeRef = useRef(camMode);
  camModeRef.current = camMode;

  const { gl } = useThree();
  useEffect(() => {
    gl.shadowMap.type = THREE.PCFShadowMap;
  }, [gl]);

  useEffect(() => () => heat.dispose(), [heat]);
  useEffect(() => {
    return () => {
      glowTex.dispose();
      sparkGeo.dispose();
      ribbon.dispose();
      poreGeo.dispose();
      spatGeo.dispose();
      beadMat.dispose();
      poreMat.dispose();
      spatMat.dispose();
      arcMat.dispose();
      poolMat.dispose();
      steelTex.dispose();
      dropGeo.dispose();
      dropMat.dispose();
      cable.geometry.dispose();
      (cable.material as THREE.Material).dispose();
    };
  }, [glowTex, sparkGeo, ribbon, poreGeo, spatGeo, beadMat, poreMat, spatMat, arcMat, poolMat, steelTex, dropGeo, dropMat, cable]);
  useEffect(() => () => screen?.dispose(), [screen]);
  useEffect(() => () => gasTex?.dispose(), [gasTex]);

  useLayoutEffect(() => {
    const g = joint.current;
    if (!g) return;
    g.matrix.makeBasis(frame.along, frame.normal, frame.across);
    g.matrix.setPosition(frame.origin);
    g.matrixWorldNeedsUpdate = true;
    snapped.current = false;
  }, [frame]);

  useLayoutEffect(() => {
    const paint = (mesh: THREE.InstancedMesh | null, n: number) => {
      if (!mesh) return;
      color.set("#9a9288");
      for (let i = 0; i < n; i++) {
        dummy.position.set(0, -1, 0);
        dummy.scale.set(0, 0, 0);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, color);
      }
      mesh.count = 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };
    paint(pores.current, MAX_PORES);
    paint(spats.current, MAX_SPAT);
    if (dropsMesh.current) dropsMesh.current.count = 0;
  }, [color, dummy, settings.proc, settings.level]);

  useEffect(() => {
    const el = gl.domElement;
    el.style.touchAction = "none";
    el.style.cursor = "crosshair";
    const move = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (!weldInput.weld && t && !el.contains(t)) return;
      const r = el.getBoundingClientRect();
      ndc.current.x = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
      ndc.current.y = -((e.clientY - r.top) / Math.max(1, r.height)) * 2 + 1;
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.(".touch-arc, .cam-bar")) return;
      weldInput.weld = true;
      move(e);
    };
    const up = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest?.(".touch-arc")) return;
      weldInput.weld = false;
    };
    const key = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      const on = e.type === "keydown";
      if (e.code === "KeyW") weldInput.keyCloser = on;
      if (e.code === "KeyS") weldInput.keyFarther = on;
    };
    const blur = () => {
      weldInput.weld = false;
      weldInput.keyCloser = false;
      weldInput.keyFarther = false;
      weldInput.btnCloser = false;
      weldInput.btnFarther = false;
    };
    const vis = () => {
      if (document.hidden) suspendArcAudio();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    window.addEventListener("blur", blur);
    document.addEventListener("visibilitychange", vis);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
      window.removeEventListener("blur", blur);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [gl]);

  useEffect(() => {
    heat.clear();
    const st = run.current;
    st.beadN = 0;
    st.ringN = 0;
    st.coolN = 0;
    st.breaks.fill(0);
    st.poreN = 0;
    st.spatN = 0;
    st.running = false;
    st.locked = false;
    ribbon.setDrawRange(0, 0);
    if (pores.current) pores.current.count = 0;
    if (spats.current) spats.current.count = 0;
  }, [heat, ribbon, settings.proc, settings.level]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const f = frameRef.current;
    const set = settingsRef.current;
    const sc = SCENARIOS[set.proc][0];
    const st = run.current;
    const phaseNow = phaseRef.current;

    placeCamera(f, camModeRef.current, v.want, v.tgt);
    if (!snapped.current) {
      state.camera.position.copy(v.want);
      snapped.current = true;
    } else {
      const k = st.welding ? 4.5 : 6;
      state.camera.position.lerp(v.want, 1 - Math.exp(-k * dt));
    }
    state.camera.lookAt(v.tgt);

    state.raycaster.setFromCamera(ndc.current, state.camera);
    plane.setFromNormalAndCoplanarPoint(f.normal, f.origin);
    const hit = state.raycaster.ray.intersectPlane(plane, v.hit);
    if (hit) {
      v.rel.copy(hit).sub(f.origin);
      st.aimS = v.rel.dot(f.along);
      st.aimD = v.rel.dot(f.across);
    }

    if (weldInput.stop) {
      weldInput.stop = false;
      if (st.running) finish(st, sc, set);
    }

    if (phaseNow === "running" && !st.running && !st.locked) begin(st, sc, set);
    if (phaseNow !== "running") {
      st.locked = false;
      st.running = false;
      st.welding = false;
    }

    const hudNow = hud.current;
    if (hudNow.title) {
      const eps = set.pos === sc.pos ? "" : ` · EPS ${sc.pos}`;
      hudNow.title.textContent = `${set.proc} · ${set.pos} ${POS_LABEL[set.pos]}${eps}`;
    }

    if (st.running) {
      st.t += dt;
      if (st.relight > 0) st.relight = Math.max(0, st.relight - dt);
      const filledPre = filledCount(st);
      if (filledPre >= 59 || st.t > sc.t * 3) {
        finish(st, sc, set);
      }
    }

    const arcDist = 0.008 + st.arc * 0.016;
    const s = st.aimS;
    const d = st.aimD;
    v.pool.copy(f.origin).addScaledVector(f.along, s).addScaledVector(f.across, d);
    v.tip.copy(v.pool).addScaledVector(f.normal, arcDist);
    if (torch.current) {
      torch.current.position.copy(v.tip);
      const lean = set.proc === "MIG/MAG" ? 0.03 : -0.032;
      v.aim.copy(v.pool).addScaledVector(f.along, lean);
      v.dir.copy(v.aim).sub(v.tip);
      if (v.dir.lengthSq() < 1e-8) v.dir.copy(f.normal).multiplyScalar(-1);
      else v.dir.normalize();
      torch.current.quaternion.setFromUnitVectors(v.axisZ, v.dir);
    }
    if (rod.current) {
      const len = Math.max(0.042, 0.09 - Math.min(0.046, st.weldTime * 0.012));
      rod.current.scale.y = len / 0.09;
      rod.current.position.z = -0.004 - len / 2;
      rod.current.visible = set.proc === "Eletrodo Revestido";
    }
    if (wire.current) {
      wire.current.visible = set.proc === "MIG/MAG" && st.welding;
      wire.current.position.z = ((st.t * (2 + set.wire)) % 0.02) - 0.01;
    }

    const inGroove = s > -0.01 && s < f.L + 0.01 && Math.abs(d) < 0.03;
    st.welding =
      st.running &&
      weldInput.weld &&
      st.relight <= 0 &&
      Math.abs(d) < 0.045 &&
      s > -0.015 &&
      s < f.L + 0.015;

    if (st.running && st.pos !== set.pos) {
      if (st.weldTime > 0.25) st.switches += 1;
      st.pos = set.pos;
    }

    const nudge = weldInput.nudge;
    weldInput.nudge = 0;
    if (nudge) st.arc += nudge;
    if (arcCloser()) st.arc -= 2.7 * dt;
    if (arcFarther()) st.arc += 2.7 * dt;
    st.arc = THREE.MathUtils.clamp(st.arc, 0.2, 2.12);

    if (st.welding) {
      st.weldTime += dt;
      if (set.pos === sc.pos) st.posTime += dt;
      if (st.arc >= 0.6 && st.arc <= 1.4) st.zoneTime += dt;
      st.arc += arcDrift(set.pos) * (Math.random() - 0.3) * dt * 2.2;
      if (st.arc > 2.2) {
        st.losses += 1;
        st.arc = 1;
        st.relight = 0.55;
        st.fail = "long";
        st.welding = false;
      } else if (st.arc < 0.15) {
        st.sticks += 1;
        st.arc = 1;
        st.relight = 0.7;
        st.fail = "stick";
        st.welding = false;
      }
    } else {
      st.arc = THREE.MathUtils.clamp(st.arc, 0.15, 2.25);
    }

    if (st.welding) {
      const v0 = f.L / sc.t;
      if (st.lastS !== null) {
        const inst = Math.abs(s - st.lastS) / dt;
        const a = 1 - Math.exp(-12 * dt);
        st.speed = st.speed * (1 - a) + inst * a;
      }
      st.lastS = s;
      const fA = set.amps / rangeMid(sc.A);
      const sp = Math.max(st.speed, 0.001);
      const shape = Math.sqrt(Math.min(2.5, Math.max(0.4, v0 / sp)));
      let w = 0.0082 * Math.pow(fA, 0.8) * shape * (0.8 + 0.25 * st.arc);
      if (set.proc === "TIG") w *= 0.72;
      if (set.proc === "Eletrodo Revestido") w *= 1.22;

      const speedRatio = st.speed / Math.max(0.001, v0);
      const melt = meltBias(f, w, st.arc, speedRatio);
      liq.current = melt;

      if (s >= 0 && s <= f.L && Math.abs(d) < w + 0.004) {
        const bi = Math.min(59, Math.max(0, Math.floor((s / f.L) * 60)));
        st.bins[bi] = 1;
      }
      st.devSum += Math.abs(d);
      st.devN += 1;

      const dist = Math.hypot(s - st.prevBeadS, d - st.prevBeadD);
      const prof = profile(set.proc);
      if ((st.ringN === 0 || dist >= prof.spacing) && st.ringN < MAX_RINGS) {
        const posAttr = ribbon.getAttribute("position") as THREE.BufferAttribute;
        const colAttr = ribbon.getAttribute("color") as THREE.BufferAttribute;
        const index = ribbon.getIndex();
        if (index && st.ringN > 0 && dist > prof.spacing * 4) st.breaks[st.ringN] = 1;
        paintRing(posAttr, colAttr, st.ringN, s, d, w, set.proc, 1, color, melt);
        st.born[st.ringN] = st.t;
        st.ringN += 1;
        st.beadN = st.ringN;
        st.prevBeadS = s;
        st.prevBeadD = d;
        st.widths.push(w);
        if (st.speed > 0.002 && st.speed < v0 * 8) {
          st.speedSum += st.speed;
          st.speedN += 1;
        }
        posAttr.needsUpdate = true;
        colAttr.needsUpdate = true;
        if (index) ribbon.setDrawRange(0, linkRibbon(index, st.breaks, st.ringN));
        st.normTick += 1;
        if (st.normTick % 2 === 0) ribbon.computeVertexNormals();
        heat.stamp(s + melt.ds * 0.45, d + melt.dd, f.L, set.proc === "TIG" ? 0.55 : 0.8);
      }

      let pp = 0;
      if (sc.G && !sc.G.includes(set.gas)) pp += 0.12;
      if (st.arc > 1.5) pp += 0.07;
      if (st.speed > 1.8 * v0) pp += 0.04;
      if (Math.random() < pp * dt * 10 && st.poreN < MAX_PORES && pores.current) {
        dummy.position.set(s + (Math.random() - 0.5) * w, 0.0022, d + (Math.random() - 0.5) * w);
        dummy.scale.setScalar(0.0018 + Math.random() * 0.0014);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        pores.current.setMatrixAt(st.poreN, dummy.matrix);
        color.set("#141210");
        pores.current.setColorAt(st.poreN, color);
        st.poreN += 1;
        pores.current.count = st.poreN;
        pores.current.instanceMatrix.needsUpdate = true;
        if (pores.current.instanceColor) pores.current.instanceColor.needsUpdate = true;
      }

      let sp2 = 0;
      if (sc.V) {
        const midV = rangeMid(sc.V);
        const half = (sc.V[1] - sc.V[0]) / 2;
        sp2 += Math.max(0, Math.abs(set.volts - midV) - half) * 0.08;
      }
      if (sc.W) {
        const midW = rangeMid(sc.W);
        const half = (sc.W[1] - sc.W[0]) / 2;
        sp2 += Math.max(0, Math.abs(set.wire - midW) - half) * 0.06;
      }
      if (st.arc > 1.4) sp2 += 0.15;
      if (fA > 1.2 && set.proc !== "TIG") sp2 += 0.1;
      if (Math.random() < sp2 * dt * 25 && st.spatN < MAX_SPAT && spats.current) {
        const ang = Math.random() * Math.PI * 2;
        const rad = w + Math.random() * 0.02;
        dummy.position.set(s + Math.cos(ang) * rad, 0.002, d + Math.sin(ang) * rad);
        dummy.scale.setScalar(0.0014 + Math.random() * 0.0018);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        spats.current.setMatrixAt(st.spatN, dummy.matrix);
        color.set("#6b5344");
        spats.current.setColorAt(st.spatN, color);
        st.spatN += 1;
        spats.current.count = st.spatN;
        spats.current.instanceMatrix.needsUpdate = true;
        if (spats.current.instanceColor) spats.current.instanceColor.needsUpdate = true;
      }

      if (Math.random() < dt * profile(set.proc).spark) {
        const spk = sparks[sparkCursor.current];
        sparkCursor.current = (sparkCursor.current + 1) % sparks.length;
        spk.alive = true;
        spk.life = 0.18 + Math.random() * 0.35;
        spk.x = v.pool.x;
        spk.y = v.pool.y;
        spk.z = v.pool.z;
        const spd = 0.35 + Math.random() * 1.4;
        spk.vx = (Math.random() - 0.5) * spd + f.normal.x * 0.45;
        spk.vy = (Math.random() - 0.15) * spd + f.normal.y * 0.45;
        spk.vz = (Math.random() - 0.5) * spd + f.normal.z * 0.45;
      }

      if (
        joint.current &&
        melt.hang > 0.45 &&
        (melt.sag > 0.005 || st.arc > 1.15 || st.speed < v0 * 0.7) &&
        Math.random() < dt * (10 + melt.hang * 22)
      ) {
        joint.current.updateMatrixWorld(true);
        v.hit.set(s + melt.ds, 0.006 + melt.hang * 0.008, d + melt.dd);
        joint.current.localToWorld(v.hit);
        const drop = drops[dropCursor.current];
        if (drop) {
          dropCursor.current = (dropCursor.current + 1) % drops.length;
          drop.alive = true;
          drop.life = 0.55 + Math.random() * 0.45;
          drop.r = 0.0015 + Math.random() * 0.0024;
          drop.x = v.hit.x;
          drop.y = v.hit.y;
          drop.z = v.hit.z;
          drop.vx = (Math.random() - 0.5) * 0.22;
          drop.vy = -0.15 - Math.random() * 0.35;
          drop.vz = (Math.random() - 0.5) * 0.22;
        }
      }
    } else if (st.running) {
      st.lastS = null;
    }

    if (st.ringN > 0) {
      const colAttr = ribbon.getAttribute("color") as THREE.BufferAttribute;
      while (st.coolN < st.ringN && st.t - st.born[st.coolN] > 6.5) {
        paintCold(colAttr, st.coolN, set.proc, color);
        st.coolN += 1;
      }
      for (let r = st.coolN; r < st.ringN; r++) {
        const heat = Math.exp(-(st.t - st.born[r]) / 2.55);
        for (let c = 0; c < COLS; c++) {
          const x = (c / (COLS - 1)) * 2 - 1;
          const dome = Math.cos(x * Math.PI * 0.5);
          cooledColor(set.proc, heat * (0.45 + 0.55 * dome), dome, Math.abs(x), color);
          colAttr.setXYZ(r * COLS + c, color.r, color.g, color.b);
        }
      }
      colAttr.needsUpdate = true;
    }

    let drawn = 0;
    const arr = sparkGeo.attributes.position as THREE.BufferAttribute;
    for (const spk of sparks) {
      if (!spk.alive) continue;
      spk.life -= dt;
      if (spk.life <= 0) {
        spk.alive = false;
        continue;
      }
      spk.vy -= 9.8 * dt;
      spk.x += spk.vx * dt;
      spk.y += spk.vy * dt;
      spk.z += spk.vz * dt;
      arr.setXYZ(drawn, spk.x, spk.y, spk.z);
      drawn += 1;
    }
    sparkGeo.setDrawRange(0, drawn);
    arr.needsUpdate = true;

    if (dropsMesh.current) {
      let n = 0;
      for (const drop of drops) {
        if (!drop.alive) continue;
        drop.life -= dt;
        drop.vy -= 9.8 * dt;
        drop.x += drop.vx * dt;
        drop.y += drop.vy * dt;
        drop.z += drop.vz * dt;
        if (drop.life <= 0 || drop.y < 0.05) {
          drop.alive = false;
          continue;
        }
        dummy.position.set(drop.x, drop.y, drop.z);
        dummy.scale.set(drop.r, drop.r * (1.15 + Math.min(1.4, Math.abs(drop.vy) * 0.15)), drop.r);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        dropsMesh.current.setMatrixAt(n, dummy.matrix);
        n += 1;
      }
      dropsMesh.current.count = n;
      dropsMesh.current.instanceMatrix.needsUpdate = true;
    }

    const weldingVis = st.welding;
    if (arcCol.current) {
      arcCol.current.visible = weldingVis;
      if (weldingVis) {
        v.dir.copy(v.pool).sub(v.tip);
        const len = Math.max(0.004, v.dir.length());
        v.dir.multiplyScalar(1 / len);
        const radius = set.proc === "TIG" ? 0.0034 : set.proc === "Eletrodo Revestido" ? 0.0115 : 0.0086;
        arcCol.current.position.copy(v.tip).lerp(v.pool, 0.5);
        arcCol.current.quaternion.setFromUnitVectors(v.up, v.dir);
        const flick = 0.86 + Math.random() * 0.3;
        arcCol.current.scale.set(radius * 2.8 * flick, len, radius * 2.8 * flick);
        arcMat.uniforms.uTime.value = state.clock.elapsedTime;
        arcMat.uniforms.uProc.value = set.proc === "TIG" ? 1 : set.proc === "Eletrodo Revestido" ? 2 : 0;
      }
    }
    if (glow.current) {
      glow.current.visible = weldingVis;
      glow.current.position.copy(v.pool).addScaledVector(f.normal, 0.004);
      const flick = (set.proc === "TIG" ? 0.045 : set.proc === "Eletrodo Revestido" ? 0.11 : 0.078) + Math.random() * 0.018;
      glow.current.scale.setScalar(weldingVis ? flick : 0.001);
    }
    if (pool.current) {
      const melt = liq.current;
      pool.current.visible = weldingVis;
      pool.current.position.set(s + melt.ds, 0.0032 + melt.hang * 0.005, d + melt.dd);
      const pw = (set.proc === "TIG" ? 0.0064 : 0.0112) + st.arc * 0.0022;
      const pl = pw * (1.15 + Math.min(0.55, st.speed * 0.35));
      const boil = 1 + Math.sin(state.clock.elapsedTime * 16) * 0.05;
      pool.current.scale.set(pl * (1 + Math.min(0.8, Math.abs(melt.ds) * 40)) * boil, 0.0052 * (1 + melt.hang * 1.7), pw * (1 + Math.min(0.9, Math.abs(melt.dd) * 46)));
      pool.current.rotation.set(
        THREE.MathUtils.clamp(melt.dd * 48, -0.75, 0.75),
        0,
        THREE.MathUtils.clamp(-melt.ds * 48, -0.65, 0.65),
      );
      poolMat.uniforms.uTime.value = state.clock.elapsedTime;
      poolMat.uniforms.uProc.value = set.proc === "TIG" ? 1 : set.proc === "Eletrodo Revestido" ? 2 : 0;
      const flow = poolMat.uniforms.uFlow.value as THREE.Vector2;
      flow.set(THREE.MathUtils.clamp(melt.ds * 70, -1, 1), THREE.MathUtils.clamp(-melt.dd * 70, -1, 1));
      poolMat.uniforms.uHang.value = melt.hang;
    }
    if (arcLight.current) {
      arcLight.current.position.copy(v.pool);
      const hot = set.proc === "Eletrodo Revestido" ? 6.2 : set.proc === "TIG" ? 3.4 : 4.8;
      arcLight.current.intensity = weldingVis ? hot + Math.random() * 1.8 : 0;
      arcLight.current.color.set(set.proc === "Eletrodo Revestido" ? "#ffb15a" : "#d7ecff");
    }
    if (bounce.current) {
      bounce.current.position.copy(v.pool).addScaledVector(f.normal, 0.04);
      bounce.current.color.set(set.proc === "Eletrodo Revestido" ? "#ff7a32" : "#b7d6ff");
      bounce.current.intensity = weldingVis ? (set.proc === "Eletrodo Revestido" ? 2.1 : 1.15) : 0;
    }

    const dim = weldingVis ? 0.62 : 1;
    if (spot.current) spot.current.intensity = 64 * dim;
    if (hemi.current) hemi.current.intensity = 0.16 * dim;
    if (amb.current) amb.current.intensity = 0.05 * dim;
    gl.toneMappingExposure = weldingVis ? 0.78 : 1.05;

    const outlet = v.aim.set(-1.05, 0.55, 0.35);
    if (torch.current) {
      torch.current.updateMatrixWorld(true);
      const grip =
        set.proc === "TIG"
          ? v.want.set(0, 0.15, -0.074)
          : set.proc === "MIG/MAG"
            ? v.want.set(0, 0.158, -0.016)
            : v.want.set(0, -0.078, -0.02);
      v.hit.copy(grip);
      torch.current.localToWorld(v.hit);
    } else {
      v.hit.copy(v.tip);
    }
    const posAttr = cable.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < 8; i++) {
      const t = i / 7;
      const sag = Math.sin(Math.PI * t) * 0.18;
      posAttr.setXYZ(
        i,
        outlet.x + (v.hit.x - outlet.x) * t,
        outlet.y + (v.hit.y - outlet.y) * t - sag,
        outlet.z + (v.hit.z - outlet.z) * t,
      );
    }
    posAttr.needsUpdate = true;
    cable.geometry.computeBoundingSphere();

    heat.tick(dt);
    setArcSound(weldingVis, set.proc, set.amps);

    const arcMm = st.arc * 4;
    if (hudNow.arcMarker) hudNow.arcMarker.style.bottom = `${(st.arc / 2.4) * 100}%`;
    if (hudNow.arcLabel) hudNow.arcLabel.textContent = `${arcMm.toFixed(1)} mm`;
    if (st.running) {
      const v0 = f.L / sc.t;
      const ratio = st.speed / v0;
      const pace = st.devN < 3 ? "—" : ratio < 0.7 ? "LENTA" : ratio > 1.4 ? "RÁPIDA" : "IDEAL";
      if (hudNow.time) hudNow.time.textContent = `Tempo ${st.t.toFixed(1)} s / ${sc.t} s`;
      if (hudNow.speed) hudNow.speed.textContent = `Avanço ${pace}`;
      if (hudNow.cover) hudNow.cover.textContent = `Cobertura ${Math.round((filledCount(st) / 60) * 100)}%`;
      if (hudNow.status) {
        hudNow.status.textContent =
          st.relight > 0
            ? st.fail === "stick"
              ? set.proc === "TIG"
                ? "Tungstênio encostou — reabrindo"
                : "Eletrodo colou — reabrindo"
              : "Arco perdido — aproxime a tocha"
            : st.welding
              ? liq.current.hang > 0.5 && liq.current.sag > 0.005
                ? "Soldando · poça pingando"
                : liq.current.run > 0.45
                  ? "Soldando · poça escorrendo"
                  : Math.abs(liq.current.skew) > 0.4
                    ? "Soldando · poça na borda de baixo"
                    : "Soldando"
              : inGroove
                ? "Na junta — segure para soldar"
                : "Fora da junta";
      }
    } else if (hudNow.time) {
      if (hudNow.time) hudNow.time.textContent = `Meta ${sc.t} s`;
      if (hudNow.speed) hudNow.speed.textContent = "Avanço —";
      if (hudNow.cover) hudNow.cover.textContent = "Cobertura 0%";
      if (hudNow.status) hudNow.status.textContent = "Regule a máquina e inicie";
    }
    hudNow.lens?.classList.toggle("on", weldingVis);

    const probe = window as Window & {
      __weld?: { s: number; d: number; welding: boolean; beads: number; cover: number; running: boolean; arc: number };
    };
    probe.__weld = {
      s: st.aimS,
      d: st.aimD,
      welding: st.welding,
      beads: st.beadN,
      cover: filledCount(st),
      running: st.running,
      arc: st.arc,
    };

    const matBeads = beadMat;
    matBeads.metalness = profile(set.proc).metal;
    matBeads.roughness = profile(set.proc).rough;
  });

  function begin(st: Run, sc: (typeof SCENARIOS)[ProcessId][number], set: Settings) {
    const reg = regulation(sc, set);
    st.running = true;
    st.locked = false;
    st.t = 0;
    st.losses = 0;
    st.sticks = 0;
    st.poreN = 0;
    st.spatN = 0;
    st.bins.fill(0);
    st.widths = [];
    st.devSum = 0;
    st.devN = 0;
    st.lastS = null;
    st.speed = 0;
    st.beadN = 0;
    st.ringN = 0;
    st.coolN = 0;
    st.breaks.fill(0);
    st.prevBeadS = st.aimS;
    st.prevBeadD = st.aimD;
    st.regScore = reg.score;
    st.regLines = reg.lines;
    st.fail = null;
    st.relight = 0;
    st.weldTime = 0;
    st.zoneTime = 0;
    st.posTime = 0;
    st.speedSum = 0;
    st.speedN = 0;
    st.switches = 0;
    st.pos = set.pos;
    st.welding = false;
    liq.current = { ds: 0, dd: 0, skew: 0, hang: 0, run: 0, sag: 0 };
    for (const drop of drops) drop.alive = false;
    ribbon.setDrawRange(0, 0);
    if (pores.current) pores.current.count = 0;
    if (spats.current) spats.current.count = 0;
    heat.clear();
    for (const spk of sparks) spk.alive = false;
  }

  function finish(st: Run, sc: (typeof SCENARIOS)[ProcessId][number], set: Settings) {
    if (!st.running) return;
    st.running = false;
    st.locked = true;
    st.welding = false;
    if (st.ringN > 1) ribbon.computeVertexNormals();
    let filled = 0;
    for (let i = 0; i < st.bins.length; i++) filled += st.bins[i];
    const result = evaluate(sc, 0, set, {
      t: st.t,
      losses: st.losses,
      sticks: st.sticks,
      pores: st.poreN,
      spatter: st.spatN,
      filled,
      widths: st.widths,
      devSum: st.devSum,
      devN: st.devN,
      regScore: st.regScore,
      regLines: st.regLines,
      zoneTime: st.zoneTime,
      weldTime: st.weldTime,
      posTime: st.posTime,
      speedSum: st.speedSum,
      speedN: st.speedN,
      switches: st.switches,
      pos: st.pos,
    });
    onFinishRef.current(result);
  }

  const plateW = JOINT_L + PLATE_INSET * 2;
  const zNeg = -(GAP / 2 + PLATE_D / 2);
  const zPos = GAP / 2 + PLATE_D / 2;

  return (
    <>
      <color attach="background" args={["#12161a"]} />
      <fog attach="fog" args={["#12161a", 5.5, 13]} />
      <ambientLight ref={amb} intensity={0.05} />
      <hemisphereLight ref={hemi} args={["#c9d4e0", "#3a342c", 0.16]} />
      <spotLight
        ref={spot}
        position={[0.4, 2.6, 1.1]}
        angle={0.7}
        penumbra={0.75}
        intensity={64}
        color={"#fff6e8"}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-bias={-0.0004}
      />
      <pointLight position={[-1.4, 1.7, -0.6]} intensity={6} color={"#ffd7a8"} distance={4.5} decay={2} />
      <pointLight ref={arcLight} color={"#d7ecff"} intensity={0} distance={1.3} decay={2} />
      <pointLight ref={bounce} color={"#ffb27a"} intensity={0} distance={0.55} decay={2} />
      <ShopProbe />

      <Shop pos={settings.pos} screen={screen} gasTex={gasTex} />

      <group ref={joint} matrixAutoUpdate={false}>
        {isFillet(settings.pos) ? (
          <>
            <mesh position={[JOINT_L / 2, -0.025, -0.025]} rotation={[Math.PI / 4, 0, 0]} castShadow receiveShadow>
              <boxGeometry args={[plateW, 0.012, 0.07]} />
              <meshStandardMaterial map={steelTex} color={"#d5dbe2"} metalness={0.82} roughness={0.4} />
            </mesh>
            <mesh position={[JOINT_L / 2, -0.025, 0.025]} rotation={[-Math.PI / 4, 0, 0]} castShadow receiveShadow>
              <boxGeometry args={[plateW, 0.012, 0.07]} />
              <meshStandardMaterial map={steelTex} color={"#c5ccd3"} metalness={0.82} roughness={0.4} />
            </mesh>
          </>
        ) : (
          <>
            <mesh position={[JOINT_L / 2, -THICK / 2, zNeg]} castShadow receiveShadow>
              <boxGeometry args={[plateW, THICK, PLATE_D]} />
              <meshStandardMaterial map={steelTex} color={"#d7dee4"} metalness={0.84} roughness={0.38} />
            </mesh>
            <mesh position={[JOINT_L / 2, -THICK / 2, zPos]} castShadow receiveShadow>
              <boxGeometry args={[plateW, THICK, PLATE_D]} />
              <meshStandardMaterial map={steelTex} color={"#c9d0d6"} metalness={0.84} roughness={0.38} />
            </mesh>
          </>
        )}
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[JOINT_L / 2, isFillet(settings.pos) ? 0.01 : 0.0022, 0]}
          receiveShadow
        >
          <planeGeometry args={[plateW, 0.12]} />
          <meshStandardMaterial map={heat.tex} metalness={0.55} roughness={0.45} color={"#ffffff"} transparent opacity={0.85} />
        </mesh>
        <Line
          points={[
            [0, 0.0045, 0],
            [JOINT_L, 0.0045, 0],
          ]}
          color={"#f3efe6"}
          dashed
          dashSize={0.012}
          gapSize={0.008}
          lineWidth={1}
        />
        <mesh position={[0.01, 0.012, 0]} rotation={[0, 0, -Math.PI / 2]}>
          <coneGeometry args={[0.008, 0.02, 8]} />
          <meshStandardMaterial color={"#e2a122"} emissive={"#e2a122"} emissiveIntensity={0.35} />
        </mesh>
        <mesh position={[-0.015, 0.01, 0.055]}>
          <boxGeometry args={[0.028, 0.012, 0.02]} />
          <meshStandardMaterial color={"#c45c32"} metalness={0.55} roughness={0.4} />
        </mesh>
        <mesh position={[JOINT_L + 0.01, 0.01, -0.055]}>
          <boxGeometry args={[0.028, 0.012, 0.02]} />
          <meshStandardMaterial color={"#c45c32"} metalness={0.55} roughness={0.4} />
        </mesh>
        <mesh ref={beadMesh} geometry={ribbon} material={beadMat} frustumCulled={false} castShadow />
        <instancedMesh ref={pores} args={[poreGeo, poreMat, MAX_PORES]} frustumCulled={false} />
        <instancedMesh ref={spats} args={[spatGeo, spatMat, MAX_SPAT]} frustumCulled={false} />
        <group ref={pool} visible={false}>
          <mesh scale={[1, 0.38, 1]} position={[0, 0.05, 0]}>
            <sphereGeometry args={[1, 32, 18]} />
            <meshStandardMaterial
              color={"#ff6a12"}
              emissive={"#ff3c00"}
              emissiveIntensity={2.8}
              roughness={0.16}
              metalness={0.72}
              toneMapped={false}
            />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.22, 0]}>
            <circleGeometry args={[1.05, 40]} />
            <primitive object={poolMat} attach="material" />
          </mesh>
        </group>
      </group>

      <group ref={torch}>
        <TorchModel proc={settings.proc} rod={rod} wire={wire} />
      </group>
      <group ref={arcCol} visible={false} frustumCulled={false}>
        {[0, Math.PI / 3, (Math.PI * 2) / 3].map((rot) => (
          <mesh key={rot} rotation={[0, rot, 0]} frustumCulled={false}>
            <planeGeometry args={[1, 1, 1, 10]} />
            <primitive object={arcMat} attach="material" />
          </mesh>
        ))}
      </group>
      <sprite ref={glow} visible={false}>
        <spriteMaterial
          map={glowTex}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </sprite>
      <points geometry={sparkGeo} frustumCulled={false}>
        <pointsMaterial color={"#ffb15a"} size={0.012} toneMapped={false} transparent depthWrite={false} />
      </points>
      <instancedMesh ref={dropsMesh} args={[dropGeo, dropMat, 20]} frustumCulled={false} />
      <primitive object={cable} />

      <EffectComposer multisampling={0} enableNormalPass>
        <SSAO
          intensity={1.6}
          radius={18}
          luminanceInfluence={0.55}
          bias={0.04}
          samples={11}
          resolutionScale={0.6}
        />
        <Bloom luminanceThreshold={0.82} mipmapBlur intensity={0.72} />
      </EffectComposer>
    </>
  );
}

function ShopProbe() {
  const { gl, scene } = useThree();
  useLayoutEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new THREE.Scene();
    const geos: THREE.BufferGeometry[] = [];
    const mats: THREE.Material[] = [];
    const add = (mesh: THREE.Mesh) => {
      geos.push(mesh.geometry);
      const material = mesh.material;
      if (Array.isArray(material)) mats.push(...material);
      else mats.push(material);
      room.add(mesh);
    };
    const shell = new THREE.Mesh(
      new THREE.BoxGeometry(8, 4.2, 8),
      new THREE.MeshStandardMaterial({ color: "#2c333a", roughness: 0.92, metalness: 0.08, side: THREE.BackSide }),
    );
    shell.position.y = 1.7;
    add(shell);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 8),
      new THREE.MeshStandardMaterial({ color: "#4a525a", roughness: 0.42, metalness: 0.55 }),
    );
    floor.rotation.x = -Math.PI / 2;
    add(floor);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.7), new THREE.MeshBasicMaterial({ color: "#ffc48a" }));
    win.position.set(2.1, 2.3, -3.95);
    add(win);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 0.18), new THREE.MeshBasicMaterial({ color: "#fff6e4" }));
    lamp.position.set(0.1, 3.5, 0.3);
    add(lamp);
    room.add(new THREE.AmbientLight("#9aa7b2", 0.35));
    const key = new THREE.PointLight("#fff3df", 12, 12, 2);
    key.position.set(0.2, 3.4, 0.4);
    room.add(key);
    const warm = new THREE.PointLight("#ff9a55", 5, 10, 2);
    warm.position.set(2, 2.1, -3.2);
    room.add(warm);

    let env: THREE.WebGLRenderTarget | null = null;
    const prevEnv = scene.environment;
    const prevInt = scene.environmentIntensity;
    try {
      env = pmrem.fromScene(room, 0.04);
      scene.environment = env.texture;
      scene.environmentIntensity = 0.72;
    } catch {
      env = null;
    }
    return () => {
      scene.environment = prevEnv;
      scene.environmentIntensity = prevInt;
      env?.dispose();
      pmrem.dispose();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    };
  }, [gl, scene]);
  return null;
}

function filledCount(st: Run) {
  let n = 0;
  for (let i = 0; i < st.bins.length; i++) n += st.bins[i];
  return n;
}

function TorchModel({
  proc,
  rod,
  wire,
}: {
  proc: ProcessId;
  rod: RefObject<THREE.Mesh | null>;
  wire: RefObject<THREE.Mesh | null>;
}) {
  const tex = useMemo(() => {
    const copper = brushedMetal("#c47a3a", 0.14);
    const steel = brushedMetal("#d5dbe0", 0.16);
    const flux = canvasTex(64, 256, (ctx, w, h) => {
      ctx.fillStyle = "#6d675c";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 70; i++) {
        ctx.strokeStyle = `rgba(40,34,28,${0.25 + Math.random() * 0.45})`;
        ctx.beginPath();
        ctx.moveTo(Math.random() * w, 0);
        ctx.bezierCurveTo(Math.random() * w, h * 0.3, Math.random() * w, h * 0.6, Math.random() * w, h);
        ctx.stroke();
      }
    });
    return { copper, steel, flux };
  }, []);

  const geo = useMemo(() => {
    if (proc === "TIG") return { body: tigBody(), cup: tigCup(), neck: null, handle: null, nozzle: null, head: null, grip: null };
    if (proc === "MIG/MAG") return { body: null, cup: null, neck: migNeck(), handle: migHandle(), nozzle: migNozzle(), head: null, grip: null };
    return { body: null, cup: null, neck: null, handle: null, nozzle: null, head: stickHead(), grip: stickGrip() };
  }, [proc]);

  useEffect(() => {
    const bag = tex;
    return () => {
      bag.copper.dispose();
      bag.steel.dispose();
      bag.flux.dispose();
    };
  }, [tex]);

  useEffect(() => {
    const bag = geo;
    return () => {
      bag.body?.dispose();
      bag.cup?.dispose();
      bag.neck?.dispose();
      bag.handle?.dispose();
      bag.nozzle?.dispose();
      bag.head?.dispose();
      bag.grip?.dispose();
    };
  }, [geo]);

  if (proc === "TIG" && geo.body && geo.cup) {
    return (
      <>
        <mesh geometry={geo.body}>
          <meshStandardMaterial color={"#1c1e22"} roughness={0.48} metalness={0.22} />
        </mesh>
        <mesh geometry={geo.cup} rotation={[Math.PI / 2, 0, 0]}>
          <meshStandardMaterial color={"#e7a8c8"} roughness={0.4} metalness={0.06} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 0, -0.02]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.0128, 0.0116, 0.008, 22]} />
          <meshPhysicalMaterial map={tex.copper} metalness={1} roughness={0.22} clearcoat={0.3} />
        </mesh>
        <mesh position={[0, 0, 0.0065]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.0009, 0.008, 12]} />
          <meshStandardMaterial map={tex.steel} color={"#f7f8f8"} metalness={0.96} roughness={0.12} />
        </mesh>
        <mesh position={[0, 0, -0.006]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.0009, 0.0009, 0.02, 10]} />
          <meshStandardMaterial map={tex.steel} color={"#f4f7fb"} metalness={0.96} roughness={0.14} />
        </mesh>
        <mesh position={[0.014, 0.018, -0.058]} rotation={[0.2, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.0042, 0.0048, 0.016, 12]} />
          <meshPhysicalMaterial map={tex.copper} metalness={1} roughness={0.26} />
        </mesh>
      </>
    );
  }

  if (proc === "Eletrodo Revestido" && geo.head && geo.grip) {
    return (
      <>
        <mesh geometry={geo.head}>
          <meshStandardMaterial color={"#3e444b"} metalness={0.55} roughness={0.38} />
        </mesh>
        <mesh geometry={geo.grip} position={[0, -0.078, -0.02]}>
          <meshStandardMaterial color={"#1a1c20"} roughness={0.72} metalness={0.12} />
        </mesh>
        <mesh position={[0, 0.004, 0.01]}>
          <boxGeometry args={[0.012, 0.0032, 0.02]} />
          <meshPhysicalMaterial map={tex.copper} metalness={1} roughness={0.24} />
        </mesh>
        <mesh position={[0, -0.0035, 0.01]}>
          <boxGeometry args={[0.012, 0.003, 0.02]} />
          <meshPhysicalMaterial map={tex.copper} metalness={1} roughness={0.24} />
        </mesh>
        <mesh ref={rod} position={[0, 0, -0.048]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.00215, 0.00205, 0.09, 12]} />
          <meshStandardMaterial map={tex.flux} roughness={0.94} metalness={0.02} />
        </mesh>
        <mesh position={[0.013, 0.01, -0.002]} rotation={[0.1, 0, 0.85]}>
          <boxGeometry args={[0.005, 0.04, 0.008]} />
          <meshStandardMaterial color={"#555c64"} metalness={0.5} roughness={0.4} />
        </mesh>
      </>
    );
  }

  if (!geo.neck || !geo.handle || !geo.nozzle) return null;

  return (
    <>
      <mesh geometry={geo.neck}>
        <meshStandardMaterial color={"#e4eaf0"} metalness={0.95} roughness={0.14} />
      </mesh>
      <mesh geometry={geo.handle}>
        <meshStandardMaterial color={"#1b1d21"} roughness={0.46} metalness={0.18} />
      </mesh>
      <mesh geometry={geo.nozzle} rotation={[Math.PI / 2, 0, 0]}>
        <meshPhysicalMaterial map={tex.copper} metalness={1} roughness={0.2} clearcoat={0.25} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={wire} position={[0, 0, 0.004]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.0006, 0.0006, 0.02, 8]} />
        <meshStandardMaterial color={"#c4a574"} metalness={0.85} roughness={0.28} />
      </mesh>
      <mesh position={[0.014, 0.09, -0.026]}>
        <boxGeometry args={[0.006, 0.018, 0.01]} />
        <meshStandardMaterial color={"#c4372f"} roughness={0.4} metalness={0.1} />
      </mesh>
    </>
  );
}

function Shop({
  pos,
  screen,
  gasTex,
}: {
  pos: Frame["pos"];
  screen: THREE.CanvasTexture | null;
  gasTex: THREE.CanvasTexture | null;
}) {
  const view = viewFamily(pos);
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[12, 12]} />
        <meshStandardMaterial color={"#23262b"} roughness={0.92} metalness={0.08} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0.15]} receiveShadow>
        <planeGeometry args={[2.4, 1.5]} />
        <meshStandardMaterial color={"#3a4048"} roughness={0.55} metalness={0.35} />
      </mesh>
      <mesh position={[0, 1.55, -2.15]} receiveShadow>
        <boxGeometry args={[7.2, 3.2, 0.08]} />
        <meshStandardMaterial color={"#2a3138"} roughness={0.78} metalness={0.18} />
      </mesh>
      {[-2.4, -1.6, -0.8, 0, 0.8, 1.6, 2.4].map((x) => (
        <mesh key={x} position={[x, 1.55, -2.1]}>
          <boxGeometry args={[0.04, 3.1, 0.02]} />
          <meshStandardMaterial color={"#3d4650"} metalness={0.45} roughness={0.45} />
        </mesh>
      ))}
      <mesh position={[-2.6, 1.4, -0.4]} rotation={[0, Math.PI / 2, 0]}>
        <boxGeometry args={[3.4, 2.8, 0.08]} />
        <meshStandardMaterial color={"#242a30"} roughness={0.84} metalness={0.12} />
      </mesh>
      <mesh position={[0.15, 2.42, 0.15]}>
        <boxGeometry args={[1.35, 0.035, 0.14]} />
        <meshStandardMaterial color={"#f7f3ea"} emissive={"#fff1d2"} emissiveIntensity={0.85} toneMapped={false} />
      </mesh>
      <mesh position={[1.7, 2.05, -2.08]}>
        <planeGeometry args={[0.9, 0.48]} />
        <meshBasicMaterial color={"#ffe6c2"} toneMapped={false} />
      </mesh>

      <mesh position={[0, TABLE_TOP - 0.02, 0]} receiveShadow castShadow>
        <boxGeometry args={[1.7, 0.04, 0.92]} />
        <meshStandardMaterial color={"#4e565e"} metalness={0.78} roughness={0.32} />
      </mesh>
      <mesh position={[0, TABLE_TOP - 0.008, 0]}>
        <boxGeometry args={[1.72, 0.012, 0.94]} />
        <meshStandardMaterial color={"#6a737c"} metalness={0.7} roughness={0.28} />
      </mesh>
      {[
        [-0.72, 0.44, -0.38],
        [0.72, 0.44, -0.38],
        [-0.72, 0.44, 0.38],
        [0.72, 0.44, 0.38],
      ].map((p) => (
        <mesh key={p.join()} position={p as [number, number, number]} castShadow>
          <boxGeometry args={[0.045, 0.88, 0.045]} />
          <meshStandardMaterial color={"#2c3034"} metalness={0.8} roughness={0.4} />
        </mesh>
      ))}

      <group position={[-1.15, 0.48, 0.15]}>
        <mesh castShadow>
          <boxGeometry args={[0.46, 0.78, 0.58]} />
          <meshStandardMaterial color={"#23282a"} metalness={0.4} roughness={0.48} />
        </mesh>
        <mesh position={[0, 0.4, 0]}>
          <boxGeometry args={[0.48, 0.04, 0.6]} />
          <meshStandardMaterial color={"#1a1e20"} metalness={0.3} roughness={0.5} />
        </mesh>
        {screen ? (
          <mesh position={[0, 0.08, 0.292]}>
            <planeGeometry args={[0.3, 0.14]} />
            <meshBasicMaterial map={screen} toneMapped={false} />
          </mesh>
        ) : null}
        <mesh position={[0.14, 0.22, 0.3]}>
          <sphereGeometry args={[0.01, 10, 10]} />
          <meshBasicMaterial color={"#e2a122"} toneMapped={false} />
        </mesh>
        <mesh position={[-0.16, 0.18, 0.3]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.018, 0.018, 0.02, 12]} />
          <meshStandardMaterial color={"#111"} roughness={0.4} metalness={0.5} />
        </mesh>
      </group>

      <group position={[1.15, 0.62, -0.55]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.1, 0.1, 1.15, 20]} />
          <meshStandardMaterial color={"#d5dbe0"} metalness={0.9} roughness={0.22} />
        </mesh>
        <mesh position={[0, 0.2, 0]}>
          <cylinderGeometry args={[0.102, 0.102, 0.28, 20]} />
          <meshStandardMaterial color={"#2f6b4a"} roughness={0.55} metalness={0.2} />
        </mesh>
        <mesh position={[0, 0.64, 0]}>
          <cylinderGeometry args={[0.02, 0.02, 0.12, 10]} />
          <meshStandardMaterial color={"#9aa"} metalness={0.7} roughness={0.3} />
        </mesh>
        {gasTex ? (
          <mesh position={[0, 0.05, 0.102]}>
            <planeGeometry args={[0.12, 0.16]} />
            <meshBasicMaterial map={gasTex} />
          </mesh>
        ) : null}
      </group>
      <group position={[1.42, 0.5, -0.85]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.08, 0.08, 0.95, 16]} />
          <meshStandardMaterial color={"#8a3a2a"} roughness={0.5} metalness={0.25} />
        </mesh>
        <mesh position={[0, 0.52, 0]}>
          <cylinderGeometry args={[0.016, 0.016, 0.1, 8]} />
          <meshStandardMaterial color={"#888"} metalness={0.6} roughness={0.3} />
        </mesh>
      </group>

      <mesh position={[-0.55, 0.08, 0.85]} rotation={[Math.PI / 2, 0, 0.4]}>
        <torusGeometry args={[0.16, 0.012, 8, 18]} />
        <meshStandardMaterial color={"#1a1c1e"} roughness={0.7} />
      </mesh>

      {(view === "2G" || view === "3G") && (
        <mesh position={[0, view === "3G" ? 1.12 : 0.99, -0.03]} castShadow receiveShadow>
          <boxGeometry args={[0.52, view === "3G" ? 0.46 : 0.2, 0.02]} />
          <meshStandardMaterial color={"#4e555c"} metalness={0.7} roughness={0.4} />
        </mesh>
      )}
      {view === "4G" && (
        <mesh position={[0, 1.6, 0]} castShadow>
          <boxGeometry args={[0.78, 0.1, 0.28]} />
          <meshStandardMaterial color={"#3e444a"} metalness={0.65} roughness={0.42} />
        </mesh>
      )}

      <group position={[0.55, 0.98, 0.42]} rotation={[0.2, -0.4, 0.05]}>
        <mesh>
          <sphereGeometry args={[0.06, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62]} />
          <meshStandardMaterial color={"#1c2430"} roughness={0.5} metalness={0.25} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, -0.012, 0.028]} rotation={[-0.45, 0, 0]}>
          <boxGeometry args={[0.08, 0.036, 0.008]} />
          <meshStandardMaterial color={"#14382c"} metalness={0.2} roughness={0.15} />
        </mesh>
      </group>
    </>
  );
}
