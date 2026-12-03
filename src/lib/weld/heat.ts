import * as THREE from "three";

const W = 256;
const H = 96;

export class HeatMap {
  readonly tex: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;
  private heat = new Float32Array(W * H);
  private base = new Uint8ClampedArray(W * H * 3);
  private img: ImageData;
  private dirty = false;
  private acc = 0;

  constructor() {
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Canvas 2D indisponível");
    this.ctx = ctx;
    this.img = ctx.createImageData(W, H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const n = (Math.sin(x * 12.2) + Math.sin(y * 9.1) + Math.sin((x + y) * 4.7)) * 6;
        const groove = Math.exp(-((y - H / 2) ** 2) / 14);
        const v = 148 + n - groove * 70;
        this.base[i * 3] = v;
        this.base[i * 3 + 1] = v + 3;
        this.base[i * 3 + 2] = v + 8;
      }
    }
    this.paint();
    this.tex = new THREE.CanvasTexture(canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
  }

  stamp(s: number, d: number, length: number, amount: number) {
    const u = THREE.MathUtils.clamp(s / length, 0, 1);
    const v = THREE.MathUtils.clamp(0.5 + d / 0.16, 0, 1);
    const cx = u * (W - 1);
    const cy = (1 - v) * (H - 1);
    const r = 6;
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(W - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(H - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const k = Math.exp(-(dx * dx + dy * dy) / 8);
        const idx = y * W + x;
        this.heat[idx] = Math.min(1.8, this.heat[idx] + amount * k);
      }
    }
    this.dirty = true;
  }

  tick(dt: number) {
    this.acc += dt;
    if (this.acc < 0.12 && !this.dirty) return;
    const cool = Math.exp(-this.acc * 0.45);
    this.acc = 0;
    this.dirty = false;
    for (let i = 0; i < this.heat.length; i++) this.heat[i] *= cool;
    this.paint();
    this.tex.needsUpdate = true;
  }

  clear() {
    this.heat.fill(0);
    this.dirty = true;
    this.acc = 1;
    this.tick(0);
  }

  dispose() {
    this.tex.dispose();
  }

  private paint() {
    const data = this.img.data;
    for (let i = 0; i < this.heat.length; i++) {
      const h = this.heat[i];
      let r = this.base[i * 3];
      let g = this.base[i * 3 + 1];
      let b = this.base[i * 3 + 2];
      if (h > 0.02) {
        const hot = Math.min(1, h);
        if (hot < 0.4) {
          const k = hot / 0.4;
          r = r * (1 - k * 0.55) + 176 * k * 0.55;
          g = g * (1 - k * 0.4) + 112 * k * 0.4;
          b = b * (1 - k * 0.25) + 64 * k * 0.25;
        }
        r += (255 - r) * Math.min(1, hot * 0.85);
        g += (148 - g) * Math.min(1, hot * 0.55);
        b += (36 - b) * Math.min(1, hot * 0.3);
        if (h > 0.7) {
          const w = Math.min(1, (h - 0.7) * 1.6);
          r += (255 - r) * w;
          g += (236 - g) * w;
          b += (190 - b) * w;
        }
      }
      const o = i * 4;
      data[o] = Math.max(0, Math.min(255, r));
      data[o + 1] = Math.max(0, Math.min(255, g));
      data[o + 2] = Math.max(0, Math.min(255, b));
      data[o + 3] = 255;
    }
    this.ctx.putImageData(this.img, 0, 0);
  }
}
