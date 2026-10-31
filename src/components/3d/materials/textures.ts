import * as THREE from 'three';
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
  const ctx = c.getContext('2d')!;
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

export const TONES: Record<WoodTone, { base: string; dark: string; light: string; ring: string }> = {
  pine: { base: '#c99d66', dark: '#8d6036', light: '#e0b985', ring: '#a6763f' },
  fir: { base: '#cdb48a', dark: '#93784f', light: '#e3d0a8', ring: '#b0915f' },
  eucalyptus: { base: '#ad7a52', dark: '#6c4126', light: '#c79466', ring: '#8a5733' },
  charcoal: { base: '#2a2522', dark: '#141110', light: '#3d3632', ring: '#1d1916' },
};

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
 * Sawn-face wood. Grain runs along U (horizontal) by default; `vertical` flips
 * it for cylinder sides whose length runs along V.
 */
export function woodSideTexture(tone: WoodTone, size: number, seed: number, vertical = false) {
  const { c, ctx } = canvas(size);
  const col = TONES[tone];
  const r = rng(seed);
  ctx.fillStyle = col.base;
  ctx.fillRect(0, 0, size, size);
  if (vertical) {
    ctx.translate(size, 0);
    ctx.rotate(Math.PI / 2);
  }
  // broad tonal bands (early/late wood)
  for (let i = 0; i < 9; i++) {
    const y = r() * size;
    const g = ctx.createLinearGradient(0, y - 30, 0, y + 30);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, r() > 0.5 ? `${col.light}55` : `${col.dark}33`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, y - 30, size, 60);
  }
  // sapwood / heartwood drift: one edge of the board is paler, as in real pine
  const drift = ctx.createLinearGradient(0, 0, 0, size);
  const flip = r() < 0.5;
  drift.addColorStop(flip ? 0 : 1, `${col.light}66`);
  drift.addColorStop(flip ? 1 : 0, `${col.dark}30`);
  ctx.fillStyle = drift;
  ctx.fillRect(0, 0, size, size);
  // fine grain lines with gentle waviness
  const lines = Math.round(size / 3.2);
  for (let i = 0; i < lines; i++) {
    const y0 = (i / lines) * size + r() * 3;
    const amp = 1 + r() * 4;
    const freq = 0.004 + r() * 0.01;
    const ph = r() * 10;
    ctx.beginPath();
    for (let x = 0; x <= size; x += 8) {
      const y = y0 + Math.sin(x * freq + ph) * amp + Math.sin(x * freq * 3.1 + ph * 2) * amp * 0.25;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    const dark = r() < 0.7;
    ctx.strokeStyle = dark ? `rgba(70,40,15,${0.06 + r() * 0.16})` : `rgba(255,235,200,${0.05 + r() * 0.1})`;
    ctx.lineWidth = 0.6 + r() * 1.6;
    ctx.stroke();
  }
  // resin streaks (conifers): short amber smears along the grain
  for (let i = 0; i < 3; i++) {
    const x = r() * size;
    const y = r() * size;
    ctx.strokeStyle = `rgba(190,120,40,${0.1 + r() * 0.12})`;
    ctx.lineWidth = 2 + r() * 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 30 + r() * 90, y + (r() - 0.5) * 6);
    ctx.stroke();
  }
  // rough-sawn circular-saw arcs across the grain (sold "brut de sciage")
  for (let x = r() * 20; x < size; x += 9 + r() * 14) {
    ctx.strokeStyle = `rgba(60,35,12,${0.03 + r() * 0.05})`;
    ctx.lineWidth = 1 + r() * 1.5;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.quadraticCurveTo(x + 14 + r() * 8, size / 2, x, size);
    ctx.stroke();
  }
  // knots: the detail that makes timber read as real
  const knots = 1 + Math.floor(r() * 3);
  for (let k = 0; k < knots; k++) {
    const kx = r() * size;
    const ky = r() * size;
    const kr = 4 + r() * 9;
    for (let ring = 5; ring >= 0; ring--) {
      ctx.beginPath();
      ctx.ellipse(kx, ky, kr * (1 + ring * 0.9) * 1.8, kr * (1 + ring * 0.55), 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(80,45,18,${0.05 + (5 - ring) * 0.03})`;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(kx, ky, kr * 1.4, kr, 0, 0, Math.PI * 2);
    ctx.fillStyle = col.dark;
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  grainNoise(ctx, size, size, 14, r);
  return finish(c);
}

/** End grain: growth rings around an off-centre pith, with a drying check. */
export function endGrainTexture(tone: WoodTone, size: number, seed: number) {
  const { c, ctx } = canvas(size);
  const col = TONES[tone];
  const r = rng(seed);
  ctx.fillStyle = col.light;
  ctx.fillRect(0, 0, size, size);
  const cx = size * (0.2 + r() * 0.6);
  const cy = size * (r() < 0.5 ? -0.3 : 1.3) * (0.6 + r() * 0.5);
  for (let i = 0; i < 70; i++) {
    const rad = i * size * 0.035 + r() * 3;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(110,65,25,${0.12 + r() * 0.18})`;
    ctx.lineWidth = 1 + r() * 3;
    ctx.stroke();
  }
  // drying checks radiating from the pith
  for (let i = 0; i < 2 + Math.floor(r() * 3); i++) {
    const ex = Math.max(0, Math.min(size, cx));
    const ey = Math.max(0, Math.min(size, cy));
    const ang = Math.atan2(size * 0.5 - ey, size * 0.5 - ex) + (r() - 0.5) * 1.2;
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex + Math.cos(ang) * size * (0.35 + r() * 0.5), ey + Math.sin(ang) * size * (0.35 + r() * 0.5));
    ctx.strokeStyle = 'rgba(35,18,6,0.4)';
    ctx.lineWidth = 1 + r() * 1.5;
    ctx.stroke();
  }
  // darker rim: the rounded arris and saw kerf catch less light
  const rim = ctx.createRadialGradient(size / 2, size / 2, size * 0.32, size / 2, size / 2, size * 0.75);
  rim.addColorStop(0, 'rgba(60,30,10,0)');
  rim.addColorStop(1, 'rgba(60,30,10,0.38)');
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, size, size);
  // saw marks
  for (let y = 0; y < size; y += 3) {
    ctx.fillStyle = `rgba(0,0,0,${r() * 0.04})`;
    ctx.fillRect(0, y, size, 1);
  }
  ctx.beginPath();
  ctx.moveTo(cx, Math.max(0, Math.min(size, cy)));
  ctx.lineTo(cx + (r() - 0.5) * size * 0.4, size * 0.5);
  ctx.strokeStyle = 'rgba(40,20,5,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  grainNoise(ctx, size, size, 18, r);
  return finish(c, false);
}

/** Peeled pole: grain along V, with a few bark remnants. */
export function poleTexture(tone: WoodTone, size: number, seed: number) {
  const t = woodSideTexture(tone, size, seed, true);
  const ctx = (t.image as HTMLCanvasElement).getContext('2d')!;
  const r = rng(seed + 99);
  for (let i = 0; i < 14; i++) {
    const x = r() * size;
    const h = 20 + r() * size * 0.3;
    const y = r() * size;
    ctx.fillStyle = `rgba(70,45,28,${0.35 + r() * 0.35})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 3 + r() * 8, h / 2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // longitudinal fissures of eucalyptus bark / drying cracks
  for (let i = 0; i < 26; i++) {
    const x = r() * size;
    const y0 = r() * size;
    ctx.strokeStyle = `rgba(35,22,12,${0.18 + r() * 0.3})`;
    ctx.lineWidth = 0.8 + r() * 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.bezierCurveTo(x + (r() - 0.5) * 6, y0 + 40, x + (r() - 0.5) * 6, y0 + 90, x + (r() - 0.5) * 8, y0 + 120 + r() * 150);
    ctx.stroke();
  }
  t.needsUpdate = true;
  return t;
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

/** Eucalyptus foliage: silvery blue-green with drooping, narrow leaves. */
export function crownTexture(size = 256, seed = 23) {
  const { c, ctx } = canvas(size);
  const r = rng(seed);
  ctx.fillStyle = '#566f48';
  ctx.fillRect(0, 0, size, size);
  const palette = ['#7d9a78', '#6b8a64', '#8fa88a', '#48633d', '#3b5232', '#9bb094'];
  for (let i = 0; i < 2600; i++) {
    const x = r() * size;
    const y = r() * size;
    const len = 5 + r() * 12;
    const a = Math.PI / 2 + (r() - 0.5) * 1.1; // mostly hanging down
    ctx.strokeStyle = palette[Math.floor(r() * palette.length)];
    ctx.globalAlpha = 0.45 + r() * 0.5;
    ctx.lineWidth = 1.4 + r() * 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // dark gaps between leaf masses
  for (let i = 0; i < 120; i++) {
    ctx.fillStyle = `rgba(20,32,18,${0.12 + r() * 0.2})`;
    ctx.beginPath();
    ctx.ellipse(r() * size, r() * size, 3 + r() * 9, 2 + r() * 6, r() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  return finish(c);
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
  ctx.fillText('WOOD DEPOT', W / 2, 292);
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
