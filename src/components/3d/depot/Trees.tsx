import { useMemo } from 'react';
import * as THREE from 'three';
import type { QualityLevel } from '../../../types';
import { aimBone } from '../animation/ik';
import { foliageGeometry, leafMaterial } from '../materials/foliage';
import { barkTexture, leafSprayTexture, rng, surfaceFrom } from '../materials/textures';
import { MatrixInstances } from './Environment';

/** Eucalyptus windbreak around the site — the typical Gharb horizon. */
export function Trees({ quality }: { quality: QualityLevel }) {
  const low = quality === 'low';
  const parts = useMemo(() => {
    const r = rng(3);
    const trees: { x: number; z: number; h: number; s: number }[] = [];
    for (let i = 0; i < (low ? 12 : 26); i++) trees.push({ x: (i % 2 ? 1 : -1) * (26 + r() * 14), z: 24 - i * 3.4 - r() * 2, h: 9 + r() * 7, s: 2.5 + r() * 1.7 });
    for (let i = 0; i < 8; i++) trees.push({ x: -20 + i * 6 + r() * 2, z: -70 - r() * 8, h: 10 + r() * 6, s: 3 + r() * 1.5 });
    const wood: THREE.Matrix4[] = [];
    const foliage: THREE.Matrix4[] = [];
    const tints: THREE.Color[] = [];
    const o = new THREE.Object3D();
    const limb = (a: THREE.Vector3, b: THREE.Vector3, thick: number) => {
      aimBone(o, a, b);
      o.scale.set(a.distanceTo(b), thick, thick);
      o.updateMatrix();
      wood.push(o.matrix.clone());
    };
    for (const t of trees) {
      // the trunk leans, then bends at the first fork
      const root = new THREE.Vector3(t.x, -0.1, t.z);
      const fork = new THREE.Vector3(t.x + (r() - 0.5) * 0.9, t.h * (0.42 + r() * 0.12), t.z + (r() - 0.5) * 0.9);
      const top = new THREE.Vector3(fork.x + (r() - 0.5) * 1.3, t.h * 0.86, fork.z + (r() - 0.5) * 1.3);
      limb(root, fork, 1.1 + r() * 0.3);
      limb(fork, top, 0.68);
      const grey = 0.84 + r() * 0.24;
      const masses = low ? 4 : 7;
      const turn = r() * 6.28;
      for (let j = 0; j < masses; j++) {
        const k = j / (masses - 1);
        const a = turn + j * 2.4;
        // wide and ragged below, narrow at the top
        const out = t.s * (j === masses - 1 ? 0.1 : 0.85 - k * 0.45) * (0.7 + r() * 0.5);
        const at = new THREE.Vector3(top.x + Math.cos(a) * out, t.h * (0.62 + k * 0.38) + r() * 0.5, top.z + Math.sin(a) * out);
        const from = new THREE.Vector3().lerpVectors(fork, top, Math.min(0.95, 0.15 + k * 0.8));
        limb(from, at, 0.3 - k * 0.1);
        const size = t.s * (0.78 - k * 0.2) * (0.85 + r() * 0.3);
        o.position.copy(at);
        o.rotation.set((r() - 0.5) * 0.4, r() * 6.28, (r() - 0.5) * 0.4);
        o.scale.set(size, size * (0.85 + r() * 0.25), size);
        o.updateMatrix();
        foliage.push(o.matrix.clone());
        // silver-green, each tree with its own tint, lower masses a little darker
        const v = grey * (0.82 + k * 0.2) * (0.94 + r() * 0.12);
        tints.push(new THREE.Color(v * (0.94 + r() * 0.12), v, v * (0.88 + r() * 0.14)));
      }
    }
    return { wood, foliage, tints };
  }, [low]);
  const geos = useMemo(() => {
    const limb = new THREE.CylinderGeometry(0.15, 0.24, 1, 8, 1, true);
    limb.rotateZ(-Math.PI / 2).translate(0.5, 0, 0); // along +X, as aimBone expects
    return { limb, foliage: foliageGeometry(low ? 30 : 64) };
  }, [low]);
  const mats = useMemo(() => {
    const bark = barkTexture();
    const relief = low ? null : surfaceFrom(bark, 2.5, (lum) => [lum, 0.95, 0]);
    const wood = new THREE.MeshStandardMaterial({ map: bark, normalMap: relief?.normal ?? null, roughness: 0.92 });
    const leaves = leafMaterial(leafSprayTexture(), !low);
    return { wood, leaves };
  }, [low]);
  const shadows = quality === 'high';
  return (
    <group>
      <MatrixInstances geometry={geos.limb} material={mats.wood} matrices={parts.wood} castShadow={shadows} />
      <MatrixInstances geometry={geos.foliage} material={mats.leaves} matrices={parts.foliage} colors={parts.tints} castShadow={shadows} />
    </group>
  );
}
