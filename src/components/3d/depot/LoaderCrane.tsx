import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { CRANE_PICKUP } from '../../../config/depotLayout';
import type { Product, QualityLevel } from '../../../types';
import { prefersReducedMotion } from '../../../utils/webgl';
import { aimBone, seedChain, solveIk } from '../animation/ik';
import { type TimeKey, remapTime } from '../animation/time';
import { VerletBody, ballistic, landingTime } from '../animation/verlet';
import type { DepotMaterials } from '../materials/materials';
import { rng } from '../materials/textures';
import { Instances, timberPack } from '../products/ProductStack';
import { boardGeometry, pieceMaterials, unitBox } from '../products/pieceGeometry';

/** Truck-local positions. The pack is 4 m long on Z; `y` is its underside. */
export const CRANE = {
  base: [0, 2.35, -2.8] as const,
  bones: [2.5, 2.1, 1.7],
  ground: new THREE.Vector3(CRANE_PICKUP.x, CRANE_PICKUP.y, CRANE_PICKUP.z),
};
const SLING = 1.15;

/**
 * One lift, as seconds on screen → progress along the path (0 = on the ground,
 * 1 = on the truck). Equal values are pauses; loads start and land slowly.
 */
const CYCLE: readonly TimeKey[] = [
  [0, 0],
  [3, 0],
  [5.5, 0.12],
  [11, 0.84],
  [14.5, 1],
  [20, 1],
  [22.5, 0.88],
  [28, 0.14],
  [31.5, 0],
];
const PERIOD = 31.5;
const LANDINGS = [14.5, 31.5];

const CHIPS = 26;

/**
 * Knuckle-boom crane loading the truck. Only the pack is animated: its path is a
 * curve, the time along it is remapped, the slung load trails behind on a
 * distance constraint, and inverse kinematics works out the three booms.
 * Nothing here casts a shadow: the depot's shadow map is drawn once.
 */
export function LoaderCrane({ mats, product, quality, deckY }: { mats: DepotMaterials; product: Product; quality: QualityLevel; deckY: number }) {
  const still = useMemo(() => quality === 'low' || prefersReducedMotion(), [quality]);
  const pack = useMemo(() => timberPack(5, 3, 0.2, 0.1, 11), []);
  const geo = useMemo(() => boardGeometry(4, 0.2, 0.1, quality === 'low' ? 'plain' : 'sculpted'), [quality]);
  const bones = useRef<(THREE.Group | null)[]>([]);
  const rams = useRef<(THREE.Group | null)[]>([]);
  const mast = useRef<THREE.Group>(null);
  const load = useRef<THREE.Group>(null);
  const hook = useRef<THREE.Group>(null);
  const shade = useRef<THREE.Mesh>(null);
  const chips = useRef<THREE.InstancedMesh>(null);
  const shadeMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#1a120a', transparent: true, depthWrite: false }), []);

  const rig = useMemo(() => {
    const truck = new THREE.Vector3(0, deckY, CRANE.ground.z);
    const r = rng(83);
    const swing = new VerletBody(2);
    swing.pin(0);
    swing.set(1, 0, -SLING, 0);
    swing.link(0, 1, SLING);
    return {
      path: new THREE.CatmullRomCurve3([CRANE.ground, new THREE.Vector3(3.4, 2.0, 0.3), new THREE.Vector3(1.9, 2.95, 0.3), new THREE.Vector3(0.1, 2.5, 0.35), truck], false, 'centripetal'),
      joints: Array.from({ length: CRANE.bones.length + 1 }, () => new THREE.Vector3(...CRANE.base)),
      swing,
      plan: new THREE.Vector3(),
      tip: new THREE.Vector3(),
      bend: new THREE.Vector3(0, 1.6, 0),
      a: new THREE.Vector3(),
      b: new THREE.Vector3(),
      o: new THREE.Object3D(),
      time: 0,
      chips: Array.from({ length: CHIPS }, () => ({ x: (r() - 0.5) * 1.2, z: (r() - 0.5) * 4, vx: (r() - 0.5) * 2.4, vy: 0.8 + r() * 1.7, vz: (r() - 0.5) * 1.6, spin: r() * 9 })),
    };
  }, [deckY]);

  const pose = (time: number, dt: number) => {
    const { joints, swing, plan, tip, a, b, o } = rig;
    const t = time % PERIOD;
    const s = remapTime(t, CYCLE);
    rig.path.getPoint(s, plan);
    tip.set(plan.x, plan.y + pack.height + SLING, plan.z);

    // constraint: the pack hangs from the boom tip by a sling of fixed length
    swing.pos.set([tip.x, tip.y, tip.z], 0);
    if (dt) swing.advance(dt, (_, g) => ((g[0] = 0), (g[1] = -9.81), (g[2] = 0)), 0.018, 6);
    else swing.set(1, tip.x, tip.y - SLING, tip.z);
    // resting on the ground or on the truck, it no longer swings
    const hangs = THREE.MathUtils.smoothstep(Math.min(s, 1 - s), 0.015, 0.12);
    const x = plan.x + (swing.pos[3] - tip.x) * hangs;
    const z = plan.z + (swing.pos[5] - tip.z) * hangs;
    load.current?.position.set(x, plan.y, z);

    // inverse kinematics: an arch of booms from the mast to the sling
    joints[0].set(...CRANE.base);
    seedChain(joints, tip, rig.bend);
    solveIk(joints, CRANE.bones, tip);
    mast.current?.rotation.set(0, Math.atan2(tip.x - CRANE.base[0], tip.z - CRANE.base[2]), 0);
    joints.slice(1).forEach((j, i) => bones.current[i] && aimBone(bones.current[i]!, joints[i], j));
    // hydraulic rams: from one bone to the next, stretched between their two pins
    for (let i = 0; i < 2; i++) {
      const ram = rams.current[i];
      if (!ram) continue;
      if (i === 0) a.set(CRANE.base[0], CRANE.base[1] - 0.95, CRANE.base[2]);
      else a.lerpVectors(joints[0], joints[1], 0.45);
      a.y -= i ? 0.16 : 0;
      b.lerpVectors(joints[i], joints[i + 1], 0.38);
      b.y -= 0.12;
      aimBone(ram, a, b);
      ram.children[1].scale.x = a.distanceTo(b);
    }
    if (hook.current) {
      hook.current.position.copy(tip);
      hook.current.rotation.set(Math.atan2(tip.z - z, SLING), 0, Math.atan2(x - tip.x, SLING));
    }
    if (shade.current) {
      const high = Math.min(1, plan.y / 1.6);
      shade.current.visible = x > 2;
      shade.current.position.set(x, 0.035, z);
      shade.current.scale.set(1.12 + high * 0.4, 4.1 + high * 0.4, 1);
      shadeMat.opacity = 0.42 * (1 - high);
    }
    // ballistics: chips knocked loose when the pack is set down
    const m = chips.current;
    if (m) {
      const which = LANDINGS.findIndex((at) => (t - at + PERIOD) % PERIOD < 1.2);
      m.visible = which >= 0;
      if (which >= 0) {
        const age = (t - LANDINGS[which] + PERIOD) % PERIOD;
        const from = which ? CRANE.ground : rig.path.points[rig.path.points.length - 1];
        rig.chips.forEach((c, i) => {
          const flight = Math.min(age, landingTime(from.y + 0.05, c.vy, from.y - 0.05));
          o.position.set(ballistic(from.x + c.x, c.vx, flight), ballistic(from.y + 0.05, c.vy, flight, true), ballistic(from.z + c.z, c.vz, flight));
          o.rotation.set(c.spin * flight * 3, c.spin, c.spin * flight * 2);
          o.scale.set(0.045, 0.006, 0.016).multiplyScalar(Math.min(1, (1.2 - age) * 3));
          o.updateMatrix();
          m.setMatrixAt(i, o.matrix);
        });
        m.instanceMatrix.needsUpdate = true;
      }
    }
  };

  // parked with its load on the truck when nothing should move
  useLayoutEffect(() => pose(still ? 16 : rig.time, 0)); // eslint-disable-line react-hooks/exhaustive-deps
  useFrame((_, dt) => {
    if (still) return;
    const step = Math.min(dt, 0.1);
    rig.time += step;
    pose(rig.time, step);
  });

  const width = 0.24;
  return (
    <group>
      <mesh position={[0, 1.55, CRANE.base[2]]} material={mats.paintOchre} castShadow>
        <boxGeometry args={[0.34, 1.5, 0.34]} />
      </mesh>
      <group ref={mast} position={[...CRANE.base]}>
        <mesh material={mats.steel}>
          <boxGeometry args={[0.44, 0.34, 0.44]} />
        </mesh>
      </group>
      {CRANE.bones.map((len, i) => (
        <group key={i} ref={(g) => void (bones.current[i] = g)}>
          <mesh position={[len / 2, 0, 0]} material={i === 2 ? mats.paintWhite : mats.paintOchre}>
            <boxGeometry args={[len, width - i * 0.05, width - i * 0.05]} />
          </mesh>
          <mesh rotation-x={Math.PI / 2} material={mats.steel}>
            <cylinderGeometry args={[0.1 - i * 0.015, 0.1 - i * 0.015, width + 0.1, 12]} />
          </mesh>
        </group>
      ))}
      {[0, 1].map((i) => (
        <group key={i} ref={(g) => void (rams.current[i] = g)}>
          <mesh position={[0.35, 0, 0]} rotation-z={Math.PI / 2} material={mats.steel}>
            <cylinderGeometry args={[0.065, 0.065, 0.7, 10]} />
          </mesh>
          <group>
            <mesh position={[0.5, 0, 0]} rotation-z={Math.PI / 2} material={mats.chrome}>
              <cylinderGeometry args={[0.034, 0.034, 1, 10]} />
            </mesh>
          </group>
        </group>
      ))}
      <group ref={hook}>
        <mesh material={mats.steel}>
          <boxGeometry args={[0.12, 0.2, 0.12]} />
        </mesh>
        {/* four sling legs down to the two straps round the pack */}
        {[-1, 1].map((sx) =>
          [-1, 1].map((sz) => <Sling key={`${sx}${sz}`} to={[sx * 0.53, -SLING, sz * 1.1]} mats={mats} />),
        )}
      </group>
      <group ref={load}>
        <group rotation-y={Math.PI / 2}>
          <Instances geometry={geo} material={pieceMaterials(product, mats)} items={pack.boards} shadows={false} />
        </group>
        {[-1.1, 1.1].map((z) => (
          <mesh key={z} position={[0, pack.height / 2, z]} material={mats.strap}>
            <boxGeometry args={[pack.width + 0.02, pack.height + 0.012, 0.06]} />
          </mesh>
        ))}
      </group>
      {/* timbers the pack rests on */}
      {[-1.3, 1.3].map((z) => (
        <mesh key={z} position={[CRANE.ground.x, 0.05, CRANE.ground.z + z]} material={mats.sticker} receiveShadow>
          <boxGeometry args={[1.25, 0.1, 0.1]} />
        </mesh>
      ))}
      <mesh ref={shade} rotation-x={-Math.PI / 2} material={shadeMat} raycast={() => null}>
        <planeGeometry args={[1, 1]} />
      </mesh>
      <instancedMesh ref={chips} args={[unitBox(), mats.palletWood, CHIPS]} frustumCulled={false} raycast={() => null} />
    </group>
  );
}

function Sling({ to, mats }: { to: [number, number, number]; mats: DepotMaterials }) {
  const ref = useRef<THREE.Group>(null);
  const len = Math.hypot(...to);
  useLayoutEffect(() => {
    if (ref.current) aimBone(ref.current, new THREE.Vector3(), new THREE.Vector3(...to));
  }, [to]);
  return (
    <group ref={ref}>
      <mesh position={[len / 2, 0, 0]} material={mats.strap}>
        <boxGeometry args={[len, 0.025, 0.025]} />
      </mesh>
    </group>
  );
}
