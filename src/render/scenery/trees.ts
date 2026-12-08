// Trees and big plants for silhouette and depth, merged into the beach's static scenery:
// wind-shaped pines, coconut palms, birches and rowans, big round bushes.
import * as THREE from "three";
import { C, curve, Geo, M, mix, mul, ribbon, tube, V3, vary, type RGB } from "./geo";

type R = () => number;

function trunk(g: Geo, pts: THREE.Vector3[], r0: number, r1: number, sides: number, paint: (t: number, lp: THREE.Vector3, n: THREE.Vector3) => RGB, sway: (t: number) => number): void {
  const radii = pts.map((_p, i) => r0 + (r1 - r0) * (i / (pts.length - 1)));
  const h0 = pts[0].y, h1 = pts[pts.length - 1].y;
  g.add(tube(pts, radii, sides, true), {
    color: (lp, _wp, n) => paint((lp.y - h0) / Math.max(1e-3, h1 - h0), lp, n),
    mat: (lp) => { const t = (lp.y - h0) / Math.max(1e-3, h1 - h0); return [sway(t), 0, 0, 0.45 + 0.55 * Math.min(1, t * 3)]; },
  });
}

/** A clump of foliage: a flat-shaded lumpy ball, darker beneath, sunlit on top. */
function foliage(g: Geo, c: THREE.Vector3, rx: number, ry: number, leaf: RGB, sway: number, r: R, detail = 1): void {
  const b = new THREE.IcosahedronGeometry(1, detail);
  const p = b.attributes.position;
  const ph = r() * 20;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + Math.sin(x * 5.1 + ph) * Math.sin(z * 4.7 + y * 3.3 + ph) * 0.16;
    p.setXYZ(i, x * rx * k, y * ry * k, z * rx * k);
  }
  const dark = mul(leaf, 0.42), lite = mix(leaf, [1, 0.97, 0.7], 0.22);
  g.add(b, {
    m: M(c.x, c.y, c.z, 0, r() * 6, 0), flat: true,
    color: (lp, _wp, n) => { const up = lp.y / ry * 0.5 + 0.5; return mix(dark, n.y > 0.45 ? lite : leaf, Math.min(1, up * 0.9 + Math.max(0, n.y) * 0.4)); },
    mat: (lp) => [sway * (0.7 + 0.3 * (lp.y / ry)), 0.3, 0, 0.35 + 0.65 * (lp.y / ry * 0.5 + 0.5)],
  });
}

/** A wind-shaped pine: a leaning trunk and flat cloud-like layers of needles. */
export function pine(g: Geo, at: THREE.Vector3, h: number, lean: THREE.Vector2, r: R, leaf: RGB = C(0x3f6e3a)): void {
  const top = V3(at.x + lean.x * h * 0.45, at.y + h * 0.82, at.z + lean.y * h * 0.45);
  const mid = V3(at.x + lean.x * h * 0.05, at.y + h * 0.45, at.z + lean.y * h * 0.05);
  const pts = curve(V3(at.x, at.y - 0.3, at.z), mid, top, 6);
  const bark = C(0x7a5038), barkL = C(0xa8704a);
  trunk(g, pts, h * 0.045, h * 0.018, 7, (t, _lp, n) => mix(mul(bark, 0.8), barkL, Math.max(0, n.x * 0.5 + 0.5) * 0.6 + t * 0.2), (t) => t * t * 1.2);
  // a couple of branches out to the side clouds
  const clouds: [THREE.Vector3, number][] = [];
  clouds.push([top.clone().add(V3(0, h * 0.05, 0)), h * 0.32]);
  for (let i = 0; i < 3; i++) {
    const t = 0.55 + i * 0.12;
    const p = pts[Math.round(t * (pts.length - 1))];
    const a = r() * Math.PI * 2;
    const len = h * (0.22 + r() * 0.12);
    const e = V3(p.x + Math.cos(a) * len + lean.x * len * 0.6, p.y + len * 0.35, p.z + Math.sin(a) * len + lean.y * len * 0.6);
    g.add(tube([p, p.clone().lerp(e, 0.5).add(V3(0, len * 0.12, 0)), e], [h * 0.016, h * 0.012, h * 0.008], 5, false), { color: bark, mat: [t * t, 0, 0, 0.6] });
    clouds.push([e, h * (0.17 + r() * 0.08)]);
  }
  for (const [c, rad] of clouds) {
    foliage(g, c, rad, rad * 0.42, vary(leaf, r(), 0.1), 1.2, r);
    foliage(g, c.clone().add(V3((r() - 0.5) * rad, rad * 0.25, (r() - 0.5) * rad)), rad * 0.65, rad * 0.32, vary(mix(leaf, [0.6, 0.75, 0.3], 0.15), r(), 0.1), 1.3, r, 0);
  }
}

/** A coconut palm: a ringed, curving trunk; drooping feathery fronds; coconuts. */
export function palm(g: Geo, at: THREE.Vector3, h: number, lean: THREE.Vector2, r: R, leaf: RGB = C(0x4f9a38)): void {
  const segs = 10;
  const pt = (t: number) => V3(at.x + lean.x * h * t * t, at.y - 0.2 + h * t, at.z + lean.y * h * t * t);
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segs; i++) pts.push(pt(i / segs));
  const bark = C(0xb08a62), ring = C(0x7a5c40);
  trunk(g, pts, h * 0.026, h * 0.017, 8, (t) => {
    const band = Math.abs(Math.sin(t * h * 9.5));
    return mix(ring, mix(bark, C(0xd2b08a), t * 0.4), Math.min(1, band * 1.6));
  }, (t) => t * t * 1.6);
  const top = pt(1);
  const nf = 11;
  const leafD = mul(leaf, 0.55), leafL = mix(leaf, [0.95, 1, 0.5], 0.25);
  for (let f = 0; f < nf; f++) {
    const ang = (f / nf) * Math.PI * 2 + r() * 0.35;
    const L = h * (0.38 + r() * 0.14);
    const up = f % 3 === 0 ? 0.55 : 0.25;
    const droop = 0.8 + r() * 0.5;
    const dx = Math.cos(ang), dz = Math.sin(ang);
    const rach = (t: number) => V3(top.x + dx * L * t, top.y + up * L * t - droop * L * t * t * 0.85, top.z + dz * L * t);
    const NS = 9;
    const tri: number[] = [], cols: RGB[] = [], mats: [number, number, number, number][] = [];
    for (let s = 0; s < NS; s++) {
      const t0 = s / NS, t1 = (s + 1) / NS;
      const a = rach(t0), b = rach(t1);
      const wl = L * 0.28 * Math.sin(Math.PI * Math.min(1, t0 * 1.05 + 0.1));
      for (const side of [-1, 1]) {
        const sx = -dz * side, sz = dx * side;
        const tip = V3(a.x + sx * wl + dx * wl * 0.45, a.y - wl * 0.5, a.z + sz * wl + dz * wl * 0.45);
        tri.push(a.x, a.y, a.z, b.x, b.y, b.z, tip.x, tip.y, tip.z);
        const c0 = mix(leafD, leaf, 0.3 + t0 * 0.5), c1 = mix(leaf, leafL, t0);
        cols.push(c0, c0, c1);
        const sw0 = 1.6 + t0 * 2.2, sw1 = 1.6 + t1 * 2.2;
        mats.push([sw0, 0.6, 0, 0.6 + 0.4 * t0], [sw1, 0.6, 0, 0.6 + 0.4 * t1], [sw0 + 0.4, 0.7, 0, 0.9]);
      }
    }
    g.tris(tri, cols, mats);
  }
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + r();
    g.add(new THREE.IcosahedronGeometry(h * 0.022, 0), { m: M(top.x + Math.cos(a) * h * 0.025, top.y - h * 0.03, top.z + Math.sin(a) * h * 0.025), color: C(0x6a4a26), mat: [1.6, 0, 0, 0.6], flat: true });
  }
}

/** A birch (white trunk with dark marks) or a rowan (red berries). */
export function birch(g: Geo, at: THREE.Vector3, h: number, r: R, leaf: RGB, berries?: RGB): void {
  const lean = V3((r() - 0.5) * 0.25, 1, (r() - 0.5) * 0.25);
  const top = at.clone().addScaledVector(lean, h * 0.75);
  const pts = curve(V3(at.x, at.y - 0.2, at.z), at.clone().addScaledVector(lean, h * 0.4).add(V3((r() - 0.5) * 0.3, 0, (r() - 0.5) * 0.3)), top, 6);
  const white = berries ? C(0x8a7a6a) : C(0xf0ece2), mark = C(0x3a3430);
  trunk(g, pts, h * 0.03, h * 0.014, 7, (t, lp) => {
    if (berries) return mix(mul(white, 0.8), white, t);
    const m = Math.sin(lp.y * 17 + Math.sin(lp.x * 40) * 2) > 0.82 ? 1 : 0;
    return mix(mix(mul(white, 0.8), white, Math.min(1, t * 2)), mark, m * 0.85 + (t < 0.08 ? 0.5 : 0));
  }, (t) => t * t * 0.8);
  const n = 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r();
    const y = h * (0.5 + r() * 0.4);
    const d = h * (0.1 + r() * 0.1) * (1 - (y / h - 0.5));
    const c = V3(at.x + lean.x * y + Math.cos(a) * d, at.y + y, at.z + lean.z * y + Math.sin(a) * d);
    const rad = h * (0.13 + r() * 0.06);
    foliage(g, c, rad, rad * 0.8, vary(leaf, r(), 0.12), 0.9, r);
    if (berries) {
      for (let k = 0; k < 4; k++) {
        const bb = c.clone().add(V3((r() - 0.5) * rad * 1.4, -rad * 0.5 + r() * rad * 0.4, (r() - 0.5) * rad * 1.4));
        g.add(new THREE.IcosahedronGeometry(h * 0.02, 0), { m: M(bb.x, bb.y, bb.z), color: berries, mat: [0.9, 0.3, 0, 1], flat: true });
      }
    }
  }
}

/** A big round bush (silver-leaved, red-leaved, gorse with yellow flowers...). */
export function bush(g: Geo, at: THREE.Vector3, size: number, r: R, leaf: RGB, flowers?: RGB, nFlowers = 0): void {
  const n = 4 + Math.floor(r() * 3);
  const centres: [THREE.Vector3, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, d = i === 0 ? 0 : size * (0.35 + r() * 0.3);
    const rad = size * (i === 0 ? 0.55 : 0.35 + r() * 0.15);
    const c = V3(at.x + Math.cos(a) * d, at.y + rad * 0.65, at.z + Math.sin(a) * d);
    foliage(g, c, rad, rad * 0.8, vary(leaf, r(), 0.08), 0.35, r);
    centres.push([c, rad]);
  }
  if (flowers) {
    for (let i = 0; i < nFlowers; i++) {
      const [c, rad] = centres[Math.floor(r() * centres.length)];
      const th = r() * Math.PI * 2, ph = r() * 1.3;
      const p = c.clone().add(V3(Math.cos(th) * Math.sin(ph), Math.cos(ph) * 0.8, Math.sin(th) * Math.sin(ph)).multiplyScalar(rad * 0.98));
      g.add(new THREE.OctahedronGeometry(size * 0.045, 0), { m: M(p.x, p.y, p.z, r(), r(), 0), color: flowers, mat: [0.35, 0.5, 0, 1], flat: true });
    }
  }
}

/** A tall clump of broad leaves (banana-like) for the lagoon. */
export function banana(g: Geo, at: THREE.Vector3, h: number, r: R, leaf: RGB = C(0x5aa83c)): void {
  const stem = C(0x8aa050);
  trunk(g, [V3(at.x, at.y - 0.1, at.z), V3(at.x, at.y + h * 0.3, at.z), V3(at.x + 0.05, at.y + h * 0.55, at.z)], h * 0.05, h * 0.035, 6, (t) => mix(mul(stem, 0.7), stem, t), (t) => t * 0.6);
  const top = V3(at.x + 0.05, at.y + h * 0.55, at.z);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + r() * 0.5;
    const dir = V3(Math.cos(a), 0, Math.sin(a));
    const L = h * (0.45 + r() * 0.15);
    const spine = curve(top, top.clone().add(V3(dir.x * L * 0.3, L * 0.55, dir.z * L * 0.3)), top.clone().add(V3(dir.x * L * 0.9, L * 0.25, dir.z * L * 0.9)), 6);
    const ws = spine.map((_p, k) => (k === 0 ? 0.01 : 0.17 * L * Math.sin(Math.PI * (k / (spine.length - 1)) * 0.92 + 0.1)));
    const c = vary(leaf, r(), 0.1);
    g.add(ribbon(spine, ws, V3(-dir.z, 0, dir.x), 0.25), {
      color: (_lp, wp) => mix(mul(c, 0.6), mix(c, [0.95, 1, 0.55], 0.2), Math.min(1, wp.distanceTo(top) / L)),
      mat: (_lp, wp) => [0.4 + Math.min(1, wp.distanceTo(top) / L) * 1.4, 0.7, 0, 0.5 + 0.5 * Math.min(1, wp.distanceTo(top) / L)],
    });
  }
}
