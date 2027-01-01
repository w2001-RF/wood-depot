import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { CARRY, WAREHOUSE, WORKERS } from '../../../config/depotLayout';
import type { Product, QualityLevel } from '../../../types';
import { prefersReducedMotion } from '../../../utils/webgl';
import { type Pose, type Skeleton, carriedBoard, newPose, newSkeleton, poseWorker, solveSkeleton } from '../animation/worker';
import type { DepotMaterials } from '../materials/materials';
import { boardGeometry, pieceMaterials, unitBox } from '../products/pieceGeometry';
import { playerRuntime } from '../runtime';
import { MatrixInstances, SUN_POS, mtx } from './Environment';
import { type PartName, peopleMaterial, workerParts } from './workerParts';

type Slot = 'hips' | 'torso' | 'head' | 'armL' | 'armR' | 'foreL' | 'foreR' | 'handL' | 'handR' | 'thighL' | 'thighR' | 'shinL' | 'shinR' | 'bootL' | 'bootR' | 'footL' | 'footR' | 'tool' | 'load' | 'ground' | 'board';
type Piece = [slot: Slot, part: PartName, color?: string];
const both = (slot: 'arm' | 'fore' | 'hand' | 'thigh' | 'shin' | 'boot' | 'foot', part: PartName, color: string): Piece[] => [
  [`${slot}L`, part, color],
  [`${slot}R`, part, color],
];

const SKIN = ['#c08a64', '#a87150', '#b67f5b', '#8f5d40'];
const man = (skin: string): Piece[] => [['head', 'head', skin]];
const jacket = (c: string): Piece[] => [['torso', 'jacket', c], ...both('arm', 'sleeve', c), ...both('fore', 'forearm', c)];
const trousers = (c: string): Piece[] => [['hips', 'hips', c], ...both('thigh', 'thigh', c), ...both('shin', 'shin', c)];
/** trousers tucked into rubber boots */
const tucked = (c: string): Piece[] => trousers(c).map(([slot, part, tint]) => [slot, part === 'shin' ? 'shinIn' : part, tint]);
const boots = (c: string): Piece[] => [...both('foot', 'boot', c), ...both('boot', 'bootShaft', c)];
const hands = (c: string): Piece[] => both('hand', 'hand', c);
const GLOVE = '#8d7b5c';

/**
 * Everyday working clothes of the Gharb plain in winter: navy or brown jackets,
 * yellow safety vests, caps and woollen hats, rubber boots for the mud; the
 * foreman wears a striped djellaba and leather slippers, the grower a headscarf
 * under a straw hat. In the order of WORKERS.
 */
const OUTFITS: Piece[][] = [
  [...man(SKIN[0]), ...jacket('#1f2c44'), ['torso', 'vest'], ...tucked('#3f4247'), ...boots('#1c1d1f'), ...hands(GLOVE), ['head', 'cap', '#23262c']],
  [...man(SKIN[1]), ...jacket('#4b5238'), ['torso', 'hoodDown', '#4b5238'], ...tucked('#2f3d55'), ...boots('#1f3a2a'), ...hands(GLOVE), ['head', 'beanie', '#7a2a22']],
  [...man(SKIN[2]), ...jacket('#22324e'), ['torso', 'vest'], ...tucked('#4a4234'), ...boots('#1c1d1f'), ...hands(SKIN[2]), ['head', 'helmet', '#e6e4dc'], ['handL', 'radio']],
  [...man(SKIN[3]), ...jacket('#2f4a74'), ...tucked('#2f4a74'), ...boots('#202124'), ...hands('#4f4a42'), ['head', 'beanie', '#2b2f36'], ['tool', 'shovel'], ['load', 'coal'], ['ground', 'sack', '#b9ad94']],
  [...man(SKIN[0]), ...jacket('#6a4a30'), ['torso', 'vest'], ...tucked('#3a4a63'), ...boots('#2a4a34'), ...hands(SKIN[0]), ['head', 'cap', '#5a2320'], ['board', 'clipboard'], ['handR', 'pen']],
  [['head', 'headGrey', SKIN[2]], ['torso', 'robe'], ['torso', 'robeHood'], ...both('arm', 'robeSleeve', '#ffffff'), ...both('fore', 'robeCuff', '#ffffff'), ...both('foot', 'slipper', '#d9a63c'), ...hands(SKIN[2]), ['head', 'taqiyah', '#e9e3d6']],
  [...man(SKIN[1]), ...jacket('#2b2b2e'), ...trousers('#56606e'), ...both('foot', 'boot', '#3b2a1e'), ...hands(SKIN[1]), ['head', 'cap', '#4a4f45']],
  [['head', 'headWoman', SKIN[0]], ['head', 'scarf', '#a8433f'], ['head', 'straw', '#d9bd7c'], ['torso', 'smock', '#4d7184'], ['hips', 'skirt', '#4d7184'], ...both('arm', 'sleeve', '#4d7184'), ...both('fore', 'forearm', '#4d7184'), ...tucked('#3c3a44').slice(1), ...boots('#2f5a3c'), ...hands('#c9b48a')],
];

const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const NONE = new THREE.Vector3(1e-4, 1e-4, 1e-4);
const X = new THREE.Vector3(1, 0, 0);
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c = new THREE.Vector3();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const basis = new THREE.Matrix4();

const along = (m: THREE.Matrix4, from: THREE.Vector3, to: THREE.Vector3) => m.compose(from, q.setFromUnitVectors(X, a.subVectors(to, from).normalize()), ONE);
/** x along `dir`, z as close as possible to `facing` */
function frame(m: THREE.Matrix4, at: THREE.Vector3, dir: THREE.Vector3, facing: THREE.Vector3) {
  a.copy(dir).normalize();
  c.copy(facing).addScaledVector(a, -facing.dot(a));
  if (c.lengthSq() < 1e-6) c.set(-a.y, a.x, 0.01);
  c.normalize();
  b.crossVectors(c, a);
  return m.copy(basis.makeBasis(a, b, c)).setPosition(at);
}
const dir = new THREE.Vector3();

/** Where each slot of the body is, in body space. */
function place(m: THREE.Matrix4, slot: Slot, p: Pose, k: Skeleton) {
  const i = slot.endsWith('R') ? 1 : 0;
  switch (slot) {
    case 'hips':
      return m.compose(p.hip, q.setFromEuler(e.set(p.torso.x * 0.25, p.torso.y * 0.35, 0, 'YXZ')), ONE);
    case 'torso':
      return m.compose(p.hip, k.torso, ONE);
    case 'head':
      return m.compose(k.neck, k.head, ONE);
    case 'armL':
    case 'armR':
      return along(m, k.arms[i][0], k.arms[i][1]);
    case 'foreL':
    case 'foreR':
      return along(m, k.arms[i][1], k.arms[i][2]);
    case 'handL':
    case 'handR':
      return frame(m, k.arms[i][2], dir.subVectors(k.arms[i][2], k.arms[i][1]), p.palms[i]);
    case 'thighL':
    case 'thighR':
      return along(m, k.legs[i][0], k.legs[i][1]);
    case 'shinL':
    case 'shinR':
      return along(m, k.legs[i][1], k.legs[i][2]);
    case 'bootL':
    case 'bootR':
      return along(m, k.legs[i][2], k.legs[i][1]);
    case 'footL':
    case 'footR':
      return m.compose(k.legs[i][2], q.setFromEuler(e.set(p.roll[i], i ? -0.16 : 0.16, 0, 'YXZ')), ONE);
    case 'tool':
      return frame(m, p.tool[0], dir.subVectors(p.tool[1], p.tool[0]), Z);
    case 'load':
      frame(m, p.tool[0], dir.subVectors(p.tool[1], p.tool[0]), Z);
      m.elements[13] -= p.drop;
      return p.load < 0.02 ? m.scale(NONE) : m.scale(c.setScalar(p.load));
    case 'ground':
      return m.makeTranslation(0.66, 0, 0.42);
    case 'board':
      // the sheet faces up and back to the writer
      return frame(m, b2.lerpVectors(p.tool[0], p.tool[1], 0.5), X, UP);
  }
}
const Z = new THREE.Vector3(0, 0, 1);
const b2 = new THREE.Vector3();

/** Soft stain under the feet and, in the open, the shadow cast away from the sun. */
function shadeTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const ctx = cv.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(0,0,0,0.95)');
  g.addColorStop(0.45, 'rgba(0,0,0,0.6)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(cv);
}
const openAir = (z: number) => z > 0.5 || z < WAREHOUSE.minZ || (z < WAREHOUSE.courtyard.maxZ && z > WAREHOUSE.courtyard.minZ);

/**
 * The people of the depot. One batched mesh holds everybody, so the team costs
 * one draw call. Like everything that moves here they cast no real shadow.
 */
export function Workers({ mats, quality, boardProduct }: { mats: DepotMaterials; quality: QualityLevel; boardProduct?: Product }) {
  const still = useMemo(() => quality === 'low' || prefersReducedMotion(), [quality]);
  const board = useRef<THREE.Mesh>(null);
  const shade = useRef<THREE.InstancedMesh>(null);

  const team = useMemo(() => {
    const parts = workerParts(quality === 'high' ? 1 : quality === 'medium' ? 0.7 : 0.45);
    const used = [...new Set(OUTFITS.flat().map((p) => p[1]))];
    const count = (f: (g: THREE.BufferGeometry) => number) => used.reduce((n, name) => n + f(parts[name]), 0);
    const material = peopleMaterial();
    const mesh = new THREE.BatchedMesh(OUTFITS.flat().length, count((g) => g.attributes.position.count), count((g) => g.index!.count), material);
    const ids = new Map(used.map((name) => [name, mesh.addGeometry(parts[name])]));
    const color = new THREE.Color();
    const people = WORKERS.map((w, i) => ({
      ...w,
      who: w.job === 'carry' ? i : 0,
      pose: newPose(),
      skeleton: newSkeleton(),
      root: new THREE.Matrix4(),
      pieces: OUTFITS[i].map(([slot, part, tint]) => {
        const id = mesh.addInstance(ids.get(part)!);
        mesh.setColorAt(id, color.set(tint ?? '#ffffff'));
        return { slot, id };
      }),
    }));
    mesh.raycast = () => null;
    mesh.frustumCulled = false; // each part is culled on its own
    mesh.receiveShadow = true;
    mesh.sortObjects = false;
    return { mesh, material, people, time: 0, pace: 1, m: new THREE.Matrix4(), o: new THREE.Object3D() };
  }, [quality]);
  const shadeMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#140e08', map: shadeTexture(), transparent: true, opacity: 0.78, depthWrite: false }), []);

  useEffect(
    () => () => {
      team.mesh.dispose();
      team.material.map?.dispose();
      team.material.roughnessMap?.dispose();
      team.material.dispose();
    },
    [team],
  );
  useEffect(
    () => () => {
      shadeMat.map?.dispose();
      shadeMat.dispose();
    },
    [shadeMat],
  );

  const pose = (time: number, carryTime: number) => {
    const { mesh, people, m, o } = team;
    people.forEach((w, n) => {
      const { pose: p, skeleton: k, root } = w;
      p.x = w.x;
      p.z = w.z;
      p.yaw = w.yaw;
      // people at the same kind of task never move in step
      poseWorker(p, w.job, w.job === 'carry' ? carryTime : w.job === 'signal' || w.job === 'talk' || w.job === 'listen' ? time : time + n * 3.7, w.who);
      solveSkeleton(k, p);
      root.makeRotationY(p.yaw).setPosition(p.x, 0, p.z);
      for (const piece of w.pieces) {
        place(m, piece.slot, p, k);
        mesh.setMatrixAt(piece.id, m.premultiply(root));
      }
      const s = shade.current;
      if (!s) return;
      o.rotation.set(-Math.PI / 2, 0, p.yaw);
      o.position.set(p.x, 0.05, p.z);
      o.scale.set(0.85, 0.75, 1);
      o.updateMatrix();
      s.setMatrixAt(n * 2, o.matrix);
      if (openAir(p.z)) {
        const long = (1.5 * Math.hypot(SUN_POS.x, SUN_POS.z)) / SUN_POS.y;
        const away = Math.atan2(-SUN_POS.z, -SUN_POS.x);
        o.position.set(p.x + Math.cos(away) * long * 0.5, 0.045, p.z + Math.sin(away) * long * 0.5);
        o.rotation.set(-Math.PI / 2, 0, -away);
        o.scale.set(long * 1.4, 0.8, 1);
      } else o.scale.setScalar(0);
      o.updateMatrix();
      s.setMatrixAt(n * 2 + 1, o.matrix);
    });
    if (shade.current) shade.current.instanceMatrix.needsUpdate = true;
    const held = carriedBoard(carryTime);
    board.current?.position.set(CARRY.x, held.y + 0.05, held.z);
    playerRuntime.walkers = people.filter((w) => w.job === 'carry').map((w) => w.pose);
  };

  useLayoutEffect(() => {
    // without animation: caught in the middle of their work
    if (still) pose(5.4, 6.6);
    else pose(team.time, 0);
    return () => void (playerRuntime.walkers = []);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const carryTime = useRef(3.5);
  useFrame((_, dt) => {
    if (still) return;
    const step = Math.min(dt, 0.1);
    team.time += step;
    // the carriers slow down and wait for a visitor standing in their way
    const near = Math.min(...team.people.filter((w) => w.job === 'carry').map((w) => Math.hypot(w.pose.x - playerRuntime.x, w.pose.z - playerRuntime.z)));
    team.pace += ((near < 1.5 ? 0 : 1) - team.pace) * (1 - Math.exp(-5 * step));
    carryTime.current += step * team.pace;
    pose(team.time, carryTime.current);
  });

  const trestles = useMemo(() => {
    const bars: THREE.Matrix4[] = [];
    for (const z0 of [CARRY.z0, CARRY.z1])
      for (const s of [-1, 1]) {
        const z = z0 + s * CARRY.trestle;
        bars.push(mtx([CARRY.x, CARRY.rest - 0.035, z], [0, 0, 0], [0.62, 0.07, 0.07]));
        for (const x of [-0.24, 0.24])
          for (const d of [-1, 1]) bars.push(mtx([CARRY.x + x, (CARRY.rest - 0.05) / 2, z + d * 0.1], [d * -0.27, 0, 0], [0.05, CARRY.rest - 0.02, 0.03]));
      }
    return bars;
  }, []);

  return (
    <group>
      <primitive object={team.mesh} />
      <instancedMesh ref={shade} args={[undefined, shadeMat, WORKERS.length * 2]} frustumCulled={false} raycast={() => null} renderOrder={1}>
        <planeGeometry args={[1, 1]} />
      </instancedMesh>
      {boardProduct && (
        <mesh ref={board} rotation-y={Math.PI / 2} geometry={boardGeometry(CARRY.board, 0.22, 0.1, quality === 'low' ? 'plain' : 'sculpted')} material={pieceMaterials(boardProduct, mats)} receiveShadow raycast={() => null} />
      )}
      <MatrixInstances geometry={unitBox()} material={mats.palletWood} matrices={trestles} castShadow receiveShadow />
    </group>
  );
}
