// Post-processing for high quality (and for captures and icons at every quality): the scene is
// drawn into a floating-point target, bright glints bloom softly, a light vignette frames it,
// then the same ACES tone mapping three uses on screen, and sRGB.
import * as THREE from "three";

const fsVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// Keep what is brighter than the threshold (with a soft knee), downsampled 2x with a 4-tap box.
const brightFragment = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uThreshold;
varying vec2 vUv;
void main() {
  vec3 c = vec3(0.0);
  c += texture(tSrc, vUv + uTexel * vec2(-0.5, -0.5)).rgb;
  c += texture(tSrc, vUv + uTexel * vec2(0.5, -0.5)).rgb;
  c += texture(tSrc, vUv + uTexel * vec2(-0.5, 0.5)).rgb;
  c += texture(tSrc, vUv + uTexel * vec2(0.5, 0.5)).rgb;
  c *= 0.25;
  float br = max(c.r, max(c.g, c.b));
  float knee = uThreshold * 0.5;
  float soft = clamp(br - uThreshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee + 1e-4);
  float k = max(soft, br - uThreshold) / max(br, 1e-4);
  gl_FragColor = vec4(min(c * k, vec3(60.0)), 1.0);
}
`;

// Dual-filter (Kawase) down and up sampling: cheap, wide, smooth.
const downFragment = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 c = texture(tSrc, vUv).rgb * 4.0;
  c += texture(tSrc, vUv - uTexel).rgb;
  c += texture(tSrc, vUv + uTexel).rgb;
  c += texture(tSrc, vUv + vec2(uTexel.x, -uTexel.y)).rgb;
  c += texture(tSrc, vUv - vec2(uTexel.x, -uTexel.y)).rgb;
  gl_FragColor = vec4(c / 8.0, 1.0);
}
`;
const upFragment = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uWeight;
varying vec2 vUv;
void main() {
  vec3 c = vec3(0.0);
  c += texture(tSrc, vUv + vec2(-uTexel.x * 2.0, 0.0)).rgb;
  c += texture(tSrc, vUv + vec2(-uTexel.x, uTexel.y)).rgb * 2.0;
  c += texture(tSrc, vUv + vec2(0.0, uTexel.y * 2.0)).rgb;
  c += texture(tSrc, vUv + vec2(uTexel.x, uTexel.y)).rgb * 2.0;
  c += texture(tSrc, vUv + vec2(uTexel.x * 2.0, 0.0)).rgb;
  c += texture(tSrc, vUv + vec2(uTexel.x, -uTexel.y)).rgb * 2.0;
  c += texture(tSrc, vUv + vec2(0.0, -uTexel.y * 2.0)).rgb;
  c += texture(tSrc, vUv + vec2(-uTexel.x, -uTexel.y)).rgb * 2.0;
  gl_FragColor = vec4(c / 12.0 * uWeight, 1.0);
}
`;

const compositeFragment = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform float uBloom;
uniform float uVignette;
uniform float uExposure;
uniform float uStraightAlpha;
varying vec2 vUv;

// three's ACES Filmic (same as on screen), so post and direct rendering match.
vec3 RRTAndODTFit(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}
vec3 aces(vec3 color) {
  const mat3 ACESInputMat = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 ACESOutputMat = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  color *= uExposure / 0.6;
  color = ACESInputMat * color;
  color = RRTAndODTFit(color);
  color = ACESOutputMat * color;
  return clamp(color, 0.0, 1.0);
}
vec3 toSRGB(vec3 c) {
  return mix(c * 12.92, pow(c, vec3(1.0 / 2.4)) * 1.055 - 0.055, step(0.0031308, c));
}
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main() {
  vec4 s = texture(tScene, vUv);
  vec3 c = s.rgb;
  // A soft, slightly warm glow around highlights.
  if (uBloom > 0.0) c += texture(tBloom, vUv).rgb * vec3(1.0, 0.93, 0.82) * uBloom;
  vec2 q = vUv - 0.5;
  c *= mix(1.0, 1.0 - uVignette, smoothstep(0.25, 0.95, dot(q, q) * 2.2));
  float a = s.a;
  if (uStraightAlpha > 0.5 && a > 0.0) c /= a;
  c = toSRGB(aces(c));
  c += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(c, uStraightAlpha > 0.5 ? a : 1.0);
}
`;

export interface Post {
  /** Draw the scene through the post chain into target (null: the screen). */
  render(scene: THREE.Scene, camera: THREE.Camera, target: THREE.WebGLRenderTarget | null, opts: { bloom: number; vignette: number; exposure: number; straightAlpha?: boolean; clearAlpha?: number }): void;
  setSize(w: number, h: number): void;
  dispose(): void;
}

export function createPost(gl: THREE.WebGLRenderer): Post {
  let W = 2, H = 2;
  const hdr = () => ({ type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
  const sceneRT = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: true, samples: 4 });
  const levels = 4;
  const bloomRTs: THREE.WebGLRenderTarget[] = [];
  for (let i = 0; i < levels; i++) bloomRTs.push(new THREE.WebGLRenderTarget(2, 2, hdr()));

  const mk = (frag: string, uniforms: Record<string, THREE.IUniform>, blend = false) => new THREE.ShaderMaterial({
    vertexShader: fsVertex, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false,
    blending: blend ? THREE.AdditiveBlending : THREE.NoBlending,
  });
  const bright = mk(brightFragment, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 2.4 } });
  const down = mk(downFragment, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
  const up = mk(upFragment, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uWeight: { value: 1 } }, true);
  const comp = mk(compositeFragment, {
    tScene: { value: null }, tBloom: { value: null }, uBloom: { value: 0 }, uVignette: { value: 0 }, uExposure: { value: 1 }, uStraightAlpha: { value: 0 },
  });
  const quad = new THREE.Mesh<THREE.PlaneGeometry, THREE.Material>(new THREE.PlaneGeometry(2, 2), comp);
  quad.frustumCulled = false;
  const qs = new THREE.Scene(); qs.add(quad);
  const qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const pass = (m: THREE.Material, t: THREE.WebGLRenderTarget | null) => { quad.material = m; gl.setRenderTarget(t); gl.render(qs, qc); };

  function setSize(w: number, h: number): void {
    w = Math.max(2, Math.floor(w)); h = Math.max(2, Math.floor(h));
    if (w === W && h === H) return;
    W = w; H = h;
    sceneRT.setSize(w, h);
    let bw = w, bh = h;
    for (const rt of bloomRTs) { bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1); rt.setSize(bw, bh); }
  }

  return {
    setSize,
    render(scene, camera, target, o) {
      const prevClear = gl.getClearAlpha();
      const prevColor = gl.getClearColor(new THREE.Color());
      const prevAuto = gl.autoClear;
      gl.setRenderTarget(sceneRT);
      if (o.clearAlpha !== undefined) gl.setClearColor(0x000000, o.clearAlpha);
      gl.clear();
      gl.render(scene, camera);
      gl.setClearColor(prevColor, prevClear);
      if (o.bloom > 0) {
        bright.uniforms.tSrc.value = sceneRT.texture;
        bright.uniforms.uTexel.value.set(1 / W, 1 / H);
        pass(bright, bloomRTs[0]);
        for (let i = 1; i < levels; i++) {
          down.uniforms.tSrc.value = bloomRTs[i - 1].texture;
          down.uniforms.uTexel.value.set(1 / bloomRTs[i - 1].width, 1 / bloomRTs[i - 1].height);
          pass(down, bloomRTs[i]);
        }
        gl.autoClear = false;
        for (let i = levels - 1; i > 0; i--) {
          up.uniforms.tSrc.value = bloomRTs[i].texture;
          up.uniforms.uTexel.value.set(0.5 / bloomRTs[i].width, 0.5 / bloomRTs[i].height);
          up.uniforms.uWeight.value = 1;
          pass(up, bloomRTs[i - 1]);
        }
        gl.autoClear = prevAuto;
      }
      comp.uniforms.tScene.value = sceneRT.texture;
      comp.uniforms.tBloom.value = bloomRTs[0].texture;
      comp.uniforms.uBloom.value = o.bloom;
      comp.uniforms.uVignette.value = o.vignette;
      comp.uniforms.uExposure.value = o.exposure;
      comp.uniforms.uStraightAlpha.value = o.straightAlpha ? 1 : 0;
      pass(comp, target);
      gl.setRenderTarget(null);
    },
    dispose() {
      sceneRT.dispose();
      for (const rt of bloomRTs) rt.dispose();
      for (const m of [bright, down, up, comp]) m.dispose();
      quad.geometry.dispose();
    },
  };
}
