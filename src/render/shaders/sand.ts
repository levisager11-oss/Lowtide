// The sand material, used by the plot (PLOT: everything from the simulation's grids) and by the
// beach around it (BEACH: from the beach profile, joined to the plot's edge).
// QUALITY is 0 (low), 1 (medium) or 2 (high).
import { FOG, GLOBALS, NOISE, PLOT, SEA, SKY } from "./common";

/** Visibility of the sun over the plot's ground: march towards the sun and keep the highest horizon. */
export const SUN_MARCH = /* glsl */ `
float marchSun(vec2 xz, float h0, int steps, float maxDist, bool fromInside) {
  vec2 dir = uSunDir.xz; float lh = length(dir);
  if (uSunDir.y <= 0.0) return 0.0;
  if (lh < 1e-3) return 1.0;
  dir /= lh;
  float sunSlope = uSunDir.y / lh;
  // Each pixel starts its steps at a slightly different place, so thin ridges far away are
  // never all missed (or all hit) along a row: no stair steps, just a soft edge.
  float jit = hash12(xz * 37.3 + 0.5);
  float block = 0.0;
  for (int i = 1; i <= 64; i++) {
    if (i > steps) break;
    float fi = (float(i) - jit) / float(steps);
    float t = max(maxDist * fi * fi, PLOT_CELL * 0.9 * (float(i) - jit + 0.3));
    vec2 p = xz + dir * t;
    if (!inPlot(p)) { if (fromInside) break; else continue; }
    // Four bilinear taps half a cell apart: a rounder reconstruction of the height grid, so
    // the shadow of a diagonal edge is a clean line instead of following the cells.
    const float o = PLOT_CELL * 0.5;
    float hs = 0.25 * (plotGround(p + vec2(o, o)) + plotGround(p - vec2(o, o)) + plotGround(p + vec2(o, -o)) + plotGround(p - vec2(o, -o)));
    float above = hs - h0 - sunSlope * t;
    // The penumbra widens with distance from the caster: crisp at the foot, soft far out.
    block = max(block, clamp(0.5 + above / (0.05 * t + 0.05), 0.0, 1.0));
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
uniform vec3 uSandDry;
uniform vec3 uSandDamp;
uniform vec3 uSandWet;
uniform vec3 uSandSpeck;
uniform float uGrain;
uniform float uGlitter;
uniform vec3 uGlitterTint;
uniform vec4 uCursor;         // x, z, radius, strength
uniform vec3 uCursorColor;
uniform vec3 uHutMin;         // the lifeguard hut's cabin, for its shadow on the beach
uniform vec3 uHutMax;

// Shadows of things (flags, rocks, the crab, palms) from a small shadow map looking down the sun.
float propShadow(vec3 wp) {
  if (uPropShadowOn < 0.5) return 1.0;
  vec4 sc = uPropShadowMatrix * vec4(wp, 1.0);
  vec3 s = sc.xyz / sc.w * 0.5 + 0.5;
  if (s.x <= 0.0 || s.y <= 0.0 || s.x >= 1.0 || s.y >= 1.0 || s.z >= 1.0) return 1.0;
  float z = s.z - 0.002;
#if QUALITY == 0
  return step(z, texture(uPropShadow, s.xy).r);
#else
  float sum = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(float(x), float(y)) * uPropShadowTexel * 1.25;
    sum += step(z, texture(uPropShadow, s.xy + o).r);
  }
  return sum / 9.0;
#endif
}

// Ray against the hut's cabin box: is the sun blocked?
float hutShadow(vec3 wp) {
  vec3 inv = 1.0 / max(abs(uSunDir), vec3(1e-4)) * sign(uSunDir + 1e-6);
  vec3 t0 = (uHutMin - wp) * inv, t1 = (uHutMax - wp) * inv;
  vec3 tmin = min(t0, t1), tmax = max(t0, t1);
  float a = max(max(tmin.x, tmin.y), tmin.z), b = min(min(tmax.x, tmax.y), tmax.z);
  if (b < max(a, 0.0)) return 1.0;
  // soft-ish: lighter where the ray only grazes the box
  return 1.0 - smoothstep(0.0, 0.12, b - max(a, 0.0)) * 0.85;
}

// Bump mapping from a procedural height (Mikkelsen's surface gradient with screen derivatives).
vec3 bumpNormal(vec3 N, vec3 pos, float h) {
  vec3 dpx = dFdx(pos), dpy = dFdy(pos);
  float dhx = dFdx(h), dhy = dFdy(h);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
  return normalize(abs(det) * N - grad);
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
  if (h.z < 0.55) return 0.0;
  vec3 tilt = (hash33(c + 17.0) - 0.5) * 1.25;
  tilt += 0.03 * sin(uTime * (0.6 + h.x * 1.4) + h.y * 40.0);   // a slow twinkle
  vec3 fn = normalize(N + tilt);
  float a = dot(fn, H);
  float spark = smoothstep(0.9965, 0.99993, a);
  float dotMask = 1.0 - smoothstep(0.1, 0.42, length(fr - (h - 0.5) * 0.3));
  return spark * dotMask * (0.4 + h.x);
}
float glitter(vec3 p, vec3 N, vec3 V, vec3 L, float fw) {
  vec3 H = normalize(V + L);
  float scale = 220.0;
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

struct Sand {
  vec3 pos;      // world position
  vec3 Ns;       // smooth surface normal
  float moist;
  float pack;
  float sunVis;  // 1 lit .. 0 in the sand's own shadow
  float ao;
  float disturbed;
  float depth;   // water standing on it (m)
  vec2 vel;
  float foam;
};

vec3 shadeSand(Sand s) {
  vec3 pos = s.pos;
  vec3 V = normalize(cameraPosition - pos);
  vec3 L = uSunDir;
  float fw = max(length(fwidth(pos)), 1e-5);

  float wet = smoothstep(0.1, 0.72, s.moist);
  float soak = smoothstep(0.78, 0.97, s.moist);
  float film = smoothstep(0.0003, 0.004, s.depth);

  // ---- Grain: albedo variation at three scales, faded out before it would alias.
  float n1 = vnoise3(pos * 6.0);
  float n2 = vnoise3(pos * 31.0 + 7.1);
  float f2 = 1.0 - smoothstep(0.01, 0.05, fw);
#if QUALITY > 0
  float n3 = vnoise3(pos * 140.0 + 3.3);
  float f3 = 1.0 - smoothstep(0.0025, 0.011, fw);
#else
  float n3 = 0.5, f3 = 0.0;
#endif
  float smoothP = mix(1.0, 0.45, s.pack);
  float grain = ((n1 - 0.5) * 0.16 * (0.45 + 0.55 * f2) + (n2 - 0.5) * 0.14 * f2 + (n3 - 0.5) * 0.22 * f3) * uGrain * smoothP;

  vec3 albedo = mix(uSandDry, uSandDamp, wet);
  albedo = mix(albedo, uSandWet, soak);
  albedo *= 1.0 + grain;
  // Dark mineral specks; at a distance they average into the colour.
  float fs = 1.0 - smoothstep(0.002, 0.008, fw);
  float speck = step(0.965, hash13(floor(pos * 420.0))) * fs * fs;
  albedo = mix(albedo, uSandSpeck * mix(1.0, 0.6, wet), speck * 0.45 + (1.0 - fs) * 0.03);

  // Strata on steep faces: thin layers like a cut through packed sand (no stretching: 3D noise).
  float steep = 1.0 - smoothstep(0.45, 0.85, s.Ns.y);
#if QUALITY > 0
  float strata = sin(pos.y * 140.0 + vnoise3(pos * vec3(4.0, 1.0, 4.0)) * 5.0);
  albedo *= 1.0 + steep * (strata * 0.06 + (n2 - 0.5) * 0.08) * (0.6 + 0.4 * wet);
#endif
  // Packed faces read a touch lighter and cleaner.
  albedo *= 1.0 + s.pack * 0.05 * (1.0 - wet);

  // ---- Small-scale relief: grains, and wind ripples on untouched dry sand.
  vec2 wd = normalize(uWind + vec2(1e-3, 0.0));
  // Ripples run across the wind, broken up by noise, faded before they'd turn into stripes.
  vec2 wp = vec2(dot(pos.xz, wd), dot(pos.xz, vec2(-wd.y, wd.x)));
  float rph = wp.x * 46.0 + (n1 - 0.5) * 9.0 + sin(wp.y * 3.0 + n1 * 4.0) * 1.5;
  float rippleAmt = smoothstep(0.35, 0.65, vnoise3(pos * 1.3 + 5.0)) * (1.0 - smoothstep(0.004, 0.012, fw));
  float ripple = sin(rph) * rippleAmt * (1.0 - s.disturbed) * (1.0 - wet) * (1.0 - steep);
  float bumpH = ((n2 - 0.5) * 0.0022 * f2 + (n3 - 0.5) * 0.0009 * f3) * smoothP * (1.0 - soak * 0.85) * (1.0 - film)
              + ripple * 0.0009;
  vec3 Nb = bumpNormal(s.Ns, pos, bumpH);

  // ---- Diffuse light: sun (with a little wrap, sand is rough), sky and bounce.
  float vis = s.sunVis;
  float ndl = dot(Nb, L);
  float diff = max(0.0, (ndl + 0.06) / 1.06);
  vec3 direct = uSunColor * diff * vis;
  float up = Nb.y * 0.5 + 0.5;
  vec3 amb = mix(uBounce * dot(uAmbient, vec3(0.4)), uAmbient, up) * s.ao;
  vec3 col = albedo * (direct + amb);

  // ---- Underwater: light patterns from the rippled surface.
  if (s.depth > 0.0004) {
    // Two tilings at different scales and angles hide the repeat.
    vec2 cp = pos.xz * 4.2 + s.vel * 0.3 + (n1 - 0.5) * 1.2;
    float ca = caustic(cp, uTime * 0.55) * 0.6 + caustic(mat2(0.8, 0.6, -0.6, 0.8) * cp * 0.71 + 2.0, uTime * 0.47) * 0.4;
    float cAmt = smoothstep(0.0, 0.05, s.depth) * exp(-s.depth * 1.4);
    col += albedo * uSunColor * vis * max(L.y, 0.15) * ca * cAmt * 2.2;
  }

  // ---- Wet sand and water films: a mirror of the sky at grazing angles, a glossy sun streak.
  float gloss = clamp(soak * 0.85 + wet * 0.18 + film, 0.0, 1.0);
  vec3 Nw = normalize(mix(Nb, s.Ns, max(soak, film) * 0.9));
  if (film > 0.0) {
    // tiny moving ripples in a water film
    vec3 rn = vnoise2d(pos.xz * 18.0 - s.vel * uTime * 4.0 + uTime * 0.7);
    Nw = normalize(Nw + vec3(rn.y, 0.0, rn.z) * 0.012 * film);
  }
  float NdV = clamp(dot(Nw, V), 0.0, 1.0);
  float F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
  vec3 R = reflect(-V, Nw);
  R.y = abs(R.y);
  vec3 env = skyBase(R);
  col = mix(col, env, F * gloss);
  float rough = mix(0.5, 0.045, max(soak, film));
  vec3 H = normalize(V + L);
  float Fs = 0.02 + 0.98 * pow(1.0 - max(dot(H, V), 0.0), 5.0);
  col += uSunColor * vis * ggx(Nw, V, L, rough) * Fs * (0.15 + 0.85 * gloss);

  // ---- Glitter: dry and damp sand sparkle in the sun.
  float gl = glitter(pos, Nb, V, L, fw) * uGlitter * vis * (1.0 - soak * 0.6) * (1.0 - film) * smoothstep(0.0, 0.05, L.y);
  col += uSunColor * uGlitterTint * gl * 7.0;

  // ---- Under water: absorbed on the way down and back up, filled with the water's own colour.
  if (s.depth > 0.0) {
    float path = s.depth * (1.0 / max(L.y, 0.25) + 1.0 / max(V.y, 0.2));
    vec3 T = exp(-uAbsorb * path);
    vec3 inscatter = uWaterScatter * (uSunColor * 0.14 + uAmbient * 0.6);
    col = col * T + inscatter * (1.0 - T);
  }

  // ---- Foam left on the sand the water just ran off, and the night sea's blue glow.
  float foamOnSand = s.foam * (1.0 - smoothstep(0.004, 0.03, s.depth));
  if (foamOnSand > 0.01) {
    float lace = vnoise2(pos.xz * 38.0) * 0.65 + vnoise2(pos.xz * 95.0 + 3.0) * 0.35;
    float fm = smoothstep(1.0 - foamOnSand * 0.9, 1.05 - foamOnSand * 0.6, lace);
    col = mix(col, uFoamColor * (direct * 0.9 + amb * 1.2 + 0.02), fm * 0.85);
    col += vec3(0.05, 0.45, 1.0) * uBiolum * fm * 0.7;
  }
  if (uBiolum > 0.0) {
    float mv = clamp(length(s.vel) * 1.5, 0.0, 1.0) * film;
    col += vec3(0.04, 0.35, 0.9) * uBiolum * mv * (0.4 + 0.6 * vnoise2(pos.xz * 30.0 + uTime));
  }

  // ---- The brush cursor, draped over the sand.
  if (uCursor.w > 0.0) {
    float d = length(pos.xz - uCursor.xy);
    float w = 0.008 + fw * 1.2;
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
varying vec3 vWorld;
void main() {
  vec3 p = position;
  p.y = plotGround(p.xz);
  vWorld = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const plotFragment = /* glsl */ `
${GLOBALS}
${NOISE}
${SKY}
${FOG}
${PLOT}
${SAND_PARS}
varying vec3 vWorld;
void main() {
  vec2 uv = (vWorld.xz + PLOT_HALF) / (2.0 * PLOT_HALF);
  vec4 sf = texture(uSurface, uv);
  vec2 nxz = sf.rg * 2.0 - 1.0;
  vec3 Ns = normalize(vec3(nxz.x, sqrt(max(0.0, 1.0 - dot(nxz, nxz))), nxz.y));
  // The baked shade, softened with four taps so shadow edges never show the texel grid.
  vec2 st = vec2(0.6) / vec2(textureSize(uShade, 0));
  vec4 sh = 0.25 * (texture(uShade, uv + vec2(st.x, st.y)) + texture(uShade, uv - vec2(st.x, st.y))
                  + texture(uShade, uv + vec2(st.x, -st.y)) + texture(uShade, uv - vec2(st.x, -st.y)));
  vec4 w = plotSample(uWater, vWorld.xz);
  Sand s;
  s.pos = vWorld; s.Ns = Ns; s.moist = sf.b; s.pack = sf.a;
  s.sunVis = sh.r * propShadow(vWorld);
  s.ao = sh.g; s.disturbed = sh.b;
  s.depth = max(w.r, 0.0); s.vel = w.gb; s.foam = w.a;
  gl_FragColor = vec4(shadeSand(s), 1.0);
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
  float dOut = length(max(abs(p.xz) - PLOT_HALF, 0.0));
  float wv = smoothstep(0.0, 1.5, dOut);
  p.y = mix(plotGround(p.xz), p.y, wv);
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
${SAND_PARS}
${SUN_MARCH}
varying vec3 vWorld;
varying vec3 vNormal;
varying float vSeaY;
varying float vSeaFoam;
varying float vEdge;
void main() {
  vec3 p = vWorld;
  float dOut = length(max(abs(p.xz) - PLOT_HALF, 0.0));
  vec2 uv = clamp((p.xz + PLOT_HALF) / (2.0 * PLOT_HALF), 0.0, 1.0);
  vec4 sf = texture(uSurface, uv);
  vec4 sh = texture(uShade, uv);
  vec2 nxz = sf.rg * 2.0 - 1.0;
  vec3 Nplot = normalize(vec3(nxz.x, sqrt(max(0.0, 1.0 - dot(nxz, nxz))), nxz.y));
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
  if (dOut > 0.0 && dOut < 7.0) vis = marchSun(p.xz, p.y + 0.004, 24, 7.0, false);
#endif
  vis = min(vis, mix(1.0, sh.r, 1.0 - smoothstep(0.0, 0.3, dOut)));
  s.sunVis = vis * propShadow(p) * hutShadow(p);
  s.ao = mix(1.0, sh.g, near);
  s.disturbed = mix(0.0, sh.b, near);
  s.depth = max(vSeaY - p.y, 0.0);
  s.vel = vec2(0.0, -0.3) * smoothstep(0.0, 0.3, vSeaFoam);
  s.foam = clamp(vSeaFoam, 0.0, 1.0) * (1.0 - smoothstep(0.05, 0.4, s.depth));
  gl_FragColor = vec4(shadeSand(s), 1.0);
  ${TONE}
}
`;
