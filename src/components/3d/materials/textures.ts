import * as THREE from 'three';
import { TONES } from '../../../config/woodTones';
import { useCatalogStore } from '../../../stores/catalogStore';
import type { WoodTone } from '../../../types';

/**
 * Procedural canvas textures — no downloads, so the depot works offline and in
 * sandboxed frames. Each generator is deterministic (seeded).
 */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w: number, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  return { c, ctx };
}

function finish(c: HTMLCanvasElement, repeat = true, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}


function grainNoise(ctx: CanvasRenderingContext2D, w: number, h: number, amount: number, rand: () => number) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * amount;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * PBR maps of one material, all tiling alike.
 * `surface` packs three maps in the channels three.js reads for each of them:
 * R = cavity (ambient occlusion), G = roughness, B = metalness.
 */
export interface PbrMaps {
  map: THREE.CanvasTexture;
  normal: THREE.CanvasTexture | null;
  surface: THREE.CanvasTexture | null;
}

const byte = (v: number) => (v <= 0 ? 0 : v >= 1 ? 255 : v * 255);

/** Tangent-space normal map from the height kept in the red channel of a canvas. */
function normalsFrom(height: HTMLCanvasElement, strength: number) {
  const w = height.width;
  const h = height.height;
  const from = height.getContext('2d')!.getImageData(0, 0, w, h).data;
  const { c, ctx } = canvas(w, h);
  const img = ctx.createImageData(w, h);
  const d = img.data;
  // slopes per tile, not per pixel: same relief whatever the texture size
  const kx = (strength * w) / 512 / 255;
  const ky = (strength * h) / 512 / 255;
  for (let y = 0, i = 0; y < h; y++) {
    const up = ((y + h - 1) % h) * w;
    const down = ((y + 1) % h) * w;
    for (let x = 0; x < w; x++, i += 4) {
      const nx = (from[(y * w + ((x + w - 1) % w)) * 4] - from[(y * w + ((x + 1) % w)) * 4]) * kx;
      const ny = (from[(down + x) * 4] - from[(up + x) * 4]) * ky;
      const k = 127.5 / Math.sqrt(nx * nx + ny * ny + 1);
      d[i] = nx * k + 127.5;
      d[i + 1] = ny * k + 127.5;
      d[i + 2] = k + 127.5;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finish(c, true, false);
}

/** Completes a colour texture with a height/roughness/metalness canvas. */
function pbr(map: THREE.CanvasTexture, data: HTMLCanvasElement | null, strength: number): PbrMaps {
  return { map, normal: data && normalsFrom(data, strength), surface: data && finish(data, true, false) };
}

/**
 * Derives the physical surface of a drawn colour texture. `read` gets each
 * pixel (luminance and warmth 0..1, position) and returns [height, roughness, metalness].
 */
export function surfaceFrom(map: THREE.CanvasTexture, strength: number, read: (lum: number, warmth: number, u: number, v: number) => [number, number, number]): PbrMaps {
  const src = map.image as HTMLCanvasElement;
  const w = src.width;
  const h = src.height;
  const from = src.getContext('2d')!.getImageData(0, 0, w, h).data;
  const { c, ctx } = canvas(w, h);
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i += 4) {
      const lum = (from[i] * 0.3 + from[i + 1] * 0.59 + from[i + 2] * 0.11) / 255;
      const [height, rough, metal] = read(lum, (from[i] - from[i + 2]) / 255, x / w, y / h);
      d[i] = byte(height);
      d[i + 1] = byte(rough);
      d[i + 2] = byte(metal);
      d[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  return pbr(map, c, strength);
}

const TAU = Math.PI * 2;
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** signed distance on a 0..1 tile */
const wrap = (d: number) => d - Math.round(d);

/** Smooth value noise that tiles over nu × nv cells. */
function tileNoise(nu: number, nv: number, rand: () => number) {
  const g = Float32Array.from({ length: nu * nv }, () => rand());
  return (u: number, v: number) => {
    const x = (u - Math.floor(u)) * nu;
    const y = (v - Math.floor(v)) * nv;
    const x0 = Math.floor(x) % nu;
    const y0 = Math.floor(y) % nv;
    const x1 = (x0 + 1) % nu;
    const y1 = (y0 + 1) % nv;
    let fx = x - Math.floor(x);
    let fy = y - Math.floor(y);
    fx *= fx * (3 - 2 * fx);
    fy *= fy * (3 - 2 * fy);
    const a = g[y0 * nu + x0] + (g[y0 * nu + x1] - g[y0 * nu + x0]) * fx;
    const b = g[y1 * nu + x0] + (g[y1 * nu + x1] - g[y1 * nu + x0]) * fx;
    return a + (b - a) * fy;
  };
}

interface GrainSpec {
  tone: WoodTone;
  /** pixels along the grain, and across it */
  along: number;
  across: number;
  seed: number;
  rings: number;
  knots: number;
  /** strength of the circular-saw ridges (0 = peeled, not sawn) */
  kerf: number;
  /** grain runs down the canvas instead of across it */
  vertical?: boolean;
  relief: boolean;
}

/**
 * Wood computed as a field of growth rings rather than drawn strokes: the rings
 * bend around the knots, the hard latewood stands proud of the soft earlywood,
 * and saw ridges cross the grain. Tiles in both directions, so every board can
 * start anywhere in it (see boardUv.ts) without a visible joint.
 */
function grainMaps({ tone, along, across, seed, rings, knots, kerf, vertical = false, relief }: GrainSpec): { map: THREE.CanvasTexture; data: HTMLCanvasElement | null } {
  const r = rng(seed);
  const col = TONES[tone];
  const light = rgb(col.light);
  const base = rgb(col.base);
  const dark = rgb(col.dark);
  const W = vertical ? across : along;
  const H = vertical ? along : across;
  const { c, ctx } = canvas(W, H);
  const img = ctx.createImageData(W, H);
  const d = img.data;
  const rel = relief ? canvas(W, H) : null;
  const relImg = rel?.ctx.createImageData(W, H);
  const rd = relImg?.data;

  const fibre = tileNoise(10, Math.round(across / 2.2), r);
  const pores = tileNoise(Math.round(along / 9), Math.round(across / 2), r);
  const patch = tileNoise(3, 5, r);
  const bow = tileNoise(3, 4, r);
  const sway = tileNoise(7, 9, r);
  const ringTone = Float32Array.from({ length: rings }, () => 0.45 + r() * 0.55);
  const p1 = r() * TAU;
  const p2 = r() * TAU;
  const ridges = Math.round(along / 7);
  const ridgeDepth = Float32Array.from({ length: ridges }, () => 0.3 + r() * 0.7);
  const ks = Array.from({ length: knots }, () => ({ u: r(), v: r(), s: 0.0055 + r() * 0.0075 }));

  for (let j = 0; j < across; j++) {
    const v = j / across;
    const spacing = (Math.sin(TAU * 2 * v + p1) * 1.6 + Math.sin(TAU * 5 * v + p2) * 0.7) * (rings / 60);
    const sawBow = 0.012 * Math.sin(TAU * v);
    for (let i = 0; i < along; i++) {
      const u = i / along;
      let shift = (bow(u, v) - 0.5) * 0.085 + (sway(u, v) - 0.5) * 0.014;
      let core = 0; // 1 inside a knot
      let halo = 0;
      for (const k of ks) {
        const du = wrap(u - k.u);
        if (du > 0.12 || du < -0.12) continue;
        const dv = wrap(v - k.v);
        if (dv > 0.1 || dv < -0.1) continue;
        const a = du / (k.s * 1.35);
        const b = dv / k.s;
        const q = a * a + b * b;
        // the trunk grew around the branch: rings are pushed aside, then close again
        shift -= (dv >= 0 ? 1 : -1) * k.s * 1.5 * Math.exp(-(a * a) / 7) * Math.exp(-Math.abs(b) / 3.2);
        if (q < 1.25) core = Math.max(core, q < 0.8 ? 1 : (1.25 - q) / 0.45);
        halo = Math.max(halo, Math.exp(-q / 5));
      }
      const phase = (v + shift) * rings + spacing;
      const n = Math.floor(phase);
      const f = phase - n;
      // earlywood darkens slowly into latewood, then the next spring starts abruptly
      const late = (f < 0.9 ? Math.pow(f / 0.9, 2.6) : (1 - f) * 10) * ringTone[((n % rings) + rings) % rings];
      const fib = fibre(u, v) - 0.5;
      const pore = pores(u, v);
      const speck = pore > 0.8 ? (pore - 0.8) * 1.6 : 0;
      const ridgePos = (((u + sawBow) % 1) + 1) * ridges;
      const ridgeN = Math.floor(ridgePos) % ridges;
      const saw = kerf * ridgeDepth[ridgeN] * (0.5 - 0.5 * Math.cos(TAU * (ridgePos - Math.floor(ridgePos))));
      const drift = patch(u, v);

      let t = late * 0.62 + halo * 0.35 + speck + fib * 0.34 + saw * 0.06;
      if (core > 0) t += core * (0.75 + 0.25 * Math.sin(f * TAU));
      const shade = 1 + (r() - 0.5) * 0.05;
      const o = (vertical ? i * W + j : j * W + i) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const ground = light[ch] + (base[ch] - light[ch]) * (0.15 + drift * 1.1);
        d[o + ch] = (ground + (dark[ch] - ground) * (t < 0 ? t * 0.5 : t)) * shade;
      }
      d[o + 3] = 255;
      if (rd) {
        rd[o] = byte(0.42 + late * 0.2 + fib * 0.26 - speck * 0.5 + saw * 0.13 - core * 0.12);
        rd[o + 1] = byte(0.86 - late * 0.14 + fib * 0.12 - core * 0.26 + saw * 0.06);
        rd[o + 3] = 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  if (rel && relImg) rel.ctx.putImageData(relImg, 0, 0);
  return { map: finish(c), data: rel && rel.c };
}

/** Rough-sawn face, grain along U. One tile is 1.1 m square, finer across the grain than along it. */
export function woodSideTexture(tone: WoodTone, size: number, seed: number, relief = true): PbrMaps {
  const { map, data } = grainMaps({ tone, along: size, across: size * 2, seed, rings: 84, knots: 9, kerf: 1, relief });
  return pbr(map, data, 2.2);
}

/** One timber end: growth rings around an off-centre pith, with drying checks. */
function drawBoardEnd(ctx: CanvasRenderingContext2D, size: number, col: (typeof TONES)[WoodTone], r: () => number) {
  // end grain drinks light: darker than the faces, and darker still at the heart
  ctx.fillStyle = col.base;
  ctx.fillRect(0, 0, size, size);
  const cx = size * (0.2 + r() * 0.6);
  const cy = size * (r() < 0.5 ? -0.3 : 1.3) * (0.6 + r() * 0.5);
  for (let i = 0; i < 70; i++) {
    ctx.beginPath();
    ctx.arc(cx, cy, i * size * 0.035 + r() * 3, 0, TAU);
    ctx.strokeStyle = `rgba(96,52,18,${0.2 + r() * 0.36})`;
    ctx.lineWidth = 1 + r() * size * 0.012;
    ctx.stroke();
  }
  const ex = Math.max(0, Math.min(size, cx));
  const ey = Math.max(0, Math.min(size, cy));
  for (let i = 0; i < 2 + Math.floor(r() * 3); i++) {
    const ang = Math.atan2(size * 0.5 - ey, size * 0.5 - ex) + (r() - 0.5) * 1.2;
    const len = size * (0.35 + r() * 0.5);
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex + Math.cos(ang) * len, ey + Math.sin(ang) * len);
    ctx.strokeStyle = 'rgba(35,18,6,0.6)';
    ctx.lineWidth = 1 + r() * 2;
    ctx.stroke();
  }
  // the rounded edge turns away from the light, which separates board from board
  for (const [x0, y0, x1, y1] of [[0, 0, 0.16, 0], [1, 0, 0.84, 0], [0, 0, 0, 0.2], [0, 1, 0, 0.8]]) {
    const edge = ctx.createLinearGradient(x0 * size, y0 * size, x1 * size, y1 * size);
    edge.addColorStop(0, 'rgba(50,26,10,0.6)');
    edge.addColorStop(1, 'rgba(50,26,10,0)');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, size, size);
  }
}

/** One log end: full rings around the pith, dark heartwood, star checks and a bark rim. */
function drawLogEnd(ctx: CanvasRenderingContext2D, size: number, col: (typeof TONES)[WoodTone], r: () => number) {
  ctx.fillStyle = col.light;
  ctx.fillRect(0, 0, size, size);
  const c = size / 2;
  const px = c + (r() - 0.5) * size * 0.12;
  const py = c + (r() - 0.5) * size * 0.12;
  const heart = ctx.createRadialGradient(px, py, 0, px, py, size * 0.36);
  heart.addColorStop(0, col.dark);
  heart.addColorStop(0.75, col.base);
  heart.addColorStop(1, `${col.base}00`);
  ctx.fillStyle = heart;
  ctx.fillRect(0, 0, size, size);
  for (let i = 1; i < 22; i++) {
    const k = i / 22;
    ctx.beginPath();
    // rings start at the pith and settle on the centre of the log
    ctx.ellipse(px + (c - px) * k, py + (c - py) * k, k * size * 0.5, k * size * (0.48 + r() * 0.02), r() * 3, 0, TAU);
    ctx.strokeStyle = `rgba(70,36,14,${0.2 + r() * 0.3})`;
    ctx.lineWidth = 0.8 + r() * size * 0.01;
    ctx.stroke();
  }
  const checks = 4 + Math.floor(r() * 4);
  for (let i = 0; i < checks; i++) {
    const a = (i / checks) * TAU + r() * 0.7;
    const len = size * (0.2 + r() * 0.26);
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len);
    ctx.strokeStyle = 'rgba(28,14,6,0.6)';
    ctx.lineWidth = 0.8 + r() * size * 0.014;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(c, c, size * 0.47, 0, TAU);
  ctx.strokeStyle = 'rgba(58,34,20,0.75)';
  ctx.lineWidth = size * 0.045;
  ctx.stroke();
}

/**
 * End grain atlas, 2 × 2: two board ends on top, two log ends below. Each piece
 * picks a column and a mirroring (boardUv.ts), so a pile shows many different ends.
 */
export function endGrainTexture(tone: WoodTone, size: number, seed: number) {
  const { c, ctx } = canvas(size);
  const col = TONES[tone];
  const r = rng(seed);
  const cell = size / 2;
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.beginPath();
    ctx.rect((i % 2) * cell, i < 2 ? 0 : cell, cell, cell);
    ctx.clip();
    ctx.translate((i % 2) * cell, i < 2 ? 0 : cell);
    (i < 2 ? drawBoardEnd : drawLogEnd)(ctx, cell, col, r);
    // cross-cut saw marks
    for (let y = 0; y < cell; y += 3) {
      ctx.fillStyle = `rgba(0,0,0,${r() * 0.05})`;
      ctx.fillRect(0, y, cell, 1);
    }
    ctx.restore();
  }
  grainNoise(ctx, size, size, 18, r);
  return finish(c, false);
}

/** Peeled pole: grain along V, circumference along U, with bark remnants and long drying cracks. */
export function poleTexture(tone: WoodTone, size: number, seed: number, relief = true): PbrMaps {
  const maps = grainMaps({ tone, along: size, across: size, seed, rings: 22, knots: 4, kerf: 0, vertical: true, relief });
  const colour = (maps.map.image as HTMLCanvasElement).getContext('2d')!;
  const surface = maps.data && maps.data.getContext('2d')!;
  const r = rng(seed + 99);
  /** same stroke in colour and in relief, repeated across the tile edges */
  const both = (x: number, y: number, style: string, height: string, draw: (ctx: CanvasRenderingContext2D) => void) => {
    for (const [ctx, paint] of [[colour, style], [surface, height]] as const) {
      if (!ctx) continue;
      ctx.fillStyle = ctx.strokeStyle = paint;
      for (const ox of [x, x - size])
        for (const oy of [y, y - size]) {
          ctx.save();
          ctx.translate(ox, oy);
          draw(ctx);
          ctx.restore();
        }
    }
  };
  // bark left by the peeler stands proud of the wood and is rougher
  for (let i = 0; i < 16; i++) {
    const w = 3 + r() * 9;
    const h = (20 + r() * size * 0.28) / 2;
    const bend = (r() - 0.5) * 8;
    both(r() * size, r() * size, `rgba(66,42,27,${0.35 + r() * 0.4})`, 'rgba(210,250,0,0.55)', (ctx) => {
      ctx.beginPath();
      ctx.moveTo(0, -h);
      ctx.quadraticCurveTo(w + bend, 0, 0, h);
      ctx.quadraticCurveTo(-w + bend, 0, 0, -h);
      ctx.fill();
    });
  }
  // longitudinal drying cracks
  for (let i = 0; i < 26; i++) {
    const a = (r() - 0.5) * 6;
    const b = (r() - 0.5) * 8;
    const len = size * (0.12 + r() * 0.3);
    const wide = 0.8 + r() * 1.8;
    both(r() * size, r() * size, `rgba(35,22,12,${0.3 + r() * 0.35})`, 'rgba(0,255,0,0.7)', (ctx) => {
      ctx.lineWidth = wide;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(a, len * 0.3, -a, len * 0.7, b, len);
      ctx.stroke();
    });
  }
  maps.map.needsUpdate = true;
  return pbr(maps.map, maps.data, 3);
}

/**
 * Worn paint: hand-rubbed, scratched and chipped, mostly neutral so the material
 * colour tints it. Chips show bare steel (metal, smoother, slightly sunken).
 */
export function wornPaintTexture(size: number, seed: number): PbrMaps {
  const { c, ctx } = canvas(size);
  const r = rng(seed);
  ctx.fillStyle = '#f2f2f2';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 40; i++) {
    const x = r() * size;
    const y = r() * size;
    const rad = size * (0.05 + r() * 0.14);
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, `rgba(${r() < 0.6 ? '150,140,125' : '255,255,255'},0.16)`);
    g.addColorStop(1, 'rgba(200,200,200,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // rust-brown chips and scratches: recognised by their warmth in the surface map
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = `rgba(150,104,70,${0.5 + r() * 0.4})`;
    ctx.beginPath();
    ctx.ellipse(r() * size, r() * size, 0.8 + r() * 2.6, 0.8 + r() * 1.8, r() * 3, 0, TAU);
    ctx.fill();
  }
  for (let i = 0; i < 12; i++) {
    const x = r() * size;
    const y = r() * size;
    ctx.strokeStyle = `rgba(160,118,84,${0.25 + r() * 0.3})`;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (r() - 0.5) * size * 0.2, y + (r() - 0.5) * size * 0.1);
    ctx.stroke();
  }
  grainNoise(ctx, size, size, 8, r);
  return surfaceFrom(finish(c), 1.2, (lum, warmth) => {
    const chip = Math.min(1, Math.max(0, (warmth - 0.08) * 5));
    return [0.6 + (lum - 0.9) * 0.4 - chip * 0.25, 0.48 + (0.95 - lum) * 1.1 + chip * 0.12, chip * 0.7];
  });
}

/** Polished-trowel concrete with slab joints every tile. */
export function concreteTexture(size: number, seed = 7) {
  const { c, ctx } = canvas(size);
  const r = rng(seed);
  ctx.fillStyle = '#a49c90';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 140; i++) {
    const x = r() * size;
    const y = r() * size;
    const rad = 10 + r() * size * 0.12;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const v = r() < 0.5 ? '90,84,76' : '190,182,170';
    g.addColorStop(0, `rgba(${v},${0.08 + r() * 0.1})`);
    g.addColorStop(1, `rgba(${v},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // tyre / pallet scuffs
  for (let i = 0; i < 10; i++) {
    ctx.strokeStyle = `rgba(40,35,30,${0.04 + r() * 0.05})`;
    ctx.lineWidth = 6 + r() * 10;
    ctx.beginPath();
    const y = r() * size;
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(size * 0.3, y + (r() - 0.5) * 80, size * 0.6, y + (r() - 0.5) * 80, size, y + (r() - 0.5) * 40);
    ctx.stroke();
  }
  // hairline cracks
  for (let i = 0; i < 5; i++) {
    let x = r() * size;
    let y = r() * size;
    ctx.strokeStyle = `rgba(40,36,32,${0.25 + r() * 0.25})`;
    ctx.lineWidth = 0.8 + r() * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 9; k++) {
      x += (r() - 0.4) * 34;
      y += (r() - 0.5) * 34;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // oil and water stains where trucks and forklifts park
  for (let i = 0; i < 6; i++) {
    const x = r() * size;
    const y = r() * size;
    const rad = 14 + r() * 38;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, `rgba(30,26,22,${0.18 + r() * 0.14})`);
    g.addColorStop(1, 'rgba(30,26,22,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // exposed aggregate
  for (let i = 0; i < 700; i++) {
    ctx.fillStyle = `rgba(${r() < 0.5 ? '120,112,100' : '205,196,182'},${0.2 + r() * 0.3})`;
    ctx.fillRect(r() * size, r() * size, 1 + r() * 2.2, 1 + r() * 2.2);
  }
  // sawdust patches
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(200,160,100,${0.05 + r() * 0.08})`;
    ctx.beginPath();
    ctx.ellipse(r() * size, r() * size, 4 + r() * 22, 3 + r() * 10, r() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(55,50,45,0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);
  grainNoise(ctx, size, size, 22, r);
  return finish(c);
}

/** Compacted sandy earth for the yards and the open-air courtyard. */
export function groundTexture(size: number, seed = 11) {
  const { c, ctx } = canvas(size);
  const r = rng(seed);
  ctx.fillStyle = '#b89a72';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 260; i++) {
    const x = r() * size;
    const y = r() * size;
    const rad = 6 + r() * 40;
    ctx.fillStyle = r() < 0.5 ? `rgba(120,92,60,${0.05 + r() * 0.08})` : `rgba(220,198,160,${0.05 + r() * 0.08})`;
    ctx.beginPath();
    ctx.ellipse(x, y, rad, rad * (0.4 + r() * 0.6), r() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(${r() < 0.5 ? '90,70,50' : '240,225,200'},${0.25 + r() * 0.3})`;
    ctx.fillRect(r() * size, r() * size, 1 + r() * 2, 1 + r() * 2);
  }
  // tyre ruts left by delivery trucks
  for (const off of [0.3, 0.38]) {
    ctx.strokeStyle = 'rgba(90,68,46,0.16)';
    ctx.lineWidth = size * 0.035;
    ctx.beginPath();
    ctx.moveTo(0, size * off);
    ctx.bezierCurveTo(size * 0.3, size * (off + 0.06), size * 0.65, size * (off - 0.05), size, size * off);
    ctx.stroke();
  }
  // pebbles with a lit edge
  for (let i = 0; i < 160; i++) {
    const x = r() * size;
    const y = r() * size;
    const rad = 1.5 + r() * 4;
    ctx.fillStyle = `rgba(${r() < 0.5 ? '150,130,104' : '110,94,76'},0.8)`;
    ctx.beginPath();
    ctx.ellipse(x, y, rad, rad * 0.7, r() * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,240,215,0.35)';
    ctx.fillRect(x - rad * 0.5, y - rad * 0.55, rad * 0.8, 1);
  }
  // dry grass tufts
  for (let i = 0; i < 50; i++) {
    const x = r() * size;
    const y = r() * size;
    ctx.strokeStyle = `rgba(${110 + r() * 40},${120 + r() * 30},60,0.6)`;
    ctx.lineWidth = 1;
    for (let b = 0; b < 4; b++) {
      ctx.beginPath();
      ctx.moveTo(x + b * 1.5, y);
      ctx.lineTo(x + b * 1.5 + (r() - 0.5) * 5, y - 4 - r() * 6);
      ctx.stroke();
    }
  }
  grainNoise(ctx, size, size, 26, r);
  return finish(c);
}

/** Depot flag: woven cloth in the house green with an ochre band. */
export function flagTexture() {
  const { c, ctx } = canvas(256, 160);
  ctx.fillStyle = '#1f4a37';
  ctx.fillRect(0, 0, 256, 160);
  ctx.fillStyle = '#c99a2e';
  ctx.fillRect(0, 112, 256, 20);
  // stacked boards, the site's emblem
  ctx.fillStyle = '#efe6d4';
  for (const [x, y, w] of [[104, 30, 48], [92, 50, 72], [80, 70, 96]]) ctx.fillRect(x, y, w, 13);
  for (let i = 0; i < 256; i += 2) {
    ctx.fillStyle = 'rgba(0,0,0,0.07)';
    ctx.fillRect(i, 0, 1, 160);
    if (i < 160) ctx.fillRect(0, i, 256, 1);
  }
  return finish(c, false);
}

/** Corrugated sheet (colour + matching bump). */
export function corrugatedTexture(size: number, color: string, ribs = 16) {
  const { c, ctx } = canvas(size);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);
  const step = size / ribs;
  for (let i = 0; i < ribs; i++) {
    const g = ctx.createLinearGradient(i * step, 0, (i + 1) * step, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.18)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.10)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.02)');
    g.addColorStop(1, 'rgba(0,0,0,0.18)');
    ctx.fillStyle = g;
    ctx.fillRect(i * step, 0, step, size);
  }
  const r = rng(3);
  // rain streaks and rust running down from the fixings
  for (let i = 0; i < 46; i++) {
    const x = r() * size;
    const y = r() * size * 0.6;
    const g = ctx.createLinearGradient(0, y, 0, y + 60 + r() * 120);
    g.addColorStop(0, `rgba(${r() < 0.5 ? '120,70,40' : '90,80,70'},${0.08 + r() * 0.12})`);
    g.addColorStop(1, 'rgba(110,80,50,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, 1.5 + r() * 4, 60 + r() * 120);
  }
  // self-drilling screws on every crest, top and bottom of the sheet
  for (let i = 0; i < ribs; i++) {
    for (const y of [size * 0.06, size * 0.94]) {
      ctx.fillStyle = 'rgba(40,40,38,0.55)';
      ctx.beginPath();
      ctx.arc(i * step + step * 0.45, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // dust gathering toward the bottom edge
  const dust = ctx.createLinearGradient(0, size * 0.65, 0, size);
  dust.addColorStop(0, 'rgba(120,96,70,0)');
  dust.addColorStop(1, 'rgba(120,96,70,0.2)');
  ctx.fillStyle = dust;
  ctx.fillRect(0, size * 0.65, size, size * 0.35);
  grainNoise(ctx, size, size, 10, r);
  return finish(c);
}

/** Rendered concrete block lower wall. */
export function blockWallTexture(size: number) {
  const { c, ctx } = canvas(size);
  const r = rng(5);
  ctx.fillStyle = '#d6cbb8';
  ctx.fillRect(0, 0, size, size);
  const rows = 6;
  const bh = size / rows;
  for (let row = 0; row < rows; row++) {
    const off = row % 2 ? size / 6 : 0;
    for (let x = -off; x < size; x += size / 3) {
      ctx.fillStyle = `rgba(${150 + r() * 40},${140 + r() * 30},${120 + r() * 30},0.25)`;
      ctx.fillRect(x + 2, row * bh + 2, size / 3 - 4, bh - 4);
    }
    ctx.fillStyle = 'rgba(90,80,65,0.35)';
    ctx.fillRect(0, row * bh, size, 2);
  }
  // rising damp: darker, stained toward the foot of the wall
  const damp = ctx.createLinearGradient(0, size * 0.55, 0, size);
  damp.addColorStop(0, 'rgba(90,70,50,0)');
  damp.addColorStop(1, 'rgba(90,70,50,0.28)');
  ctx.fillStyle = damp;
  ctx.fillRect(0, size * 0.55, size, size * 0.45);
  // white salt bloom and chipped render
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = `rgba(245,240,228,${0.1 + r() * 0.15})`;
    ctx.beginPath();
    ctx.ellipse(r() * size, r() * size, 3 + r() * 14, 2 + r() * 8, r() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = `rgba(150,138,118,${0.35 + r() * 0.25})`;
    ctx.fillRect(r() * size, r() * size, 3 + r() * 6, 2 + r() * 5);
  }
  grainNoise(ctx, size, size, 16, r);
  return finish(c);
}

/** Woven polypropylene charcoal sack with a printed label. */
export function sackTexture(size: number, kg: string) {
  const { c, ctx } = canvas(size);
  ctx.fillStyle = '#ece4d2';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < size; i += 3) {
    ctx.fillStyle = 'rgba(150,135,110,0.18)';
    ctx.fillRect(i, 0, 1, size);
    ctx.fillRect(0, i, size, 1);
  }
  // pillow shading: filled sacks are lighter on the belly, darker at the folds
  const belly = ctx.createLinearGradient(0, 0, size, 0);
  belly.addColorStop(0, 'rgba(60,45,30,0.28)');
  belly.addColorStop(0.5, 'rgba(255,255,255,0.08)');
  belly.addColorStop(1, 'rgba(60,45,30,0.28)');
  ctx.fillStyle = belly;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#1f3a2e';
  ctx.fillRect(size * 0.08, size * 0.3, size * 0.84, size * 0.4);
  ctx.fillStyle = '#f2eadb';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${size * 0.1}px "Big Shoulders Display", Impact, sans-serif`;
  ctx.fillText('CHARBON DE BOIS', size / 2, size * 0.43);
  ctx.font = `700 ${size * 0.12}px "Noto Kufi Arabic", Tahoma, sans-serif`;
  ctx.fillText(`فحم · ${kg}`, size / 2, size * 0.58);
  // stitched top seam and charcoal dust
  ctx.strokeStyle = 'rgba(70,60,45,0.7)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(size * 0.03, size * 0.07);
  ctx.lineTo(size * 0.97, size * 0.07);
  ctx.stroke();
  ctx.setLineDash([]);
  const r = rng(size + kg.length);
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = `rgba(20,16,14,${0.05 + r() * 0.12})`;
    ctx.beginPath();
    ctx.ellipse(r() * size, size * (0.55 + r() * 0.45), 2 + r() * 12, 1 + r() * 6, r() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  return finish(c, false);
}

/**
 * Painted timber sign board: French headline, Arabic sub-line, zone code tile.
 * Text is drawn on canvas so Arabic shapes and RTL work without font files.
 */
export function signTexture(fr: string, ar: string, code: string, accent: string) {
  const W = 1024;
  const Hh = 300;
  const { c, ctx } = canvas(W, Hh);
  ctx.fillStyle = '#231710';
  ctx.fillRect(0, 0, W, Hh);
  const r = rng(fr.length * 31);
  for (let i = 0; i < 60; i++) {
    ctx.strokeStyle = `rgba(255,220,170,${0.02 + r() * 0.04})`;
    ctx.beginPath();
    const y = r() * Hh;
    ctx.moveTo(0, y);
    ctx.lineTo(W, y + (r() - 0.5) * 6);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(236,223,200,0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(14, 14, W - 28, Hh - 28);
  ctx.fillStyle = accent;
  ctx.fillRect(40, 48, 150, Hh - 96);
  ctx.fillStyle = '#f6f1e7';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 120px "Big Shoulders Display", Impact, sans-serif`;
  ctx.fillText(code, 115, Hh / 2 + 6);
  ctx.textAlign = 'left';
  ctx.font = `800 ${fr.length > 16 ? 86 : 104}px "Big Shoulders Display", "Arial Narrow", Impact, sans-serif`;
  ctx.fillText(fr.toUpperCase(), 230, 116, W - 270);
  ctx.fillStyle = '#d9c3a0';
  ctx.font = `700 58px "Noto Kufi Arabic", Tahoma, sans-serif`;
  ctx.textAlign = 'right';
  ctx.direction = 'rtl';
  ctx.fillText(ar, W - 46, 214);
  return finish(c, false);
}

/** Printed fabric banner (seasonal). */
export function bannerTexture(line1: string, line2: string) {
  const { c, ctx } = canvas(1024, 384);
  const g = ctx.createLinearGradient(0, 0, 0, 384);
  g.addColorStop(0, '#1f3a2e');
  g.addColorStop(1, '#173026');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 384);
  ctx.strokeStyle = '#d9c3a0';
  ctx.lineWidth = 6;
  ctx.setLineDash([22, 14]);
  ctx.strokeRect(24, 24, 976, 336);
  ctx.setLineDash([]);
  ctx.fillStyle = '#f6f1e7';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${line1.length > 26 ? 66 : 84}px "Big Shoulders Display", Impact, sans-serif`;
  ctx.fillText(line1.toUpperCase(), 512, 150, 940);
  ctx.fillStyle = '#e9c98f';
  ctx.font = `700 64px "Noto Kufi Arabic", Tahoma, sans-serif`;
  ctx.direction = 'rtl';
  ctx.fillText(line2, 512, 262, 940);
  return finish(c, false);
}

/** Painted floor marking (zone code + name) — reads at walking height. */
export function floorLabelTexture(code: string, text: string) {
  const { c, ctx } = canvas(1024, 256);
  ctx.clearRect(0, 0, 1024, 256);
  ctx.fillStyle = 'rgba(246,241,231,0.78)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `900 150px "Big Shoulders Display", Impact, sans-serif`;
  ctx.fillText(code, 20, 136);
  ctx.font = `800 96px "Big Shoulders Display", Impact, sans-serif`;
  ctx.fillText(text.toUpperCase(), 160, 140, 850);
  const t = finish(c, false);
  return t;
}

/** Soft vertical gradient used for light shafts and the guidance beacon. */
export function shaftTexture() {
  const { c, ctx } = canvas(64, 256);
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(255,240,205,0.9)');
  g.addColorStop(0.6, 'rgba(255,230,190,0.35)');
  g.addColorStop(1, 'rgba(255,230,190,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 256);
  const h = ctx.createLinearGradient(0, 0, 64, 0);
  h.addColorStop(0, 'rgba(0,0,0,1)');
  h.addColorStop(0.5, 'rgba(0,0,0,0)');
  h.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = h;
  ctx.fillRect(0, 0, 64, 256);
  return finish(c, false);
}

/** Eucalyptus trunk: pale smooth bark peeling in long strips (wraps around, long along V). */
export function barkTexture(seed = 17) {
  const W = 128;
  const H = 512;
  const { c, ctx } = canvas(W, H);
  const r = rng(seed);
  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, '#cfc6b4');
  g.addColorStop(0.5, '#ddd5c4');
  g.addColorStop(1, '#cfc6b4');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 70; i++) {
    const x = r() * W;
    const y = r() * H;
    const h = 30 + r() * 160;
    const w = 3 + r() * 12;
    ctx.fillStyle = r() < 0.55 ? `rgba(120,96,70,${0.12 + r() * 0.2})` : `rgba(150,160,130,${0.1 + r() * 0.16})`;
    ctx.beginPath();
    ctx.ellipse(x, y, w, h / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,44,30,0.28)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.6, y - h * 0.4);
    ctx.lineTo(x - w * 0.5, y + h * 0.4);
    ctx.stroke();
  }
  // ribbons of bark hanging from the trunk, darker at the base
  const base = ctx.createLinearGradient(0, H * 0.75, 0, H);
  base.addColorStop(0, 'rgba(70,52,36,0)');
  base.addColorStop(1, 'rgba(70,52,36,0.5)');
  ctx.fillStyle = base;
  ctx.fillRect(0, H * 0.75, W, H * 0.25);
  grainNoise(ctx, W, H, 12, r);
  return finish(c);
}

/** Hanging spray of eucalyptus leaves on a transparent card: long, curved, silver-green. */
export function leafSprayTexture(size = 256, seed = 23) {
  const { c, ctx } = canvas(size);
  const r = rng(seed);
  // nearly invisible leaf green everywhere, so shrunken copies do not get black outlines
  ctx.fillStyle = 'rgba(96,118,78,0.02)';
  ctx.fillRect(0, 0, size, size);
  const palette = ['#5f7a52', '#6f8a63', '#82997a', '#4d6741', '#93a88a', '#58724a', '#8a9a5e'];
  const leaf = (x: number, y: number, a: number, len: number) => {
    const w = len * (0.13 + r() * 0.06);
    const bend = (r() - 0.5) * len * 0.35;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.fillStyle = palette[Math.floor(r() * palette.length)];
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.45, bend - w, len, bend * 0.6);
    ctx.quadraticCurveTo(len * 0.45, bend + w, 0, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(214,222,180,0.35)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.45, bend, len * 0.95, bend * 0.6);
    ctx.stroke();
    ctx.restore();
  };
  for (let s = 0; s < 9; s++) {
    // twigs fan out from the top of the card and droop
    let x = size * (0.5 + (r() - 0.5) * 0.3);
    let y = size * 0.06;
    let a = Math.PI / 2 + (s / 8 - 0.5) * 2.1;
    for (let i = 0; i < 15; i++) {
      const nx = x + Math.cos(a) * size * 0.054;
      const ny = y + Math.sin(a) * size * 0.054;
      ctx.strokeStyle = '#6d5a43';
      ctx.lineWidth = 2 - i * 0.1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(nx, ny);
      ctx.stroke();
      x = nx;
      y = ny;
      a += (Math.PI / 2 - a) * 0.12 + (r() - 0.5) * 0.25;
      if (x < size * 0.1 || x > size * 0.9 || y > size * 0.84) break;
      for (const side of [-1, 1]) if (r() < 0.9) leaf(x, y, a + side * (0.35 + r() * 0.6), Math.min(size * (0.09 + r() * 0.08), size * 0.97 - y));
    }
  }
  return finish(c, false);
}

/** Broad, lobed leaves on a transparent card: trellised vines and greenhouse crops. */
export function vineLeafTexture(size = 256, seed = 61) {
  const { c, ctx } = canvas(size);
  const r = rng(seed);
  ctx.fillStyle = 'rgba(78,112,48,0.02)';
  ctx.fillRect(0, 0, size, size);
  const palette = ['#4f7a34', '#5f8c3d', '#3f672b', '#74994a', '#56813a', '#86a552'];
  for (let i = 0; i < 20; i++) {
    const len = size * (0.11 + r() * 0.06);
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * size * 0.32;
    ctx.save();
    ctx.translate(size / 2 + Math.cos(a) * d, size / 2 + Math.sin(a) * d);
    ctx.rotate(Math.PI / 2 + (r() - 0.5) * 2.2);
    // five lobes around the stalk, the middle one longest
    ctx.beginPath();
    for (let k = 0; k <= 40; k++) {
      const t = (k / 40) * Math.PI * 2;
      const lobe = 0.72 + 0.2 * Math.cos(t * 5) + 0.16 * Math.cos(t) - (Math.abs(t - Math.PI) < 0.3 ? 0.25 : 0);
      ctx.lineTo(Math.cos(t) * len * lobe, Math.sin(t) * len * lobe);
    }
    ctx.closePath();
    const light = ctx.createLinearGradient(0, -len, 0, len);
    const tone = palette[Math.floor(r() * palette.length)];
    light.addColorStop(0, tone);
    light.addColorStop(0.5, tone);
    light.addColorStop(1, '#3a5f28');
    ctx.fillStyle = light;
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,48,18,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(205,222,150,0.5)';
    ctx.beginPath();
    for (const v of [0, 1.256, -1.256]) {
      ctx.moveTo(-len * 0.35, 0);
      ctx.lineTo(Math.cos(v) * len * 0.75, Math.sin(v) * len * 0.75);
    }
    ctx.stroke();
    ctx.restore();
  }
  return finish(c, false);
}

/**
 * Lump charcoal: burnt wood that kept its grain, cracked across it into small
 * blocks, dusted with pale ash. Broken faces are smoother and catch the light.
 */
export function charcoalTexture(size: number, relief: boolean): PbrMaps {
  const { c, ctx } = canvas(size);
  const r = rng(131);
  ctx.fillStyle = '#35302d';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < size * 1.6; i++) {
    const v = r() < 0.5 ? 20 : 74 + r() * 34;
    ctx.fillStyle = `rgba(${v},${v * 0.94},${v * 0.9},${0.15 + r() * 0.3})`;
    ctx.fillRect(r() * size, r() * size, size * (0.08 + r() * 0.3), 1 + r() * 1.5);
  }
  for (let i = 0; i < 60; i++) {
    // cracks: across the grain, then along it
    const x = r() * size;
    const y = r() * size;
    const across = i % 3 > 0;
    const len = size * (across ? 0.05 + r() * 0.1 : 0.12 + r() * 0.3);
    ctx.strokeStyle = `rgba(3,2,2,${0.7 + r() * 0.3})`;
    ctx.lineWidth = 1 + r() * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    if (across) ctx.quadraticCurveTo(x + (r() - 0.5) * 9, y + len / 2, x + (r() - 0.5) * 7, y + len);
    else ctx.quadraticCurveTo(x + len / 2, y + (r() - 0.5) * 8, x + len, y + (r() - 0.5) * 5);
    ctx.stroke();
  }
  for (let i = 0; i < 34; i++) {
    const x = r() * size;
    const y = r() * size;
    const rad = size * (0.02 + r() * 0.07);
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, `rgba(150,143,136,${0.1 + r() * 0.22})`);
    g.addColorStop(1, 'rgba(150,143,136,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  grainNoise(ctx, size, size, 10, r);
  const map = finish(c);
  // glossy where it broke clean and dark, matt under the ash
  return relief ? surfaceFrom(map, 3.4, (lum) => [Math.min(1, lum * 2.4), 0.46 + lum, 0]) : { map, normal: null, surface: null };
}

/** Lorry tyre: U runs round the wheel, V across it. Tread blocks in the middle, smooth walls. */
export function tyreTexture(relief: boolean): PbrMaps {
  const { c, ctx } = canvas(512, 128);
  const r = rng(29);
  ctx.fillStyle = '#2c2a28';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#0c0b0b';
  for (const y of [47, 61, 75]) ctx.fillRect(0, y, 512, 4);
  for (let i = 0; i < 32; i++) {
    for (const [y, h, lean] of [[30, 17, 4], [51, 10, -3], [65, 10, 3], [79, 17, -4]]) {
      ctx.beginPath();
      ctx.moveTo(i * 16, y);
      ctx.lineTo(i * 16 + 4, y);
      ctx.lineTo(i * 16 + 4 + lean, y + h);
      ctx.lineTo(i * 16 + lean, y + h);
      ctx.fill();
    }
  }
  // dust on the tread and the walls
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(150,124,92,${0.04 + r() * 0.1})`;
    ctx.fillRect(r() * 512, r() * 128, 10 + r() * 60, 2 + r() * 8);
  }
  grainNoise(ctx, 512, 128, 8, r);
  const map = finish(c);
  return relief ? surfaceFrom(map, 5, (lum) => [Math.min(1, lum * 4), 0.95, 0]) : { map, normal: null, surface: null };
}

/** Truck door: livery, window, door seams and road dirt (face is ~2.2 m × 1.9 m). */
export function truckDoorTexture() {
  const W = 512;
  const H = 440;
  const { c, ctx } = canvas(W, H);
  const r = rng(61);
  ctx.fillStyle = '#ece6da';
  ctx.fillRect(0, 0, W, H);
  // window
  const wg = ctx.createLinearGradient(0, 40, 0, 190);
  wg.addColorStop(0, '#5d7783');
  wg.addColorStop(1, '#1d2b31');
  ctx.fillStyle = wg;
  ctx.fillRect(70, 40, 300, 150);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.moveTo(110, 40);
  ctx.lineTo(190, 40);
  ctx.lineTo(130, 190);
  ctx.lineTo(70, 190);
  ctx.fill();
  ctx.strokeStyle = '#2a2a28';
  ctx.lineWidth = 6;
  ctx.strokeRect(70, 40, 300, 150);
  // door panel + handle
  ctx.strokeStyle = 'rgba(60,55,48,0.5)';
  ctx.lineWidth = 3;
  ctx.strokeRect(40, 20, 380, 400);
  ctx.fillStyle = '#44423e';
  ctx.fillRect(330, 215, 54, 12);
  // livery
  ctx.fillStyle = '#1f3a2e';
  ctx.fillRect(0, 262, W, 70);
  ctx.fillStyle = '#c99a2e';
  ctx.fillRect(0, 332, W, 8);
  ctx.fillStyle = '#f6f1e7';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 54px "Big Shoulders Display", Impact, sans-serif';
  ctx.fillText(useCatalogStore.getState().settings.businessName.toUpperCase(), W / 2, 292, W - 60);
  ctx.font = '700 26px "Noto Kufi Arabic", Tahoma, sans-serif';
  ctx.fillStyle = '#e9c98f';
  ctx.fillText('مستودع الخشب · سيدي يحيى الغرب', W / 2, 322);
  // road spray climbing from the sill
  const dirt = ctx.createLinearGradient(0, H * 0.6, 0, H);
  dirt.addColorStop(0, 'rgba(110,86,60,0)');
  dirt.addColorStop(1, 'rgba(110,86,60,0.55)');
  ctx.fillStyle = dirt;
  ctx.fillRect(0, H * 0.6, W, H * 0.4);
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(90,70,50,${0.04 + r() * 0.1})`;
    ctx.fillRect(r() * W, r() * H * 0.6 + H * 0.4, 1 + r() * 3, 6 + r() * 30);
  }
  grainNoise(ctx, W, H, 8, r);
  return finish(c, false);
}

/** Truck front: windscreen, grille, headlights, bumper and plate (face is ~2.4 m × 1.9 m). */
export function truckFrontTexture() {
  const W = 512;
  const H = 405;
  const { c, ctx } = canvas(W, H);
  const r = rng(67);
  ctx.fillStyle = '#ece6da';
  ctx.fillRect(0, 0, W, H);
  const wg = ctx.createLinearGradient(0, 30, 0, 190);
  wg.addColorStop(0, '#6a8591');
  wg.addColorStop(1, '#202e34');
  ctx.fillStyle = wg;
  ctx.fillRect(34, 28, W - 68, 168);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.moveTo(60, 28);
  ctx.lineTo(220, 28);
  ctx.lineTo(120, 196);
  ctx.lineTo(34, 196);
  ctx.fill();
  ctx.strokeStyle = '#2a2a28';
  ctx.lineWidth = 8;
  ctx.strokeRect(34, 28, W - 68, 168);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#1a1a1a';
  for (const x of [150, 330]) {
    ctx.beginPath();
    ctx.moveTo(x, 190);
    ctx.lineTo(x + 90, 150);
    ctx.stroke();
  }
  // grille
  ctx.fillStyle = '#1b1c1b';
  ctx.fillRect(130, 230, 252, 90);
  for (let y = 238; y < 318; y += 14) {
    ctx.fillStyle = '#9fa3a0';
    ctx.fillRect(138, y, 236, 5);
  }
  // headlights
  for (const x of [52, 372]) {
    ctx.fillStyle = '#2a2a28';
    ctx.fillRect(x - 4, 236, 98, 64);
    ctx.fillStyle = '#fff3cf';
    ctx.fillRect(x, 241, 90, 54);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(x + 8, 247, 34, 14);
  }
  // bumper + plate
  ctx.fillStyle = '#1f3a2e';
  ctx.fillRect(0, 330, W, 52);
  ctx.fillStyle = '#f6f1e7';
  ctx.fillRect(196, 340, 120, 32);
  ctx.fillStyle = '#222';
  ctx.font = '700 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('12345 | A | 7', 256, 357);
  const dirt = ctx.createLinearGradient(0, H * 0.55, 0, H);
  dirt.addColorStop(0, 'rgba(110,86,60,0)');
  dirt.addColorStop(1, 'rgba(110,86,60,0.45)');
  ctx.fillStyle = dirt;
  ctx.fillRect(0, H * 0.55, W, H * 0.45);
  grainNoise(ctx, W, H, 8, r);
  return finish(c, false);
}
