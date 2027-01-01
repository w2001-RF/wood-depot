import * as THREE from 'three';
import { rng } from './textures';
import { sceneTime } from './volumetric';

/**
 * A mass of foliage: sprays of leaves on crossed cards, set on a flattened ball
 * and hanging from it. Every card is lit as if it were the ball's own surface,
 * which gives soft volume instead of a pile of flat planes.
 */
export function foliageGeometry(cards: number) {
  const r = rng(47);
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  const side = new THREE.Vector3();
  const down = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let i = 0; i < cards; i++) {
    // even spread over the ball (golden angle), pulled in at random to fill it
    const y = 1 - (2 * (i + 0.5)) / cards;
    const a = i * 2.39996 + r() * 0.5;
    const ring = Math.sqrt(1 - y * y);
    n.set(Math.cos(a) * ring, y, Math.sin(a) * ring);
    c.copy(n).multiplyScalar(0.5 + r() * 0.4);
    c.y *= 0.78;
    const turn = a + (r() - 0.5) * 2.2;
    side.set(-Math.sin(turn), (r() - 0.5) * 0.5, Math.cos(turn)).normalize();
    down.set(n.x * 0.55, -1, n.z * 0.55).normalize();
    const w = 0.34 + r() * 0.16;
    const h = 0.44 + r() * 0.2;
    const first = pos.length / 3;
    const flip = r() < 0.5 ? 0 : 1;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      p.copy(c).addScaledVector(side, sx * w).addScaledVector(down, sy * h);
      pos.push(p.x, p.y, p.z);
      // lit from the ball, with a hint of its own direction
      p.multiplyScalar(0.8).add(n).normalize();
      nor.push(p.x, p.y * 0.8 + 0.25, p.z);
      uv.push(flip ? (1 - sx) / 2 : (sx + 1) / 2, (1 - sy) / 2);
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/** Leaf cards swaying in the wind, lit as the rounded mass they stand for. */
export function leafMaterial(map: THREE.Texture, smoothEdges: boolean) {
  const leaves = new THREE.MeshStandardMaterial({ map, alphaTest: 0.36, side: THREE.DoubleSide, roughness: 0.72, alphaToCoverage: smoothEdges });
  leaves.onBeforeCompile = (shader) => {
    shader.uniforms.wdTime = sceneTime;
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'uniform float wdTime;\nvoid main() {').replace(
      '#include <begin_vertex>',
      /* glsl */ `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float wdPhase = instanceMatrix[3].x + instanceMatrix[3].z;
        // the hanging tips move more than the stalks
        transformed.xz += (1.1 - uv.y) * 0.05 * vec2(sin(wdTime * 1.3 + wdPhase + position.y * 3.0), cos(wdTime * 1.1 + wdPhase + position.x * 3.0));
      #endif`,
    );
    // both sides of a card keep the light of the mass it stands for
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
  };
  leaves.customProgramCacheKey = () => 'wd-leaves';
  return leaves;
}
