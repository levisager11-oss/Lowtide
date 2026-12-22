// GLSL shared by every Lowtide material. Chunks are plain strings joined in each shader:
//   GLOBALS   the uniforms every material shares (one set of uniform objects for the whole scene)
//   NOISE     hashes and value noise
//   SKY       the procedural sky (also used for reflections and fog colour)
//   FOG       distance haze that fades into the sky's horizon colour
//   PLOT      sampling the simulation's grids (ground, water) with manual bilinear filtering, and the
//             smoothed ground (bicubic, baked at twice the grid's resolution, with its slope)
//   DETAIL    lookups into the tiling detail textures (grains, ripples, cracks: see detail.ts)
//   SHADOWS   shadows of things from the maps looking down the sun: propShadow(worldPos)
//   LIGHTS    warm point lights (lanterns, torches, lamps): pointLights(worldPos, normal)
//   SEA       the sea surface height: swell, incoming wave fronts, run-up, and the plot's own water
//   SAND      the sand material (shared by the plot and the beach around it)
// GLSL ES 3.00 through three's ShaderMaterial (texture(), texelFetch(), gl_FragColor all work).
import { HALF, N, NZ, CELL, TOY, Z_MIN, Z_MAX } from "../../core/constants";

const f = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : String(v));

/** The plot's mesh is drawn in tiles of this many cells a side, each at its own density. */
export const TILE_CELLS = 8;

export const GLOBALS = /* glsl */ `
// The plot: PLOT_N columns (x from -PLOT_HALF to PLOT_HALF) by PLOT_NZ rows (z from PLOT_ZMIN, the
// landward edge, to PLOT_ZMAX, out under the water). PLOT_HALF alone is also where the beach meets
// the low-tide line (z), as before the plot reached into the sea. For the plot's extent use the
// helpers in PLOT (plotUV, plotOut, inPlot, plotClampIn), never PLOT_HALF along z.
#define PLOT_N ${f(N)}
#define PLOT_NZ ${f(NZ)}
#define PLOT_HALF ${f(HALF)}
#define PLOT_ZMIN ${Z_MIN.toFixed(5)}
#define PLOT_ZMAX ${Z_MAX.toFixed(5)}
#define PLOT_CELL ${f(CELL)}
#define TILE_FINE ${TILE_CELLS * 2}
// Toy scale (see TOY in constants.ts): everything that sets the miniature's apparent scale
// (grain, ripples, pebbles, foam lace, caustic cells, sparkles) is TOY times its life size.
#define TOY ${f(TOY)}
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGlow;
uniform vec3 uAmbient;
uniform vec3 uBounce;
uniform vec3 uCloudLit;
uniform vec3 uCloudShade;
uniform float uCloudCover;
uniform float uCloudSharp;
uniform float uDiscCos;
uniform float uDiscIntensity;
uniform float uNight;
uniform float uStars;
uniform float uBiolum;
uniform float uFogDensity;
uniform vec2 uWind;
uniform vec3 uWaterScatter;
uniform vec3 uAbsorb;
uniform vec3 uFoamColor;
uniform vec3 uSiltColor;
uniform float uSeaLevel;
uniform float uSwell;
uniform vec4 uFronts[8];
uniform vec4 uLanded[4];
uniform float uWetLine;
// World z where the simulated water ends (sim.sea.edge): from PLOT_HALF until someone builds out
// under the sea, at most PLOT_ZMAX. Beyond it the plot's sand is untouched sea bed and its water is
// the open sea's (see simOut, inSim).
uniform float uEdge;
uniform sampler2D uHeight;   // RG32F: ground, base (nearest; filtered by hand)
uniform sampler2D uWater;    // RGBA32F: depth, vx, vz, foam (nearest; filtered by hand)
uniform sampler2D uFace;     // RGBA16F: which way built faces look: a wide soft slope (rg) (linear)
uniform sampler2D uSmooth;   // RGBA16F: smoothed ground, its slope d/dx, d/dz, ground minus base (linear)
// Warm point lights (lanterns, torches, the scenery's lamps): see src/render/lights.ts.
uniform vec4 uLightPos[8];   // xyz position (m), w reach (m); w <= 0: unused
uniform vec3 uLightCol[8];   // linear colour times strength (flicker and darkness included)
uniform float uLightAmt;     // the shared darkness, 0 bright day .. 1 night: light flames by it (DARKNESS in lights.ts)
// Look: built sand, pebbles and shell crumbs, water colour by depth, far sea.
uniform vec3 uSandPacked;
uniform float uPebbles;
uniform vec3 uPebbleColor;
uniform vec3 uShellColor;
uniform vec3 uWaterShallow;
uniform vec3 uWaterMid;
uniform vec3 uWaterDeep;
uniform vec3 uSeaFar;
uniform float uCaustics;
// Things standing on the plot nearest the camera's focus: x, z, footprint radius, height (m);
// w <= 0: unused (see index.ts). Contact shading on the sand, foam rings where they stand in water.
uniform vec4 uThings[16];
// Tiling detail textures (detail.ts).
uniform sampler2D uGrainTex;
uniform sampler2D uWaveTex;
uniform sampler2D uDetailTex;
`;

/** Lookups into the detail textures (fragment shaders only: they need screen derivatives). */
export const DETAIL = /* glsl */ `
// One of the tiling textures wrapped round a surface: from above on flat ground, from the sides on
// walls, eased from one to the next. rgba as in the texture; slope (gb of the grains) goes to n.
vec4 wrapTex(sampler2D tex, vec3 p, vec3 N, float scale, out vec3 n) {
  vec3 q = p * scale, dx = dFdx(q), dy = dFdy(q);
  vec3 a = abs(N);
  float top = smoothstep(0.45, 0.75, a.y);
  float sx = smoothstep(-0.12, 0.12, a.x - a.z);
  vec4 s = vec4(0.0); n = vec3(0.0);
  if (top > 0.0) { vec4 t = textureGrad(tex, q.xz, dx.xz, dy.xz); s += t * top; n += vec3(t.g - 0.5, 0.0, t.b - 0.5) * top; }
  if (top < 1.0) {
    float k = 1.0 - top;
    if (sx > 0.0) { vec4 t = textureGrad(tex, q.zy + 0.37, dx.zy, dy.zy); s += t * (k * sx); n += vec3(0.0, t.b - 0.5, t.g - 0.5) * (k * sx); }
    if (sx < 1.0) { vec4 t = textureGrad(tex, q.xy, dx.xy, dy.xy); s += t * (k * (1.0 - sx)); n += vec3(t.g - 0.5, t.b - 0.5, 0.0) * (k * (1.0 - sx)); }
  }
  return s;
}
// The slope of rippled water (x, z), made of three layers of the wave texture drifting over each
// other; k: how much of the finest one.
vec2 waveSlope(vec2 p, float scale, float t, float k) {
  vec2 a = texture(uWaveTex, p * scale + vec2(0.03, -0.055) * t).rg;
  vec2 b = texture(uWaveTex, vec2(p.y, -p.x) * scale * 0.61 + vec2(-0.041, 0.022) * t + 0.3).rg;
  vec2 g = (a - 0.5) + vec2(-b.y + 0.5, b.x - 0.5) * 0.7;
  if (k > 0.0) g += (texture(uWaveTex, p * scale * 3.7 + vec2(-0.09, -0.15) * t).rg - 0.5) * k;
  return g;
}
// The net of light on the bed: two copies sliding over each other, bright where both are.
float causticNet(vec2 p, float t) {
  float a = texture(uWaveTex, p + vec2(0.021, 0.034) * t).a;
  float b = texture(uWaveTex, vec2(0.8 * p.x + 0.6 * p.y, -0.6 * p.x + 0.8 * p.y) * 0.83 + vec2(-0.029, 0.018) * t + 0.5).a;
  float m = min(a, b);
  return m * m * 5.0 + a * b * 0.7;
}
// Foam: the walls between bubbles, fewer and thinner as the foam goes (amount 1 .. 0).
float foamWeb(vec2 p, float amount) {
  if (amount <= 0.01) return 0.0;
  float w = texture(uDetailTex, p).a, w2 = texture(uDetailTex, p * 2.63 + 0.31).a;
  float h = w * 0.68 + w2 * 0.42;
  return smoothstep(1.02 - amount * 1.05, 1.16 - amount * 0.86, h) * smoothstep(0.0, 0.12, amount);
}
`;

export const SHADOWS = /* glsl */ `
uniform sampler2D uPropShadow;
uniform mat4 uPropShadowMatrix;
uniform float uPropShadowOn;
uniform vec2 uPropShadowTexel;
uniform sampler2D uPropShadow2;
uniform mat4 uPropShadowMatrix2;
uniform float uPropShadowOn2;
uniform vec2 uPropShadowTexel2;
// Shadows of things (flags, rocks, the crab, palms, the hut) from a depth map looking down the
// sun: bilinear percentage-closer taps on a small disc, soft and clean.
float shadowTap(sampler2D map, vec2 uv, float z) {
  vec2 sz = vec2(textureSize(map, 0));
  vec2 c = uv * sz - 0.5;
  vec2 i = floor(c); vec2 f = c - i;
  ivec2 b = ivec2(i);
  ivec2 mx = ivec2(sz) - 1;
  float s00 = step(z, texelFetch(map, clamp(b, ivec2(0), mx), 0).r);
  float s10 = step(z, texelFetch(map, clamp(b + ivec2(1, 0), ivec2(0), mx), 0).r);
  float s01 = step(z, texelFetch(map, clamp(b + ivec2(0, 1), ivec2(0), mx), 0).r);
  float s11 = step(z, texelFetch(map, clamp(b + ivec2(1, 1), ivec2(0), mx), 0).r);
  return mix(mix(s00, s10, f.x), mix(s01, s11, f.x), f.y);
}
float shadowDisc(sampler2D map, vec2 uv, float z, vec2 r) {
#if QUALITY == 0
  return shadowTap(map, uv, z);
#else
  // A rotated disc of taps (rotation per pixel, interleaved), about 2.5 texels wide.
  float a = fract(dot(gl_FragCoord.xy, vec2(0.7548777, 0.5698403))) * 6.2831853;
  mat2 R = mat2(cos(a), sin(a), -sin(a), cos(a));
  float sum = 0.0;
  #if QUALITY == 2
  const int NT = 8;
  #else
  const int NT = 4;
  #endif
  for (int k = 0; k < NT; k++) {
    float t = (float(k) + 0.5) / float(NT);
    float ang = float(k) * 2.39996323;
    vec2 o = R * vec2(cos(ang), sin(ang)) * sqrt(t);
    sum += shadowTap(map, uv + o * r, z);
  }
  return sum / float(NT);
#endif
}
// 1 lit .. 0 shadowed. The near map where it reaches (crisp), the wide one around it.
float propShadow(vec3 wp) {
  if (uPropShadowOn > 0.5) {
    vec4 sc = uPropShadowMatrix * vec4(wp, 1.0);
    vec3 s = sc.xyz / sc.w * 0.5 + 0.5;
    if (s.x > 0.01 && s.y > 0.01 && s.x < 0.99 && s.y < 0.99 && s.z < 1.0)
      return shadowDisc(uPropShadow, s.xy, s.z - 0.0015, uPropShadowTexel * 1.6);
  }
  if (uPropShadowOn2 > 0.5) {
    vec4 sc = uPropShadowMatrix2 * vec4(wp, 1.0);
    vec3 s = sc.xyz / sc.w * 0.5 + 0.5;
    if (s.x > 0.0 && s.y > 0.0 && s.x < 1.0 && s.y < 1.0 && s.z < 1.0)
      return shadowDisc(uPropShadow2, s.xy, s.z - 0.0012, uPropShadowTexel2 * 1.3);
  }
  return 1.0;
}
`;

export const LIGHTS = /* glsl */ `
// Light from the warm point lights arriving at a surface (multiply by its albedo): a smooth pool
// that ends at each light's reach, a little wrap so it reads on slopes facing away.
vec3 pointLights(vec3 wp, vec3 N) {
  vec3 s = vec3(0.0);
  if (uLightAmt <= 0.001) return s;
  for (int i = 0; i < 8; i++) {
    vec4 lp = uLightPos[i];
    if (lp.w <= 0.0) continue;
    vec3 d = lp.xyz - wp;
    float r = length(d);
    float x = clamp(r / lp.w, 0.0, 1.0);
    float fall = (1.0 - x * x); fall *= fall;
    float rt = r / TOY;
    fall /= 1.0 + rt * rt * 6.0;
    float facing = clamp((dot(N, d / max(r, 1e-3)) + 0.35) / 1.35, 0.0, 1.0);
    s += uLightCol[i] * fall * facing;
  }
  return s;
}
`;

export const NOISE = /* glsl */ `
// Hashes without sine (Dave Hoskins): stable on every GPU.
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash13(vec3 p3) { p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
vec3 hash33(vec3 p3) { p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yxx) * p3.zyx); }

float vnoise2(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
float vnoise3(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1.0, 0.0, 0.0)), u.x), mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), u.x), u.y),
    mix(mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), u.x), mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), u.x), u.y),
    u.z);
}
float fbm2(vec2 p, int oct) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int o = 0; o < 6; o++) { if (o >= oct) break; s += a * vnoise2(p); n += a; p = p * 2.03 + vec2(17.1, 3.7); a *= 0.5; }
  return s / n;
}
// Value noise with its gradient (for cheap normals of ripples).
vec3 vnoise2d(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f); vec2 du = 6.0 * f * (1.0 - f);
  float a = hash12(i), b = hash12(i + vec2(1.0, 0.0)), c = hash12(i + vec2(0.0, 1.0)), d = hash12(i + vec2(1.0, 1.0));
  float v = a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y;
  vec2 g = du * vec2(b - a + (a - b - c + d) * u.y, c - a + (a - b - c + d) * u.x);
  return vec3(v, g);
}
`;

export const SKY = /* glsl */ `
// The sky without clouds, sun disc or stars: gradient, horizon haze and the glow around the sun.
// Cheap enough for reflections and fog.
vec3 skyBase(vec3 d) {
  float y = d.y;
  float yp = max(y, 0.0);
  vec3 c = mix(uHorizon, uZenith, pow(yp, 0.32));
  float sd = max(dot(d, uSunDir), 0.0);
  float hz = pow(1.0 - yp, 5.0);
  c += uGlow * (0.6 * pow(sd, 5.0) * hz + 0.32 * pow(sd, 28.0) + 0.5 * pow(sd, 300.0)) * (1.0 - 0.55 * uNight);
  // Below the horizon (only seen where nothing covers it): a slightly darker haze.
  c = mix(c, uHorizon * 0.82, smoothstep(0.0, -0.1, y));
  return c;
}

// A few fat, soft cumulus on a plane high above: lumpy tops lit by the sun, flatter shaded
// bottoms, clean edges. rgb: colour, a: coverage.
vec4 skyClouds(vec3 d, int oct) {
  if (d.y <= 0.0 || uCloudCover <= 0.001) return vec4(0.0);
  vec2 p = d.xz / (d.y + 0.12) * 0.42;
  p.x *= mix(0.6, 1.0, uCloudSharp);
  p += uWind * uTime * 0.0012;
  // Domain warp: billowy, rounded lumps instead of streaks.
  vec2 w = vec2(vnoise2(p * 1.3 + 4.0), vnoise2(p * 1.3 + 9.0)) - 0.5;
  vec2 q = p + w * 0.55;
  float big = vnoise2(q * 0.55 + 2.0);                 // where the clouds gather
  float n = fbm2(q * 1.6, oct) * 0.75 + big * 0.45;
  float th = 1.02 - uCloudCover * 0.62;
  float soft = mix(0.14, 0.05, uCloudSharp);
  float cov = smoothstep(th, th + soft, n);
  // Light: brighter where the cloud thins towards the sun, darker in its thick heart and base.
  float n2 = fbm2((q + uSunDir.xz * 0.12) * 1.6, max(oct - 1, 2)) * 0.75 + vnoise2((q + uSunDir.xz * 0.12) * 0.55 + 2.0) * 0.45;
  float thick = smoothstep(th, th + 0.35, n);
  float lit = clamp(0.62 + (n - n2) * 3.5 - thick * 0.3, 0.0, 1.0);
  float sd = max(dot(d, uSunDir), 0.0);
  vec3 col = mix(uCloudShade, uCloudLit, lit);
  col += uGlow * (pow(sd, 6.0) * 0.6 + pow(sd, 40.0) * 1.2) * (1.0 - thick * 0.7);   // silver linings near the sun
  // Fewer straight overhead, fading into the horizon haze.
  float fade = smoothstep(0.0, 0.12, d.y) * mix(0.55, 1.0, smoothstep(0.75, 0.25, d.y));
  return vec4(col, cov * fade);
}

float skyStars(vec3 d) {
  if (d.y <= 0.0) return 0.0;
  vec3 q = d * 260.0; vec3 c = floor(q); vec3 fr = fract(q) - 0.5;
  float h = hash13(c);
  if (h < 0.9955) return 0.0;
  float b = (h - 0.9955) / 0.0045;
  float tw = 0.65 + 0.35 * sin(uTime * (1.5 + b * 4.0) + h * 400.0);
  return smoothstep(0.24, 0.0, length(fr)) * b * b * tw * smoothstep(0.0, 0.2, d.y);
}
`;

export const FOG = /* glsl */ `
// Haze that thickens with distance and takes the colour of the sky's horizon in that direction.
vec3 applyFog(vec3 col, vec3 wpos) {
  vec3 v = wpos - cameraPosition;
  float dist = length(v);
  vec3 d = v / max(dist, 1e-4);
  float fo = 1.0 - exp(-dist * uFogDensity);
  fo *= mix(1.0, 0.6, smoothstep(0.0, 60.0, wpos.y));   // haze lies low
  vec3 fd = normalize(vec3(d.x, max(d.y, 0.0) * 0.12 + 0.008, d.z));
  return mix(col, skyBase(fd), fo);
}
// The same haze as an amount and a colour, for see-through surfaces drawn with premultiplied alpha.
float fogAmount(vec3 wpos, out vec3 fcol) {
  vec3 v = wpos - cameraPosition;
  float dist = length(v);
  vec3 d = v / max(dist, 1e-4);
  float fo = 1.0 - exp(-dist * uFogDensity);
  fo *= mix(1.0, 0.6, smoothstep(0.0, 60.0, wpos.y));
  fcol = skyBase(normalize(vec3(d.x, max(d.y, 0.0) * 0.12 + 0.008, d.z)));
  return fo;
}
`;

export const PLOT = /* glsl */ `
// The plot's rectangle: its corner, size, centre and half extent (m), its grid (cells).
const vec2 PLOT_MIN = vec2(-PLOT_HALF, PLOT_ZMIN);
const vec2 PLOT_SIZE = vec2(2.0 * PLOT_HALF, PLOT_ZMAX - PLOT_ZMIN);
const vec2 PLOT_MID = PLOT_MIN + 0.5 * PLOT_SIZE;
const vec2 PLOT_EXT = 0.5 * PLOT_SIZE;
const vec2 PLOT_DIM = vec2(PLOT_N, PLOT_NZ);
const ivec2 PLOT_LAST = ivec2(int(PLOT_N) - 1, int(PLOT_NZ) - 1);
// Texture coordinates (0..1 over the plot) of a world point, and back.
vec2 plotUV(vec2 xz) { return (xz - PLOT_MIN) / PLOT_SIZE; }
vec2 plotXZ(vec2 uv) { return PLOT_MIN + uv * PLOT_SIZE; }
// How far a point lies outside the plot (m; 0 inside).
float plotOut(vec2 xz) { return length(max(abs(xz - PLOT_MID) - PLOT_EXT, 0.0)); }
// The nearest point at least m inside the plot.
vec2 plotClampIn(vec2 xz, float m) { return clamp(xz, PLOT_MIN + m, PLOT_MIN + PLOT_SIZE - m); }
// Plot texture coordinates of a world point in cells (texel centres at cell centres).
vec2 plotCell(vec2 xz) { return (xz - PLOT_MIN) / PLOT_CELL - 0.5; }
bool inPlot(vec2 xz) { return all(lessThan(abs(xz - PLOT_MID), PLOT_EXT)); }
// The part of the plot whose water the sim runs: z from the landward edge out to uEdge. Beyond it
// the water is drawn as open sea. Its far corner, how far a point lies outside it (m; 0 inside),
// the nearest point at least m inside it, and whether a point is in it.
vec2 simMax() { return vec2(PLOT_HALF, uEdge); }
float simOut(vec2 xz) { return length(max(max(PLOT_MIN - xz, xz - simMax()), 0.0)); }
vec2 simClampIn(vec2 xz, float m) { return clamp(xz, PLOT_MIN + m, simMax() - m); }
bool inSim(vec2 xz) { return all(greaterThan(xz, PLOT_MIN)) && all(lessThan(xz, simMax())); }

// Bilinear filtering by hand (float textures aren't filterable everywhere), clamped at the edge.
vec4 plotSample(sampler2D tex, vec2 xz) {
  vec2 c = clamp(plotCell(xz), vec2(0.0), PLOT_DIM - 1.0);
  vec2 i = floor(c); vec2 fr = c - i;
  ivec2 a = ivec2(i); ivec2 b = min(a + 1, PLOT_LAST);
  vec4 v00 = texelFetch(tex, a, 0), v10 = texelFetch(tex, ivec2(b.x, a.y), 0);
  vec4 v01 = texelFetch(tex, ivec2(a.x, b.y), 0), v11 = texelFetch(tex, b, 0);
  return mix(mix(v00, v10, fr.x), mix(v01, v11, fr.x), fr.y);
}
float plotGround(vec2 xz) { return plotSample(uHeight, xz).r; }

// The water's surface height from the wet cells around a point only (dry cells don't pull it
// down), so a pond is level right up to the sand, and the shoreline is where that level meets the
// smoothed ground: round, never the 4 cm cells' stair steps. y: how much of the neighbourhood is
// wet (0: none, then x is meaningless).
vec2 plotLevel(vec2 xz) {
  vec2 c = clamp(plotCell(xz), vec2(0.0), PLOT_DIM - 1.0);
  vec2 i = floor(c); vec2 fr = c - i;
  ivec2 a = ivec2(i); ivec2 b = min(a + 1, PLOT_LAST);
  ivec2 p0 = a, p1 = ivec2(b.x, a.y), p2 = ivec2(a.x, b.y), p3 = b;
  float d0 = texelFetch(uWater, p0, 0).r, d1 = texelFetch(uWater, p1, 0).r, d2 = texelFetch(uWater, p2, 0).r, d3 = texelFetch(uWater, p3, 0).r;
  float g0 = texelFetch(uHeight, p0, 0).r, g1 = texelFetch(uHeight, p1, 0).r, g2 = texelFetch(uHeight, p2, 0).r, g3 = texelFetch(uHeight, p3, 0).r;
  vec4 w = vec4((1.0 - fr.x) * (1.0 - fr.y), fr.x * (1.0 - fr.y), (1.0 - fr.x) * fr.y, fr.x * fr.y);
  vec4 wet = step(vec4(0.0015), vec4(d0, d1, d2, d3));
  vec4 ww = w * wet;
  float s = ww.x + ww.y + ww.z + ww.w;
  float lv = dot(ww, vec4(g0 + d0, g1 + d1, g2 + d2, g3 + d3)) / max(s, 1e-6);
  return vec2(lv, s);
}

// The smoothed ground (see plotdata.ts): rounder than the 4 cm grid, crisp where walls are.
vec2 smoothUV(vec2 xz) { return clamp(plotUV(xz), 0.0, 1.0); }
vec4 plotSmooth(vec2 xz) { return texture(uSmooth, smoothUV(xz)); }
vec2 plotFace(vec2 xz) { return texture(uFace, smoothUV(xz)).rg; }
float plotGroundS(vec2 xz) { return texture(uSmooth, smoothUV(xz)).r; }
vec3 slopeNormal(vec2 g) { return normalize(vec3(-g.x, 1.0, -g.y)); }
`;

export const SEA = /* glsl */ `
// The background swell: a few long-crested waves running in towards the shore (-z).
// sin(k.p - w t) with w = sqrt(g k): deep-water dispersion so the swell feels right.
float swellH(vec2 p, float t) {
  float h = 0.0;
  h += sin(dot(p, vec2(0.06, -0.62)) - 2.47 * t) * 0.5;
  h += sin(dot(p, vec2(-0.22, -0.95)) - 3.08 * t + 1.3) * 0.28;
  h += sin(dot(p, vec2(0.38, -1.40)) - 3.77 * t + 4.0) * 0.16;
  h += sin(dot(p, vec2(-0.55, -2.30)) - 4.83 * t + 2.0) * 0.09;
  return h;
}

// Incoming wave fronts (from sim.sea.fronts): a crest with a steep face towards the shore,
// growing as it reaches shallow water, whitening when it breaks. foam is added to.
float frontsH(vec2 p, inout float foam) {
  float h = 0.0;
  for (int i = 0; i < 8; i++) {
    vec4 fr = uFronts[i];
    if (fr.y <= 0.0) continue;
    float zc = fr.x + sin(p.x * 0.045 + fr.w) * 0.9 + sin(p.x * 0.13 + fr.w * 2.3) * 0.35;
    float near = 1.0 - smoothstep(PLOT_HALF + 1.0, PLOT_HALF + 16.0, zc);   // 1 close to the shore
    // Out at sea the crest bows and stands higher in places: there it breaks first, and the white
    // spreads sideways from them as the wave runs in (by the plot it is one line again).
    float peak = 0.5 + 0.5 * sin(p.x * 0.19 + fr.w * 3.1 + 1.7 * sin(p.x * 0.083 + fr.w));
    float off = 1.0 - smoothstep(0.62, 0.97, near);
    zc += off * (sin(p.x * 0.071 + fr.w * 1.7) * 1.1 - peak * 0.8 + sin(p.x * 0.52 + fr.w * 5.0) * 0.22);
    float dz = p.y - zc;                            // > 0: behind the crest, out at sea
    float w = dz < 0.0 ? mix(1.6, 0.55, near) : mix(3.6, 2.6, near);
    float prof = exp(-dz * dz / (w * w));
    float amp = fr.y * (0.16 + 0.22 * near) * mix(1.0, 0.7 + 0.5 * peak, off);
    h += amp * prof;
    float brk = smoothstep(0.25, 0.9, near * (0.5 + fr.y) - off * (0.42 - 0.62 * peak));
    foam += brk * fr.y * (smoothstep(0.35, 0.95, prof) * (dz < 0.6 ? 1.0 : 0.6) + (dz > 0.0 ? exp(-dz / 3.5) * 0.45 : 0.0));
  }
  return h;
}

// Run-up of waves that already landed, along the shore beyond the plot (the plot runs its own).
float runupH(vec2 p, inout float foam) {
  float h = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 l = uLanded[i];
    if (l.y <= 0.0) continue;
    float t = uTime - l.x - (sin(p.x * 0.045 + l.z) * 0.9 + sin(p.x * 0.13 + l.z * 2.3) * 0.35) / 3.0;
    if (t < 0.0) continue;
    float up = t < 1.4 ? sin(t / 1.4 * 1.5708) : exp(-(t - 1.4) * 0.55);
    float lvl = l.y * 0.32 * up;
    h = max(h, lvl);
    foam += l.y * up * (t < 1.6 ? 1.0 : 0.5);
  }
  return h;
}

// Height of the open sea surface at p over a bed at height bed (no plot water). foam is added to.
float seaOpen(vec2 p, float bed, float swellAmp, inout float foam) {
  float depth = uSeaLevel - bed;
  float shoal = smoothstep(0.0, 1.8, depth);            // waves calm down in very shallow water
  float h = uSeaLevel + swellH(p, uTime) * swellAmp * mix(0.35, 1.0, shoal);
  float ff = 0.0;
  h += frontsH(p, ff);
  float shore = smoothstep(PLOT_HALF + 7.0, PLOT_HALF + 0.5, p.y);
  float rf = 0.0;
  h += runupH(p, rf) * shore;
  foam += ff + rf * shore * 0.6;
  return h;
}

// The sea surface outside the plot's simulated water (beside the plot, and over the plot's sand
// beyond uEdge), joined to that water along its edges: the nearest edge cell's water level carries
// on outwards and fades into the open sea.
float seaSurface(vec2 p, float bed, out float foam, out float plotW) {
  foam = 0.0;
  float open = seaOpen(p, bed, uSwell, foam);
  vec2 q = simClampIn(p, 0.5 * PLOT_CELL);
  float dist = length(p - q);
  vec4 w = plotSample(uWater, q);
  float g = plotGround(q);
  float edgeY = w.r > 0.002 ? g + w.r : min(g, uSeaLevel) - 0.06;
  // Beside and behind the plot its word carries further: how far up the beach the water has come
  // is the plot's to say, so the sea out there neither runs ahead of it nor lags behind. (By the
  // beach: from where the beach meets the low-tide line on out, the open sea has its say again;
  // the simulated water may reach beyond that, under the water, out to uEdge.)
  plotW = exp(-dist / mix(2.2, 7.0, smoothstep(PLOT_HALF, PLOT_HALF - 3.0, p.y)));
  foam = mix(foam, w.a, plotW);
  return mix(open, edgeY, plotW);
}
`;
