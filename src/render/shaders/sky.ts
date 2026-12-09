// The sky dome: gradient and haze (skyBase), soft clouds, the sun or moon disc, and stars.
import { GLOBALS, NOISE, SKY } from "./common";

export const skyVertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
  gl_Position.z = gl_Position.w * 0.99999;   // always at the back
}
`;

/** The cumulus banks on the horizon (medium and high): drawn by the dome, mirrored by the sea. */
export const CUMULUS = /* glsl */ `
#if QUALITY > 0
// Cumulus far out on the horizon (medium and high): towers of cloud standing on a flat, hazy base
// a little above the sea line, in clusters round the horizon, with lumpy, sunlit tops, shaded
// sides away from the sun and bright rims when the sun is behind them. A flat cloud layer can't
// show them (seen from the beach, distant cumulus are as tall as they are wide), so they are
// drawn as a band of shapes around the horizon. A few degrees tall at most, and kept clear of the
// sun's own direction so a low sun still sets into a clear sky.
vec4 horizonCumulus(vec3 d) {
  if (d.y > 0.12 || d.y < 0.0 || uCloudCover <= 0.001) return vec4(0.0);
  vec2 c = normalize(d.xz + 1e-5);                       // direction round the horizon
  vec2 sc = normalize(uSunDir.xz + 1e-5);
  float toSun = dot(c, sc);
  // Clusters: where along the horizon the towers stand, more of them on cloudy beaches.
  float cl = vnoise2(c * 3.2 + 7.0) * 0.7 + vnoise2(c * 7.5 + 1.0) * 0.3;
  cl -= 0.45 * pow(max(toSun, 0.0), 30.0) * smoothstep(0.35, 0.05, uSunDir.y);
  float thr = 0.9 - uCloudCover * 1.2;
  float cluster = smoothstep(thr, thr + 0.22, cl);
  if (cluster <= 0.0) return vec4(0.0);
  // Towers within a cluster, and the cauliflower lumps of their outline.
  float tower = vnoise2(c * 22.0 + 3.0);
  float base = 0.007;
  float top = (0.02 + 0.06 * uCloudCover) * cluster * (0.45 + 0.75 * tower);
  float lump = vnoise3(vec3(c * 70.0, (d.y - base) * 420.0));
  float h = d.y - base;
  float edge = top * (0.78 + 0.4 * lump);
  float cov = smoothstep(edge, edge - 0.0035, h) * smoothstep(-0.006, 0.002, h);
  if (cov <= 0.002) return vec4(0.0);
  // Light: flat dark bases, bright tops; the side towards a low sun lit, the far side shaded.
  float up = clamp(h / max(top, 1e-4), 0.0, 1.0);
  float low = 1.0 - smoothstep(0.05, 0.5, uSunDir.y);
  float lit = 0.28 + 0.6 * smoothstep(0.0, 0.85, up) + (lump - 0.5) * 0.35 + toSun * low * 0.25;
  vec3 col = mix(uCloudShade, uCloudLit, clamp(lit, 0.0, 1.0));
  // Sun behind them: a bright rim along their outline.
  float sd = max(dot(d, uSunDir), 0.0);
  col += uGlow * pow(sd, 5.0) * smoothstep(edge - 0.004, edge, h) * 1.6;
  // They are far away: a good part of the horizon's haze lies in front of them, most at the base.
  col = mix(col, skyBase(d), 0.18 + 0.32 * (1.0 - up));
  return vec4(col, cov * 0.95);
}
#endif
`;

export const skyFragment = /* glsl */ `
${GLOBALS}
${NOISE}
${SKY}
uniform vec3 uDiscColor;
varying vec3 vDir;

// The clouds as the dome draws them: the same cloud field as skyClouds (so the sea's reflections
// match), but seen with true perspective, so towards the horizon they crowd together into long,
// flat, distant sheets instead of fading away. That low band is the only sky the camera ever sees.
vec4 domeClouds(vec3 d, int oct) {
  if (d.y <= 0.0 || uCloudCover <= 0.001) return vec4(0.0);
  float far = 1.0 - smoothstep(0.0, 0.32, d.y);         // 1 at the horizon .. 0 high up
  vec2 p = d.xz / (d.y + 0.035) * 0.42;
  p.x *= mix(0.6, 1.0, uCloudSharp);
  p += uWind * uTime * 0.0012;
  // Fewer octaves where the clouds crowd together near the horizon: their detail is far below a
  // pixel there and would only shimmer.
  int o = oct - int(far * far * 2.5);
  vec2 w = vec2(vnoise2(p * 1.3 + 4.0), vnoise2(p * 1.3 + 9.0)) - 0.5;
  vec2 q = p + w * 0.55;
  float big = vnoise2(q * 0.55 + 2.0);                 // where the clouds gather
  float n = fbm2(q * 1.6, o) * 0.75 + big * 0.45;
  float th = 1.02 - uCloudCover * 0.62 - far * 0.06;
  float soft = mix(0.14, 0.05, uCloudSharp) * (1.0 + far * 1.2);
  float cov = smoothstep(th, th + soft, n);
  if (cov <= 0.002) return vec4(0.0);
  // Light: brighter where the cloud thins towards the sun, darker in its thick heart and base.
  vec2 qs = q + normalize(uSunDir.xz + 1e-4) * 0.12;
  float n2 = fbm2(qs * 1.6, max(o - 1, 2)) * 0.75 + vnoise2(qs * 0.55 + 2.0) * 0.45;
  float thick = smoothstep(th, th + 0.35, n);
  float lit = clamp(0.62 + (n - n2) * 3.5 - thick * 0.3, 0.0, 1.0);
  // A low sun lights the clouds from the side: the lit colour reaches further across them.
  float low = 1.0 - smoothstep(0.05, 0.5, uSunDir.y);
  lit = mix(lit, sqrt(lit), low * 0.5);
  vec3 col = mix(uCloudShade, uCloudLit, lit);
  float sd = max(dot(d, uSunDir), 0.0);
  col += uGlow * (pow(sd, 6.0) * 0.6 + pow(sd, 40.0) * 1.4) * (1.0 - thick * 0.75);   // silver linings
  // Distant sheets take on the horizon's haze and lose contrast.
  col = mix(col, skyBase(normalize(vec3(d.x, d.y * 0.5, d.z))), far * far * 0.5);
  // A fringe straight overhead thins out, and nothing right at the horizon line (it would alias).
  float fade = smoothstep(0.004, 0.03, d.y) * mix(0.55, 1.0, smoothstep(0.75, 0.25, d.y));
  return vec4(col, cov * fade);
}

${CUMULUS}

void main() {
  vec3 d = normalize(vDir);
  vec3 col = skyBase(d);

  // Stars (night only), dimmed near the horizon haze.
  if (uStars > 0.0) col += vec3(0.85, 0.9, 1.0) * skyStars(d) * uStars * 1.6;

  // The sun or the moon.
  float sd = dot(d, uSunDir);
  float disc = smoothstep(uDiscCos - 0.00035, uDiscCos + 0.00008, sd);
  if (uNight > 0.5) {
    // The moon: a pale disc with faint seas, and a soft halo.
    vec3 t1 = normalize(cross(uSunDir, vec3(0.0, 1.0, 0.0)));
    vec3 t2 = cross(t1, uSunDir);
    vec2 mp = vec2(dot(d, t1), dot(d, t2)) / sqrt(max(1e-6, 1.0 - uDiscCos * uDiscCos));
    float mare = vnoise2(mp * 3.0 + 2.0) * 0.6 + vnoise2(mp * 7.0) * 0.4;
    col += uDiscColor * disc * (0.75 + 0.25 * smoothstep(0.35, 0.65, mare));
    col += uDiscColor * 0.03 * pow(max(sd, 0.0), 900.0);
  } else {
    col += uDiscColor * disc;
  }

  // Clouds in front of everything else: the far cumulus on the horizon, then the cloud layer.
#if QUALITY > 0
  vec4 hc = horizonCumulus(d);
  col = mix(col, hc.rgb, hc.a);
#endif
#if QUALITY == 0
  vec4 cl = domeClouds(d, 3);
#elif QUALITY == 1
  vec4 cl = domeClouds(d, 4);
#else
  vec4 cl = domeClouds(d, 5);
#endif
  col = mix(col, cl.rgb, cl.a);

  gl_FragColor = vec4(max(col, 0.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // A little dither against banding in the smooth gradients.
  gl_FragColor.rgb += (hash12(gl_FragCoord.xy + fract(uTime) * 37.0) - 0.5) / 255.0;
}
`;
