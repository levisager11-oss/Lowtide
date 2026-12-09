// The sand material, used by the plot (PLOT: everything from the simulation's grids) and by the
// beach around it (BEACH: from the beach profile, joined to the plot's edge).
// QUALITY is 0 (low), 1 (medium) or 2 (high).
//
// The look: smooth, creamy, warm sand like kinetic sand. Soft readable shading across forms, warm
// light bounced up from the beach, cool blue-violet shade, occlusion in creases. Built (packed)
// sand a touch deeper and richer than the loose beach; damp sand darker; a soaked band along the
// water dark, saturated and glossy. Fine grain and glitter only up close; a sparse sprinkle of
// pebbles and shell crumbs on untouched sand. Under water: the sea's colour by depth and a bright
// caustic net.
import { FOG, GLOBALS, LIGHTS, NOISE, PLOT, SEA, SKY } from "./common";
import { PACK_FLOOR_START, PACK_MOIST_FLOOR } from "../../sim/params";
import { MOIST_FLOOR_LOOSE, MOIST_FLOOR_PACK_START } from "../../sim/sand";

const glf = (x: number) => x.toFixed(4);

/** Visibility of the sun over the plot's ground: march towards the sun and keep the highest horizon. */
export const SUN_MARCH = /* glsl */ `
float marchSun(vec2 xz, float h0, int steps, float maxDist, bool fromInside) {
  vec2 dir = uSunDir.xz; float lh = length(dir);
  if (uSunDir.y <= 0.0) return 0.0;
  if (lh < 1e-3) return 1.0;
  dir /= lh;
  float sunSlope = uSunDir.y / lh;
  // Each texel starts its steps at a slightly different place (interleaved, not random noise),
  // so thin ridges far away are never all missed along a row: no stair steps.
  float jit = fract(dot(floor(xz / PLOT_CELL * 2.0), vec2(0.7548777, 0.5698403)));
  float block = 0.0;
  for (int i = 1; i <= 64; i++) {
    if (i > steps) break;
    float fi = (float(i) - jit) / float(steps);
    float t = max(maxDist * fi * fi, PLOT_CELL * 0.75 * (float(i) - jit + 0.3));
    vec2 p = xz + dir * t;
    if (!inPlot(p)) { if (fromInside) break; else continue; }
    float hs = plotGround(p);
    float above = hs - h0 - sunSlope * t;
    // The penumbra widens with distance from the caster: crisp at the foot, soft far out.
    block = max(block, clamp(0.5 + above / (0.035 * t + 0.012 * TOY), 0.0, 1.0));
  }
  return 1.0 - smoothstep(0.0, 1.0, block);
}

uniform float uPlotTop;
// The same for the beach around the plot: the shadows the castle casts beyond the plot's edge.
// Most of the beach can't be in one (the way to the sun does not cross the plot, or crosses it
// above everything that stands there): those pixels cost nothing. The others march only the
// stretch over the plot that is low enough to matter.
float marchSunOut(vec2 xz, float h0, int steps) {
  vec2 dir = uSunDir.xz; float lh = length(dir);
  if (uSunDir.y <= 0.0) return 0.0;
  if (lh < 1e-3) return 1.0;
  dir /= lh;
  float sunSlope = uSunDir.y / lh;
  vec2 d = dir + vec2(1e-5) * (1.0 - step(vec2(1e-5), abs(dir)));
  vec2 ta = (PLOT_MIN - xz) / d, tb = (PLOT_MIN + PLOT_SIZE - xz) / d;
  vec2 lo = min(ta, tb), hi = max(ta, tb);
  float tIn = max(max(lo.x, lo.y), 0.0);
  float tEnd = min(min(hi.x, hi.y), (uPlotTop - h0) / max(sunSlope, 0.02));
  if (tEnd <= tIn) return 1.0;
  float jit = fract(dot(floor(xz / PLOT_CELL * 2.0), vec2(0.7548777, 0.5698403)));
  float block = 0.0;
  for (int i = 1; i <= 32; i++) {
    if (i > steps) break;
    float fi = (float(i) - jit) / float(steps);
    // Closer steps near the edge, where what stands there is nearest and its shadow sharpest.
    float t = tIn + (tEnd - tIn) * fi * (0.35 + 0.65 * fi);
    float hs = plotGround(xz + dir * t);
    float above = hs - h0 - sunSlope * t;
    block = max(block, clamp(0.5 + above / (0.035 * t + 0.012 * TOY), 0.0, 1.0));
  }
  return 1.0 - smoothstep(0.0, 1.0, block);
}
`;

const SAND_PARS = /* glsl */ `
uniform sampler2D uSurface;   // RGBA8: normal x, normal z, moisture, packing (linear)
uniform sampler2D uShade;     // RGBA8: sun visibility, ambient occlusion, disturbed (linear)
uniform sampler2D uPropShadow;
uniform mat4 uPropShadowMatrix;
uniform float uPropShadowOn;
uniform vec2 uPropShadowTexel;
uniform sampler2D uPropShadow2;
uniform mat4 uPropShadowMatrix2;
uniform float uPropShadowOn2;
uniform vec2 uPropShadowTexel2;
uniform vec3 uSandDry;
uniform vec3 uSandDamp;
uniform vec3 uSandWet;
uniform vec3 uSandSpeck;
uniform float uGrain;
uniform float uGlitter;
uniform float uSheen;
uniform vec3 uGlitterTint;
uniform vec4 uCursor;         // x, z, radius, strength
uniform vec3 uCursorColor;
uniform vec3 uHutMin;         // the lifeguard hut's cabin, for its shadow on the beach
uniform vec3 uHutMax;
// The moisture sand dries down to by its packing (sim/sand.ts moistFloor).
const float PACK_FLOOR_START = ${glf(PACK_FLOOR_START)};
const float PACK_MOIST_FLOOR = ${glf(PACK_MOIST_FLOOR)};
const float MOIST_FLOOR_LOOSE = ${glf(MOIST_FLOOR_LOOSE)};
const float MOIST_FLOOR_PACK_START = ${glf(MOIST_FLOOR_PACK_START)};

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

// Ray against the hut's cabin box: is the sun blocked? (Only beyond the shadow map's reach.)
float hutShadow(vec3 wp) {
  vec3 inv = 1.0 / max(abs(uSunDir), vec3(1e-4)) * sign(uSunDir + 1e-6);
  vec3 t0 = (uHutMin - wp) * inv, t1 = (uHutMax - wp) * inv;
  vec3 tmin = min(t0, t1), tmax = max(t0, t1);
  float a = max(max(tmin.x, tmin.y), tmin.z), b = min(min(tmax.x, tmax.y), tmax.z);
  if (b < max(a, 0.0)) return 1.0;
  return 1.0 - smoothstep(0.0, 0.12 * TOY, b - max(a, 0.0)) * 0.85;
}

// Bump mapping from a procedural height (Mikkelsen's surface gradient with screen derivatives).
vec3 bumpNormal(vec3 N, vec3 pos, float h) {
  vec3 dpx = dFdx(pos), dpy = dFdy(pos);
  float dhx = dFdx(h), dhy = dFdy(h);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
  // Where the shading normal stands across the triangle (cut faces, seen edge-on) the bump is
  // ill-defined and would break into 2x2-pixel blocks: fade it out.
  float q = abs(det) / (length(dpx) * length(dpy) + 1e-12);
  return normalize(abs(det) * N - grad * smoothstep(0.12, 0.35, q));
}

float ggx(vec3 N, vec3 V, vec3 L, float rough) {
  vec3 H = normalize(V + L);
  float a = rough * rough, a2 = a * a;
  float nh = max(dot(N, H), 0.0);
  float d = nh * nh * (a2 - 1.0) + 1.0;
  float D = a2 / (3.14159 * d * d);
  float nl = max(dot(N, L), 0.0), nv = max(dot(N, V), 1e-3);
  float k = a * 0.5;
  float G = nl / (nl * (1.0 - k) + k) * nv / (nv * (1.0 - k) + k);
  return D * G / (4.0 * nv);
}

// Sparkling grains: a grid of tiny facets, each tilted at random; a facet flashes when it
// mirrors the sun into the eye. The grid coarsens with distance so it never shimmers into noise.
float glintCells(vec3 p, float scale, vec3 N, vec3 H) {
  vec3 q = p * scale;
  vec3 c = floor(q); vec3 fr = fract(q) - 0.5;
  vec3 h = hash33(c);
  if (h.z < 0.6) return 0.0;
  vec3 tilt = (hash33(c + 17.0) - 0.5) * 1.25;
  tilt += 0.03 * sin(uTime * (0.6 + h.x * 1.4) + h.y * 40.0);   // a slow twinkle
  vec3 fn = normalize(N + tilt);
  float a = dot(fn, H);
  float spark = smoothstep(0.9968, 0.99993, a);
  float dotMask = 1.0 - smoothstep(0.1, 0.42, length(fr - (h - 0.5) * 0.3));
  return spark * dotMask * (0.4 + h.x);
}
float glitter(vec3 p, vec3 N, vec3 V, vec3 L, float fw) {
  vec3 H = normalize(V + L);
  float scale = 220.0 / TOY;
  float lod = max(0.0, log2(fw * scale * 1.6));
  float lo = floor(lod); float frac = lod - lo;
  float s0 = scale / exp2(lo);
#if QUALITY == 0
  return glintCells(p, s0, N, H) * (1.0 - frac);
#else
  return mix(glintCells(p, s0, N, H), glintCells(p, s0 * 0.5, N, H), frac);
#endif
}

// Light caught by the rippled surface and focused on the bed (after joltz0r's water turbulence).
// The pattern is made for coordinates in one 2*pi tile offset by -250; it repeats every tile.
float caustic(vec2 p, float t) {
  p = mod(p, 6.2831853) - 250.0;
  vec2 i = p; float c = 1.0; float inten = 0.005;
#if QUALITY == 0
  const int IT = 2;
#else
  const int IT = 3;
#endif
  for (int n = 0; n < IT; n++) {
    float tt = t * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
  }
  c /= float(IT);
  c = 1.17 - pow(c, 1.4);
  return min(pow(abs(c), 8.0), 2.5);
}

// The colour light picks up in water of a depth: almost clear, pale aqua, turquoise, teal-blue.
vec3 waterTint(float depth) {
  vec3 c = mix(uWaterShallow, uWaterMid, smoothstep(0.03, 0.35, depth));
  return mix(c, uWaterDeep, smoothstep(0.3, 2.2, depth));
}

// Pebbles and shell crumbs lying on untouched sand: one candidate per 14 cm cell (toy scale),
// world-fixed, sparse. Readable little stones from the play camera: a lit dome, a darker foot
// and a soft shadow on the sand away from the sun. rgb: colour, a: coverage (0 none).
// dome: a normal offset for the stone; shadow: 0..1 how much of the sand here the stone shades.
vec4 sprinkle(vec2 xz, float fw, out vec2 dome, out float shadow) {
  dome = vec2(0.0); shadow = 0.0;
  const float CS = 0.07 * TOY;
  vec2 cell = floor(xz / CS);
  vec3 h = hash33(vec3(cell, 7.0));
  float dens = uPebbles * (0.25 + 0.75 * smoothstep(0.3, 0.7, vnoise2(cell * 0.09 + 3.0)));
  if (h.x > 0.05 * dens) return vec4(0.0);
  vec2 c = (cell + 0.25 + 0.5 * h.yz) * CS;
  vec3 h2 = hash33(vec3(cell, 19.0));
  bool shell = h2.x < 0.4;
  float r = (shell ? mix(0.007, 0.015, h2.y * h2.y) : mix(0.005, 0.014, h2.y)) * TOY;
  vec2 d = xz - c;
  // Shells are flatter ovals, pebbles round-ish.
  float ang = h2.z * 6.2831853;
  mat2 R = mat2(cos(ang), sin(ang), -sin(ang), cos(ang));
  vec2 sq = vec2(r, r * (shell ? 0.62 : 0.78));
  vec2 q = R * d / sq;
  float e = length(q);
  float aa = fw / r + 0.08;
  // Its shadow on the sand: the same oval pushed away from the sun, soft.
  vec2 sdir = -uSunDir.xz / max(uSunDir.y, 0.25) * (shell ? 0.12 : 0.35);
  float es = length(R * (d - sdir * r) / sq);
  shadow = (1.0 - smoothstep(0.7, 1.25 + aa, es)) * smoothstep(0.02, 0.2, uSunDir.y);
  float cov = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, e);
  if (cov <= 0.0) return vec4(0.0, 0.0, 0.0, 0.0);
  dome = (transpose(R) * q) * (shell ? 0.4 : 1.1);
  vec3 col = shell ? uShellColor * (0.9 + 0.2 * h2.y) : uPebbleColor * (0.65 + 0.7 * h2.z);
  // Pebbles: a few tones, speckled; shells: faint ribs and a pale lip.
  if (shell) col *= 0.9 + 0.1 * sin(atan(q.y, q.x + 1.2) * 14.0) + 0.08 * smoothstep(0.7, 1.0, e);
  else col *= (0.85 + 0.3 * hash12(floor(q * 3.0) + cell)) * mix(1.0, 0.75, smoothstep(0.55, 1.0, e));
  return vec4(col, cov);
}

// Contact shading under things standing on the sand (uThings): a soft dark disc around each
// foot, the light the thing hides from the sky. 1 open .. lower under and next to a thing.
float thingContact(vec2 xz) {
  float k = 1.0;
  for (int i = 0; i < 16; i++) {
    vec4 t = uThings[i];
    if (t.w <= 0.0) continue;
    float d = length(xz - t.xy);
    float rr = t.z * 1.5 + 0.035 * TOY + min(t.w, t.z * 3.0) * 0.15;
    if (d >= rr) continue;
    float x = d / rr;
    float a = (1.0 - x * x); a *= a;
    k *= 1.0 - a * mix(0.35, 0.6, smoothstep(0.05, 0.3, t.z));
  }
  return k;
}

struct Sand {
  vec3 pos;      // world position
  vec3 Ns;       // smooth surface normal
  float moist;
  float pack;
  float sunVis;  // 1 lit .. 0 in the sand's own shadow
  float ao;
  float disturbed;
  float built;   // ground minus the untouched beach (m): > 0 built up, < 0 dug
  float depth;   // water standing on it (m)
  vec2 vel;
  float foam;
};

// Sand seen through water of a depth: absorbed on the way down and back up, filled with the
// water's own colour.
vec3 throughWater(vec3 col, float depth, vec3 L, vec3 V) {
  float path = depth * (1.0 / max(L.y, 0.3) + 1.0 / max(V.y, 0.25));
  vec3 T = exp(-uAbsorb * path);
  vec3 light = uSunColor * max(L.y, 0.1) * 0.35 + uAmbient * 0.75;
  vec3 tint = waterTint(depth);
  // The water's own colour fills in what was absorbed: clear, saturated scattering (the look's
  // scatter colour leaning to the depth's tint), never a milky pale veil over the bed.
  float fillK = 1.0 - dot(T, vec3(0.3333));
  vec3 scat = mix(uWaterScatter, tint, 0.35 + 0.4 * smoothstep(0.4, 2.0, depth));
  return col * T * mix(vec3(1.0), tint * 1.25, smoothstep(0.0, 0.1, depth) * 0.4) + scat * light * fillK * 1.15;
}

// The bed far under the sea: what is left of it through metres of water needs no grain, glitter
// or gloss. Soaked sand, the sun and the sky, the water above.
vec3 shadeDeepSand(vec3 pos, vec3 N, float depth) {
  vec3 V = normalize(cameraPosition - pos);
  float diff = clamp((dot(N, uSunDir) + 0.12) / 1.12, 0.0, 1.0);
  vec3 col = uSandWet * (uSunColor * diff + uAmbient * (0.55 + 0.45 * (N.y * 0.5 + 0.5)));
  return applyFog(throughWater(col, depth, uSunDir, V), pos);
}

vec3 shadeSand(Sand s) {
  vec3 pos = s.pos;
  vec3 V = normalize(cameraPosition - pos);
  // Seen through water, the bed wobbles: shift where the procedural detail is looked up.
  vec3 tp = pos;
  if (s.depth > 0.001) {
    vec3 wn = vnoise2d(pos.xz * (5.5 / TOY) + vec2(uTime * 0.45, -uTime * 0.3));
    tp.xz += wn.yz * min(s.depth, 0.3) * 0.11 * smoothstep(0.001, 0.02, s.depth);
  }
  vec3 L = uSunDir;
  float fw = max(length(fwidth(pos)), 1e-5);

  // (A little noise on the thresholds: wet patches get organic edges, never the grid's cells.)
  float mj = (vnoise2(pos.xz * (11.0 / TOY)) - 0.5) * 0.12;
  // Packed sand holds its water inside (the simulation keeps it at a floor), but its surface dries
  // in the sun: built sand reads damp and dark while it is fresh (just molded or patted), and
  // turns paler as it dries towards that floor. Loose sand simply by its moisture.
  float pk = smoothstep(0.2, 0.6, s.pack);
  float mFloor = s.pack > PACK_FLOOR_START ? MOIST_FLOOR_PACK_START + (PACK_MOIST_FLOOR - MOIST_FLOOR_PACK_START) * (s.pack - PACK_FLOOR_START) / (1.0 - PACK_FLOOR_START) : MOIST_FLOOR_LOOSE;
  float fresh = smoothstep(mFloor + 0.012, mFloor + 0.12, s.moist + mj * 0.25);
  // (Loose sand reads damp from about 0.1 on: sand the simulation lets stand steep looks it.)
  float wet = mix(smoothstep(0.06, 0.75, s.moist + mj), 0.32 + 0.66 * fresh, pk);
  float soak = smoothstep(0.82, 0.98, s.moist + mj * 0.7);
  float film = smoothstep(0.0003, 0.004, s.depth);
  float made = max(s.pack, smoothstep(0.01, 0.06, abs(s.built)) * 0.6);   // built, molded or dug

  // ---- Grain: gentle at a distance (creamy), fine texture only up close.
  float n0 = vnoise2(tp.xz * (0.9 / TOY) + 11.0);
  float n1 = vnoise3(tp * (7.0 / TOY));
  float n2 = vnoise3(tp * (34.0 / TOY) + 7.1);
  float f1 = 1.0 - smoothstep(0.004 * TOY, 0.03 * TOY, fw);
  float f2 = 1.0 - smoothstep(0.003 * TOY, 0.012 * TOY, fw);
#if QUALITY > 0
  float n3 = vnoise3(tp * (150.0 / TOY) + 3.3);
  float f3 = 1.0 - smoothstep(0.0015 * TOY, 0.006 * TOY, fw);
#else
  float n3 = 0.5, f3 = 0.0;
#endif
  float smoothP = mix(1.0, 0.4, s.pack);
  float grain = ((n0 - 0.5) * 0.07 + (n1 - 0.5) * 0.06 * f1 + (n2 - 0.5) * 0.08 * f2 + (n3 - 0.5) * 0.14 * f3) * uGrain * smoothP;

  vec3 dry = mix(uSandDry, uSandPacked, made);
  vec3 albedo = mix(dry, uSandDamp * mix(1.0, 0.94, made), wet);
  albedo = mix(albedo, uSandWet, soak);
  // (Fresh packed sand is full of water to its surface: a shade deeper than damp loose sand.)
  albedo *= 1.0 - 0.1 * fresh * pk * (1.0 - soak);
  albedo *= 1.0 + grain;
  // Loose grains up close: dark mineral specks and a few pale ones, little round dots of mixed
  // sizes (a ball in a 3D cell, cut by the surface: round on any face). Edges smoothed by the
  // pixel's size; at a distance they average into the colour.
  float fs = 1.0 - smoothstep(0.0015 * TOY, 0.006 * TOY, fw);
  if (fs > 0.0) {
    const float GS = 420.0 / TOY;
    vec3 gq = tp * GS;
    vec3 gh = hash33(floor(gq));
    if (gh.x < 0.05) {
      float gd = length(fract(gq) - 0.3 - 0.4 * gh.zyx);
      float gr = 0.24 + 0.18 * gh.y;
      float ga = 0.35 * fw * GS + 0.03;
      float gc = (1.0 - smoothstep(gr - ga, gr + ga, gd)) * fs;
      vec3 gcol = gh.x < 0.032 ? uSandSpeck * mix(1.0, 0.6, wet) : albedo * 1.22 + 0.04;
      albedo = mix(albedo, gcol, gc * (gh.x < 0.032 ? 0.7 : 0.55));
    }
  }

  // Thin layers on steep packed faces, like a cut through a mold (3D noise: no stretching).
  float steep = 1.0 - smoothstep(0.45, 0.85, s.Ns.y);
#if QUALITY > 0
  float strata = sin(pos.y * (150.0 / TOY) + vnoise3(pos * vec3(4.0, 1.0, 4.0) / TOY) * 5.0);
  albedo *= 1.0 + steep * s.pack * (strata * 0.035 * f1);
#endif

  // ---- Pebbles and shell crumbs on untouched sand.
  vec2 dome; float pshadow;
  vec4 pb = sprinkle(tp.xz, fw, dome, pshadow);
  float untouched = (1.0 - s.disturbed) * (1.0 - smoothstep(0.004, 0.02, abs(s.built))) * (1.0 - soak * 0.5);
  pb.a *= untouched * (1.0 - steep);
  pshadow *= untouched * (1.0 - steep) * (1.0 - pb.a);
  albedo = mix(albedo, pb.rgb * mix(1.0, 0.7, wet), pb.a);

  // ---- Small-scale relief: grains, and wind ripples on untouched dry sand.
  vec2 wd = normalize(uWind + vec2(1e-3, 0.0));
  vec2 wp = vec2(dot(tp.xz, wd), dot(tp.xz, vec2(-wd.y, wd.x)));
  float rph = wp.x * (72.0 / TOY) + (n1 - 0.5) * 8.0 + sin(wp.y * (2.6 / TOY) + n0 * 5.0) * 1.6;
  float rippleAmt = smoothstep(0.4, 0.7, vnoise2(tp.xz * (0.8 / TOY) + 5.0)) * (1.0 - smoothstep(0.003 * TOY, 0.01 * TOY, fw));
  float ripple = sin(rph) * rippleAmt * (1.0 - s.disturbed) * (1.0 - wet) * (1.0 - steep);
  float bumpH = (((n2 - 0.5) * 0.0012 * f2 + (n3 - 0.5) * 0.0006 * f3) * smoothP * (1.0 - soak * 0.85) * (1.0 - film)
              + ripple * 0.00028) * TOY;
  vec3 Nb = bumpNormal(s.Ns, pos, bumpH);
  Nb = normalize(Nb + vec3(dome.x, 0.0, dome.y) * pb.a * 0.8);

  // ---- Light: a warm sun with soft wrap, sky from above, warm bounce from the beach, occlusion.
  float vis = s.sunVis * (1.0 - pshadow * 0.75);
  // Under water a shadow is soft: light scattered in the water reaches into it.
  vis = mix(vis, 1.0, 0.4 * smoothstep(0.01, 0.12, s.depth));
  float ndl = dot(Nb, L);
  float diff = clamp((ndl + 0.12) / 1.12, 0.0, 1.0);
  diff = mix(diff, diff * diff * (3.0 - 2.0 * diff), 0.35);   // a slightly rounder terminator
  float ao = s.ao * thingContact(pos.xz);
  float aoD = mix(1.0, ao, 0.4);                              // creases catch less sun too
  vec3 direct = uSunColor * diff * vis * aoD;
  float up = Nb.y * 0.5 + 0.5;
  // Bounce: light the sunlit beach throws back up, strongest on faces turned down and sideways.
  vec3 bounce = uBounce * dot(uSunColor, vec3(0.3333)) * max(L.y, 0.05) * 0.75;
  vec3 sky = uAmbient * (0.55 + 0.45 * up);
  vec3 amb = (sky + bounce * (1.0 - up) * 1.6) * mix(0.5, 1.0, ao * ao * 0.6 + ao * 0.4);
  // In the shade the sky's blue lifts the colour: cool, never black.
  vec3 col = albedo * (direct + amb);
  col += albedo * pointLights(pos, Nb) * (0.4 + 0.6 * ao);
  // Shade stays cool: a breath of the sky's blue where the sun doesn't reach.
  // (A soft blue-violet: the sky's colour pushed a little towards violet, never grey.)
  vec3 shadeTint = uAmbient * vec3(0.92, 0.9, 1.12);
  // (In the sand's own colour: dark damp sand in shade stays brown, it doesn't turn navy.)
  col += shadeTint * (1.0 - diff * vis) * (albedo * 0.085 + 0.035) * mix(0.7, 1.0, ao);

  // ---- Underwater: the caustic net from the rippled surface.
  if (s.depth > 0.0004) {
    vec2 cp = tp.xz * (4.0 / TOY) + s.vel * 0.3 + (n0 - 0.5) * 1.5;
    float ca = caustic(cp, uTime * 0.6) * 0.6 + caustic(mat2(0.8, 0.6, -0.6, 0.8) * cp * 0.71 + 2.0, uTime * 0.5) * 0.4;
    // Readable from the thinnest film down to moderate depth (the net blurs a little as it deepens).
    float cAmt = smoothstep(0.002, 0.03, s.depth) * (0.35 + 0.65 * exp(-s.depth * 1.6)) * uCaustics;
    col += albedo * uSunColor * vis * max(L.y, 0.2) * ca * cAmt * vec3(0.9, 1.0, 1.0) * 3.4;
  }

  // ---- Wet sand and water films: a mirror of the sky at grazing angles, a glossy sun streak.
  // (A thin film is glossy; deeper down the bed is under the water's own surface: no sheen there.)
  float gloss = clamp(soak * 0.9 + wet * 0.12 + film, 0.0, 1.0) * (1.0 - smoothstep(0.006, 0.03, s.depth));
  vec3 Nw = normalize(mix(Nb, s.Ns, max(soak, film) * 0.85));
  if (film > 0.0) {
    vec3 rn = vnoise2d(pos.xz * (18.0 / TOY) - s.vel * uTime * 4.0 / TOY + uTime * 0.7);
    Nw = normalize(Nw + vec3(rn.y, 0.0, rn.z) * 0.012 * film);
  } else if (soak > 0.0) {
    // Soaked sand: a faint water skin with grains poking through.
    Nw = normalize(Nw + vec3(n2 - 0.5, 0.0, n1 - 0.5) * 0.06 * soak * f1);
  }
  float NdV = clamp(dot(Nw, V), 0.0, 1.0);
  float F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
  vec3 R = reflect(-V, Nw);
  R.y = abs(R.y);
  vec3 env = skyBase(R);
  // (The reflection keeps some of the sand's own colour: wet sand reads rich, never grey.)
  vec3 envT = env * mix(vec3(1.0), albedo / max(dot(albedo, vec3(0.333)), 0.05), 0.35);
  col = mix(col, envT * mix(1.0, ao, 0.5), F * gloss * 0.6);
  float rough = mix(0.55, mix(0.16, 0.05, film), max(soak, film));
  vec3 H = normalize(V + L);
  float Fs = 0.02 + 0.98 * pow(1.0 - max(dot(H, V), 0.0), 5.0);
  col += uSunColor * vis * ggx(Nw, V, L, rough) * Fs * (0.08 + 0.92 * gloss) * 1.3;
  // Glassy grains (black volcanic sand): a broad sheen that shows the form of dark sand.
  // (Held back facing a low sun: a sheen on the sand, never a white glare across the beach.)
  if (uSheen > 0.0) col += uSunColor * vis * min(ggx(Nb, V, L, 0.42) * (0.04 + Fs), 0.1) * uSheen * (1.0 - gloss) * (1.0 - pb.a);

  // ---- Glitter: dry and damp sand sparkle in the sun.
  float gl = glitter(pos, Nb, V, L, fw) * uGlitter * vis * (1.0 - soak * 0.6) * (1.0 - film) * smoothstep(0.0, 0.05, L.y) * (1.0 - pb.a);
  col += uSunColor * uGlitterTint * gl * 6.0;

  // ---- Under water: absorbed on the way down and back up, filled with the water's own colour.
  if (s.depth > 0.0) col = throughWater(col, s.depth, L, V);

  // ---- Foam left on the sand the water just ran off, and the night sea's blue glow.
  // (Not on upright faces: foam at a tower's foot would run up its wall as white streaks.)
  float foamOnSand = s.foam * (1.0 - smoothstep(0.004, 0.03, s.depth)) * smoothstep(0.55, 0.85, s.Ns.y);
  if (foamOnSand > 0.01) {
    float lace = vnoise2(pos.xz * (34.0 / TOY)) * 0.6 + vnoise2(pos.xz * (90.0 / TOY) + 3.0) * 0.4;
    float fm = smoothstep(1.0 - foamOnSand * 0.9, 1.05 - foamOnSand * 0.6, lace);
    col = mix(col, uFoamColor * (direct * 0.95 + amb * 1.3 + 0.02), fm * 0.85);
    col += vec3(0.05, 0.45, 1.0) * uBiolum * fm * 0.9;
  }
  if (uBiolum > 0.0) {
    float mv = clamp(length(s.vel) * 1.5, 0.0, 1.0) * film;
    col += vec3(0.04, 0.35, 0.9) * uBiolum * mv * (0.4 + 0.6 * vnoise2(pos.xz * (30.0 / TOY) + uTime));
  }

  // ---- The brush cursor, draped over the sand.
  if (uCursor.w > 0.0) {
    float d = length(pos.xz - uCursor.xy);
    float w = 0.008 * TOY + fw * 1.2;
    float ring = exp(-pow((d - uCursor.z) / w, 2.0));
    float fill = (1.0 - smoothstep(uCursor.z - w, uCursor.z, d)) * 0.12;
    float k = clamp(ring * 0.8 + fill, 0.0, 1.0) * uCursor.w;
    col = mix(col, uCursorColor * (0.35 + 0.65 * (amb + uSunColor * 0.25)), k);
  }

  return applyFog(col, pos);
}
`;

const TONE = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

// ---------------------------------------------------------------------------------------------
// The plot

export const plotVertex = /* glsl */ `
${GLOBALS}
${PLOT}
${SEA}
uniform sampler2D uSurface;
uniform sampler2D uTiles;   // per tile of TILE_CELLS x TILE_CELLS cells: its mesh step (fine units)
varying vec3 vWorld;
varying float vSeaY;      // beyond the simulated water: the open sea's surface above (as the beach's)
varying float vSeaFoam;
// The plot's mesh is one fine grid (two vertices per cell) drawn tile by tile, each tile at the step
// its content needs (terrain.ts, plotdata.ts): built, packed and steep sand at full density on every
// quality level, untouched sand coarse.
float tileStep(ivec2 t) {
  ivec2 n = textureSize(uTiles, 0);
  if (t.x < 0 || t.y < 0 || t.x >= n.x || t.y >= n.y) return 1.0;
  return texelFetch(uTiles, t, 0).r;
}
const float FINE = PLOT_CELL * 0.5;
void main() {
  vec3 p = position;
  float h = plotGroundS(p.xz);
  // Which fine vertex this is, and its tile.
  ivec2 I = ivec2(floor((p.xz - PLOT_MIN) / FINE + 0.5));
  ivec2 T = I / TILE_FINE;
  ivec2 R = I - T * TILE_FINE;
  ivec2 Tc = min(T, ivec2(textureSize(uTiles, 0)) - 1);
  float myStep = tileStep(Tc);
  // On the border of a coarser neighbour, sit on the neighbour's straight edge (no cracks).
  bool onEdge = false;
  if (R.x == 0 && R.y != 0) {
    float sL = T.x > 0 ? tileStep(ivec2(T.x - 1, T.y)) : 1.0, sR = tileStep(T);
    int S = int(max(sL, sR) + 0.5);
    myStep = min(sL, sR);
    int r = I.y - (I.y / S) * S;
    if (r != 0) {
      float y0 = float(I.y - r) * FINE + PLOT_MIN.y;
      float a = plotGroundS(vec2(p.x, y0)), b = plotGroundS(vec2(p.x, y0 + float(S) * FINE));
      h = mix(a, b, float(r) / float(S));
      onEdge = true;
    }
  } else if (R.y == 0 && R.x != 0) {
    float sD = T.y > 0 ? tileStep(ivec2(T.x, T.y - 1)) : 1.0, sU = tileStep(T);
    int S = int(max(sD, sU) + 0.5);
    myStep = min(sD, sU);
    int r = I.x - (I.x / S) * S;
    if (r != 0) {
      float x0 = float(I.x - r) * FINE + PLOT_MIN.x;
      float a = plotGroundS(vec2(x0, p.z)), b = plotGroundS(vec2(x0 + float(S) * FINE, p.z));
      h = mix(a, b, float(r) / float(S));
      onEdge = true;
    }
  }
  // Cut sand: the smoothed ground puts a step between two cells into a narrow band (shade.ts). A
  // grid of two vertices per cell would still draw that as a slope half a cell wide, so vertices
  // next to such a step move onto it along the slope: the low ones up to its foot, the high ones
  // out to its edge (only if they sit on the edge already: the plateau keeps its vertices). The
  // face between them is then upright, and the plan follows the contour (round towers stay round).
  // Ramps and loose sand are left alone. Same on every quality level.
  const float C = PLOT_CELL;
  float D = myStep * FINE;   // the mesh's spacing here
  float pack = texture(uSurface, smoothUV(p.xz)).a;
  if (!onEdge && myStep < 2.5 && pack > 0.3 && all(lessThan(abs(p.xz - PLOT_MID), PLOT_EXT - 2.5 * C))) {
    float hc = plotGround(p.xz);
    float hx1 = plotGround(p.xz + vec2(C, 0.0)), hx0 = plotGround(p.xz - vec2(C, 0.0));
    float hz1 = plotGround(p.xz + vec2(0.0, C)), hz0 = plotGround(p.xz - vec2(0.0, C));
    vec2 gr = vec2(hx1 - hx0, hz1 - hz0);
    float T = max(max(max(hx1, hx0), max(hz1, hz0)), hc), B = min(min(min(hx1, hx0), min(hz1, hz0)), hc);
    float range = T - B;
    if (range > 0.03 && dot(gr, gr) > 1e-8) {
      float m = 0.5 * (T + B);
      bool top = h >= m - 0.05 * range;
      // A low vertex at the brink of a taller drop (the rim beside a merlon, on a wall that runs
      // slanted to the grid: the drop lies diagonally) belongs to the top of that tall face, not
      // to the foot of the small step: left where it is, or the rim would get a notch there.
      if (!top) {
        float bd = min(min(plotGround(p.xz + vec2(C, C)), plotGround(p.xz + vec2(-C, C))),
                       min(plotGround(p.xz + vec2(C, -C)), plotGround(p.xz - vec2(C, C))));
        if (hc - bd > range) range = 0.0;
      }
      vec2 dir = normalize(gr) * (top ? -1.0 : 1.0);
      float s0 = top ? 1.0 : -1.0;
      // A high vertex moves out only if it is the last one before the edge (one of its four
      // neighbours is already below): then all of them along the edge do, on any slant, and the
      // top edge is one line instead of a row of teeth.
      float lim = 1.02 * D;
      if (top) {
        float nb = min(min(plotGroundS(p.xz + vec2(D, 0.0)), plotGroundS(p.xz - vec2(D, 0.0))),
                       min(plotGroundS(p.xz + vec2(0.0, D)), plotGroundS(p.xz - vec2(0.0, D))));
        lim = nb < m ? 1.1 * D : 0.55 * D;
      }
      if (range > 0.0 && (plotGroundS(p.xz + dir * lim) - m) * s0 < 0.0) {
        float a = 0.0, b = lim;
        for (int k = 0; k < 5; k++) {
          float c = 0.5 * (a + b);
          if ((plotGroundS(p.xz + dir * c) - m) * s0 > 0.0) a = c; else b = c;
        }
        float t = 0.5 * (a + b);
        float hin = plotGroundS(p.xz + dir * (t - 0.35 * C));
        float hout = plotGroundS(p.xz + dir * (t + 0.35 * C));
        float w = smoothstep(0.3, 0.7, pack) * smoothstep(0.03, 0.07, range)
                * smoothstep(0.4, 0.65, abs(hin - hout) / range);
        float hin2 = plotGroundS(p.xz + dir * (t - 0.6 * C));
        p.xz += dir * max(t - 0.06 * C, 0.0) * w;
        // The height from a little further in as well: where the wall runs slanted to the grid the
        // smoothed shoulder is not equally wide from cell to cell, and every other vertex would
        // sit a little lower (a row of teeth along the rim, and along the foot).
        h = mix(h, top ? max(hin, hin2) : min(hin, hin2), w);
      }
    }
  }
  p.y = h;
  vWorld = p;
  // Out beyond the simulated water the sand lies under the open sea: its surface and foam, as for
  // the beach around the plot (only there: the waves cost a little).
  vSeaY = uSeaLevel; vSeaFoam = 0.0;
  if (p.z > uEdge - 2.0 * PLOT_CELL) {
    float pw;
    vSeaY = seaSurface(p.xz, p.y, vSeaFoam, pw);
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const plotFragment = /* glsl */ `
${GLOBALS}
${NOISE}
${SKY}
${FOG}
${PLOT}
${LIGHTS}
${SAND_PARS}
varying vec3 vWorld;
varying float vSeaY;
varying float vSeaFoam;
// The untouched sea bed beyond the simulated water (z > uEdge), shaded as simply as the beach's
// sea bed beside the plot: wet from the sea, the baked shade (a castle's shadow can reach out
// here), no plot water above it. Sand moved out here before the edge follows (the sim moves it
// between waves) is still drawn where it is, with its slope, only a little plainer for a moment.
vec3 shadeOpenBed(vec3 p) {
  float depth = max(vSeaY - p.y, 0.0);
  float deepK = smoothstep(1.2, 2.0, depth);
  vec4 sm = plotSmooth(p.xz);
  vec3 N = slopeNormal(sm.gb);
  if (deepK >= 1.0) return shadeDeepSand(p, N, depth);
  vec2 uv = plotUV(p.xz);
  vec4 sf = texture(uSurface, uv);
  vec4 sh = texture(uShade, uv);
  Sand s;
  s.pos = p; s.Ns = N;
  // Moisture: soaked below the last wet line of the sea, damp a little above it (as the beach).
  float above = p.y - uWetLine;
  float m = 1.0 - smoothstep(-0.03, 0.3, above);
  m = max(m, 0.5 * (1.0 - smoothstep(0.25, 0.6, above)));
  s.moist = max(m * 0.98, sf.b); s.pack = sf.a;
  s.sunVis = sh.r * propShadow(p);
  s.ao = sh.g; s.disturbed = sh.b; s.built = sm.a;
  s.depth = depth;
  s.vel = vec2(0.0, -0.3) * smoothstep(0.0, 0.3, vSeaFoam);
  s.foam = clamp(vSeaFoam, 0.0, 1.0) * (1.0 - smoothstep(0.05, 0.4, depth));
  vec3 col = shadeSand(s);
  if (deepK > 0.0) col = mix(col, shadeDeepSand(p, N, depth), deepK);
  return col;
}
void main() {
  // Beyond the simulated water: the open sea bed (eased in over the first 30 cm).
  float openK = smoothstep(uEdge, uEdge + 0.3, vWorld.z);
  vec3 colOpen = openK > 0.0 ? shadeOpenBed(vWorld) : vec3(0.0);
  vec3 col;
  if (openK >= 1.0) col = colOpen;
  else {
    vec4 w = plotSample(uWater, vWorld.xz);
    // Depth from the level of the wet cells over the smoothed ground: shorelines follow the sand's
    // real shape instead of the grid.
    vec2 lv = plotLevel(vWorld.xz);
    float dS = lv.y > 0.0 ? max(lv.x - vWorld.y, 0.0) * smoothstep(0.0, 0.5, lv.y) : 0.0;
    float depth = mix(max(w.r, 0.0), dS, step(0.0, lv.y - 1e-4));
    // Far under a high sea the bed is shaded simply, as the beach's is beyond the plot (eased in
    // between 1.2 and 2 m of water).
    float deepK = smoothstep(1.2, 2.0, depth);
    if (deepK >= 1.0) {
      col = shadeDeepSand(vWorld, slopeNormal(plotSmooth(vWorld.xz).gb), depth);
    } else {
      vec2 uv = plotUV(vWorld.xz);
      // Moisture and packing a little smoother than bilinear (a tent four cells wide), so the edges of
      // wet and packed sand are round instead of showing the 4 cm cells.
      // The lookup is nudged by a little noise (under a cell) so the contour does not follow the grid.
      vec2 so = 1.0 / PLOT_DIM;
      vec2 wv = (vec2(vnoise2(vWorld.xz * (9.0 / TOY)), vnoise2(vWorld.xz * (9.0 / TOY) + 7.3)) - 0.5) * (1.3 / PLOT_DIM);
      vec2 uw = uv + wv;
      vec4 sf = 0.25 * (texture(uSurface, uw + vec2(so.x, so.y)) + texture(uSurface, uw - vec2(so.x, so.y))
                      + texture(uSurface, uw + vec2(so.x, -so.y)) + texture(uSurface, uw - vec2(so.x, -so.y)));
      vec4 sm = plotSmooth(vWorld.xz);
      vec2 sg = sm.gb;
      // (All of this on every level: built sand looks the same on low as on high.)
      // Steep molded faces: average the slope over about a cell, so a round tower built of 4 cm cells
      // shades as one smooth face instead of a row of flutes.
      if (dot(sg, sg) > 1.5) {
        float cut = smoothstep(0.3, 0.7, sf.a);
        float o = PLOT_CELL * mix(0.75, 1.4, cut);
        vec2 a = plotSmooth(vWorld.xz + vec2(o, 0.0)).gb + plotSmooth(vWorld.xz - vec2(o, 0.0)).gb
               + plotSmooth(vWorld.xz + vec2(0.0, o)).gb + plotSmooth(vWorld.xz - vec2(0.0, o)).gb;
        // Cut (packed) faces keep their full steepness: only the direction is averaged.
        vec2 av = mix(sg, a * 0.25, 0.7);
        sg = mix(av, normalize(av + 1e-6) * max(length(sg), length(av)), cut);
      }
      {
        // Cut faces: the direction from the smoothed ground (round in plan), the steepness from the
        // triangle itself (the snapped mesh is upright there), so a face shades evenly from foot to top.
        vec3 ng = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
        float ny = max(abs(ng.y), 0.05);
        float cutF = smoothstep(0.3, 0.7, sf.a) * smoothstep(0.75, 0.45, ny);
        if (cutF > 0.0 && dot(sg, sg) > 1e-6) sg = mix(sg, normalize(sg) * (sqrt(1.0 - ny * ny) / ny), cutF);
      }
      vec3 Ns = slopeNormal(sg);
      // The baked shade, softened with four taps so shadow edges never show the texel grid (wider on
      // low, whose bake is coarser: a soft shadow, never a blocky one).
  #if QUALITY == 0
      vec2 st = vec2(1.0) / vec2(textureSize(uShade, 0));
  #else
      vec2 st = vec2(0.6) / vec2(textureSize(uShade, 0));
  #endif
      vec4 sh = 0.25 * (texture(uShade, uv + vec2(st.x, st.y)) + texture(uShade, uv - vec2(st.x, st.y))
                      + texture(uShade, uv + vec2(st.x, -st.y)) + texture(uShade, uv - vec2(st.x, -st.y)));
      // Upright cut faces stand on a sliver of the baked texture (a few texels, steep in the bake's
      // shadow and occlusion), which would show as blotches and streaks. Read it just off the face
      // instead: sun where either its foot or the top beside it is lit (a face turned from the sun is
      // dark by N.L anyway), occlusion from its foot, opening up towards the top.
      float faceK = smoothstep(1.5, 4.0, length(sm.gb));
      float faceWet = 0.0;
      if (faceK > 0.0) {
        vec2 nh = -normalize(sm.gb);   // outward, downhill
        vec2 xf = vWorld.xz + nh * 0.8 * PLOT_CELL, xt = vWorld.xz - nh * 0.8 * PLOT_CELL;
        vec4 shF = texture(uShade, plotUV(xf));
        vec4 shT = texture(uShade, plotUV(xt));
        float hF = plotGroundS(xf), hT = plotGroundS(xt);
        float fr = clamp((vWorld.y - hF) / max(hT - hF, 1e-3), 0.0, 1.0);
        vec4 shFace = vec4(max(shF.r, shT.r), mix(shF.g, 1.0, 0.6 * fr), shF.b, shF.a);
        sh = mix(sh, shFace, faceK);
        // Water drains down through built sand: a face stays damper near its foot and dries first at
        // its top (seen while it is fresh, and as a faint darker foot afterwards).
        faceWet = faceK * (0.05 * (1.0 - smoothstep(0.0, 0.3, vWorld.y - hF)) - 0.03 * fr);
      }
      Sand s;
      s.pos = vWorld; s.Ns = Ns; s.moist = sf.b + faceWet * smoothstep(0.3, 0.7, sf.a); s.pack = sf.a;
      s.sunVis = sh.r * propShadow(vWorld);
      s.ao = sh.g; s.disturbed = sh.b; s.built = sm.a;
      s.depth = depth; s.vel = w.gb; s.foam = w.a;
      col = shadeSand(s);
      if (deepK > 0.0) col = mix(col, shadeDeepSand(vWorld, Ns, depth), deepK);
    }
    if (openK > 0.0) col = mix(col, colOpen, openK);
  }
  gl_FragColor = vec4(col, 1.0);
  ${TONE}
}
`;

// ---------------------------------------------------------------------------------------------
// The beach around the plot

export const beachVertex = /* glsl */ `
${GLOBALS}
${PLOT}
${SEA}
varying vec3 vWorld;
varying vec3 vNormal;
varying float vSeaY;
varying float vSeaFoam;
varying float vEdge;
void main() {
  vec3 p = position;
  // Join the plot: at its edge take exactly the plot's own height, then ease into the profile.
  float dOut = plotOut(p.xz);
  float wv = smoothstep(0.0, 1.5, dOut);
  p.y = mix(plotGroundS(p.xz), p.y, wv);
  vWorld = p;
  vNormal = normal;
  vEdge = dOut;
  float foam, pw;
  vSeaY = seaSurface(p.xz, p.y, foam, pw);
  vSeaFoam = foam;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const beachFragment = /* glsl */ `
${GLOBALS}
${NOISE}
${SKY}
${FOG}
${PLOT}
${LIGHTS}
${SAND_PARS}
${SUN_MARCH}
varying vec3 vWorld;
varying vec3 vNormal;
varying float vSeaY;
varying float vSeaFoam;
varying float vEdge;
void main() {
  vec3 p = vWorld;
  // Far under the sea the bed is shaded simply (eased in between 1.2 and 2 m of water).
  float depth = max(vSeaY - p.y, 0.0);
  float deepK = smoothstep(1.2, 2.0, depth);
  vec3 col;
  if (deepK >= 1.0) {
    col = shadeDeepSand(p, normalize(vNormal), depth);
  } else {
    float dOut = plotOut(p.xz);
    vec2 uv = clamp(plotUV(p.xz), 0.0, 1.0);
    vec4 sf = texture(uSurface, uv);
    vec4 sh = texture(uShade, uv);
    vec3 Nplot = slopeNormal(plotSmooth(p.xz).gb);
    float near = 1.0 - smoothstep(0.0, 2.5, dOut);    // 1 at the plot's edge

    Sand s;
    s.pos = p;
    s.Ns = normalize(mix(normalize(vNormal), Nplot, 1.0 - smoothstep(0.0, 0.4, dOut)));
    // Moisture: soaked below the last wet line of the sea, damp a little above it.
    float above = p.y - uWetLine;
    float m = 1.0 - smoothstep(-0.03, 0.3, above);
    m = max(m, 0.5 * (1.0 - smoothstep(0.25, 0.6, above)));
    s.moist = mix(m * 0.98, sf.b, near);
    s.pack = mix(0.0, sf.a, near);
    float vis = 1.0;
  #if QUALITY > 0
    // Shadows the castle casts beyond the plot's edge.
    if (dOut > 0.0 && dOut < 9.0) vis = mix(marchSunOut(p.xz, p.y + 0.004, QUALITY == 2 ? 24 : 16), 1.0, smoothstep(6.0, 9.0, dOut));
  #endif
    vis = min(vis, mix(1.0, sh.r, 1.0 - smoothstep(0.0, 0.3, dOut)));
    // (The hut's box stands in for its shadow where the wide shadow map is off: low quality.)
    s.sunVis = vis * propShadow(p) * mix(hutShadow(p), 1.0, uPropShadowOn2);
    s.ao = mix(1.0, sh.g, near);
    s.disturbed = mix(0.0, sh.b, near);
    s.built = 0.0;
    s.depth = depth;
    s.vel = vec2(0.0, -0.3) * smoothstep(0.0, 0.3, vSeaFoam);
    s.foam = clamp(vSeaFoam, 0.0, 1.0) * (1.0 - smoothstep(0.05, 0.4, s.depth));
    col = shadeSand(s);
    if (deepK > 0.0) col = mix(col, shadeDeepSand(p, normalize(vNormal), depth), deepK);
  }
  gl_FragColor = vec4(col, 1.0);
  ${TONE}
}
`;
