// The scenery's materials: everything around the plot that isn't sand or sea (plants, trees,
// rocks, woodwork, the hut, far headlands, small life). One lighting model for all of it:
// soft wrapped sun, sky from above and warm bounce from below, cool (never black) shade, light
// shining through leaves and petals, a wet tide line on what stands in the sea, the sea's own
// absorption and caustics on what lies under it, warm torch light at night, and the same haze as
// everything else. Sun, sky and fog come from the shared uniforms.
//
// Attributes of every scenery geometry (see scenery/geo.ts):
//   position, normal, color (linear rgb)
//   aMat  vec4: sway (how far this vertex moves in wind or current: 0 rooted .. 1 free),
//               translucency (0..1), tint mask (how much the instance tint applies), occlusion (0..1)
//   aSurf vec3: what the surface is made of (SURF in scenery/geo.ts), and where on it this is
// Instanced kits add (scenery/kit.ts):
//   aVar  float: which variant of the kit this vertex belongs to
//   iPos  vec4: x, y, z, yaw     iShape vec4: width scale, height scale, phase, variant     iTint vec3
import { DETAIL, FOG, GLOBALS, LIGHTS, NOISE, SHADOWS, SKY } from "./common";

const TONE = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

const LIGHT = /* glsl */ `
${LIGHTS}
// Torches, lanterns and lamps (the scenery's and the players'): the renderer's shared point lights,
// a little stronger on the scenery so a lit torch shows on the leaves around it.
vec3 glowLight(vec3 wp, vec3 N) {
  return pointLights(wp, N) * 1.6;
}

float causticCheap(vec2 p, float t) {
  vec2 q = p + vec2(sin(p.y * 1.7 + t), cos(p.x * 1.3 - t * 0.8)) * 0.35;
  float a = vnoise2(q * 1.1 + t * 0.15), b = vnoise2(q * 1.9 - t * 0.21 + 4.0);
  float c = 1.0 - abs(a - b) * 2.4;
  return pow(clamp(c, 0.0, 1.0), 6.0);
}

// Light for a surface of colour albedo.
//   ao: occlusion 0..1   trans: light through it 0..1   vis: sun 1 .. shadow 0
vec3 sceneryLight(vec3 albedo, vec3 N, vec3 V, vec3 wp, float ao, float trans, float vis) {
  vec3 L = uSunDir;
  float ndl = dot(N, L);
  float wrap = 0.22 + 0.2 * trans;
  float diff = clamp((ndl + wrap) / (1.0 + wrap), 0.0, 1.0);
  diff *= smoothstep(-0.04, 0.06, L.y) * vis;
  float aoS = mix(0.55, 1.0, ao);
  vec3 bounce = uBounce * dot(uAmbient, vec3(0.4));
  vec3 sky = mix(bounce, uAmbient, N.y * 0.5 + 0.5);
  // Light bounced between things of the same colour deepens their hollows instead of greying them.
  vec3 aoC = mix(vec3(1.0), albedo * 0.55 + 0.12, 1.0 - ao);
  vec3 col = albedo * (uSunColor * diff * aoS + sky * aoC * (0.45 + 0.55 * ao));
  // Back-lit leaves and petals glow, a little warmer than the light that falls on them.
  float bl = pow(max(dot(-V, L), 0.0), 3.0) * trans * smoothstep(-0.02, 0.08, L.y);
  vec3 through = albedo * (0.75 + 0.5 * albedo) * vec3(1.12, 1.08, 0.7);
  col += through * uSunColor * (vis * 0.75 + 0.25) * (bl * 0.6 + trans * 0.42 * max(-ndl, 0.0));
  // A breath of sky on edges turned away from the eye.
  float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
  col += uHorizon * albedo * rim * 0.25 * ao;
  col += albedo * glowLight(wp, N) * (0.5 + 0.5 * ao);
  return col;
}
vec3 sceneryShade(vec3 albedo, vec3 N, vec3 V, vec3 wp, float ao, float trans) {
  return sceneryLight(albedo, N, V, wp, ao, trans, 1.0);
}
// The shine on waxy leaves, wet stone and shells: the sun's spot and the sky, both growing towards
// grazing angles. rough 0 mirror .. 1 matt.
vec3 sceneryGloss(vec3 N, vec3 V, float f0, float rough, float vis, float ao, float sheen) {
  vec3 L = uSunDir, H = normalize(V + L);
  float a = max(rough * rough, 0.02), a2 = a * a;
  float nh = max(dot(N, H), 0.0), d = nh * nh * (a2 - 1.0) + 1.0;
  float fr = f0 + (1.0 - f0) * pow(1.0 - max(dot(V, H), 0.0), 5.0);
  float nl = max(dot(N, L), 0.0);
  vec3 c = uSunColor * vis * nl * min(fr * a2 / (12.6 * d * d) / max(0.25, nl + 0.3), 3.0);
  float fv = f0 + (max(1.0 - rough, f0) - f0) * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 R = reflect(-V, N);
  vec3 env = mix(uBounce * dot(uAmbient, vec3(0.4)), mix(uHorizon, uZenith, clamp(R.y, 0.0, 1.0)), smoothstep(-0.25, 0.25, R.y));
  return c + env * fv * ao * sheen;
}

// How wet: everything below the water, and a hand's breadth above it, drying upwards unevenly.
float seaWetness(vec3 wp, float n) { return smoothstep(uSeaLevel + 0.26 + n * 0.16, uSeaLevel + 0.03, wp.y); }
// The sea's own colour and the net of light on what stands in it.
vec3 underWater(vec3 col, vec3 albedo, vec3 N, vec3 wp, vec3 V, float ca) {
  float depth = uSeaLevel - wp.y;
  if (depth <= 0.0) return col;
  vec3 L = uSunDir;
  col += albedo * uSunColor * max(L.y, 0.15) * (0.35 + 0.65 * max(N.y, 0.0)) * ca * uCaustics * smoothstep(0.0, 0.08, depth) * exp(-depth * 0.7);
  // Lighter than physics: reef colours should still sing through the clear water.
  float path = depth * (1.0 / max(L.y, 0.4) + 1.0 / max(V.y, 0.3)) * 0.26;
  vec3 T = exp(-uAbsorb * path);
  vec3 inscatter = uWaterScatter * (uSunColor * 0.14 + uAmbient * 0.6);
  vec3 c = col * T + inscatter * (1.0 - T) * 0.8;
  float l = dot(c, vec3(0.3, 0.5, 0.2));
  return max(mix(vec3(l), c, 1.3), 0.0);
}
`;

// ---------------------------------------------------------------------------------------------
// Static scenery (merged per beach) and instanced kits share one vertex shader.

export const sceneryVertex = /* glsl */ `
${GLOBALS}
attribute vec3 color;
attribute vec4 aMat;
attribute vec3 aSurf;
#ifdef INSTANCED
attribute float aVar;
attribute vec4 iPos;
attribute vec4 iShape;
attribute vec3 iTint;
#endif
uniform float uSwayAmp;       // metres of sway for sway = 1 on static geometry
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vColor;
varying vec4 vMat;
varying vec2 vSurf;
flat varying float vKind;
varying vec3 vLocal;          // the place on the thing itself (patterns that must sway with it)

// Wind (or, with sea != 0, the slow to-and-fro of the swell) at a point; phase per plant.
// Gusts are waves of stronger wind rolling across the beach downwind: every plant in a gust's
// path bows together as it passes, then rights itself, so a gust can be seen travelling through
// the garden. On top, each plant flutters a little on its own, more while the gust holds it.
vec2 swayAt(vec2 p, float phase, float sea) {
  if (sea > 0.5) {
    float s = sin(uTime * 0.9 + p.y * 0.55 + phase) * 0.7 + sin(uTime * 1.7 + phase * 1.7 + p.x * 0.3) * 0.3;
    return vec2(0.12 * sin(phase * 3.1 + uTime * 0.5), 1.0) * s * 0.32;
  }
  float ws = length(uWind);
  vec2 wd = ws > 1e-3 ? uWind / ws : vec2(1.0, 0.0);
  vec2 sd = vec2(-wd.y, wd.x);
  // Gust fronts: across the wind, a little ragged, moving downwind a bit faster than the wind.
  float along = dot(p, wd), across = dot(p, sd);
  float front = along * 0.3 - uTime * (0.5 + ws * 0.32) + sin(across * 0.13 + uTime * 0.07) * 1.4;
  float g = 0.5 + 0.5 * sin(front);
  float gust = g * g * g * (0.65 + 0.35 * sin(front * 0.41 + across * 0.05 + 1.7));
  float flutter = sin(uTime * 3.1 + phase) * 0.6 + sin(uTime * 5.3 + phase * 1.9) * 0.4;
  vec2 lean = wd * (0.08 + ws * 0.035) * (0.45 + 1.35 * gust + flutter * (0.08 + 0.17 * gust));
  vec2 side = sd * sin(uTime * 2.3 + phase * 1.3) * (0.1 + ws * 0.02) * (0.12 + 0.25 * gust);
  return (lean + side) * 0.6;
}

void main() {
  vec3 p = position;
  vec3 n = normal;
  vMat = aMat;
  vColor = color;
  vSurf = aSurf.yz;
  vKind = aSurf.x;
  vLocal = p;
#ifdef INSTANCED
  if (abs(aVar - iShape.w) > 0.5) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  float c = cos(iPos.w), s = sin(iPos.w);
  p = vec3(p.x * iShape.x, p.y * iShape.y, p.z * iShape.x);
  vLocal = p + iShape.z * 1.7;
  p = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
  n = normalize(vec3(n.x / iShape.x, n.y / iShape.y, n.z / iShape.x));
  n = vec3(c * n.x + s * n.z, n.y, -s * n.x + c * n.z);
  vec3 wp = iPos.xyz + p;
  float w = aMat.x;
  #ifdef SEA
  float sea = 1.0;
  #else
  float sea = 0.0;
  #endif
  vec2 sw = swayAt(iPos.xz, iShape.z, sea) * w * w * iShape.y;
  wp.xz += sw;
  wp.y -= dot(sw, sw) * 0.35 / max(iShape.y, 0.05);
  vColor = color * mix(vec3(1.0), iTint, aMat.z);
#else
  vec3 wp = (modelMatrix * vec4(p, 1.0)).xyz;
  n = normalize(mat3(modelMatrix) * n);
  if (aMat.x > 0.0) {
    #ifdef SEA
    float sea = 1.0;
    #else
    float sea = wp.y < uSeaLevel - 0.1 ? 1.0 : 0.0;
    #endif
    float ph = wp.x * 0.9 + wp.z * 1.3;
    vec2 sw = swayAt(wp.xz, ph, sea) * aMat.x * uSwayAmp;
    wp.xz += sw;
  }
#endif
  vWorld = wp;
  vN = n;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

export const sceneryFragment = /* glsl */ `
${GLOBALS}
${NOISE}
${SKY}
${FOG}
${LIGHT}
${DETAIL}
${SHADOWS}
uniform vec3 uGlowTint;     // self-glow of tinted parts (night anemones), linear
uniform float uEmissive;    // EMISSIVE: how bright (0 = out)
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vColor;
varying vec4 vMat;
varying vec2 vSurf;
flat varying float vKind;
varying vec3 vLocal;

// How vSurf runs across the surface (per metre): exact, because it is linear on every triangle.
// With it a height painted on the surface tilts the normal by its slope along vSurf.
vec3 tiltSurf(vec3 N, vec2 slope) {
  vec3 dpx = dFdx(vWorld), dpy = dFdy(vWorld);
  vec2 dx = dFdx(vSurf), dy = dFdy(vSurf);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  if (abs(det) < 1e-12) return N;
  vec3 g = (r1 * dot(dx, slope) + r2 * dot(dy, slope)) / det;
  return normalize(N - g * min(1.0, 1.4 / max(length(g), 1e-4)));
}
// Tilt N by the slopes a wrapped texture gave (wrapTex's n).
vec3 tiltWrap(vec3 N, vec3 sn, float k) { return normalize(N + (sn - N * dot(sn, N)) * k); }
#if QUALITY > 1
// The slope of a texture used as relief (which: the channels that make it), on the side of the
// surface it mostly faces.
vec3 reliefTex(sampler2D tex, vec3 p, vec3 N, float scale, vec4 which) {
  vec3 a = abs(N);
  vec3 U, W; vec2 q;
  if (a.y > a.x && a.y > a.z) { U = vec3(1.0, 0.0, 0.0); W = vec3(0.0, 0.0, 1.0); q = p.xz * scale; }
  else if (a.x > a.z) { U = vec3(0.0, 0.0, 1.0); W = vec3(0.0, 1.0, 0.0); q = p.zy * scale + 0.37; }
  else { U = vec3(1.0, 0.0, 0.0); W = vec3(0.0, 1.0, 0.0); q = p.xy * scale; }
  vec3 qx = dFdx(p) * scale, qy = dFdy(p) * scale;
  vec2 dx = vec2(dot(qx, U), dot(qx, W)), dy = vec2(dot(qy, U), dot(qy, W));
  float e = max(1.5 / 512.0, 0.7 * max(length(dx), length(dy)));
  float h = dot(textureGrad(tex, q, dx, dy), which);
  float hu = dot(textureGrad(tex, q + vec2(e, 0.0), dx, dy), which), hw = dot(textureGrad(tex, q + vec2(0.0, e), dx, dy), which);
  return -(U * (hu - h) + W * (hw - h)) / e;
}
#endif

void main() {
  vec3 V = normalize(cameraPosition - vWorld);
#ifdef EMISSIVE
  // Flames and bulbs: their own colour, flickering, with the lit colour when they are out.
  float fl = 0.78 + 0.22 * vnoise2(vec2(uTime * 9.0, dot(floor(vWorld.xz * 3.0), vec2(1.3, 2.7))));
  vec3 N0 = normalize(vN);
  vec3 off = sceneryShade(vColor * 0.55, gl_FrontFacing ? N0 : -N0, V, vWorld, 1.0, 0.3);
  vec3 col = mix(off, vColor * uEmissive * fl, smoothstep(0.0, 0.2, uEmissive));
  if (vKind > 16.5) {
    // A window: a dim room behind the glass (a shelf, a lamp, curtains), the sky in it by day,
    // warm lamplight by night.
    vec2 r = vSurf + (V.xz * 0.05 + vec2(0.0, V.y * 0.05)) * (vSurf - 0.5);
    float cur = smoothstep(0.26, 0.2, abs(abs(r.x - 0.5) - 0.5) + 0.03 * sin(r.y * 7.0)) * (0.72 + 0.28 * sin(r.x * 95.0 + sin(r.y * 6.0) * 0.6));
    float shelf = step(abs(r.y - 0.4), 0.012) * step(0.3, r.x);
    float cell = floor(r.x * 17.0), jar = step(0.412, r.y) * step(r.y, 0.45 + 0.13 * hash12(vec2(cell, 3.0))) * step(0.2, hash12(vec2(cell, 7.0))) * step(abs(fract(r.x * 17.0) - 0.5), 0.36) * step(0.3, r.x);
    float lamp = exp(-dot((r - vec2(0.42, 0.72)) * vec2(1.6, 1.3), (r - vec2(0.42, 0.72)) * vec2(1.6, 1.3)) * 5.0);
    vec3 room = mix(vec3(0.62, 0.4, 0.22), vec3(0.3, 0.17, 0.1), smoothstep(0.75, 0.1, r.y)) * (1.0 - 0.6 * max(shelf, jar));
    room = mix(room, vec3(0.95, 0.72, 0.5), cur);
    vec3 Ng = gl_FrontFacing ? N0 : -N0, R = reflect(-V, Ng);
    float F = 0.06 + 0.94 * pow(1.0 - max(dot(Ng, V), 0.0), 5.0);
    vec3 dayCol = room * (uAmbient * 0.3 + uSunColor * 0.03) + skyBase(vec3(R.x, abs(R.y) + 0.12, R.z)) * (F + 0.16);
    vec3 night = room * vec3(1.0, 0.66, 0.34) * (0.35 + 1.5 * lamp) * min(uEmissive, 5.0) * 0.36 * (0.94 + 0.06 * fl);
    col = mix(dayCol, night, smoothstep(0.0, 1.8, uEmissive));
  }
  gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
#else
  vec3 N = normalize(vN);
  float kind = floor(vKind + 0.5);
  // (Leaves of a clump, 8, 12 and 13, are lit as the round thing they make up, from both sides alike.)
  if (!gl_FrontFacing && kind != 8.0 && kind < 11.5) N = -N;
  float dist = length(cameraPosition - vWorld);
  vec3 albedo = vColor;
  float f0 = 0.0, rough = 0.6, ao = vMat.w, trans = vMat.y;
  float wetN = 0.5;

  float cov = 1.0;     // how much of the pixel the surface covers (leaves cut out of plain strips)
  float sheen = 1.0;

  if (kind == 1.0 || kind == 8.0 || (kind > 9.5 && kind < 13.5)) {
    // A leaf: a pale midrib, side veins running out to the edge in pairs, the blade swelling
    // between them; waxy.
    float y = abs(vSurf.x), t = vSurf.y;
    float along = t, veined = step(0.0, t);
    if (kind > 10.5) {
      // Cut out of a strip: |x| across, y from foot to tip.
      float f;
      if (kind < 11.5) f = min(1.0 - pow(y, 2.3) - pow(abs(2.0 * t - 1.0), 2.6), (0.84 + 0.5 * y - t) * 3.0);        // goat's foot: two lobes
      else if (kind < 12.5) f = 1.0 - pow(y, 2.2) - pow(abs(2.0 * t - 1.0), 2.2);                                     // round
      else f = pow(sin(3.1416 * pow(clamp(t, 0.0, 1.0), 0.78)), 0.8) - y;                                              // oval, pointed
      cov = clamp(f / max(fwidth(f), 1e-4) + 0.5, 0.0, 1.0);
      along = t * (kind > 12.5 ? 5.0 : 4.0);
    }
    float fw = fwidth(vSurf.x) + 1e-4;
    float mid = 1.0 - smoothstep(0.05, 0.05 + max(fw * 1.2, 0.05), y);
    f0 = 0.04; rough = 0.45; sheen = 0.4;
    albedo *= 0.93 + 0.14 * smoothstep(1.0, 0.0, y);
    float z = along - y * 0.55, fz = fwidth(z);
    float zz = fract(z) - 0.5, s = abs(zz) * 2.0;           // 1 on a vein, 0 between two
    if (kind == 10.0) {
      // Monstera: slots between the veins from the edge inwards, and holes beside the midrib.
      float in0 = smoothstep(0.3, 0.7, z) , w = 0.2 * sqrt(smoothstep(0.42, 0.7, y)) * in0;
      float d = min(abs(zz) - w + step(y, 0.42), length(vec2(zz / 0.13, (y - 0.24) / 0.075)) * 0.12 - 0.12 * in0);
      cov = clamp(d / max(fz * 1.2, 1e-4) + 0.5, 0.0, 1.0);
      cov = mix(cov, 1.0, smoothstep(0.35, 0.8, fz));
    }
#if QUALITY > 0
    float fine = 1.0 - smoothstep(0.2, 0.5, fz);
    float vein = smoothstep(0.84 - fz, 1.0, s) * fine * smoothstep(0.0, 0.1, y) * veined;
    float k = max(mid, vein * 0.55);
    albedo = mix(albedo, albedo * 1.35 + vec3(0.03, 0.045, 0.01), k * 0.6);
    float dz = -8.0 * zz * (kind > 10.5 ? 0.0032 : 0.0055) * fine * veined * (1.0 - smoothstep(0.93, 1.0, s));
    float dy = -0.55 * sign(vSurf.x);
    N = tiltSurf(N, vec2(dz * dy, dz * (kind > 10.5 ? (kind > 12.5 ? 5.0 : 4.0) : 1.0)));
#else
    albedo = mix(albedo, albedo * 1.3 + 0.02, mid * 0.5);
#endif
    if (!gl_FrontFacing) { albedo = mix(albedo, vec3(dot(albedo, vec3(0.3, 0.5, 0.2))) * vec3(0.95, 1.1, 0.75), 0.3); f0 = 0.02; }
  } else if (kind == 15.0) {
    // A palm frond: leaflets sweeping off both sides of the rib, narrower to their tips; too far
    // away to tell them apart, it is simply half see-through.
    float y = abs(vSurf.x), t = vSurf.y;
    float u = t * 17.0 - y * 2.2, g = abs(fract(u) - 0.5) * 2.0, fu = fwidth(u);
    float open = 0.95 - 0.62 * y;
    float lf = clamp((open - g) / max(fu * 2.0, 1e-3) + 0.5, 0.0, 1.0);
    lf = mix(lf, open, smoothstep(0.35, 0.8, fu));
    float edge = pow(sin(3.1416 * clamp(0.06 + 0.86 * t, 0.0, 1.0)), 0.6) - y;
    cov = max(lf * clamp(edge / max(fwidth(edge), 1e-3) + 0.5, 0.0, 1.0), step(y, 0.05));
    albedo *= 0.8 + 0.3 * (1.0 - g) + 0.35 * step(y, 0.05);
    f0 = 0.04; rough = 0.5; sheen = 0.4;
  } else if (kind == 2.0) {
    // Rock: mottled, cracked and pitted, rough all over; greened by algae where the tide reaches.
    vec3 sn, sn2;
    vec4 d = wrapTex(uDetailTex, vWorld, N, 0.55 / TOY, sn);
    wetN = d.r;
#if QUALITY > 0
    vec4 gr = wrapTex(uGrainTex, vWorld, N, 1.7 / TOY, sn2);
    float m = d.r, crk = d.g, near = 1.0 - smoothstep(9.0, 26.0, dist);
#if QUALITY > 1
    vec4 d2 = wrapTex(uDetailTex, vWorld + 7.3, N, 1.9 / TOY, sn);
    m = m * 0.6 + d2.r * 0.4; crk = max(crk, d2.g * 0.5);
    vec3 rl = reliefTex(uDetailTex, vWorld, N, 0.55 / TOY, vec4(0.8, -0.35, 0.0, 0.0)) * 0.16
      + reliefTex(uDetailTex, vWorld + 7.3, N, 1.9 / TOY, vec4(0.8, -0.3, 0.0, 0.0)) * 0.09 * near;
    N = tiltWrap(N, rl, 1.0);
#endif
    N = tiltWrap(N, sn2, 0.75 * near);
    albedo *= 1.0 + (gr.r - 0.5) * 0.6;
#else
    float m = d.r, crk = d.g;
#endif
    albedo *= 0.72 + 0.56 * m;
    albedo = mix(albedo, albedo * vec3(0.5, 0.46, 0.46), crk * 0.75);
    ao *= 1.0 - crk * 0.35;
    float alg = smoothstep(uSeaLevel + 0.2 + m * 0.25, uSeaLevel - 0.15, vWorld.y) * smoothstep(0.35, 0.6, m) * smoothstep(-0.4, 0.4, N.y);
    albedo = mix(albedo, vec3(0.13, 0.17, 0.035) * (0.6 + 0.8 * m), alg * 0.75);
    f0 = 0.03; rough = 0.85;
  } else if (kind == 3.0) {
    // Wood and bark: lines along the grain, silvered where the weather gets at it.
    vec2 q = vSurf * vec2(1.6, 0.34) / TOY, q2 = vSurf * vec2(4.6, 0.8) / TOY + 0.37;
    vec4 w = texture(uDetailTex, q);
    vec4 w2 = texture(uDetailTex, q2);
    float ln = w.b * 0.65 + w2.b * 0.35;
    albedo *= 0.62 + 0.76 * ln;
    albedo = mix(albedo, vec3(dot(albedo, vec3(0.33))) * 1.1, smoothstep(0.55, 0.8, w.r) * 0.3);
#if QUALITY > 1
    float e = max(2.0 / 512.0, fwidth(q.x));
    float e2 = max(2.0 / 512.0, fwidth(q2.x));
    float du = (texture(uDetailTex, q + vec2(e, 0.0)).b - w.b) / e * 1.6 * 0.65 + (texture(uDetailTex, q2 + vec2(e2, 0.0)).b - w2.b) / e2 * 4.6 * 0.35;
    N = tiltSurf(N, vec2(du / TOY * 0.02 * (1.0 - smoothstep(8.0, 22.0, dist)), 0.0));
#endif
    f0 = 0.03; rough = 0.7;
  } else if (kind == 9.0) {
    // A sea fan: a lace of branches running out from its foot.
    vec4 d = texture(uDetailTex, vLocal.xy * (1.5 / TOY) + 0.2);
    float web = max(d.a, texture(uDetailTex, vLocal.xy * (3.4 / TOY)).a * 0.9);
    float f = web - (0.44 + 0.3 * vSurf.y - 0.2 * smoothstep(3.0, 14.0, dist));
    cov = clamp(f / max(fwidth(f), 1e-3) + 0.5, 0.0, 1.0);
    albedo *= 0.75 + 0.5 * web;
  } else if (kind == 4.0) {
    // Coral: a skin of little polyps, pale at the tips of its growth.
    vec3 sn, sn2;
    vec4 d = wrapTex(uDetailTex, vLocal, N, 1.9 / TOY, sn);
    albedo *= 0.66 + 0.7 * d.a;
    albedo = mix(albedo, albedo * 0.5 + 0.5, smoothstep(0.5, 0.95, d.a) * 0.2);
#if QUALITY > 0
    vec4 gr = wrapTex(uGrainTex, vLocal, N, 1.1 / TOY, sn2);
    float near = 1.0 - smoothstep(7.0, 20.0, dist);
    albedo *= 1.0 + (gr.r - 0.5) * 0.5 * near;
    N = tiltWrap(N, sn2, 1.1 * near);
#endif
#if QUALITY > 1
    N = tiltWrap(N, reliefTex(uDetailTex, vLocal, N, 1.9 / TOY, vec4(0.0, 0.0, 0.0, 1.0)), 0.045);
#endif
  } else if (kind == 5.0) {
    // Shells, fruit, skin: smooth and shining.
    f0 = 0.05; rough = 0.3;
  } else if (kind == 6.0 || kind == 14.0) {
    // A petal: fine lines fanning out from the throat, its rim a little lighter, soft as cloth.
#if QUALITY > 0
    float fx = fwidth(vSurf.x), ph = vSurf.x * 21.0, lk = 1.0 - smoothstep(0.05, 0.16, fx);
    albedo *= 1.0 - (0.5 + 0.5 * sin(ph)) * lk * 0.13 * (1.0 - vSurf.y);
    N = tiltSurf(N, vec2(cos(ph) * 0.004 * lk, 0.0));
#endif
    albedo *= 0.88 + 0.2 * vSurf.y;
    f0 = 0.02; rough = 0.6; sheen = 0.5;
    if (kind == 14.0) {
      // A broad petal's rim: round, a little ruffled (cut out of a wider strip).
      float f = 1.0 - 0.34 * pow(abs(vSurf.x), 2.4) - 0.022 * (1.0 + sin(vSurf.x * 11.0 + vColor.g * 9.0)) - vSurf.y;
      cov = clamp(f / max(fwidth(f), 1e-4) + 0.5, 0.0, 1.0);
    }
  } else if (kind == 7.0 || kind == 16.0) {
    // Thatch and weave: strands lying over each other.
    vec2 q = vSurf * vec2(2.4, 0.3), q2 = vSurf * vec2(5.9, 0.7) + 0.4;
    float a = texture(uDetailTex, q).b, b = texture(uDetailTex, q2).b;
    float ln = a * 0.55 + b * 0.45;
    if (kind == 16.0) {
      // the ragged lower edge of a layer of straw: every strand ends where it likes
      float f = 0.97 - 0.42 * texture(uDetailTex, vec2(vSurf.x * 1.7, 0.31)).b - 0.22 * texture(uDetailTex, vec2(vSurf.x * 5.0, 0.77)).b - vSurf.y;
      cov = clamp(f / max(fwidth(f), 1e-3) * 0.7 + 0.5, 0.0, 1.0);
      albedo *= 1.12 - 0.35 * smoothstep(0.25, 0.0, vSurf.y);
    }
    albedo *= 0.42 + 1.15 * ln;
#if QUALITY > 1
    float e = max(2.0 / 512.0, fwidth(q.x));
    N = tiltSurf(N, vec2((texture(uDetailTex, q + vec2(e, 0.0)).b - a) / e * 2.4 * 0.03, 0.0));
#endif
  }
#if QUALITY > 0
  if (cov < 0.03) discard;
#else
  if (cov < 0.5) discard;
  cov = 1.0;
#endif
  // What the sea wets darkens and shines.
  float wet = seaWetness(vWorld, wetN);
  if (kind != 1.0 && kind != 8.0 && kind < 9.5) albedo *= mix(1.0, 0.6, wet);
  if (kind > 1.5 && kind < 5.0) { f0 = max(f0, 0.045 * wet); rough = mix(rough, 0.28, wet); }

  float vis = 1.0;
#if QUALITY > 0
  if (dot(N, uSunDir) > -0.35 || trans > 0.2) vis = propShadow(vWorld + N * 0.03 + uSunDir * 0.07);
#endif
  vec3 col = sceneryLight(albedo, N, V, vWorld, ao, trans, vis);
  if (f0 > 0.0) col += sceneryGloss(N, V, f0, rough, vis, ao, sheen);
  col += vColor * uGlowTint * vMat.z;
  if (vWorld.y < uSeaLevel) {
#if QUALITY > 0
    float ca = causticNet(vWorld.xz * (0.62 / TOY), uTime * 0.8) * 1.15;
#else
    float ca = causticCheap(vWorld.xz * 2.2, uTime * 1.1) * 1.2;
#endif
    col = underWater(col, albedo, N, vWorld, V, ca * vis);
  }
  gl_FragColor = vec4(applyFog(col, vWorld), cov);
#endif
  ${TONE}
}
`;

// ---------------------------------------------------------------------------------------------
// Soft contact shadows under things on the beach (outside the plot's shadow map): flat discs that
// darken the sand with a cool tint (multiplied over what is already drawn).

export const blobVertex = /* glsl */ `
${GLOBALS}
attribute vec4 iBlob;    // x, y, z, radius
attribute vec2 iBlobK;   // strength, squash (z/x)
varying vec2 vUv;
varying float vK;
varying vec3 vWorld;
void main() {
  vUv = position.xz * 2.0;
  vK = iBlobK.x;
  vec3 wp = iBlob.xyz + vec3(position.x * iBlob.w, 0.0, position.z * iBlob.w * iBlobK.y);
  vWorld = wp;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

export const blobFragment = /* glsl */ `
${GLOBALS}
varying vec2 vUv;
varying float vK;
varying vec3 vWorld;
void main() {
  float r = length(vUv);
  float a = (1.0 - smoothstep(0.15, 1.0, r)) * vK;
  float dist = length(vWorld - cameraPosition);
  a *= exp(-dist * uFogDensity * 2.5);
  // darker in strong sun, gentle in overcast light
  float sunK = clamp(dot(uSunColor, vec3(0.3)) / max(dot(uAmbient, vec3(0.3)) + 0.05, 0.1) * 0.35, 0.35, 1.0);
  a *= sunK;
  vec3 shade = vec3(0.52, 0.56, 0.72);
  gl_FragColor = vec4(mix(vec3(1.0), shade, a), 1.0);
}
`;

// ---------------------------------------------------------------------------------------------
// Small life: gulls sitting and gliding, a boat and buoys bobbing far out, butterflies by day,
// fireflies at night. One instanced kit, each variant with its own motion.
//   variant 0 gull sitting, 1 gull gliding, 2 sailing boat, 3 buoy, 4 butterfly, 5 firefly,
//   6 reef fish, 7 slender fish, 8 turtle, 9 ray, 10 dolphin, 11 wader, 12 parrot
// iPos: centre xyz, yaw     iShape: scale, radius (gliders/butterflies), phase, variant

export const lifeVertex = /* glsl */ `
${GLOBALS}
attribute vec3 color;
attribute vec4 aMat;       // x: wing (-1 left .. 1 right; 0 body), y: glow
attribute float aVar;
attribute vec4 iPos;
attribute vec4 iShape;
attribute vec3 iTint;
uniform float uDay;        // 1 bright day .. 0 dark
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vColor;
varying float vGlow;
mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
void main() {
  if (abs(aVar - iShape.w) > 0.5) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  float v = iShape.w, ph = iShape.z, t = uTime;
  vec3 p = position * iShape.x;
  vec3 n = normal;
  vec3 c = iPos.xyz;
  float yaw = iPos.w;
  vGlow = aMat.y;
  if (v < 0.5) {
    // Sitting gull: turns its head now and then (the whole bird, gently).
    yaw += sin(t * 0.3 + ph) * 0.4 + step(0.8, sin(t * 0.21 + ph * 3.0)) * 0.6;
  } else if (v < 1.5) {
    // Gliding gull: wide slow circles, banking into the turn, a few lazy wing beats.
    float sp = 0.16 + fract(ph * 7.3) * 0.08;
    float a = t * sp + ph;
    c += vec3(cos(a), 0.0, sin(a)) * iShape.y + vec3(0.0, sin(t * 0.4 + ph) * 0.8, 0.0);
    yaw = -a;
    float flap = sin(t * 5.0 + ph - abs(aMat.x) * 1.1) * smoothstep(0.6, 1.0, sin(t * 0.35 + ph * 2.0));
    p.y += abs(aMat.x) * flap * 0.5 * abs(p.x);
    p = rotX(0.35) * p;   // bank (local z is along the wing after yaw below)
    n = rotX(0.35) * n;
  } else if (v < 2.5) {
    // Sailing boat: bobs and rolls on the swell.
    c.y += sin(t * 0.9 + ph) * 0.12;
    p = rotZ(sin(t * 0.8 + ph) * 0.06) * p;
    n = rotZ(sin(t * 0.8 + ph) * 0.06) * n;
  } else if (v < 3.5) {
    c.y += sin(t * 1.3 + ph) * 0.07;
    p = rotZ(sin(t * 1.1 + ph) * 0.12) * rotX(cos(t * 0.9 + ph) * 0.1) * p;
  } else if (v < 4.5) {
    // Butterfly: wanders over the flowers, wings clap.
    float a = t * 0.5 + ph;
    vec3 off = vec3(sin(a) * cos(a * 0.37 + ph), 0.0, sin(a * 0.71) * cos(a * 0.23)) * iShape.y;
    off.y = 0.25 + 0.15 * sin(t * 1.9 + ph) + 0.1 * sin(t * 3.1);
    c += off;
    yaw = -a * 1.3 + 1.57;
    float flap = sin(t * 17.0 + ph * 5.0) * 1.1;
    p = rotZ(-aMat.x * (0.3 + flap * 0.5)) * p;
    p *= step(0.2, uDay);
  } else if (v > 5.5 && v < 7.5) {
    // Fish: a shoal wanders over the reef in long loops, each with its own place in it, a wave
    // running down every body. They keep under the surface and leave when the tide does.
    float sh = fract(iPos.x * 0.37 + iPos.z * 0.71) * 6.283, R = iShape.y;
    float a = t * (v < 6.5 ? 0.13 : 0.2) + sh;
    vec3 rnd = fract(sin(vec3(ph * 127.1, ph * 311.7, ph * 74.7) + iPos.xzx) * 43758.55);
    float ra = rnd.x * 6.283, rr = sqrt(rnd.y) * (0.75 + 0.2 * sin(t * 0.4 + sh));
    vec3 off = vec3(cos(ra) * rr * 1.25, 0.0, sin(ra) * rr * 0.8);
    off += 0.05 * vec3(sin(t * 0.9 + ph * 9.0), 0.0, cos(t * 0.8 + ph * 4.0));
    c += vec3(sin(a) * R, 0.0, sin(2.0 * a + 1.0) * R * 0.3) + off;
    vec2 dir = vec2(cos(a), 2.0 * cos(2.0 * a + 1.0) * 0.3);
    yaw = atan(dir.x, dir.y) + 0.12 * sin(t * 1.1 + ph * 6.0);
    float room = uSeaLevel - iPos.y;
    c.y = min(max(iPos.y + 0.14, uSeaLevel - 0.34 - rnd.z * 0.34), uSeaLevel - 0.33);
    p.x += sin(position.z * 14.0 + t * 9.0 + ph * 5.0) * 0.016 * smoothstep(0.1, -0.15, position.z) * iShape.x;
    p *= smoothstep(0.4, 0.52, room);
  } else if (v > 7.5 && v < 9.5) {
    // Turtle and ray: slow wide circles just under the surface, flippers and wings rowing.
    float a = t * (v < 8.5 ? 0.075 : 0.11) + ph;
    c += vec3(cos(a), 0.0, sin(a) * 0.45) * iShape.y;
    yaw = atan(-sin(a), cos(a) * 0.45);
    float w = abs(aMat.x);
    if (v < 8.5) {
      float row = sin(t * 1.5 + ph);
      p = mix(p, rotZ(aMat.x * (-0.3 + row * 0.26)) * p, step(0.01, w));
      p.z += w * cos(t * 1.5 + ph) * 0.09 * iShape.x;
    } else p.y += sin(t * 1.7 + ph - w * 1.4) * w * w * 0.3 * iShape.x;
    c.y = max(iPos.y + 0.15, uSeaLevel - (v < 8.5 ? 0.36 : 0.46) + 0.12 * sin(t * 0.23 + ph));
    p *= smoothstep(0.3, 0.5, uSeaLevel - iPos.y);
  } else if (v > 9.5 && v < 10.5) {
    // Dolphin: far out, every now and then a leap, nose up and over.
    float cyc = fract(t / 17.0 + ph), k = cyc * 17.0 / 2.1 - 0.0;       // 0..1 through the leap
    float x = clamp(k, 0.0, 1.0), run = (x - 0.5) * 5.2;
    c += vec3(sin(yaw), 0.0, cos(yaw)) * run;
    c.y = uSeaLevel - 1.1 + 2.9 * (1.0 - (2.0 * x - 1.0) * (2.0 * x - 1.0));
    float pitch = (2.0 * x - 1.0) * 1.05;
    p.y += sin(position.z * 1.8 + 1.4 - x * 4.0) * 0.07 * iShape.x;
    p = rotX(pitch) * p; n = rotX(pitch) * n;
    p *= step(0.0, k) * step(k, 1.0);
  } else if (v > 10.5 && v < 11.5) {
    // Wader: ankle deep in the shallows, walking up the beach with the tide; dips its bill.
    float up = uSeaLevel - iPos.y;
    c.y = uSeaLevel; c.z -= up * iShape.y;
    c.y -= 0.13;
    float dip = smoothstep(0.35, 0.75, sin(t * 0.31 + ph * 3.0)) * aMat.x;
    if (aMat.x > 0.0) {
      vec3 b = vec3(0.0, 0.92, 0.2) * iShape.x;
      p = b + rotX(dip * 2.15 + 0.07 * sin(t * 0.9 + ph) * aMat.x) * (p - b);
      p.z += dip * 0.12 * iShape.x;
    }
    yaw += sin(t * 0.13 + ph) * 0.5;
  } else if (v > 11.5) {
    // Parrot: quick wing beats, round the palms.
    float sp = 0.24, a = t * sp + ph;
    c += vec3(cos(a), 0.0, sin(a) * 0.6) * iShape.y + vec3(0.0, sin(t * 0.7 + ph) * 1.1, 0.0);
    yaw = atan(-sin(a), cos(a) * 0.6);
    float beat = sin(t * 13.0 + ph * 40.0 - abs(aMat.x) * 0.9) * 0.75 + 0.15;
    p = mix(p, rotZ(aMat.x == 0.0 ? 0.0 : sign(aMat.x) * beat * (0.5 + 0.5 * abs(aMat.x))) * p, step(0.001, abs(aMat.x)));
    p = rotZ(-0.3) * p; n = rotZ(-0.3) * n;
    p *= step(0.2, uDay);
  } else {
    // Firefly: drifts, blinks.
    float a = t * 0.23 + ph;
    c += vec3(sin(a * 1.3) * cos(a * 0.4), 0.0, cos(a * 0.9) * sin(a * 0.6 + 1.0)) * iShape.y;
    c.y += 0.4 + 0.3 * sin(t * 0.7 + ph);
    vGlow = aMat.y * smoothstep(0.3, 0.9, sin(t * 1.3 + ph * 7.0)) * (1.0 - smoothstep(0.2, 0.5, uDay));
    p *= step(uDay, 0.5);
  }
  p = rotY(yaw) * p;
  n = rotY(yaw) * n;
  vec3 wp = c + p;
  vWorld = wp;
  vN = n;
  vColor = color * iTint;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

export const lifeFragment = /* glsl */ `
${GLOBALS}
${NOISE}
${SKY}
${FOG}
${LIGHT}
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vColor;
varying float vGlow;
void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 col = sceneryShade(vColor, N, V, vWorld, 1.0, 0.4);
  col += vColor * vGlow * 6.0;
  if (vWorld.y < uSeaLevel) col = underWater(col, vColor, N, vWorld, V, causticCheap(vWorld.xz * 2.2, uTime * 1.1) * 0.8);
  gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
  ${TONE}
}
`;

// ---------------------------------------------------------------------------------------------
// Textured signs (the hut's sign and chalkboard): a picture lit like the rest.

export const signVertex = /* glsl */ `
${GLOBALS}
varying vec3 vWorld;
varying vec3 vN;
varying vec2 vUv;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const signFragment = /* glsl */ `
${GLOBALS}
${NOISE}
${SKY}
${FOG}
${LIGHT}
uniform sampler2D uMap;
varying vec3 vWorld;
varying vec3 vN;
varying vec2 vUv;
void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 albedo = texture(uMap, vUv).rgb;
  albedo = pow(albedo, vec3(2.2));
  vec3 col = sceneryShade(albedo, N, V, vWorld, 1.0, 0.0);
  gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
  ${TONE}
}
`;
