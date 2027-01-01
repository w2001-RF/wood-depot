import type * as THREE from 'three';

/** Seconds of scene time, shared by every shader that drifts or sways. Updated by <SceneClock>. */
export const sceneTime = { value: 0 };

/**
 * Volumetric light: marches through the air behind the lit surface of a beam and
 * adds up drifting haze, instead of showing the flat side of a cone. Beam edges
 * fade out because the line of sight crosses less lit air there.
 */
export function volumetricShaft(material: THREE.MeshBasicMaterial): THREE.MeshBasicMaterial {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wdTime = sceneTime;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying vec3 wdPos;\nvarying vec3 wdNor;\nvoid main() {')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nwdPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nwdNor = mat3(modelMatrix) * normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float wdTime;\nvarying vec3 wdPos;\nvarying vec3 wdNor;\nvoid main() {')
      .replace(
        '#include <map_fragment>',
        /* glsl */ `#include <map_fragment>
        vec3 wdRay = normalize(wdPos - cameraPosition);
        float wdHaze = 0.0;
        for (int i = 0; i < 6; i++) {
          vec3 p = wdPos + wdRay * (float(i) * 0.55) + vec3(wdTime * 0.12, -wdTime * 0.05, wdTime * 0.07);
          wdHaze += 0.5 + 0.5 * sin(p.x * 1.9 + sin(p.y * 1.3 + p.z)) * sin(p.y * 1.1 + sin(p.z * 1.7)) * sin(p.z * 1.5 + p.x * 0.6);
        }
        diffuseColor.a *= (wdHaze / 3.0) * pow(abs(dot(normalize(wdNor), wdRay)), 1.4) * 1.5;`,
      );
  };
  material.customProgramCacheKey = () => 'wd-shaft';
  return material;
}
