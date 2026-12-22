// Fine detail every surface shares, painted once by the GPU at the start into three small tiling
// textures with mipmaps. A pixel far away reads their average, so nothing shimmers, and one lookup
// costs less than the noise it stands in for:
//   uGrainTex   sand grains: brightness (0.5 = none), their slope in x and y, and the glassy ones
//   uWaveTex    ripples on water: slope in x and y, height; the net of light they throw on the bed
//   uDetailTex  soft mottling, cracks, wood grain (running along v), a web of cells (foam, polyps)
import * as THREE from "three";
import type { Shared } from "./uniforms";

const vertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const TILE_NOISE = /* glsl */ `
precision highp float;
varying vec2 vUv;
float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 h32(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yzz) * p3.zyx); }
// Value noise that repeats every per cells.
float tn(vec2 p, vec2 per, float seed) {
  vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 a = mod(i, per), b = mod(i + 1.0, per);
  return mix(mix(h12(a + seed), h12(vec2(b.x, a.y) + seed), u.x), mix(h12(vec2(a.x, b.y) + seed), h12(b + seed), u.x), u.y);
}
float tfbm(vec2 uv, vec2 per, int oct, float seed) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int k = 0; k < 7; k++) { if (k >= oct) break; s += a * tn(uv * per, per, seed + float(k) * 17.0); n += a; per *= 2.0; a *= 0.5; }
  return s / n;
}
// Distance to the nearest cell point and to the border between the two nearest cells.
vec2 cells(vec2 uv, float per, float seed, float jit) {
  vec2 p = uv * per, i = floor(p), f = fract(p);
  vec2 mg = vec2(0.0), mr = vec2(0.0); float md = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 r = g + 0.5 + (h32(mod(i + g, per) + seed).xy - 0.5) * jit - f;
    float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  float mb = 9.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 g = mg + vec2(float(x), float(y));
    vec2 r = g + 0.5 + (h32(mod(i + g, per) + seed).xy - 0.5) * jit - f;
    if (dot(mr - r, mr - r) > 1e-5) mb = min(mb, dot(0.5 * (mr + r), normalize(r - mr)));
  }
  return vec2(sqrt(md), mb);
}
`;

// Sand: three sizes of little round grains piled over each other, each its own shade.
const grainFragment = /* glsl */ `
${TILE_NOISE}
// One layer of grains: height and id of the grain on top here.
vec2 layer(vec2 uv, float per, float seed) {
  vec2 p = uv * per, i = floor(p), f = fract(p);
  float best = 0.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)), c = mod(i + g, per) + seed;
    vec3 h = h32(c);
    vec2 r = g + h.xy - f;
    float a = h.z * 6.283, s = 0.42 + 0.3 * h12(c + 3.7);
    r = mat2(cos(a), sin(a), -sin(a), cos(a)) * r; r.y *= 1.25;
    float d = 1.0 - dot(r, r) / (s * s);
    if (d > 0.0) { float hh = sqrt(d) * s * (0.7 + 0.5 * h.z); if (hh > best) { best = hh; id = h12(c + 9.1); } }
  }
  return vec2(best, id);
}
float height(vec2 uv, out float id) {
  vec2 a = layer(uv, 96.0, 0.0), b = layer(uv + 0.37, 58.0, 40.0), c = layer(uv + 0.11, 30.0, 90.0);
  float keep = step(0.62, c.y);
  float h = a.x * 0.6; id = a.y;
  if (b.x > 0.32) { float hb = h * 0.3 + b.x * 0.85; if (hb > h) { h = hb; id = b.y; } }
  if (keep > 0.5 && c.x > 0.36) { float hc = c.x * 1.15; if (hc > h) { h = hc; id = c.y; } }
  return h;
}
void main() {
  const float e = 1.0 / 512.0;
  float id, i2;
  float h = height(vUv, id);
  float hx = height(vUv + vec2(e, 0.0), i2) - height(vUv - vec2(e, 0.0), i2);
  float hy = height(vUv + vec2(0.0, e), i2) - height(vUv - vec2(0.0, e), i2);
  // Most grains near the middle, a few pale, a few dark; the gaps between them in shade.
  float tone = (fract(id * 57.31) - 0.5) * 0.34;
  float kind = fract(id * 13.17);
  if (kind > 0.93) tone = 0.3; else if (kind < 0.05) tone = -0.42;
  float br = 0.5 + tone * 0.55 + (h - 0.42) * 0.38;
  gl_FragColor = vec4(clamp(br, 0.0, 1.0), clamp(0.5 - vec2(hx, hy) * 1.5, 0.0, 1.0), smoothstep(0.86, 0.9, fract(id * 91.7)) * smoothstep(0.2, 0.5, h));
}
`;

// Water: many small waves running roughly one way, their crests sharper than their troughs.
const waveFragment = /* glsl */ `
${TILE_NOISE}
const float TAU = 6.2831853;
vec3 waves(vec2 uv) {
  float h = 0.0; vec2 g = vec2(0.0); float tot = 0.0;
  for (int k = 0; k < 44; k++) {
    vec3 r = h32(vec2(float(k) * 3.7, 11.0));
    float oct = float(k) / 44.0;
    float fr = floor(2.0 + 22.0 * oct * oct + r.x * 2.0);
    float a = (r.y - 0.5) * 2.5 + 1.5708;
    vec2 d = floor(vec2(cos(a), sin(a)) * fr + 0.5);
    float len = max(length(d), 1.0);
    float am = pow(len, -1.35) * (0.6 + 0.8 * r.z);
    float ph = dot(d, uv) * TAU + r.z * 40.0;
    float s = 0.5 + 0.5 * sin(ph), p = s * s;
    h += am * p; g += am * 2.0 * s * 0.5 * cos(ph) * d * TAU; tot += am;
  }
  return vec3(g, h / tot);
}
// Light focused by the ripples: a net of soft bright lines, thick here and thin there.
float net(vec2 uv, float per, float seed) {
  vec2 w = vec2(tfbm(uv, vec2(per * 0.5), 3, seed), tfbm(uv, vec2(per * 0.5), 3, seed + 31.0)) - 0.5;
  float e = cells(uv + w * 1.5 / per, per, seed, 1.0).y;
  float k = tfbm(uv, vec2(per), 2, seed + 77.0);
  return exp(-e * mix(15.0, 5.0, k)) * (0.35 + 0.95 * k);
}
void main() {
  vec3 w = waves(vUv);
  float c = clamp(max(net(vUv, 6.0, 3.0), net(vUv, 12.0, 23.0) * 0.6), 0.0, 1.0);
  gl_FragColor = vec4(clamp(0.5 + w.xy * 0.022, 0.0, 1.0), w.z, c);
}
`;

const detailFragment = /* glsl */ `
${TILE_NOISE}
void main() {
  vec2 warp = vec2(tfbm(vUv, vec2(4.0), 4, 5.0), tfbm(vUv, vec2(4.0), 4, 61.0)) - 0.5;
  float mottle = tfbm(vUv + warp * 0.12, vec2(5.0), 6, 2.0);
  // Cracks and pits: thin borders of warped cells, some of them broken off.
  vec2 cu = vUv + warp * 0.16;
  float cr = cells(cu, 6.0, 7.0, 0.95).y;
  float crack = 1.0 - smoothstep(0.0, 0.055, cr) * 0.85;
  crack *= smoothstep(0.35, 0.6, tfbm(vUv, vec2(6.0), 3, 33.0));
  float pits = smoothstep(0.62, 0.78, tfbm(vUv, vec2(24.0), 3, 44.0));
  // Wood: long wavering lines along v, with darker year rings and a few knots.
  float wob = (tfbm(vUv, vec2(4.0, 2.0), 3, 71.0) - 0.5) * 0.09;
  float ln = tfbm(vec2(vUv.x + wob, vUv.y), vec2(48.0, 2.0), 3, 81.0);
  float ring = 0.5 + 0.5 * sin((vUv.x + wob * 1.7) * 6.2831853 * 9.0);
  float wood = mix(ln, ring, 0.3);
  // The web of foam: walls between bubbles of two sizes, highest in their middle (the thinner the
  // foam, the thinner the walls that are left: see foamWeb in common.ts).
  vec2 fu = vUv + warp * 0.11;
  float a = cells(fu, 7.0, 3.0, 1.0).y, b = cells(fu + 0.4, 17.0, 13.0, 1.0).y;
  float web = max(1.0 - smoothstep(0.0, 0.42, a), (1.0 - smoothstep(0.0, 0.4, b)) * 0.72);
  web *= 0.7 + 0.5 * tfbm(vUv, vec2(9.0), 2, 91.0);
  gl_FragColor = vec4(clamp((mottle - 0.5) * 1.5 + 0.5, 0.0, 1.0), clamp(max(crack - 0.15, pits * 0.6), 0.0, 1.0), wood, clamp(web, 0.0, 1.0));
}
`;

const SIZE = 512;

export interface Detail { dispose(): void; setQuality(q: number): void; }

export function createDetail(gl: THREE.WebGLRenderer, u: Shared): Detail {
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const bake = (fragmentShader: string): THREE.WebGLRenderTarget => {
    const rt = new THREE.WebGLRenderTarget(SIZE, SIZE, {
      type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4,
    });
    const m = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false });
    quad.material = m;
    const was = gl.getRenderTarget();
    gl.setRenderTarget(rt);
    gl.render(quad, cam);
    gl.setRenderTarget(was);
    m.dispose();
    return rt;
  };
  const grain = bake(grainFragment), wave = bake(waveFragment), detail = bake(detailFragment);
  quad.geometry.dispose();
  u.uGrainTex.value = grain.texture;
  u.uWaveTex.value = wave.texture;
  u.uDetailTex.value = detail.texture;
  return {
    setQuality(q) {
      // Set on the graphics card itself: three.js reads a drawn texture's settings only once, when it
      // makes it. (Below high: no stretched looks; on low only one of the smaller copies for the waves and foam.)
      const c = gl.getContext() as WebGL2RenderingContext;
      const stretch = c.getExtension("EXT_texture_filter_anisotropic");
      for (const t of [grain.texture, wave.texture, detail.texture]) {
        const own = (gl.properties.get(t) as { __webglTexture?: WebGLTexture }).__webglTexture;
        if (!own) continue;
        gl.state.bindTexture(c.TEXTURE_2D, own);
        const looks = q === 2 ? 6 : 1;
        if (stretch) c.texParameterf(c.TEXTURE_2D, stretch.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(looks, gl.capabilities.getMaxAnisotropy()));
        c.texParameteri(c.TEXTURE_2D, c.TEXTURE_MIN_FILTER, q === 0 && t !== grain.texture ? c.LINEAR_MIPMAP_NEAREST : c.LINEAR_MIPMAP_LINEAR);
        gl.state.unbindTexture();
      }
    },
    dispose() { grain.dispose(); wave.dispose(); detail.dispose(); },
  };
}
