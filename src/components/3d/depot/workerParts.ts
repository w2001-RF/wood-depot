import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BODY, SHOVEL } from '../animation/worker';
import { rng } from '../materials/textures';

/**
 * Bodies, clothes and tools, all sculpted in code. Every part shares one
 * material: what differs (colour, roughness, face) is in the vertices and in a
 * small atlas, so a whole team is drawn in a single call.
 */

// ---------------------------------------------------------------- atlas

const A = 1536;
const TILE = 512;
const FACE = 448;
/** roughness swatches along the bottom of the atlas */
const ROUGH = { cloth: 0.94, skin: 0.6, rubber: 0.34, metal: 0.42, plastic: 0.28 } as const;
type Rough = keyof typeof ROUGH;
const SW = A / Object.keys(ROUGH).length;
const swatchUv = (r: Rough): [number, number] => [((Object.keys(ROUGH) as Rough[]).indexOf(r) + 0.5) * (SW / A), 0.06];

/** Three invented faces, drawn around the head (front at a quarter of the width). */
function drawFace(ctx: CanvasRenderingContext2D, x0: number, hair: string | null) {
  const man = !!hair;
  const r = rng(man ? 5 : 9);
  const W = TILE;
  const H = FACE;
  const px = (angle: number) => x0 + W * 0.25 + (angle * W) / (2 * Math.PI);
  const py = (y: number) => (Math.acos(y) / Math.PI) * H;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, 0, W, H);
  ctx.clip();
  const blob = (a: number, y: number, rx: number, ry: number, color: string) => {
    ctx.save();
    ctx.translate(px(a), py(y));
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, color);
    g.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
    ctx.fillStyle = g;
    ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
    ctx.restore();
  };
  // weathered skin
  for (let i = 0; i < 500; i++) blob(r() * 6.3 - 1.57, r() * 1.9 - 0.95, 3 + r() * 9, 3 + r() * 9, r() > 0.5 ? 'rgba(150,70,40,0.05)' : 'rgba(255,255,255,0.05)');
  for (const s of [-1, 1]) {
    blob(s * 0.62, -0.18, 30, 24, 'rgba(190,80,60,0.25)');
    blob(s * 0.4, 0.08, 24, 15, 'rgba(70,35,25,0.5)');
    blob(s * 0.5, -0.36, 9, 26, 'rgba(90,45,30,0.25)');
  }
  if (man) {
    // short beard and moustache
    for (let i = 0; i < 21000; i++) {
      const a = (r() - 0.5) * 3.5;
      const y = 0.1 - r() * 1.05;
      const cheek = Math.min(1, Math.max(0, Math.abs(a) - 0.25) / 1.1) ** 1.8;
      const on = y < -0.62 + cheek * 0.5 || (Math.abs(a) > 1.28 && Math.abs(a) < 1.55) || (y < -0.27 && y > -0.37 && Math.abs(a) < 0.36) || (Math.abs(a) > 0.3 && Math.abs(a) < 0.46 && y < -0.3);
      if (!on || (Math.abs(a) < 0.13 && y > -0.68 && y < -0.52)) continue;
      if (i % 3 === 0) blob(a, y, 7, 7, `rgba(${hair},0.07)`);
      ctx.strokeStyle = `rgba(${hair},${0.2 + r() * 0.3})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px(a), py(y));
      ctx.lineTo(px(a) + (r() - 0.5) * 2, py(y) + 3);
      ctx.stroke();
    }
    // hair on the sides and the back
    for (let i = 0; i < 14000; i++) {
      const a = 1.28 + r() * (2 * Math.PI - 2.56);
      const y = r() * 1.5 - 0.55;
      if (y < -0.3 && a < 2) continue;
      const q = a > Math.PI ? a - 2 * Math.PI : a;
      for (const w of [0, 2 * Math.PI]) {
        ctx.strokeStyle = `rgba(${hair},0.55)`;
        ctx.beginPath();
        ctx.moveTo(px(q + w), py(Math.max(-1, Math.min(1, y))));
        ctx.lineTo(px(q + w) + r() - 0.5, py(Math.max(-1, Math.min(1, y))) + 5);
        ctx.stroke();
      }
    }
  }
  for (const s of [-1, 1]) {
    // eye: white, iris, lid and lashes
    const x = px(s * 0.4);
    const y = py(0.08);
    ctx.fillStyle = '#e9e2da';
    ctx.beginPath();
    ctx.ellipse(x, y, 11, 4.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2c1a10';
    ctx.beginPath();
    ctx.arc(x, y - 0.4, 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillRect(x + 1, y - 3, 1.6, 1.6);
    ctx.strokeStyle = '#1d120c';
    ctx.lineWidth = man ? 2.4 : 3;
    ctx.beginPath();
    ctx.ellipse(x, y + 1, 12, 7, 0, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(32,22,17,0.85)';
    ctx.lineWidth = man ? 6 : 3.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px(s * 0.2), py(0.25));
    ctx.quadraticCurveTo(px(s * 0.42), py(0.36), px(s * 0.66), py(0.24));
    ctx.stroke();
    blob(s * 0.12, -0.27, 5, 3.4, 'rgba(45,18,12,0.8)');
  }
  // mouth
  blob(0, -0.47, 26, 8, man ? 'rgba(130,55,45,0.6)' : 'rgba(165,60,60,0.65)');
  ctx.strokeStyle = 'rgba(70,25,20,0.8)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(px(-0.26), py(-0.455));
  ctx.quadraticCurveTo(px(0), py(-0.49), px(0.26), py(-0.455));
  ctx.stroke();
  ctx.restore();
}

export function peopleMaterial(): THREE.MeshStandardMaterial {
  const make = (draw: (ctx: CanvasRenderingContext2D) => void, srgb: boolean) => {
    const c = document.createElement('canvas');
    c.width = A;
    c.height = TILE;
    const ctx = c.getContext('2d')!;
    draw(ctx);
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const map = make((ctx) => {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, A, TILE);
    drawFace(ctx, 0, '30,22,17');
    drawFace(ctx, TILE, '150,145,138');
    drawFace(ctx, TILE * 2, null);
  }, true);
  const rough = make((ctx) => {
    const grey = (r: number) => `rgb(${[r, r, r].map((n) => Math.round(n * 255)).join()})`;
    ctx.fillStyle = grey(ROUGH.skin);
    ctx.fillRect(0, 0, A, TILE);
    Object.values(ROUGH).forEach((r, i) => {
      ctx.fillStyle = grey(r);
      ctx.fillRect(i * SW, FACE, SW, TILE - FACE);
    });
  }, false);
  return new THREE.MeshStandardMaterial({ map, roughnessMap: rough, roughness: 1, metalness: 0, vertexColors: true });
}

// ---------------------------------------------------------------- sculpting

/** height, half width, half depth, depth offset */
type Ring = [number, number, number, number?];
type Tint = (x: number, y: number, z: number, angle: number) => number | THREE.Color;
interface Loft {
  seg?: number;
  rows?: number;
  /** relative swelling of the surface */
  fold?: (y: number, angle: number) => number;
  tint?: Tint;
  rough?: Rough;
}

let detail = 1;

/** Closed skin stretched over a stack of ovals, bottom to top. Angle 0 is the front (+z). */
function loft(rings: Ring[], { seg = 20, rows = 18, fold, tint, rough = 'cloth' }: Loft = {}): THREE.BufferGeometry {
  const nS = Math.max(8, Math.round(seg * detail));
  const nR = Math.max(rings.length - 1, Math.round(rows * detail));
  const curve = new THREE.CatmullRomCurve3(rings.map((r) => new THREE.Vector3(r[1], r[0], r[2])), false, 'centripetal');
  const shift = new THREE.CatmullRomCurve3(rings.map((r, i) => new THREE.Vector3(r[3] ?? 0, i, 0)), false, 'centripetal');
  const pos: number[] = [];
  const idx: number[] = [];
  for (let k = 0; k <= nR; k++) {
    const c = curve.getPoint(k / nR);
    const dz = shift.getPoint(k / nR).x;
    for (let j = 0; j < nS; j++) {
      const a = (j / nS) * Math.PI * 2;
      const f = 1 + (fold?.(c.y, a) ?? 0);
      pos.push(Math.sin(a) * Math.max(0, c.x) * f, c.y, Math.cos(a) * Math.max(0, c.z) * f + dz);
    }
  }
  for (let k = 0; k < nR; k++)
    for (let j = 0; j < nS; j++) {
      const [a, b] = [k * nS + j, k * nS + ((j + 1) % nS)];
      idx.push(a, b, b + nS, a, b + nS, a + nS);
    }
  for (const k of [0, nR]) {
    const r = rings[k ? rings.length - 1 : 0];
    const c = pos.length / 3;
    pos.push(0, r[0], r[3] ?? 0);
    for (let j = 0; j < nS; j++) {
      const [a, b] = [k * nS + j, k * nS + ((j + 1) % nS)];
      idx.push(...(k ? [a, b, c] : [b, a, c]));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return paint(g, rough, tint);
}

function paint(g: THREE.BufferGeometry, rough: Rough, tint?: Tint | number | THREE.Color, keepUv = false): THREE.BufferGeometry {
  const p = g.attributes.position;
  const color = new Float32Array(p.count * 3);
  const uv = new Float32Array(p.count * 2);
  const [u, v] = swatchUv(rough);
  for (let i = 0; i < p.count; i++) {
    const c = typeof tint === 'function' ? tint(p.getX(i), p.getY(i), p.getZ(i), Math.atan2(p.getX(i), p.getZ(i))) : (tint ?? 1);
    if (typeof c === 'number') color.fill(c, i * 3, i * 3 + 3);
    else c.toArray(color, i * 3);
    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  if (!keepUv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

const ball = (r: [number, number, number], at: [number, number, number], rough: Rough, tint?: Tint | number | THREE.Color, turn: [number, number, number] = [0, 0, 0]) =>
  paint(
    new THREE.SphereGeometry(1, ...(Math.min(...r) < 0.013 && Math.max(...r) < 0.04 ? ([7, 5] as const) : ([Math.max(8, Math.round(16 * detail)), Math.max(6, Math.round(12 * detail))] as const)))
      .scale(...r)
      .applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1))),
    rough,
    tint,
  );
const box = (s: [number, number, number], at: [number, number, number], rough: Rough, tint?: Tint | number | THREE.Color, turn: [number, number, number] = [0, 0, 0]) =>
  paint(
    new THREE.BoxGeometry(...s).applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1))),
    rough,
    tint,
  );
const join = (...g: THREE.BufferGeometry[]) => mergeGeometries(g)!;
const col = (c: string) => new THREE.Color(c);

/** Sleeve or trouser leg along +x, wrinkled near the joints. */
function limb(len: number, r0: number, r1: number, { wrinkle = 0.05, cuff = false, stripes, rough, seg = 16 }: { seg?: number; wrinkle?: number; cuff?: boolean; stripes?: Tint; rough?: Rough } = {}) {
  const e = cuff ? 0.012 : r1 * 0.75;
  const rings: Ring[] = [
    [-r0 * 0.8, r0 * 0.5, r0 * 0.5],
    [-r0 * 0.3, r0 * 0.95, r0 * 0.95],
    [len * 0.3, r0, r0],
    [len * 0.75, (r0 + r1) / 2, (r0 + r1) / 2],
    [len, r1, r1],
    [len + e, r1 * (cuff ? 0.96 : 0.55), r1 * (cuff ? 0.96 : 0.55)],
  ];
  const fold = (y: number, a: number) => {
    const k = y / len;
    const near = Math.exp(-((k - 0.05) ** 2) / 0.05) + Math.exp(-((k - 0.95) ** 2) / 0.05);
    return wrinkle * (0.35 + near) * Math.sin(k * 26 + Math.sin(a) * 2.2 + Math.cos(a * 2)) * 0.6 + wrinkle * 0.5 * Math.sin(k * 11 + a * 3);
  };
  const tint: Tint = (x, y, z, a) => {
    const shade = 1 + fold(y, a) * 2.2;
    const base = stripes?.(x, y, z, a);
    return base instanceof THREE.Color ? base.clone().multiplyScalar(shade) : shade * (cuff && y > len - 0.03 ? 0.72 : 1);
  };
  return loft(rings, { seg, rows: 20, fold, tint, rough }).rotateZ(-Math.PI / 2);
}

const gauss = (d: number, w: number) => Math.exp(-((d / w) ** 2));

/** Head and neck, from the base of the neck up. */
function head(tile: 0 | 1 | 2): THREE.BufferGeometry {
  const man = tile < 2;
  const g = new THREE.SphereGeometry(1, Math.round(44 * Math.max(0.6, detail)), Math.round(44 * Math.max(0.6, detail)));
  const p = g.attributes.position;
  const soft = THREE.MathUtils.smoothstep;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const front = soft(z, 0, 0.6);
    const jaw = soft(-y, 0.05, 1);
    let X = x * 0.077 * (1 - (man ? 0.22 : 0.32) * jaw);
    let Y = y * 0.12;
    let Z = z * 0.097 * (z < 0 ? 1 - 0.45 * jaw : 1);
    // nose, brow, eye sockets, cheekbones, lips and chin
    const nose = soft(-y, -0.2, 0.17) * (1 - soft(-y, 0.19, 0.29));
    Z += front * 0.022 * nose * gauss(x, 0.085 + 0.1 * soft(-y, 0, 0.2));
    Z += front * (0.004 * gauss(y - 0.27, 0.1) * gauss(x, 0.6) - 0.008 * gauss(y - 0.08, 0.13) * gauss(Math.abs(x) - 0.38, 0.16));
    X += Math.sign(x) * front * 0.004 * gauss(y + 0.15, 0.2) * gauss(Math.abs(x) - 0.65, 0.25);
    Z += front * 0.005 * (gauss(y + 0.41, 0.045) + gauss(y + 0.53, 0.05)) * gauss(x, 0.26);
    Z += front * (man ? 0.011 : 0.007) * gauss(y + 0.8, 0.16) * gauss(x, 0.35);
    p.setXYZ(i, X, Y + 0.155, Z + 0.018);
  }
  g.computeVertexNormals();
  // the two edges of the sphere's seam share their normals
  const n = g.attributes.normal;
  const w = g.parameters.widthSegments;
  for (let y = 0; y <= g.parameters.heightSegments; y++) {
    const [a, b] = [y * (w + 1), y * (w + 1) + w];
    const m = new THREE.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, m.x, m.y, m.z);
    n.setXYZ(b, m.x, m.y, m.z);
  }
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + tile) / 3, 1 - (1 - uv.getY(i)) * (FACE / TILE));
  const skull = paint(g, 'skin', 1, true);
  const neck = loft([[-0.06, 0.062, 0.058], [0.02, 0.055, 0.055, 0], [0.1, 0.054, 0.056, 0.006]], { rough: 'skin', rows: 4, tint: () => 0.86 });
  const ears = man ? [-1, 1].map((s) => ball([0.009, 0.03, 0.018], [s * 0.078, 0.16, 0.004], 'skin', 0.92, [0.15, 0, -s * 0.15])) : [];
  return join(skull, neck, ...ears);
}

/** Shell around the head, hidden inside it where `open` says so (face opening). */
function shell(grow: number, open: (x: number, y: number, z: number) => boolean, tint?: Tint) {
  const g = new THREE.SphereGeometry(1, Math.round(40 * Math.max(0.6, detail)), Math.round(36 * Math.max(0.6, detail)));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const jaw = THREE.MathUtils.smoothstep(-y, 0.05, 1);
    const k = open(x, y, z) ? 0.8 : grow;
    p.setXYZ(i, x * 0.077 * k * (1 - 0.22 * jaw), y * 0.12 * k + 0.155, z * 0.097 * k * (z < 0 ? 1 - 0.35 * jaw : 1) + 0.018);
  }
  g.computeVertexNormals();
  return paint(g, 'cloth', tint);
}

const djellabaStripe = (a: number, n: number) => {
  const s = (((a / (Math.PI * 2)) * n) % 1 + 1) % 1;
  return s < 0.16 ? BROWN : s > 0.5 && s < 0.56 ? BROWN : s < 0.3 ? BEIGE : CREAM;
};
const CREAM = col('#b9ab92');
const BEIGE = col('#a08d70');
const BROWN = col('#4a392b');
const YELLOW = col('#d3e510');
const SILVER = col('#c9ced0');
const SEAM = col('#8a960c');

const build = {
  head: () => head(0),
  headGrey: () => head(1),
  headWoman: () => head(2),

  jacket: () =>
    loft([[-0.15, 0.19, 0.15], [-0.12, 0.195, 0.153], [-0.04, 0.185, 0.14], [0.1, 0.168, 0.123], [0.25, 0.18, 0.13], [0.36, 0.192, 0.126], [0.435, 0.19, 0.106], [0.478, 0.14, 0.09], [0.522, 0.078, 0.076], [0.575, 0.073, 0.072, 0.004], [0.578, 0.05, 0.05]], {
      seg: 36,
      rows: 40,
      fold: (y, a) => 0.028 * Math.sin(y * 30 + Math.sin(a * 2) * 2.4 + a) * (1 - THREE.MathUtils.smoothstep(y, 0.3, 0.5)) + 0.012 * Math.sin(a * 5 + y * 9),
      tint: (x, y, z) => {
        const zip = z > 0 && Math.abs(x) < 0.008 ? 0.45 : 1;
        const pocket = z > 0 && Math.abs(Math.abs(x) - 0.1) < 0.045 && (Math.abs(y - 0.01) < 0.007 || Math.abs(y - 0.32) < 0.006) ? 0.6 : 1;
        return zip * pocket * (y < -0.12 ? 0.8 : 1) * (y > 0.525 ? 0.82 : 1) * (1 + 0.06 * Math.sin(y * 34 + x * 20));
      },
    }),
  vest: () =>
    loft([[-0.06, 0.203, 0.158], [0.1, 0.186, 0.14], [0.25, 0.197, 0.146], [0.37, 0.2, 0.143], [0.438, 0.2, 0.122], [0.485, 0.148, 0.102], [0.505, 0.11, 0.086]], {
      seg: 44,
      rows: 58,
      fold: (y, a) => 0.014 * Math.sin(y * 22 + Math.cos(a) * 3),
      tint: (x, y, z) => {
        if (Math.abs(y - 0.06) < 0.026 || Math.abs(y - 0.2) < 0.026) return SILVER;
        if (y > 0.22 && Math.abs(Math.abs(x) - 0.1) < 0.024) return SILVER;
        if (z > 0 && Math.abs(x) < 0.01) return SEAM;
        return YELLOW;
      },
    }),
  hips: () => loft([[-0.15, 0.1, 0.08], [-0.1, 0.148, 0.108], [0, 0.15, 0.108], [0.08, 0.14, 0.1]], { seg: 24, rows: 10 }),
  sleeve: () => limb(BODY.upperArm, 0.061, 0.051, { wrinkle: 0.07 }),
  forearm: () => limb(BODY.forearm - 0.01, 0.052, 0.042, { cuff: true, wrinkle: 0.07 }),
  thigh: () => limb(BODY.thigh, 0.077, 0.063, { wrinkle: 0.055 }),
  shin: () => limb(BODY.shin, 0.063, 0.058, { wrinkle: 0.07 }),
  /** tucked into boots */
  shinIn: () => limb(BODY.shin, 0.063, 0.04, { wrinkle: 0.05 }),

  robe: () =>
    loft([[-0.82, 0.235, 0.2], [-0.8, 0.243, 0.207], [-0.5, 0.215, 0.18], [-0.1, 0.19, 0.155], [0.12, 0.182, 0.15], [0.28, 0.192, 0.15], [0.37, 0.198, 0.134], [0.438, 0.194, 0.11], [0.482, 0.142, 0.092], [0.53, 0.078, 0.076], [0.545, 0.05, 0.05]], {
      seg: 112,
      rows: 46,
      fold: (y, a) => THREE.MathUtils.clamp(0.25 - y, 0, 1) * 0.065 * Math.sin(a * 7 + Math.sin(y * 4) * 0.8) + 0.008 * Math.sin(y * 20 + a * 2),
      tint: (x, y, z, a) => (z > 0 && Math.abs(x) < 0.01 && y > 0.1 ? BROWN : djellabaStripe(a, 26)).clone().multiplyScalar(1 + THREE.MathUtils.clamp(0.25 - y, 0, 1) * 0.3 * Math.sin(a * 7 + Math.sin(y * 4) * 0.8)),
    }),
  // pointed hood lying on the back
  robeHood: () =>
    join(
      loft([[0.16, 0.012, 0.01, -0.17], [0.24, 0.05, 0.03, -0.172], [0.38, 0.095, 0.045, -0.15], [0.49, 0.118, 0.07, -0.085], [0.55, 0.105, 0.085, -0.025], [0.575, 0.088, 0.08, -0.01]], {
        seg: 48,
        rows: 20,
        tint: (_x, _y, _z, a) => djellabaStripe(a, 14).clone().multiplyScalar(0.92),
      }),
    ),
  robeSleeve: () => limb(BODY.upperArm, 0.066, 0.078, { seg: 54, stripes: (_x, _y, _z, a) => djellabaStripe(a, 9) }),
  robeCuff: () => limb(BODY.forearm - 0.03, 0.08, 0.088, { seg: 54, cuff: true, stripes: (_x, y, _z, a) => (y > BODY.forearm - 0.05 ? BROWN : djellabaStripe(a, 9)) }),
  smock: () =>
    loft([[-0.06, 0.17, 0.135], [0.02, 0.172, 0.136], [0.1, 0.165, 0.128], [0.27, 0.172, 0.14], [0.36, 0.178, 0.12], [0.435, 0.176, 0.1], [0.478, 0.13, 0.086], [0.53, 0.07, 0.07]], {
      seg: 36,
      rows: 26,
      fold: (y, a) => 0.02 * Math.sin(y * 28 + a * 2),
    }),
  skirt: () =>
    loft([[-0.5, 0.235, 0.215], [-0.48, 0.24, 0.22], [-0.2, 0.212, 0.19], [-0.02, 0.19, 0.155], [0.07, 0.175, 0.14], [0.1, 0.15, 0.12]], {
      seg: 44,
      rows: 24,
      fold: (y, a) => THREE.MathUtils.clamp(0.1 - y, 0, 1) * 0.09 * Math.sin(a * 8),
      tint: (_x, y, _z, a) => (y > 0.03 ? 0.6 : 1) * (1 + THREE.MathUtils.clamp(0.1 - y, 0, 1) * 0.45 * Math.sin(a * 8)),
    }),
  hoodDown: () =>
    join(
      ball([0.1, 0.05, 0.062], [0, 0.505, -0.075], 'cloth', (x, y) => 0.9 + 0.1 * Math.sin(x * 60 + y * 80), [-0.35, 0, 0]),
      ball([0.045, 0.03, 0.05], [0.07, 0.515, 0.005], 'cloth', 0.9),
      ball([0.045, 0.03, 0.05], [-0.07, 0.515, 0.005], 'cloth', 0.9),
    ),

  hand: () => {
    // palm towards +z, fingers slightly closed
    const parts = [ball([0.046, 0.039, 0.019], [0.045, 0, 0], 'skin')];
    for (let f = 0; f < 4; f++) {
      const y = (f - 1.5) * 0.0185;
      const l = [0.03, 0.035, 0.033, 0.026][f];
      parts.push(ball([l * 0.75, 0.0098, 0.0105], [0.088, y, 0.005], 'skin', 0.96, [0, -0.35, 0]));
      parts.push(ball([l * 0.68, 0.009, 0.0095], [0.113, y, 0.024], 'skin', 0.92, [0, -1.05, 0]));
    }
    parts.push(ball([0.032, 0.0115, 0.0125], [0.052, 0.038, 0.014], 'skin', 0.96, [0, -0.5, 0.55]));
    return join(...parts);
  },

  // ankle at the origin, toes towards +z
  boot: () =>
    join(
      loft([[-0.075, 0.025, 0.03], [-0.06, 0.038, 0.05], [0.02, 0.041, 0.05], [0.1, 0.046, 0.042], [0.16, 0.042, 0.036], [0.195, 0.02, 0.018]], { seg: 20, rows: 16, rough: 'rubber' }).rotateX(Math.PI / 2).translate(0, -0.04, 0),
      loft([[-0.082, 0.03, 0.03], [-0.07, 0.042, 0.011], [0.02, 0.044, 0.011], [0.1, 0.049, 0.011], [0.17, 0.043, 0.011], [0.2, 0.022, 0.01]], { seg: 16, rows: 12, rough: 'rubber', tint: () => 0.55 }).rotateX(Math.PI / 2).translate(0, -0.079, 0),
      ball([0.044, 0.05, 0.05], [0, 0, 0], 'rubber'),
    ),
  // along the shin, from the ankle up
  bootShaft: () =>
    loft([[-0.02, 0.046, 0.05], [0.06, 0.049, 0.053], [0.2, 0.066, 0.07], [0.27, 0.073, 0.077], [0.285, 0.076, 0.08], [0.29, 0.07, 0.074]], {
      seg: 20,
      rows: 16,
      rough: 'rubber',
      fold: (y, a) => 0.03 * Math.exp(-((y - 0.05) ** 2) / 0.002) * Math.sin(y * 160 + a),
      tint: (_x, y) => (y > 0.262 ? 1.5 : y < 0.05 ? 0.85 : 1),
    }).rotateZ(-Math.PI / 2),
  slipper: () =>
    join(
      loft([[-0.075, 0.02, 0.02], [-0.06, 0.036, 0.03], [0.02, 0.039, 0.033], [0.1, 0.041, 0.03], [0.17, 0.022, 0.018], [0.205, 0.004, 0.006]], { seg: 16, rows: 14 }).rotateX(Math.PI / 2).translate(0, -0.06, 0),
      ball([0.034, 0.05, 0.04], [0, -0.01, -0.01], 'skin', col('#a9735a')),
    ),

  cap: () =>
    join(
      loft([[0.176, 0.07, 0.09, 0.014], [0.18, 0.0845, 0.108, 0.012], [0.215, 0.0855, 0.107, 0.012], [0.255, 0.074, 0.09, 0.01], [0.282, 0.045, 0.055, 0.008], [0.289, 0.008, 0.008, 0.008]], {
        seg: 30,
        rows: 16,
        tint: (_x, y, _z, a) => (y < 0.19 ? 0.7 : 1) * (Math.abs(((a / (Math.PI / 3)) % 1) + (a < 0 ? 1 : 0)) < 0.05 ? 0.72 : 1),
      }),
      ball([0.072, 0.0065, 0.075], [0, 0.183, 0.117], 'cloth', 0.85, [0.2, 0, 0]),
      ball([0.008, 0.005, 0.008], [0, 0.29, 0.008], 'cloth', 0.7),
    ),
  beanie: () =>
    loft([[0.168, 0.07, 0.085, 0.006], [0.17, 0.087, 0.108, 0.01], [0.212, 0.09, 0.11, 0.01], [0.217, 0.084, 0.104, 0.008], [0.25, 0.079, 0.095, 0.004], [0.285, 0.056, 0.066, -0.004], [0.302, 0.022, 0.026, -0.01], [0.305, 0.004, 0.004, -0.01]], {
      seg: 72,
      rows: 22,
      fold: (_y, a) => 0.014 * Math.sin(a * 36),
      tint: (_x, y, _z, a) => (y < 0.213 ? 0.84 : 1) * (1 + 0.16 * Math.sin(a * 36)),
    }),
  helmet: () =>
    join(
      loft([[0.196, 0.08, 0.1, 0.02], [0.197, 0.103, 0.135, 0.024], [0.203, 0.103, 0.135, 0.024], [0.208, 0.096, 0.12, 0.016], [0.25, 0.09, 0.112, 0.01], [0.29, 0.066, 0.083, 0.006], [0.312, 0.03, 0.036, 0.004], [0.315, 0.004, 0.004, 0.004]], { seg: 32, rows: 20, rough: 'plastic' }),
      ball([0.012, 0.062, 0.1], [0, 0.257, 0.006], 'plastic', 0.94),
    ),
  straw: () =>
    loft([[0.196, 0.06, 0.07], [0.19, 0.205, 0.215], [0.197, 0.207, 0.217], [0.212, 0.1, 0.118, 0.01], [0.222, 0.091, 0.11, 0.01], [0.27, 0.083, 0.1, 0.008], [0.305, 0.05, 0.06, 0.006], [0.31, 0.006, 0.006, 0.006]], {
      seg: 56,
      rows: 34,
      fold: (y, a) => (y < 0.21 ? 0.03 * Math.sin(a * 3 + 1) : 0),
      tint: (x, y, z, a) => (Math.abs(y - 0.229) < 0.01 && Math.hypot(x, z) < 0.13 ? 0.35 : 1) * (0.88 + 0.16 * Math.sin(Math.hypot(x, z) * 420 + y * 400) * Math.sin(a * 28)),
    }),
  taqiyah: () =>
    loft([[0.19, 0.07, 0.085, 0.01], [0.192, 0.084, 0.106, 0.01], [0.25, 0.079, 0.099, 0.006], [0.275, 0.056, 0.072, 0.005], [0.287, 0.004, 0.004, 0.005]], {
      seg: 48,
      rows: 20,
      tint: (_x, y, _z, a) => (Math.abs(y - 0.228) < 0.011 && Math.sin(a * 24) > 0 ? 0.62 : 1),
    }),
  scarf: () =>
    join(
      shell(1.13, (x, y, z) => z > 0.12 && (x / 0.72) ** 2 + ((y + 0.08) / 0.62) ** 2 < 1, (x, y) => 0.9 + 0.12 * Math.sin(y * 9 + x * 5)),
      loft([[-0.07, 0.13, 0.105, 0], [-0.045, 0.135, 0.108, 0], [0.01, 0.088, 0.082, 0.004], [0.06, 0.07, 0.076, 0.01], [0.1, 0.06, 0.07, 0.01]], { seg: 32, rows: 16, fold: (y, a) => 0.05 * Math.sin(y * 70 + a * 2), tint: (_x, y, _z, a) => 0.88 + 0.14 * Math.sin(y * 70 + a * 2) }),
    ),

  // along +x from the blade tip to the grip
  shovel: () =>
    join(
      paint(new THREE.CylinderGeometry(0.0155, 0.0155, SHOVEL - 0.2, 10).rotateZ(Math.PI / 2).translate(SHOVEL / 2 + 0.1, 0, 0), 'cloth', col('#a67c4e')),
      paint(new THREE.CylinderGeometry(0.021, 0.019, 0.14, 10).rotateZ(Math.PI / 2).translate(0.28, 0, 0), 'metal', col('#3b3d3f')),
      loft([[0, 0.05, 0.004], [0.04, 0.1, 0.007], [0.15, 0.118, 0.01], [0.24, 0.105, 0.012], [0.27, 0.03, 0.015]], { seg: 20, rows: 8, rough: 'metal', tint: () => col('#4a4c4f') })
        .rotateZ(-Math.PI / 2)
        .rotateX(0)
        .applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2))
        .rotateX(Math.PI / 2),
      paint(new THREE.CylinderGeometry(0.016, 0.016, 0.12, 10).rotateX(Math.PI / 2).translate(SHOVEL, 0, 0), 'cloth', col('#8a6540')),
    ),
  coal: () => {
    const r = rng(41);
    return join(
      ...Array.from({ length: 22 }, () => {
        const g = new THREE.IcosahedronGeometry(0.02 + r() * 0.022, 0);
        g.setIndex([...Array(g.attributes.position.count).keys()]);
        g.computeVertexNormals();
        g.rotateX(r() * 6).rotateY(r() * 6).translate(0.07 + r() * 0.17, 0.018 + r() * 0.045, (r() - 0.5) * 0.17);
        return paint(g, 'metal', col('#17161a').multiplyScalar(0.7 + r() * 0.8));
      }),
    );
  },
  sack: () => {
    const r = rng(17);
    const fold = (y: number, a: number) => 0.05 * Math.sin(a * 4 + y * 9) + 0.03 * Math.sin(a * 9 - y * 20);
    const lumps = Array.from({ length: 26 }, () => {
      const g = new THREE.IcosahedronGeometry(0.03 + r() * 0.03, 0);
      g.setIndex([...Array(g.attributes.position.count).keys()]);
      g.computeVertexNormals();
      const a = r() * 6.28;
      const d = Math.sqrt(r()) * 0.16;
      g.rotateX(r() * 6).translate(Math.cos(a) * d, 0.5 + r() * 0.03, Math.sin(a) * d * 0.8);
      return paint(g, 'metal', col('#17161a').multiplyScalar(0.7 + r() * 0.8));
    });
    return join(
      loft([[0, 0.17, 0.13], [0.03, 0.215, 0.165], [0.25, 0.225, 0.175], [0.45, 0.2, 0.16], [0.56, 0.215, 0.175], [0.585, 0.222, 0.182], [0.575, 0.205, 0.165], [0.5, 0.185, 0.145]], {
        seg: 40,
        rows: 34,
        fold,
        tint: (_x, y, _z, a) => (0.9 + 0.3 * fold(y, a) * 3) * (Math.abs(y - 0.3) < 0.03 ? 0.7 : 1),
      }),
      ...lumps,
    );
  },
  clipboard: () =>
    // z = 0 is the back of the board; it lies in the xy plane, top towards +y
    join(
      box([0.23, 0.32, 0.006], [0, 0, 0], 'cloth', col('#6b4a2c')),
      box([0.205, 0.28, 0.003], [0, -0.008, 0.005], 'cloth', (_x, y) => (Math.sin(y * 260) > 0.75 ? 0.6 : 0.95)),
      box([0.08, 0.026, 0.012], [0, 0.15, 0.007], 'metal', col('#9a9da0')),
    ),
  pen: () => paint(new THREE.CylinderGeometry(0.0045, 0.003, 0.14, 8).rotateZ(0.5).translate(0.1, 0, 0.03), 'plastic', col('#1d3b8a')),
  radio: () => join(box([0.055, 0.12, 0.032], [0.07, 0, 0.035], 'plastic', col('#17181a')), paint(new THREE.CylinderGeometry(0.006, 0.006, 0.14, 8).translate(0.06, 0.12, 0.035), 'plastic', col('#17181a'))),
};

export type PartName = keyof typeof build;

/** Every part, sculpted once per level of detail. */
const sets = new Map<number, Record<PartName, THREE.BufferGeometry>>();
export function workerParts(level: number): Record<PartName, THREE.BufferGeometry> {
  let set = sets.get(level);
  if (!set) {
    detail = level;
    set = Object.fromEntries(Object.entries(build).map(([k, make]) => [k, make()])) as Record<PartName, THREE.BufferGeometry>;
    sets.set(level, set);
  }
  return set;
}
