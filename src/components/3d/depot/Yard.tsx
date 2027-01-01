import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { SITE, WAREHOUSE } from '../../../config/depotLayout';
import type { QualityLevel } from '../../../types';
import { prefersReducedMotion } from '../../../utils/webgl';
import { VerletBody } from '../animation/verlet';
import type { DepotMaterials } from '../materials/materials';
import { flagTexture, rng } from '../materials/textures';
import { sceneTime } from '../materials/volumetric';
import { mtx } from './Environment';
import { erodedHeights } from './erosion';

/** Drives every shader that reads sceneTime. */
export function SceneClock() {
  const still = useMemo(() => prefersReducedMotion(), []);
  useFrame((_, dt) => {
    if (!still) sceneTime.value += Math.min(dt, 0.1);
  });
  return null;
}

/** Breeze shared by the flag and the grass: steady, with gusts. */
const gust = (t: number) => 0.55 + 0.3 * Math.sin(t * 0.7) + 0.25 * Math.sin(t * 1.9 + 1) * Math.sin(t * 0.43);

/**
 * Earth floor displaced by rain erosion. Relief stays within `lo`..`hi` metres
 * (the visitor walks on a flat plane) and sinks to `edge` at the border.
 */
export function erodedGround(w: number, d: number, tile: number, seed: number, lo: number, hi: number, edge: number): THREE.BufferGeometry {
  const n = 96;
  const heights = erodedHeights(n, seed);
  const g = new THREE.PlaneGeometry(w, d, 80, 44);
  const uv = g.attributes.uv;
  const pos = g.attributes.position;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    const h = heights[Math.round(v * (n - 1)) * n + Math.round(u * (n - 1))];
    const inside = THREE.MathUtils.smoothstep(Math.min(u * w, (1 - u) * w, v * d, (1 - v) * d), 0, 1.2);
    pos.setZ(i, edge + (lo + (hi - lo) * h - edge) * inside);
    uv.setXY(i, (u * w) / tile, (v * d) / tile);
  }
  g.rotateX(-Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

/** Courtyard and both yards: rilled, trodden earth instead of a flat sheet. */
export function ErodedYards({ mats }: { mats: DepotMaterials }) {
  const W = WAREHOUSE;
  const geos = useMemo(
    () => ({
      court: erodedGround(W.maxX - W.minX, 16, 7, 5, -0.014, 0.034, -0.004),
      back: erodedGround(32, W.minZ - SITE.minZ, 9, 9, -0.014, 0.03, -0.03),
      front: erodedGround(SITE.maxX - SITE.minX, SITE.maxZ, 9, 14, -0.014, 0.026, -0.03),
    }),
    [W],
  );
  return (
    <group>
      <mesh geometry={geos.court} material={mats.courtyard} position={[0, 0, -24]} receiveShadow />
      <mesh geometry={geos.back} material={mats.ground} position={[0, 0, (SITE.minZ + W.minZ) / 2]} receiveShadow />
      <mesh geometry={geos.front} material={mats.ground} position={[0, 0, SITE.maxZ / 2]} receiveShadow />
    </group>
  );
}

const GUIDES = 8;
const STRAND = 5;

/**
 * Dry grass along the fences, simulated the way hair is: a few guide strands are
 * solved on the CPU (Verlet, pinned at the root), and the vertex shader bends
 * each of the thousands of blades like the guide it belongs to.
 */
export function Grass({ quality }: { quality: QualityLevel }) {
  const still = useMemo(() => prefersReducedMotion(), []);
  const tufts = quality === 'high' ? 900 : 420;
  const blade = useMemo(() => {
    const r = rng(71);
    const pos: number[] = [];
    const nor: number[] = [];
    for (let b = 0; b < 9; b++) {
      const a = r() * 6.28;
      const x = (r() - 0.5) * 0.22;
      const z = (r() - 0.5) * 0.22;
      const h = 0.55 + r() * 0.45;
      const w = 0.011 + r() * 0.008;
      const lean = 0.1 + r() * 0.3;
      const at = (k: number, side: number): number[] => {
        const half = w * (1 - k * 0.85) * side;
        return [x + Math.cos(a) * half - Math.sin(a) * lean * k * k, h * k, z + Math.sin(a) * half + Math.cos(a) * lean * k * k];
      };
      const quad = [at(0, -1), at(0, 1), at(0.55, -1), at(0.55, 1), at(1, 0)];
      for (const i of [0, 1, 2, 2, 1, 3, 2, 3, 4]) {
        pos.push(...quad[i]);
        nor.push(-Math.sin(a) * 0.4, 0.9, Math.cos(a) * 0.4);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    return g;
  }, []);
  const bends = useMemo(() => Array.from({ length: GUIDES }, () => new THREE.Vector3()), []);
  const material = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.wdBend = { value: bends };
      shader.vertexShader = shader.vertexShader.replace('void main() {', `uniform vec3 wdBend[${GUIDES}];\nvoid main() {`).replace(
        '#include <project_vertex>',
        /* glsl */ `
        int wdGuide = int(mod(abs(floor(instanceMatrix[3].x * 1.3) + floor(instanceMatrix[3].z * 0.7)), ${GUIDES}.0));
        vec3 wdB = wdBend[wdGuide] * position.y * position.y;
        vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);
        mvPosition.xyz += wdB * length(instanceMatrix[1].xyz);
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`,
      );
    };
    m.customProgramCacheKey = () => 'wd-grass';
    return m;
  }, [bends]);
  const guides = useMemo(
    () =>
      Array.from({ length: GUIDES }, () => {
        const s = new VerletBody(STRAND);
        for (let i = 0; i < STRAND; i++) s.set(i, 0, i / (STRAND - 1), 0);
        // the root is clamped: its first segment cannot turn
        s.pin(0);
        s.pin(1);
        for (let i = 0; i < STRAND - 1; i++) s.link(i, i + 1);
        return s;
      }),
    [],
  );
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const r = rng(37);
    const W = WAREHOUSE;
    // [x0, z0, x1, z1]: strips at the foot of the fences and outer walls
    const strips = [
      [SITE.minX + 0.5, 1, SITE.minX + 0.5, SITE.maxZ - 0.6],
      [SITE.maxX - 0.5, 1, SITE.maxX - 0.5, SITE.maxZ - 0.6],
      [SITE.minX + 1, SITE.maxZ - 0.6, -6, SITE.maxZ - 0.6],
      [6, SITE.maxZ - 0.6, SITE.maxX - 1, SITE.maxZ - 0.6],
      [W.minX, 0.6, -4.5, 0.6],
      [4.5, 0.6, W.maxX, 0.6],
      [-15.5, SITE.minZ + 0.6, 15.5, SITE.minZ + 0.6],
      [-15.5, SITE.minZ + 1, -15.5, W.minZ - 1],
      [15.5, SITE.minZ + 1, 15.5, W.minZ - 1],
    ];
    const c = new THREE.Color();
    for (let i = 0; i < tufts; i++) {
      const s = strips[i % strips.length];
      const k = r();
      const clump = Math.sin(k * 40 + i) * 0.15;
      const size = 0.24 + r() * r() * 0.42;
      m.setMatrixAt(i, mtx([s[0] + (s[2] - s[0]) * k + (r() - 0.5) * 0.7 + clump, -0.02, s[1] + (s[3] - s[1]) * k + (r() - 0.5) * 0.7], [0, r() * 6.28, 0], [size * 1.1, size, size * 1.1]));
      m.setColorAt(i, c.setHSL(0.13 + r() * 0.08, 0.38 + r() * 0.16, 0.2 + r() * 0.14));
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }, [tufts]);
  useFrame((_, dt) => {
    if (still) return;
    const t = sceneTime.value;
    guides.forEach((s, g) => {
      const wind = gust(t - g * 0.35);
      s.advance(
        Math.min(dt, 0.1),
        (i, a) => {
          // stiffness pulls each point back above its root; the tip feels the wind most
          const k = i / (STRAND - 1);
          a[0] = wind * 9 * k - s.pos[i * 3] * 60;
          a[1] = (k - s.pos[i * 3 + 1]) * 60;
          a[2] = Math.sin(t * 3.1 + g) * wind * 4 * k - s.pos[i * 3 + 2] * 60;
        },
        0.05,
        3,
      );
      const o = (STRAND - 1) * 3;
      bends[g].set(s.pos[o], s.pos[o + 1] - 1, s.pos[o + 2]).multiplyScalar(2.2);
    });
  });
  if (quality === 'low') return null;
  return <instancedMesh ref={ref} args={[blade, material, tufts]} receiveShadow raycast={() => null} />;
}

const COLS = 16;
const ROWS = 10;

/** Flag at the entrance: a cloth of distance constraints, pinned along the pole. */
export function Flag({ mats, quality, position }: { mats: DepotMaterials; quality: QualityLevel; position: [number, number, number] }) {
  const still = useMemo(() => quality === 'low' || prefersReducedMotion(), [quality]);
  const w = 2.1;
  const h = 1.3;
  const geometry = useMemo(() => new THREE.PlaneGeometry(w, h, COLS - 1, ROWS - 1), []);
  const material = useMemo(() => new THREE.MeshStandardMaterial({ map: flagTexture(), roughness: 0.88, side: THREE.DoubleSide }), []);
  useLayoutEffect(
    () => () => {
      geometry.dispose();
      material.map?.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  const sim = useMemo(() => {
    const s = new VerletBody(COLS * ROWS);
    const at = (c: number, r: number) => r * COLS + c;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) s.set(at(c, r), (c / (COLS - 1)) * w, h / 2 - (r / (ROWS - 1)) * h, Math.sin(c * 0.7) * 0.05);
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        if (c === 0) s.pin(at(c, r));
        if (c + 1 < COLS) s.link(at(c, r), at(c + 1, r)); // weft
        if (r + 1 < ROWS) s.link(at(c, r), at(c, r + 1)); // warp
        if (c + 1 < COLS && r + 1 < ROWS) s.link(at(c, r), at(c + 1, r + 1)); // shear
        if (c + 2 < COLS) s.link(at(c, r), at(c + 2, r)); // bending
      }
    return s;
  }, []);
  const step = (dt: number, t: number) => {
    const wind = gust(t);
    sim.advance(
      dt,
      (i, a) => {
        const x = sim.pos[i * 3];
        const y = sim.pos[i * 3 + 1];
        // ripples travel down the cloth, away from the pole
        a[0] = 13 * wind;
        a[1] = -5;
        a[2] = Math.sin(x * 4.2 - t * 7 + y) * 9 * wind * (0.3 + x);
      },
      0.03,
      4,
    );
    (geometry.attributes.position.array as Float32Array).set(sim.pos);
    geometry.attributes.position.needsUpdate = true;
    geometry.computeVertexNormals();
  };
  // already flying on the first frame
  useLayoutEffect(() => {
    for (let i = 0; i < 90; i++) step(1 / 60, i / 60);
    geometry.computeBoundingSphere();
    if (geometry.boundingSphere) geometry.boundingSphere.radius = w * 1.5;
  }, [sim]); // eslint-disable-line react-hooks/exhaustive-deps
  useFrame((_, dt) => {
    if (!still) step(Math.min(dt, 0.1), sceneTime.value + 1.5);
  });
  return (
    <group position={position}>
      <mesh position={[0, 2.9, 0]} material={mats.chrome} castShadow>
        <cylinderGeometry args={[0.035, 0.05, 5.8, 10]} />
      </mesh>
      <mesh position={[0, 5.85, 0]} material={mats.paintOchre}>
        <sphereGeometry args={[0.07, 10, 8]} />
      </mesh>
      <mesh geometry={geometry} material={material} position={[0.04, 5.0, 0]} receiveShadow />
    </group>
  );
}
