// Simple lit materials for the scenery (headlands, rocks, palms, the volcano) and dune grass:
// vertex colours, sun and sky light from the shared uniforms, and the same haze as everything else.
import { FOG, GLOBALS, NOISE, SKY } from "./common";

const TONE = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

export const litVertex = /* glsl */ `
${GLOBALS}
attribute vec3 color;
uniform float uSway;
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vColor;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  // Optional sway in the wind for things that grow (palm fronds): more the higher above the origin.
  if (uSway > 0.0) {
    float hgt = max(position.y - 2.0, 0.0);
    vec2 w = uWind * 0.04 + vec2(sin(uTime * 1.3 + wp.x * 0.2), cos(uTime * 1.1 + wp.z * 0.2)) * 0.04;
    wp.xz += w * hgt * hgt * 0.08 * uSway;
  }
  vWorld = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vColor = color;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const litFragment = /* glsl */ `
${GLOBALS}
${NOISE}
${SKY}
${FOG}
uniform vec3 uEmissive;
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vColor;
void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 L = uSunDir;
  float ndl = max(dot(N, L), 0.0);
  vec3 amb = mix(uBounce * dot(uAmbient, vec3(0.4)), uAmbient, N.y * 0.5 + 0.5);
  vec3 col = vColor * (uSunColor * ndl + amb) + uEmissive * vColor;
  gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
  ${TONE}
}
`;

export const grassVertex = /* glsl */ `
${GLOBALS}
attribute vec3 iPos;
attribute vec4 iParams;   // facing angle, height, width, phase
attribute float iTint;
varying vec3 vWorld;
varying vec3 vN;
varying float vT;
varying float vTint;
void main() {
  float t = position.y;
  float ang = iParams.x, hgt = iParams.y, wid = iParams.z, ph = iParams.w;
  vec2 fwd = vec2(cos(ang), sin(ang));
  vec2 side = vec2(-fwd.y, fwd.x);
  float ws = length(uWind);
  vec2 wd = uWind / max(ws, 1e-3);
  // Gusts roll across the dunes; each blade answers a little differently.
  float gust = sin(uTime * 1.6 - dot(iPos.xz, wd) * 0.35 + ph) * 0.5 + sin(uTime * 3.3 + ph * 2.0 + iPos.x * 0.8) * 0.22;
  float bend = 0.12 + ws * 0.045 + gust * (0.08 + ws * 0.035);
  vec2 lean = fwd * 0.3 + wd * bend;
  float tt = t * t;
  vec3 p = iPos;
  p.xz += side * position.x * wid * (1.0 - t * 0.9) + lean * hgt * tt;
  p.y += hgt * t * (1.0 - 0.3 * tt * min(length(lean), 1.0));
  vec3 tangent = normalize(vec3(lean.x * 2.0 * t, 1.0, lean.y * 2.0 * t));
  vN = normalize(cross(vec3(side.x, 0.0, side.y), tangent));
  vWorld = p;
  vT = t;
  vTint = iTint;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const grassFragment = /* glsl */ `
${GLOBALS}
${NOISE}
${SKY}
${FOG}
uniform vec3 uGrassBase;
uniform vec3 uGrassTip;
varying vec3 vWorld;
varying vec3 vN;
varying float vT;
varying float vTint;
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vWorld);
  if (dot(N, V) < 0.0) N = -N;
  vec3 L = uSunDir;
  vec3 albedo = mix(uGrassBase, uGrassTip, smoothstep(0.1, 0.95, vT)) * (0.8 + 0.4 * vTint);
  float ndl = abs(dot(N, L)) * 0.7 + 0.3 * max(dot(N, L), 0.0);
  // Back-lit blades glow: the low sun shines through them.
  float trans = pow(max(dot(-V, L), 0.0), 4.0) * vT;
  vec3 amb = mix(uBounce * dot(uAmbient, vec3(0.4)), uAmbient, 0.7) * (0.35 + 0.65 * vT);
  vec3 col = albedo * (uSunColor * ndl * 0.85 + amb) + uGrassTip * uSunColor * trans * 0.6;
  gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
  ${TONE}
}
`;
