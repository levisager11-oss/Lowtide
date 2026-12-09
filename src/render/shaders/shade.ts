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
  // (Full float heights here: the half-float smoothed ground would show its steps as contour bands.)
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
    for (int r = 1; r <= 4; r++) {
      float rad = 0.025 * TOY * float(r * r);
      float h = plotGround(xz + dir * rad);
      best = max(best, (h - h0) / rad);
    }
    occ += best / sqrt(1.0 + best * best);
  }
  occ /= float(uAoDirs);
  float ao = clamp(1.0 - occ * 1.25, 0.0, 1.0);
  float disturbed = smoothstep(0.002, 0.012, abs(hb.r - hb.g));
  gl_FragColor = vec4(vis, ao, disturbed, 1.0);
}
`;

// The smoothed ground: a bicubic (Catmull-Rom) reconstruction of the 4 cm height grid at twice its
// resolution, with its exact slope. Clamped to the four nearest cells so walls never overshoot
// into lips and moats never get false trenches: shapes are rounded between the cells and stay
// crisp where they are crisp. Packed sand gets a slightly steeper slope at its edges, so molded
// shapes read as cut. Baked only where the ground changed.
export const smoothFragment = /* glsl */ `
${GLOBALS}
${PLOT}
uniform sampler2D uSurface;
varying vec2 vUv;
float hAt(ivec2 c) { return texelFetch(uHeight, clamp(c, ivec2(0), ivec2(int(PLOT_N) - 1)), 0).r; }
void main() {
  vec2 xz = vUv * 2.0 * PLOT_HALF - PLOT_HALF;
  vec2 c = clamp(plotCell(xz), 0.0, PLOT_N - 1.0);
  vec2 i = floor(c); vec2 f = c - i;
  ivec2 b = ivec2(i);
  // Catmull-Rom weights and their derivatives.
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = -0.5 * f3 + f2 - 0.5 * f;
  vec2 w1 = 1.5 * f3 - 2.5 * f2 + 1.0;
  vec2 w2 = -1.5 * f3 + 2.0 * f2 + 0.5 * f;
  vec2 w3 = 0.5 * f3 - 0.5 * f2;
  // The slope comes from a cubic B-spline instead: a little smoother, so a curved wall made of
  // 4 cm cells shades as one round face instead of a row of flutes.
  vec2 g1 = 1.0 - f;
  vec2 d0 = -0.5 * g1 * g1;
  vec2 d1 = 1.5 * f2 - 2.0 * f;
  vec2 d2 = -1.5 * f2 + f + 0.5;
  vec2 d3 = 0.5 * f2;
  vec2 b0 = g1 * g1 * g1 / 6.0;
  vec2 b1 = (3.0 * f3 - 6.0 * f2 + 4.0) / 6.0;
  vec2 b2 = (-3.0 * f3 + 3.0 * f2 + 3.0 * f + 1.0) / 6.0;
  vec2 b3 = f3 / 6.0;
  float h = 0.0; vec2 g = vec2(0.0);
  float lo = 1e9, hi = -1e9, lo4 = 1e9, hi4 = -1e9;
  for (int y = 0; y < 4; y++) {
    float wy = y == 0 ? w0.y : y == 1 ? w1.y : y == 2 ? w2.y : w3.y;
    float dy = y == 0 ? d0.y : y == 1 ? d1.y : y == 2 ? d2.y : d3.y;
    float by = y == 0 ? b0.y : y == 1 ? b1.y : y == 2 ? b2.y : b3.y;
    for (int x = 0; x < 4; x++) {
      float wx = x == 0 ? w0.x : x == 1 ? w1.x : x == 2 ? w2.x : w3.x;
      float dx = x == 0 ? d0.x : x == 1 ? d1.x : x == 2 ? d2.x : d3.x;
      float bx = x == 0 ? b0.x : x == 1 ? b1.x : x == 2 ? b2.x : b3.x;
      float v = hAt(b + ivec2(x - 1, y - 1));
      h += wx * wy * v;
      g += vec2(dx * by, bx * dy) * v;
      if (x > 0 && x < 3 && y > 0 && y < 3) { lo = min(lo, v); hi = max(hi, v); }
      lo4 = min(lo4, v); hi4 = max(hi4, v);
    }
  }
  g /= PLOT_CELL;
  float hc = clamp(h, lo, hi);
  if (hc != h) {
    // Where the curve would overshoot, flatten it out.
    h = hc;
  }
  // Packed sand: a touch steeper slopes (crisper molds); loose sand stays soft.
  float pack = texture(uSurface, vUv).a;
  float gl = length(g);
  g *= 1.0 + pack * 0.35 * smoothstep(0.4, 2.0, gl);
  // Cut sand (molded, patted, wall-brushed): keep the plateaus flat and put the whole change between
  // two cells into a narrow band at the cells' boundary, so a stamped tower has upright faces and
  // block-shaped merlons with crisp top edges. Only for steps (flat on both sides: the 4x4 range is
  // about the 2x2 one), not for packed ramps, and blended by the packing. The band follows the
  // bicubic's contour, so round towers stay round in plan. The plot's mesh snaps its vertices onto
  // that contour (sand.ts plotVertex), and the slope here matches: zero on the plateaus.
  float range = hi - lo;
  float stepK = smoothstep(0.03, 0.07, range) * smoothstep(2.0, 1.3, (hi4 - lo4) / max(range, 1e-4))
              * smoothstep(0.3, 0.7, pack);
  if (stepK > 0.0) {
    float t = clamp((h - lo) / max(range, 1e-5), 0.0, 1.0);
    // How far inside the step's contour this point is (cells): by the bicubic, which turns with
    // every cell (a round tower pressed into 4 cm cells is a polygon with flat sides) ...
    float dN = (t - 0.5) / 1.25;
    float dF = dN, kW = 0.0;
    vec2 dirW = vec2(0.0);
    // ... and, for tall faces, by a wider look: which of the cells around stand above the middle of
    // the step, weighted by a bell two cells wide. Its contour runs straight through the stairs of
    // a slanted wall and round through those of a tower. Only where the sand on both sides is wide
    // enough for that (a thin wall, a merlon or a corner would shrink): the weighted cells then lie
    // to one side, as far off as a straight edge puts them.
    float tall = smoothstep(0.15, 0.26, range);
    if (tall > 0.0) {
      const float S2 = 1.0;   // the bell's variance (cells^2)
      float mid = lo + 0.5 * range;
      float sw = 0.0, W = 0.0; vec2 M = vec2(0.0), Mo = vec2(0.0);
      for (int y = -2; y <= 3; y++) {
        for (int x = -2; x <= 3; x++) {
          vec2 o = vec2(float(x), float(y)) - f;
          float w = exp(-dot(o, o) / (2.0 * S2));
          float ind = step(mid, hAt(b + ivec2(x, y)));
          sw += w; W += w * ind; M += w * ind * o; Mo += w * o;
        }
      }
      W /= sw; M = (M - W * Mo) / sw;
      float m = length(M);
      float straight = m / (0.399 * sqrt(S2) * pow(max(4.0 * W * (1.0 - W), 1e-3), 0.7));
      kW = tall * smoothstep(0.74, 0.9, straight);
      if (kW > 0.0) {
        float dW = (W - 0.5) * S2 / max(m, 1e-4);
        // (No further from the bicubic's contour than the cells that hold the step reach.)
        dF = dN + clamp(dW - dN, -0.3, 0.3) * kW;
        dirW = M / max(m, 1e-5);
      }
    }
    float HW = mix(0.16, 0.25, kW);
    float u = clamp(dF / (2.0 * HW) + 0.5, 0.0, 1.0);
    float ts = u * u * (3.0 - 2.0 * u);
    float dts = 6.0 * u * (1.0 - u) / 0.4;
    h = mix(h, lo + range * ts, stepK);
    vec2 gs = g * dts;
    if (kW > 0.0 && dot(g, g) > 1e-10) gs = normalize(mix(normalize(g), dirW, kW)) * length(gs);
    g = mix(g, gs, stepK);
  }
  float base = plotSample(uHeight, xz).g;
  gl_FragColor = vec4(h, g, h - base);
}
`;
