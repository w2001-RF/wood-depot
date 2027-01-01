import { Environment, Lightformer } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import * as THREE from 'three';
import { getProductMaterials } from '../../src/components/3d/materials/materials';
import { ProductStack } from '../../src/components/3d/products/ProductStack';
import { products } from '../../src/data/products';
import { RENDER_WIDTHS, renderKey } from '../../src/services/renders';
import type { Product } from '../../src/types';
import { stackSpec } from '../../src/utils/stackLayout';
import { shootFormwork } from './formwork';
import { webpSizes } from './webp';

/** Photographs each distinct pile on a transparent background. Driven by scripts/render-products.mjs. */

/** Three-quarter view from the end-grain corner, framed on the pile whatever its size. */
function Framing({ box }: { box: THREE.Box3 }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  useLayoutEffect(() => {
    const centre = box.getCenter(new THREE.Vector3());
    const dir = new THREE.Vector3(1, 0.42, 0.56).normalize();
    const corners = Array.from({ length: 8 }, (_, i) => new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
    let d = 4;
    for (let i = 0; i < 40; i++) {
      camera.position.copy(centre).addScaledVector(dir, d);
      camera.lookAt(centre);
      camera.updateMatrixWorld();
      const p = corners.map((c) => c.clone().project(camera));
      const range = (k: 'x' | 'y') => [Math.min(...p.map((v) => v[k])), Math.max(...p.map((v) => v[k]))];
      const [x0, x1] = range('x');
      const [y0, y1] = range('y');
      // centre what is seen (a little low: the cards carry labels along the top), then step back or closer until it fills the frame
      const reach = d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      centre.add(new THREE.Vector3(((x0 + x1) / 2) * reach * camera.aspect, ((y0 + y1) / 2 + 0.09) * reach, 0).applyQuaternion(camera.quaternion).multiplyScalar(0.8));
      d *= 1 + (Math.max((x1 - x0) / 1.72, (y1 - y0) / 1.42) - 1) * 0.7;
    }
  }, [camera, box]);
  return null;
}

function Studio({ product, onReady }: { product: Product; onReady: (gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) => void }) {
  const mats = useMemo(() => getProductMaterials(product, 'high', true), [product]);
  const box = useMemo(() => {
    const s = stackSpec(product);
    return new THREE.Box3(new THREE.Vector3(-s.length / 2, 0, -s.depth / 2), new THREE.Vector3(s.length / 2, s.height, s.depth / 2));
  }, [product]);
  const size = box.getSize(new THREE.Vector3()).length();
  return (
    <Canvas
      shadows="percentage"
      dpr={2}
      frameloop="demand"
      camera={{ fov: 22, near: 0.1, far: 200 }}
      gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }}
      onCreated={({ gl, scene, camera }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.02;
        // the environment is captured on the first frames
        let n = 0;
        const tick = () => (++n < 12 ? requestAnimationFrame(tick) : onReady(gl, scene, camera));
        requestAnimationFrame(tick);
      }}
    >
      <Framing box={box} />
      <hemisphereLight args={['#fff6e8', '#9c7b54', 0.55]} />
      <directionalLight
        position={[size * 0.55, size * 1.1, size * 0.9]}
        intensity={2.9}
        color="#fff0d8"
        castShadow
        shadow-mapSize={[4096, 4096]}
        shadow-radius={5}
        shadow-bias={-0.0003}
        shadow-normalBias={0.012}
        shadow-camera-left={-size * 0.7}
        shadow-camera-right={size * 0.7}
        shadow-camera-top={size * 0.7}
        shadow-camera-bottom={-size * 0.7}
        shadow-camera-far={size * 4}
      />
      <Environment resolution={128} frames={1} environmentIntensity={0.55}>
        <color attach="background" args={['#8d8172']} />
        <Lightformer intensity={2.4} color="#fff6e8" position={[2, 8, 4]} scale={[10, 10, 1]} target={[0, 0, 0]} />
        <Lightformer intensity={1.1} color="#dfe9f2" position={[-8, 3, 3]} scale={[6, 6, 1]} target={[0, 0, 0]} />
        <Lightformer intensity={0.9} color="#ffd9a0" position={[8, 2, -3]} scale={[5, 5, 1]} target={[0, 0, 0]} />
      </Environment>
      <ProductStack product={product} mats={mats} quality="high" seed={3} />
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[size * 6, size * 6]} />
        <shadowMaterial color="#3a2618" opacity={0.42} />
      </mesh>
    </Canvas>
  );
}

const root = createRoot(document.getElementById('root')!);
const distinct = new Map(products.map((p) => [renderKey(p), p]));

async function shoot(key: string) {
  await document.fonts.ready;
  const product = distinct.get(key)!;
  return new Promise<Record<number, string>>((done) =>
    root.render(
      <Studio
        key={key}
        product={product}
        onReady={(gl, scene, camera) => {
          gl.shadowMap.needsUpdate = true;
          gl.render(scene, camera);
          done(webpSizes(gl.domElement, RENDER_WIDTHS, 0.8));
        }}
      />,
    ),
  );
}

Object.assign(window, { studio: { keys: [...distinct.keys()], shoot, formwork: () => shootFormwork(root) } });
