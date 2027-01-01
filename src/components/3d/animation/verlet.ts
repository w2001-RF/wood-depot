/**
 * Small position-based physics: points moved by Verlet integration, held
 * together by distance constraints. One solver for cloth (a grid), strands (a
 * line) and a slung load (a single link).
 */
export class VerletBody {
  readonly pos: Float32Array;
  private readonly prev: Float32Array;
  private readonly free: Uint8Array;
  private links: number[] = [];
  private rest: number[] = [];
  private debt = 0;

  constructor(readonly count: number) {
    this.pos = new Float32Array(count * 3);
    this.prev = new Float32Array(count * 3);
    this.free = new Uint8Array(count).fill(1);
  }

  /** Puts a point somewhere at rest. */
  set(i: number, x: number, y: number, z: number) {
    this.pos.set([x, y, z], i * 3);
    this.prev.set([x, y, z], i * 3);
  }

  /** Pin constraint: the point only moves when told to. */
  pin(i: number) {
    this.free[i] = 0;
  }

  /** Distance constraint at the current distance, or at `length`. */
  link(a: number, b: number, length?: number) {
    const p = this.pos;
    this.links.push(a, b);
    this.rest.push(length ?? Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]));
  }

  /** Runs whole 1/60 s steps, so the motion is the same at any frame rate. */
  advance(dt: number, accel: (i: number, out: [number, number, number]) => void, damping = 0.02, iterations = 4) {
    const h = 1 / 60;
    this.debt = Math.min(this.debt + dt, h * 4);
    while (this.debt >= h) {
      this.debt -= h;
      this.step(h, accel, damping, iterations);
    }
  }

  private step(h: number, accel: (i: number, out: [number, number, number]) => void, damping: number, iterations: number) {
    const { pos, prev, free, links, rest } = this;
    const a: [number, number, number] = [0, 0, 0];
    const keep = 1 - damping;
    for (let i = 0; i < this.count; i++) {
      if (!free[i]) continue;
      accel(i, a);
      for (let k = 0; k < 3; k++) {
        const o = i * 3 + k;
        const v = (pos[o] - prev[o]) * keep;
        prev[o] = pos[o];
        pos[o] += v + a[k] * h * h;
      }
    }
    for (let it = 0; it < iterations; it++)
      for (let c = 0; c < rest.length; c++) {
        const i = links[c * 2];
        const j = links[c * 2 + 1];
        const w = free[i] + free[j];
        if (!w) continue;
        const dx = pos[j * 3] - pos[i * 3];
        const dy = pos[j * 3 + 1] - pos[i * 3 + 1];
        const dz = pos[j * 3 + 2] - pos[i * 3 + 2];
        const d = Math.hypot(dx, dy, dz) || 1e-6;
        const k = (d - rest[c]) / d / w;
        if (free[i]) {
          pos[i * 3] += dx * k;
          pos[i * 3 + 1] += dy * k;
          pos[i * 3 + 2] += dz * k;
        }
        if (free[j]) {
          pos[j * 3] -= dx * k;
          pos[j * 3 + 1] -= dy * k;
          pos[j * 3 + 2] -= dz * k;
        }
      }
  }
}

const G = 9.81;

/** Ballistic trajectory: where something thrown from p0 at v0 is after t seconds. */
export const ballistic = (p0: number, v0: number, t: number, falls = false) => p0 + v0 * t - (falls ? (G * t * t) / 2 : 0);

/** When it comes back down to `floor`. */
export const landingTime = (y0: number, vy: number, floor: number) => (vy + Math.sqrt(Math.max(0, vy * vy + 2 * G * (y0 - floor)))) / G;
