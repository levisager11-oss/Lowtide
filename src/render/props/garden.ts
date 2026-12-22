// The garden: plants and beach bits that dress a castle. Every model is a few hundred triangles at
// most, with one shared prototype per kind and variant (see models.ts). Plants sway in the wind in
// the vertex shader (one shared clock and wind for all of them, a phase from where each stands),
// so a hundred flowers cost nothing on the CPU. The torch's flame is a named part ("flame") that
// the prop system flickers and lights after dusk.
import * as THREE from "three";
import { rng } from "../../core/noise";
import {
  Builder, canvasTex, cone, curve, cyl, fbm3, ico, lathe, material, mix, noise3, paint, rgb, sat, shade, sphere, sstep,
  surface, tf, torus, tube, box, warp, smoothNormals, norm,
} from "./kit";

type Model = (variant: number) => THREE.Object3D;
type RGB = [number, number, number];

/** How many looks each garden kind has (a thing's variant picks one; the rest repeat). */
export const GARDEN_LOOKS = {
  torch: 3, marram: 3, thrift: 3, daisies: 3, sea_lavender: 3, poppies: 3, shrub: 3, little_pine: 3,
  kelp: 3, coral_fan: 3, coral_dome: 3, fence: 3, beach_ball: 4,
} as const;

// ---------------------------------------------------------------------------------------------
// Swaying in the wind
// ---------------------------------------------------------------------------------------------

/** Shared by every plant: time and wind (m/s, world x and z). The prop system sets them. */
export const gardenUniforms = { uGTime: { value: 0 }, uGWind: { value: new THREE.Vector2(3, 0) } };

const SWAY = /* glsl */ `
uniform float uGTime;
uniform vec2 uGWind;
uniform vec3 uSway; // bend, speed, flutter
vec3 gardenSway(vec3 p) {
  float h = max(p.y, 0.0);
  vec3 wp = modelMatrix[3].xyz;
  float ph = wp.x * 3.7 + wp.z * 2.9;
  float ws = length(uGWind);
  float k = clamp(ws / 7.0, 0.18, 1.3);
  vec3 wd = ws > 0.001 ? vec3(uGWind.x, 0.0, uGWind.y) / ws : vec3(1.0, 0.0, 0.0);
  vec3 wl = inverse(mat3(modelMatrix)) * wd;
  wl.y = 0.0;
  wl = normalize(wl + vec3(1e-4, 0.0, 0.0));
  float t = uGTime * uSway.y;
  float gust = 0.55 + 0.45 * sin(t * 0.31 + ph * 0.37);
  float s = sin(t + ph + p.x * 9.0 + p.z * 7.0) * 0.7 + sin(t * 2.3 + ph * 1.7 + p.y * 14.0) * 0.3 * uSway.z;
  float bend = uSway.x * h * h * k;
  vec3 d = wl * bend * (0.55 * gust + s * 0.6);
  vec3 side = vec3(-wl.z, 0.0, wl.x);
  d += side * bend * 0.35 * uSway.z * sin(t * 1.7 + ph + p.y * 21.0 + p.x * 13.0);
  p.xz += d.xz;
  p.y -= dot(d.xz, d.xz) / max(h, 0.02) * 0.5;
  return p;
}
`;

interface SwayOpts { bend: number; speed: number; flutter: number; rough?: number; map?: THREE.Texture; alphaTest?: number; bumpMap?: THREE.Texture; bump?: number }

/** A vertex-coloured, double-sided material that bends in the wind (more towards the top). */
function swayMat(name: string, o: SwayOpts): THREE.MeshStandardMaterial {
  return material("sway:" + name, () => {
    const m = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: o.rough ?? 0.72, side: THREE.DoubleSide,
      map: o.map ?? null, alphaTest: o.alphaTest ?? 0, bumpMap: o.bumpMap ?? null, bumpScale: o.bump ?? 1,
    });
    const sway = new THREE.Vector3(o.bend, o.speed, o.flutter);
    m.onBeforeCompile = (s) => {
      s.uniforms.uGTime = gardenUniforms.uGTime;
      s.uniforms.uGWind = gardenUniforms.uGWind;
      s.uniforms.uSway = { value: sway };
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\n" + SWAY)
        .replace("#include <begin_vertex>", "vec3 transformed = gardenSway(position);");
    };
    m.customProgramCacheKey = () => "gardensway";
    m.userData.env = 0.3;
    m.envMapIntensity = 0.3;
    return m;
  });
}

const grassMat = () => swayMat("grass", { bend: 1.1, speed: 2.4, flutter: 1 });
const flowerMat = () => swayMat("flower", { bend: 2.6, speed: 2.7, flutter: 1, rough: 0.6 });
const shrubMat = () => swayMat("shrub", { bend: 0.5, speed: 1.6, flutter: 0.5, rough: 0.8 });
const treeMat = () => swayMat("tree", { bend: 0.2, speed: 1.3, flutter: 0.5, rough: 0.8 });
const kelpMat = () => swayMat("kelp", { bend: 1.1, speed: 0.75, flutter: 0.7, rough: 0.45 });

// ---------------------------------------------------------------------------------------------
// Little shape helpers
// ---------------------------------------------------------------------------------------------

/**
 * A blade (grass, a leaf, a ribbon): a strip from the base up a bent path, narrowing to a tip.
 * `lean` tips it outwards in the direction `yaw`; `curl` bends the top over more.
 */
function blade(len: number, width: number, yaw: number, lean: number, curl: number, segs: number, at: RGB | [number, number, number] = [0, 0, 0], twist = 0, tipW = 0.08): THREE.BufferGeometry {
  const g = surface(1, segs, (u, v) => {
    const a = lean * v + curl * v * v;
    const r = Math.sin(a) * len * v * 0.9;
    const y = Math.cos(a * 0.8) * len * v;
    const w = width * (1 - v * (1 - tipW)) * (u - 0.5);
    const tw = twist * v;
    // Across the blade: perpendicular to the lean, twisted a little.
    const cx = Math.cos(yaw + Math.PI / 2 + tw), cz = Math.sin(yaw + Math.PI / 2 + tw);
    return [at[0] + Math.cos(yaw) * r + cx * w, at[1] + y, at[2] + Math.sin(yaw) * r + cz * w];
  });
  return g;
}

/** A gradient along a geometry's uv.y (0 base .. 1 tip), with a little noise. */
function alongV(g: THREE.BufferGeometry, lo: RGB, hi: RGB, seed = 0, noiseAmt = 0.12): THREE.BufferGeometry {
  const uv = g.attributes.uv;
  return paint(g, (x, y, z, _nx, _ny, _nz, i) => {
    const v = uv.getY(i);
    const n = (noise3(x * 60, y * 60, z * 60, seed) - 0.5) * noiseAmt;
    return mix(lo, hi, sat(v + n));
  });
}

/** Up to bright at the top and darker at the bottom: soft, painterly, a cheap occlusion. */
function domeShade(g: THREE.BufferGeometry, lo: RGB, hi: RGB, h: number, seed = 0, spots?: { col: RGB; amount: number; freq: number }): THREE.BufferGeometry {
  return paint(g, (x, y, z, nx, ny) => {
    const up = sat(y / h) * 0.7 + sat(ny * 0.5 + 0.5) * 0.3;
    const n = fbm3(x * 34, y * 34, z * 34, 2, seed) - 0.5;
    let c = mix(lo, hi, sat(up + n * 0.6));
    if (spots) {
      const s = noise3(x * spots.freq, y * spots.freq, z * spots.freq, seed + 7);
      c = mix(c, spots.col, sstep(1 - spots.amount, 1 - spots.amount + 0.06, s) * sat(ny + 0.3));
    }
    void nx;
    return c;
  });
}

/** A flat flower: petals round a centre, as one fan (tips and notches), cupped a little. */
function petalDisc(r: number, petals: number, cup: number, inner: RGB, outer: RGB): THREE.BufferGeometry {
  const n = petals * 2;
  const pos: number[] = [0, cup * 0.3, 0];
  const uv: number[] = [0.5, 0.5];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = i % 2 ? r * 0.55 : r;
    pos.push(Math.cos(a) * rr, cup * (rr / r) * (rr / r), Math.sin(a) * rr);
    uv.push(0.5 + Math.cos(a) * 0.5 * (rr / r), 0.5 + Math.sin(a) * 0.5 * (rr / r));
  }
  const idx: number[] = [];
  for (let i = 0; i < n; i++) idx.push(0, 1 + ((i + 1) % n), 1 + i);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  norm(g);
  return paint(g, (x, _y, z) => mix(inner, outer, sat(Math.hypot(x, z) / r)));
}

/** A small round ball (an icosahedron with smooth normals): flower heads and blossom clouds. */
function round(r: number): THREE.BufferGeometry {
  return sphere(r, 8, 5);
}

/** Point a geometry built along +y so its top points along `dir`, then move it to `at`. */
function aim(g: THREE.BufferGeometry, at: [number, number, number], dir: THREE.Vector3): THREE.BufferGeometry {
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  g.applyQuaternion(q);
  g.translate(at[0], at[1], at[2]);
  return g;
}

/** A stem: a thin 4-sided tube along a little bent curve. */
function stem(pts: [number, number, number][], r: number, col: RGB, top?: RGB): THREE.BufferGeometry {
  const g = tube(curve(pts), Math.max(2, pts.length - 1), 3, (t) => r * (1 - t * 0.3), false);
  return top ? alongV(swapUV(g), col, top, 1, 0) : paint(g, () => col);
}
/** tube() puts "along" in uv.x; blades want it in uv.y. */
function swapUV(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) { const a = uv.getX(i); uv.setXY(i, uv.getY(i), a); }
  return g;
}

/** A patch of short leaves at the foot of a plant (a rosette). */
function rosette(b: Builder, m: THREE.Material, n: number, len: number, w: number, lo: RGB, hi: RGB, R: () => number, spread = 0.03): void {
  for (let i = 0; i < n; i++) {
    const yaw = (i / n) * Math.PI * 2 + R() * 0.6;
    const at: [number, number, number] = [Math.cos(yaw) * spread * R(), 0, Math.sin(yaw) * spread * R()];
    b.add(alongV(blade(len * (0.7 + R() * 0.5), w, yaw, 0.9 + R() * 0.4, 0.6, 3, at, 0, 0.2), lo, hi, i), m);
  }
}

/** Evenly spread directions on a ball (a golden spiral), from the top down to `low` (y, -1 = all of it). */
function spread(n: number, low = -0.45): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const y = 1 - (1 - low) * ((i + 0.5) / n), r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996;
    out.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
  }
  return out;
}

interface Leafage { n: number; len: number; w: number; lo: RGB; hi: RGB; seed: number; squash?: number; low?: number; /** How far the leaves stand off (0 flat .. 1 straight out). */ stand?: number; /** Where shade ends and sun begins (y). */ top?: number }

/**
 * A round head of leaves (or petals): folded leaves in a spiral over a ball, each lit as part of the
 * whole ball, so a bush reads as one soft, leafy thing. Four triangles a leaf.
 */
function leafage(c: [number, number, number], r: number, o: Leafage): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
  const sq = o.squash ?? 1, stand = o.stand ?? 0.45, R = rng(o.seed * 131 + 17);
  const up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(), out = new THREE.Vector3(), dir = new THREE.Vector3(), nn = new THREE.Vector3();
  for (const d of spread(o.n, o.low ?? -0.45)) {
    const lump = 0.86 + 0.24 * noise3(d.x * 2.1 + o.seed, d.y * 2.1, d.z * 2.1, o.seed);
    const b = new THREE.Vector3(d.x * r * lump, d.y * r * sq * lump, d.z * r * lump);
    // Along the ball, tips down a little, turned by chance, and standing off.
    side.crossVectors(up, d); if (side.lengthSq() < 1e-4) side.set(1, 0, 0); side.normalize();
    out.crossVectors(d, side).normalize();
    const t = (R() - 0.5) * 2.4;
    dir.copy(out).multiplyScalar(-Math.cos(t)).addScaledVector(side, Math.sin(t)).multiplyScalar(1 - stand).addScaledVector(d, stand).normalize();
    side.crossVectors(dir, d).normalize();
    const len = o.len * (0.75 + R() * 0.5), w = o.w * (0.8 + R() * 0.4), k = pos.length / 3;
    const put = (along: number, across: number, lift: number, tone: number) => {
      const x = b.x + dir.x * len * along + side.x * w * across + d.x * lift, y = b.y + dir.y * len * along + side.y * w * across + d.y * lift, z = b.z + dir.z * len * along + side.z * w * across + d.z * lift;
      pos.push(c[0] + x, c[1] + y, c[2] + z);
      nn.copy(d).addScaledVector(side, across * 0.55).addScaledVector(dir, (along - 0.4) * 0.3); nn.y += 0.25; nn.normalize();
      nor.push(nn.x, nn.y, nn.z);
      const sun = sat((y / (r * sq) + 1) * 0.42) * 0.75 + tone;
      const m = mix(o.lo, o.hi, sat(sun));
      col.push(m[0], m[1], m[2]);
    };
    const tint = (R() - 0.5) * 0.22;
    put(0, 0, 0, tint - 0.28); put(0.5, 0.5, len * 0.05, tint); put(0.55, 0, len * 0.14, tint + 0.12); put(0.5, -0.5, len * 0.05, tint); put(1, 0, -len * 0.04, tint + 0.2);
    idx.push(k, k + 2, k + 1, k, k + 3, k + 2, k + 1, k + 2, k + 4, k + 2, k + 3, k + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  // Front faces outwards.
  const p = g.attributes.position as THREE.BufferAttribute, a = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n1 = new THREE.Vector3();
  for (let i = 0; i < idx.length; i += 3) {
    a.fromBufferAttribute(p, idx[i]); e1.fromBufferAttribute(p, idx[i + 1]).sub(a); e2.fromBufferAttribute(p, idx[i + 2]).sub(a);
    n1.fromBufferAttribute(g.attributes.normal as THREE.BufferAttribute, idx[i]);
    if (e1.cross(e2).dot(n1) < 0) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  }
  g.setIndex(idx);
  return norm(g);
}

/** One petal standing at the origin, leaning out along +x: broad, cupped, with a ruffled rim. */
function petal(len: number, w: number, open: number, cup: number, ruffle: number, seed: number): THREE.BufferGeometry {
  return smoothNormals(surface(4, 3, (u, v) => {
    const s = u * 2 - 1, a = open * (0.35 + v * 0.65), rim = v * v * ruffle * Math.sin(s * 7 + seed * 2.1);
    const width = w * Math.pow(Math.sin(Math.min(1, 0.12 + v * 0.8) * Math.PI * 0.62), 0.8) * s;
    const back = (1 - Math.cos(s * 1.2)) * cup;
    const h = len * v * (1 - 0.14 * s * s * v);
    return [Math.sin(a) * h - back + 0.002, Math.cos(a) * h + rim + back * 0.3, width];
  }));
}

// Palette: saturated, sunny, a bit toy-like.
const P = {
  leaf: rgb(0x3f8f3a), leafHi: rgb(0x9fd65a), leafDk: rgb(0x21592b),
  grass: rgb(0x4f9a3e), grassHi: rgb(0xc9e27a),
  white: rgb(0xfdf8ee), cream: rgb(0xfff1c9),
  sun: rgb(0xffcf2e), gold: rgb(0xffb21e), orange: rgb(0xff7f1e), red: rgb(0xe8322a),
  pink: rgb(0xff86b4), magenta: rgb(0xd8317e), lilac: rgb(0xb796ec), violet: rgb(0x8a58d0),
  wood: rgb(0x8a5a32), woodDk: rgb(0x4f3320), woodLt: rgb(0xc89a62),
  iron: rgb(0x2b2a2e),
};

// ---------------------------------------------------------------------------------------------
// Torch
// ---------------------------------------------------------------------------------------------

/** The flame: bright enough to bloom. Its colour flickers a little (the prop system sets it). */
export function torchFlameMaterial(inner: boolean): THREE.MeshBasicMaterial {
  return material(inner ? "torch:flameIn" : "torch:flameOut", () => {
    const m = new THREE.MeshBasicMaterial({ color: inner ? new THREE.Color(5, 4.2, 2.2) : new THREE.Color(3.6, 1.35, 0.25), fog: false });
    m.userData.noRim = true;
    return m;
  });
}

/** A soft round glow around a flame (additive, it is light, not a thing). */
export function flameHalo(size: number): THREE.Sprite {
  const m = material("torch:halo", () => {
    const tex = canvasTex("torchHalo", 64, 64, (c, w, h) => {
      const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, "rgba(255,210,140,0.9)");
      g.addColorStop(0.25, "rgba(255,160,70,0.35)");
      g.addColorStop(1, "rgba(255,120,40,0)");
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    });
    const sm = new THREE.SpriteMaterial({ map: tex, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    sm.userData.noRim = true;
    return sm;
  });
  const s = new THREE.Sprite(m as THREE.SpriteMaterial);
  s.name = "halo";
  s.scale.setScalar(size);
  s.renderOrder = 6;
  return s;
}

/** A teardrop flame at the origin, pointing up, of height h: an outer and an inner tongue. */
function flame(h: number): THREE.Group {
  const out = lathe([[0.0001, 0], [h * 0.22, h * 0.12], [h * 0.26, h * 0.3], [h * 0.18, h * 0.58], [h * 0.07, h * 0.85], [0.0001, h]], 7);
  const inn = lathe([[0.0001, 0.002], [h * 0.13, h * 0.1], [h * 0.14, h * 0.28], [h * 0.07, h * 0.5], [0.0001, h * 0.64]], 6);
  // A little lick to one side, so it is not a perfect drop.
  warp(out, (v) => { v.x += Math.sin(v.y / h * 3) * h * 0.04 * (v.y / h); });
  const grp = new THREE.Group();
  grp.name = "flame";
  const mo = new THREE.Mesh(out, torchFlameMaterial(false));
  const mi = new THREE.Mesh(inn, torchFlameMaterial(true));
  mo.castShadow = mi.castShadow = false;
  mo.userData.noShadow = mi.userData.noShadow = true;
  mi.renderOrder = 1;
  grp.add(mo, mi, tf2(flameHalo(h * 3.2), [0, h * 0.45, 0]));
  return grp;
}
function tf2<T extends THREE.Object3D>(o: T, p: [number, number, number]): T { o.position.set(p[0], p[1], p[2]); return o; }

const torch: Model = (variant) => {
  const b = new Builder();
  const H = 0.5;
  let top = H;
  if (variant === 0) {
    // Bamboo: segments with swollen nodes, a woven cup on top.
    const pole = lathe([[0.0001, -0.03], [0.009, -0.02], [0.013, 0], [0.013, H - 0.04]], 7);
    const cane = rgb(0xd9b45a), caneDk = rgb(0xa47b32);
    paint(pole, (x, y) => { const seg = (y % 0.09) / 0.09; return mix(cane, caneDk, sstep(0.75, 1, seg) * 0.6 + (1 - seg) * 0.15); });
    b.add(pole, "wood");
    for (let y = 0.09; y < H - 0.05; y += 0.09) b.add(tf(torus(0.0132, 0.0026, 4, 8), [0, y, 0], [Math.PI / 2, 0, 0]), "wood", 0x9a6f2a);
    const cup = lathe([[0.012, H - 0.045], [0.021, H - 0.025], [0.026, H + 0.005], [0.022, H + 0.01], [0.0001, H + 0.008]], 8);
    const a = rgb(0xc98c3a), c = rgb(0x7a4a1e);
    paint(cup, (x, y, z) => { const ang = Math.atan2(z, x); return (Math.floor(ang * 4 + y * 160) & 1) ? a : c; });
    b.add(cup, "wood");
    top = H + 0.006;
  } else if (variant === 1) {
    // A wooden torch: a dark stick with rope bands and a fat wrapped head.
    const pole = lathe([[0.0001, -0.03], [0.008, -0.02], [0.012, 0], [0.01, H - 0.06], [0.014, H - 0.05]], 7);
    paint(pole, (x, y, z) => mix(P.woodDk, P.wood, sat(noise3(x * 300, y * 30, z * 300) * 1.2 - 0.1)));
    b.add(pole, "wood");
    for (const y of [0.12, 0.26]) b.add(tf(torus(0.0118, 0.003, 4, 9), [0, y, 0], [Math.PI / 2, 0, 0]), "matte", 0xd8b97a);
    const head = lathe([[0.013, H - 0.06], [0.021, H - 0.05], [0.023, H - 0.02], [0.019, H], [0.0001, H + 0.004]], 8);
    const cloth = rgb(0xb5763a), clothDk = rgb(0x6a3a1a);
    paint(head, (x, y) => mix(clothDk, cloth, ((Math.floor((y - H) * 260) & 1) ? 0.4 : 1)));
    b.add(head, "matte");
    top = H + 0.002;
  } else {
    // Iron: a slim black pole, a twisted collar and a little basket for the fire.
    const pole = lathe([[0.0001, -0.03], [0.008, -0.02], [0.009, 0], [0.009, H - 0.04]], 6);
    b.add(pole, "metalWorn", 0x2b2a2e);
    b.add(tf(torus(0.009, 0.0025, 4, 8), [0, H * 0.55, 0], [Math.PI / 2, 0, 0]), "metal", 0xc8902e);
    const bowl = lathe([[0.006, H - 0.04], [0.02, H - 0.02], [0.03, H + 0.004], [0.027, H + 0.006], [0.0001, H - 0.004]], 8);
    b.add(bowl, "metalWorn", 0x2b2a2e);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      b.add(tf(cone(0.0035, 0.014, 4), [Math.cos(a) * 0.028, H + 0.011, Math.sin(a) * 0.028]), "metal", 0xc8902e);
    }
    b.add(tf(sphere(0.016, 7, 4), [0, H - 0.002, 0], [0, 0, 0], [1, 0.45, 1]), "matte", 0x3a2418);
    top = H + 0.004;
  }
  const grp = b.done("torch");
  const f = flame(0.075);
  f.position.set(0, top, 0);
  grp.add(f);
  grp.userData.lantern = true;
  grp.userData.torch = true;
  return grp;
};

// ---------------------------------------------------------------------------------------------
// Grasses and flowers
// ---------------------------------------------------------------------------------------------

const marram: Model = (variant) => {
  const R = rng(101 + variant);
  const b = new Builder();
  const m = grassMat();
  const [lo, hi] = [
    [rgb(0x3f8a3a), rgb(0xc8e86a)],
    [rgb(0x9a8a3a), rgb(0xf6e29a)],
    [rgb(0x3f7f6e), rgb(0xbfe8c8)],
  ][variant] as [RGB, RGB];
  const n = 24;
  for (let i = 0; i < n; i++) {
    const yaw = R() * Math.PI * 2;
    const rr = Math.sqrt(R()) * 0.045;
    const len = 0.14 + R() * 0.12;
    const lean = 0.15 + R() * 0.55 * (rr / 0.045 + 0.3);
    b.add(alongV(blade(len, 0.012 + R() * 0.005, yaw, lean, 0.25 + R() * 0.5, 4, [Math.cos(yaw) * rr, 0, Math.sin(yaw) * rr], (R() - 0.5) * 1.5, 0.05), lo, hi, i), m);
  }
  // Seed heads: a few stiff spikes above the leaves.
  const heads = variant === 1 ? 4 : 2;
  for (let i = 0; i < heads; i++) {
    const yaw = R() * 6.28, rr = R() * 0.02;
    const x = Math.cos(yaw) * rr, z = Math.sin(yaw) * rr;
    const tipX = x + Math.cos(yaw) * 0.03, tipZ = z + Math.sin(yaw) * 0.03, top = 0.24 + R() * 0.05;
    b.add(stem([[x, 0, z], [tipX * 0.7, top * 0.6, tipZ * 0.7], [tipX, top, tipZ]], 0.0018, lo), m);
    b.add(aim(lathe([[0.0001, 0], [0.005, 0.012], [0.004, 0.04], [0.0001, 0.05]], 5), [tipX, top - 0.012, tipZ], new THREE.Vector3(Math.cos(yaw) * 0.25, 1, Math.sin(yaw) * 0.25)), m, variant === 1 ? 0xf3dc9a : 0xd8c98a);
  }
  return b.done("marram");
};

const thrift: Model = (variant) => {
  const R = rng(202 + variant);
  const b = new Builder();
  const col = [rgb(0xff8fbd), rgb(0xe23a8e), rgb(0xfff5f8)][variant];
  const colHi = [rgb(0xffd3e6), rgb(0xff7cb8), rgb(0xffffff)][variant];
  // A cushion of fine leaves: a dark dome under a coat of short blades.
  const cushion = sphere(0.052, 10, 5);
  warp(cushion, (v) => { v.y = Math.max(v.y, -0.01) * 0.5; });
  tf(cushion, [0, 0.001, 0]);
  domeShade(cushion, rgb(0x1f4a30), rgb(0x3f8a4a), 0.035, 3);
  b.add(cushion, shrubMat());
  b.add(leafage([0, 0.003, 0], 0.05, { n: 120, len: 0.03, w: 0.0065, lo: rgb(0x2c6a3a), hi: rgb(0x9fd070), seed: 3 + variant, squash: 0.5, low: 0.02, stand: 0.72 }), shrubMat());
  // Pom-pom flower heads on short stalks.
  const fm = flowerMat();
  const heads = 8;
  for (let i = 0; i < heads; i++) {
    const yaw = (i / heads) * Math.PI * 2 + R() * 0.5;
    const rr = i === 0 ? 0 : 0.022 + R() * 0.04;
    const x = Math.cos(yaw) * rr, z = Math.sin(yaw) * rr;
    const top = 0.062 + R() * 0.038 - rr * 0.3, hr = 0.0125 + R() * 0.003;
    b.add(stem([[x * 0.7, 0.015, z * 0.7], [x, top * 0.6, z], [x * 1.15, top, z * 1.15]], 0.0016, rgb(0x5a8a3a)), fm);
    b.add(leafage([x * 1.15, top + 0.008, z * 1.15], hr, { n: 34, len: 0.0115, w: 0.0105, lo: shade(col, 0.7), hi: colHi, seed: i + 7, squash: 0.8, low: -0.6, stand: 0.55 }), fm);
  }
  return b.done("thrift");
};

const daisies: Model = (variant) => {
  const R = rng(303 + variant);
  const b = new Builder();
  const fm = flowerMat();
  const [petIn, petOut, eye] = [
    [P.white, P.white, rgb(0xffc21a)],
    [P.white, rgb(0xff6fa8), rgb(0xffc21a)],
    [rgb(0xffe14a), rgb(0xffc21a), rgb(0xd8701a)],
  ][variant] as [RGB, RGB, RGB];
  rosette(b, grassMat(), 9, 0.04, 0.012, P.leafDk, P.leaf, R, 0.03);
  const n = 8;
  for (let i = 0; i < n; i++) {
    const yaw = (i / n) * Math.PI * 2 + R() * 0.7;
    const rr = i === 0 ? 0.005 : 0.03 + R() * 0.05;
    const x = Math.cos(yaw) * rr, z = Math.sin(yaw) * rr;
    const top = 0.06 + R() * 0.05;
    const tip = new THREE.Vector3(x * 1.25, top, z * 1.25);
    b.add(stem([[x * 0.6, 0, z * 0.6], [x, top * 0.5, z], [tip.x, tip.y, tip.z]], 0.0017, rgb(0x4f8a34), rgb(0x7ab84a)), fm);
    const face = new THREE.Vector3(x * 4, 1, z * 4).normalize();
    const r = 0.021 + R() * 0.006;
    b.add(aim(petalDisc(r, 11, 0.004, petIn, petOut), [tip.x, tip.y, tip.z], face), fm);
    b.add(aim(tf(sphere(r * 0.34, 7, 4), [0, 0.0025, 0], [0, 0, 0], [1, 0.6, 1]), [tip.x, tip.y, tip.z], face), fm, variant === 2 ? 0xd8701a : 0xffc21a);
    void eye;
  }
  return b.done("daisies");
};

const seaLavender: Model = (variant) => {
  const R = rng(404 + variant);
  const b = new Builder();
  const fm = flowerMat();
  const [lo, hi] = [[rgb(0x8a62d0), rgb(0xd2b8ff)], [rgb(0x6a2fb8), rgb(0xb27cff)], [rgb(0x7f9ad8), rgb(0xe4ecff)]][variant] as [RGB, RGB];
  rosette(b, grassMat(), 7, 0.045, 0.016, rgb(0x2f5f3a), rgb(0x6f9a5a), R, 0.02);
  const stems = 5;
  for (let i = 0; i < stems; i++) {
    const yaw = (i / stems) * Math.PI * 2 + R() * 0.8;
    const out = 0.03 + R() * 0.03, top = 0.13 + R() * 0.05;
    const tx = Math.cos(yaw) * out, tz = Math.sin(yaw) * out;
    b.add(stem([[0, 0, 0], [tx * 0.3, top * 0.5, tz * 0.3], [tx, top, tz]], 0.0018, rgb(0x5f7f4a)), fm);
    // Clouds of tiny flowers: two crossed cards at the top of each stem.
    const sm = swayMat("spray", { bend: 2.4, speed: 2.7, flutter: 1, rough: 0.7, map: sprayTexture(), alphaTest: 0.45 });
    const cw = 0.075 + R() * 0.02;
    for (let k = 0; k < 2; k++) {
      const card = surface(1, 1, (u, v) => [(u - 0.5) * cw, v * cw * 0.8, 0]);
      tf(card, [tx * 1.05, top - cw * 0.35, tz * 1.05], [0, yaw + k * Math.PI / 2, 0]);
      paint(card, (_x, y) => mix(lo, hi, sat((y - top + cw * 0.35) / (cw * 0.8) + 0.1)));
      b.add(card, sm);
    }
  }
  return b.done("sea_lavender");
};

const poppies: Model = (variant) => {
  const R = rng(505 + variant);
  const b = new Builder();
  const fm = flowerMat();
  const col = [rgb(0xffc80a), rgb(0xff7a0a), rgb(0xe01a14)][variant];
  const colHi = [rgb(0xffe85a), rgb(0xffb04a), rgb(0xff5a3a)][variant];
  rosette(b, grassMat(), 6, 0.05, 0.016, rgb(0x3f7a3a), rgb(0x8fb86a), R, 0.025);
  const n = 5;
  for (let i = 0; i < n; i++) {
    const yaw = (i / n) * Math.PI * 2 + R() * 0.6;
    const rr = i === 0 ? 0 : 0.03 + R() * 0.04;
    const x = Math.cos(yaw) * rr, z = Math.sin(yaw) * rr;
    const top = 0.12 + R() * 0.07;
    const tip: [number, number, number] = [x * 1.3 + (R() - 0.5) * 0.02, top, z * 1.3 + (R() - 0.5) * 0.02];
    b.add(stem([[x * 0.5, 0, z * 0.5], [x, top * 0.55, z], tip], 0.0018, rgb(0x5a8a3a)), fm);
    if (i === n - 1) {
      // A nodding bud.
      b.add(aim(tf(sphere(0.008, 6, 4), [0, 0.006, 0], [0, 0, 0], [0.8, 1.3, 0.8]), tip, new THREE.Vector3(x + 0.6, -0.4, z)), fm, 0x6f9a4a);
      continue;
    }
    // Five papery petals, overlapping, with a ruffled rim and a dark heart.
    const face = new THREE.Vector3(x * 4, 1, z * 4).normalize();
    for (let k = 0; k < 5; k++) {
      const g = petal(0.036 + R() * 0.004, 0.024, 0.95 + (k % 2) * 0.16, 0.007, 0.0035, k + i * 5);
      paint(g, (vx, vy, vz) => { const t = sat(Math.hypot(vx, vy, vz) / 0.036); return t < 0.24 ? mix(rgb(0x3a1420), col, sat(t / 0.24) * 0.6) : mix(shade(col, 0.8), colHi, sat(t * 1.1 - 0.15)); });
      g.rotateY((k / 5) * Math.PI * 2 + i);
      b.add(aim(g, tip, face), fm);
    }
    b.add(aim(tf(sphere(0.0062, 8, 5), [0, 0.007, 0]), tip, face), fm, 0x5a7a2a);
    for (let k = 0; k < 7; k++) { const a = (k / 7) * 6.28; b.add(aim(tf(sphere(0.0018, 4, 3), [Math.cos(a) * 0.0095, 0.011, Math.sin(a) * 0.0095]), tip, face), fm, 0xffe27a); }
  }
  return b.done("poppies");
};

// ---------------------------------------------------------------------------------------------
// Shrub and pine
// ---------------------------------------------------------------------------------------------

function blob(r: number, seed: number, squash = 0.85): THREE.BufferGeometry {
  const g = ico(r, 1);
  const R = rng(seed);
  const off = [R(), R(), R()];
  warp(g, (v) => {
    const n = fbm3(v.x / r * 1.4 + off[0] * 9, v.y / r * 1.4 + off[1] * 9, v.z / r * 1.4 + off[2] * 9, 2, seed);
    v.multiplyScalar(0.88 + n * 0.28);
    v.y *= squash;
  });
  return smoothNormals(g);
}

const shrub: Model = (variant) => {
  const R = rng(606 + variant);
  const b = new Builder();
  const m = shrubMat();
  if (variant === 2) {
    // A clipped topiary: two balls of small leaves on a little trunk.
    b.add(stem([[0, -0.01, 0], [0, 0.1, 0]], 0.008, P.woodDk), "wood");
    const lo = rgb(0x174a24), hi = rgb(0x86d455);
    for (const [y, r, n, k] of [[0.07, 0.064, 240, 1], [0.165, 0.041, 130, 2]] as const) {
      b.add(domeShade(tf(sphere(r * 0.94, 10, 7), [0, y, 0]), rgb(0x123a1c), rgb(0x2f7a34), y + r, k), m);
      b.add(leafage([0, y, 0], r, { n, len: 0.018, w: 0.0115, lo, hi, seed: 40 + k, low: -0.8, stand: 0.3 }), m);
    }
    return b.done("shrub");
  }
  const lo = variant === 1 ? rgb(0x1c5a2c) : rgb(0x1a5626);
  const hi = variant === 1 ? rgb(0x8ad65e) : rgb(0xa8e45e);
  const parts: [number, number, number, number, number][] = [[0, 0.088, 0, 0.088, 150], [0.066, 0.06, 0.034, 0.063, 80], [-0.062, 0.056, -0.018, 0.066, 84], [0.012, 0.058, -0.066, 0.06, 74], [-0.03, 0.046, 0.066, 0.05, 54]];
  parts.forEach(([x, y, z, r, n], i) => {
    b.add(domeShade(tf(blob(r * 0.95, 20 + i + variant * 7, 0.84), [x, y - r * 0.1, z]), rgb(0x123c1c), rgb(0x2f7c36), 0.2, i), m);
    b.add(leafage([x, y - r * 0.1, z], r, { n, len: 0.034, w: 0.019, lo, hi, seed: 20 + i + variant * 9, squash: 0.86, low: -0.55, stand: 0.42 }), m);
  });
  if (variant === 1) {
    // Hibiscus flowers all over the sunny side.
    const fm = shrubMat(), dirs = spread(11, 0.05);
    dirs.forEach((d, i) => {
      const part = parts[i < 6 ? 0 : 1 + (i % 4)], r = part[3];
      const at: [number, number, number] = [part[0] + d.x * r * 1.12, part[1] - r * 0.1 + Math.max(0.1, d.y) * r * 1.02, part[2] + d.z * r * 1.12];
      const c0 = [rgb(0xff3f86), rgb(0xff7a4a), rgb(0xffd23f)][i % 3];
      for (let k = 0; k < 5; k++) {
        const g = petal(0.023, 0.0125, 1.12, 0.003, 0.002, k + i);
        paint(g, (vx, vy, vz) => { const t = sat(Math.hypot(vx, vy, vz) / 0.022); return mix(shade(c0, 0.45), mix(c0, [1, 1, 1], 0.16), sat(t * 1.5)); });
        g.rotateY((k / 5) * Math.PI * 2 + R());
        b.add(aim(g, at, d), fm);
      }
      b.add(aim(tf(cyl(0.0012, 0.0018, 0.018, 5), [0, 0.01, 0]), at, d), fm, 0xffe27a);
    });
  }
  return b.done("shrub");
};

const littlePine: Model = (variant) => {
  const b = new Builder();
  const m = treeMat();
  const lo = rgb(0x0f3d26), hi = rgb(0x72c458);
  const bark = (g: THREE.BufferGeometry) => paint(g, (x, y, z) => mix(rgb(0x5a3a24), rgb(0x9a6a44), sat(noise3(x * 200, y * 40, z * 200) * 1.3 - 0.15)));
  /** One layer of boughs: each a drooping, ridged spray with a jagged edge, light at its tips. */
  const tier = (r: number, h: number, y: number, ox: number, oz: number, seed: number) => {
    const pos: number[] = [], col: number[] = [], idx: number[] = [], R = rng(seed * 37 + 5), n = Math.round(9 + r * 34);
    for (let i = 0; i < n; i++) {
      const a = ((i + R() * 0.45 + seed * 0.37) / n) * Math.PI * 2, len = r * (0.9 + R() * 0.22), ca = Math.cos(a), sa = Math.sin(a), half = (Math.PI * r) / n * 1.18, k = pos.length / 3;
      const put = (t: number, across: number, drop: number, tone: number) => {
        const d = len * t, w = half * across;
        pos.push(ox + ca * d - sa * w, y + h * 0.62 - h * (0.92 * Math.pow(t, 0.75)) + drop + (t > 0.9 ? h * 0.1 : 0), oz + sa * d + ca * w);
        const m = mix(lo, hi, sat(tone * tone * 0.92 + (R() - 0.5) * 0.2)); col.push(m[0], m[1], m[2]);
      };
      put(0.06, 0, h * 0.12, 0.0);
      put(0.42, 0, h * 0.05, 0.38); put(0.36, 0.6, -h * 0.1, 0.12); put(0.36, -0.6, -h * 0.1, 0.12);
      put(0.74, 0, h * 0.03, 0.72); put(0.6, 1, -h * 0.15, 0.62); put(0.6, -1, -h * 0.15, 0.62);
      put(0.82, 0.55, -h * 0.1, 0.8); put(0.82, -0.55, -h * 0.1, 0.8); put(1, 0, 0, 1.0);
      idx.push(k, k + 2, k + 1, k, k + 1, k + 3, k + 1, k + 2, k + 5, k + 1, k + 5, k + 4, k + 1, k + 6, k + 3, k + 1, k + 4, k + 6, k + 4, k + 5, k + 7, k + 4, k + 8, k + 6, k + 4, k + 7, k + 9, k + 4, k + 9, k + 8);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    for (let i = 0; i < idx.length; i += 3) { // tops up
      const [p0, p1, p2] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3];
      e1.set(pos[p1] - pos[p0], pos[p1 + 1] - pos[p0 + 1], pos[p1 + 2] - pos[p0 + 2]); e2.set(pos[p2] - pos[p0], pos[p2 + 1] - pos[p0 + 1], pos[p2 + 2] - pos[p0 + 2]);
      if (e1.cross(e2).y < 0) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
    }
    g.setIndex(idx);
    g.computeVertexNormals();
    return norm(g);
  };
  /** The dark inside of the crown, so no light shows through. */
  const heart = (r: number, y0: number, y1: number, ox = 0) => paint(tf(cone(r, y1 - y0, 8), [ox, (y0 + y1) / 2, 0]), () => rgb(0x123a24));
  if (variant === 0) {
    b.add(bark(cyl(0.012, 0.018, 0.16, 6)).translate(0, 0.07, 0), m);
    b.add(heart(0.095, 0.1, 0.54), m);
    for (let i = 0; i < 8; i++) { const t = i / 7; b.add(tier(0.168 * Math.pow(1 - t, 0.85) + 0.022, 0.115 - t * 0.03, 0.115 + t * 0.42, 0, 0, i), m); }
  } else if (variant === 1) {
    // Windswept: a leaning trunk and the crown blown to one side.
    const tr = tube(curve([[0, -0.02, 0], [0.03, 0.15, 0], [0.09, 0.32, 0]]), 6, 5, (t) => 0.017 * (1 - t * 0.5));
    b.add(bark(tr), m);
    for (let i = 0; i < 6; i++) {
      const t = i / 5, ox = 0.045 + t * 0.075, g = tier(0.145 * (1 - t) + 0.03, 0.11 - t * 0.02, 0.17 + t * 0.27, ox, 0, 10 + i);
      warp(g, (v) => { const k = v.x - ox; v.x += k > 0 ? k * 0.75 : -k * 0.35; });
      g.computeVertexNormals();
      b.add(g, m);
    }
  } else {
    // A stone pine: a bare bent trunk and a flat round crown, like a parasol.
    const tr = tube(curve([[0, -0.02, 0], [-0.02, 0.18, 0.01], [0.02, 0.34, 0], [0.04, 0.42, 0]]), 7, 5, (t) => 0.02 * (1 - t * 0.45));
    b.add(bark(tr), m);
    const crown: [number, number, number, number][] = [[0.04, 0.46, 0, 0.14], [-0.07, 0.43, 0.04, 0.09], [0.14, 0.42, -0.03, 0.09], [0.03, 0.44, -0.09, 0.08]];
    crown.forEach(([x, y, z, r], i) => {
      b.add(domeShade(tf(blob(r, 40 + i, 0.5), [x, y, z]), rgb(0x123a24), rgb(0x2c7040), 0.52, i), m);
      b.add(leafage([x, y, z], r * 1.02, { n: Math.round(r * 1500), len: 0.046, w: 0.021, lo, hi, seed: 60 + i, squash: 0.52, low: -0.35, stand: 0.55 }), m);
    });
  }
  return b.done("little_pine");
};

// ---------------------------------------------------------------------------------------------
// The sea garden: kelp and corals
// ---------------------------------------------------------------------------------------------

const kelp: Model = (variant) => {
  const R = rng(707 + variant);
  const b = new Builder();
  const m = kelpMat();
  const [lo, hi] = [[rgb(0x6a5a1e), rgb(0xd8c050)], [rgb(0x2a6a3a), rgb(0x9ade6a)], [rgb(0x7a2a24), rgb(0xe07a4a)]][variant] as [RGB, RGB];
  const n = 5;
  for (let i = 0; i < n; i++) {
    const yaw = (i / n) * Math.PI * 2 + R() * 0.8;
    const len = 0.2 + R() * 0.12;
    const at: [number, number, number] = [Math.cos(yaw) * 0.012, 0, Math.sin(yaw) * 0.012];
    // A ribbon with a wavy edge.
    const g = surface(4, 16, (u, v) => {
      const a = 0.25 * v + 0.35 * v * v * (0.5 + R() * 0);
      const r = Math.sin(a) * len * v;
      const y = Math.cos(a * 0.7) * len * v;
      const w = 0.05 * Math.pow(Math.sin(Math.PI * Math.min(1, v * 1.05 + 0.06)), 0.7) * (u - 0.5) * (1 + 0.18 * Math.sin(v * 22 + u * 3));
      const tw = v * 1.4 + i;
      const cx = Math.cos(yaw + Math.PI / 2 + tw * 0.4), cz = Math.sin(yaw + Math.PI / 2 + tw * 0.4);
      const ruffle = Math.sin(v * 24 + i + u * 2) * 0.009 * Math.pow(Math.abs(u - 0.5) * 2, 1.6);
      return [at[0] + Math.cos(yaw) * r + cx * w + ruffle * Math.cos(yaw), y, at[2] + Math.sin(yaw) * r + cz * w + ruffle * Math.sin(yaw)];
    });
    smoothNormals(g);
    alongV(g, lo, hi, i, 0.2);
    b.add(g, m);
    // A float bladder near the base of each frond.
    const a2 = 0.25 * 0.25;
    const by = Math.cos(a2) * len * 0.22, br = Math.sin(a2) * len * 0.22;
    b.add(tf(sphere(0.007, 6, 4), [at[0] + Math.cos(yaw) * br, by, at[2] + Math.sin(yaw) * br], [0, 0, 0], [1, 1.3, 1]), m, variant === 2 ? 0xc8603a : 0xc0a848);
  }
  // A holdfast: knobbly roots.
  b.add(tf(sphere(0.018, 7, 4), [0, 0, 0], [0, 0, 0], [1, 0.5, 1]), "matte", variant === 2 ? 0x5a2a1e : 0x5a4a1e);
  return b.done("kelp");
};

/** The lace of a sea fan: branching veins on a transparent canvas (alpha-tested). */
function fanTexture(): THREE.CanvasTexture {
  return canvasTex("coralFan4", 256, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    const R = rng(77);
    // Branches fork from the foot, thinner each time; a fine net between them makes the lace. The
    // net is drawn wide enough that it still reads as a fan far away (it survives the mipmaps).
    c.strokeStyle = "#fff"; c.lineCap = "round"; c.lineJoin = "round";
    const tips: [number, number][][] = [];
    const grow = (x: number, y: number, a: number, len: number, wide: number, depth: number, line: [number, number][]) => {
      const n = 4, pts: [number, number][] = [[x, y]];
      for (let i = 0; i < n; i++) { a += (R() - 0.5) * 0.16; x += Math.cos(a) * len / n; y += Math.sin(a) * len / n; pts.push([x, y]); }
      c.lineWidth = wide; c.beginPath(); pts.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py))); c.stroke();
      line = [...line, ...pts];
      if (depth === 0) { tips.push(line); return; }
      const f = 0.2 + R() * 0.07;
      grow(x, y, a - f, len * 0.84, wide * 0.72, depth - 1, line); grow(x, y, a + f, len * 0.84, wide * 0.72, depth - 1, line);
    };
    for (let k = 0; k < 5; k++) grow(w / 2, h, Math.PI * (1.17 + 0.165 * k), h * 0.27, 9, 3, []);
    // The net: little bridges between neighbouring branches.
    c.lineWidth = 3;
    for (let ring = 3; ring < 25; ring++) {
      const r = h * 0.038 * ring, n = 60;
      c.beginPath();
      for (let i = 0; i <= n; i++) { const a = Math.PI * (1.13 + 0.74 * (i / n)), q = r + Math.sin(i * 1.9 + ring * 2.4) * 2.6; const X = w / 2 + Math.cos(a) * q, Y = h + Math.sin(a) * q; if (i && (i * 7 + ring * 3) % 11 > 1) c.lineTo(X, Y); else c.moveTo(X, Y); }
      c.stroke();
    }
    c.lineWidth = 2.6;
    for (let k = 0; k < 46; k++) { const a = Math.PI * (1.13 + 0.74 * (k / 45)); c.beginPath(); c.moveTo(w / 2 + Math.cos(a) * h * 0.38, h + Math.sin(a) * h * 0.38); c.lineTo(w / 2 + Math.cos(a + 0.02) * h * (0.9 + R() * 0.07), h + Math.sin(a + 0.02) * h * (0.9 + R() * 0.07)); c.stroke(); }
  });
}

/** Sprays of tiny flowers on a card (alpha-tested): sea lavender's clouds. */
function sprayTexture(): THREE.CanvasTexture {
  return canvasTex("spray", 64, 64, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    const R = rng(31);
    c.strokeStyle = "rgba(255,255,255,1)";
    c.lineWidth = 1.6;
    for (let i = 0; i < 70; i++) {
      const a = R() * Math.PI * 2, r = Math.sqrt(R()) * w * 0.42;
      const x = w / 2 + Math.cos(a) * r, y = h * 0.48 + Math.sin(a) * r * 0.75;
      const s = 2.6 + R() * 1.6;
      c.fillStyle = `rgb(${200 + R() * 55},${200 + R() * 55},${220 + R() * 35})`;
      c.beginPath(); c.arc(x, y, s, 0, Math.PI * 2); c.fill();
    }
  });
}

const coralFan: Model = (variant) => {
  const b = new Builder();
  const m = swayMat("coralFan", { bend: 0.35, speed: 0.7, flutter: 0.3, rough: 0.6, map: fanTexture(), alphaTest: 0.5 });
  const [lo, hi] = [[rgb(0xd8205a), rgb(0xff8ab4)], [rgb(0xe04a0a), rgb(0xffa040)], [rgb(0x7040c0), rgb(0xc8a0ff)]][variant] as [RGB, RGB];
  const fan = (r: number, yaw: number, lean: number, ox: number, oz: number) => {
    const g = surface(14, 8, (u, v) => {
      const a = Math.PI * (0.14 + 0.72 * u);
      const rr = r * (0.06 + v);
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const z = Math.sin(u * Math.PI) * v * r * 0.22 + Math.sin(u * 11) * 0.008 * v * v;
      return [x, y, z];
    });
    // uv: map the fan onto the texture (centre bottom).
    const uv = g.attributes.uv, p = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + p.getX(i) / (2 * r * 1.06), p.getY(i) / (r * 1.06));
    paint(g, (x, y) => mix(lo, hi, sat(y / r)));
    tf(g, [ox, 0, oz], [lean, yaw, 0]);
    return g;
  };
  b.add(fan(0.2, 0.2, 0.05, 0, 0), m);
  b.add(fan(0.14, -0.9, -0.12, 0.03, 0.025), m);
  b.add(tf(sphere(0.02, 7, 4), [0.01, 0, 0.005], [0, 0, 0], [1.3, 0.6, 1]), "matte", variant === 2 ? 0x6a4aa8 : 0xb84a5a);
  return b.done("coral_fan");
};

function brainTexture(): THREE.CanvasTexture {
  return canvasTex("brainCoral2", 256, 256, (c, w, h) => {
    // Meanders: the contour lines of smooth noise, seen from above (the dome is wrapped in it like a cap).
    const img = c.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const X = (x / w) * 17, Y = (y / h) * 17;
      const n = noise3(X + noise3(X * 0.5, Y * 0.5, 7) * 3, Y + noise3(X * 0.5, Y * 0.5, 21) * 3, 2.5, 9);
      const v = Math.abs(Math.sin((n - 0.5) * Math.PI * 3.4));
      const k = Math.round(255 * (0.5 + 0.5 * sstep(0.12, 0.62, v)));
      const i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = k; img.data[i + 3] = 255;
    }
    c.putImageData(img, 0, 0);
  });
}

const coralDome: Model = (variant) => {
  const b = new Builder();
  const tex = brainTexture();
  tex.wrapS = THREE.RepeatWrapping;
  const m = material("coralDome2", () => new THREE.MeshStandardMaterial({ vertexColors: true, map: tex, bumpMap: tex, bumpScale: 2, roughness: 0.7 }));
  const [lo, hi] = [[rgb(0x7fae3a), rgb(0xe8f08a)], [rgb(0xe8704a), rgb(0xffc89a)], [rgb(0x4a7ad0), rgb(0xa8d4ff)]][variant] as [RGB, RGB];
  const dome = (r: number, x: number, z: number, h: number) => {
    const g = sphere(r, 28, 14);
    warp(g, (v) => { const k = 1 + (noise3(v.x / r * 1.6 + 4, v.y / r * 1.6, v.z / r * 1.6, 5) - 0.5) * 0.16; v.x *= k; v.z *= k; v.y = Math.max(v.y, -r * 0.1) * h * k; });
    smoothNormals(g);
    const ps = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < ps.count; i++) { const X = ps.getX(i), Z = ps.getZ(i), d = Math.hypot(X, Z) || 1, t = Math.atan2(d, Math.max(0, ps.getY(i))) / Math.PI; uv.setXY(i, 0.5 + (X / d) * t * (r > 0.06 ? 0.95 : 0.5), 0.5 + (Z / d) * t * (r > 0.06 ? 0.95 : 0.5)); }
    paint(g, (_x, y) => mix(lo, hi, sat(y / (r * h)) * 0.8 + 0.15));
    return tf(g, [x, r * 0.1 * h, z]);
  };
  b.add(dome(0.1, 0, 0, 0.95), m);
  b.add(dome(0.045, 0.085, 0.05, 0.8), m);
  b.add(dome(0.03, -0.075, 0.07, 0.8), m);
  return b.done("coral_dome");
};

// ---------------------------------------------------------------------------------------------
// Fence and beach ball
// ---------------------------------------------------------------------------------------------

const fence: Model = (variant) => {
  const R = rng(808 + variant);
  const b = new Builder();
  const [paintCol, worn] = [[rgb(0xfaf4e6), rgb(0xc8b090)], [rgb(0x5ab4e0), rgb(0xd8c8a0)], [rgb(0xb89a78), rgb(0x8a7258)]][variant] as [RGB, RGB];
  const n = 6, L = 0.56;
  for (let i = 0; i < n; i++) {
    const x = -L / 2 + (i + 0.5) * (L / n);
    const h = 0.17 + R() * 0.03;
    const lean = (R() - 0.5) * 0.12;
    const w = 0.04, d = 0.012;
    const s = new THREE.Shape();
    s.moveTo(-w / 2, -0.03); s.lineTo(w / 2, -0.03); s.lineTo(w / 2, h - 0.02); s.lineTo(0, h + 0.01); s.lineTo(-w / 2, h - 0.02); s.closePath();
    const g = norm(new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }));
    g.translate(0, 0, -d / 2);
    paint(g, (px, py, pz) => {
      const n1 = noise3(px * 90 + i * 3, py * 30, pz * 90, i);
      const wear = sstep(0.55, 0.75, n1 + (1 - py / h) * 0.25);
      return mix(paintCol, worn, wear);
    });
    tf(g, [x, 0, 0], [0, (R() - 0.5) * 0.15, lean]);
    b.add(g, variant === 2 ? "wood" : "satin");
  }
  // Two ropes woven through.
  for (const y of [0.05, 0.13]) {
    const pts: [number, number, number][] = [];
    for (let i = 0; i <= n * 2; i++) pts.push([-L / 2 - 0.01 + (i / (n * 2)) * (L + 0.02), y + Math.sin(i * 1.7) * 0.003, (i % 2 ? 1 : -1) * 0.0085]);
    b.add(tube(curve(pts), n * 3, 4, () => 0.0032), "matte", variant === 1 ? 0xf4ead0 : 0xd8b26a);
  }
  return b.done("fence");
};

const beachBall: Model = (variant) => {
  const b = new Builder();
  const r = 0.12;
  const sets = [
    [0xe8322a, 0xfdf8ee, 0x2a6ae0, 0xfdf8ee, 0xffcf2e, 0xfdf8ee],
    [0x1fa8a0, 0xff8a1a, 0xffcf2e, 0x1fa8a0, 0xff8a1a, 0xffcf2e],
    [0xff7ab0, 0x8fe0c8, 0xb796ec, 0xff7ab0, 0x8fe0c8, 0xb796ec],
    [0xe8322a, 0xff8a1a, 0xffcf2e, 0x4fb84a, 0x2a8ae0, 0x8a58d0],
  ][variant % 4];
  const cap = 0.22;
  for (let i = 0; i < 6; i++) {
    const g = norm(new THREE.SphereGeometry(r, 7, 20, (i / 6) * Math.PI * 2, Math.PI / 3, cap, Math.PI - cap * 2));
    b.add(g, "gloss", sets[i]);
  }
  for (const top of [true, false]) {
    const g = norm(new THREE.SphereGeometry(r, 42, 3, 0, Math.PI * 2, top ? 0 : Math.PI - cap, cap));
    b.add(g, "gloss", 0xfdf8ee);
  }
  b.add(tf(cyl(0.012, 0.012, 0.004, 8), [0, r + 0.001, 0]), "gloss", 0xe8322a);
  const grp = b.done("beach_ball");
  grp.children.forEach((c) => c.position.y += r);
  return grp;
};

export const GARDEN_MODELS = {
  torch, marram, thrift, daisies, sea_lavender: seaLavender, poppies, shrub, little_pine: littlePine,
  kelp, coral_fan: coralFan, coral_dome: coralDome, fence, beach_ball: beachBall,
} satisfies Record<keyof typeof GARDEN_LOOKS, Model>;

void box; void tube;
