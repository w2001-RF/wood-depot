import { Html } from '@react-three/drei';
import { useMemo } from 'react';
import * as THREE from 'three';
import { PROPS, PROP_FOOTPRINT, type PropDef } from '../../../config/depotLayout';
import { useT } from '../../../i18n';
import { useDepotStore } from '../../../stores/depotStore';
import type { Product, QualityLevel } from '../../../types';
import { isTouchDevice } from '../../../utils/webgl';
import type { DepotMaterials } from '../materials/materials';
import { rng } from '../materials/textures';
import { Instances, palletInstances, timberPack } from '../products/ProductStack';
import { boardGeometry, pieceMaterials, unitBox } from '../products/pieceGeometry';
import { openDesk } from '../interactions/actions';
import { mtx } from './Environment';
import { LoaderCrane } from './LoaderCrane';
import { type Box, Boxes, TruckCab, TruckWheels } from './TruckParts';
import { HangingSign } from './Warehouse';

/** Every loose pallet pile on site in two draw calls. */
export function PalletPiles({ mats, quality }: { mats: DepotMaterials; quality: QualityLevel }) {
  const data = useMemo(() => {
    const out = { slats: [] as { m: THREE.Matrix4; c: THREE.Color }[], blocks: [] as { m: THREE.Matrix4; c: THREE.Color }[] };
    PROPS.filter((p) => p.kind === 'pallets').forEach((p, i) => palletInstances(p.count ?? 1, 40 + i, out, 0, p.x, p.z, p.rotY));
    return out;
  }, []);
  const shadows = quality !== 'low';
  return (
    <group>
      <Instances geometry={unitBox()} items={data.slats} material={mats.palletWood} shadows={shadows} />
      <Instances geometry={unitBox()} items={data.blocks} material={mats.palletWood} shadows={shadows} />
    </group>
  );
}

function Wheel({ position, r = 0.28, w = 0.2, mats, hub = false }: { position: [number, number, number]; r?: number; w?: number; mats: DepotMaterials; hub?: boolean }) {
  return (
    <group position={position} rotation-z={Math.PI / 2}>
      <mesh material={mats.rubber} castShadow>
        <cylinderGeometry args={[r, r, w, 20]} />
      </mesh>
      {hub && (
        <>
          {/* steel rim + hub cap on both faces */}
          {[-1, 1].map((side) => (
            <group key={side}>
              <mesh position={[0, side * (w / 2 + 0.004), 0]} material={mats.steel}>
                <cylinderGeometry args={[r * 0.62, r * 0.62, 0.02, 16]} />
              </mesh>
              <mesh position={[0, side * (w / 2 + 0.016), 0]} material={mats.paintWhite}>
                <cylinderGeometry args={[r * 0.22, r * 0.22, 0.02, 10]} />
              </mesh>
            </group>
          ))}
        </>
      )}
    </group>
  );
}

export function Forklift({ p, mats }: { p: PropDef; mats: DepotMaterials }) {
  return (
    <group position={[p.x, 0, p.z]} rotation-y={p.rotY}>
      <mesh position={[0, 0.75, 0.2]} material={mats.paintOchre} castShadow receiveShadow>
        <boxGeometry args={[1.1, 0.9, 1.7]} />
      </mesh>
      <mesh position={[0, 0.7, 1.15]} material={mats.steel} castShadow>
        <boxGeometry args={[1.05, 0.8, 0.45]} />
      </mesh>
      <mesh position={[0, 1.35, 0.35]} material={mats.rubber}>
        <boxGeometry args={[0.5, 0.15, 0.5]} />
      </mesh>
      {/* overhead guard */}
      {[-0.48, 0.48].map((x) =>
        [-0.45, 0.75].map((z) => (
          <mesh key={`${x}${z}`} position={[x, 1.7, z]} material={mats.steel}>
            <boxGeometry args={[0.06, 1.0, 0.06]} />
          </mesh>
        )),
      )}
      <mesh position={[0, 2.22, 0.15]} material={mats.steel} castShadow>
        <boxGeometry args={[1.02, 0.06, 1.3]} />
      </mesh>
      {/* mast + forks */}
      {[-0.32, 0.32].map((x) => (
        <mesh key={x} position={[x, 1.15, -0.78]} material={mats.steel} castShadow>
          <boxGeometry args={[0.1, 2.3, 0.12]} />
        </mesh>
      ))}
      {[-0.25, 0.25].map((x) => (
        <mesh key={`f${x}`} position={[x, 0.08, -1.25]} material={mats.steel} castShadow>
          <boxGeometry args={[0.1, 0.05, 1.0]} />
        </mesh>
      ))}
      <Wheel position={[-0.55, 0.3, -0.45]} mats={mats} />
      <Wheel position={[0.55, 0.3, -0.45]} mats={mats} />
      <Wheel position={[-0.5, 0.22, 0.95]} r={0.22} mats={mats} />
      <Wheel position={[0.5, 0.22, 0.95]} r={0.22} mats={mats} />
    </group>
  );
}

/** Flatbed body, in truck space: 7.4 m long, from behind the cab to the tail. */
const BED = { z: 1.2, length: 7.4, width: 2.46, top: 1.0 };
const LOAD_Z = 0.35;

const STEEL: Box[] = [
  // chassis rails, cross-members under the deck, fuel tank, headboard
  ...[-0.45, 0.45].map((x): Box => [[x, 0.72, 0.1], [0.12, 0.22, 9.4]]),
  ...Array.from({ length: 8 }, (_, i): Box => [[0, 0.89, -2.1 + i * 0.95], [BED.width - 0.1, 0.12, 0.08]]),
  [[0, 1.5, -2.45], [2.3, 1.0, 0.07]],
  // stakes holding the side boards, tail posts
  ...[-1.26, 1.26].flatMap((x) => [-2.35, -0.55, 1.25, 3.05, 4.84].map((z): Box => [[x, 1.2, z], [0.05, 0.6, 0.09]])),
];
const AXLES = [-4.3, 2.2, 3.6];
const WHEELS = AXLES.flatMap((z) => [-1.03, 1.03].map((x): [number, number, number] => [x, 0.48, z]));
// bent in three flats over each rear wheel, with a flap behind
const MUDGUARDS = AXLES.slice(1).flatMap((z) =>
  [-1.03, 1.03].flatMap((x): Box[] => [
    [[x, 0.83, z], [0.38, 0.02, 0.5]],
    [[x, 0.76, z - 0.38], [0.38, 0.02, 0.32], [-0.5, 0, 0]],
    [[x, 0.76, z + 0.38], [0.38, 0.02, 0.32], [0.5, 0, 0]],
  ]),
);

/**
 * Flatbed delivery truck on the loading yard: plank deck on steel cross-members,
 * slatted sides, a strapped load of timber, and a crane adding to it.
 */
export function Truck({ p, mats, quality, loadProduct }: { p: PropDef; mats: DepotMaterials; quality: QualityLevel; loadProduct?: Product }) {
  const shadows = quality !== 'low';
  // deck and side boards are the same sawn plank, so they share one mesh
  const planks = useMemo(() => {
    const r = rng(19);
    const w = 0.17;
    const n = Math.round(BED.width / (w + 0.004));
    const out: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    const worn = () => new THREE.Color().setScalar(0.62 + r() * 0.24);
    for (let i = 0; i < n; i++)
      out.push({ m: mtx([-BED.width / 2 + (i + 0.5) * (BED.width / n), BED.top - 0.019, BED.z + (r() - 0.5) * 0.02], [0, Math.PI / 2, 0]), c: worn() });
    for (const s of [-1, 1])
      for (const y of [1.1, 1.285, 1.47]) out.push({ m: mtx([s * 1.215, y, BED.z + (r() - 0.5) * 0.02], [Math.PI / 2, 0, Math.PI / 2, 'YXZ']), c: worn() });
    return out;
  }, []);
  const plankMats = useMemo(() => pieceMaterials({ shape: 'board', woodTone: 'fir' }, mats), [mats]);
  const load = useMemo(() => timberPack(9, 4, 0.2, 0.1, 5), []);
  const bearers = useMemo(() => [-1.4, 0, 1.4].map((z): Box => [[0, BED.top + 0.03, LOAD_Z + z], [1.95, 0.06, 0.09]]), []);
  const spacers = useMemo(() => [-1.4, 1.4].map((z): Box => [[0, BED.top + 0.06 + load.height + 0.02, LOAD_Z + z], [1.5, 0.04, 0.09]]), [load]);
  const loadTop = BED.top + 0.06 + load.height;
  // ratchet straps: over the load and down to the deck on both sides
  const straps = useMemo(
    () =>
      [-0.75, 0.75].flatMap((z): Box[] => [
        [[0, loadTop + 0.004, LOAD_Z + z], [load.width + 0.03, 0.008, 0.05]],
        ...[-1, 1].map((s): Box => [[s * (load.width / 2 + 0.012), (BED.top + loadTop) / 2, LOAD_Z + z], [0.008, loadTop - BED.top, 0.05]]),
      ]),
    [load, loadTop],
  );
  return (
    <group position={[p.x, 0, p.z]} rotation-y={p.rotY}>
      <Boxes boxes={STEEL} material={mats.steel} shadows={shadows} />
      <Boxes boxes={MUDGUARDS} material={mats.rubber} shadows={false} />
      <mesh position={[0, 0.5, 4.72]} material={mats.paintOchre}>
        <boxGeometry args={[2.1, 0.12, 0.1]} />
      </mesh>
      <TruckCab mats={mats} shadows={shadows} />
      <TruckWheels at={WHEELS} mats={mats} shadows={shadows} />
      <Instances geometry={boardGeometry(BED.length, 0.17, 0.038, shadows ? 'sculpted' : 'plain')} material={plankMats} items={planks} shadows={shadows} />
      {loadProduct && (
        <>
          <Boxes boxes={bearers} material={mats.sticker} shadows={shadows} />
          <Boxes boxes={spacers} material={mats.sticker} shadows={false} />
          <Boxes boxes={straps} material={mats.strap} shadows={false} />
          <group position={[0, BED.top + 0.06, LOAD_Z]} rotation-y={Math.PI / 2}>
            <Instances geometry={boardGeometry(4, 0.2, 0.1, shadows ? 'sculpted' : 'plain')} material={pieceMaterials(loadProduct, mats)} items={load.boards} shadows={shadows} />
          </group>
          <LoaderCrane mats={mats} product={loadProduct} quality={quality} deckY={loadTop + 0.04} />
        </>
      )}
    </group>
  );
}

/**
 * The sales counter. Walking up to it is the in-world way to finish a quote,
 * mirroring the real visit (pick your wood, then go to the desk).
 */
export function Desk({ p, mats }: { p: PropDef; mats: DepotMaterials }) {
  const f = PROP_FOOTPRINT.desk;
  const focused = useDepotStore((s) => s.focusedId === 'desk' || s.hoveredId === 'desk');
  const setHovered = useDepotStore((s) => s.setHovered);
  const { t } = useT();
  const touch = isTouchDevice();
  const front = p.x - f.length / 2;
  const counterMats = useMemo(() => pieceMaterials({ shape: 'board', woodTone: 'eucalyptus' }, mats), [mats]);
  return (
    <group>
      <group position={[p.x, 0, p.z]}>
        {/* cabin */}
        <mesh position={[0.2, f.height / 2, 0]} material={mats.wallBlock} castShadow receiveShadow>
          <boxGeometry args={[f.length - 0.4, f.height, f.depth]} />
        </mesh>
        <mesh position={[-f.length / 2 + 0.18, 1.85, 0]} material={mats.glass}>
          <boxGeometry args={[0.04, 1.1, 2.6]} />
        </mesh>
        <mesh position={[0.2, f.height + 0.08, 0]} material={mats.paintGreen}>
          <boxGeometry args={[f.length - 0.2, 0.16, f.depth + 0.2]} />
        </mesh>
      </group>
      {/* counter in front of the window */}
      <mesh
        position={[front - 0.25, 0.55, p.z]}
        rotation-y={Math.PI / 2}
        geometry={boardGeometry(2.8, 0.6, 1.1, 'plain')}
        material={counterMats}
        castShadow
        receiveShadow
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered('desk');
        }}
        onPointerOut={() => setHovered(null)}
        onClick={(e) => {
          e.stopPropagation();
          if (e.delta > 8) return;
          openDesk();
        }}
      />
      <mesh position={[front - 0.25, 1.12, p.z]} material={mats.paintGreen}>
        <boxGeometry args={[0.7, 0.05, 2.9]} />
      </mesh>
      <HangingSign position={[front - 0.02, 2.75, p.z]} rotationY={-Math.PI / 2} fr={t('zone.desk')} ar="مكتب عروض الأسعار" code="€" accent="#a17d1e" width={2.8} cable={0.01} />
      {focused && (
        <Html position={[front - 0.3, 1.6, p.z]} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <div className="wd-prompt flex items-center gap-2 whitespace-nowrap border border-[#f2c879]/50 bg-[#1c130d]/85 py-1.5 ps-3 pe-1.5 text-[#f6f1e7] shadow-xl backdrop-blur-md">
            <span className="font-display text-[15px] font-bold uppercase tracking-wider">{t('depot.deskPrompt')}</span>
            {!touch && <kbd className="grid h-6 w-6 place-items-center rounded-[3px] bg-[#f6f1e7] text-xs font-bold text-[#1c130d]">E</kbd>}
          </div>
        </Html>
      )}
    </group>
  );
}
