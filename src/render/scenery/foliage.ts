// Leaves and flowers, and what they make together: single leaves with a fold, a droop and any
// outline (lance, heart, paddle, the cut monstera), petals that open out of a throat, palm fronds,
// and round clumps of many small leaves. Everything is one mesh with the scenery's attributes; the
// veins, the waxy shine and the light through a leaf come from the material (shaders/lit.ts).
import * as THREE from "three";
import { Geo, mix, mul, SURF, tube, V3, vary, type Mat4, type RGB, type Surf } from "./geo";

export type R = () => number;
const UP = V3(0, 1, 0);

/** Outlines: half width (0..1) at t from the foot (0) to the tip (1). */
export const SHAPES = {
  lance: (t: number) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.85),
  oval: (t: number) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.9)), 0.62),
  round: (t: number) => Math.sqrt(Math.max(0, 1 - Math.pow(2 * t - 1, 2))),
  strap: (t: number) => Math.min(1, 0.55 + t * 1.6) * Math.pow(1 - Math.pow(t, 3.2), 0.8),
  paddle: (t: number) => Math.min(1, Math.pow(t * 5, 0.6)) * Math.pow(1 - Math.pow(t, 4), 0.7),
  heart: (t: number) => Math.pow(1 - Math.pow(t, 1.35), 0.8) * (0.92 + 0.18 * Math.sin(Math.PI * Math.min(1, t * 2.4))),
} as const;

export interface LeafOpts {
  at: THREE.Vector3;
  /** Which way it grows from its foot. */
  dir: THREE.Vector3;
  len: number;
  /** Half width at its widest. */
  width: number;
  shape?: (t: number) => number;
  /** Rows of vertices between foot and tip (4 triangles each). */
  rows?: number;
  /** Where the rows lie (instead of evenly). */
  ts?: number[];
  /** How far its tip hangs down, as a share of its length. */
  droop?: number;
  /** How deep it is folded along the midrib, as a share of its width. */
  fold?: number;
  /** How far the edge runs ahead of (or, negative, behind) the midrib, as a share of its length. */
  sweep?: (t: number) => number;
  /** Edge waves, as a share of its width. */
  wave?: number;
  /** Turned about its own axis (radians). */
  roll?: number;
  /** Pairs of side veins (0: none). */
  veins?: number;
  foot: RGB;
  tip: RGB;
  /** Light through it, how much the instance's tint colours it. */
  trans?: number;
  tint?: number | ((t: number) => number);
  sway?: (t: number) => number;
  occ?: (t: number) => number;
  /** Lit as part of a round thing around this centre. */
  round?: { c: THREE.Vector3; k: number };
  kind?: number;
}

/** One leaf (or a petal that is long and thin): 4 triangles a row. */
export function leaf(g: Geo, o: LeafOpts): void {
  const rows = o.ts?.length ?? o.rows ?? 1;
  const ts = o.ts ?? Array.from({ length: rows }, (_v, i) => (i + 1) / (rows + 1));
  const shape = o.shape ?? SHAPES.lance;
  const dir = o.dir.clone().normalize();
  const side = new THREE.Vector3().crossVectors(dir, UP);
  if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
  side.normalize();
  if (o.roll) side.applyAxisAngle(dir, o.roll);
  const droop = o.droop ?? 0.2, fold = o.fold ?? 0.25, veins = o.veins ?? 0;
  const tint = o.tint ?? 0, trans = o.trans ?? 0.5;
  const sway = o.sway ?? ((t) => t), occ = o.occ ?? ((t) => 0.5 + 0.5 * t);
  const kind = o.kind ?? (o.round ? SURF.TUFT : SURF.LEAF), strip = kind >= SURF.GOAT;
  const at = (t: number) => o.at.clone().addScaledVector(dir, o.len * t).addScaledVector(UP, -droop * o.len * t * t);
  const tangent = (t: number) => dir.clone().multiplyScalar(o.len).addScaledVector(UP, -2 * droop * o.len * t).normalize();
  const put = (p: THREE.Vector3, n: THREE.Vector3, t: number, y: number): number => {
    let nn = n;
    if (o.round) nn = p.clone().sub(o.round.c).normalize().multiplyScalar(o.round.k).addScaledVector(n, 1 - o.round.k).addScaledVector(UP, 0.15).normalize();
    const m: Mat4 = [sway(t), trans, typeof tint === "number" ? tint : tint(t), occ(t)];
    return g.vert(p, nn, mix(o.foot, o.tip, t), m, [kind, y, strip ? t : veins ? t * veins : -1]);
  };
  const normalAt = (t: number) => {
    const n = new THREE.Vector3().crossVectors(side, tangent(t)).normalize();
    return n.y < 0 && !o.roll ? n.negate() : n;
  };
  const n0 = normalAt(0.05);
  let prev = strip ? [] : [put(at(0), n0, 0, 0)];
  // (A strip is as wide at its ends as in the middle; the shader cuts the outline.)
  (strip ? (rows > 1 ? [0, 0.5, 1] : [0, 1]) : ts).forEach((t, i) => {
    const p = at(t), n = normalAt(t), w = strip ? o.width : o.width * shape(t);
    const lift = w * fold;
    const run = o.sweep ? tangent(t).multiplyScalar(o.sweep(t) * o.len) : V3(0, 0, 0);
    const wv = o.wave ? Math.sin(i * 2.4 + o.len * 31) * o.wave * o.width : 0;
    const l = p.clone().addScaledVector(side, -w).addScaledVector(n, lift + wv).add(run);
    const rr = p.clone().addScaledVector(side, w).addScaledVector(n, lift - wv).add(run);
    const tilt = Math.atan(fold) * 0.9;
    const nl = n.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(side, Math.sin(tilt));
    const nr = n.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(side, -Math.sin(tilt));
    const row = [put(l, nl, t, -1), put(p, n, t, 0), put(rr, nr, t, 1)];
    if (prev.length === 1) g.idx.push(prev[0], row[1], row[0], prev[0], row[2], row[1]);
    else if (prev.length) g.idx.push(prev[0], prev[1], row[0], prev[1], row[1], row[0], prev[1], prev[2], row[1], prev[2], row[2], row[1]);
    prev = row;
  });
  if (strip) return;
  const tp = put(at(1), normalAt(1), 1, 0);
  g.idx.push(prev[0], prev[1], tp, prev[1], prev[2], tp);
}

export interface PetalOpts {
  at: THREE.Vector3;
  /** The flower's axis and which way this petal lies from it. */
  up: THREE.Vector3;
  out: THREE.Vector3;
  len: number;
  /** Half width at its widest. */
  width: number;
  /** Angle from the axis at its foot and at its rim (radians): a cup opening out. */
  a0?: number;
  a1?: number;
  rows?: number;
  /** Throat, middle and rim. */
  throat: RGB;
  body: RGB;
  rim?: RGB;
  /** How much the instance's tint colours the throat and the rest. */
  tint?: [number, number];
  /** 0 a round rim, 1 a pointed one. */
  point?: number;
  /** One edge higher than the other (petals lying over each other). */
  twist?: number;
  sway?: number;
  trans?: number;
  /** Its rim cut round and ruffled by the shader. */
  soft?: boolean;
}

/** A broad petal with a rounded rim: 4 rows - 2 triangles. */
export function petal(g: Geo, o: PetalOpts): void {
  const rows = o.rows ?? 2;
  const up = o.up.clone().normalize();
  const out = o.out.clone().addScaledVector(up, -o.out.dot(up)).normalize();
  const side = new THREE.Vector3().crossVectors(out, up);
  const a0 = o.a0 ?? 0.6, a1 = o.a1 ?? 1.5, pt = o.point ?? 0.25;
  const tint = o.tint ?? [1, 1], rim = o.rim ?? o.body;
  const sw = o.sway ?? 1;
  const p = o.at.clone();
  const steps = rows * 2;
  const spine: [THREE.Vector3, THREE.Vector3][] = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + (a1 - a0) * (i / steps);
    const d = up.clone().multiplyScalar(Math.cos(a)).addScaledVector(out, Math.sin(a));
    const n = up.clone().multiplyScalar(Math.sin(a)).addScaledVector(out, -Math.cos(a));
    spine.push([p.clone(), n]);
    p.addScaledVector(d, o.len / steps);
  }
  const col = (t: number): RGB => (t < 0.4 ? mix(o.throat, o.body, t / 0.4) : mix(o.body, rim, (t - 0.4) / 0.6));
  const put = (q: THREE.Vector3, n: THREE.Vector3, t: number, y: number) =>
    g.vert(q, n, col(t), [sw, o.trans ?? 0.6, tint[0] + (tint[1] - tint[0]) * Math.min(1, t * 2), 0.55 + 0.45 * Math.min(1, t * 2)], [o.soft ? SURF.BLOOM : SURF.PETAL, y, t]);
  let prev = [put(spine[0][0], spine[0][1], 0, 0)];
  for (let k = 1; k <= rows; k++) {
    const t = k / rows;
    const [c, n] = spine[k * 2];
    const w = o.width * (o.soft ? (k === rows ? 1 : 0.86) : rows === 1 ? 0.8 : k === rows ? 0.62 : Math.sin(Math.PI * (0.18 + 0.5 * t)));
    // The rim: the middle stands out (pointed) or the shoulders do (round).
    const back = k === rows && !o.soft ? pt * o.len * 0.5 : 0;
    const dir = spine[Math.min(steps, k * 2)][0].clone().sub(spine[k * 2 - 1][0]).normalize();
    const tw = (o.twist ?? 0) * w;
    const l = c.clone().addScaledVector(side, -w).addScaledVector(dir, -back).addScaledVector(n, w * 0.22 - tw);
    const r = c.clone().addScaledVector(side, w).addScaledVector(dir, -back).addScaledVector(n, w * 0.22 + tw);
    const row = [put(l, n.clone().addScaledVector(side, 0.35).normalize(), t, -1), put(c, n, t, 0), put(r, n.clone().addScaledVector(side, -0.35).normalize(), t, 1)];
    if (prev.length === 1) g.idx.push(prev[0], row[1], row[0], prev[0], row[2], row[1]);
    else g.idx.push(prev[0], prev[1], row[0], prev[1], row[1], row[0], prev[1], prev[2], row[1], prev[2], row[2], row[1]);
    prev = row;
  }
}

/** Two directions square to `up`. */
export function ring(up: THREE.Vector3): [THREE.Vector3, THREE.Vector3] {
  const a = Math.abs(up.y) > 0.9 ? V3(1, 0, 0) : V3(0, 1, 0);
  const u = new THREE.Vector3().crossVectors(up, a).normalize();
  return [u, new THREE.Vector3().crossVectors(up, u).normalize()];
}

/** A flower of `n` petals round its axis. */
export function flower(g: Geo, at: THREE.Vector3, up: THREE.Vector3, size: number, spin: number, n: number, o: Omit<PetalOpts, "at" | "up" | "out" | "len">): void {
  const [u, v] = ring(up);
  for (let k = 0; k < n; k++) {
    const a = spin + (k / n) * Math.PI * 2;
    petal(g, { ...o, at, up, out: u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a)), len: size, width: o.width * size });
  }
}

const YOLK: RGB = [0.95, 0.62, 0.06], CREAM: RGB = [1, 0.93, 0.7], WINE: RGB = [0.32, 0.01, 0.04];

/** Hibiscus: five wide petals over each other, a dark throat, a long stamen dusted with yellow. */
export function hibiscus(g: Geo, at: THREE.Vector3, up: THREE.Vector3, size: number, spin: number, rows = 2, c: RGB = [1, 1, 1]): void {
  flower(g, at, up, size, spin, 5, { width: 0.62, a0: 0.75, a1: 1.65, rows, throat: WINE, body: c, rim: mul(c, 1.11), tint: [0, 1], soft: true, twist: 0.22 });
  const [u] = ring(up);
  const end = at.clone().addScaledVector(up, size * 0.85).addScaledVector(u, size * 0.2);
  g.add(tube([at, at.clone().lerp(end, 0.55), end], [size * 0.045, size * 0.04, size * 0.075], 3, true), { color: (lp) => (lp.distanceTo(end) < size * 0.4 ? YOLK : [1, 0.75, 0.6]), mat: [1, 0.4, 0, 1] });
}

/** Frangipani: five creamy petals turned like a pinwheel, yellow in the middle. */
export function frangipani(g: Geo, at: THREE.Vector3, up: THREE.Vector3, size: number, spin: number, rows = 2): void {
  flower(g, at, up, size, spin, 5, { width: 0.42, a0: 0.9, a1: 1.55, rows, throat: YOLK, body: CREAM, rim: [1, 1, 1], tint: [0, 0.9], point: 0.6, twist: 0.45 });
}

/** Bougainvillea: three papery bracts round a tiny pale flower. */
export function bract(g: Geo, at: THREE.Vector3, up: THREE.Vector3, size: number, spin: number): void {
  flower(g, at, up, size, spin, 3, { width: 0.55, a0: 0.5, a1: 1.1, rows: 2, throat: [0.8, 0.7, 0.8], body: [1, 1, 1], rim: [1.1, 1.05, 1.08], tint: [1, 1], point: 0.8, trans: 0.75 });
}

/** A trumpet (morning glory): petals grown together, a pale star in its throat. 2 n triangles more than none. */
export function trumpet(g: Geo, at: THREE.Vector3, up: THREE.Vector3, size: number, spin: number, n = 6): void {
  flower(g, at, up, size, spin, n, { width: 0.72, a0: 0.25, a1: 1.7, rows: 2, throat: [0.95, 0.85, 0.75], body: [1, 0.95, 1], rim: [1.1, 1.1, 1.1], tint: [0.15, 1], soft: true });
}

export interface ClumpOpts {
  /** Leaves on it. */
  n: number;
  leaf: RGB;
  /** Leaf length and half width. */
  len: number;
  width: number;
  shape?: (t: number) => number;
  /** What the leaves are (SURF.OVAL, SURF.ROUND: smooth outlines; TUFT: `shape`). */
  kind?: number;
  rows?: number;
  veins?: number;
  sway: number;
  /** How far down the sides the leaves go (-1 all round .. 0 upper half). */
  low?: number;
  droop?: number;
  trans?: number;
  /** Triangles spent on its dark heart (0: none). */
  core?: 0 | 1;
  /** Occlusion at its foot. */
  foot?: number;
}

/**
 * A round clump of leaves around `c`, `rx` wide and `ry` high: they stand out of it like tiles on
 * a dome, brighter and fresher on top, over a dark heart that keeps it from being see-through.
 * Returns points on its surface (for flowers and fruit).
 */
export function clump(g: Geo, c: THREE.Vector3, rx: number, ry: number, r: R, o: ClumpOpts): (k: number) => [THREE.Vector3, THREE.Vector3] {
  const low = o.low ?? -0.45;
  const dark = mul(o.leaf, 0.42), fresh = mix(o.leaf, [0.75, 0.85, 0.12], 0.22);
  if (o.core ?? 1) {
    // (few leaves: a small coarse heart in a leafy green, since it shows between them)
    const few = o.n < 24, hr = few ? 0.6 : 0.74, b = new THREE.IcosahedronGeometry(1, few ? 0 : 1);
    const p = b.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * rx * hr, Math.max(p.getY(i), low - 0.2) * ry * hr, p.getZ(i) * rx * hr);
    const bn = b.attributes.normal, nv = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { nv.set(p.getX(i) / rx, p.getY(i) / ry, p.getZ(i) / rx).normalize(); bn.setXYZ(i, nv.x, nv.y, nv.z); }
    g.add(b, { m: new THREE.Matrix4().makeTranslation(c.x, c.y, c.z), color: (lp) => mul(few ? mul(o.leaf, 0.72) : dark, 0.7 + 0.5 * Math.max(0, lp.y / ry)), mat: (lp) => [o.sway * 0.8, 0.1, 0, (few ? 0.5 : 0.25) + 0.3 * (lp.y / ry * 0.5 + 0.5)] });
  }
  const spin = r() * 6.28;
  for (let i = 0; i < o.n; i++) {
    const y = 1 - ((i + 0.5) / o.n) * (1 - low);
    const a = spin + i * 2.39996 + (r() - 0.5) * 0.5, s = Math.sqrt(Math.max(0, 1 - y * y));
    const d = V3(Math.cos(a) * s, y, Math.sin(a) * s);
    const k = 0.7 + r() * 0.2;
    const at = V3(c.x + d.x * rx * k, c.y + d.y * ry * k, c.z + d.z * rx * k);
    // Out and round: each leaf lies over the one below it.
    const t = V3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar((r() - 0.5) * 1.1);
    const dir = d.clone().multiplyScalar(0.75).add(t).add(V3(d.x * 0.5, 0.35 - y * 0.25, d.z * 0.5));
    const h = y * 0.5 + 0.5, tone = r();
    const col = vary(mix(mix(dark, o.leaf, 0.35 + 0.65 * h), fresh, tone * tone * h), r(), 0.12);
    const occ = (o.foot ?? 0.45) + (1 - (o.foot ?? 0.45)) * h;
    leaf(g, {
      at, dir, len: o.len * (0.8 + r() * 0.45), width: o.width * (0.85 + r() * 0.35), shape: o.shape ?? SHAPES.oval, rows: o.rows ?? 1, kind: o.kind ?? (o.shape ? undefined : SURF.OVAL),
      droop: (o.droop ?? 0.25) * (0.6 + r() * 0.8), fold: 0.3, veins: o.veins ?? 5, roll: (r() - 0.5) * 0.7,
      foot: mul(col, 0.62), tip: col, trans: o.trans ?? 0.45, sway: (q) => o.sway * (0.8 + 0.35 * q), occ: (q) => occ * (0.6 + 0.4 * q), round: { c: V3(c.x, c.y - ry * 0.25, c.z), k: 0.62 },
    });
  }
  return (k: number) => {
    const y = 0.92 - ((k * 0.618034) % 1) * 1.0, a = spin + k * 2.39996 + 0.7, s = Math.sqrt(Math.max(0, 1 - y * y));
    const d = V3(Math.cos(a) * s, y, Math.sin(a) * s);
    return [V3(c.x + d.x * (rx + o.len * 0.35), c.y + d.y * (ry + o.len * 0.3), c.z + d.z * (rx + o.len * 0.35)), d.clone().add(V3(0, 0.25, 0)).normalize()];
  };
}

export interface FrondOpts {
  /** Length, how steeply it leaves the crown, how far its tip hangs (shares of its length). */
  len: number;
  rise: number;
  droop: number;
  pairs: number;
  /** Rows per leaflet (0: a flat diamond of two triangles; -1: the whole frond is one strip, its
   *  leaflets cut by the shader, `pairs` rows long). */
  rows: number;
  /** Leaflet length and half width, shares of the frond's length. */
  leaflet: number;
  width: number;
  leaf: RGB;
  tip: RGB;
  rib: RGB;
  sway: [number, number];
  /** Radius of the rib at its foot, a share of its length. */
  thick?: number;
  bare?: number;
  occ?: number;
}

/** A feather-leaved frond (palms, tree ferns): a bending rib, leaflets hanging off both sides. */
export function frond(g: Geo, at: THREE.Vector3, ang: number, r: R, o: FrondOpts): void {
  const dx = Math.cos(ang), dz = Math.sin(ang), L = o.len;
  const p = (t: number) => V3(at.x + dx * L * t * (1 - 0.18 * o.droop * t * t), at.y + o.rise * L * t - o.droop * L * t * t, at.z + dz * L * t * (1 - 0.18 * o.droop * t * t));
  const tan = (t: number) => p(Math.min(1, t + 0.02)).sub(p(Math.max(0, t - 0.02))).normalize();
  const side = V3(-dz, 0, dx);
  const sw = (t: number) => o.sway[0] + (o.sway[1] - o.sway[0]) * t;
  if (o.rows < 0) {
    let prev: number[] = [];
    for (let i = 0; i <= o.pairs; i++) {
      const t = i / o.pairs, c = p(t), tg = tan(t), n = new THREE.Vector3().crossVectors(side, tg).normalize();
      if (n.y < 0) n.negate();
      const w = o.leaflet * L * 0.86, sag = w * (0.3 + 0.35 * t);
      const col = mix(mul(o.leaf, 0.62), mix(o.leaf, o.tip, 0.35), t), occ = (o.occ ?? 0.62) + (1 - (o.occ ?? 0.62)) * t;
      const row = [-1, 0, 1].map((y) => g.vert(c.clone().addScaledVector(side, y * w).add(V3(0, y ? -sag : 0, 0)), n.clone().addScaledVector(side, y * 0.45).normalize(), y ? mix(col, o.tip, 0.08) : mix(col, o.rib, 0.35), [sw(t) + (y ? 0.3 : 0), 0.6, 0, occ], [SURF.FROND, y, t]));
      if (prev.length) g.idx.push(prev[0], prev[1], row[0], prev[1], row[1], row[0], prev[1], prev[2], row[1], prev[2], row[2], row[1]);
      prev = row;
    }
    return;
  }
  const seg = o.rows ? 6 : 4, pts: THREE.Vector3[] = [], rad: number[] = [];
  const th = (o.thick ?? 0.012) * L;
  for (let i = 0; i <= seg; i++) { pts.push(p(i / seg)); rad.push(th * (1 - 0.85 * (i / seg))); }
  g.add(tube(pts, rad, 3, false), { color: o.rib, mat: (_lp, wp) => [sw(Math.min(1, wp.distanceTo(at) / L)), 0.2, 0, 0.7] });
  const bare = o.bare ?? 0.12;
  for (let i = 0; i < o.pairs; i++) {
    const t = bare + (1 - bare) * ((i + 0.6) / o.pairs) * 0.985;
    const c = p(t), tg = tan(t);
    const long = o.leaflet * L * Math.pow(Math.sin(Math.PI * (0.14 + 0.78 * Math.pow((t - bare) / (1 - bare), 0.85))), 0.7);
    for (const s of [-1, 1]) {
      const j = r();
      // Leaflets sweep towards the tip and hang, the more so the longer they are.
      const d = side.clone().multiplyScalar(s * (0.92 - 0.35 * t)).addScaledVector(tg, 0.5 + 0.5 * t).add(V3(0, 0.12 - 0.22 * j, 0)).normalize();
      const w = o.width * L * (0.85 + 0.3 * j), len = long * (0.88 + 0.2 * j);
      const a = vary(mix(mul(o.leaf, 0.62), o.leaf, 0.35 + 0.65 * t), j, 0.13), b = mix(a, o.tip, 0.35 + 0.4 * t);
      const occ = (o.occ ?? 0.62) + (1 - (o.occ ?? 0.62)) * t;
      if (o.rows) {
        leaf(g, { at: c, dir: d, len, width: w, shape: SHAPES.lance, rows: o.rows, droop: 0.28 + 0.3 * j, fold: 0.5, foot: a, tip: b, trans: 0.6, sway: (q) => sw(t) + 0.45 * q, occ: () => occ });
      } else {
        const q = V3(0, 1, 0).cross(d).normalize().multiplyScalar(w), m = c.clone().addScaledVector(d, len * 0.42).add(V3(0, -len * 0.05, 0)), e = c.clone().addScaledVector(d, len).add(V3(0, -len * 0.38, 0));
        const n = V3(d.x * 0.25, 1, d.z * 0.25).normalize(), S: Surf = [SURF.LEAF, 0, -1], E = (y: number): Surf => [SURF.LEAF, y, -1];
        const M1: Mat4 = [sw(t), 0.6, 0, occ], M2: Mat4 = [sw(t) + 0.45, 0.6, 0, occ];
        const i0 = g.vert(c, n, a, M1, S), i1 = g.vert(m.clone().sub(q), n, a, M1, E(-1)), i2 = g.vert(m.add(q), n, a, M1, E(1)), i3 = g.vert(e, n, b, M2, S);
        g.idx.push(i0, i1, i2, i1, i3, i2);
      }
    }
  }
}
