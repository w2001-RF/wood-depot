import { rng } from '../materials/textures';

/**
 * Hydraulic erosion: rain drops run downhill over a height field, dig where
 * they speed up and leave silt where they slow down. Returns heights in 0..1.
 * Deterministic; about 5 ms for 96 × 96.
 */
export function erodedHeights(n: number, seed: number, drops = 2600): Float32Array {
  const r = rng(seed);
  const h = new Float32Array(n * n);
  // starting ground: a few soft swells
  const waves = Array.from({ length: 9 }, (_, i) => ({ x: (r() - 0.5) * (2 + i), y: (r() - 0.5) * (2 + i), p: r() * 6.28, a: 1 / (1 + i * 0.7) }));
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) for (const w of waves) h[y * n + x] += Math.sin(((x * w.x + y * w.y) / n) * 6.28 + w.p) * w.a * 0.25 + (r() - 0.5) * 0.006;

  for (let d = 0; d < drops; d++) {
    let x = r() * (n - 2);
    let y = r() * (n - 2);
    let dx = 0;
    let dy = 0;
    let speed = 1;
    let water = 1;
    let silt = 0;
    for (let life = 0; life < 32; life++) {
      const ix = Math.floor(x);
      const iy = Math.floor(y);
      const fx = x - ix;
      const fy = y - iy;
      const o = iy * n + ix;
      const a = h[o];
      const b = h[o + 1];
      const c = h[o + n];
      const e = h[o + n + 1];
      const gx = (b - a) * (1 - fy) + (e - c) * fy;
      const gy = (c - a) * (1 - fx) + (e - b) * fx;
      const here = a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + e * fx * fy;
      dx = dx * 0.1 - gx * 0.9;
      dy = dy * 0.1 - gy * 0.9;
      const len = Math.hypot(dx, dy);
      if (len < 1e-7) break;
      dx /= len;
      dy /= len;
      x += dx;
      y += dy;
      if (x < 0 || y < 0 || x >= n - 1 || y >= n - 1) break;
      const jx = Math.floor(x);
      const jy = Math.floor(y);
      const ux = x - jx;
      const uy = y - jy;
      const q = jy * n + jx;
      const drop = h[q] * (1 - ux) * (1 - uy) + h[q + 1] * ux * (1 - uy) + h[q + n] * (1 - ux) * uy + h[q + n + 1] * ux * uy - here;
      const capacity = Math.max(-drop * speed * water * 4, 0.002);
      // positive: leave silt here. negative: dig, but never deeper than the fall
      const move = silt > capacity || drop > 0 ? (drop > 0 ? Math.min(drop, silt) : (silt - capacity) * 0.3) : -Math.min((capacity - silt) * 0.3, -drop);
      silt -= move;
      h[o] += move * (1 - fx) * (1 - fy);
      h[o + 1] += move * fx * (1 - fy);
      h[o + n] += move * (1 - fx) * fy;
      h[o + n + 1] += move * fx * fy;
      speed = Math.sqrt(Math.max(0.01, speed * speed - drop * 4));
      water *= 0.97;
    }
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of h) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  return h.map((v) => (v - lo) / (hi - lo));
}
