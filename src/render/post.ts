// Post-processing, at every quality level: the scene is drawn into a floating-point (HDR) target,
// then
//   depth of field  "miniature" blur: sharp at the camera's focus, melting smoothly in front and
//                   behind. Circle of confusion from the depth buffer, a single-pass scatter-as-gather
//                   disc at half resolution (foreground spreads over what is behind it, background
//                   never bleeds onto sharp things), composited by the full-resolution CoC.
//   bloom           a soft glow around bright highlights (foam, glints, flames): dual-filter pyramid.
//   grade           exposure, ACES, then a gentle S-curve, more saturation, warm highlights and
//                   cool blue-violet shadows, black level kept lifted; light vignette; dither.
//   anti-aliasing   MSAA on the scene target where the level allows, otherwise FXAA in the composite.
//
// Cost per level (W x H = drawing buffer):
//   low     scene W x H (no MSAA), bloom: bright at W/4 + 2 downs + 2 ups (tiny), composite with FXAA.
//           = 1 scene + 6 small passes; no depth texture, no DoF.
//   medium  scene W x H MSAA 4 + depth, DoF prep W/2, gather W/2 (16 taps), bloom bright W/4 +
//           3 downs + 3 ups, composite. = 1 scene + 10 passes.
//   high    as medium with a 32-tap gather and 4 bloom levels.
import * as THREE from "three";

const fsVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// Depth and circle of confusion, shared by the DoF passes. uCoc: focus depth (m), in-focus band
// (relative), scale (half-res pixels per unit of relative defocus), max radius (half-res px).
const COC = /* glsl */ `
uniform vec2 uNearFar;
uniform vec4 uCoc;
float linDepth(float d) {
  float n = uNearFar.x, f = uNearFar.y;
  return n * f / (f - d * (f - n));
}
// Signed: < 0 in front of the focus, > 0 behind it. Relative defocus (z - zf) / z, with a band
// around the focus that stays perfectly sharp.
float cocOf(float z) {
  float x = (z - uCoc.x) / max(z, 1e-3);
  float a = max(abs(x) - uCoc.y, 0.0);
  // Ease in so the edge of the sharp band never shows as a line.
  a = a * a / (a + 0.06);
  return clamp(sign(x) * a * uCoc.z, -uCoc.w, uCoc.w);
}
`;

// Half resolution colour plus the CoC of the nearest of the four depths it covers.
const prepFragment = /* glsl */ `
uniform sampler2D tSrc;
uniform sampler2D tDepth;
${COC}
varying vec2 vUv;
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) * 2;
  ivec2 mx = textureSize(tDepth, 0) - 1;
  // Karis average of the four pixels (each weighted by 1 / (1 + luma)): a single very bright pixel
  // (sky through an alpha-tested leaf's edge, a sun glint) can't sparkle once blurred into a disc.
  ivec2 ms = textureSize(tSrc, 0) - 1;
  vec3 c0 = texelFetch(tSrc, min(p, ms), 0).rgb, c1 = texelFetch(tSrc, min(p + ivec2(1, 0), ms), 0).rgb;
  vec3 c2 = texelFetch(tSrc, min(p + ivec2(0, 1), ms), 0).rgb, c3 = texelFetch(tSrc, min(p + ivec2(1, 1), ms), 0).rgb;
  float w0 = 1.0 / (1.0 + luma(c0)), w1 = 1.0 / (1.0 + luma(c1)), w2 = 1.0 / (1.0 + luma(c2)), w3 = 1.0 / (1.0 + luma(c3));
  vec3 c = (c0 * w0 + c1 * w1 + c2 * w2 + c3 * w3) / (w0 + w1 + w2 + w3);
  float d = min(min(texelFetch(tDepth, min(p, mx), 0).r, texelFetch(tDepth, min(p + ivec2(1, 0), mx), 0).r),
                min(texelFetch(tDepth, min(p + ivec2(0, 1), mx), 0).r, texelFetch(tDepth, min(p + ivec2(1, 1), mx), 0).r));
  gl_FragColor = vec4(min(c, vec3(64.0)), cocOf(linDepth(d)));
}
`;

// Scatter-as-gather disc blur (after Dennis Gustafsson's single-pass bokeh). Samples on a golden-angle
// spiral; each sample counts where its own blur would reach the centre. Background samples can't
// be wider than twice the centre's blur, so sharp foreground stays clean. alpha: how far blurred
// foreground reaches over this pixel.
const gatherFragment = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uMaxR;
varying vec2 vUv;
void main() {
  vec4 c = texture(tSrc, vUv);
  float cc = c.a, cr = abs(cc);
  // Samples weighted by 1 / (1 + luma / 2), so bright specks spread as soft light, not as sparkles.
  float w = 1.0 / (1.0 + 0.5 * dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)));
  vec3 acc = c.rgb * w; float tot = w;
  float fg = max(-cc, 0.0);
  for (int i = 0; i < TAPS; i++) {
    float t = (float(i) + 0.5) / float(TAPS);
    float r = sqrt(t) * uMaxR;
    float a = float(i) * 2.39996323;
    vec4 s = texture(tSrc, vUv + vec2(cos(a), sin(a)) * r * uTexel);
    float sr = abs(s.a);
    if (s.a > cc) sr = min(sr, cr * 2.0);
    float m = smoothstep(r - 0.75, r + 0.75, sr);
    float ws = 1.0 / (1.0 + 0.5 * dot(s.rgb, vec3(0.2126, 0.7152, 0.0722)));
    acc += mix(acc / tot, s.rgb, m) * ws;
    tot += ws;
    fg = max(fg, -s.a * smoothstep(r - 0.75, r + 0.75, -s.a));
  }
  gl_FragColor = vec4(acc / tot, fg);
}
`;

// Keep what is brighter than the threshold (with a soft knee), downsampled with a 4-tap box.
const brightFragment = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uThreshold;
varying vec2 vUv;
void main() {
  vec3 c = vec3(0.0);
  c += texture(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
  c += texture(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb;
  c += texture(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb;
  c += texture(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  c *= 0.25;
  float br = max(c.r, max(c.g, c.b));
  float knee = uThreshold * 0.5;
  float soft = clamp(br - uThreshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee + 1e-4);
  float k = max(soft, br - uThreshold) / max(br, 1e-4);
  gl_FragColor = vec4(min(c * k, vec3(40.0)), 1.0);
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
uniform sampler2D tDof;
uniform sampler2D tDepth;
uniform float uBloom;
uniform float uVignette;
uniform float uExposure;
uniform float uStraightAlpha;
uniform float uDof;
uniform float uFxaa;
uniform vec2 uTexel;
// Grade: x saturation, y contrast (S-curve amount), z split-tone amount, w black lift.
uniform vec4 uGrade;
uniform vec3 uShadowTint;
uniform vec3 uHighTint;
${COC}
varying vec2 vUv;

// three's ACES Filmic (the same three uses on screen).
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
float lumaOf(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

// Linear HDR in, display (sRGB) out.
vec3 display(vec3 hdr) {
  vec3 c = aces(hdr);
  // Split toning in linear: cool blue-violet into the shadows, warm into the highlights.
  float l = lumaOf(c);
  float sh = (1.0 - smoothstep(0.0, 0.45, l));
  float hi = smoothstep(0.35, 1.0, l);
  c *= mix(vec3(1.0), uShadowTint, sh * uGrade.z) * mix(vec3(1.0), uHighTint, hi * uGrade.z);
  // Saturation, around luminance.
  l = lumaOf(c);
  c = max(mix(vec3(l), c, uGrade.x), 0.0);
  c = toSRGB(clamp(c, 0.0, 1.0));
  // A gentle S-curve that keeps some slope at black (no crushed shadows), then a small black lift.
  vec3 s = c * c * (3.0 - 2.0 * c);
  c = mix(c, s, uGrade.y);
  c = c * (1.0 - uGrade.w) + uGrade.w;
  return c;
}

float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

vec3 sceneAt(vec2 uv) { return texture(tScene, uv).rgb; }

void main() {
  vec4 s = texture(tScene, vUv);
  vec3 c = s.rgb;
  float a = s.a;

  // FXAA (where there is no MSAA): find the edge from tone-mapped luminance, blend along it.
  if (uFxaa > 0.5) {
    float lM = lumaOf(aces(c));
    float lN = lumaOf(aces(sceneAt(vUv + vec2(0.0, uTexel.y))));
    float lS = lumaOf(aces(sceneAt(vUv - vec2(0.0, uTexel.y))));
    float lE = lumaOf(aces(sceneAt(vUv + vec2(uTexel.x, 0.0))));
    float lW = lumaOf(aces(sceneAt(vUv - vec2(uTexel.x, 0.0))));
    float lo = min(lM, min(min(lN, lS), min(lE, lW))), hi = max(lM, max(max(lN, lS), max(lE, lW)));
    float range = hi - lo;
    if (range > max(0.04, hi * 0.12)) {
      vec2 dir = vec2(-(lN - lS), (lE - lW));
      float dl = max(abs(dir.x), abs(dir.y));
      dir = clamp(dir / max(dl, 1e-4), -1.0, 1.0) * uTexel;
      vec3 c1 = 0.5 * (sceneAt(vUv + dir * (1.0 / 3.0 - 0.5)) + sceneAt(vUv + dir * (2.0 / 3.0 - 0.5)));
      vec3 c2 = c1 * 0.5 + 0.25 * (sceneAt(vUv - dir * 0.5) + sceneAt(vUv + dir * 0.5));
      float l2 = lumaOf(aces(c2));
      c = (l2 < lo || l2 > hi) ? c1 : c2;
    }
  }

  // Depth of field: mix to the blurred picture by the pixel's own blur, or where blurred
  // foreground reaches over it.
  if (uDof > 0.0) {
    float z = linDepth(texture(tDepth, vUv).r);
    float coc = abs(cocOf(z));
    vec4 d = texture(tDof, vUv);
    float k = smoothstep(0.3, 1.3, max(coc, d.a)) * uDof;
    c = mix(c, d.rgb, k);
  }

  // A soft, slightly warm glow around highlights.
  if (uBloom > 0.0) c += texture(tBloom, vUv).rgb * vec3(1.0, 0.94, 0.84) * uBloom;
  if (uStraightAlpha > 0.5 && a > 0.0) c /= a;

  vec3 o = display(c);
  vec2 q = vUv - 0.5;
  o *= mix(1.0, 1.0 - uVignette, smoothstep(0.2, 0.9, dot(q, q) * 2.0));
  o += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(o, uStraightAlpha > 0.5 ? a : 1.0);
}
`;

export interface DofOpts {
  /** View depth (m) that is perfectly sharp. */
  focus: number;
  /** Relative defocus that stays sharp around the focus (0.1 narrow .. 0.4 wide). */
  band: number;
  /** Blur per unit of relative defocus, as a fraction of the picture's height. */
  scale: number;
  /** Largest blur radius, as a fraction of the picture's height. */
  max: number;
}

export interface GradeOpts {
  saturation: number;
  contrast: number;
  split: number;
  lift: number;
  shadowTint: THREE.Color;
  highTint: THREE.Color;
}

export interface PostOpts {
  bloom: number;
  vignette: number;
  exposure: number;
  straightAlpha?: boolean;
  clearAlpha?: number;
  /** Depth of field (null/undefined: none). Needs a PerspectiveCamera. */
  dof?: DofOpts | null;
  /** Colour grade (undefined: neutral). */
  grade?: GradeOpts | null;
}

export interface Post {
  /** Draw the scene through the post chain into target (null: the screen). */
  render(scene: THREE.Scene, camera: THREE.Camera, target: THREE.WebGLRenderTarget | null, opts: PostOpts): void;
  setSize(w: number, h: number): void;
  /** Samples per pixel for edge smoothing on medium and high (2 is plenty on a dense screen). */
  setSamples(n: number): void;
  /** 0 low, 1 medium, 2 high: MSAA, gather taps, bloom levels. */
  setQuality(q: number): void;
  /** True when the device can render to half-float targets (else the caller should draw directly). */
  readonly hdr: boolean;
  /** Start compiling the passes' shaders for the current level (renderer warmUp). */
  warmUp(compile: (o: THREE.Object3D, cam: THREE.Camera, rt: THREE.WebGLRenderTarget | null) => Promise<unknown>): Promise<unknown>;
  dispose(): void;
}

const NEUTRAL: GradeOpts = { saturation: 1, contrast: 0, split: 0, lift: 0, shadowTint: new THREE.Color(1, 1, 1), highTint: new THREE.Color(1, 1, 1) };

export function createPost(gl: THREE.WebGLRenderer, q0 = 2): Post {
  let W = 2, H = 2;
  let q = q0;
  let msaa = 4;
  const ext = gl.extensions;
  const hdr = !!(ext.has("EXT_color_buffer_half_float") || ext.has("EXT_color_buffer_float"));
  const colorType = hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const lin = () => ({ type: colorType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });

  let sceneRT: THREE.WebGLRenderTarget = makeSceneRT();
  const prepRT = new THREE.WebGLRenderTarget(2, 2, lin());
  const dofRT = new THREE.WebGLRenderTarget(2, 2, lin());
  const maxLevels = 4;
  const bloomRTs: THREE.WebGLRenderTarget[] = [];
  for (let i = 0; i < maxLevels; i++) bloomRTs.push(new THREE.WebGLRenderTarget(2, 2, lin()));
  const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  black.needsUpdate = true;
  const far = new THREE.DataTexture(new Float32Array([1]), 1, 1, THREE.RedFormat, THREE.FloatType);
  far.needsUpdate = true;

  function makeSceneRT(): THREE.WebGLRenderTarget {
    const samples = q === 0 ? 0 : msaa;
    const rt = new THREE.WebGLRenderTarget(Math.max(2, W), Math.max(2, H), {
      type: colorType, depthBuffer: true, samples,
      magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter,
    });
    if (q > 0) {
      const dt = new THREE.DepthTexture(Math.max(2, W), Math.max(2, H));
      dt.type = THREE.UnsignedIntType;
      dt.minFilter = dt.magFilter = THREE.NearestFilter;
      rt.depthTexture = dt;
    }
    return rt;
  }

  const mk = (frag: string, uniforms: Record<string, THREE.IUniform>, blend = false, defines: Record<string, string> = {}) => new THREE.ShaderMaterial({
    vertexShader: fsVertex, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false, defines,
    blending: blend ? THREE.AdditiveBlending : THREE.NoBlending,
  });
  const cocU = () => ({ uNearFar: { value: new THREE.Vector2(0.1, 1000) }, uCoc: { value: new THREE.Vector4(10, 0.2, 8, 8) } });
  const prep = mk(prepFragment, { tSrc: { value: null }, tDepth: { value: null }, ...cocU() });
  const gather = mk(gatherFragment, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uMaxR: { value: 8 } }, false, { TAPS: "32" });
  const bright = mk(brightFragment, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1.6 } });
  const down = mk(downFragment, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
  const up = mk(upFragment, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uWeight: { value: 1 } }, true);
  const comp = mk(compositeFragment, {
    tScene: { value: null }, tBloom: { value: null }, tDof: { value: null }, tDepth: { value: null },
    uBloom: { value: 0 }, uVignette: { value: 0 }, uExposure: { value: 1 }, uStraightAlpha: { value: 0 },
    uDof: { value: 0 }, uFxaa: { value: 0 }, uTexel: { value: new THREE.Vector2() },
    uGrade: { value: new THREE.Vector4(1, 0, 0, 0) }, uShadowTint: { value: new THREE.Color(1, 1, 1) }, uHighTint: { value: new THREE.Color(1, 1, 1) },
    ...cocU(),
  });
  const quad = new THREE.Mesh<THREE.PlaneGeometry, THREE.Material>(new THREE.PlaneGeometry(2, 2), comp);
  quad.frustumCulled = false;
  const qs = new THREE.Scene(); qs.add(quad);
  const qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const pass = (m: THREE.Material, t: THREE.WebGLRenderTarget | null) => { quad.material = m; gl.setRenderTarget(t); gl.render(qs, qc); };
  const tmpColor = new THREE.Color();

  function sizeTargets(): void {
    sceneRT.setSize(W, H);
    const hw = Math.max(1, W >> 1), hh = Math.max(1, H >> 1);
    prepRT.setSize(hw, hh); dofRT.setSize(hw, hh);
    // Bloom starts at a quarter of the resolution.
    let bw = Math.max(1, W >> 2), bh = Math.max(1, H >> 2);
    for (const rt of bloomRTs) { rt.setSize(bw, bh); bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1); }
  }

  function setSize(w: number, h: number): void {
    w = Math.max(2, Math.floor(w)); h = Math.max(2, Math.floor(h));
    if (w === W && h === H) return;
    W = w; H = h;
    sizeTargets();
  }

  return {
    hdr,
    setSize,
    warmUp(compile) {
      // Depth of field only from medium up; bloom and the composite on every level.
      // (The passes draw into targets of their own, the composite onto the screen.)
      const used = q > 0 ? [prep, gather, bright, down, up] : [bright, down, up];
      return Promise.all([...used.map((m) => compile(new THREE.Mesh(quad.geometry, m), qc, bloomRTs[0])), compile(new THREE.Mesh(quad.geometry, comp), qc, null)]);
    },
    setSamples(n) {
      n = n >= 4 ? 4 : 2;
      if (n === msaa) return;
      msaa = n;
      if (q > 0) {
        sceneRT.dispose();
        sceneRT = makeSceneRT();
        sceneRT.setSize(W, H);
      }
    },
    setQuality(qq) {
      if (qq === q) return;
      const hadDepth = q > 0;
      q = qq;
      gather.defines.TAPS = q === 2 ? "32" : "16";
      gather.needsUpdate = true;
      if (hadDepth !== q > 0) {
        sceneRT.dispose();
        sceneRT = makeSceneRT();
        sceneRT.setSize(W, H);
      }
    },
    render(scene, camera, target, o) {
      const prevClear = gl.getClearAlpha();
      const prevColor = gl.getClearColor(tmpColor);
      const prevAuto = gl.autoClear;
      gl.setRenderTarget(sceneRT);
      if (o.clearAlpha !== undefined) gl.setClearColor(0x000000, o.clearAlpha);
      gl.clear();
      gl.render(scene, camera);
      gl.setClearColor(prevColor, prevClear);

      // ---- Depth of field.
      const persp = (camera as THREE.PerspectiveCamera).isPerspectiveCamera ? camera as THREE.PerspectiveCamera : null;
      const dof = o.dof && persp && sceneRT.depthTexture ? o.dof : null;
      if (dof && persp) {
        const hh = Math.max(1, H >> 1);
        const maxR = Math.min(q === 2 ? 14 : 10, dof.max * hh);
        for (const m of [prep, comp]) {
          m.uniforms.uNearFar.value.set(persp.near, persp.far);
          m.uniforms.uCoc.value.set(dof.focus, dof.band, dof.scale * hh, maxR);
        }
        prep.uniforms.tSrc.value = sceneRT.texture;
        prep.uniforms.tDepth.value = sceneRT.depthTexture;
        pass(prep, prepRT);
        gather.uniforms.tSrc.value = prepRT.texture;
        gather.uniforms.uTexel.value.set(1 / prepRT.width, 1 / prepRT.height);
        gather.uniforms.uMaxR.value = maxR;
        pass(gather, dofRT);
      }

      // ---- Bloom.
      const levels = q === 0 ? 3 : q === 1 ? 3 : 4;
      if (o.bloom > 0) {
        const src = dof ? prepRT : sceneRT;
        bright.uniforms.tSrc.value = src.texture;
        bright.uniforms.uTexel.value.set(0.5 / bloomRTs[0].width, 0.5 / bloomRTs[0].height);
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

      // ---- Composite.
      const g = o.grade ?? NEUTRAL;
      const cu = comp.uniforms;
      cu.tScene.value = sceneRT.texture;
      cu.tBloom.value = o.bloom > 0 ? bloomRTs[0].texture : black;
      cu.tDof.value = dof ? dofRT.texture : black;
      cu.tDepth.value = dof ? sceneRT.depthTexture : far;
      cu.uDof.value = dof ? 1 : 0;
      cu.uFxaa.value = sceneRT.samples === 0 && !o.straightAlpha ? 1 : 0;
      cu.uTexel.value.set(1 / W, 1 / H);
      cu.uBloom.value = o.bloom;
      cu.uVignette.value = o.vignette;
      cu.uExposure.value = o.exposure;
      cu.uStraightAlpha.value = o.straightAlpha ? 1 : 0;
      cu.uGrade.value.set(g.saturation, g.contrast, g.split, g.lift);
      cu.uShadowTint.value.copy(g.shadowTint);
      cu.uHighTint.value.copy(g.highTint);
      pass(comp, target);
      gl.setRenderTarget(null);
    },
    dispose() {
      sceneRT.dispose(); prepRT.dispose(); dofRT.dispose();
      for (const rt of bloomRTs) rt.dispose();
      for (const m of [prep, gather, bright, down, up, comp]) m.dispose();
      black.dispose(); far.dispose();
      quad.geometry.dispose();
    },
  };
}
