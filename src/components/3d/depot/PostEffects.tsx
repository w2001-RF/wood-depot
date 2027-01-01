import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { FullScreenQuad } from 'three-stdlib';
import { useDepotStore } from '../../../stores/depotStore';
import { selectOverlayOpen, useUiStore } from '../../../stores/uiStore';
import { prefersReducedMotion } from '../../../utils/webgl';
import { SUN_POS } from './Environment';

const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const DEPTH = /* glsl */ `
  uniform sampler2D tDepth;
  uniform mat4 uInvProj;
  vec3 viewPos(vec2 uv) {
    vec4 p = uInvProj * vec4(vec3(uv, texture2D(tDepth, uv).x) * 2.0 - 1.0, 1.0);
    return p.xyz / p.w;
  }
  float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

/**
 * Screen-space ray tracing at half size: rays leave each visible point and are
 * marched through the depth buffer. R = ambient occlusion (rays over the
 * hemisphere), G = contact shadow (one ray towards the sun).
 */
const TRACE = /* glsl */ `
  varying vec2 vUv;
  ${DEPTH}
  uniform mat4 uProj;
  uniform vec3 uSun;
  vec2 toUv(vec3 p) { vec4 c = uProj * vec4(p, 1.0); return c.xy / c.w * 0.5 + 0.5; }
  void main() {
    vec3 p = viewPos(vUv);
    float far = -p.z;
    if (far > 60.0) { gl_FragColor = vec4(1.0); return; }
    vec3 n = normalize(cross(dFdx(p), dFdy(p)));
    float j = dither(gl_FragCoord.xy);
    vec3 o = p + n * (0.01 + far * 0.002);
    float occ = 0.0;
    for (int i = 0; i < 6; i++) {
      float a = (float(i) + j) * 2.39996;
      float z = 1.0 - (float(i) + 0.5) / 6.0;
      vec3 d = vec3(cos(a), sin(a), 0.0) * sqrt(1.0 - z * z);
      d.z = z;
      vec3 t = normalize(abs(n.y) < 0.99 ? cross(n, vec3(0.0, 1.0, 0.0)) : vec3(1.0, 0.0, 0.0));
      d = t * d.x + cross(n, t) * d.y + n * d.z;
      for (int s = 1; s <= 3; s++) {
        vec3 q = o + d * 0.55 * (float(s) - 0.6 * j) / 3.0;
        vec2 uv = toUv(q);
        if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
        float gap = viewPos(uv).z - q.z;
        if (gap > 0.01 && gap < 0.6) { occ += 1.0 - float(s - 1) / 4.0; break; }
      }
    }
    float sun = 1.0;
    if (dot(n, uSun) > 0.05)
      for (int s = 1; s <= 8; s++) {
        vec3 q = o + uSun * 0.34 * (float(s) - j) / 8.0;
        float gap = viewPos(toUv(q)).z - q.z;
        if (gap > 0.008 && gap < 0.16) { sun = 0.0; break; }
      }
    float fade = smoothstep(60.0, 25.0, far);
    gl_FragColor = vec4(mix(1.0, 1.0 - occ / 6.0, fade), mix(1.0, sun, smoothstep(22.0, 10.0, far)), far / 100.0, 1.0);
  }
`;

/** Removes the dither without crossing depth edges. */
const SMOOTH = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap;
  uniform vec2 uTexel;
  void main() {
    vec4 c = texture2D(tMap, vUv);
    vec2 sum = vec2(0.0);
    float w = 0.0;
    for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) {
      vec4 s = texture2D(tMap, vUv + vec2(float(x), float(y)) * uTexel);
      float k = exp(-abs(s.b - c.b) * 100.0 / (0.05 + c.b * 4.0));
      sum += s.rg * k; w += k;
    }
    gl_FragColor = vec4(sum / w, c.b, 1.0);
  }
`;

/** Keeps what is brighter than white, then blurs it: light sources glow. */
const GLOW = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap;
  uniform vec2 uStep;
  uniform float uThreshold;
  void main() {
    vec3 sum = vec3(0.0);
    for (int i = -5; i <= 5; i++) {
      vec3 c = min(texture2D(tMap, vUv + uStep * float(i)).rgb, vec3(6.0));
      float l = max(c.r, max(c.g, c.b));
      c *= max(0.0, l - uThreshold) / max(l, 1e-4);
      sum += c * exp(-float(i * i) / 11.0);
    }
    gl_FragColor = vec4(sum / 5.85, 1.0);
  }
`;

const FINAL = /* glsl */ `
  varying vec2 vUv;
  ${DEPTH}
  uniform sampler2D tColor;
  uniform sampler2D tTrace;
  uniform sampler2D tGlow;
  uniform mat4 uReproject;
  uniform float uShutter;
  uniform float uFocus;
  uniform float uAperture;
  uniform float uAspect;
  float blurOf(float z) { return clamp(abs(1.0 / uFocus - 1.0 / z) * uAperture, 0.0, 0.016); }
  void main() {
    vec3 col = texture2D(tColor, vUv).rgb;
    float depth = texture2D(tDepth, vUv).x;
    vec2 velocity = vec2(0.0);
    if (uShutter > 0.0) {
      // motion blur: where this point was on screen in the previous frame
      vec4 was = uReproject * vec4(vec3(vUv, depth) * 2.0 - 1.0, 1.0);
      velocity = (vUv - (was.xy / was.w * 0.5 + 0.5)) * uShutter;
      velocity *= min(1.0, 0.03 / max(length(velocity), 1e-5));
    }
    // depth of field and motion blur share their samples: a disc dragged along the movement
    float coc = uAperture > 0.0 ? blurOf(-viewPos(vUv).z) : 0.0;
    if (coc > 0.0008 || length(velocity) > 0.0008) {
      col = min(col, vec3(8.0));
      float w = 1.0;
      float j = dither(gl_FragCoord.xy);
      for (int i = 0; i < 20; i++) {
        float k = (float(i) + j) / 20.0;
        float a = float(i) * 2.39996 + j * 6.283;
        vec2 uv = vUv + vec2(cos(a), sin(a) * uAspect) * sqrt(k) * coc + velocity * (k - 0.5);
        // a sharp foreground must not bleed into the blur behind it
        float s = uAperture > 0.0 ? smoothstep(0.0, 1.0, (blurOf(-viewPos(uv).z) + 0.0006 + length(velocity)) / (coc + 0.0006 + length(velocity))) : 1.0;
        col += min(texture2D(tColor, uv).rgb, vec3(8.0)) * s;
        w += s;
      }
      col /= w;
    }
    vec2 traced = texture2D(tTrace, vUv).rg;
    col *= mix(0.42, 1.0, traced.r) * mix(0.72, 1.0, traced.g);
    col += texture2D(tGlow, vUv).rgb * 0.16;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // colour grade: cool shadows, warm highlights, a little more contrast and colour
    vec3 g = gl_FragColor.rgb;
    float l = dot(g, vec3(0.2126, 0.7152, 0.0722));
    g = mix(vec3(l), g, 1.07);
    g += mix(vec3(-0.008, 0.0, 0.014), vec3(0.014, 0.005, -0.012), smoothstep(0.1, 0.8, l));
    g = mix(g, g * g * (3.0 - 2.0 * g), 0.14);
    g *= 1.0 - 0.16 * smoothstep(0.45, 0.95, length((vUv - 0.5) * vec2(1.0, 0.85)) * 1.3);
    gl_FragColor.rgb = g + (dither(gl_FragCoord.xy) - 0.5) / 255.0;
  }
`;

const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, toneMapped = false) =>
  new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped });

/**
 * High quality only: takes over rendering. Scene in HDR → traced occlusion and
 * contact shadows → glow → one final pass for depth of field, motion blur, tone
 * mapping and colour grade. Depth of field only serves the entrance shot and the
 * background of an open product sheet; walking around stays sharp.
 */
export function PostEffects() {
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const still = useMemo(() => prefersReducedMotion(), []);

  const fx = useMemo(() => {
    const hdr = { type: THREE.HalfFloatType, depthBuffer: false };
    const scene = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    scene.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    const trace = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { ...hdr, magFilter: THREE.LinearFilter }));
    const glow = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, hdr));
    const u = (value: unknown) => ({ value });
    const depth = { tDepth: u(scene.depthTexture), uInvProj: u(new THREE.Matrix4()) };
    const mats = {
      trace: pass(TRACE, { ...depth, uProj: u(new THREE.Matrix4()), uSun: u(new THREE.Vector3()) }),
      smooth: pass(SMOOTH, { tMap: u(trace[0].texture), uTexel: u(new THREE.Vector2()) }),
      glowX: pass(GLOW, { tMap: u(scene.texture), uStep: u(new THREE.Vector2()), uThreshold: u(1.6) }),
      glowY: pass(GLOW, { tMap: u(glow[0].texture), uStep: u(new THREE.Vector2()), uThreshold: u(0) }),
      final: pass(
        FINAL,
        { ...depth, tColor: u(scene.texture), tTrace: u(trace[1].texture), tGlow: u(glow[1].texture), uReproject: u(new THREE.Matrix4()), uShutter: u(0), uFocus: u(10), uAperture: u(0), uAspect: u(1) },
        true,
      ),
    };
    return { scene, trace, glow, mats, quad: new FullScreenQuad(mats.final), was: new THREE.Matrix4(), now: new THREE.Matrix4(), started: false };
  }, []);

  useEffect(
    () => () => {
      [fx.scene, ...fx.trace, ...fx.glow].forEach((t) => t.dispose());
      fx.scene.depthTexture?.dispose();
      Object.values(fx.mats).forEach((m) => m.dispose());
      fx.quad.dispose();
    },
    [fx],
  );

  useEffect(() => {
    const w = Math.max(1, Math.round(size.width * dpr));
    const h = Math.max(1, Math.round(size.height * dpr));
    const part = (t: THREE.WebGLRenderTarget, k: number) => t.setSize(Math.max(1, Math.round(w / k)), Math.max(1, Math.round(h / k)));
    fx.scene.setSize(w, h);
    fx.trace.forEach((t) => part(t, 2));
    fx.glow.forEach((t) => part(t, 4));
    fx.mats.smooth.uniforms.uTexel.value.set(2 / w, 2 / h);
    fx.mats.glowX.uniforms.uStep.value.set(5 / w, 0);
    fx.mats.glowY.uniforms.uStep.value.set(0, 5 / h);
    fx.mats.final.uniforms.uAspect.value = w / h;
  }, [fx, size, dpr]);

  // a positive priority hands rendering over to this callback
  useFrame(({ scene, camera }, dt) => {
    const { mats, quad } = fx;
    const draw = (m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) => {
      quad.material = m;
      gl.setRenderTarget(to);
      quad.render(gl);
    };
    gl.setRenderTarget(fx.scene);
    gl.render(scene, camera);

    const shot = useDepotStore.getState().phase === 'cinematic';
    const sheet = selectOverlayOpen(useUiStore.getState());
    mats.trace.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
    mats.trace.uniforms.uProj.value.copy(camera.projectionMatrix);
    mats.trace.uniforms.uSun.value.copy(SUN_POS).transformDirection(camera.matrixWorldInverse);
    const f = mats.final.uniforms;
    fx.now.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    f.uReproject.value.copy(fx.now).invert().premultiply(fx.was);
    // exposure of 1/100 s, whatever the frame rate; longer during the entrance shot
    f.uShutter.value = still || !fx.started ? 0 : Math.min(1, (shot ? 1 / 48 : 1 / 130) / Math.max(dt, 1 / 240));
    f.uAperture.value = sheet ? 0.05 : shot && !still ? 0.035 * THREE.MathUtils.smoothstep(camera.position.z, 0.5, 7) : 0;
    // the entrance shot focuses on the doorway it flies to, then everything turns sharp for the visit
    f.uFocus.value = sheet ? 1.2 : Math.max(3, camera.position.z + 1);
    fx.was.copy(fx.now);
    fx.started = true;

    draw(mats.trace, fx.trace[0]);
    draw(mats.smooth, fx.trace[1]);
    draw(mats.glowX, fx.glow[0]);
    draw(mats.glowY, fx.glow[1]);
    draw(mats.final, null);
  }, 1);
  return null;
}
