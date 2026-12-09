// Water on the plot (from the simulation's grids) and the far sea around it.
//
// Both are drawn over sand that already shows the seabed seen through water (absorbed light,
// caustics: see sand.ts). The surfaces add what the surface itself does: reflection of the sky
// (fresnel), the sun's glitter, foam, murk from sand in the water, and the night sea's glow.
// They are drawn with premultiplied alpha (ONE, ONE_MINUS_SRC_ALPHA).
import { FOG, GLOBALS, LIGHTS, NOISE, PLOT, SEA, SKY } from "./common";
import { CUMULUS } from "./sky";

const TONE = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

const SURFACE = /* glsl */ `
#define SWASH_BITE (0.09 * TOY)
float ggxW(vec3 N, vec3 V, vec3 L, float rough) {
  vec3 H = normalize(V + L);
  float a = rough * rough, a2 = a * a;
  float nh = max(dot(N, H), 0.0);
  float d = nh * nh * (a2 - 1.0) + 1.0;
  float D = a2 / (3.14159 * d * d);
  float nl = max(dot(N, L), 0.0), nv = max(dot(N, V), 1e-3);
  float k = a * 0.5;
  return D * (nl / (nl * (1.0 - k) + k)) * (nv / (nv * (1.0 - k) + k)) / (4.0 * nv);
}

// Lacy foam: ridges of noise that break into holes as the foam thins out.
float foamLace(vec2 q, float amount) {
  float r = 1.0 - abs(vnoise2(q) * 2.0 - 1.0);
  float r2 = 1.0 - abs(vnoise2(q * 2.7 + 4.1) * 2.0 - 1.0);
  float lace = r * 0.55 + r2 * 0.3 + vnoise2(q * 0.5 + 9.0) * 0.25;
  return smoothstep(1.08 - amount * 0.75, 1.2 - amount * 0.6, lace) * smoothstep(0.0, 0.15, amount);
}

// The colour light picks up in water of a depth (as on the sand under it, see sand.ts).
vec3 waterTintW(float depth) {
  vec3 c = mix(uWaterShallow, uWaterMid, smoothstep(0.03, 0.35, depth));
  return mix(c, uWaterDeep, smoothstep(0.3, 2.2, depth));
}
vec3 waterLight() { return uSunColor * max(uSunDir.y, 0.1) * 0.35 + uAmbient * 0.75; }

// Single sun facets flashing on the surface. scale: facets per metre.
float sparkles(vec2 p, float scale, vec3 R, float sharp) {
  vec2 cp = p * scale + vec2(0.0, uTime * 0.7);
  vec2 cell = floor(cp);
  float h = hash12(cell + floor(uTime * 4.0 + hash12(cell) * 3.0) * 1.37);
  vec2 off = hash22(cell + 3.1) - 0.5;
  float dotm = smoothstep(0.24, 0.0, length(fract(cp) - 0.5 - off * 0.5));
  return step(0.88, h) * dotm * pow(max(dot(R, uSunDir), 0.0), sharp);
}

// Put a surface layer over what is behind it: c, a are premultiplied colour and coverage so far.
void over(inout vec3 c, inout float a, vec3 col, float k) {
  c = c * (1.0 - k) + col * k;
  a = a + k * (1.0 - a);
}
`;

// ---------------------------------------------------------------------------------------------
// Water on the plot

export const plotWaterVertex = /* glsl */ `
${GLOBALS}
${PLOT}
uniform float uGridStep;
varying vec3 vWorld;
varying vec3 vN;
// The water surface next door, from its wet cells only; where it is dry there, the level here
// (walls don't tilt the water).
float surfH(vec2 xz, float here) {
  vec2 lv = plotLevel(xz);
  return lv.y > 0.0 ? lv.x : here;
}
void main() {
  vec3 p = position;
  float g = plotGround(p.xz);
  float depth = plotSample(uWater, p.xz).r;
  float e = uGridStep;
  // The level of the wet cells around this vertex (see plotLevel). Mixing the sand's height with
  // the water's depth instead would lift a vertex beside a tower half way up its wall, and the
  // water would hang on the walls in white sheets.
  vec2 lv = plotLevel(p.xz);
  float here = lv.y > 0.0 ? lv.x : g + max(depth, 0.0);
  float hx0 = surfH(p.xz - vec2(e, 0.0), here), hx1 = surfH(p.xz + vec2(e, 0.0), here);
  float hz0 = surfH(p.xz - vec2(0.0, e), here), hz1 = surfH(p.xz + vec2(0.0, e), here);
  // Wet vertices sit on the water's level. Dry ones tuck just under the sand, but never above the
  // water next to them, so the surface stays level and meets the sand along the real shoreline
  // (also against steep walls).
  if (depth > 0.0015 && lv.y > 0.0) p.y = here;
  else {
    // A dry vertex next to water carries the water's level on, flat, under the bank: the sand
    // then cuts the surface off exactly along the real shoreline. Where the dry ground is lower
    // than that level (water running off an edge), it tucks just under the sand instead.
    float gs = min(plotGroundS(p.xz), g);
    if (lv.y <= 0.0) p.y = gs - 0.02;
    else p.y = gs >= lv.x - 0.004 ? lv.x - 0.002 : gs - 0.006;
  }
  vN = normalize(vec3(hx0 - hx1, 2.0 * e, hz0 - hz1));
  vWorld = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const plotWaterFragment = /* glsl */ `
${GLOBALS}
${NOISE}
${SKY}
${FOG}
${PLOT}
${LIGHTS}
${SURFACE}
uniform sampler2D uSilt;
uniform sampler2D uShade;
varying vec3 vWorld;
varying vec3 vN;
void main() {
  // Beyond the simulated water's edge the open sea is drawn instead (the sea decides the seam).
  if (vWorld.z > uEdge) discard;
  vec4 w = plotSample(uWater, vWorld.xz);
  // Depth: the level of the wet cells over the smoothed ground (see plotLevel), so the shoreline
  // is round and soft instead of following the grid or the triangles.
  vec2 lv = plotLevel(vWorld.xz);
  float gS = plotGroundS(vWorld.xz);
  float depth = lv.y > 0.0 ? max(min(lv.x, vWorld.y + 0.004) - gS, 0.0) : 0.0;
  depth = max(depth, max(w.r, 0.0) * step(0.02, w.r));
  vec2 vel = w.gb;
  float speed = length(vel);
  // A thin sheet running up or back over the sand (the swash) has a scalloped, ragged edge, not a
  // ruled line: pull its edge back unevenly, by up to SWASH_BITE metres (measured with how fast
  // the depth grows across the sheet), so the edge and the foam line on it wander in tongues.
  float sheet = (1.0 - smoothstep(0.004, 0.02, depth)) * smoothstep(0.05, 0.3, speed);
  float dGrow = length(vec2(dFdx(depth), dFdy(depth))) / max(length(vec2(length(dFdx(vWorld.xz)), length(dFdy(vWorld.xz)))), 1e-5);
  if (sheet > 0.0) {
    float sc = vnoise2(vWorld.xz * (3.2 / TOY) + vec2(uTime * 0.05, uTime * 0.09)) * 0.65
             + vnoise2(vWorld.xz * (11.0 / TOY) - vec2(uTime * 0.12, uTime * 0.05)) * 0.35;
    depth = max(depth - sheet * min(sc * SWASH_BITE * dGrow, 0.01), 0.0);
  }
  float edge = smoothstep(0.0004, 0.004, depth) * smoothstep(0.0, 0.003, vWorld.y - gS) * smoothstep(0.0, 0.12, lv.y);
  if (edge <= 0.002) discard;
  float foam = clamp(w.a, 0.0, 1.0);
  float silt = plotSample(uSilt, vWorld.xz).r;
  vec2 uv = plotUV(vWorld.xz);
  float sunVis = texture(uShade, uv).r;

  vec3 V = normalize(cameraPosition - vWorld);
  vec3 L = uSunDir;
  vec2 p = vWorld.xz;

  // Ripples carried along by the flow (two phases of a flow map, blended so they never stretch).
  float ph0 = fract(uTime * 0.45), ph1 = fract(uTime * 0.45 + 0.5);
  float wb = abs(ph0 - 0.5) * 2.0;
  vec2 flow = clamp(vel, vec2(-1.5), vec2(1.5)) * 0.55;
  vec3 r0 = vnoise2d((p - flow * ph0) * (11.0 / TOY) + vec2(uTime * 0.35, 0.0));
  vec3 r1 = vnoise2d((p - flow * ph1) * (11.0 / TOY) + vec2(5.3, uTime * 0.3));
  vec2 g = mix(r0.yz, r1.yz, wb);
#if QUALITY > 0
  vec3 r2 = vnoise2d(p * (31.0 / TOY) + vec2(-uTime * 0.8, uTime * 0.6));
  g += r2.yz * 0.45;
#endif
  float amp = (0.006 + 0.022 * min(speed, 1.2)) * smoothstep(0.0, 0.03, depth);
  vec3 N = normalize(normalize(vN) + vec3(-g.x, 0.0, -g.y) * amp * 3.0);

  float NdV = max(dot(N, V), 0.0);
  float F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
  vec3 R = reflect(-V, N); R.y = abs(R.y);
  vec3 refl = skyBase(R);
  vec3 H = normalize(V + L);
  float Fs = 0.02 + 0.98 * pow(1.0 - max(dot(H, V), 0.0), 5.0);
  vec3 spec = uSunColor * sunVis * ggxW(N, V, L, 0.05) * Fs * 1.2;
  spec += uSunColor * sunVis * sparkles(p, 22.0 / TOY, R, 900.0) * 3.0 * smoothstep(0.004, 0.03, depth);

  // A faint body colour so clear water still reads as water over the sand, murk from sand
  // stirred up in it, and the sky's reflection on top.
  // (Saturated and clear: the scatter colour leaning to the depth's tint, never a milky veil.)
  vec3 bodyCol = mix(uWaterScatter, waterTintW(max(depth, 0.2)), 0.45) * waterLight();
  vec3 c = vec3(0.0); float a = 0.0;
  // More body where the view runs a long way through the water (grazing angles, deeper water).
  float bodyK = max(smoothstep(0.0, 0.5, depth) * 0.24, 1.0 - exp(-depth / max(V.y, 0.05) * 0.4));
  over(c, a, bodyCol, bodyK);
  vec3 lightC = uSunColor * max(L.y, 0.15) * sunVis + uAmbient;
  over(c, a, uSiltColor * lightC * 0.55, clamp(silt * 1.5, 0.0, 0.85) * smoothstep(0.0, 0.05, depth));
  over(c, a, refl, F * 0.75);

  // Foam: from the foam field, plus a soft line where the water runs out on the sand.
  vec2 fq0 = (p - flow * ph0 * 0.9) * (16.0 / TOY), fq1 = (p - flow * ph1 * 0.9) * (16.0 / TOY) + 7.7;
  float lace = mix(foamLace(fq0, foam), foamLace(fq1, foam), wb);
  // A thin lacy line hugging every shoreline, breathing gently.
  float breathe = 0.5 + 0.5 * sin(uTime * 0.9 + vnoise2(p * (1.7 / TOY)) * 6.0);
  float band = 1.0 - smoothstep(0.0015, 0.005 + 0.004 * breathe + speed * 0.015, depth);
  // Against steep sand (moat walls, tower feet) the depth drops to nothing within a cell: measure
  // the distance to the shore along the ground's slope instead, so a thin bright meniscus line
  // runs along every wall the water touches, even where the water is perfectly still.
  vec4 gs = plotSmooth(p);
  float slope = length(gs.gb);
  float toShore = depth / max(slope, 0.05);
  float wallLine = (1.0 - smoothstep(0.003 * TOY, 0.012 * TOY, toShore)) * smoothstep(0.6, 2.0, slope) * 0.6;
  band = max(band, wallLine);
  float shore = band * clamp(0.6 + speed * 1.5 + foam, 0.0, 1.0);
  float sl = foamLace(p * (30.0 / TOY) + vec2(uTime * 0.25, -uTime * 0.2), 0.75);
  float shoreLace = shore * mix(0.45, 1.0, sl);
  // Foam rings round things standing in the water (rocks, the chest, stakes, plants).
  float ring = 0.0;
  for (int i = 0; i < 16; i++) {
    vec4 t = uThings[i];
    if (t.w <= 0.0) continue;
    float d = length(p - t.xy) - t.z * 0.85;
    if (d > 0.08 * TOY) continue;
    float wdt = (0.022 + 0.02 * min(speed, 1.0)) * TOY * (0.8 + 0.4 * breathe);
    ring = max(ring, (1.0 - smoothstep(0.0, wdt, d)) * smoothstep(-0.03 * TOY, 0.0, d + 0.02 * TOY));
  }
  ring *= mix(0.55, 1.0, foamLace(p * (24.0 / TOY) + vec2(uTime * 0.3, uTime * 0.2), 0.8)) * smoothstep(0.004, 0.02, depth);
  float fm = clamp(max(max(lace, shoreLace * 0.9), ring * 0.9), 0.0, 1.0);
  vec3 foamCol = uFoamColor * (uSunColor * max(dot(N, L), 0.0) * (0.5 + 0.5 * sunVis) * 0.9 + mix(vec3(dot(uAmbient, vec3(0.333))), uAmbient, 0.5) * 1.3);
  foamCol += uFoamColor * pointLights(vWorld, vec3(0.0, 1.0, 0.0));
  over(c, a, foamCol, fm * 0.95);
  c += spec * (1.0 - fm);
  // Warm lights glint on the water.
  if (uLightAmt > 0.0) c += pointLights(vWorld, N) * (F * 0.7 + 0.03) * (1.0 - fm);

  // At night the sea glows blue where it moves and foams.
  if (uBiolum > 0.0) {
    float flick = 0.55 + 0.45 * vnoise2(p * 14.0 + vec2(uTime * 1.3, -uTime));
    c += vec3(0.05, 0.42, 1.0) * uBiolum * (fm * 1.6 + min(speed, 1.0) * 0.7 * smoothstep(0.0, 0.03, depth)) * flick;
  }

  c *= edge; a *= edge;
  vec3 fcol; float fo = fogAmount(vWorld, fcol);
  c = mix(c, fcol * a, fo);
  gl_FragColor = vec4(c, a);
  ${TONE}
}
`;

// ---------------------------------------------------------------------------------------------
// The far sea

export const seaVertex = /* glsl */ `
${GLOBALS}
${PLOT}
${SEA}
attribute float bed;
varying vec3 vWorld;
varying vec3 vN;
varying float vFoam;
varying float vDepth;
varying float vPlotW;
void main() {
  vec3 p = position;
  float foam, pw;
  // Fade the geometric waves out far away (the grid is coarse there; detail normals take over).
  float far = 1.0 - smoothstep(45.0, 160.0, length(p.xz - vec2(0.0, PLOT_HALF)));
  float y = seaSurface(p.xz, bed, foam, pw);
  float e = 0.12 + length(p.xz) * 0.004;
  float f1, f2, pw1;
  float yx = seaSurface(p.xz + vec2(e, 0.0), bed, f1, pw1);
  float yz = seaSurface(p.xz + vec2(0.0, e), bed, f2, pw1);
  vN = normalize(vec3((y - yx) * far, e, (y - yz) * far));
  y = mix(uSeaLevel, y, far);
  p.y = y;
  vWorld = p;
  vFoam = foam * far;
  vDepth = y - bed;
  vPlotW = pw;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const seaFragment = /* glsl */ `
${GLOBALS}
${NOISE}
${SKY}
${CUMULUS}
${FOG}
${PLOT}
${LIGHTS}
${SURFACE}
uniform float uBodyNear;
uniform float uBodyFar;
uniform sampler2D uSilt;
varying vec3 vWorld;
varying vec3 vN;
varying float vFoam;
varying float vDepth;
varying float vPlotW;
void main() {
  vec2 p = vWorld.xz;
  // The plot draws its own water where the sim runs it (out to uEdge; beyond, this is the open sea
  // over the plot's sand too). Near that part's edge, the point of the plot's water surface on the
  // way to this one decides (the two surfaces sit at slightly different heights). The plot's water
  // covers its triangles sample by sample while this test runs once per pixel, so the sea reaches
  // about a pixel into the plot's water and fades out there: otherwise single samples along the
  // edge would be covered by neither and show the sand through.
  float px = 1.5 * length(fwidth(p));
  float seam = 1.0;
  if (simOut(p) < 0.25) {
    vec3 ray = vWorld - cameraPosition;
    vec2 lvE = plotLevel(simClampIn(p, 0.5 * PLOT_CELL));
    vec2 pe = p;
    if (lvE.y > 0.0 && abs(ray.y) > 1e-3) pe = cameraPosition.xz + ray.xz * clamp((lvE.x - cameraPosition.y) / ray.y, 0.0, 2.0);
    vec2 inE = min(pe - PLOT_MIN, simMax() - pe);
    float inside = min(inE.x, inE.y);          // how far inside the simulated part (negative outside)
    if (inside > px || inSim(p) && lvE.y <= 0.0) discard;
    seam = 1.0 - smoothstep(0.0, px, inside);
  }
  float depth = vDepth;
  float edge = smoothstep(0.0005, 0.008, depth) * seam;
  if (edge <= 0.002) discard;
  vec3 toCam = cameraPosition - vWorld;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  vec3 L = uSunDir;
  float fw = length(fwidth(p));

  // Detail waves: layered noise slopes, each faded out before it gets smaller than a pixel.
  vec3 N = normalize(vN);
  vec3 n1 = vnoise2d(p * 0.33 + vec2(0.1, 0.24) * uTime);
  vec3 n2 = vnoise2d(p * 1.25 + vec2(-0.2, 0.42) * uTime + 3.1);
  vec2 g = n1.yz * 0.33 * 0.5 * (1.0 - smoothstep(0.6, 3.0, fw));
  g += n2.yz * 1.25 * 0.07 * (1.0 - smoothstep(0.15, 0.8, fw));
#if QUALITY > 0
  vec3 n3 = vnoise2d(p * (4.6 / TOY) + vec2(0.3, 0.9) * uTime + 7.7);
  g += n3.yz * (4.6 / TOY) * 0.012 * TOY * (1.0 - smoothstep(0.04 * TOY, 0.2 * TOY, fw));
#endif
  float chop = 0.6 + uSwell * 2.0;
  // Beside the plot the sea takes on the look of the plot's own water (calmer, clearer, no clouds
  // mirrored in it), so at high water the plot's outline does not show as a line in the sea.
  float byPlot = 1.0 - smoothstep(0.0, 4.5, simOut(p));
  N = normalize(N + vec3(-g.x, 0.0, -g.y) * chop * (1.0 - 0.8 * byPlot));

  // Unresolved waves far away widen the sun's reflection into a long glittering path.
  float rough = mix(0.06, 0.2, smoothstep(4.0, 300.0, dist));
  float NdV = max(dot(N, V), 0.0);
  float F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
  vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.01;
  vec3 refl = skyBase(R);
#if QUALITY > 0
  // The cumulus on the horizon stand in the far sea too, drawn out downwards as water does.
  vec4 hcl = horizonCumulus(normalize(vec3(R.x, R.y * 0.75, R.z)));
  refl = mix(refl, hcl.rgb, hcl.a * 0.5 * (1.0 - byPlot));
#endif
#if QUALITY == 2
  vec4 cl = skyClouds(R, 3);
  refl = mix(refl, cl.rgb, cl.a * 0.8 * (1.0 - byPlot));
#endif
  vec3 H = normalize(V + L);
  float Fs = 0.02 + 0.98 * pow(1.0 - max(dot(H, V), 0.0), 5.0);
  vec3 spec = uSunColor * ggxW(N, V, L, rough) * Fs;
  // Sparkles in the path: single facets that flash.
  float sc = mix(7.0 / TOY, 0.5, smoothstep(5.0, 200.0, dist));
  vec2 cp = p * sc + vec2(0.0, uTime * 0.7);
  vec2 cell = floor(cp);
  float h = hash12(cell + floor(uTime * 5.0 + hash12(cell) * 3.0) * 1.37);
  vec2 off = hash22(cell + 3.1) - 0.5;
  float dotm = smoothstep(0.22, 0.0, length(fract(cp) - 0.5 - off * 0.5));
  float sp = step(0.9, h) * dotm * pow(max(dot(R, L), 0.0), mix(700.0, 140.0, smoothstep(5.0, 300.0, dist)));
  spec += uSunColor * sp * 5.0;

  // Out where the beach is far below, the sea is a body of colour of its own: the shallows'
  // turquoise near the shore deepening to the open sea's blue; the sky's reflection on top.
  float offShore = length(p - vec2(0.0, PLOT_HALF));
  vec3 bodyCol = mix(mix(uWaterScatter, waterTintW(max(depth, 0.2)), 0.45), uSeaFar, smoothstep(6.0, 90.0, offShore)) * waterLight();
  // A touch lighter in the troughs facing the sun: the swell's body lit through.
  bodyCol *= 1.0 + 0.25 * clamp(dot(N, vec3(0.0, 0.0, -1.0)) * 4.0, 0.0, 1.0) * (1.0 - byPlot);
  // It takes over with the length of the view's path through the water (the sand below fades
  // out, more so at grazing angles) and, at the latest, with distance (the beach mesh ends there).
  float path = depth / max(V.y, 0.04);
  // (Near the plot the same as the plot's own water, so the two join without a seam.)
  float body = max(max(smoothstep(uBodyNear, uBodyFar, length(p - vec2(0.0, PLOT_HALF))), 1.0 - exp(-path * 0.4)), smoothstep(0.0, 0.5, depth) * 0.24);
  vec3 c = bodyCol * body; float a = body;
  // Sand stirred up on the plot clouds the sea beside it too, thinning out with distance, so a
  // murky flooded plot doesn't end in a ruled line.
  if (vPlotW > 0.02) {
    vec2 q = simClampIn(p, 0.5 * PLOT_CELL);
    float silt = plotSample(uSilt, q).r * vPlotW;
    over(c, a, uSiltColor * (uSunColor * max(L.y, 0.15) + uAmbient) * 0.55, clamp(silt * 1.5, 0.0, 0.85) * smoothstep(0.0, 0.05, depth));
  }
  over(c, a, refl, F * mix(0.85, 0.75, byPlot));

  // Foam: breaking crests and the run-up's edge.
  float foam = clamp(vFoam, 0.0, 1.0);
  float shore = (1.0 - smoothstep(0.004, 0.03, depth)) * 0.6;
  vec2 fq = p * (9.0 / TOY) + vec2(0.0, uTime * 0.6);
  float fm = max(foamLace(fq, foam), shore * (0.5 + 0.5 * vnoise2(p * (20.0 / TOY) + uTime * 0.3)));
  fm *= 1.0 - smoothstep(30.0, 90.0, dist);
  vec3 foamCol = uFoamColor * (uSunColor * max(dot(N, L), 0.0) * 0.9 + uAmbient * 1.15 + pointLights(vWorld, vec3(0.0, 1.0, 0.0)));
  over(c, a, foamCol, fm * 0.92);
  c += spec * (1.0 - fm);

  if (uBiolum > 0.0) {
    float flick = 0.55 + 0.45 * vnoise2(p * 9.0 + vec2(uTime * 1.1, -uTime * 0.8));
    c += vec3(0.05, 0.42, 1.0) * uBiolum * fm * 1.5 * flick;
  }

  c *= edge; a *= edge;
  vec3 fcol; float fo = fogAmount(vWorld, fcol);
  c = mix(c, fcol * a, fo);
  gl_FragColor = vec4(c, a);
  ${TONE}
}
`;
