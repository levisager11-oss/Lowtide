// The sand's own light on the plot, baked into a small texture whenever the ground or the sun
// moves: long soft shadows (march towards the low sun over the height grid), contact shading in
// dents (horizon-based occlusion), and where the sand was disturbed (no wind ripples there).
import { GLOBALS, NOISE, PLOT } from "./common";
import { SUN_MARCH } from "./sand";

export const shadeVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

export const shadeFragment = /* glsl */ `
${GLOBALS}
${NOISE}
${PLOT}
${SUN_MARCH}
uniform float uMaxHeight;
uniform int uSteps;
uniform int uAoDirs;
varying vec2 vUv;
void main() {
  vec2 xz = vUv * 2.0 * PLOT_HALF - PLOT_HALF;
  vec4 hb = plotSample(uHeight, xz);
  float h0 = hb.r;
  // Shadow: only as far as the highest sand could still reach.
  float lh = max(length(uSunDir.xz), 1e-3);
  float reach = clamp((uMaxHeight - h0) / max(uSunDir.y / lh, 0.02), 0.0, 2.0 * PLOT_HALF * 1.42);
  float vis = reach < PLOT_CELL ? 1.0 : marchSun(xz, h0 + 0.003, uSteps, reach, true);

  // Ambient occlusion: how much of the sky the neighbourhood hides.
  float occ = 0.0;
  for (int d = 0; d < 8; d++) {
    if (d >= uAoDirs) break;
    float a = 6.2831853 * (float(d) + 0.5) / float(uAoDirs);
    vec2 dir = vec2(cos(a), sin(a));
    float best = 0.0;
    for (int r = 1; r <= 3; r++) {
      float rad = 0.05 * float(r * r);
      float h = plotGround(xz + dir * rad);
      best = max(best, (h - h0) / rad);
    }
    occ += best / sqrt(1.0 + best * best);
  }
  occ /= float(uAoDirs);
  float ao = clamp(1.0 - occ * 1.1, 0.0, 1.0);
  float disturbed = smoothstep(0.002, 0.012, abs(hb.r - hb.g));
  gl_FragColor = vec4(vis, ao, disturbed, 1.0);
}
`;
