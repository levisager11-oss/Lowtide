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
// Instanced kits add (scenery/kit.ts):
//   aVar  float: which variant of the kit this vertex belongs to
//   iPos  vec4: x, y, z, yaw     iShape vec4: width scale, height scale, phase, variant     iTint vec3
import { FOG, GLOBALS, LIGHTS, NOISE, SKY } from "./common";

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

// Soft painterly light for a surface of colour albedo.
//   ao: occlusion 0..1   trans: light through it 0..1
vec3 sceneryShade(vec3 albedo, vec3 N, vec3 V, vec3 wp, float ao, float trans) {
  vec3 L = uSunDir;
  float ndl = dot(N, L);
  float wrap = 0.35 + 0.25 * trans;
  float diff = clamp((ndl + wrap) / (1.0 + wrap), 0.0, 1.0);
  diff *= diff * (3.0 - 2.0 * diff) * 0.6 + 0.4 * diff;   // softer terminator
  diff *= smoothstep(-0.04, 0.06, L.y);
  float aoS = mix(0.55, 1.0, ao);
  vec3 bounce = uBounce * dot(uAmbient, vec3(0.4));
  vec3 sky = mix(bounce, uAmbient, N.y * 0.5 + 0.5);
  vec3 col = albedo * (uSunColor * diff * aoS + sky * (0.35 + 0.65 * ao));
  // Back-lit leaves and petals glow.
  float bl = pow(max(dot(-V, L), 0.0), 3.0) * trans * smoothstep(-0.02, 0.08, L.y);
  col += albedo * uSunColor * (bl * 0.55 + trans * 0.12 * max(-ndl, 0.0));
  // A breath of sky on edges turned away from the eye.
  float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
  col += uHorizon * albedo * rim * 0.25 * ao;
  col += albedo * glowLight(wp, N) * (0.5 + 0.5 * ao);
  return col;
}

// Wet below the tide line, the sea's colour and caustics below the water.
vec3 seaWet(vec3 albedo, vec3 wp) {
  float wet = smoothstep(uSeaLevel + 0.16, uSeaLevel + 0.02, wp.y);
  return albedo * mix(1.0, 0.62, wet);
}
vec3 underWater(vec3 col, vec3 albedo, vec3 wp, vec3 V) {
  float depth = uSeaLevel - wp.y;
  if (depth <= 0.0) return col;
  vec3 L = uSunDir;
  float ca = causticCheap(wp.xz * 2.2, uTime * 1.1);
  col += albedo * uSunColor * max(L.y, 0.15) * ca * smoothstep(0.0, 0.08, depth) * exp(-depth * 1.2) * 1.4;
  // Lighter than physics: reef colours should still sing through the clear water.
  float path = depth * (1.0 / max(L.y, 0.25) + 1.0 / max(V.y, 0.2)) * 0.4;
  vec3 T = exp(-uAbsorb * path);
  vec3 inscatter = uWaterScatter * (uSunColor * 0.14 + uAmbient * 0.6);
  vec3 c = col * T + inscatter * (1.0 - T) * 0.8;
  float l = dot(c, vec3(0.3, 0.5, 0.2));
  return mix(vec3(l), c, 1.15);
}
`;

// ---------------------------------------------------------------------------------------------
// Static scenery (merged per beach) and instanced kits share one vertex shader.

export const sceneryVertex = /* glsl */ `
${GLOBALS}
attribute vec3 color;
attribute vec4 aMat;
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
#ifdef INSTANCED
  if (abs(aVar - iShape.w) > 0.5) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  float c = cos(iPos.w), s = sin(iPos.w);
  p = vec3(p.x * iShape.x, p.y * iShape.y, p.z * iShape.x);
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
uniform vec3 uGlowTint;     // self-glow of tinted parts (night anemones), linear
uniform float uEmissive;    // EMISSIVE: how bright (0 = out)
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vColor;
varying vec4 vMat;
void main() {
  vec3 V = normalize(cameraPosition - vWorld);
#ifdef EMISSIVE
  // Flames and bulbs: their own colour, flickering, with the lit colour when they are out.
  float fl = 0.78 + 0.22 * vnoise2(vec2(uTime * 9.0, dot(floor(vWorld.xz * 3.0), vec2(1.3, 2.7))));
  vec3 N0 = normalize(vN);
  vec3 off = sceneryShade(vColor * 0.55, gl_FrontFacing ? N0 : -N0, V, vWorld, 1.0, 0.3);
  vec3 col = mix(off, vColor * uEmissive * fl, smoothstep(0.0, 0.2, uEmissive));
  gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
#else
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 albedo = seaWet(vColor, vWorld);
  vec3 col = sceneryShade(albedo, N, V, vWorld, vMat.w, vMat.y);
  col += vColor * uGlowTint * vMat.z;
  col = underWater(col, albedo, vWorld, V);
  gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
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
//   variant 0 gull sitting, 1 gull gliding, 2 sailing boat, 3 buoy, 4 butterfly, 5 firefly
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
    float flap = sin(t * 5.0 + ph) * smoothstep(0.6, 1.0, sin(t * 0.35 + ph * 2.0));
    p.y += abs(aMat.x) * flap * 0.35 * iShape.x * abs(p.x) / max(iShape.x, 1e-3);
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
