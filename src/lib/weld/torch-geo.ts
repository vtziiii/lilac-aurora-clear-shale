import * as THREE from "three";

/** Tubo de raio variável ao longo de uma curva — um sólido só, sem emendas. */
export function sweepGeometry(
  points: THREE.Vector3[],
  radiusAt: (t: number) => number,
  tubular = 56,
  radial = 16,
  cap: { start?: boolean; end?: boolean } = {},
) {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubular, false);
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const nrm = new THREE.Vector3();
  const vertex = new THREE.Vector3();

  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular;
    const p = curve.getPointAt(t);
    const r = Math.max(0.0004, radiusAt(t));
    const N = frames.normals[i]!;
    const B = frames.binormals[i]!;
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      nrm.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
      vertex.copy(p).addScaledVector(nrm, r);
      positions.push(vertex.x, vertex.y, vertex.z);
      normals.push(nrm.x, nrm.y, nrm.z);
    }
  }

  const stride = radial + 1;
  for (let i = 0; i < tubular; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * stride + j;
      const b = a + stride;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }

  const capEnd = (atEnd: boolean) => {
    const row = (atEnd ? tubular : 0) * stride;
    const center = positions.length / 3;
    const t = atEnd ? 1 : 0;
    const p = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t);
    if (!atEnd) tangent.negate();
    positions.push(p.x, p.y, p.z);
    normals.push(tangent.x, tangent.y, tangent.z);
    for (let j = 0; j < radial; j++) {
      if (atEnd) indices.push(center, row + j, row + j + 1);
      else indices.push(center, row + j + 1, row + j);
    }
  };
  if (cap.start) capEnd(false);
  if (cap.end) capEnd(true);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

/** Perfil [raio, altura] revolvido — copo, bico, cabo ranhurado. */
export function latheGeometry(profile: [number, number][], segments = 28) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0002, r), y));
  const geo = new THREE.LatheGeometry(pts, segments);
  geo.computeVertexNormals();
  return geo;
}

const P = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function tigBody() {
  return sweepGeometry(
    [
      P(0, 0, -0.014),
      P(0, 0.004, -0.042),
      P(0.001, 0.02, -0.068),
      P(0, 0.055, -0.086),
      P(-0.001, 0.1, -0.09),
      P(0, 0.15, -0.074),
    ],
    (t) => {
      if (t < 0.22) return THREE.MathUtils.lerp(0.0105, 0.0125, t / 0.22);
      if (t < 0.48) return THREE.MathUtils.lerp(0.0125, 0.016, (t - 0.22) / 0.26);
      if (t < 0.78) return THREE.MathUtils.lerp(0.016, 0.018, (t - 0.48) / 0.3);
      return THREE.MathUtils.lerp(0.018, 0.011, (t - 0.78) / 0.22);
    },
    64,
    18,
    { end: true },
  );
}

export function tigCup() {
  return latheGeometry([
    [0.0094, 0.007],
    [0.0132, 0.002],
    [0.0136, -0.008],
    [0.0112, -0.016],
    [0.013, -0.022],
  ]);
}

export function migNeck() {
  return sweepGeometry(
    [P(0, 0, -0.012), P(0, 0.018, -0.032), P(0.001, 0.046, -0.04), P(0, 0.072, -0.028)],
    (t) => THREE.MathUtils.lerp(0.0066, 0.0082, t),
    40,
    16,
    { start: true },
  );
}

export function migHandle() {
  return sweepGeometry(
    [P(0.001, 0.046, -0.04), P(0, 0.078, -0.03), P(0, 0.12, -0.02), P(0, 0.158, -0.016)],
    (t) => {
      if (t < 0.35) return THREE.MathUtils.lerp(0.012, 0.0175, t / 0.35);
      if (t < 0.75) return 0.0175;
      return THREE.MathUtils.lerp(0.0175, 0.012, (t - 0.75) / 0.25);
    },
    36,
    18,
    { end: true },
  );
}

export function migNozzle() {
  return latheGeometry([
    [0.0052, 0.012],
    [0.0084, 0.004],
    [0.0112, -0.004],
    [0.0092, -0.014],
  ]);
}

export function stickHead() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.012, -0.018);
  shape.lineTo(0.012, -0.018);
  shape.lineTo(0.015, 0.002);
  shape.quadraticCurveTo(0.014, 0.028, 0.003, 0.032);
  shape.lineTo(-0.003, 0.03);
  shape.quadraticCurveTo(-0.016, 0.022, -0.015, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.026,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.0016,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geo.translate(0, 0, -0.013);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export function stickGrip() {
  const radius = 0.0155;
  const length = 0.094;
  const pts: [number, number][] = [[radius * 0.62, 0]];
  const ribs = 10;
  for (let i = 0; i <= ribs; i++) {
    const y = 0.006 + (i / ribs) * (length - 0.012);
    pts.push([i % 2 === 0 ? radius : radius * 0.84, y]);
  }
  pts.push([radius * 0.78, length]);
  return latheGeometry(pts, 20);
}
