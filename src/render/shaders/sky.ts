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

export const skyFragment = /* glsl */ `
${GLOBALS}
${NOISE}
${SKY}
uniform vec3 uDiscColor;
varying vec3 vDir;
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

  // Clouds in front of everything else.
#if QUALITY == 0
  vec4 cl = skyClouds(d, 3);
#else
  vec4 cl = skyClouds(d, 5);
#endif
  col = mix(col, cl.rgb, cl.a);

  gl_FragColor = vec4(max(col, 0.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // A little dither against banding in the smooth gradients.
  gl_FragColor.rgb += (hash12(gl_FragCoord.xy + fract(uTime) * 37.0) - 0.5) / 255.0;
}
`;
