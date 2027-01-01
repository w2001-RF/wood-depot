import type * as THREE from 'three';

/**
 * Gives every instanced piece its own cut of the shared textures, so a pile of
 * 200 boards drawn in one call does not repeat the same grain 200 times. The
 * offset comes from the piece's own position: no extra attribute to upload.
 *
 * - `face`: grain that tiles both ways starts at a random point.
 * - `end`:  one of the two end-grain cells of its row, randomly mirrored.
 * - `box`:  for plain unit boxes scaled to size. UVs are rebuilt in metres with
 *           the grain along the longest side, instead of stretching one tile.
 */
export type PieceUv = 'face' | 'end' | 'box';

const ID = /* glsl */ `
  vec2 wdRand = vec2(0.0);
  #ifdef USE_INSTANCING
    vec3 wdP = instanceMatrix[3].xyz;
    wdRand = fract(sin(vec2(dot(wdP, vec3(12.99, 78.23, 37.72)), dot(wdP, vec3(39.35, 11.14, 83.16)))) * 4375.85);
  #endif
`;

const UV: Record<PieceUv, string> = {
  face: /* glsl */ `vec2 wdUv = uv + wdRand;`,
  end: /* glsl */ `
    float wdRow = step(0.5, uv.y);
    vec2 wdUv = uv;
    if (fract(wdRand.x * 7.0) > 0.5) wdUv.x = 0.5 - wdUv.x;
    if (fract(wdRand.y * 7.0) > 0.5) wdUv.y = 0.5 + wdRow - wdUv.y;
    wdUv.x += step(0.5, wdRand.x) * 0.5;
  `,
  box: /* glsl */ `
    vec3 wdS = vec3(1.0);
    #ifdef USE_INSTANCING
      wdS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    #endif
    vec3 wdQ = position * wdS;
    vec3 wdN = abs(normal);
    if (wdS.z > wdS.x && wdS.z > wdS.y) { wdQ = wdQ.zyx; wdN = wdN.zyx; }
    else if (wdS.y > wdS.x) { wdQ = wdQ.yxz; wdN = wdN.yxz; }
    vec2 wdUv = (wdN.x > 0.7 ? wdQ.zy : wdN.y > wdN.z ? wdQ.xz : wdQ.xy) / 1.1 + wdRand;
  `,
};

const ASSIGN = /* glsl */ `
  #ifdef USE_MAP
    vMapUv = wdUv;
  #endif
  #ifdef USE_NORMALMAP
    vNormalMapUv = wdUv;
  #endif
  #ifdef USE_AOMAP
    vAoMapUv = wdUv;
  #endif
  #ifdef USE_ROUGHNESSMAP
    vRoughnessMapUv = wdUv;
  #endif
  #ifdef USE_METALNESSMAP
    vMetalnessMapUv = wdUv;
  #endif
`;

export function withPieceUv<M extends THREE.Material>(material: M, kind: PieceUv): M {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\n{${ID}${UV[kind]}${ASSIGN}}`);
  };
  material.customProgramCacheKey = () => `wd-${kind}`;
  return material;
}
