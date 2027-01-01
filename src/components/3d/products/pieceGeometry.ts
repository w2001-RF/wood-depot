import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three-stdlib';
import type { Product } from '../../../types';
import type { DepotMaterials } from '../materials/materials';

const geoCache = new Map<string, THREE.BufferGeometry>();

function cached<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let g = geoCache.get(key) as T | undefined;
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}

/**
 * Lofted bar along X: one ring of `around` + 1 points (the last closes the UV
 * seam) at each station. Two material groups, [ends, sides], so a pile costs
 * two draw calls. End caps map to the first column of the end-grain atlas
 * (endGrainTexture): boards on the top row, logs on the bottom one.
 */
function loft(
  stations: number[],
  around: number,
  point: (x: number, i: number) => { y: number; z: number; ny: number; nz: number; u: number; v: number },
  cap: { w: number; t: number; row: 0 | 1 },
) {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const ends: number[] = [];
  const sides: number[] = [];
  const ring = around + 1;
  for (const x of stations)
    for (let i = 0; i < ring; i++) {
      const p = point(x, i % around);
      const seam = i === around ? point(x, around) : p;
      pos.push(x, p.y, p.z);
      nor.push(0, p.ny, p.nz);
      uv.push(seam.u, seam.v);
    }
  for (let s = 0; s < stations.length - 1; s++)
    for (let i = 0; i < around; i++) {
      const a = s * ring + i;
      const b = a + ring;
      sides.push(a, b, a + 1, b, b + 1, a + 1);
    }
  for (const [k, x] of [stations[0], stations[stations.length - 1]].entries()) {
    const first = pos.length / 3;
    for (let i = 0; i < around; i++) {
      const p = point(x, i);
      pos.push(x, p.y, p.z);
      nor.push(k ? 1 : -1, 0, 0);
      // kept off the cell edges so neighbouring cells never bleed in
      uv.push((p.z / cap.w) * 0.47 + 0.25, (p.y / cap.t) * 0.47 + 0.25 + cap.row * 0.5);
    }
    for (let i = 1; i < around - 1; i++) ends.push(first, first + (k ? i + 1 : i), first + (k ? i : i + 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([...ends, ...sides]);
  g.addGroup(0, ends.length, 0);
  g.addGroup(ends.length, sides.length, 1);
  return g;
}

/** `plain`: pieces buried in a pile, where only the ends and a sliver of edge show. */
export type PieceDetail = 'sculpted' | 'plain';

const TILE = 1.1;

/**
 * Sawn board with length on X. Real timber never has razor-sharp edges: the
 * arrises are rounded (the normals turn across a chamfer). A sculpted board is
 * also slightly bowed, and one arris carries wane — the slope left where the
 * saw met the outside of the trunk. Mirroring the instances moves the wane
 * around. UVs run in metres around the section, so the grain never stretches.
 */
export function boardGeometry(length: number, width: number, thickness: number, detail: PieceDetail = 'sculpted'): THREE.BufferGeometry {
  return cached(`b:${length}:${width}:${thickness}:${detail}`, () => {
    const hw = width / 2;
    const ht = thickness / 2;
    const small = Math.min(width, thickness);
    const r0 = Math.min(0.006, small * 0.12);
    const sculpted = detail === 'sculpted';
    const wane = sculpted ? Math.min(0.016, small * 0.26) : 0;
    const bow = sculpted ? Math.min(0.0035, length * 0.0009) : 0;
    const at = sculpted ? [-0.5, -0.27, -0.05, 0.16, 0.34, 0.5] : [-0.5, 0.5];
    const waneAt: Record<number, number> = { [-0.05]: 0.35, 0.16: 1, 0.34: 0.55 };
    return loft(
      at.map((k) => k * length),
      8,
      (x, i) => {
        const k = x / length;
        const r1 = r0 + wane * (waneAt[Math.round(k * 100) / 100] ?? 0);
        // section corners, two points each, from the top +z arris round to the bottom +z one
        const c = i % 8;
        const r = c < 2 ? r1 : r0;
        const sz = c < 2 || c > 5 ? 1 : -1;
        const sy = c < 4 ? 1 : -1;
        const onSide = c === 0 || c === 3 || c === 4 || c === 7;
        const arc = bow * (1 - 4 * k * k) - bow * 0.5;
        const y = sy * (onSide ? ht - r : ht);
        const z = sz * (onSide ? hw : hw - r);
        const along = [0, r0 * 1.4, width, width + r0 * 1.4, width + thickness, width + thickness + r0 * 1.4, 2 * width + thickness, 2 * width + thickness + r0 * 1.4, 2 * (width + thickness)][i];
        return { y: y + arc, z: z + arc * 0.8, ny: onSide ? 0 : sy, nz: onSide ? sz : 0, u: x / TILE, v: along / TILE };
      },
      { w: width, t: thickness, row: 1 },
    );
  });
}

/**
 * Peeled pole with length on X: it tapers, leans a little and swells at the old
 * branches, as a trunk does, but stays within its nominal diameter.
 */
export function poleGeometry(length: number, diameter: number, segments: number, detail: PieceDetail = 'sculpted'): THREE.BufferGeometry {
  return cached(`p:${length}:${diameter}:${segments}:${detail}`, () => {
    const sculpted = detail === 'sculpted';
    const r = diameter / 2;
    const n = sculpted ? 6 : 1;
    const lean = sculpted ? Math.min(diameter * 0.07, length * 0.004) : 0;
    return loft(
      Array.from({ length: n + 1 }, (_, i) => (i / n - 0.5) * length),
      segments,
      (x, i) => {
        const k = x / length + 0.5;
        const a = (i / segments) * Math.PI * 2;
        const lumps = sculpted ? 0.022 * Math.sin(3 * a + k * 9) + 0.02 * Math.sin(2 * a - k * 14) + 0.018 * Math.sin(k * 23) - 0.03 : 0;
        const rad = r * (1 - k * 0.05 + lumps);
        const c = Math.cos(a);
        const s = Math.sin(a);
        return { y: s * rad + lean * (Math.sin(k * Math.PI) - 0.5), z: c * rad + lean * 0.6 * Math.sin(k * Math.PI * 2), ny: s, nz: c, u: i / segments, v: (k * length) / 1.5 };
      },
      { w: diameter, t: diameter, row: 0 },
    );
  });
}

export function bagGeometry(x: number, y: number, z: number): THREE.BufferGeometry {
  return cached(`bag:${x}:${y}:${z}`, () => {
    const g = new RoundedBoxGeometry(x, y, z, 3, Math.min(y, x) * 0.42);
    // slight sag so sacks look filled with loose charcoal
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const pz = pos.getZ(i);
      const py = pos.getY(i);
      if (py > 0) pos.setY(i, py * (1 - 0.25 * ((px / x) ** 2 + (pz / z) ** 2)));
    }
    g.computeVertexNormals();
    return g;
  });
}

export function pileGeometry(radius: number, height: number): THREE.BufferGeometry {
  return cached(`pile:${radius}:${height}`, () => {
    const g = new THREE.IcosahedronGeometry(1, 5);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      const n = Math.sin(x * 9.1 + z * 7.3) * 0.05 + Math.sin(x * 23 - z * 19) * 0.025 + Math.cos(y * 31 + x * 17) * 0.02;
      if (y < 0) y = 0;
      const k = 1 + n;
      x *= radius * k;
      z *= radius * k;
      y = Math.pow(y, 1.4) * height * (1 + n * 0.6);
      pos.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    return g;
  });
}

/** Height of the loose heap (pileGeometry) at a fraction of its radius. */
export const heapHeight = (fraction: number, height: number) => Math.pow(Math.max(0, 1 - fraction * fraction), 0.7) * height;

/** A broken stick of charcoal, length on X: uneven facets, ends snapped at an angle. Fits a 2 m cube. */
export function lumpGeometry(): THREE.BufferGeometry {
  return cached('lump', () => {
    const sides = 7;
    const radius = [0.62, 0.5, 0.66, 0.55, 0.48, 0.64, 0.57];
    const ring = (x: number, k: number, snap: number) =>
      Array.from({ length: sides }, (_, i) => {
        const a = (i / sides) * Math.PI * 2 + k * 0.12;
        const r = radius[(i + k) % sides] * (k === 1 ? 1.08 : 0.94);
        return [x + Math.cos(a) * snap, Math.sin(a) * r, Math.cos(a) * r];
      });
    const rings = [ring(-0.9, 0, 0.16), ring(0.05, 1, 0), ring(0.88, 2, -0.2)];
    const pos: number[] = [];
    const tri = (...p: number[][]) => p.forEach((v) => pos.push(...v));
    for (let s = 0; s < 2; s++)
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        tri(rings[s][i], rings[s + 1][i], rings[s][j]);
        tri(rings[s][j], rings[s + 1][i], rings[s + 1][j]);
      }
    for (let i = 1; i < sides - 1; i++) {
      tri(rings[0][0], rings[0][i], rings[0][i + 1]);
      tri(rings[2][0], rings[2][i + 1], rings[2][i]);
    }
    // no shared vertices: each broken face keeps its own flat shading
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.computeVertexNormals();
    return g;
  });
}

export function unitBox(): THREE.BoxGeometry {
  return cached('unit', () => new THREE.BoxGeometry(1, 1, 1)) as THREE.BoxGeometry;
}

const matArrays = new WeakMap<DepotMaterials, Map<string, THREE.Material[]>>();

/**
 * Materials for one board / pole piece: [ends, sides].
 * Returns the SAME array for the same inputs: R3F rebuilds an object whenever
 * its constructor args change identity, which would wipe instance matrices.
 */
export function pieceMaterials(product: Pick<Product, 'shape' | 'woodTone'>, mats: DepotMaterials): THREE.Material[] {
  let byKey = matArrays.get(mats);
  if (!byKey) {
    byKey = new Map();
    matArrays.set(mats, byKey);
  }
  const tone = product.woodTone;
  const round = product.shape === 'round';
  const key = `${round ? 'r' : 'b'}:${tone}`;
  let arr = byKey.get(key);
  if (!arr) {
    arr = [mats.woodEnd[tone], round ? mats.pole[tone] : mats.woodSide[tone]];
    byKey.set(key, arr);
  }
  return arr;
}
