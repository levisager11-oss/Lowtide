// A pooled GPU particle system. Each particle is one instance of a camera-facing quad; its whole
// flight is worked out in the vertex shader from where and when it started (with gravity, drag
// and wind), so the CPU only writes a few numbers when a particle is born. The point where a
// falling particle meets the sand is found on the CPU at birth, so grains land on the real ground.
import * as THREE from "three";

/** What a particle is: decides its shape, its light and how it moves. */
export const PType = { Grain: 0, Dust: 1, Drop: 2, Clump: 3, Sparkle: 4, Mote: 5, Gull: 6, Steam: 7, Wisp: 8, Silt: 9 } as const;
export type PType = (typeof PType)[keyof typeof PType];

export interface Spawn {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** Constant acceleration (gravity plus wind), m/s². */
  ax?: number; ay?: number; az?: number;
  /** Air drag (1/s). */
  drag?: number;
  life: number;
  r: number; g: number; b: number; a?: number;
  /** Size at birth and at death (m, the half-width of the quad). */
  size: number; size1?: number;
  type: PType;
  /** Stop where it meets the ground (or water), stay a moment, then go. */
  land?: number;
  spin?: number;
  /** Stretch along the direction of travel (droplets, wisps). */
  stretch?: number;
  /** Born this long ago (spreads particles of one frame along their path: no clumping). */
  ago?: number;
}

const VERT = /* glsl */ `
attribute vec4 aStart;   // x y z birth
attribute vec4 aVel;     // vx vy vz life
attribute vec4 aAcc;     // ax ay az drag
attribute vec4 aColor;   // r g b a
attribute vec4 aParam;   // size0 size1 type landT
attribute vec4 aMore;    // spin seed stretch linger
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
varying vec2 vUv;
varying vec4 vColor;
varying float vType;
varying float vSeed;
varying float vAge;
#include <fog_pars_vertex>

vec3 flight(float t, out vec3 vel) {
  float k = max(aAcc.w, 0.001);
  float e = exp(-k * t);
  vec3 term = aAcc.xyz / k;
  vel = (aVel.xyz - term) * e + term;
  return aStart.xyz + (aVel.xyz - term) * (1.0 - e) / k + term * t;
}

void main() {
  float age = uTime - aStart.w;
  float life = aVel.w;
  vType = aParam.z;
  vSeed = aMore.y;
  vAge = age;
  vUv = position.xy;
  if (age < 0.0 || age > life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float landT = aParam.w;
  float t = min(age, landT);
  vec3 vel;
  vec3 p;
  if (vType == 6.0) {
    // A gull wheeling in a circle: aVel.x radius, aVel.y angular speed.
    float a = aVel.y * age + aMore.y * 6.2831;
    p = aStart.xyz + vec3(cos(a) * aVel.x, sin(age * 0.4 + aMore.y * 9.0) * 0.6, sin(a) * aVel.x);
    vel = vec3(-sin(a), 0.0, cos(a)) * sign(aVel.y);
  } else {
    p = flight(t, vel);
    if (age > landT) vel = vec3(0.0);
  }
  float u = age / life;
  if (vType == 7.0) {
    // Steam curls as it rises.
    p.x += sin(age * 1.3 + aMore.y * 6.0) * 0.06 * age;
    p.z += cos(age * 1.1 + aMore.y * 4.0) * 0.05 * age;
  }
  if (vType == 5.0) {
    p += vec3(sin(age * 0.7 + aMore.y * 20.0), sin(age * 0.9 + aMore.y * 13.0) * 0.5, cos(age * 0.6 + aMore.y * 7.0)) * 0.12;
  }
  float size = mix(aParam.x, aParam.y, u);
  // Steam puffs grow a lot: keep each one's lower edge above the ground it rose from.
  if (vType == 7.0) p.y += size * 0.7;
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  vec2 c = position.xy * size;
  float stretch = aMore.z;
  vec3 vv = (modelViewMatrix * vec4(vel, 0.0)).xyz;
  float l = length(vv.xy);
  if (stretch > 0.0 && l > 0.001) {
    vec2 d = vv.xy / l;
    float s = 1.0 + stretch * l;
    c = d * position.y * size * s + vec2(d.y, -d.x) * position.x * size;
  } else if (vType == 6.0) {
    // Gulls are seen from the side: keep them level, facing where they fly.
    float dir = vv.x < 0.0 ? -1.0 : 1.0;
    c = vec2(position.x * dir, position.y) * size;
  } else {
    float r = aMore.x * age + aMore.y * 6.28;
    float cs = cos(r), sn = sin(r);
    c = vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs);
  }
  // Stirred-up sand lies along the bottom: a flat cloud, wider than it is tall.
  if (vType == 9.0) c.y *= 0.5;
  mvPosition.xy += c;
  gl_Position = projectionMatrix * mvPosition;

  // Light: the sky all round, the low sun from its side.
  vec3 light = uSkyColor * 0.7 + uSunColor * (0.55 + 0.45 * clamp(uSunDir.y * 2.0, 0.0, 1.0));
  if (vType == 4.0 || vType == 5.0) light = vec3(1.0);
  // Dust and spray catch the sun: a little extra glow on the lit side, so a puff reads against the sand.
  if (vType == 1.0) light += uSunColor * 0.32 * clamp(uSunDir.y * 2.0 + 0.3, 0.0, 1.0);
  // Drops are bright beads, never grey, even in shade.
  if (vType == 2.0) light = max(light, vec3(0.85));
  // Steam is never quite dark: the hot vent under it lights it warmly from below.
  if (vType == 7.0) light = max(light, vec3(0.62, 0.48, 0.4));
  float alpha = aColor.a;
  // Fade in quickly, fade out at the end; landed bits fade while they sink in.
  alpha *= smoothstep(0.0, 0.06, u);
  float linger = aMore.w;
  if (age > landT) alpha *= 1.0 - smoothstep(0.0, linger, age - landT);
  else alpha *= 1.0 - smoothstep(0.7, 1.0, u);
  vColor = vec4(aColor.rgb * light, alpha);
  #include <fog_vertex>
}
`;

const FRAG = /* glsl */ `
varying vec2 vUv;
varying vec4 vColor;
varying float vType;
varying float vSeed;
varying float vAge;
#include <fog_pars_fragment>

void main() {
  vec2 p = vUv;
  float r = length(p);
  float a = 0.0;
  vec3 col = vColor.rgb;
  if (vType == 0.0) {
    // A grain: a small solid dot, lit from above.
    a = 1.0 - smoothstep(0.72, 1.0, r);
    col *= 0.72 + 0.5 * (p.y * 0.5 + 0.5);
  } else if (vType == 3.0) {
    // A clump: lumpy outline, shaded like a little rock.
    float ang = atan(p.y, p.x);
    float edge = 0.78 + 0.14 * sin(ang * 5.0 + vSeed * 30.0) + 0.08 * sin(ang * 11.0 + vSeed * 17.0);
    a = 1.0 - smoothstep(edge - 0.08, edge, r);
    // Chunky: a dark underside, a lit top and a small bright speck, like a lump of wet sand.
    float lit = clamp(0.5 + p.y * 0.7 - p.x * 0.25, 0.0, 1.0);
    col *= 0.55 + 0.6 * lit;
    col += vec3(0.12) * exp(-dot(p - vec2(-0.25, 0.4), p - vec2(-0.25, 0.4)) * 14.0);
    col *= 1.0 - 0.35 * smoothstep(edge - 0.3, edge, r) * (1.0 - lit);
  } else if (vType == 1.0 || vType == 7.0 || vType == 9.0) {
    // Dust and steam: soft round puffs.
    a = exp(-r * r * 3.0) * (1.0 - smoothstep(0.85, 1.0, r));
  } else if (vType == 2.0) {
    // A droplet: clear with a bright rim and a glint.
    a = 1.0 - smoothstep(0.7, 1.0, r);
    float hl = exp(-dot(p - vec2(-0.3, 0.35), p - vec2(-0.3, 0.35)) * 18.0);
    col = mix(col, vec3(1.0), 0.35) * (0.8 + 0.45 * smoothstep(0.4, 0.9, r)) + vec3(hl) * 1.8;
    a *= 0.7 + 0.3 * smoothstep(0.3, 0.9, r) + hl;
  } else if (vType == 4.0) {
    // A sparkle: four rays and a hot core, twinkling.
    float ray = max(exp(-abs(p.x) * 14.0) * exp(-abs(p.y) * 2.4), exp(-abs(p.y) * 14.0) * exp(-abs(p.x) * 2.4));
    a = ray + exp(-r * r * 10.0) * 0.8;
    a *= 0.65 + 0.35 * sin(vAge * 22.0 + vSeed * 40.0);
  } else if (vType == 5.0) {
    a = exp(-r * r * 5.0) * (1.0 - smoothstep(0.6, 1.0, r));
  } else if (vType == 6.0) {
    // A gull far off: a flat dark "m", wings beating now and then.
    float flap = sin(vAge * 7.0 + vSeed * 20.0) * step(0.4, fract(vAge * 0.13 + vSeed));
    float wy = abs(p.x) * (0.35 + 0.35 * flap) - 0.12 * (1.0 - abs(p.x)) * (abs(p.x) > 0.5 ? 1.0 : 0.0);
    float d = abs(p.y - wy + 0.1);
    a = (1.0 - smoothstep(0.05, 0.11, d * (1.0 + abs(p.x)))) * (1.0 - smoothstep(0.85, 1.0, abs(p.x)));
  } else if (vType == 8.0) {
    // A wisp of blown sand: a soft streak.
    a = exp(-p.x * p.x * 6.0) * (1.0 - smoothstep(0.3, 1.0, abs(p.y)));
  }
  a *= vColor.a;
  if (a < 0.003) discard;
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export class ParticlePool {
  readonly mesh: THREE.Mesh;
  readonly cap: number;
  private next = 0;
  private written = 0;
  private first = -1;
  private attrs: THREE.InstancedBufferAttribute[];
  private start: Float32Array;
  private vel: Float32Array;
  private acc: Float32Array;
  private col: Float32Array;
  private par: Float32Array;
  private more: Float32Array;
  readonly uniforms: { [k: string]: THREE.IUniform };

  constructor(cap: number, additive: boolean, shared: { [k: string]: THREE.IUniform }) {
    this.cap = cap;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const mk = () => new Float32Array(cap * 4);
    this.start = mk(); this.vel = mk(); this.acc = mk(); this.col = mk(); this.par = mk(); this.more = mk();
    // Every slot starts dead (born long ago with no life).
    for (let i = 0; i < cap; i++) this.start[i * 4 + 3] = -1e6;
    const names = ["aStart", "aVel", "aAcc", "aColor", "aParam", "aMore"];
    const arrs = [this.start, this.vel, this.acc, this.col, this.par, this.more];
    this.attrs = arrs.map((a, i) => {
      const at = new THREE.InstancedBufferAttribute(a, 4);
      at.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(names[i], at);
      return at;
    });
    g.instanceCount = cap;
    this.uniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...shared };
    const m = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms,
      transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 11 : 10;
    this.mesh.name = additive ? "fx:glow" : "fx:particles";
  }

  spawn(s: Spawn, now: number, landT: number): void {
    const i = this.next;
    this.next = (this.next + 1) % this.cap;
    if (this.first < 0) this.first = i;
    this.written++;
    const o = i * 4;
    this.start[o] = s.x; this.start[o + 1] = s.y; this.start[o + 2] = s.z; this.start[o + 3] = now;
    this.vel[o] = s.vx; this.vel[o + 1] = s.vy; this.vel[o + 2] = s.vz; this.vel[o + 3] = s.life;
    this.acc[o] = s.ax ?? 0; this.acc[o + 1] = s.ay ?? -9.8; this.acc[o + 2] = s.az ?? 0; this.acc[o + 3] = s.drag ?? 0.2;
    this.col[o] = s.r; this.col[o + 1] = s.g; this.col[o + 2] = s.b; this.col[o + 3] = s.a ?? 1;
    this.par[o] = s.size; this.par[o + 1] = s.size1 ?? s.size; this.par[o + 2] = s.type; this.par[o + 3] = landT;
    this.more[o] = s.spin ?? 0; this.more[o + 1] = Math.random(); this.more[o + 2] = s.stretch ?? 0; this.more[o + 3] = s.land ?? 0.3;
  }

  /** Send the newly written slots to the GPU. */
  flush(): void {
    if (this.written === 0) return;
    const n = Math.min(this.written, this.cap);
    const a = this.first;
    for (const at of this.attrs) {
      at.clearUpdateRanges();
      if (a + n <= this.cap) at.addUpdateRange(a * 4, n * 4);
      else { at.addUpdateRange(a * 4, (this.cap - a) * 4); at.addUpdateRange(0, (a + n - this.cap) * 4); }
      at.needsUpdate = true;
    }
    this.written = 0;
    this.first = -1;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** Where along its flight a particle meets a surface y = floor(x, z), or Infinity. */
export function landingTime(s: Spawn, floor: (x: number, z: number) => number): number {
  const k = Math.max(s.drag ?? 0.2, 0.001);
  const ax = s.ax ?? 0, ay = s.ay ?? -9.8, az = s.az ?? 0;
  const at = (t: number, out: number[]) => {
    const e = (1 - Math.exp(-k * t)) / k;
    out[0] = s.x + (s.vx - ax / k) * e + (ax / k) * t;
    out[1] = s.y + (s.vy - ay / k) * e + (ay / k) * t;
    out[2] = s.z + (s.vz - az / k) * e + (az / k) * t;
  };
  const p = [0, 0, 0];
  let fl = floor(s.x, s.z);
  if (s.y <= fl) return 0;
  let tl = Infinity;
  for (let pass = 0; pass < 2; pass++) {
    // Step along the flight until it is below the floor, then narrow it down.
    let t0 = 0, t1 = -1;
    const dtStep = s.life / 12;
    for (let t = dtStep; t <= s.life + 1e-6; t += dtStep) {
      at(t, p);
      if (p[1] <= fl) { t1 = t; break; }
      t0 = t;
    }
    if (t1 < 0) return Infinity;
    for (let k2 = 0; k2 < 10; k2++) {
      const tm = (t0 + t1) / 2;
      at(tm, p);
      if (p[1] <= fl) t1 = tm; else t0 = tm;
    }
    tl = t1;
    at(tl, p);
    fl = floor(p[0], p[2]);
  }
  return tl;
}
