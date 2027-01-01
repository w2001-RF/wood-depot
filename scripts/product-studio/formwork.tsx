import { Canvas } from '@react-three/fiber';
import { useMemo } from 'react';
import type { Root } from 'react-dom/client';
import * as THREE from 'three';
import { Lighting, MatrixInstances, mtx } from '../../src/components/3d/depot/Environment';
import { PostEffects } from '../../src/components/3d/depot/PostEffects';
import { Trees } from '../../src/components/3d/depot/Trees';
import { erodedGround } from '../../src/components/3d/depot/Yard';
import { type Box, Boxes } from '../../src/components/3d/depot/TruckParts';
import { type DepotMaterials, getMaterialsSync } from '../../src/components/3d/materials/materials';
import { ProductStack } from '../../src/components/3d/products/ProductStack';
import { boardGeometry, pieceMaterials } from '../../src/components/3d/products/pieceGeometry';
import { products } from '../../src/data/products';
import { GALLERY_WIDTHS } from '../../src/services/renders';
import { webpSizes } from './webp';

/** Gallery view "Coffrage de chantier": a wall form built from the boards and battens sold here. */

const L = 4;
const GAP = 0.2;
const Z = -20;

function Scene({ mats }: { mats: DepotMaterials }) {
  const parts = useMemo(() => {
    const panels: THREE.Matrix4[] = [];
    const studs: THREE.Matrix4[] = [];
    const colors: THREE.Color[] = [];
    const flat: [number, number, number] = [Math.PI / 2, 0, 0];
    for (const s of [-1, 1]) {
      for (let r = 0; r < 6; r++) {
        panels.push(mtx([(r % 2) * 0.05 - 0.02 * r, 0.28 + r * 0.253, s * (GAP / 2 + 0.0125)], flat));
        const k = 0.84 + ((r * 7 + s + 1) % 5) * 0.05;
        colors.push(new THREE.Color(k, k * 0.99, k * 0.95));
      }
      const face = GAP / 2 + 0.025;
      for (let i = 0; i < 6; i++) studs.push(mtx([-1.85 + i * 0.74, 0.95, s * (face + 0.04)], [0, 0, Math.PI / 2], [0.46, 1, 1]));
      for (const y of [0.5, 1.35]) studs.push(mtx([0, y, s * (face + 0.12)], [0, 0, 0], [1.06, 1, 1]));
      // raking shores, down to a stake in the ground
      for (const x of [-1.48, 0, 1.48]) {
        const a = new THREE.Vector3(x + 0.07, 1.3, s * (face + 0.16));
        const b = new THREE.Vector3(x + 0.07, 0.06, s * (face + 1.15));
        const o = new THREE.Object3D();
        o.position.copy(a).add(b).multiplyScalar(0.5);
        o.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), b.clone().sub(a).normalize());
        o.scale.x = a.distanceTo(b) / 4;
        o.updateMatrix();
        studs.push(o.matrix.clone());
        studs.push(mtx([x + 0.07, 0.12, s * (face + 1.2)], [0, 0, Math.PI / 2], [0.13, 1, 1]));
      }
    }
    const bars: THREE.Matrix4[] = [];
    for (let i = 0; i < 14; i++) for (const s of [-1, 1]) bars.push(mtx([-1.85 + i * 0.285, 1.05, s * 0.055], [0, 0, 0], [1, 1.9 + ((i * 5) % 3) * 0.05, 1]));
    for (const y of [1.78, 1.92]) for (const s of [-1, 1]) bars.push(mtx([0, y, s * 0.068], [0, 0, Math.PI / 2], [1, 3.9, 1]));
    const slab: Box[] = [[[0, 0.06, 0], [4.8, 0.18, 0.9]], [[0, 0.7, 0], [3.94, 1.1, GAP]]];
    return { panels, studs, colors, bars, slab };
  }, []);
  const geo = useMemo(
    () => ({
      panel: boardGeometry(L, 0.25, 0.025),
      stud: boardGeometry(4, 0.08, 0.06),
      bar: new THREE.CylinderGeometry(0.006, 0.006, 1, 8),
      ground: erodedGround(150, 130, 9, 14, -0.02, 0.06, -0.02),
    }),
    [],
  );
  const rust = useMemo(() => new THREE.MeshStandardMaterial({ color: '#7a4a30', roughness: 0.75, metalness: 0.45 }), []);
  const fresh = useMemo(() => new THREE.MeshStandardMaterial({ color: '#8f8d87', roughness: 0.85 }), []);
  const fir = pieceMaterials({ shape: 'board', woodTone: 'fir' }, mats);
  const pine = pieceMaterials({ shape: 'board', woodTone: 'pine' }, mats);
  const boards = products.find((p) => p.id === 'bois-coffrage') ?? products.find((p) => p.usage.includes('formwork'))!;
  return (
    <>
      <Lighting quality="high" />
      <Trees quality="high" />
      <mesh geometry={geo.ground} material={mats.ground} position={[0, 0, Z]} receiveShadow />
      <group position={[0, 0, Z]}>
        <MatrixInstances geometry={geo.panel} material={fir} matrices={parts.panels} colors={parts.colors} castShadow receiveShadow />
        <MatrixInstances geometry={geo.stud} material={pine} matrices={parts.studs} castShadow receiveShadow />
        <MatrixInstances geometry={geo.bar} material={rust} matrices={parts.bars} castShadow />
        <Boxes boxes={parts.slab} material={fresh} />
        <group position={[-3.4, 0, -3.6]} rotation-y={0.2}>
          <ProductStack product={boards} mats={mats} quality="high" seed={6} />
        </group>
      </group>
      <PostEffects />
    </>
  );
}

export function shootFormwork(root: Root): Promise<Record<number, string>> {
  const mats = getMaterialsSync('high');
  return new Promise((done) =>
    root.render(
      <div key="formwork" style={{ width: 1200, height: 900 }}>
        <Canvas
          shadows="percentage"
          dpr={1.5}
          camera={{ fov: 42, near: 0.05, far: 320, position: [3.9, 1.95, Z + 4.3] }}
          gl={{ antialias: true, preserveDrawingBuffer: true }}
          onCreated={({ gl, camera }) => {
            gl.toneMapping = THREE.ACESFilmicToneMapping;
            camera.lookAt(0.1, 0.75, Z);
            let n = 0;
            const tick = () => {
              if (++n < 30) return requestAnimationFrame(tick);
              done(webpSizes(gl.domElement, GALLERY_WIDTHS, 0.76));
            };
            requestAnimationFrame(tick);
          }}
        >
          <Scene mats={mats} />
        </Canvas>
      </div>,
    ),
  );
}
