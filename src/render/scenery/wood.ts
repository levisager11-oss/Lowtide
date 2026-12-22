// Woodwork with personality: the boardwalk down from the hut, rope-and-post fences along the dune
// foot, old groyne posts and a jetty running into the sea, a beached rowing boat, a signpost,
// lobster pots, a bird perch, and torches and lanterns (their flames go into the glow mesh).
import * as THREE from "three";
import { hash2 } from "../../core/noise";
import { beam, C, curve, Geo, M, mix, mul, SURF, tube, V3, vary, type RGB } from "./geo";

type R = () => number;
/** Toy scale of the woodwork laid along paths (boards, posts, ropes): chunky, to match the toy-scale castles. */
const K = 1.6;
export type Ground = (x: number, z: number) => number;

export const PAINT = {
  red: C(0xc8442f), cream: C(0xf4ede0), mint: C(0x8fcfc0), teal: C(0x1f5d66), orange: C(0xf28c28), yellow: C(0xf6c445), rope: C(0xc9a66b),
};
const WOOD = C(0xb4906a), WOOD_D = C(0x7e6248), WOOD_B = C(0xd6c2a2);

/** Weathered wood: per piece a slightly different tone. */
export const woodTone = (r: number, dark = 0): RGB => mix(mix(WOOD, WOOD_B, r * 0.6), WOOD_D, dark);

/** How finely woodwork is made: 0 sharp edges and few sides, 1 and 2 edges taken off, rounder posts. */
let fine = 1;
export const setWoodDetail = (q: number): void => { fine = q; };
let nth = 0;

export function plank(g: Geo, m: THREE.Matrix4, w: number, h: number, d: number, c: RGB, sway = 0): void {
  g.add(beam(w, h, d, fine ? Math.min(w, h, d) * 0.28 : 0, (nth++ * 0.618) % 3), {
    m,
    color: (_lp, _wp, n) => (n.y > 0.5 ? mix(c, [1, 0.96, 0.88], 0.12) : n.y < -0.5 ? mul(c, 0.6) : mul(c, 0.9)),
    mat: [sway, 0, 0, 1], surf: [SURF.WOOD, 1, 1],
  });
}

/** A round post with its head taken off to a soft edge. */
function stake(rad: number, h: number, sides: number): THREE.BufferGeometry {
  const r0 = rad * 0.92, e = rad * 0.22;
  const g = new THREE.LatheGeometry([new THREE.Vector2(rad, -h / 2), new THREE.Vector2(rad * 0.96, 0), new THREE.Vector2(r0, h / 2 - e), new THREE.Vector2(r0 - e, h / 2 - e * 0.15), new THREE.Vector2(0.0001, h / 2)], sides);
  // (lathe runs its uv the same way as a cylinder's: round, then up; make "up" go by height)
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setY(i, p.getY(i) / h + 0.5);
  return g;
}

export function post(g: Geo, x: number, y0: number, z: number, h: number, rad: number, c: RGB, lean = new THREE.Vector2(), sides = 7, cap: RGB | null = null): THREE.Vector3 {
  const top = V3(x + lean.x * h, y0 + h, z + lean.y * h);
  sides = [Math.min(sides, 6), sides + 1, sides + 4][fine];
  const geo = fine ? stake(rad, h + 0.3, sides) : new THREE.CylinderGeometry(rad * 0.92, rad, h + 0.3, sides, 2);
  const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), V3(lean.x, 1, lean.y).normalize());
  const m = new THREE.Matrix4().compose(V3(x + lean.x * h * 0.5, y0 + (h - 0.3) / 2, z + lean.y * h * 0.5), q, V3(1, 1, 1));
  g.add(geo, {
    m, surf: [SURF.WOOD, 6.28 * rad, h + 0.3],
    color: (lp, wp, n) => {
      const t = (lp.y + (h + 0.3) / 2) / (h + 0.3);
      let cc = mix(mul(c, 0.7), c, Math.min(1, t * 1.5));
      if (cap && t > 0.86) cc = cap;
      if (n.y > 0.8) cc = mix(cc, [1, 0.95, 0.85], 0.15);
      void wp;
      return cc;
    },
    mat: (lp) => [0, 0, 0, Math.min(1, 0.4 + (lp.y + h / 2) / h)],
  });
  return top;
}

/** A torch or lantern on top of a post: returns where its light sits. */
export function lamp(g: Geo, glow: Geo, at: THREE.Vector3, kind: "torch" | "lantern", h = 1.15): THREE.Vector3 {
  if (kind === "torch") {
    // a bamboo pole with a woven cup and a flame
    const pole = C(0xc8a868);
    g.add(new THREE.CylinderGeometry(0.03, 0.035, h + 0.3, 6, 4), {
      m: M(at.x, at.y + (h - 0.3) / 2, at.z),
      color: (lp) => (Math.abs(Math.sin((lp.y + 2) * 11)) < 0.12 ? mul(pole, 0.6) : pole), mat: [0, 0, 0, 1], surf: [SURF.WOOD, 0.2, h],
    });
    g.add(new THREE.CylinderGeometry(0.075, 0.04, 0.16, 7, 1, true), { m: M(at.x, at.y + h, at.z), color: C(0x7a5632), mat: [0, 0, 0, 0.8], surf: [SURF.FUR, 0.4, 0.16] });
    const f = V3(at.x, at.y + h + 0.15, at.z);
    glow.add(new THREE.ConeGeometry(0.06, 0.22, 6, 1), { m: M(f.x, f.y, f.z), color: (lp) => mix([1.0, 0.45, 0.08], [1.0, 0.86, 0.45], Math.min(1, Math.max(0, 0.5 - lp.y * 3))), mat: [0, 0, 0, 1] });
    glow.add(new THREE.ConeGeometry(0.04, 0.3, 5, 1), { m: M(f.x, f.y + 0.04, f.z, 0, 0.6, 0), color: [1.0, 0.6, 0.15], mat: [0, 0, 0, 1] });
    return f;
  }
  // a post with an arm and a hanging lantern (cream frame, warm glass)
  const top = post(g, at.x, at.y, at.z, h, 0.05, woodTone(0.3), new THREE.Vector2(), 6);
  g.add(beam(0.34, 0.04, 0.04, fine ? 0.012 : 0, 0.4), { m: M(top.x + 0.15, top.y - 0.05, top.z), color: woodTone(0.2, 0.2), mat: [0, 0, 0, 1], surf: [SURF.WOOD, 1, 1] });
  const L = V3(top.x + 0.28, top.y - 0.25, top.z);
  g.add(new THREE.ConeGeometry(0.09, 0.08, 4, 1), { m: M(L.x, L.y + 0.14, L.z, 0, Math.PI / 4, 0), color: PAINT.teal, mat: [0, 0, 0, 1], flat: true });
  g.add(new THREE.BoxGeometry(0.13, 0.025, 0.13), { m: M(L.x, L.y - 0.1, L.z), color: PAINT.teal, mat: [0, 0, 0, 1], flat: true });
  for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) g.add(new THREE.BoxGeometry(0.015, 0.2, 0.015), { m: M(L.x + dx * 0.055, L.y, L.z + dz * 0.055), color: PAINT.cream, mat: [0, 0, 0, 1] });
  glow.add(new THREE.BoxGeometry(0.1, 0.17, 0.1), { m: M(L.x, L.y, L.z), color: (lp) => mix([1, 0.6, 0.25], [1, 0.9, 0.6], 0.5 + lp.y * 3), mat: [0, 0, 0, 1] });
  return L;
}

/** A boardwalk along `path` (xz points), `w` wide, resting a little above the ground. */
export function boardwalk(g: Geo, path: THREE.Vector2[], w: number, ground: Ground, r: R): void {
  // resample the path every plank
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    const n = Math.max(1, Math.round(a.distanceTo(b) / (0.17 * K)));
    for (let k = 0; k < n; k++) pts.push(a.clone().lerp(b, k / n));
  }
  pts.push(path[path.length - 1].clone());
  // heights: the ground, smoothed so the walk runs in gentle waves
  const hs = pts.map((p) => ground(p.x, p.y));
  for (let it = 0; it < 6; it++) for (let i = 1; i < hs.length - 1; i++) hs[i] = (hs[i - 1] + hs[i] * 2 + hs[i + 1]) / 4;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[Math.min(pts.length - 1, i + 1)], o = pts[Math.max(0, i - 1)];
    const dir = q.clone().sub(o).normalize();
    const yaw = Math.atan2(dir.x, dir.y);
    const y = Math.max(hs[i], ground(p.x, p.y) + 0.02) + 0.07 * K;
    const missing = hash2(i, 7, 3) < 0.03;
    if (missing) continue;
    const tilt = (r() - 0.5) * 0.04;
    plank(g, M(p.x, y, p.y, tilt, yaw, (r() - 0.5) * 0.03, 1, 1, 1, "YXZ"), w * (0.96 + r() * 0.06), 0.035 * K, 0.14 * K, woodTone(r(), r() < 0.15 ? 0.3 : 0));
    // stringers and short posts every so often
    if (i % 6 === 0 && i < pts.length - 1) {
      const side = V3(dir.y, 0, -dir.x);
      for (const sd of [-1, 1]) {
        const sx = p.x + side.x * sd * w * 0.42, sz = p.y + side.z * sd * w * 0.42;
        post(g, sx, ground(sx, sz) - 0.05, sz, y - ground(sx, sz) + 0.02, 0.045 * K, woodTone(0.2, 0.25), new THREE.Vector2(), 5);
      }
    }
  }
}

/** Posts with a sagging rope between them along `path`. */
export function ropeFence(g: Geo, path: THREE.Vector2[], ground: Ground, r: R, spacing = 1.5 * K, h = 0.7 * 1.5): THREE.Vector3[] {
  const tops: THREE.Vector3[] = [];
  let prev: THREE.Vector3 | null = null, prev2: THREE.Vector3 | null = null;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    const n = Math.max(1, Math.round(a.distanceTo(b) / spacing));
    for (let k = 0; k < (i === path.length - 2 ? n + 1 : n); k++) {
      const p = a.clone().lerp(b, k / n);
      p.x += (r() - 0.5) * 0.15; p.y += (r() - 0.5) * 0.15;
      const lean = new THREE.Vector2((r() - 0.5) * 0.16, (r() - 0.5) * 0.16);
      const hh = h * (0.85 + r() * 0.3);
      const top = post(g, p.x, ground(p.x, p.y) - 0.02, p.y, hh, 0.04 * K, woodTone(r(), 0.1), lean, 6);
      const ropeAt = top.clone().add(V3(0, -0.12, 0));
      const lowAt = V3(p.x + lean.x * hh * 0.5, ground(p.x, p.y) + hh * 0.45, p.y + lean.y * hh * 0.5);
      if (prev && prev2) {
        for (const [s, e] of [[prev, ropeAt], [prev2, lowAt]] as const) {
          const mid = s.clone().lerp(e, 0.5); mid.y -= 0.18 + s.distanceTo(e) * 0.04;
          g.add(tube(curve(s, mid, e, 5), [0.02, 0.02, 0.02, 0.02, 0.02, 0.02], 4, false), { color: PAINT.rope, mat: [0.15, 0, 0, 0.9], surf: [SURF.FUR, 1, 1] });
        }
      }
      prev = ropeAt; prev2 = lowAt;
      tops.push(top);
    }
  }
  return tops;
}

/** A row of old weathered posts running into the sea. Returns the tops (for gulls). */
export function groynes(g: Geo, from: THREE.Vector2, to: THREE.Vector2, ground: Ground, r: R): THREE.Vector3[] {
  const n = Math.round(from.distanceTo(to) / (0.3 * K));
  const tops: THREE.Vector3[] = [];
  const dir = to.clone().sub(from).normalize();
  for (let i = 0; i <= n; i++) {
    if (hash2(i, 3, 11) < 0.12) continue;
    const p = from.clone().lerp(to, i / n);
    const off = (r() - 0.5) * 0.1;
    const x = p.x - dir.y * off, z = p.y + dir.x * off;
    const gy = ground(x, z);
    const h = Math.max(0.35, (0.75 + Math.sin(i * 0.9) * 0.18 + (r() - 0.5) * 0.35 - (i / n) * 0.25) * 1.5) + Math.max(0, -0.42 - gy) * 0.6;
    const c = woodTone(r(), 0.35 + r() * 0.2);
    const top = post(g, x, gy, z, h, (0.09 + r() * 0.03) * K, c, new THREE.Vector2((r() - 0.5) * 0.08, (r() - 0.5) * 0.08), 7);
    tops.push(top);
  }
  // a plank tying the row together near the bottom
  return tops;
}

/** A small jetty on piles from the beach out over the water. Returns [lamp spot, gull spots]. */
export function jetty(g: Geo, from: THREE.Vector2, to: THREE.Vector2, deckY: number, ground: Ground, r: R, w = 1.3 * K): THREE.Vector3[] {
  const len = from.distanceTo(to);
  const dir = to.clone().sub(from).normalize();
  const yaw = Math.atan2(dir.x, dir.y);
  const side = new THREE.Vector2(dir.y, -dir.x);
  const n = Math.round(len / (0.17 * K));
  for (let i = 0; i <= n; i++) {
    const p = from.clone().lerp(to, i / n);
    const gy = ground(p.x, p.y);
    const y = Math.max(deckY, gy + 0.08);
    plank(g, M(p.x, y, p.y, (r() - 0.5) * 0.02, yaw, 0, 1, 1, 1, "YXZ"), w * (0.97 + r() * 0.05), 0.04 * K, 0.15 * K, woodTone(r(), r() < 0.2 ? 0.25 : 0.05));
  }
  // stringers
  for (const sd of [-1, 1]) {
    const a = from.clone().addScaledVector(side, sd * w * 0.38), b = to.clone().addScaledVector(side, sd * w * 0.38);
    const mid = a.clone().lerp(b, 0.5);
    plank(g, M(mid.x, deckY - 0.06 * K, mid.y, 0, yaw, 0, 1, 1, 1, "YXZ"), 0.08 * K, 0.1 * K, len, woodTone(0.3, 0.3));
  }
  // piles, some taller as bollards
  const spots: THREE.Vector3[] = [];
  const np = Math.round(len / (1.8 * K));
  for (let i = 0; i <= np; i++) {
    const p = from.clone().lerp(to, i / np);
    for (const sd of [-1, 1]) {
      const x = p.x + side.x * sd * w * 0.55, z = p.y + side.y * sd * w * 0.55;
      const gy = ground(x, z);
      const tall = i === np || i % 2 === 0 ? 0.55 * K : 0.1;
      const top = post(g, x, gy - 0.1, z, deckY - gy + tall + 0.1, 0.085 * K, woodTone(r(), 0.3), new THREE.Vector2(), 7);
      if (tall > 0.3) spots.push(top);
    }
  }
  // a ladder at the end
  const e = to.clone().addScaledVector(dir, 0.1);
  for (const sd of [-1, 1]) {
    const x = e.x + side.x * sd * 0.2 * K, z = e.y + side.y * sd * 0.2 * K;
    post(g, x, ground(x, z), z, deckY - ground(x, z) + 0.35 * K, 0.025 * K, woodTone(0.5, 0.3), new THREE.Vector2(dir.x * 0.08, dir.y * 0.08), 5);
  }
  for (let k = 0; k < 5; k++) {
    const y = deckY - 0.25 * K - k * 0.3 * K;
    plank(g, M(e.x + dir.x * 0.04 * k, y, e.y + dir.y * 0.04 * k, 0, yaw, 0, 1, 1, 1, "YXZ"), 0.42 * K, 0.03 * K, 0.05 * K, woodTone(0.5, 0.3));
  }
  return spots;
}

/** A beached rowing boat, slightly tilted, with oars. */
export function rowingBoat(g: Geo, at: THREE.Vector3, yaw: number, hull: RGB, stripe: RGB, r: R, upturned = false, L = 2.6, W = 1.0): void {
  const NU = 14, NV = 8;
  const D = 0.42;
  const surf = (u: number, v: number, inner: boolean) => {
    // u: -1 stern .. 1 bow; v: -1..1 across the bottom
    const bow = Math.max(0, u);
    const half = (W / 2) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(u), u > 0 ? 2.2 : 5))) * (inner ? 0.9 : 1);
    const x = v * half;
    const y = -D * (1 - Math.pow(Math.abs(v), 2.2)) * (1 - bow * bow * 0.5) + bow * bow * 0.22 + (inner ? 0.04 : 0);
    return V3(x, y + D, u * L / 2);
  };
  const pos: number[] = [], nor: number[] = [], uvs: number[] = [], cols: RGB[] = [];
  const NU2 = fine === 2 ? NU * 2 : NU, NV2 = NV * 2;
  const nrm = (u: number, v: number, inner: boolean) => {
    const e = 0.01, uu = Math.min(0.985, Math.max(-0.985, u)), vv = Math.min(0.97, Math.max(-0.97, v));
    const n = surf(uu + e, vv, inner).sub(surf(uu - e, vv, inner)).cross(surf(uu, vv + e, inner).sub(surf(uu, vv - e, inner))).normalize();
    return inner ? n.negate() : n;
  };
  for (const inner of [false, true]) {
    for (let i = 0; i < NU2; i++) for (let j = 0; j < NV2; j++) {
      const u0 = -1 + (2 * i) / NU2, u1 = -1 + (2 * (i + 1)) / NU2, v0 = -1 + (2 * j) / NV2, v1 = -1 + (2 * (j + 1)) / NV2;
      const quad: [number, number][] = inner ? [[u0, v0], [u0, v1], [u1, v0], [u1, v0], [u0, v1], [u1, v1]] : [[u0, v0], [u1, v0], [u0, v1], [u1, v0], [u1, v1], [u0, v1]];
      // painted strakes: each band of the hull one plank, a dark seam between them
      const mid = Math.abs(v0 + v1) / 2, band = Math.floor(mid * 8);
      for (const [u, v] of quad) {
        const p = surf(u, v, inner), n = nrm(u, v, inner);
        pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uvs.push(v * W * 0.6 + band * 0.4, p.z);
        cols.push(inner ? woodTone(0.45 + 0.1 * (band % 3), 0.1) : mul(mid > 0.85 ? stripe : mid > 0.74 ? PAINT.cream : hull, (0.95 + 0.05 * (band % 2)) * (Math.abs(v) < 0.2 ? 0.75 : 1)));
      }
    }
  }
  // gunwale rim: a thin tube along both edges
  const rim: THREE.Vector3[][] = [[], []];
  for (let i = 0; i <= NU; i++) { const u = -1 + (2 * i) / NU; rim[0].push(surf(u, -1, false)); rim[1].push(surf(u, 1, false)); }
  const m = new THREE.Matrix4().makeRotationY(yaw);
  if (upturned) m.multiply(new THREE.Matrix4().makeTranslation(0, D + 0.3, 0)).multiply(new THREE.Matrix4().makeRotationZ(Math.PI));
  else m.multiply(new THREE.Matrix4().makeRotationZ(0.12));
  m.premultiply(new THREE.Matrix4().makeTranslation(at.x, at.y - 0.06, at.z));
  const hg = new THREE.BufferGeometry();
  hg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  hg.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  hg.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.add(hg, { m, color: (_l, _w, _n, i) => cols[i], mat: (l) => [0, 0, 0, 0.55 + 0.45 * Math.min(1, l.y / D)], surf: [SURF.WOOD, 1, 1] });

  for (const rr of rim) g.add(tube(rr, rr.map(() => 0.03), fine ? 7 : 5, false), { m, color: stripe, mat: [0, 0, 0, 1], surf: [SURF.GLOSS, 1, 1] });
  // thwarts
  for (const u of [-0.45, 0.1]) {
    const p = surf(u, 0, true);
    const half = (W / 2) * Math.sqrt(1 - Math.pow(Math.abs(u), u > 0 ? 2.2 : 5)) * 0.85;
    g.add(beam(half * 2, 0.035, 0.2, fine ? 0.012 : 0, 0.4), { m: m.clone().multiply(M(0, D * 0.62, p.z)), color: woodTone(0.6), mat: [0, 0, 0, 1], surf: [SURF.WOOD, 1, 1] });
  }
  if (!upturned) {
    // oars resting across the boat
    for (const s of [-1, 1]) {
      const a = V3(s * 0.3, D + 0.05, -0.9), b = V3(-s * 0.15, D + 0.1, 1.0);
      g.add(tube([a, b], [0.022, 0.022], 5, true), { m, color: woodTone(0.7), mat: [0, 0, 0, 1] });
      g.add(new THREE.BoxGeometry(0.13, 0.02, 0.42), { m: m.clone().multiply(M(b.x, b.y, b.z + 0.15, 0, s * 0.08, 0)), color: s > 0 ? PAINT.red : PAINT.cream, mat: [0, 0, 0, 1], flat: true });
    }
  }
  void r;
}

/** A signpost with painted arrows. */
export function signpost(g: Geo, at: THREE.Vector3, yaw: number, r: R): void {
  const top = post(g, at.x, at.y, at.z, 1.35, 0.045, woodTone(0.4, 0.15), new THREE.Vector2(0.02, -0.01), 6, PAINT.red);
  const cols: [RGB, RGB][] = [[PAINT.cream, PAINT.red], [PAINT.mint, PAINT.teal], [PAINT.yellow, PAINT.orange]];
  for (let i = 0; i < 3; i++) {
    const y = top.y - 0.18 - i * 0.2;
    const a = yaw + (i - 1) * 1.1 + (r() - 0.5) * 0.3;
    const L = 0.5 + r() * 0.15;
    const sh = new THREE.Shape();
    sh.moveTo(0, -0.06); sh.lineTo(L - 0.08, -0.06); sh.lineTo(L, 0); sh.lineTo(L - 0.08, 0.06); sh.lineTo(0, 0.06); sh.closePath();
    const eg = new THREE.ExtrudeGeometry(sh, { depth: 0.025, bevelEnabled: false });
    const [body, tip] = cols[i];
    g.add(eg, { surf: [SURF.WOOD, 0.4, 0.2], m: M(top.x, y, top.z, 0, a, (r() - 0.5) * 0.08).multiply(M(-0.05, 0, -0.012)), flat: true, color: (lp) => (lp.x > L - 0.12 ? tip : lp.x < 0.04 ? tip : body), mat: [0, 0, 0, 1] });
  }
}

/** A stack of lobster pots (wooden base, hoops, netting) with a coil of rope and a float. */
export function lobsterPots(g: Geo, at: THREE.Vector3, yaw: number, r: R): void {
  const place = (dx: number, dy: number, dz: number, ry: number) => {
    const m = M(at.x, at.y, at.z, 0, yaw).multiply(M(dx, dy, dz, 0, ry, 0));
    g.add(new THREE.BoxGeometry(0.62, 0.04, 0.42), { m: m.clone().multiply(M(0, 0.02, 0)), color: woodTone(r(), 0.2), mat: [0, 0, 0, 0.8], flat: true });
    for (const x of [-0.24, 0, 0.24]) {
      g.add(new THREE.TorusGeometry(0.2, 0.014, 4, 10, Math.PI), { m: m.clone().multiply(M(x, 0.04, 0, 0, Math.PI / 2, 0)), color: woodTone(0.6, 0.3), mat: [0, 0, 0, 1] });
    }
    // netting: a translucent-looking darker half cylinder skin
    const skin = new THREE.CylinderGeometry(0.19, 0.19, 0.5, 10, 1, true, -Math.PI / 2, Math.PI);
    g.add(skin, { m: m.clone().multiply(M(0, 0.04, 0, 0, 0, Math.PI / 2)), color: (lp) => (Math.sin(lp.y * 40) * Math.sin(Math.atan2(lp.z, lp.x) * 14) > 0.3 ? mix(PAINT.teal, [0.1, 0.12, 0.12], 0.3) : mul(PAINT.mint, 0.55)), mat: [0, 0.2, 0, 0.8] });
  };
  place(0, 0, 0, 0); place(0.68, 0, 0.05, 0.1); place(0.34, 0.24, 0.02, -0.08);
  // a float and a coil of rope
  const f = M(at.x, at.y, at.z, 0, yaw);
  g.add(new THREE.SphereGeometry(0.13, 10, 8), { m: f.clone().multiply(M(-0.55, 0.12, 0.25)), color: (lp) => (lp.y > 0.02 ? PAINT.orange : PAINT.cream), mat: [0, 0.1, 0, 1] });
  g.add(new THREE.TorusGeometry(0.18, 0.03, 5, 12), { m: f.clone().multiply(M(-0.5, 0.03, -0.3, Math.PI / 2, 0, 0)), color: PAINT.rope, mat: [0, 0, 0, 0.8] });
  g.add(new THREE.TorusGeometry(0.13, 0.03, 5, 12), { m: f.clone().multiply(M(-0.5, 0.08, -0.3, Math.PI / 2, 0, 0)), color: mul(PAINT.rope, 0.9), mat: [0, 0, 0, 0.9] });
}

/** A tall perch for birds standing in the shallows: a post with a crossbar. Returns the top. */
export function perch(g: Geo, x: number, z: number, ground: Ground, h = 1.6): THREE.Vector3 {
  const gy = ground(x, z);
  const top = post(g, x, gy - 0.2, z, h + 0.2, 0.06, woodTone(0.3, 0.35), new THREE.Vector2(0.03, 0.01), 6);
  g.add(beam(0.6, 0.05, 0.06, fine ? 0.012 : 0, 0.4), { m: M(top.x, top.y - 0.05, top.z, 0, 0.4, 0.05), color: woodTone(0.4, 0.2), mat: [0, 0, 0, 1], surf: [SURF.WOOD, 1, 1] });
  return top.clone().add(V3(0, 0.0, 0));
}

/** A driftwood log lying on the sand: bent, forked, bleached by sun and salt. */
export function driftwood(g: Geo, at: THREE.Vector3, yaw: number, len: number, r: R): void {
  const m = M(at.x, at.y, at.z, 0, yaw), sides = [6, 9, 13][fine], pale = mix(WOOD_B, [0.85, 0.82, 0.78], 0.35);
  const limb = (pts: THREE.Vector3[], r0: number, r1: number) => {
    const path = new THREE.CatmullRomCurve3(pts).getPoints(fine ? 12 : 5), n = path.length - 1;
    g.add(tube(path, path.map((_p, i) => (r0 + (r1 - r0) * (i / n)) * (1 + 0.09 * Math.sin(i * 2.1 + r0 * 90) + (i === 0 ? 0.12 : 0))), sides, true), { m, color: (_lp, _wp, n2) => mix(pale, mul(pale, 0.55), Math.max(0, -n2.y)), mat: (lp) => [0, 0, 0, Math.min(1, 0.5 + lp.y * 4)], surf: [SURF.WOOD, 1, 1] });
  };
  const b = (r() - 0.5) * 0.2;
  limb([V3(-len / 2, 0.07, 0), V3(-len / 5, 0.1, b), V3(len / 6, 0.09, -b * 0.6), V3(len / 2, 0.16, b * 0.8)], 0.115, 0.05);
  limb([V3(len / 7, 0.09, 0), V3(len / 7 + 0.14, 0.2, 0.14), V3(len / 7 + 0.34, 0.34, 0.26)], 0.055, 0.016);
  limb([V3(-len / 7, 0.09, 0), V3(-len / 7 + 0.1, 0.17, -0.16), V3(-len / 7 + 0.3, 0.16, -0.33)], 0.045, 0.014);
}

export { vary };
