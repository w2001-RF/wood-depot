import { useMemo } from 'react';
import * as THREE from 'three';
import type { DepotMaterials } from '../materials/materials';
import { unitBox } from '../products/pieceGeometry';
import { MatrixInstances, mtx } from './Environment';

export type Box = [position: [number, number, number], size: [number, number, number], rotation?: [number, number, number]];

/** Fixed boxes sharing one material, in one draw call. */
export function Boxes({ boxes, material, shadows = true }: { boxes: Box[]; material: THREE.Material; shadows?: boolean }) {
  const matrices = useMemo(() => boxes.map(([p, size, rot]) => mtx(p, rot, size)), [boxes]);
  return <MatrixInstances geometry={unitBox()} material={material} matrices={matrices} castShadow={shadows} receiveShadow />;
}

const both = <T,>(f: (side: number) => T[]): T[] => [-1, 1].flatMap(f);

/** Side profile (z, y) extruded across the truck, edges rounded. */
function extrudeAcross(shape: THREE.Shape, width: number, bevel: number) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 14 });
  g.rotateY(-Math.PI / 2);
  g.translate((width - bevel * 2) / 2, 0, 0);
  return g;
}

/** Quad facing +Z showing part of a texture: [u0, v0, u1, v1]. */
function decal(w: number, h: number, [u0, v0, u1, v1]: [number, number, number, number]) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
  return g;
}

const SLANT = 0.2626; // windscreen rake

const DARK: Box[] = [
  // grille opening, door gaps, wipers, visor, mirror shells, steps
  [[0, 1.18, -5.335], [1.3, 0.42, 0.03]],
  ...both((s): Box[] => [
    [[s * 1.201, 1.58, -3.62], [0.006, 1.66, 0.014]],
    [[s * 1.201, 1.84, -5.0], [0.006, 1.02, 0.014]],
    [[s * 1.201, 2.41, -4.31], [0.006, 0.014, 1.38]],
    [[s * 0.42, 1.56, -5.34], [0.62, 0.018, 0.02], [SLANT, 0, s * 0.16]],
    [[s * 1.38, 1.98, -5.12], [0.2, 0.44, 0.1]],
    [[s * 1.29, 2.16, -5.08], [0.14, 0.03, 0.03]],
    [[s * 1.12, 0.62, -5.0], [0.2, 0.05, 0.28]],
    [[s * 1.12, 0.42, -5.0], [0.2, 0.05, 0.28]],
  ]),
  [[0, 2.47, -5.2], [2.1, 0.03, 0.34], [0.24, 0, 0]],
];
const CHROME: Box[] = [
  ...[1.04, 1.13, 1.22, 1.31].map((y): Box => [[0, y, -5.36], [1.24, 0.03, 0.03]]),
  ...both((s): Box[] => [
    [[s * 1.215, 1.42, -3.82], [0.03, 0.035, 0.2]],
    [[s * 1.38, 1.98, -5.064], [0.17, 0.4, 0.012]],
    [[s * 0.92, 1.12, -5.34], [0.4, 0.25, 0.04]],
  ]),
];
const LAMPS: Box[] = [
  ...both((s): Box[] => [[[s * 0.92, 1.12, -5.362], [0.34, 0.19, 0.03]], [[s * 0.95, 0.78, -5.505], [0.2, 0.09, 0.02]]]),
];
const AMBER: Box[] = [
  ...[-0.8, -0.27, 0.27, 0.8].map((x): Box => [[x, 2.585, -4.98], [0.14, 0.05, 0.06]]),
  ...both((s): Box[] => [[[s * 1.16, 1.12, -5.3], [0.07, 0.19, 0.08]], [[s * 1.29, 0.9, 0.6], [0.02, 0.06, 0.12]], [[s * 1.29, 0.9, 4.2], [0.02, 0.06, 0.12]]]),
];
const TAIL: Box[] = both((s): Box[] => [[[s * 0.98, 0.72, 4.79], [0.36, 0.13, 0.04]]]);

/** Forward-control cab: raked windscreen, wheel arches, grille, lamps, mirrors and livery. Front is −Z. */
export function TruckCab({ mats, shadows }: { mats: DepotMaterials; shadows: boolean }) {
  const geo = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-5.24, 0.8);
    s.lineTo(-5.26, 1.44);
    s.lineTo(-5.02, 2.33);
    s.quadraticCurveTo(-4.98, 2.47, -4.82, 2.48);
    s.lineTo(-3.24, 2.48);
    s.quadraticCurveTo(-3.15, 2.48, -3.15, 2.38);
    s.lineTo(-3.15, 0.8);
    // wheel arch
    const r = 0.68;
    const a = Math.asin((0.8 - 0.48) / r);
    s.lineTo(-4.3 + Math.cos(a) * r, 0.8);
    s.absarc(-4.3, 0.48, r, a, Math.PI - a, false);
    s.closePath();
    const wind = new THREE.Shape();
    wind.moveTo(-4.86, 2.52);
    wind.quadraticCurveTo(-4.3, 2.62, -3.3, 3.0);
    wind.lineTo(-3.22, 2.52);
    wind.closePath();
    // side window: raked front edge like the door
    const pane = new THREE.Shape();
    pane.moveTo(-4.92, 1.52);
    pane.lineTo(-4.78, 2.32);
    pane.lineTo(-3.74, 2.32);
    pane.lineTo(-3.74, 1.52);
    pane.closePath();
    return {
      shell: extrudeAcross(s, 2.4, 0.05),
      fairing: extrudeAcross(wind, 1.9, 0.04),
      windows: extrudeAcross(pane, 2.412, 0.004),
      livery: decal(1.5, 0.27, [0.02, 0.227, 0.98, 0.405]),
      plate: decal(0.5, 0.13, [0.383, 0.081, 0.617, 0.16]),
    };
  }, []);
  return (
    <group>
      <mesh geometry={geo.shell} material={mats.paintWhite} castShadow={shadows} receiveShadow />
      <mesh geometry={geo.fairing} material={mats.paintWhite} castShadow={shadows} />
      <mesh geometry={geo.windows} material={mats.windscreen} />
      <mesh position={[0, 1.895, -5.196]} rotation-x={SLANT} material={mats.windscreen}>
        <boxGeometry args={[2.12, 0.8, 0.03]} />
      </mesh>
      <mesh position={[0, 0.76, -5.38]} material={mats.paintGreen} castShadow={shadows}>
        <boxGeometry args={[2.46, 0.34, 0.24]} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} geometry={geo.livery} material={mats.truckDoor} position={[s * 1.206, 1.27, -4.32]} rotation-y={(s * Math.PI) / 2} />
      ))}
      <mesh geometry={geo.plate} material={mats.truckFront} position={[0, 0.76, -5.502]} rotation-y={Math.PI} />
      {/* exhaust stack and round fuel tank */}
      <mesh position={[-1.02, 1.75, -2.98]} material={mats.chrome} castShadow={shadows}>
        <cylinderGeometry args={[0.06, 0.06, 2.2, 14]} />
      </mesh>
      <mesh position={[0.98, 0.66, -1.75]} rotation-x={Math.PI / 2} material={mats.chrome} castShadow={shadows}>
        <cylinderGeometry args={[0.27, 0.27, 1.15, 24]} />
      </mesh>
      <Boxes boxes={DARK} material={mats.rubber} shadows={false} />
      <Boxes boxes={CHROME} material={mats.chrome} shadows={false} />
      <Boxes boxes={LAMPS} material={mats.headlight} shadows={false} />
      <Boxes boxes={AMBER} material={mats.amberLight} shadows={false} />
      <Boxes boxes={TAIL} material={mats.tailLight} shadows={false} />
    </group>
  );
}

const lathe = (points: [number, number][], segments: number) => {
  const g = new THREE.LatheGeometry(
    points.map(([r, x]) => new THREE.Vector2(r, x)),
    segments,
  );
  g.rotateZ(Math.PI / 2); // axle along X
  return g;
};

/** Every wheel of the truck in three draw calls: treaded tyres, dished rims, nuts and hubs. */
export function TruckWheels({ at, mats, shadows }: { at: [number, number, number][]; mats: DepotMaterials; shadows: boolean }) {
  const geo = useMemo(
    () => ({
      tyre: lathe([[0.29, -0.13], [0.4, -0.165], [0.455, -0.155], [0.478, -0.12], [0.482, 0], [0.478, 0.12], [0.455, 0.155], [0.4, 0.165], [0.29, 0.13]], 40),
      rim: lathe([[0.3, -0.14], [0.285, -0.15], [0.26, -0.09], [0.13, -0.07], [0.12, -0.15], [0.05, -0.17], [0, -0.17]].map(([r, x]) => [r, x]).reverse() as [number, number][], 28),
      nut: new THREE.CylinderGeometry(0.016, 0.016, 0.03, 6).rotateZ(Math.PI / 2),
    }),
    [],
  );
  const m = useMemo(() => {
    const nuts: THREE.Matrix4[] = [];
    // the dished side always faces outwards
    const turn = (x: number): [number, number, number] => [0, x > 0 ? Math.PI : 0, 0];
    for (const [x, y, z] of at) {
      const s = Math.sign(x);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        nuts.push(mtx([x + s * 0.085, y + Math.sin(a) * 0.185, z + Math.cos(a) * 0.185]));
      }
    }
    return { wheels: at.map((p) => mtx(p, turn(p[0]))), nuts };
  }, [at]);
  return (
    <group>
      <MatrixInstances geometry={geo.tyre} material={mats.tyre} matrices={m.wheels} castShadow={shadows} receiveShadow />
      <MatrixInstances geometry={geo.rim} material={mats.rim} matrices={m.wheels} />
      <MatrixInstances geometry={geo.nut} material={mats.chrome} matrices={m.nuts} />
    </group>
  );
}
