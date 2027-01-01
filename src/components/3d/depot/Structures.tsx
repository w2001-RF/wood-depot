import { Line } from '@react-three/drei';
import { useCallback, useMemo } from 'react';
import * as THREE from 'three';
import { mergeBufferGeometries } from 'three-stdlib';
import { GREENHOUSE, RACK, RACKS, TRELLIS, type ElementDef } from '../../../config/depotLayout';
import { MatrixInstances, mtx } from './Environment';
import { boardGeometry, pieceMaterials } from '../products/pieceGeometry';
import type { Product, QualityLevel } from '../../../types';
import type { DepotMaterials } from '../materials/materials';
import { foliageGeometry } from '../materials/foliage';
import { rng } from '../materials/textures';
import { InteractiveElementGroup } from '../interactions/InteractiveProduct';

/** Planted clumps of leaves, each with its own shade of green. */
function Crop({ mats, count, cards, seed, place }: { mats: DepotMaterials; count: number; cards: number; seed: number; place: (i: number, o: THREE.Object3D, r: () => number) => void }) {
  const geometry = useMemo(() => foliageGeometry(cards), [cards]);
  const { matrices, colors } = useMemo(() => {
    const r = rng(seed);
    const o = new THREE.Object3D();
    const matrices: THREE.Matrix4[] = [];
    const colors: THREE.Color[] = [];
    for (let i = 0; i < count; i++) {
      place(i, o, r);
      o.updateMatrix();
      matrices.push(o.matrix.clone());
      const v = 0.82 + r() * 0.3;
      colors.push(new THREE.Color(v * (0.92 + r() * 0.16), v, v * 0.92));
    }
    return { matrices, colors };
  }, [count, seed, place]);
  return <MatrixInstances geometry={geometry} material={mats.plant} matrices={matrices} colors={colors} castShadow receiveShadow />;
}

/** Groups pieces by product + length so each group is one instanced mesh. */
function ElementGroups({ elements, byId, mats, quality }: { elements: ElementDef[]; byId: Record<string, Product>; mats: DepotMaterials; quality: QualityLevel }) {
  const groups = useMemo(() => {
    const m = new Map<string, ElementDef[]>();
    for (const e of elements) {
      const len = Math.hypot(e.to[0] - e.from[0], e.to[1] - e.from[1], e.to[2] - e.from[2]).toFixed(2);
      const k = `${e.productId}@${len}`;
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(e);
    }
    return [...m.entries()];
  }, [elements]);
  return (
    <>
      {groups.map(([k, els]) => {
        const p = byId[els[0].productId];
        return p ? <InteractiveElementGroup key={k} product={p} pieces={els} mats={mats} quality={quality} /> : null;
      })}
    </>
  );
}

/**
 * Demonstration greenhouse assembled from the exact pieces sold in zone C.
 * Each structural member is individually selectable.
 */
export function Greenhouse({ elements, byId, mats, quality }: { elements: ElementDef[]; byId: Record<string, Product>; mats: DepotMaterials; quality: QualityLevel }) {
  const g = GREENHOUSE;
  const cx = (g.minX + g.maxX) / 2;
  const cz = (g.minZ + g.maxZ) / 2;
  const L = g.maxZ - g.minZ;
  const Wd = g.maxX - g.minX;
  const roofLen = Math.hypot(Wd / 2, g.ridge - g.eave);
  const ang = Math.atan2(g.ridge - g.eave, Wd / 2);
  const doorA = g.door.z - g.door.w / 2;
  const doorB = g.door.z + g.door.w / 2;
  const gable = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-Wd / 2, 0);
    s.lineTo(Wd / 2, 0);
    s.lineTo(Wd / 2, g.eave);
    s.lineTo(0, g.ridge);
    s.lineTo(-Wd / 2, g.eave);
    s.closePath();
    return new THREE.ShapeGeometry(s);
  }, [Wd, g.eave, g.ridge]);
  const plantCount = quality === 'low' ? 24 : 56;
  const placePlant = useCallback(
    (i: number, o: THREE.Object3D, r: () => number) => {
      // two staggered lines of plants per bed
      const k = Math.floor(i / 2);
      const size = 0.24 + r() * 0.09;
      o.position.set((i % 2 ? 12.25 : 10.15) + (k % 2 ? 0.2 : -0.2) + (r() - 0.5) * 0.06, 0.38 + size * 0.95, -24.9 + (k / (plantCount / 2)) * 5.9 + r() * 0.08);
      o.scale.set(size, size * (1.15 + r() * 0.5), size);
      o.rotation.set(0, r() * 6, 0);
    },
    [plantCount],
  );
  return (
    <group>
      <ElementGroups elements={elements} byId={byId} mats={mats} quality={quality} />
      {/* plastic film — never intercepts clicks so the frame stays selectable */}
      <group raycast={() => null}>
        <mesh position={[g.maxX + 0.02, g.eave / 2, cz]} rotation-y={Math.PI / 2} material={mats.film} raycast={() => null}>
          <planeGeometry args={[L, g.eave]} />
        </mesh>
        <mesh position={[g.minX - 0.02, g.eave / 2, (g.maxZ + doorB) / 2]} rotation-y={Math.PI / 2} material={mats.film} raycast={() => null}>
          <planeGeometry args={[g.maxZ - doorB, g.eave]} />
        </mesh>
        <mesh position={[g.minX - 0.02, g.eave / 2, (g.minZ + doorA) / 2]} rotation-y={Math.PI / 2} material={mats.film} raycast={() => null}>
          <planeGeometry args={[doorA - g.minZ, g.eave]} />
        </mesh>
        <mesh position={[g.minX - 0.02, (g.eave + 2.05) / 2, g.door.z]} rotation-y={Math.PI / 2} material={mats.film} raycast={() => null}>
          <planeGeometry args={[g.door.w, g.eave - 2.05]} />
        </mesh>
        {[g.maxZ + 0.02, g.minZ - 0.02].map((z) => (
          <mesh key={z} geometry={gable} position={[cx, 0, z]} material={mats.film} raycast={() => null} />
        ))}
        {[-1, 1].map((s) => (
          <mesh key={s} position={[cx + (s * Wd) / 4, (g.eave + g.ridge) / 2 + 0.03, cz]} rotation={[0, 0, s * -ang]} material={mats.film} raycast={() => null}>
            <boxGeometry args={[roofLen, 0.005, L]} />
          </mesh>
        ))}
      </group>
      {/* raised beds + crop */}
      {[10.15, 12.25].map((x) => (
        <mesh key={x} position={[x, 0.2, -22]} material={mats.soil} receiveShadow castShadow raycast={() => null}>
          <boxGeometry args={[0.9, 0.4, 6.4]} />
        </mesh>
      ))}
      <Crop mats={mats} count={plantCount} cards={quality === 'low' ? 10 : 20} seed={17} place={placePlant} />
    </group>
  );
}

/** T-trellis orchard rows: agricultural posts and crossbars shown in use. */
export function Trellis({ elements, byId, mats, quality }: { elements: ElementDef[]; byId: Record<string, Product>; mats: DepotMaterials; quality: QualityLevel }) {
  const wires = useMemo(() => {
    const out: [number, number, number][][] = [];
    TRELLIS.rowsX.forEach((x) => {
      const z0 = TRELLIS.postsZ[0];
      const z1 = TRELLIS.postsZ[TRELLIS.postsZ.length - 1];
      for (const dx of [-0.55, 0.55]) out.push([[x + dx, TRELLIS.barY + 0.03, z0], [x + dx, TRELLIS.barY + 0.03, z1]]);
      out.push([[x, 1.1, z0], [x, 1.1, z1]]);
    });
    return out;
  }, []);
  const n = quality === 'low' ? 36 : 96;
  const placeLeaf = useCallback(
    (i: number, o: THREE.Object3D, r: () => number) => {
      // a flat canopy trained along the wires, thinner at the edges
      const across = (r() - 0.5) * 1.2;
      const along = (Math.floor(i / 2) + r()) / (n / 2);
      const size = 0.3 + r() * 0.14;
      o.position.set(TRELLIS.rowsX[i % 2] + across, TRELLIS.barY + 0.04 - Math.abs(across) * 0.25 + (r() - 0.5) * 0.16, TRELLIS.postsZ[0] + along * (TRELLIS.postsZ[3] - TRELLIS.postsZ[0]));
      o.scale.set(size, size * (0.6 + r() * 0.4), size * 1.2);
      o.rotation.set((r() - 0.5) * 0.5, r() * 6, (r() - 0.5) * 0.5);
    },
    [n],
  );
  // one vine per post: it climbs beside the wood, then spreads under the wires
  const vines = useMemo(() => {
    const r = rng(31);
    const tubes = TRELLIS.rowsX.flatMap((x) =>
      TRELLIS.postsZ.map((z) => {
        const points = [0, 0.3, 0.6, 0.85, 1].map((k) => new THREE.Vector3(x + 0.16 + (r() - 0.5) * 0.1 - k * 0.08, k * TRELLIS.barY, z + 0.14 + (r() - 0.5) * 0.12 + (k === 1 ? 0.25 : 0)));
        return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 14, 0.022, 6);
      }),
    );
    return mergeBufferGeometries(tubes)!;
  }, []);
  return (
    <group>
      <ElementGroups elements={elements} byId={byId} mats={mats} quality={quality} />
      {wires.map((w, i) => (
        <Line key={i} points={w} color="#8b8f8a" lineWidth={1} />
      ))}
      <Crop mats={mats} count={n} cards={quality === 'low' ? 10 : 22} seed={29} place={placeLeaf} />
      <mesh geometry={vines} material={mats.stem} castShadow raycast={() => null} />
      {TRELLIS.rowsX.map((x) => (
        <mesh key={x} position={[x, 0.01, (TRELLIS.postsZ[0] + TRELLIS.postsZ[3]) / 2]} rotation-x={-Math.PI / 2} material={mats.soil} receiveShadow raycast={() => null}>
          <planeGeometry args={[1.4, 10.5]} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Cantilever racks loaded with timber — non-interactive stock that gives the
 * halls their height and density. Pieces are instanced per product.
 */
export function CantileverRacks({ byId, mats, quality }: { byId: Record<string, Product>; mats: DepotMaterials; quality: QualityLevel }) {
  const data = useMemo(() => {
    const r = rng(53);
    const uprights: THREE.Matrix4[] = [];
    const arms: THREE.Matrix4[] = [];
    const loads = new Map<string, { m: THREE.Matrix4[]; c: THREE.Color[] }>();
    const levels = quality === 'low' ? RACK.levels.slice(0, 2) : RACK.levels;
    for (const rk of RACKS) {
      const p = byId[rk.productId];
      const zLen = Math.abs(rk.z1 - rk.z0);
      const n = Math.max(2, Math.round(zLen / RACK.bay) + 1);
      for (let i = 0; i < n; i++) {
        const z = rk.z0 + ((rk.z1 - rk.z0) * i) / (n - 1);
        uprights.push(mtx([rk.x, RACK.height / 2, z], [0, 0, 0], [0.16, RACK.height, 0.2]));
        uprights.push(mtx([rk.x + (rk.dir * RACK.reach) / 2, 0.05, z], [0, 0, 0], [RACK.reach + 0.1, 0.1, 0.2]));
        for (const y of levels) arms.push(mtx([rk.x + (rk.dir * (RACK.reach - 0.1)) / 2, y - 0.04, z], [0, 0, rk.dir * 0.03], [RACK.reach - 0.1, 0.08, 0.09]));
      }
      if (!p || p.shape !== 'board') continue;
      const w = (p.dimensions.widthCm ?? 10) / 100;
      const t = (p.dimensions.thicknessCm ?? 5) / 100;
      const cols = Math.max(2, Math.floor((RACK.reach - 0.15) / (w + 0.006)));
      const rows = Math.max(2, Math.floor(0.62 / (t + 0.006)));
      const entry = loads.get(p.id) ?? { m: [], c: [] };
      loads.set(p.id, entry);
      const zc = (rk.z0 + rk.z1) / 2;
      for (const y of levels) {
        if (r() < 0.12) continue; // an empty arm here and there: stock moves
        const fill = 0.55 + r() * 0.45;
        for (let row = 0; row < rows; row++) {
          if (row / rows > fill) break;
          for (let c = 0; c < cols; c++) {
            if (row === Math.floor(rows * fill) - 1 && r() < 0.4) continue;
            const x = rk.x + rk.dir * (0.12 + (c + 0.5) * (w + 0.006));
            entry.m.push(mtx([x, y + t / 2 + row * (t + 0.006), zc + (r() - 0.5) * 0.12], [r() < 0.5 ? Math.PI : 0, Math.PI / 2 + (r() < 0.5 ? Math.PI : 0), 0, 'YXZ']));
            const k = 0.82 + r() * 0.26;
            entry.c.push(new THREE.Color(k, k * (0.97 + r() * 0.04), k * (0.93 + r() * 0.05)));
          }
        }
      }
    }
    return { uprights, arms, loads: [...loads.entries()] };
  }, [byId, quality]);
  const box = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const shadows = quality !== 'low';
  return (
    <group>
      <MatrixInstances geometry={box} material={mats.paintGreen} matrices={data.uprights} castShadow={shadows} receiveShadow />
      <MatrixInstances geometry={box} material={mats.paintOchre} matrices={data.arms} castShadow={shadows} />
      {data.loads.map(([id, ld]) => {
        const p = byId[id];
        const zLen = 4.4;
        const geo = boardGeometry(Math.min(p.dimensions.lengthM ?? 4, zLen), (p.dimensions.widthCm ?? 10) / 100, (p.dimensions.thicknessCm ?? 5) / 100, 'plain');
        return <MatrixInstances key={id} geometry={geo} material={pieceMaterials(p, mats)} matrices={ld.m} colors={ld.c} castShadow={shadows} receiveShadow />;
      })}
    </group>
  );
}
