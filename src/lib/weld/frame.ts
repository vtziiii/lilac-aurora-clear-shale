import * as THREE from "three";
import type { Position } from "@/lib/weld/data";

export const JOINT_L = 0.36;
export const PLATE_D = 0.075;
export const GAP = 0.0016;
export const THICK = 0.014;
export const TABLE_TOP = 0.9;
export const PLATE_INSET = 0.02;

export type Frame = {
  pos: Position;
  L: number;
  origin: THREE.Vector3;
  along: THREE.Vector3;
  normal: THREE.Vector3;
  across: THREE.Vector3;
};

const HALF_ACROSS = GAP / 2 + PLATE_D;

export function viewFamily(pos: Position): "1G" | "2G" | "3G" | "4G" {
  if (pos === "1G" || pos === "1F") return "1G";
  if (pos === "2G" || pos === "2F") return "2G";
  if (pos === "3G" || pos === "3F") return "3G";
  return "4G";
}

export function isFillet(pos: Position) {
  return pos.endsWith("F");
}

export function makeFrame(pos: Position): Frame {
  const along = new THREE.Vector3(1, 0, 0);
  const normal = new THREE.Vector3(0, 1, 0);
  const origin = new THREE.Vector3(-JOINT_L / 2, TABLE_TOP + (isFillet(pos) ? 0.058 : THICK), 0);
  const view = viewFamily(pos);

  if (view === "2G") {
    normal.set(0, 0, 1);
    origin.set(-JOINT_L / 2, TABLE_TOP + (pos === "2F" ? 0.1 : HALF_ACROSS), 0);
  } else if (view === "3G") {
    along.set(0, 1, 0);
    normal.set(0, 0, 1);
    origin.set(0, TABLE_TOP + PLATE_INSET, 0);
  } else if (view === "4G") {
    normal.set(0, -1, 0);
    origin.set(-JOINT_L / 2, pos === "4F" ? 1.46 : 1.52, 0);
  }

  const across = new THREE.Vector3().crossVectors(along, normal).normalize();
  return { pos, L: JOINT_L, origin, along, normal, across };
}

export type CamMode = "work" | "side" | "detail";

export function placeCamera(frame: Frame, mode: CamMode, want: THREE.Vector3, tgt: THREE.Vector3) {
  const { origin, along, L } = frame;
  const pos = viewFamily(frame.pos);
  tgt.copy(origin).addScaledVector(along, L * 0.5);

  if (pos === "1G") want.set(tgt.x - 0.02, tgt.y + 0.4, tgt.z + 0.5);
  else if (pos === "2G") want.set(tgt.x, tgt.y + 0.14, tgt.z + 0.5);
  else if (pos === "3G") want.set(tgt.x + 0.04, tgt.y - 0.02, tgt.z + 0.52);
  else want.set(tgt.x, tgt.y - 0.3, tgt.z + 0.46);

  if (mode === "detail") want.lerp(tgt, 0.38);

  if (mode === "side") {
    if (pos === "1G") want.set(origin.x + L + 0.34, tgt.y + 0.22, tgt.z + 0.12);
    else if (pos === "2G") want.set(origin.x + L + 0.28, tgt.y + 0.2, tgt.z + 0.22);
    else if (pos === "3G") want.set(tgt.x + 0.48, tgt.y, tgt.z + 0.16);
    else want.set(origin.x + L + 0.3, tgt.y - 0.18, tgt.z + 0.12);
  }
}
