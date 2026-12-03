import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import * as THREE from "three";
import {
  POS_LABEL,
  SCENARIOS,
  type ProcessId,
  type Settings,
} from "@/lib/weld/data";
import { setArcSound, suspendArcAudio } from "@/lib/weld/audio";
import { GAP, JOINT_L, PLATE_D, PLATE_INSET, placeCamera, TABLE_TOP, THICK, type CamMode, type Frame } from "@/lib/weld/frame";
import { makeFrame } from "@/lib/weld/frame";
import { HeatMap } from "@/lib/weld/heat";
import { arcCloser, arcFarther, weldInput } from "@/lib/weld/input";
import { arcDrift, evaluate, rangeMid, regulation, type RegLine, type WeldResult } from "@/lib/weld/score";

const MAX_BEADS = 1600;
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
  regScore: number;
  regLines: RegLine[];
  fail: "long" | "stick" | null;
  relight: number;
  weldTime: number;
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
    born: new Float32Array(MAX_BEADS),
    regScore: 0,
    regLines: [],
    fail: null,
    relight: 0,
    weldTime: 0,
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
  if (proc === "TIG") return { spacing: 0.0046, flat: 0.4, metal: 0.88, rough: 0.28, spark: 10 };
  if (proc === "Eletrodo Revestido") return { spacing: 0.0054, flat: 0.55, metal: 0.45, rough: 0.62, spark: 28 };
  return { spacing: 0.0036, flat: 0.38, metal: 0.74, rough: 0.36, spark: 18 };
}

function beadColor(proc: ProcessId, age: number, target: THREE.Color) {
  const k = THREE.MathUtils.clamp(age / 3.2, 0, 1);
  if (proc === "Eletrodo Revestido") {
    target.setRGB(1 - 0.55 * k, 0.72 - 0.4 * k, 0.35 - 0.18 * k);
  } else if (proc === "TIG") {
    target.setRGB(1 - 0.38 * k, 0.92 - 0.42 * k, 0.62 - 0.22 * k);
  } else {
    target.setRGB(1 - 0.42 * k, 0.82 - 0.4 * k, 0.4 - 0.15 * k);
  }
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
  const scenario = SCENARIOS[settings.proc][settings.level];
  const frame = useMemo(() => makeFrame(scenario.pos), [scenario.pos]);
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
  const beads = useRef<THREE.InstancedMesh>(null);
  const pores = useRef<THREE.InstancedMesh>(null);
  const spats = useRef<THREE.InstancedMesh>(null);
  const arcCol = useRef<THREE.Mesh>(null);
  const glow = useRef<THREE.Sprite>(null);
  const pool = useRef<THREE.Mesh>(null);
  const rod = useRef<THREE.Mesh>(null);
  const wire = useRef<THREE.Mesh>(null);
  const spot = useRef<THREE.SpotLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const amb = useRef<THREE.AmbientLight>(null);
  const arcLight = useRef<THREE.PointLight>(null);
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
      up: new THREE.Vector3(0, 1, 0),
    }),
    [],
  );
  const beadGeo = useMemo(() => new THREE.SphereGeometry(1, 10, 8), []);
  const poreGeo = useMemo(() => new THREE.SphereGeometry(1, 8, 6), []);
  const spatGeo = useMemo(() => new THREE.SphereGeometry(1, 6, 5), []);
  const beadMat = useMemo(
    () => new THREE.MeshStandardMaterial({ metalness: 0.74, roughness: 0.36, color: "#d9d0c4" }),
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
      beadGeo.dispose();
      poreGeo.dispose();
      spatGeo.dispose();
      beadMat.dispose();
      poreMat.dispose();
      spatMat.dispose();
      cable.geometry.dispose();
      (cable.material as THREE.Material).dispose();
    };
  }, [glowTex, sparkGeo, beadGeo, poreGeo, spatGeo, beadMat, poreMat, spatMat, cable]);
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
    paint(beads.current, MAX_BEADS);
    paint(pores.current, MAX_PORES);
    paint(spats.current, MAX_SPAT);
  }, [color, dummy, scenario.pos, settings.proc, settings.level]);

  useEffect(() => {
    const el = gl.domElement;
    el.style.touchAction = "none";
    el.style.cursor = "crosshair";
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      ndc.current.x = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
      ndc.current.y = -((e.clientY - r.top) / Math.max(1, r.height)) * 2 + 1;
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      weldInput.weld = true;
      move(e);
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic pointers in tests have nothing to capture */
      }
    };
    const up = (e: PointerEvent) => {
      weldInput.weld = false;
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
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
    };
    const vis = () => {
      if (document.hidden) suspendArcAudio();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointerup", up);
    window.addEventListener("pointerup", up);
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    window.addEventListener("blur", blur);
    document.addEventListener("visibilitychange", vis);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointerup", up);
      window.removeEventListener("pointerup", up);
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
    st.poreN = 0;
    st.spatN = 0;
    st.running = false;
    st.locked = false;
    if (beads.current) beads.current.count = 0;
    if (pores.current) pores.current.count = 0;
    if (spats.current) spats.current.count = 0;
  }, [heat, settings.proc, settings.level]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const f = frameRef.current;
    const set = settingsRef.current;
    const sc = SCENARIOS[set.proc][set.level];
    const st = run.current;
    const phaseNow = phaseRef.current;

    placeCamera(f, camModeRef.current, v.want, v.tgt);
    if (!snapped.current) {
      state.camera.position.copy(v.want);
      snapped.current = true;
    } else if (!st.welding) {
      state.camera.position.lerp(v.want, 1 - Math.exp(-5 * dt));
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
      hudNow.title.textContent = `${set.proc} · ${sc.mat} · ${sc.pos} ${POS_LABEL[sc.pos]}`;
    }

    if (st.running) {
      st.t += dt;
      if (st.relight > 0) st.relight = Math.max(0, st.relight - dt);
      const filledPre = filledCount(st);
      if (filledPre >= 59 || st.t > sc.t * 3) {
        finish(st, sc, set);
      }
    }

    const arcDist = 0.01 + st.arc * 0.011;
    const s = st.aimS;
    const d = st.aimD;
    v.pool.copy(f.origin).addScaledVector(f.along, s).addScaledVector(f.across, d);
    v.tip.copy(v.pool).addScaledVector(f.normal, arcDist);
    if (torch.current) {
      torch.current.position.copy(v.tip);
      v.aim.copy(v.pool).addScaledVector(f.along, -0.03);
      torch.current.lookAt(v.aim);
    }
    if (rod.current) {
      const len = Math.max(0.035, 0.09 - Math.min(0.05, st.weldTime * 0.01));
      rod.current.scale.y = len / 0.09;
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

    if (st.running && st.welding) {
      const prof = profile(set.proc);
      st.weldTime += dt;
      st.arc += arcDrift(sc.pos) * (Math.random() - 0.3) * dt * 2.2;
      if (arcCloser()) st.arc -= 1.35 * dt;
      if (arcFarther()) st.arc += 1.35 * dt;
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
    } else if (st.running && st.relight <= 0) {
      if (arcCloser()) st.arc -= 1.35 * dt;
      if (arcFarther()) st.arc += 1.35 * dt;
      st.arc = THREE.MathUtils.clamp(st.arc, 0.2, 2.15);
    }

    if (st.welding) {
      const v0 = f.L / sc.t;
      if (st.lastS !== null) {
        const inst = Math.max(0, (s - st.lastS) / dt);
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

      if (s >= 0 && s <= f.L && Math.abs(d) < w + 0.004) {
        const bi = Math.min(59, Math.max(0, Math.floor((s / f.L) * 60)));
        st.bins[bi] = 1;
      }
      st.devSum += Math.abs(d);
      st.devN += 1;

      const dist = Math.hypot(s - st.prevBeadS, d - st.prevBeadD);
      const prof = profile(set.proc);
      if ((st.beadN === 0 || dist >= prof.spacing) && st.beadN < MAX_BEADS && beads.current) {
        const ripple = set.proc === "TIG" ? Math.sin(s * 110) * w * 0.18 : Math.sin(s * 70) * w * 0.06;
        const ry = w * prof.flat;
        dummy.position.set(s, ry * 0.5 + ripple, d);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(w, ry, w * (set.proc === "TIG" ? 0.82 : 1));
        dummy.updateMatrix();
        const i = st.beadN;
        beads.current.setMatrixAt(i, dummy.matrix);
        beadColor(set.proc, 0, color);
        beads.current.setColorAt(i, color);
        st.born[i] = st.t;
        st.beadN += 1;
        st.prevBeadS = s;
        st.prevBeadD = d;
        st.widths.push(w);
        beads.current.count = st.beadN;
        beads.current.instanceMatrix.needsUpdate = true;
        heat.stamp(s, d, f.L, set.proc === "TIG" ? 0.55 : 0.8);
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
    } else if (st.running) {
      st.lastS = null;
    }

    if (beads.current && st.beadN > 0) {
      const from = Math.max(0, st.beadN - 36);
      for (let i = from; i < st.beadN; i++) {
        beadColor(set.proc, st.t - st.born[i], color);
        beads.current.setColorAt(i, color);
      }
      if (beads.current.instanceColor) beads.current.instanceColor.needsUpdate = true;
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

    const weldingVis = st.welding;
    if (arcCol.current) {
      arcCol.current.visible = weldingVis;
      if (weldingVis) {
        v.dir.copy(v.pool).sub(v.tip);
        const len = Math.max(0.004, v.dir.length());
        v.dir.multiplyScalar(1 / len);
        arcCol.current.position.copy(v.tip).lerp(v.pool, 0.5);
        arcCol.current.quaternion.setFromUnitVectors(v.up, v.dir);
        arcCol.current.scale.set(1, len, 1);
      }
    }
    if (glow.current) {
      glow.current.visible = weldingVis;
      glow.current.position.copy(v.pool).addScaledVector(f.normal, 0.004);
      const flick = 0.07 + Math.random() * 0.03;
      glow.current.scale.setScalar(weldingVis ? flick : 0.001);
    }
    if (pool.current) {
      pool.current.visible = weldingVis;
      pool.current.position.set(s, 0.003, d);
      const pw = 0.01 + st.arc * 0.004;
      pool.current.scale.set(pw, pw, pw);
    }
    if (arcLight.current) {
      arcLight.current.position.copy(v.pool);
      arcLight.current.intensity = weldingVis ? 4.5 + Math.random() * 2.2 : 0;
    }

    const dim = weldingVis ? 0.62 : 1;
    if (spot.current) spot.current.intensity = 80 * dim;
    if (hemi.current) hemi.current.intensity = 0.55 * dim;
    if (amb.current) amb.current.intensity = 0.22 * dim;
    gl.toneMappingExposure = weldingVis ? 0.78 : 1.05;

    const outlet = v.aim.set(-0.78, 0.72, 0.28);
    const posAttr = cable.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < 8; i++) {
      const t = i / 7;
      const sag = Math.sin(Math.PI * t) * 0.16;
      posAttr.setXYZ(
        i,
        outlet.x + (v.tip.x - outlet.x) * t,
        outlet.y + (v.tip.y - outlet.y) * t - sag,
        outlet.z + (v.tip.z - outlet.z) * t,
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
              ? "Soldando"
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
    st.arc = 1;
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
    st.prevBeadS = st.aimS;
    st.prevBeadD = st.aimD;
    st.regScore = reg.score;
    st.regLines = reg.lines;
    st.fail = null;
    st.relight = 0;
    st.weldTime = 0;
    st.welding = false;
    if (beads.current) beads.current.count = 0;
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
    let filled = 0;
    for (let i = 0; i < st.bins.length; i++) filled += st.bins[i];
    const result = evaluate(sc, set.level, set, {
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
    });
    onFinishRef.current(result);
  }

  const plateW = JOINT_L + PLATE_INSET * 2;
  const zNeg = -(GAP / 2 + PLATE_D / 2);
  const zPos = GAP / 2 + PLATE_D / 2;

  return (
    <>
      <color attach="background" args={["#1a1814"]} />
      <fog attach="fog" args={["#1a1814", 4.5, 11]} />
      <ambientLight ref={amb} intensity={0.22} />
      <hemisphereLight ref={hemi} args={["#d5dde6", "#3a332c", 0.55]} />
      <spotLight
        ref={spot}
        position={[1.5, 2.5, 1.3]}
        angle={0.62}
        penumbra={0.65}
        intensity={80}
        color={"#fff1dd"}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-bias={-0.0004}
      />
      <pointLight ref={arcLight} color={"#d7ecff"} intensity={0} distance={1.3} decay={2} />

      <Shop pos={scenario.pos} screen={screen} gasTex={gasTex} />

      <group ref={joint} matrixAutoUpdate={false}>
        <mesh position={[JOINT_L / 2, -THICK / 2, zNeg]} castShadow receiveShadow>
          <boxGeometry args={[plateW, THICK, PLATE_D]} />
          <meshStandardMaterial color={"#7d848c"} metalness={0.86} roughness={0.42} />
        </mesh>
        <mesh position={[JOINT_L / 2, -THICK / 2, zPos]} castShadow receiveShadow>
          <boxGeometry args={[plateW, THICK, PLATE_D]} />
          <meshStandardMaterial color={"#7d848c"} metalness={0.86} roughness={0.42} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[JOINT_L / 2, 0.0022, 0]} receiveShadow>
          <planeGeometry args={[plateW, 0.16]} />
          <meshStandardMaterial map={heat.tex} metalness={0.8} roughness={0.4} color={"#ffffff"} />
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
        <instancedMesh ref={beads} args={[beadGeo, beadMat, MAX_BEADS]} frustumCulled={false} />
        <instancedMesh ref={pores} args={[poreGeo, poreMat, MAX_PORES]} frustumCulled={false} />
        <instancedMesh ref={spats} args={[spatGeo, spatMat, MAX_SPAT]} frustumCulled={false} />
        <mesh ref={pool} visible={false} position={[0, 0.003, 0]}>
          <sphereGeometry args={[1, 10, 8]} />
          <meshBasicMaterial color={"#fff6d8"} toneMapped={false} />
        </mesh>
      </group>

      <group ref={torch}>
        <TorchModel proc={settings.proc} rod={rod} wire={wire} />
      </group>
      <mesh ref={arcCol} visible={false}>
        <cylinderGeometry args={[0.0016, 0.0045, 1, 8, 1, true]} />
        <meshBasicMaterial
          color={"#e7f3ff"}
          transparent
          opacity={0.8}
          toneMapped={false}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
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
      <primitive object={cable} />

      <EffectComposer multisampling={0}>
        <Bloom luminanceThreshold={0.95} mipmapBlur intensity={0.55} />
      </EffectComposer>
    </>
  );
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
  if (proc === "TIG") {
    return (
      <>
        <mesh position={[0, 0, -0.018]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.0065, 0.008, 0.022, 12]} />
          <meshStandardMaterial color={"#efe6d6"} roughness={0.55} metalness={0.05} />
        </mesh>
        <mesh position={[0, 0, -0.006]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.0007, 0.0007, 0.014, 6]} />
          <meshStandardMaterial color={"#d0d4d8"} metalness={0.9} roughness={0.2} />
        </mesh>
        <mesh position={[0, 0.01, -0.07]} rotation={[Math.PI / 2.4, 0, 0]}>
          <cylinderGeometry args={[0.008, 0.009, 0.09, 12]} />
          <meshStandardMaterial color={"#1d3358"} metalness={0.6} roughness={0.35} />
        </mesh>
      </>
    );
  }
  if (proc === "Eletrodo Revestido") {
    return (
      <>
        <mesh position={[0, 0, -0.03]} rotation={[0.4, 0, 0]}>
          <boxGeometry args={[0.012, 0.028, 0.04]} />
          <meshStandardMaterial color={"#b08a62"} metalness={0.7} roughness={0.35} />
        </mesh>
        <mesh ref={rod} position={[0, 0, -0.04]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.0021, 0.0021, 0.09, 8]} />
          <meshStandardMaterial color={"#8d8678"} roughness={0.7} metalness={0.25} />
        </mesh>
        <mesh position={[0, 0.012, -0.09]} rotation={[Math.PI / 2.6, 0, 0]}>
          <cylinderGeometry args={[0.009, 0.011, 0.08, 10]} />
          <meshStandardMaterial color={"#161616"} roughness={0.6} metalness={0.2} />
        </mesh>
      </>
    );
  }
  return (
    <>
      <mesh position={[0, 0, -0.016]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.007, 0.009, 0.028, 14]} />
        <meshStandardMaterial color={"#b87333"} metalness={0.85} roughness={0.28} />
      </mesh>
      <mesh ref={wire} position={[0, 0, 0.002]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.0008, 0.0008, 0.012, 6]} />
        <meshStandardMaterial color={"#d9d3c8"} metalness={0.8} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.008, -0.055]} rotation={[Math.PI / 2.5, 0, 0]}>
        <cylinderGeometry args={[0.006, 0.007, 0.05, 10]} />
        <meshStandardMaterial color={"#222"} metalness={0.5} roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.02, -0.1]} rotation={[Math.PI / 2.15, 0, 0]}>
        <cylinderGeometry args={[0.012, 0.013, 0.07, 12]} />
        <meshStandardMaterial color={"#141414"} roughness={0.55} metalness={0.25} />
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
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[8, 8]} />
        <meshStandardMaterial color={"#2a2724"} roughness={0.95} metalness={0.02} />
      </mesh>
      <mesh position={[0, 1.45, -1.05]} receiveShadow>
        <boxGeometry args={[4.8, 2.9, 0.08]} />
        <meshStandardMaterial color={"#3a342c"} roughness={0.92} metalness={0.04} />
      </mesh>
      <mesh position={[1.25, 1.85, -1.0]}>
        <planeGeometry args={[0.7, 0.42]} />
        <meshBasicMaterial color={"#ffe6c2"} toneMapped={false} />
      </mesh>
      <mesh position={[0, TABLE_TOP - 0.012, 0]} receiveShadow castShadow>
        <boxGeometry args={[1.35, 0.024, 0.78]} />
        <meshStandardMaterial color={"#5c636b"} metalness={0.72} roughness={0.36} />
      </mesh>
      {[
        [-0.58, 0.44, -0.32],
        [0.58, 0.44, -0.32],
        [-0.58, 0.44, 0.32],
        [0.58, 0.44, 0.32],
      ].map((p) => (
        <mesh key={p.join()} position={p as [number, number, number]} castShadow>
          <boxGeometry args={[0.05, 0.88, 0.05]} />
          <meshStandardMaterial color={"#2c3034"} metalness={0.8} roughness={0.4} />
        </mesh>
      ))}

      <group position={[-0.98, 0.42, 0.2]}>
        <mesh castShadow>
          <boxGeometry args={[0.4, 0.84, 0.52]} />
          <meshStandardMaterial color={"#2a2e24"} metalness={0.35} roughness={0.55} />
        </mesh>
        {screen ? (
          <mesh position={[0, 0.12, 0.262]}>
            <planeGeometry args={[0.28, 0.14]} />
            <meshBasicMaterial map={screen} toneMapped={false} />
          </mesh>
        ) : null}
        <mesh position={[0.12, 0.36, 0.27]}>
          <sphereGeometry args={[0.012, 12, 12]} />
          <meshBasicMaterial color={"#e2a122"} toneMapped={false} />
        </mesh>
      </group>

      <group position={[0.95, 0.55, -0.35]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.09, 0.09, 1.1, 18]} />
          <meshStandardMaterial color={"#d5dbe0"} metalness={0.88} roughness={0.22} />
        </mesh>
        <mesh position={[0, 0.62, 0]}>
          <cylinderGeometry args={[0.02, 0.02, 0.14, 10]} />
          <meshStandardMaterial color={"#9aa"} metalness={0.7} roughness={0.3} />
        </mesh>
        {gasTex ? (
          <mesh position={[0, 0.08, 0.091]}>
            <planeGeometry args={[0.12, 0.16]} />
            <meshBasicMaterial map={gasTex} />
          </mesh>
        ) : null}
      </group>

      {(pos === "2G" || pos === "3G") && (
        <mesh position={[0, pos === "3G" ? 1.12 : 0.99, -0.03]} castShadow receiveShadow>
          <boxGeometry args={[0.52, pos === "3G" ? 0.46 : 0.2, 0.02]} />
          <meshStandardMaterial color={"#4e555c"} metalness={0.7} roughness={0.4} />
        </mesh>
      )}
      {pos === "4G" && (
        <mesh position={[0, 1.6, 0]} castShadow>
          <boxGeometry args={[0.78, 0.1, 0.28]} />
          <meshStandardMaterial color={"#3e444a"} metalness={0.65} roughness={0.42} />
        </mesh>
      )}

      <group position={[0.46, 0.96, 0.28]} rotation={[0.25, -0.5, 0.1]}>
        <mesh>
          <sphereGeometry args={[0.055, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62]} />
          <meshStandardMaterial color={"#1c2430"} roughness={0.55} metalness={0.25} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, -0.01, 0.03]} rotation={[-0.5, 0, 0]}>
          <boxGeometry args={[0.075, 0.034, 0.008]} />
          <meshStandardMaterial color={"#14382c"} metalness={0.15} roughness={0.12} />
        </mesh>
      </group>
    </>
  );
}
