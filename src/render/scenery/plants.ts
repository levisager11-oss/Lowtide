// Plant and seabed shapes for the instanced kits: each is built once per beach at "unit" size
// (root at the origin, about 1 m tall or wide; the instances scale it) into a Geo. Vertex colours
// carry the painterly gradients; aMat says what sways, what glows through and what is tinted.
import * as THREE from "three";
import { C, curve, Geo, M, mix, ribbon, tube, V3, vary, type Mat4, type RGB } from "./geo";

type R = () => number;

const leafMat = (t: number, trans = 0.45, tint = 0): Mat4 => [t, trans, tint, 0.35 + 0.65 * Math.min(1, t * 1.4)];

/** A simple blade: 2 vertices per row, a point at the tip. Spine bends out along `dir`. */
function blade(g: Geo, base: THREE.Vector3, dir: THREE.Vector3, h: number, w: number, lean: number, c0: RGB, c1: RGB, trans: number, tint: number, rows = 3): void {
  const side = V3(-dir.z, 0, dir.x).normalize();
  const pts: number[] = [], cols: RGB[] = [], mats: Mat4[] = [];
  const at = (t: number) => base.clone().add(V3(dir.x * lean * t * t * h, h * t * (1 - 0.18 * lean * t * t), dir.z * lean * t * t * h));
  const row = (t: number) => {
    const p = at(t), ww = w * (1 - t * 0.85);
    return [p.clone().addScaledVector(side, -ww), p.clone().addScaledVector(side, ww)];
  };
  const push = (p: THREE.Vector3, t: number) => { pts.push(p.x, p.y, p.z); cols.push(mix(c0, c1, Math.pow(t, 0.8))); mats.push(leafMat(t, trans, tint)); };
  for (let i = 0; i < rows; i++) {
    const t0 = i / rows, t1 = (i + 1) / rows;
    const [a, b] = row(t0);
    if (i < rows - 1) {
      const [c, d] = row(t1);
      push(a, t0); push(b, t0); push(c, t1);
      push(b, t0); push(d, t1); push(c, t1);
    } else {
      push(a, t0); push(b, t0); push(at(1), 1);
    }
  }
  g.tris(pts, cols, mats);
}

/** Marram grass: a tuft of long thin blades fanning out, a few dry ones. */
export function grassTuft(g: Geo, r: R, base: RGB, tip: RGB, blades = 11, dry: RGB = C(0xd8c48a)): void {
  for (let i = 0; i < blades; i++) {
    const ang = (i / blades) * Math.PI * 2 + r() * 0.7;
    const out = 0.25 + r() * 0.9;
    const dir = V3(Math.cos(ang), 0, Math.sin(ang));
    const h = 0.6 + r() * 0.45;
    const isDry = r() < 0.12;
    const b0 = vary(isDry ? mix(base, dry, 0.6) : base, r(), 0.15), t0 = vary(isDry ? dry : tip, r(), 0.12);
    blade(g, V3(dir.x * 0.03, 0, dir.z * 0.03), dir, h, 0.04 + r() * 0.015, out, b0, t0, 0.55, 1, 3);
  }
}

/** Sea grass / red weed: long soft ribbons that stream in the current. */
export function seaGrass(g: Geo, r: R, base: RGB, tip: RGB, blades = 8): void {
  for (let i = 0; i < blades; i++) {
    const ang = r() * Math.PI * 2;
    const dir = V3(Math.cos(ang), 0, Math.sin(ang));
    blade(g, V3(dir.x * 0.04, 0, dir.z * 0.04), dir, 0.7 + r() * 0.5, 0.025 + r() * 0.01, 0.3 + r() * 0.4, vary(base, r()), vary(tip, r()), 0.5, 1, 4);
  }
}

/** A cushion of leaves dotted with round flower heads (sea pinks, heather, thrift). */
export function cushion(g: Geo, r: R, leaf: RGB, heads: number, headSize = 0.09, stem = 0.12): void {
  const dome = new THREE.IcosahedronGeometry(0.5, 0);
  const p = dome.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const k = 1 + (Math.sin(p.getX(i) * 13 + p.getZ(i) * 7) * 0.08);
    p.setXYZ(i, p.getX(i) * k, Math.max(y, -0.05) * 0.5, p.getZ(i) * k);
  }
  g.add(dome, { color: (lp) => mix(mul2(leaf, 0.55), vary(leaf, 0.5), Math.min(1, (lp.y + 0.05) / 0.3)), mat: (lp) => [0.15 * Math.max(0, lp.y), 0.25, 0, 0.3 + 0.7 * Math.min(1, (lp.y + 0.05) / 0.28)] });
  for (let i = 0; i < heads; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 0.38;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const y = 0.25 * Math.sqrt(Math.max(0, 1 - (d / 0.5) ** 2)) + stem * (0.6 + r() * 0.6);
    // a thin stem
    const sx = x * 0.7, sz = z * 0.7;
    g.tris([sx - 0.008, y * 0.4, sz, sx + 0.008, y * 0.4, sz, x, y, z], [mul2(leaf, 0.8), mul2(leaf, 0.8), leaf], [[0.3, 0.3, 0, 0.6], [0.3, 0.3, 0, 0.6], [1, 0.3, 0, 0.9]]);
    // the head: a little cupped flower facing up and out
    bloom(g, V3(x, y, z), V3(x * 1.2, 1, z * 1.2).normalize(), headSize * (0.85 + r() * 0.4), r() * 6.28, 5);
  }
}

/**
 * One small flower: `n` rounded petals cupped round a domed middle, facing `up`. Petals are
 * tinted (tint mask 1) with a pale edge and a deeper throat; the middle a little darker. 3n triangles.
 */
export function bloom(g: Geo, at: THREE.Vector3, up: THREE.Vector3, size: number, spin: number, n = 5): void {
  const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), up);
  const pts: number[] = [], cols: RGB[] = [], mats: Mat4[] = [];
  const v = new THREE.Vector3();
  const put = (x: number, y: number, z: number, c: RGB, m: Mat4) => { v.set(x, y, z).applyQuaternion(q).add(at); pts.push(v.x, v.y, v.z); cols.push(c); mats.push(m); };
  const throat: RGB = [0.72, 0.66, 0.72], body: RGB = [1, 1, 1], edge: RGB = [1.08, 1.06, 1.06];
  const mid: Mat4 = [1, 0.5, 1, 0.85], pet: Mat4 = [1, 0.7, 1, 1];
  for (let k = 0; k < n; k++) {
    const a = spin + (k / n) * Math.PI * 2, da = (Math.PI / n) * 0.95;
    const c = (t: number, rr: number, y: number) => [Math.cos(a + t) * rr * size, y * size, Math.sin(a + t) * rr * size] as const;
    const o = c(0, 0.18, 0.12), l = c(-da, 0.62, 0.3), tip = c(0, 1.0, 0.5), rt = c(da, 0.62, 0.3);
    // a rounded petal: base, two shoulders and a raised tip
    put(...o, throat, pet); put(...rt, body, pet); put(...tip, edge, pet);
    put(...o, throat, pet); put(...tip, edge, pet); put(...l, body, pet);
    // the middle: a low dome over the petals' bases
    const m0 = c(-Math.PI / n, 0.24, 0.12), m1 = c(Math.PI / n, 0.24, 0.12);
    put(0, 0.26 * size, 0, [0.95, 0.85, 0.6], mid); put(...m0, [0.8, 0.7, 0.55], mid); put(...m1, [0.8, 0.7, 0.55], mid);
  }
  g.tris(pts, cols, mats);
}
const mul2 = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

/** Spikes of flowers on stems (lupins, foxgloves, lavender): tinted heads, green stems and leaves. */
export function spikes(g: Geo, r: R, leaf: RGB, stems = 3, florets = 6): void {
  for (let s = 0; s < stems; s++) {
    const a = r() * Math.PI * 2, d = 0.04 + r() * 0.1;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const h = 0.55 + r() * 0.4;
    const lean = V3(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12);
    const top = V3(x + lean.x, h, z + lean.z);
    g.tris([x - 0.01, 0, z, x + 0.01, 0, z, top.x, top.y * 0.98, top.z], [mul2(leaf, 0.7), mul2(leaf, 0.7), leaf], [[0, 0.3, 0, 0.4], [0, 0.3, 0, 0.4], [1, 0.3, 0, 1]]);
    for (let f = 0; f < florets; f++) {
      const t = 0.45 + (f / florets) * 0.55;
      const fy = h * t;
      const fx = x + lean.x * t * t, fz = z + lean.z * t * t;
      const size = 0.06 * (1.15 - t * 0.7);
      const o = new THREE.ConeGeometry(size, size * 1.5, 4, 1, true);
      g.add(o, { m: M(fx, fy, fz, Math.PI, f * 1.1, 0), color: (lp) => (lp.y < 0 ? [1, 1, 1] : [0.78, 0.74, 0.8]), mat: [t, 0.6, 1, 0.9], flat: true });
    }
  }
  for (let l = 0; l < 4; l++) {
    const a = r() * Math.PI * 2;
    const dir = V3(Math.cos(a), 0, Math.sin(a));
    const spine = curve(V3(0, 0.01, 0), V3(dir.x * 0.12, 0.14, dir.z * 0.12), V3(dir.x * 0.24, 0.06, dir.z * 0.24), 3);
    g.add(ribbon(spine, [0.02, 0.045, 0.035, 0.004], V3(-dir.z, 0, dir.x), 0.2), { color: (lp) => mix(mul2(leaf, 0.6), leaf, Math.min(1, lp.y / 0.12)), mat: [0.2, 0.4, 0, 0.7] });
  }
}

/** Daisies: flat white-petalled heads (tinted) with golden middles on thin stems. */
export function daisies(g: Geo, r: R, leaf: RGB, heads = 6, centre: RGB = C(0xf2b02c)): void {
  for (let i = 0; i < heads; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 0.16;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const h = 0.25 + r() * 0.35;
    const hx = x * 1.6, hz = z * 1.6;
    g.tris([x - 0.006, 0, z, x + 0.006, 0, z, hx, h, hz], [mul2(leaf, 0.7), mul2(leaf, 0.7), leaf], [[0, 0.3, 0, 0.4], [0, 0.3, 0, 0.4], [1, 0.3, 0, 1]]);
    // the head: a fan of petals, tilted a little towards the light
    const tilt = new THREE.Matrix4().makeRotationX(-0.35 - r() * 0.3).premultiply(new THREE.Matrix4().makeRotationY(r() * 6.28));
    const P = 8, R0 = 0.05 + r() * 0.025;
    const pts: number[] = [], cols: RGB[] = [], mats: Mat4[] = [];
    const v = new THREE.Vector3();
    const put = (x0: number, y0: number, z0: number, c: RGB, m: Mat4) => { v.set(x0, y0, z0).applyMatrix4(tilt); pts.push(hx + v.x, h + v.y, hz + v.z); cols.push(c); mats.push(m); };
    for (let k = 0; k < P; k++) {
      const a0 = (k / P) * Math.PI * 2, a1 = a0 + Math.PI / P, a2 = a0 + (2 * Math.PI) / P * 0.9;
      put(0, 0.005, 0, [0.9, 0.88, 0.85], [1, 0.6, 1, 0.8]);
      put(Math.cos(a0 + 0.1) * R0 * 0.5, 0.004, Math.sin(a0 + 0.1) * R0 * 0.5, [1, 1, 1], [1, 0.6, 1, 1]);
      put(Math.cos(a1) * R0, -0.006, Math.sin(a1) * R0, [1, 1, 1], [1, 0.6, 1, 1]);
      put(0, 0.005, 0, [0.9, 0.88, 0.85], [1, 0.6, 1, 0.8]);
      put(Math.cos(a1) * R0, -0.006, Math.sin(a1) * R0, [1, 1, 1], [1, 0.6, 1, 1]);
      put(Math.cos(a2) * R0 * 0.5, 0.004, Math.sin(a2) * R0 * 0.5, [1, 1, 1], [1, 0.6, 1, 1]);
    }
    g.tris(pts, cols, mats);
    const c = new THREE.ConeGeometry(R0 * 0.38, R0 * 0.3, 5, 1, true);
    const m = new THREE.Matrix4().makeTranslation(0, 0.012, 0).premultiply(tilt).premultiply(new THREE.Matrix4().makeTranslation(hx, h, hz));
    g.add(c, { m, color: centre, mat: [1, 0.3, 0, 1], flat: true });
  }
  for (let l = 0; l < 3; l++) {
    const a = r() * Math.PI * 2;
    const dir = V3(Math.cos(a), 0, Math.sin(a));
    const spine = curve(V3(0, 0.01, 0), V3(dir.x * 0.08, 0.08, dir.z * 0.08), V3(dir.x * 0.16, 0.03, dir.z * 0.16), 2);
    g.add(ribbon(spine, [0.015, 0.03, 0.004], V3(-dir.z, 0, dir.x), 0.2), { color: leaf, mat: [0.1, 0.4, 0, 0.6] });
  }
}

/** A rounded shrub of leaf clumps; optional dots of flowers or berries (tinted) on it. */
export function shrub(g: Geo, r: R, leaf: RGB, dots = 0, dotSize = 0.035, clumps = 4): void {
  const dark = mul2(leaf, 0.45), lite = mix(leaf, [1, 1, 0.8], 0.18);
  const tops: THREE.Vector3[] = [];
  for (let i = 0; i < clumps; i++) {
    const a = (i / clumps) * Math.PI * 2 + r() * 0.8, d = i === 0 ? 0 : 0.18 + r() * 0.12;
    const rad = i === 0 ? 0.32 : 0.2 + r() * 0.1;
    const cx = Math.cos(a) * d, cz = Math.sin(a) * d, cy = i === 0 ? 0.36 : 0.18 + r() * 0.15;
    const b = new THREE.IcosahedronGeometry(rad, 1);
    const ph = r() * 10;
    const pp = b.attributes.position;
    for (let k = 0; k < pp.count; k++) {
      const x = pp.getX(k), y = pp.getY(k), z = pp.getZ(k);
      const n = 1 + Math.sin(x * 17 + ph) * Math.sin(z * 15 + y * 9) * 0.12;
      pp.setXYZ(k, x * n, y * n * 0.85, z * n);
    }
    g.add(b, { m: M(cx, cy, cz), flat: true, color: (lp, wp, n) => mix(dark, n.y > 0.3 ? lite : leaf, Math.min(1, Math.max(0, wp.y / 0.55 + n.y * 0.25))), mat: (_lp, wp) => [Math.min(1, wp.y / 0.7) * 0.4, 0.35, 0, Math.min(1, 0.25 + wp.y / 0.55)] });
    tops.push(V3(cx, cy, cz).setY(cy), V3(rad, 0, 0));
  }
  // short trunk
  g.add(new THREE.CylinderGeometry(0.03, 0.05, 0.22, 5, 1, true), { m: M(0, 0.11, 0), color: C(0x6a5038), mat: [0, 0, 0, 0.4] });
  for (let i = 0; i < dots; i++) {
    const k = Math.floor(r() * clumps);
    const c = tops[k * 2], rad = tops[k * 2 + 1].x;
    const th = r() * Math.PI * 2, ph = r() * 1.2;
    const n = V3(Math.cos(th) * Math.sin(ph), Math.cos(ph), Math.sin(th) * Math.sin(ph));
    const p = c.clone().addScaledVector(n, rad * 0.95);
    if (p.y < 0.12) continue;
    g.add(new THREE.OctahedronGeometry(dotSize * (0.8 + r() * 0.4), 0), { m: M(p.x, p.y, p.z, r(), r(), 0), color: [1, 1, 1], mat: [Math.min(1, p.y / 0.7) * 0.4, 0.5, 1, 1], flat: true });
  }
}

/** A rosette of fleshy pointed leaves (ice plant, agave, sedum); tips tinted. */
export function rosette(g: Geo, r: R, leaf: RGB, leaves = 11, tall = 0.5): void {
  for (let i = 0; i < leaves; i++) {
    const ring = i < leaves * 0.6 ? 0 : 1;
    const a = (i / leaves) * Math.PI * 2 * 2.618;
    const len = ring ? 0.24 + r() * 0.08 : 0.4 + r() * 0.12;
    const up = ring ? 0.75 + r() * 0.3 : 0.35 + r() * 0.3;
    const dir = V3(Math.cos(a) * Math.cos(up), Math.sin(up) * tall * 2, Math.sin(a) * Math.cos(up)).normalize();
    const side = V3(-Math.sin(a), 0, Math.cos(a));
    const w = 0.055;
    const tip = dir.clone().multiplyScalar(len);
    const mid = dir.clone().multiplyScalar(len * 0.4);
    const top = V3(0, 1, 0).sub(dir.clone().multiplyScalar(dir.y)).normalize().multiplyScalar(0.025);
    const l = mid.clone().addScaledVector(side, -w), rr = mid.clone().addScaledVector(side, w), ridge = mid.clone().add(top);
    const base = V3(0, 0.02, 0);
    const c0 = mul2(leaf, 0.7), c1 = leaf;
    // a thick leaf: two upper faces meeting along a ridge, and the underside
    const pts = [
      base.x, base.y, base.z, l.x, l.y, l.z, ridge.x, ridge.y, ridge.z,
      base.x, base.y, base.z, ridge.x, ridge.y, ridge.z, rr.x, rr.y, rr.z,
      l.x, l.y, l.z, tip.x, tip.y, tip.z, ridge.x, ridge.y, ridge.z,
      ridge.x, ridge.y, ridge.z, tip.x, tip.y, tip.z, rr.x, rr.y, rr.z,
      base.x, base.y, base.z, rr.x, rr.y, rr.z, l.x, l.y, l.z,
      l.x, l.y, l.z, rr.x, rr.y, rr.z, tip.x, tip.y, tip.z,
    ];
    const cols: RGB[] = [], mats: Mat4[] = [];
    for (let k = 0; k < pts.length / 3; k++) {
      const isTip = pts[k * 3] === tip.x && pts[k * 3 + 2] === tip.z;
      cols.push(isTip ? [1, 1, 1] : k % 3 === 0 && k < 6 ? c0 : c1);
      mats.push([0.08, 0.3, isTip ? 1 : 0, isTip ? 1 : 0.7]);
    }
    g.tris(pts, cols, mats);
  }
}

/** Creeping plant: runners spreading flat over the sand with little leaves and a few flowers. */
export function creeper(g: Geo, r: R, leaf: RGB, flowers = 6, petals = 7): void {
  const runners = 5;
  const spots: THREE.Vector3[] = [];
  for (let i = 0; i < runners; i++) {
    const a = (i / runners) * Math.PI * 2 + r() * 0.6;
    let p = V3(0, 0.015, 0);
    let dir = a;
    const len = 0.35 + r() * 0.2;
    for (let s = 0; s < 3; s++) {
      dir += (r() - 0.5) * 0.8;
      const q = p.clone().add(V3(Math.cos(dir) * len * 0.33, 0, Math.sin(dir) * len * 0.33));
      q.y = 0.02 + 0.03 * Math.sin(s * 1.7);
      // two leaves at each node: fleshy little diamonds
      for (const sd of [-1, 1]) {
        const la = dir + sd * 1.0;
        const lx = q.x + Math.cos(la) * 0.06, lz = q.z + Math.sin(la) * 0.06;
        const mx = (q.x + lx) / 2 + Math.cos(la + 1.57) * 0.02, mz = (q.z + lz) / 2 + Math.sin(la + 1.57) * 0.02;
        const nx = (q.x + lx) / 2 - Math.cos(la + 1.57) * 0.02, nz = (q.z + lz) / 2 - Math.sin(la + 1.57) * 0.02;
        const c = vary(leaf, r(), 0.15);
        g.tris([q.x, q.y, q.z, mx, q.y + 0.03, mz, lx, q.y + 0.015, lz, q.x, q.y, q.z, lx, q.y + 0.015, lz, nx, q.y + 0.02, nz], [mul2(c, 0.75), c, c, mul2(c, 0.75), c, c], [0.1, 0.4, 0, 0.75]);
      }
      p = q;
      spots.push(q.clone());
    }
  }
  for (let i = 0; i < flowers && spots.length; i++) {
    const s = spots[Math.floor(r() * spots.length)];
    const R0 = 0.04 + r() * 0.02, cy = s.y + 0.04;
    const pts: number[] = [], cols: RGB[] = [];
    for (let k = 0; k < petals; k++) {
      const a0 = (k / petals) * Math.PI * 2, a1 = ((k + 0.5) / petals) * Math.PI * 2, a2 = ((k + 1) / petals) * Math.PI * 2;
      pts.push(s.x, cy - 0.005, s.z, s.x + Math.cos(a0) * R0 * 0.6, cy, s.z + Math.sin(a0) * R0 * 0.6, s.x + Math.cos(a1) * R0, cy + 0.012, s.z + Math.sin(a1) * R0);
      pts.push(s.x, cy - 0.005, s.z, s.x + Math.cos(a1) * R0, cy + 0.012, s.z + Math.sin(a1) * R0, s.x + Math.cos(a2) * R0 * 0.6, cy, s.z + Math.sin(a2) * R0 * 0.6);
      for (let j = 0; j < 6; j++) cols.push(j % 3 === 0 ? [1, 0.9, 0.5] : [1, 1, 1]);
    }
    g.tris(pts, cols, [0.1, 0.6, 1, 1]);
  }
}

/** A fern: arching fronds of leaflets. */
export function fern(g: Geo, r: R, leaf: RGB, fronds = 7): void {
  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * Math.PI * 2 + r() * 0.5;
    const dir = V3(Math.cos(a), 0, Math.sin(a));
    const L = 0.6 + r() * 0.3;
    const pts = curve(V3(0, 0, 0), V3(dir.x * L * 0.35, L * 0.75, dir.z * L * 0.35), V3(dir.x * L * 0.9, L * 0.25, dir.z * L * 0.9), 6);
    const side = V3(-dir.z, 0, dir.x);
    const tri: number[] = [], cols: RGB[] = [], mats: Mat4[] = [];
    const c = vary(leaf, r(), 0.12);
    for (let i = 1; i < pts.length - 1; i++) {
      const t = i / (pts.length - 1);
      const p = pts[i], q = pts[i + 1];
      const wl = 0.14 * Math.sin(Math.PI * Math.min(1, t * 1.05)) + 0.02;
      for (const sd of [-1, 1]) {
        const tip = p.clone().addScaledVector(side, sd * wl).add(V3(dir.x * wl * 0.4, -wl * 0.25, dir.z * wl * 0.4));
        tri.push(p.x, p.y, p.z, q.x, q.y, q.z, tip.x, tip.y, tip.z);
        const cc = mix(mul2(c, 0.65), mix(c, [0.9, 1, 0.6], 0.15), t);
        cols.push(cc, cc, mix(cc, [1, 1, 0.8], 0.12));
        mats.push(leafMat(t, 0.55), leafMat(t, 0.55), leafMat(t, 0.55));
      }
    }
    g.tris(tri, cols, mats);
  }
}

/** Reeds: tall stalks, some with brown cattail heads (tinted), long leaves. */
export function reeds(g: Geo, r: R, leaf: RGB, head: RGB = [1, 1, 1], stalks = 7): void {
  for (let i = 0; i < stalks; i++) {
    const a = r() * Math.PI * 2, d = r() * 0.12;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const h = 0.9 + r() * 0.6;
    const dir = V3(Math.cos(a), 0, Math.sin(a));
    blade(g, V3(x, 0, z), dir, h, 0.014, 0.12, mul2(leaf, 0.7), mix(leaf, [0.9, 0.9, 0.7], 0.2), 0.45, 0, 3);
    if (i % 2 === 0) {
      const top = V3(x + dir.x * 0.12 * h * 0.8, h * 0.82, z + dir.z * 0.12 * h * 0.8);
      g.add(new THREE.CylinderGeometry(0.03, 0.03, 0.16, 6, 1), { m: M(top.x, top.y, top.z, 0.1 * dir.z, 0, -0.1 * dir.x), color: head, mat: [0.85, 0.2, 1, 1] });
    }
  }
  for (let i = 0; i < 5; i++) {
    const a = r() * Math.PI * 2, dir = V3(Math.cos(a), 0, Math.sin(a));
    blade(g, V3(0, 0, 0), dir, 0.6 + r() * 0.4, 0.03, 0.6, mul2(leaf, 0.6), leaf, 0.5, 0, 3);
  }
}

/** Broad tropical leaves on stalks (elephant ears, banana-like). */
export function broadleaf(g: Geo, r: R, leaf: RGB, leaves = 6): void {
  for (let i = 0; i < leaves; i++) {
    const a = (i / leaves) * Math.PI * 2 + r() * 0.6;
    const dir = V3(Math.cos(a), 0, Math.sin(a));
    const h = 0.45 + r() * 0.35;
    const stalkTop = V3(dir.x * 0.18, h, dir.z * 0.18);
    g.add(tube([V3(0, 0, 0), V3(dir.x * 0.05, h * 0.5, dir.z * 0.05), stalkTop], [0.02, 0.016, 0.012], 4, false), { color: mul2(leaf, 0.8), mat: (lp) => [lp.y / h, 0.3, 0, 0.5 + 0.5 * lp.y / h] });
    const L = 0.5 + r() * 0.25;
    const spine = curve(stalkTop, stalkTop.clone().add(V3(dir.x * L * 0.5, L * 0.2, dir.z * L * 0.5)), stalkTop.clone().add(V3(dir.x * L, -L * 0.25, dir.z * L)), 5);
    const ws = spine.map((_p, k) => 0.2 * L * Math.sin(Math.PI * (k / (spine.length - 1)) * 0.95 + 0.12));
    const c = vary(leaf, r(), 0.12);
    g.add(ribbon(spine, ws, V3(-dir.z, 0, dir.x), 0.35), { color: (lp, wp) => mix(mul2(c, 0.75), mix(c, [0.95, 1, 0.6], 0.15), Math.min(1, wp.distanceTo(stalkTop) / L)), mat: (lp, wp) => leafMat(Math.min(1, wp.y / (h + 0.3)), 0.7) });
  }
}

// ---------------------------------------------------------------------------------------------
// Seabed

/** Branching coral (antler-like): tinted, pale tips. */
export function branchCoral(g: Geo, r: R, depth = 3): void {
  const grow = (p: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, d: number) => {
    const end = p.clone().addScaledVector(dir, len);
    const mid = p.clone().lerp(end, 0.5).add(V3((r() - 0.5) * len * 0.2, 0, (r() - 0.5) * len * 0.2));
    g.add(tube([p, mid, end], [rad, rad * 0.85, rad * 0.7], 4, d === 0), {
      color: (_lp, wp) => mix([0.75, 0.72, 0.7], [1.15, 1.12, 1.08], Math.min(1, wp.y / 0.55)),
      mat: (_lp, wp) => [Math.min(1, wp.y / 0.6) * 0.15, 0.3, 1, Math.min(1, 0.4 + wp.y / 0.5)],
    });
    if (d === 0) return;
    const n = d >= 2 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const nd = dir.clone().add(V3(Math.cos(a) * 0.7, 0.15, Math.sin(a) * 0.7)).normalize();
      grow(end, nd, len * 0.72, rad * 0.7, d - 1);
    }
  };
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + r();
    grow(V3(Math.cos(a) * 0.05, -0.02, Math.sin(a) * 0.05), V3(Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5).normalize(), 0.24, 0.07, depth - 1);
  }
}

/** A round lumpy coral head with grooves (brain coral) or knobs. */
export function headCoral(g: Geo, r: R): void {
  const b = new THREE.IcosahedronGeometry(0.5, 1);
  const p = b.attributes.position;
  const ph = r() * 10;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const groove = Math.sin(x * 22 + Math.sin(z * 9 + ph) * 2.2) * 0.025;
    const k = 1 + groove;
    x *= k; z *= k; y = Math.max(y * k * 0.7, -0.08);
    p.setXYZ(i, x, y, z);
  }
  g.add(b, {
    color: (lp) => { const s = Math.sin(lp.x * 22 + Math.sin(lp.z * 9 + ph) * 2.2); return mix([0.72, 0.68, 0.66], [1.1, 1.08, 1.05], 0.5 + 0.5 * s); },
    mat: (lp) => [0, 0.2, 1, Math.min(1, 0.45 + lp.y * 1.6)],
  });
}

/** Finger / tube corals: a cluster of upright tubes with open tops. */
export function tubeCoral(g: Geo, r: R, n = 7): void {
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 0.22;
    const h = 0.2 + r() * 0.35;
    const lx = (r() - 0.5) * 0.12, lz = (r() - 0.5) * 0.12;
    const pts = [V3(Math.cos(a) * d, -0.02, Math.sin(a) * d), V3(Math.cos(a) * d + lx * 0.5, h * 0.5, Math.sin(a) * d + lz * 0.5), V3(Math.cos(a) * d + lx, h, Math.sin(a) * d + lz)];
    const rad = 0.035 + r() * 0.02;
    g.add(tube(pts, [rad * 0.8, rad, rad * 1.15], 5, false), {
      color: (_lp, wp) => mix([0.8, 0.78, 0.76], [1.15, 1.1, 1.05], Math.min(1, wp.y / h)),
      mat: (_lp, wp) => [Math.min(1, wp.y / 0.5) * 0.3, 0.35, 1, Math.min(1, 0.4 + wp.y / h)],
    });
    // the opening: a darker cap set a little inside
    const top = pts[2];
    g.add(new THREE.CircleGeometry(rad * 1.05, 5), { m: M(top.x, top.y - 0.01, top.z, -Math.PI / 2, 0, 0), color: [0.35, 0.3, 0.32], mat: [0.3, 0.2, 1, 0.5] });
  }
}

/** A sea fan: a flat lacy fan on a short stalk, swaying. */
export function seaFan(g: Geo, r: R): void {
  const pts: number[] = [], cols: RGB[] = [], mats: Mat4[] = [];
  const ribs = 9;
  const base = V3(0, 0.05, 0);
  for (let i = 0; i < ribs; i++) {
    const a0 = -1.1 + (i / ribs) * 2.2, a1 = -1.1 + ((i + 1) / ribs) * 2.2;
    const r0 = 0.45 + r() * 0.1, r1 = 0.45 + r() * 0.1;
    const p0 = V3(Math.sin(a0) * r0, 0.05 + Math.cos(a0) * r0, 0), p1 = V3(Math.sin(a1) * r1, 0.05 + Math.cos(a1) * r1, 0);
    const m0 = base.clone().lerp(p0, 0.55), m1 = base.clone().lerp(p1, 0.55);
    for (const [a, b, c] of [[base, m0, m1], [m0, p0, p1], [m0, p1, m1]]) {
      pts.push(a.x, a.y, a.z + Math.sin(a.x * 6) * 0.03, b.x, b.y, b.z + Math.sin(b.x * 6) * 0.03, c.x, c.y, c.z + Math.sin(c.x * 6) * 0.03);
      for (const v of [a, b, c]) { const t = Math.min(1, v.distanceTo(base) / 0.5); cols.push(mix([0.7, 0.66, 0.66], [1.1, 1.05, 1.05], t)); mats.push([t, 0.6, 1, 0.5 + 0.5 * t]); }
    }
  }
  g.tris(pts, cols, mats);
}

/** Kelp: a tall ribbon frond with little floats. */
export function kelp(g: Geo, r: R, leaf: RGB, fronds = 3): void {
  for (let f = 0; f < fronds; f++) {
    const a = r() * Math.PI * 2;
    const dir = V3(Math.cos(a), 0, Math.sin(a));
    const h = 1.1 + r() * 0.6;
    const spine: THREE.Vector3[] = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      spine.push(V3(dir.x * 0.25 * t * t + Math.sin(t * 5 + a) * 0.06, h * t, dir.z * 0.25 * t * t + Math.cos(t * 4 + a) * 0.06));
    }
    const ws = spine.map((_p, i) => 0.02 + 0.06 * Math.sin(Math.PI * Math.min(1, (i / 6) * 1.1)));
    g.add(ribbon(spine, ws, V3(-dir.z, 0, dir.x), 0.15), { color: (lp) => mix(mul2(leaf, 0.6), mix(leaf, [0.9, 0.8, 0.3], 0.25), lp.y / h), mat: (lp) => [lp.y / h, 0.6, 0, 0.4 + 0.6 * lp.y / h] });
    const fl = spine[3];
    g.add(new THREE.IcosahedronGeometry(0.035, 0), { m: M(fl.x, fl.y, fl.z), color: mix(leaf, [0.9, 0.8, 0.3], 0.5), mat: [0.5, 0.4, 0, 1] });
  }
}

/** A sea anemone: a squat column with a crown of soft tentacles (tinted, may glow). */
export function anemone(g: Geo, r: R): void {
  g.add(new THREE.CylinderGeometry(0.1, 0.13, 0.12, 8, 1, false), { m: M(0, 0.05, 0), color: [0.55, 0.5, 0.55], mat: [0, 0.3, 0.6, 0.6] });
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const ring = i % 2 ? 0.07 : 0.095;
    const s = V3(Math.cos(a) * ring, 0.11, Math.sin(a) * ring);
    const e = V3(Math.cos(a) * (ring + 0.12), 0.2 + r() * 0.08, Math.sin(a) * (ring + 0.12));
    g.add(tube(curve(s, V3(s.x * 1.4, 0.22, s.z * 1.4), e, 3), [0.016, 0.014, 0.01, 0.006], 4, true), { color: (lp) => mix([0.8, 0.8, 0.8], [1.2, 1.2, 1.2], Math.min(1, (lp.y - 0.1) / 0.15)), mat: (lp) => [Math.min(1, (lp.y - 0.1) / 0.15), 0.7, 1, 1] });
  }
}

/** A sea pen: a feathery quill on a stalk (tinted, may glow). */
export function seaPen(g: Geo, r: R): void {
  const h = 0.5 + r() * 0.15;
  g.add(new THREE.CylinderGeometry(0.012, 0.02, h * 0.4, 5, 1, true), { m: M(0, h * 0.2, 0), color: [0.7, 0.65, 0.6], mat: [0.2, 0.3, 0.4, 0.7] });
  const pts: number[] = [], cols: RGB[] = [], mats: Mat4[] = [];
  for (let i = 0; i < 8; i++) {
    const t0 = 0.4 + (i / 8) * 0.6, t1 = 0.4 + ((i + 1) / 8) * 0.6;
    const w = 0.07 * Math.sin(Math.PI * (i + 0.5) / 8);
    for (const sd of [-1, 1]) {
      pts.push(0, h * t0, 0, 0, h * t1, 0, sd * w, h * (t0 + t1) * 0.5 - 0.02, 0.02);
      for (let k = 0; k < 3; k++) { cols.push(k === 2 ? [1.2, 1.2, 1.2] : [0.85, 0.85, 0.85]); mats.push([t1, 0.7, 1, 1]); }
    }
  }
  g.tris(pts, cols, mats);
}

/** A sea urchin: a dark ball with spines. Tinted. */
export function urchin(g: Geo, r: R): void {
  g.add(new THREE.IcosahedronGeometry(0.1, 0), { m: M(0, 0.06, 0, 0, 0, 0, 1, 0.75, 1), color: [0.8, 0.8, 0.8], mat: [0, 0.1, 1, 0.8], flat: true });
  const ico = new THREE.IcosahedronGeometry(1, 0);
  const p = ico.attributes.position;
  const seen = new Set<string>();
  for (let i = 0; i < p.count; i++) {
    const d = V3(p.getX(i), p.getY(i), p.getZ(i)).normalize();
    const key = d.toArray().map((v) => v.toFixed(2)).join();
    if (seen.has(key) || d.y < -0.4) continue;
    seen.add(key);
    const s = V3(0, 0.06, 0).addScaledVector(d, 0.07);
    const e = V3(0, 0.06, 0).addScaledVector(d, 0.2 + r() * 0.05);
    g.add(new THREE.ConeGeometry(0.012, 1, 3, 1, true), { m: new THREE.Matrix4().compose(s.clone().lerp(e, 0.5), new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d), V3(1, s.distanceTo(e), 1)), color: [0.6, 0.6, 0.6], mat: [0, 0, 1, 0.9] });
  }
  ico.dispose();
}

/** A starfish: five plump arms. Tinted. */
export function starfish(g: Geo, r: R): void {
  const pts: number[] = [], cols: RGB[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + (r() - 0.5) * 0.2, a0 = a - Math.PI / 5, a1 = a + Math.PI / 5;
    const len = 0.17 + r() * 0.03;
    const tip = [Math.cos(a) * len, 0.01, Math.sin(a) * len];
    const l = [Math.cos(a0) * 0.05, 0.012, Math.sin(a0) * 0.05], rr = [Math.cos(a1) * 0.05, 0.012, Math.sin(a1) * 0.05];
    const top = [Math.cos(a) * 0.04, 0.04, Math.sin(a) * 0.04];
    pts.push(0, 0.045, 0, ...l, ...top, 0, 0.045, 0, ...top, ...rr, ...l, ...tip, ...top, ...top, ...tip, ...rr);
    for (let k = 0; k < 12; k++) cols.push(k % 3 === 1 && k >= 6 ? [0.85, 0.85, 0.85] : [1, 1, 1]);
  }
  g.tris(pts, cols, [0, 0.2, 1, 1]);
}

/** A smooth pebble or cobble (flat-shaded low poly). Optional mossy top. */
export function pebble(g: Geo, r: R, moss?: RGB): void {
  const b = new THREE.IcosahedronGeometry(0.5, 0);
  const p = b.attributes.position;
  const sx = 0.8 + r() * 0.4, sz = 0.8 + r() * 0.4;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + Math.sin(x * 5 + r() * 0.2) * 0.04;
    p.setXYZ(i, x * sx * k, Math.max(y * 0.5, -0.1), z * sz * k);
  }
  g.add(b, {
    flat: true,
    color: (lp, _wp, n) => {
      const base: RGB = mix([0.62, 0.6, 0.64], [1.08, 1.06, 1.0], Math.min(1, Math.max(0, lp.y / 0.25 + 0.4)));
      return moss && n.y > 0.55 ? mix(base, moss, 0.75) : base;
    },
    mat: (lp, _wp, n) => [0, 0, moss && n.y > 0.55 ? 0 : 1, Math.min(1, 0.5 + lp.y * 2)],
  });
}

/** A seashell lying on the sand. Tinted. */
export function shell(g: Geo, _r: R): void {
  const s = new THREE.SphereGeometry(0.06, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);
  const p = s.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const a = Math.atan2(z, x);
    p.setXYZ(i, x, p.getY(i) * 0.5 * (1 + 0.15 * Math.cos(a * 8)), z * 1.15);
  }
  g.add(s, { color: (lp) => mix([0.85, 0.82, 0.8], [1.1, 1.05, 1.0], 0.5 + 0.5 * Math.cos(Math.atan2(lp.z, lp.x) * 8)), mat: [0, 0.1, 1, 1] });
}
