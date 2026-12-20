// The Desert Delta's river outside the plot: a ribbon of running water along its valley from far
// inland to the plot's left side, where the simulation's own water takes over (it lets the river
// in at the same level). Drawn like the sea: see-through, premultiplied, hazed with distance.
import * as THREE from "three";
import { HALF } from "../core/constants";
import { riverLine, riverSurface } from "../core/beachProfile";
import { GLOBALS, NOISE, SKY, FOG } from "./shaders/common";
import type { Shared } from "./uniforms";

/** Half the width of the water (m): where the valley's banks rise above it (see bankRise). */
const HALF_W = 0.74;
/** Samples along (m apart) and across. */
const STEP = 0.3;
const ACROSS = 6;
/** How far inland it is drawn (the beach around the plot ends there). */
const FAR_X = -66;

const vertex = /* glsl */ `
attribute vec2 river;
varying vec3 vWorld;
varying vec2 vRiver;
void main() {
  vRiver = river;
  vWorld = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}
`;

const fragment = /* glsl */ `
${GLOBALS}
${NOISE}
${SKY}
${FOG}
varying vec3 vWorld;
varying vec2 vRiver;
void main() {
  vec3 toCam = cameraPosition - vWorld;
  vec3 V = normalize(toCam);
  float fw = length(fwidth(vWorld.xz));
  // Ripples that run downstream, faster in the middle than by the banks.
  float flow = 1.0 - 0.6 * vRiver.x * vRiver.x;
  vec2 q = vec2(vRiver.y * 1.6 - uTime * 0.9 * flow, vRiver.x * 1.2);
  vec3 n1 = vnoise2d(q);
  vec3 n2 = vnoise2d(q * 2.6 + vec2(5.1, 1.7) - vec2(uTime * 0.7, 0.0));
  float detail = 1.0 - smoothstep(0.08, 0.5, fw);
  vec2 g = n1.yz * 0.07 + n2.yz * 0.05 * detail;
  vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
  float cosV = max(dot(N, V), 0.0);
  float fres = 0.03 + 0.97 * pow(1.0 - cosV, 5.0);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y) + 0.02;
  vec3 sky = skyBase(normalize(R));
  // A shallow, sandy river: its bed shows through, tinted by the silt it carries.
  vec3 lit = uAmbient * 0.55 + uSunColor * max(uSunDir.y, 0.0) * 0.55;
  vec3 body = mix(uWaterMid, uSiltColor, 0.55) * lit;
  vec3 col = mix(body, sky, fres * 0.8);
  float spec = pow(max(dot(normalize(R), uSunDir), 0.0), 140.0);
  col += uSunColor * spec * 1.6;
  // Streaks of foam where it runs over stones, more towards the banks.
  float streak = smoothstep(0.62, 0.86, n2.x) * (0.15 + 0.35 * smoothstep(0.35, 0.95, abs(vRiver.x)));
  col = mix(col, uFoamColor * lit * 1.4, streak);
  float a = (1.0 - smoothstep(0.82, 1.0, abs(vRiver.x))) * (0.78 + 0.2 * fres);
  vec3 fcol;
  float fo = fogAmount(vWorld, fcol);
  col = mix(col, fcol, fo);
  gl_FragColor = vec4(col * a, a);
  #include <colorspace_fragment>
}
`;

export interface River {
  mesh: THREE.Mesh;
  /** Show (and build once) the river on the delta; hide it elsewhere. */
  setBeach(on: boolean): void;
  dispose(): void;
}

function ribbon(): THREE.BufferGeometry {
  const line = riverLine();
  // Resample the centre line evenly, from far inland to the plot's side.
  const pts: { x: number; z: number; s: number }[] = [];
  let next = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i], b = line[i + 1];
    if (b.x < FAR_X) continue;
    while (next <= b.s) {
      if (next >= a.s) {
        const f = (next - a.s) / Math.max(1e-6, b.s - a.s);
        const x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f;
        if (x >= FAR_X) pts.push({ x, z, s: next });
        if (x > -HALF) break;
      }
      next += STEP;
    }
    if (pts.length && pts[pts.length - 1].x > -HALF) break;
  }
  // End exactly at the plot's side.
  const last = pts[pts.length - 1];
  if (last && last.x > -HALF && pts.length > 1) {
    const prev = pts[pts.length - 2];
    const f = (-HALF - prev.x) / (last.x - prev.x);
    pts[pts.length - 1] = { x: -HALF, z: prev.z + (last.z - prev.z) * f, s: prev.s + (last.s - prev.s) * f };
  }
  const n = pts.length;
  const pos = new Float32Array(n * ACROSS * 3);
  const rv = new Float32Array(n * ACROSS * 2);
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let tx = b.x - a.x, tz = b.z - a.z;
    const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    // Across the stream; at the plot's side the last row runs along the side itself.
    let nx = -tz, nz = tx;
    if (i === n - 1) { nx = 0; nz = Math.sign(nz) || 1; }
    const y = riverSurface(p.s) + 0.003;
    for (let k = 0; k < ACROSS; k++) {
      const u = -1 + (2 * k) / (ACROSS - 1);
      const o = (i * ACROSS + k);
      pos[o * 3] = p.x + nx * u * HALF_W;
      pos[o * 3 + 1] = y;
      pos[o * 3 + 2] = p.z + nz * u * HALF_W;
      rv[o * 2] = u;
      rv[o * 2 + 1] = p.s;
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < ACROSS - 1; k++) {
    const a = i * ACROSS + k, b = a + 1, c = a + ACROSS, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("river", new THREE.BufferAttribute(rv, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export function createRiver(u: Shared): River {
  const mat = new THREE.ShaderMaterial({
    vertexShader: vertex, fragmentShader: fragment, uniforms: u,
    transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  mesh.name = "river";
  mesh.renderOrder = 2;
  mesh.visible = false;
  mesh.matrixAutoUpdate = false;
  let built = false;
  return {
    mesh,
    setBeach(on) {
      if (on && !built) { mesh.geometry.dispose(); mesh.geometry = ribbon(); built = true; }
      mesh.visible = on;
    },
    dispose() { mesh.geometry.dispose(); mat.dispose(); },
  };
}
