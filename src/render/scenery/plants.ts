// Plant and seabed shapes for the instanced kits: each is built once per beach at "unit" size
// (root at the origin, about 1 m tall or wide; the instances scale it) into a Geo. Vertex colours
// carry the gradients; aMat says what sways, what glows through and what is tinted, aSurf what it
// is made of. Every shape comes in the detail of the picture level (q 0, 1, 2).
import * as THREE from "three";
import { blob, C, curve, Geo, M, mix, mul, ribbon, SURF, tube, V3, vary, type Mat4, type RGB } from "./geo";
import { bract, clump, flower, frangipani, frond, hibiscus, leaf, petal, ring, SHAPES, trumpet, type R } from "./foliage";

const LEAFY = SURF.LEAF, stemMat = (h: number, tint = 0) => (_l: THREE.Vector3, wp: THREE.Vector3): Mat4 => [Math.min(1, Math.max(0, wp.y) / h), 0.25, tint, 0.4 + 0.6 * Math.min(1, Math.max(0, wp.y) / h)];

/** A thin stem of three sides. */
function stem(g: Geo, pts: THREE.Vector3[], r0: number, r1: number, c: RGB, h: number): void {
  g.add(tube(pts, pts.map((_p, i) => r0 + (r1 - r0) * (i / (pts.length - 1))), 3, false), { color: (_l, wp) => mul(c, 0.6 + 0.5 * Math.min(1, wp.y / h)), mat: stemMat(h) });
}

/** A simple blade, lit as part of its tuft. Spine bends out along `dir`. */
function blade(g: Geo, base: THREE.Vector3, dir: THREE.Vector3, h: number, w: number, lean: number, c0: RGB, c1: RGB, trans: number, tint: number, rows = 3, up = 0.75): void {
  const side = V3(-dir.z, 0, dir.x).normalize();
  const at = (t: number) => base.clone().add(V3(dir.x * lean * t * t * h, h * t * (1 - 0.18 * lean * t * t), dir.z * lean * t * t * h));
  const n = V3(-dir.x, 0.6, -dir.z).multiplyScalar(1 - up).add(V3(dir.x * 0.35, up, dir.z * 0.35)).normalize();
  let prev: number[] = [];
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, p = at(t), c = mix(c0, c1, Math.pow(t, 0.8));
    const m: Mat4 = [t, trans, tint, 0.3 + 0.7 * Math.min(1, t * 1.4)];
    if (i === rows) { const tp = g.vert(p, n, c, m, [SURF.TUFT, 0, -1]); g.idx.push(prev[0], prev[1], tp); break; }
    const ww = w * (1 - t * 0.7);
    const row = [-1, 1].map((s) => g.vert(p.clone().addScaledVector(side, s * ww), n.clone().addScaledVector(side, s * 0.35).normalize(), c, m, [SURF.TUFT, s, -1]));
    if (prev.length) g.idx.push(prev[0], prev[1], row[0], prev[1], row[1], row[0]);
    prev = row;
  }
}

/** Beach grass: a full tuft of long thin blades arching out, a few dry ones, now and then a seed head. */
export function grassTuft(g: Geo, r: R, base: RGB, tip: RGB, blades = 11, dry: RGB = C(0xd8c48a), rows = 3): void {
  for (let i = 0; i < blades; i++) {
    const ang = (i / blades) * Math.PI * 2 * 1.618 + r() * 0.7;
    const out = 0.15 + r() * 1.05;
    const dir = V3(Math.cos(ang), 0, Math.sin(ang));
    const h = 0.55 + r() * 0.55;
    const isDry = r() < 0.14;
    const b0 = vary(isDry ? mix(base, dry, 0.6) : mul(base, 0.8), r(), 0.15), t0 = vary(isDry ? dry : tip, r(), 0.14);
    blade(g, V3(dir.x * 0.05 * r(), 0, dir.z * 0.05 * r()), dir, h, 0.03 + r() * 0.014, out, b0, t0, 0.55, 1, rows);
  }
}

/** Sea grass / red weed: long soft ribbons that stream in the current. */
export function seaGrass(g: Geo, r: R, base: RGB, tip: RGB, blades = 8, rows = 4): void {
  for (let i = 0; i < blades; i++) {
    const ang = r() * Math.PI * 2;
    const dir = V3(Math.cos(ang), 0, Math.sin(ang));
    blade(g, V3(dir.x * 0.06 * r(), 0, dir.z * 0.06 * r()), dir, 0.6 + r() * 0.6, 0.026 + r() * 0.012, 0.2 + r() * 0.5, vary(base, r(), 0.18), vary(tip, r(), 0.18), 0.5, 1, rows, 0.6);
  }
}

/** A low mat of small leaves covered in flowers (thrift, heather, beach daisies). */
export function cushion(g: Geo, r: R, leafC: RGB, heads: number, q: number, headSize = 0.1): void {
  const on = clump(g, V3(0, 0.02, 0), 0.44, 0.2, r, { n: [14, 26, 42][q], leaf: leafC, len: 0.16, width: [0.055, 0.044, 0.038][q], shape: SHAPES.lance, veins: 0, sway: 0.12, low: 0.02, droop: 0.1, foot: 0.4 });
  for (let i = 0; i < heads; i++) {
    const [p, n] = on(i * 1.37 + 0.2);
    p.y += 0.02 + r() * 0.05;
    bloom(g, p, n, headSize * (0.75 + r() * 0.5), r() * 6.28, 5);
  }
}

/** One small flower: `n` rounded petals cupped round a domed middle, facing `up`. Petals tinted. */
export function bloom(g: Geo, at: THREE.Vector3, up: THREE.Vector3, size: number, spin: number, n = 5, centre: RGB = [0.95, 0.72, 0.2]): void {
  flower(g, at, up, size, spin, n, { width: n > 5 ? 0.3 : 0.52, a0: 0.9, a1: 1.5, rows: 1, throat: [0.75, 0.66, 0.72], body: [1, 1, 1], rim: [1.1, 1.08, 1.08], point: 0.35 });
  g.add(new THREE.ConeGeometry(size * 0.2, size * 0.18, 5, 1, true), { m: new THREE.Matrix4().compose(at.clone().addScaledVector(up, size * 0.24), new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), up), V3(1, 1, 1)), color: centre, mat: [1, 0.3, 0, 1] });
}

/** A daisy: a wheel of narrow petals lying flat (tinted) round a raised button. */
function ray(g: Geo, at: THREE.Vector3, up: THREE.Vector3, size: number, spin: number, n: number, centre: RGB): void {
  const [u, v] = ring(up);
  for (let k = 0; k < n; k++) {
    const a = spin + (k / n) * 6.2832, long = size * (0.92 + 0.12 * Math.sin(k * 2.4 + spin));
    const o = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a)), s = u.clone().multiplyScalar(-Math.sin(a)).addScaledVector(v, Math.cos(a));
    const w = (size * 2.5) / n, lift = 0.1 * size * (k % 2);
    const p = (d: number, h: number, y: number) => at.clone().addScaledVector(o, d * long).addScaledVector(up, h * size + lift * d).addScaledVector(s, y * w);
    const c0: RGB = [0.72, 0.64, 0.6], c1: RGB = [1.02, 1, 1], c2: RGB = [1.12, 1.1, 1.1];
    const m = (t: number): Mat4 => [0.9, 0.6, 1, 0.65 + 0.35 * t];
    const nl = up.clone().addScaledVector(s, -0.3).addScaledVector(o, 0.1).normalize(), nr = up.clone().addScaledVector(s, 0.3).addScaledVector(o, 0.1).normalize();
    const a0 = g.vert(p(0.12, 0.02, 0), up, c0, m(0), [SURF.PETAL, 0, 0]), a1 = g.vert(p(0.62, 0.1, -1), nl, c1, m(0.7), [SURF.PETAL, -1, 0.6]), a2 = g.vert(p(0.62, 0.1, 1), nr, c1, m(0.7), [SURF.PETAL, 1, 0.6]);
    const b1 = g.vert(p(0.97, 0.03, -0.45), nl, c2, m(1), [SURF.PETAL, -0.6, 1]), b2 = g.vert(p(0.97, 0.03, 0.45), nr, c2, m(1), [SURF.PETAL, 0.6, 1]);
    g.idx.push(a0, a1, a2, a1, b1, a2, b1, b2, a2);
  }
  const dome = new THREE.SphereGeometry(size * 0.27, n > 9 ? 8 : 6, 2, 0, 6.2832, 0, 1.5);
  g.add(dome, { m: new THREE.Matrix4().compose(at.clone().addScaledVector(up, -size * 0.02), new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), up), V3(1, 0.75, 1)), color: (lp) => mul(centre, lp.y > size * 0.2 ? 0.72 : 1.05), mat: [0.9, 0.2, 0, 0.95], surf: [SURF.FUR, 0.3, 0.3] });
}

/** Spikes of flowers on stems (lupins, lavender, ginger): tinted heads over strappy leaves. */
export function spikes(g: Geo, r: R, leafC: RGB, stems: number, q: number): void {
  const florets = [5, 7, 9][q];
  for (let s = 0; s < stems; s++) {
    const a = r() * Math.PI * 2, d = 0.04 + r() * 0.12;
    const x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.6 + r() * 0.42;
    const top = V3(x + Math.cos(a) * 0.12, h, z + Math.sin(a) * 0.12);
    stem(g, [V3(x, 0, z), V3((x + top.x) / 2 - Math.cos(a) * 0.02, h * 0.5, (z + top.z) / 2 - Math.sin(a) * 0.02), top], 0.014, 0.008, leafC, h);
    for (let f = 0; f < florets; f++) {
      const t = 0.42 + (f / florets) * 0.58, n = q === 0 ? 2 : 3;
      const p = V3(x, 0, z).lerp(top, t).setY(h * t);
      const size = 0.115 * (1.2 - t * 0.75);
      for (let k = 0; k < n; k++) {
        const b = f * 1.3 + (k / n) * 6.283;
        const o = V3(Math.cos(b), 0, Math.sin(b));
        petal(g, { at: p, up: V3(0, 1, 0), out: o, len: size, width: size * 0.52, a0: 0.7, a1: 1.9, rows: 1, throat: [0.72, 0.66, 0.76], body: [1, 1, 1], rim: [1.08, 1.06, 1.08], sway: t, point: 0.5 });
      }
    }
  }
  const nl = [5, 7, 10][q];
  for (let l = 0; l < nl; l++) {
    const a = (l / nl) * 6.283 + r() * 0.6;
    leaf(g, { at: V3(0, 0, 0), dir: V3(Math.cos(a), 1.1 + r(), Math.sin(a)), len: 0.34 + r() * 0.16, width: 0.035, shape: SHAPES.strap, rows: 2, droop: 0.45, fold: 0.5, foot: mul(leafC, 0.55), tip: leafC, trans: 0.45, sway: (t) => t * 0.4 });
  }
}

/** Daisies and beach sunflowers: open flowers (tinted) on stems over a tuft of leaves. */
export function daisies(g: Geo, r: R, leafC: RGB, heads: number, q: number, centre: RGB = C(0xf2a81c)): void {
  for (let i = 0; i < heads; i++) {
    const a = (i / heads) * 6.283 + r(), d = Math.sqrt(r()) * 0.17;
    const x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.16 + r() * 0.2;
    const top = V3(x * 1.9, h, z * 1.9);
    stem(g, [V3(x, 0, z), top], 0.007, 0.005, leafC, 0.4);
    const up = V3(x * 2 + (r() - 0.5) * 0.7, 1, z * 2 + 0.35).normalize();
    ray(g, top, up, 0.066 + r() * 0.022, r() * 6.28, [8, 11, 13][q], centre);
  }
  const nl = [8, 13, 20][q];
  for (let l = 0; l < nl; l++) {
    const a = l * 2.4 + r() * 0.5;
    leaf(g, { at: V3(Math.cos(a) * 0.05, 0.01, Math.sin(a) * 0.05), dir: V3(Math.cos(a), 0.3 + r() * 1.3, Math.sin(a)), len: 0.13 + r() * 0.09, width: 0.034, shape: SHAPES.oval, rows: 1, droop: 0.35, foot: mul(leafC, 0.55), tip: vary(leafC, r()), sway: (t) => t * 0.2, veins: 4 });
  }
}

/** A round shrub of small leaves; `on` puts flowers, bracts or berries (tinted) on it. */
export function shrub(g: Geo, r: R, leafC: RGB, q: number, on: "dots" | "hibiscus" | "bougain" | "frangipani" | "berries" | null, count: number, o: { len?: number; width?: number; kind?: number } = {}): void {
  const clumps = 3;
  const spots: ((k: number) => [THREE.Vector3, THREE.Vector3])[] = [];
  const spin = r() * 6.28;
  for (let i = 0; i < clumps; i++) {
    const a = spin + (i / (clumps - 1)) * Math.PI * 2 * 0.6, d = i === 0 ? 0 : 0.27;
    const rad = i === 0 ? 0.31 : 0.2 + r() * 0.05;
    const c = V3(Math.cos(a) * d, i === 0 ? 0.36 : 0.2 + r() * 0.08, Math.sin(a) * d);
    spots.push(clump(g, c, rad, rad * 0.92, r, {
      n: Math.round([18, 32, 54][q] * (i === 0 ? 1 : 0.5)), leaf: leafC, len: (o.len ?? 0.17), width: (o.width ?? 0.056) * [1.7, 1.3, 1.12][q], kind: o.kind ?? SURF.OVAL, sway: 0.4, low: -0.75, foot: 0.35,
    }));
  }
  // short trunks
  for (let i = 0; i < 3; i++) { const a = i * 2.1 + spin; g.add(tube([V3(Math.cos(a) * 0.05, -0.02, Math.sin(a) * 0.05), V3(Math.cos(a) * 0.1, 0.22, Math.sin(a) * 0.1)], [0.026, 0.017], 4, false), { color: C(0x6a5038), mat: [0, 0, 0, 0.35], surf: [SURF.WOOD, 1, 1] }); }
  for (let i = 0; i < count; i++) {
    const [p, n] = spots[i % 5 < 3 ? 0 : 1 + (i % 2)](i + 1);
    const s = r();
    if (on === "hibiscus") hibiscus(g, p, n, 0.125 + s * 0.03, s * 6.28, q === 2 ? 2 : 1);
    else if (on === "frangipani") frangipani(g, p, n, 0.085 + s * 0.02, s * 6.28, q === 2 ? 2 : 1);
    else if (on === "bougain") for (let k = 0; k < (q === 0 ? 1 : 2); k++) bract(g, p.clone().add(V3((r() - 0.5) * 0.09, (r() - 0.3) * 0.06, (r() - 0.5) * 0.09)), n.clone().add(V3(r() - 0.5, 0, r() - 0.5)).normalize(), 0.075 + s * 0.02, r() * 6.28);
    else if (on === "berries") for (let k = 0; k < (q === 0 ? 1 : 3); k++) g.add(new THREE.IcosahedronGeometry((q === 0 ? 0.034 : 0.024) + s * 0.008, q === 2 && k === 0 && i % 2 ? 1 : 0), { m: M(p.x + (r() - 0.5) * 0.06, p.y + (r() - 0.5) * 0.04, p.z + (r() - 0.5) * 0.06), color: (lp) => mul([1, 1, 1], 0.8 + lp.y * 8), mat: [0.4, 0.2, 1, 1], surf: [SURF.GLOSS, 1, 1] });
    else bloom(g, p, n, 0.05 + s * 0.02, s * 6.28, 5);
  }
}

/** Agave, aloe, bromeliads: thick channelled leaves in a rosette; the heart or the tips tinted. */
export function rosette(g: Geo, r: R, leafC: RGB, q: number, tall = 0.5, heart = false): void {
  const n = [10, 15, 22][q];
  for (let i = 0; i < n; i++) {
    const k = i / n;                         // outer leaves first, upright ones in the middle
    const a = i * 2.39996;
    const up = 0.18 + 1.05 * k + r() * 0.12;
    const len = (0.5 - 0.2 * k) * (0.9 + r() * 0.2);
    const c = vary(leafC, r(), 0.1);
    leaf(g, {
      at: V3(Math.cos(a) * 0.03, 0.015 + k * 0.03, Math.sin(a) * 0.03), dir: V3(Math.cos(a) * Math.cos(up), Math.sin(up) * tall * 2, Math.sin(a) * Math.cos(up)), len, width: 0.062 * (1.1 - 0.4 * k),
      shape: heart ? SHAPES.strap : (t) => Math.pow(Math.sin(Math.PI * Math.pow(0.12 + 0.88 * t, 0.62)), 0.75), rows: q === 0 ? 2 : 3, droop: heart ? 0.55 : -0.22, fold: 0.55, veins: 0,
      foot: heart && k > 0.45 ? [1, 1, 1] : mul(c, 0.62), tip: heart ? c : mix(c, [1, 1, 1], 0.12), tint: heart ? (k > 0.45 ? (t) => 1 - t * 0.9 : 0) : (t) => Math.max(0, t - 0.82) * 5,
      trans: 0.25, sway: (t) => t * 0.08, occ: (t) => 0.4 + 0.6 * Math.max(t, k),
    });
  }
}

/** Beach morning glory: runners over the sand with shining round leaves and trumpets. */
export function creeper(g: Geo, r: R, leafC: RGB, flowers: number, q: number): void {
  const runners = [4, 5, 6][q], nodes = [4, 5, 6][q];
  const spots: [THREE.Vector3, number][] = [];
  for (let i = 0; i < runners; i++) {
    let dir = (i / runners) * Math.PI * 2 + r() * 0.6;
    let p = V3(0, 0.02, 0);
    const len = 0.42 + r() * 0.16, pts = [p];
    for (let s = 0; s < nodes; s++) {
      dir += (r() - 0.5) * 0.7;
      const e = p.clone().add(V3(Math.cos(dir), 0, Math.sin(dir)).multiplyScalar(len / nodes));
      e.y = 0.02 + 0.018 * Math.abs(Math.sin(s * 1.7 + i));
      const la = dir + (s % 2 ? 1 : -1) * (0.7 + r() * 0.5);
      const foot = e.clone(), out = V3(Math.cos(la), 0.9, Math.sin(la));
      const at = foot.clone().addScaledVector(out, 0.035);
      // Two lobes and a notch at the tip, folded along the middle: like a goat's foot.
      leaf(g, { at, dir: V3(Math.cos(la), 0.28 + r() * 0.3, Math.sin(la)), len: 0.082 + r() * 0.024, width: 0.042, rows: 1, kind: SURF.GOAT, fold: 0.3, droop: 0.12, foot: mul(leafC, 0.68), tip: vary(leafC, r(), 0.15), trans: 0.4, sway: (t) => 0.1 * t, occ: () => 0.85 });
      if (q > 0 && s === nodes - 1) leaf(g, { at: e, dir: V3(Math.cos(dir), 0.7, Math.sin(dir)), len: 0.07, width: 0.03, rows: 1, foot: mul(leafC, 0.8), tip: mix(leafC, [0.8, 0.9, 0.2], 0.25), sway: () => 0.1, occ: () => 0.9 });
      p = e; pts.push(p); spots.push([e, dir]);
    }
    if (q > 0) g.add(tube(pts.filter((_p, k) => k % 2 === 0), pts.filter((_p, k) => k % 2 === 0).map(() => 0.007), 3, false), { color: mix(leafC, C(0x9a5a3a), 0.6), mat: [0, 0, 0, 0.6] });
  }
  for (let i = 0; i < flowers && spots.length; i++) {
    const [s, d] = spots[Math.floor(r() * spots.length)];
    trumpet(g, s.clone().add(V3((r() - 0.5) * 0.03, 0.03, (r() - 0.5) * 0.03)), V3(Math.cos(d) * 0.45, 1, Math.sin(d) * 0.45 + 0.25).normalize(), 0.062 + r() * 0.018, r() * 6.28, q === 0 ? 5 : 6);
  }
}

/** A fern: arching fronds of leaflets round a heart of young curled ones. */
export function fern(g: Geo, r: R, leafC: RGB, q: number): void {
  const n = [7, 9, 13][q];
  for (let f = 0; f < n; f++) {
    const k = f / n;
    frond(g, V3(0, 0.02, 0), f * 2.39996 + r() * 0.3, r, {
      len: 0.62 + r() * 0.22 - k * 0.12, rise: 0.75 + k * 0.6 + r() * 0.2, droop: 0.75 + r() * 0.25, pairs: [7, 11, 14][q], rows: 0, leaflet: 0.3, width: [0.034, 0.026, 0.021][q],
      leaf: vary(leafC, r(), 0.12), tip: mix(leafC, [0.8, 0.9, 0.25], 0.3), rib: mix(mul(leafC, 0.6), C(0x6a4a2a), 0.4), sway: [0, 0.9], bare: 0.1, thick: 0.011, occ: 0.45,
    });
  }
}

/** Reeds and bulrushes: tall stalks, some with velvet heads (tinted), long leaves. */
export function reeds(g: Geo, r: R, leafC: RGB, head: RGB, stalks: number, q: number): void {
  for (let i = 0; i < stalks; i++) {
    const a = r() * Math.PI * 2, d = r() * 0.12;
    const x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.9 + r() * 0.6;
    const dir = V3(Math.cos(a), 0, Math.sin(a));
    blade(g, V3(x, 0, z), dir, h, 0.013, 0.12, mul(leafC, 0.6), mix(leafC, [0.9, 0.9, 0.6], 0.25), 0.45, 0, 3, 0.5);
    if (i % 2 === 0) {
      const top = V3(x + dir.x * 0.12 * h * 0.8, h * 0.84, z + dir.z * 0.12 * h * 0.8);
      g.add(new THREE.CapsuleGeometry(0.028, 0.13, 2, q === 0 ? 5 : 7), { m: M(top.x, top.y, top.z, 0.1 * dir.z, 0, -0.1 * dir.x), color: head, mat: [0.85, 0.2, 1, 1] });
      g.add(new THREE.ConeGeometry(0.006, 0.1, 3), { m: M(top.x, top.y + 0.13, top.z), color: mix(leafC, [0.9, 0.8, 0.5], 0.5), mat: [0.9, 0.2, 0, 1] });
    }
  }
  const nl = [6, 9, 14][q];
  for (let i = 0; i < nl; i++) {
    const a = i * 2.4 + r(), dir = V3(Math.cos(a), 0, Math.sin(a));
    blade(g, V3(dir.x * 0.04, 0, dir.z * 0.04), dir, 0.55 + r() * 0.55, 0.026, 0.35 + r() * 0.5, mul(leafC, 0.55), vary(leafC, r(), 0.14), 0.5, 0, 3, 0.5);
  }
}

/** A stalk with one big leaf hanging from its end, its face to the light. */
function bigLeaf(g: Geo, r: R, a: number, h: number, L: number, w: number, c: RGB, o: { shape: (t: number) => number; ts: number[]; sweep?: (t: number) => number; veins: number; droop: number; out?: number; rib?: RGB; wave?: number; kind?: number }): void {
  const dir = V3(Math.cos(a), 0, Math.sin(a)), out = o.out ?? 0.3;
  const top = V3(dir.x * out * h, h, dir.z * out * h);
  g.add(tube([V3(dir.x * 0.02, 0, dir.z * 0.02), V3(dir.x * out * h * 0.35, h * 0.6, dir.z * out * h * 0.35), top], [0.02, 0.015, 0.011], 4, false), { color: (_l, wp) => mul(o.rib ?? c, 0.55 + 0.4 * wp.y / h), mat: stemMat(h) });
  const sun = 0.75 + r() * 0.4;
  leaf(g, {
    at: top, dir: V3(dir.x, 0.12, dir.z), len: L, width: w, shape: o.shape, ts: o.ts, sweep: o.sweep, droop: o.droop, fold: 0.22, veins: o.veins, wave: o.wave, kind: o.kind,
    foot: mul(c, 0.72 * sun), tip: mix(mul(c, sun), [0.8, 0.9, 0.2], 0.1), trans: 0.6, sway: (t) => Math.min(1.2, h * 1.1 + t * 0.35), occ: (t) => 0.55 + 0.35 * Math.min(1, h * 1.2) + 0.1 * t, roll: (r() - 0.5) * 0.35,
  });
}

/** Elephant ears: great heart-shaped leaves on tall stalks. */
export function broadleaf(g: Geo, r: R, leafC: RGB, q: number): void {
  const n = [6, 8, 10][q];
  for (let i = 0; i < n; i++) {
    const h = 0.28 + ((i * 0.618) % 1) * 0.5, L = 0.42 + r() * 0.16;
    bigLeaf(g, r, i * 2.39996 + r() * 0.3, h, L, L * 0.4, vary(leafC, r(), 0.12), {
      shape: SHAPES.heart, ts: q === 0 ? [0.06, 0.45, 0.8] : [0.04, 0.2, 0.45, 0.7, 0.88], sweep: (t) => -0.3 * Math.pow(Math.max(0, 1 - t * 2.6), 1.5) - 0.03, veins: 6, droop: 0.42, out: 0.45, wave: 0.05,
    });
  }
}

/** Monstera: heart-shaped leaves, slotted and holed between their veins (cut by the shader). */
export function monstera(g: Geo, r: R, leafC: RGB, q: number): void {
  const n = [6, 8, 11][q];
  for (let i = 0; i < n; i++) {
    const h = 0.25 + ((i * 0.618) % 1) * 0.5, L = 0.44 + r() * 0.16;
    bigLeaf(g, r, i * 2.39996 + r() * 0.3, h, L, L * 0.46, vary(leafC, r(), 0.12), {
      shape: SHAPES.heart, ts: q === 0 ? [0.06, 0.45, 0.8] : [0.04, 0.2, 0.42, 0.66, 0.86], sweep: (t) => -0.28 * Math.pow(Math.max(0, 1 - t * 2.6), 1.5) - 0.02, veins: 6, droop: 0.4, out: 0.5, kind: SURF.MONSTERA,
    });
  }
}

/** Sea grape: round leathery leaves with red veins, clusters of grapes (tinted) hanging down. */
export function seaGrape(g: Geo, r: R, leafC: RGB, q: number): void {
  shrub(g, r, leafC, q, "berries", 6, { len: 0.15, width: 0.08, kind: SURF.ROUND });
}

/** Bird of paradise: paddle leaves, and on tall stalks a beak opening into orange and blue flames. */
export function birdOfParadise(g: Geo, r: R, leafC: RGB, q: number): void {
  const n = [5, 7, 9][q];
  for (let i = 0; i < n; i++) {
    const h = 0.3 + r() * 0.35, L = 0.4 + r() * 0.12;
    bigLeaf(g, r, i * 2.39996, h, L, L * 0.2, vary(leafC, r(), 0.12), { shape: SHAPES.paddle, ts: q === 0 ? [0.2, 0.7] : [0.12, 0.4, 0.7, 0.9], veins: 9, droop: 0.32, out: 0.35, wave: 0.12 });
  }
  const beak = mix(leafC, C(0xb03a2a), 0.35);
  for (let i = 0; i < 3; i++) {
    const a = i * 2.2 + r(), d = V3(Math.cos(a), 0, Math.sin(a)), h = 0.72 + r() * 0.25;
    const top = V3(d.x * 0.14, h, d.z * 0.14);
    stem(g, [V3(d.x * 0.03, 0, d.z * 0.03), V3(d.x * 0.06, h * 0.55, d.z * 0.06), top], 0.013, 0.011, leafC, h);
    leaf(g, { at: top.clone().addScaledVector(d, -0.03), dir: V3(d.x, 0.16, d.z), len: 0.24, width: 0.024, shape: SHAPES.lance, rows: 2, fold: 1.3, droop: 0.05, foot: beak, tip: mix(beak, [0.9, 0.35, 0.1], 0.4), trans: 0.2, sway: () => 1, occ: () => 0.9 });
    for (let k = 0; k < 4; k++) leaf(g, { at: top.clone().addScaledVector(d, 0.02 + k * 0.016), dir: V3(d.x * (0.1 + k * 0.28), 1, d.z * (0.1 + k * 0.28)).add(V3(-d.z, 0, d.x).multiplyScalar((k % 2 ? 1 : -1) * 0.16)), len: 0.17 - k * 0.012, width: 0.022, shape: SHAPES.lance, rows: 1, fold: 0.5, droop: 0, foot: [1, 1, 1], tip: [1.05, 1.05, 1.05], tint: 1, trans: 0.7, sway: () => 1, occ: () => 1, kind: SURF.PETAL });
    leaf(g, { at: top.clone().addScaledVector(d, 0.05), dir: V3(d.x, 0.75, d.z), len: 0.15, width: 0.015, rows: 1, droop: 0, foot: [0.05, 0.08, 0.5], tip: [0.12, 0.14, 0.85], trans: 0.5, sway: () => 1, occ: () => 1, kind: SURF.PETAL });
  }
}

/** Torch ginger and heliconia: cones of waxy bracts (tinted) on stalks between long leaves. */
export function ginger(g: Geo, r: R, leafC: RGB, q: number): void {
  const n = [6, 8, 11][q];
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996;
    leaf(g, { at: V3(0, 0, 0), dir: V3(Math.cos(a), 1.3 + r() * 1.2, Math.sin(a)), len: 0.72 + r() * 0.25, width: 0.075, shape: SHAPES.lance, rows: q === 0 ? 2 : 3, droop: 0.42, fold: 0.35, veins: 10, foot: mul(leafC, 0.5), tip: vary(leafC, r(), 0.12), trans: 0.55, sway: (t) => t });
  }
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + r(), h = 0.52 + r() * 0.3, x = Math.cos(a) * 0.1, z = Math.sin(a) * 0.1;
    stem(g, [V3(x * 0.3, 0, z * 0.3), V3(x, h, z)], 0.014, 0.012, leafC, h);
    const rows = q === 0 ? 3 : 5;
    for (let k = 0; k < rows; k++) {
      const m = k === rows - 1 ? 3 : q === 2 ? 6 : 4, s = 0.12 * (1 - 0.13 * k);
      for (let j = 0; j < m; j++) {
        const b = (j / m) * 6.283 + k * 0.6;
        petal(g, { at: V3(x, h + k * 0.036, z), up: V3(0, 1, 0), out: V3(Math.cos(b), 0, Math.sin(b)), len: s, width: s * 0.42, a0: 0.85 - k * 0.1, a1: 1.55 - k * 0.32, rows: 1, throat: [0.62, 0.55, 0.55], body: [1, 0.96, 0.96], rim: [1.15, 1.05, 0.95], point: 0.7, sway: 0.9, trans: 0.4 });
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Seabed

/** Staghorn coral: forking branches, thick at the foot, their tips pale. */
export function branchCoral(g: Geo, r: R, q: number): void {
  const sides = q === 0 ? 4 : 5;
  const grow = (p: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, d: number) => {
    const end = p.clone().addScaledVector(dir, len).add(V3(0, len * 0.1, 0));
    const mid = p.clone().lerp(end, 0.5).add(V3((r() - 0.5) * len * 0.18, 0, (r() - 0.5) * len * 0.18));
    const tipR = d === 0 ? rad * 0.55 : rad * 0.8;
    const straight = q === 0 || (d === 0 && q < 2);
    g.add(tube(straight ? [p, end] : [p, mid, end], straight ? [rad, tipR] : [rad, rad * 0.92, tipR], sides, d === 0), {
      color: (_lp, wp) => { const t = d === 0 ? Math.min(1, wp.distanceTo(p) / len) : 0; return mix(mix([0.55, 0.5, 0.5], [1, 0.98, 0.98], Math.min(1, wp.y / 0.42)), [1.25, 1.22, 1.15], t * t * 0.85); },
      mat: (_lp, wp) => [Math.min(1, wp.y / 0.6) * 0.06, 0.35, d === 0 ? 1 - 0.55 * Math.min(1, wp.distanceTo(p) / len) ** 3 : 1, Math.min(1, 0.35 + wp.y / 0.42)], surf: [SURF.CORAL, 1, 1],
    });
    if (d === 0) return;
    const n = d >= 2 ? 3 : 2, spin = r() * 6.28;
    for (let i = 0; i < n; i++) {
      const a = spin + (i / n) * 6.283;
      grow(end, dir.clone().add(V3(Math.cos(a) * 0.75, 0.25, Math.sin(a) * 0.75)).normalize(), len * (0.68 + r() * 0.2), tipR * 0.92, d - 1);
    }
  };
  const n = q === 1 ? 4 : 3;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r();
    grow(V3(Math.cos(a) * 0.05, -0.03, Math.sin(a) * 0.05), V3(Math.cos(a) * 0.65, 1, Math.sin(a) * 0.65).normalize(), 0.2, 0.05, q === 2 ? 2 : 1);
  }
}

/** Table coral: broad plates on short stems, one above the other, their rims pale. */
export function tableCoral(g: Geo, r: R, q: number): void {
  const plates = q === 0 ? 2 : 3, seg = [10, 18, 26][q];
  for (let k = 0; k < plates; k++) {
    const y = 0.13 + k * 0.13, R0 = 0.46 - k * 0.1, a0 = r() * 6.28;
    const cx = Math.cos(k * 2.3 + a0) * 0.12 * (k > 0 ? 1 : 0.3), cz = Math.sin(k * 2.3 + a0) * 0.12 * (k > 0 ? 1 : 0.3);
    g.add(tube([V3(cx * 0.4, 0, cz * 0.4), V3(cx, y - 0.02, cz)], [0.05, 0.1], 6, false), { color: [0.6, 0.55, 0.55], mat: [0, 0.1, 1, 0.5], surf: [SURF.CORAL, 1, 1] });
    const rim = Array.from({ length: seg }, (_v, i) => { const a = (i / seg) * 6.283; return R0 * (0.88 + 0.09 * Math.sin(a * 3 + a0) + 0.05 * Math.sin(a * 5 + a0 * 2 + k) + 0.03 * Math.sin(a * 9 + k * 2)); });
    const row = (f: number, h: number, c: RGB, up: number, occ: number) => rim.map((rr, i) => {
      const a = (i / seg) * 6.283;
      return g.vert(V3(cx + Math.cos(a) * rr * f, y + h + 0.012 * f * Math.sin(a * 4 + a0 + k), cz + Math.sin(a) * rr * f), V3(Math.cos(a) * 0.35, up, Math.sin(a) * 0.35).normalize(), c, [0, 0.25, 1, occ], [SURF.CORAL, 0, 0]);
    });
    const mid = g.vert(V3(cx, y - 0.02, cz), V3(0, 1, 0), [0.85, 0.82, 0.82], [0, 0.2, 1, 0.8], [SURF.CORAL, 0, 0]);
    const a1 = row(0.55, 0.0, [0.92, 0.9, 0.9], 1, 0.9), b1 = row(1, 0.045, [1.2, 1.17, 1.14], 1, 1), c1 = row(0.97, 0.015, [0.8, 0.76, 0.76], -0.6, 0.6), d1 = row(0.25, -0.045, [0.5, 0.45, 0.45], -1, 0.35);
    for (let i = 0; i < seg; i++) {
      const j = (i + 1) % seg;
      g.idx.push(mid, a1[j], a1[i]);
      for (const [p, s] of [[a1, b1], [b1, c1], [c1, d1]]) g.idx.push(p[i], p[j], s[i], p[j], s[j], s[i]);
    }
  }
}

/** Brain coral: a boulder of winding ridges. */
export function headCoral(g: Geo, r: R, q: number): void {
  const lumps = q === 0 ? 1 : 3;
  for (let k = 0; k < lumps; k++) {
    const s = k === 0 ? 0.42 : 0.2 + r() * 0.07, a = k * 2.4 + r(), d = k === 0 ? 0 : 0.36;
    const b = blob(s, k === 0 ? [1, 2, 3][q] : [0, 0, 1][q], r() * 50, 0.14, 0.78);
    g.add(b, {
      m: M(Math.cos(a) * d, k === 0 ? 0.05 : 0.02, Math.sin(a) * d),
      color: (lp) => mix([0.5, 0.46, 0.46], [1.05, 1.02, 1], Math.min(1, 0.35 + (lp.y / s) * 0.8)), mat: (lp) => [0, 0.15, 1, Math.min(1, 0.45 + (lp.y / s) * 0.7)], surf: [SURF.CORAL, 1, 1],
    });
  }
}

/** Tube sponges: a cluster of upright chimneys, open at the top. */
export function tubeCoral(g: Geo, r: R, q: number): void {
  const n = [5, 7, 9][q], sides = [6, 8, 10][q];
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996, d = 0.06 + Math.sqrt(i / n) * 0.2, h = (0.5 - d * 0.8) * (0.75 + r() * 0.5), rad = 0.042 + r() * 0.022;
    const lx = Math.cos(a) * (0.05 + r() * 0.08), lz = Math.sin(a) * (0.05 + r() * 0.08), x = Math.cos(a) * d, z = Math.sin(a) * d;
    const pts = [V3(x, -0.03, z), V3(x + lx * 0.3, h * 0.45, z + lz * 0.3), V3(x + lx, h, z + lz)];
    g.add(tube(pts, [rad * 0.72, rad * 0.95, rad * 1.12], sides, false), { color: (_lp, wp) => mix([0.55, 0.5, 0.52], [1.12, 1.08, 1.06], Math.min(1, wp.y / h)), mat: (_lp, wp) => [Math.min(1, wp.y / 0.5) * 0.12, 0.4, 1, Math.min(1, 0.35 + wp.y / h)], surf: [SURF.CORAL, 1, 1] });
    // a rolled lip, and the dark inside
    const top = pts[2];
    g.add(tube([top, top.clone().add(V3(0, 0.008, 0)), V3(top.x - lx * 0.25, h - rad * 1.6, top.z - lz * 0.25)], [rad * 1.12, rad * 0.82, rad * 0.5], sides, true), { color: (lp) => (lp.y > h - 0.02 ? [1.2, 1.16, 1.12] : [0.28, 0.22, 0.26]), mat: (lp) => [0.12, 0.3, 1, lp.y > h - 0.02 ? 1 : 0.3] });
  }
}

/** A sea fan: a flat lace of branches on a short foot, swaying (the holes: see LACE in lit.ts). */
export function seaFan(g: Geo, r: R, q: number): void {
  const fans = q === 0 ? 1 : 2;
  for (let f = 0; f < fans; f++) {
    const yaw = f * 0.9 + (r() - 0.5) * 0.4, s = f === 0 ? 1 : 0.68, m = M(f * 0.09, 0, f * 0.07, 0, yaw, f * -0.25, s);
    const seg = [8, 12, 16][q], rings = q === 0 ? 2 : 3;
    const base = V3(0, 0.03, 0), pt = (i: number, k: number) => {
      const a = -1.25 + (i / seg) * 2.5, rr = (0.52 + 0.035 * Math.sin((i / seg) * 9 + f * 3) - 0.03 * a * a) * (k / rings);
      return V3(Math.sin(a) * rr, base.y + Math.cos(a) * rr, Math.sin(Math.sin(a) * rr * 7) * 0.035);
    };
    const put = (p: THREE.Vector3, t: number) => g.vert(p.clone().applyMatrix4(m), V3(Math.sin(yaw), 0.12, Math.cos(yaw)).normalize(), mix([0.62, 0.56, 0.58], [1.1, 1.06, 1.06], t), [t * 0.8, 0.65, 1, 0.5 + 0.5 * t], [SURF.LACE, 0, t]);
    const foot = put(base, 0);
    let prev: number[] = [];
    for (let k = 1; k <= rings; k++) {
      const row = Array.from({ length: seg + 1 }, (_v, i) => put(pt(i, k), k / rings));
      for (let i = 0; i < seg; i++) { if (k === 1) g.idx.push(foot, row[i + 1], row[i]); else g.idx.push(prev[i], prev[i + 1], row[i], prev[i + 1], row[i + 1], row[i]); }
      prev = row;
    }
    for (const a of [-0.8, -0.3, 0.25, 0.75]) {
      const e = V3(Math.sin(a) * 0.4, 0.03 + Math.cos(a) * 0.4, Math.sin(Math.sin(a) * 0.4 * 7) * 0.035);
      g.add(tube([V3(0, -0.02, 0), base.clone().lerp(e, 0.5), e], [0.02, 0.011, 0.004], 4, false), { m, color: [0.72, 0.64, 0.66], mat: (_l, wp) => [Math.min(1, wp.y / 0.5) * 0.8, 0.3, 1, 0.8] });
    }
  }
}

/** Kelp: tall ribbons with ruffled edges and little floats. */
export function kelp(g: Geo, r: R, leafC: RGB, q: number): void {
  const fronds = [2, 3, 4][q];
  for (let f = 0; f < fronds; f++) {
    const a = r() * Math.PI * 2, dir = V3(Math.cos(a), 0, Math.sin(a)), h = 1.1 + r() * 0.6, n = [4, 6, 8][q];
    const spine: THREE.Vector3[] = [];
    for (let i = 0; i <= n; i++) { const t = i / n; spine.push(V3(dir.x * 0.25 * t * t + Math.sin(t * 5 + a) * 0.06, h * t, dir.z * 0.25 * t * t + Math.cos(t * 4 + a) * 0.06)); }
    const ws = spine.map((_p, i) => (0.02 + 0.07 * Math.sin(Math.PI * Math.min(1, (i / n) * 1.08))) * (i % 2 ? 1.15 : 0.85));
    g.add(ribbon(spine, ws, V3(-dir.z, 0, dir.x), 0.25), { color: (lp) => mix(mul(leafC, 0.55), mix(leafC, [0.9, 0.75, 0.2], 0.3), lp.y / h), mat: (lp) => [lp.y / h, 0.65, 0, 0.4 + 0.6 * lp.y / h], surf: [LEAFY, 1, 12] });
    for (const k of [[2], [2, 4], [2, 4, 6]][q]) { const fl = spine[k]; g.add(new THREE.IcosahedronGeometry(0.032, q === 2 && k === 4 ? 1 : 0), { m: M(fl.x + dir.z * 0.03, fl.y, fl.z - dir.x * 0.03), color: mix(leafC, [0.9, 0.75, 0.2], 0.5), mat: [k / n, 0.4, 0, 1], surf: [SURF.GLOSS, 1, 1] }); }
  }
}

/** A sea anemone: a squat column under a crown of soft swaying tentacles (tinted, may glow). */
export function anemone(g: Geo, r: R, q: number): void {
  g.add(new THREE.CylinderGeometry(0.13, 0.15, 0.12, 9, 1, false), { m: M(0, 0.05, 0), color: (lp) => (lp.y > 0.05 ? [0.7, 0.55, 0.62] : [0.5, 0.42, 0.5]), mat: [0, 0.3, 0.7, 0.55] });
  const n = [14, 24, 38][q];
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996, k = Math.sqrt((i + 0.5) / n), rr = 0.13 * k;
    const s = V3(Math.cos(a) * rr, 0.11, Math.sin(a) * rr), out = 0.05 + 0.14 * k, h = 0.2 - 0.09 * k + r() * 0.05;
    const e = V3(s.x + Math.cos(a) * out, 0.11 + h, s.z + Math.sin(a) * out);
    g.add(tube(q === 0 ? [s, e] : curve(s, V3(s.x * 1.15, 0.11 + h * 0.9, s.z * 1.15), e, 2), q === 0 ? [0.018, 0.013] : [0.017, 0.014, 0.013], 4, true), { color: (lp) => mix([0.62, 0.6, 0.62], [1.25, 1.2, 1.2], Math.min(1, (lp.y - 0.1) / h) ** 1.5), mat: (lp) => [Math.min(1, (lp.y - 0.1) / 0.2), 0.7, 1, 0.45 + 0.55 * Math.min(1, (lp.y - 0.1) / h)] });
  }
}

/** A sea pen: a feathery quill on a stalk (tinted, may glow). */
export function seaPen(g: Geo, r: R, q: number): void {
  const h = 0.5 + r() * 0.15, n = [8, 11, 15][q];
  g.add(new THREE.CylinderGeometry(0.01, 0.022, h, 5, 1, true), { m: M(0, h * 0.5, 0), color: [0.75, 0.68, 0.64], mat: (lp) => [Math.max(0, lp.y / h + 0.5) * 0.8, 0.3, 0.4, 0.7] });
  for (let i = 0; i < n; i++) {
    const t = 0.35 + (i / n) * 0.63, w = 0.16 * Math.pow(Math.sin(Math.PI * ((i + 0.7) / (n + 0.4))), 0.7);
    for (const sd of [-1, 1]) leaf(g, { at: V3(0, h * t, 0), dir: V3(sd, 0.75, 0.25), len: w, width: 0.02, rows: 1, droop: 0.15, foot: [0.8, 0.78, 0.8], tip: [1.25, 1.22, 1.25], tint: 1, trans: 0.7, sway: (k) => t * 0.8 + k * 0.25, occ: () => 1, kind: SURF.PLAIN });
  }
}

/** Leaf coral: thin ruffled leaves standing in a rose. */
export function leafCoral(g: Geo, r: R, q: number): void {
  const n = [6, 9, 13][q], seg = q === 0 ? 3 : 5;
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996, k = Math.sqrt((i + 0.4) / n), h = 0.36 - 0.14 * k, lean = 0.25 + 0.75 * k;
    const c = V3(Math.cos(a) * 0.1 * k, 0, Math.sin(a) * 0.1 * k), out = V3(Math.cos(a), 0, Math.sin(a)), side = V3(-out.z, 0, out.x), w = 0.16 + r() * 0.05;
    const nrm = out.clone().multiplyScalar(-0.8).add(V3(0, 0.6, 0)).normalize();
    const row = (t: number, col: RGB) => Array.from({ length: seg + 1 }, (_v, j) => {
      const y = (j / seg) * 2 - 1, ruf = Math.sin(j * 2.6 + i) * 0.05 * t;
      return g.vert(c.clone().addScaledVector(side, y * w * (0.35 + 0.65 * t)).addScaledVector(out, lean * h * t * t + ruf + y * y * -0.06).add(V3(0, h * t * (1 - 0.18 * y * y) - 0.02, 0)), nrm.clone().addScaledVector(side, -y * 0.4 + ruf * 6).normalize(), col, [t * 0.05, 0.45, 1, 0.35 + 0.65 * t], [SURF.CORAL, 0, 0]);
    });
    const p0 = row(0, [0.5, 0.46, 0.48]), p1 = row(0.6, [0.9, 0.87, 0.88]), p2 = row(1, [1.25, 1.2, 1.18]);
    for (const [p, s] of [[p0, p1], [p1, p2]]) for (let j = 0; j < seg; j++) g.idx.push(p[j], p[j + 1], s[j], p[j + 1], s[j + 1], s[j]);
  }
}

/** A sea urchin: a dark ball with spines. Tinted. */
export function urchin(g: Geo, r: R): void {
  g.add(new THREE.IcosahedronGeometry(0.1, 0), { m: M(0, 0.06, 0, 0, 0, 0, 1, 0.75, 1), color: [0.8, 0.8, 0.8], mat: [0, 0.1, 1, 0.8] });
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

/** A starfish: five plump arms, bumps along their backs. Tinted. */
export function starfish(g: Geo, r: R, q = 1): void {
  const n = q === 0 ? 2 : 3, R0 = 0.17;
  const top = g.vert(V3(0, 0.05, 0), V3(0, 1, 0), [1.1, 1.08, 1.05], [0, 0.15, 1, 1], [SURF.CORAL, 0, 0]);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.283 + (r() - 0.5) * 0.2, d = V3(Math.cos(a), 0, Math.sin(a)), s = V3(-d.z, 0, d.x), bend = (r() - 0.5) * 0.05;
    let prev: number[] = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n, rr = 0.032 + (R0 - 0.032) * t, w = 0.052 * Math.pow(1 - t, 0.6) + 0.012, h = 0.045 * (1 - t * 0.7);
      const c = d.clone().multiplyScalar(rr).addScaledVector(s, bend * t * t);
      const row = [-1, 0, 1].map((y) => g.vert(c.clone().addScaledVector(s, y * w).add(V3(0, y === 0 ? h : 0.002, 0)), V3(s.x * y * 0.9, y === 0 ? 1 : 0.45, s.z * y * 0.9).normalize(), y === 0 ? [1.15, 1.12, 1.08] : [0.8, 0.78, 0.78], [0, 0.15, 1, y === 0 ? 1 : 0.7], [SURF.CORAL, 0, 0]));
      if (!prev.length) g.idx.push(top, row[1], row[0], top, row[2], row[1]);
      else g.idx.push(prev[0], prev[1], row[0], prev[1], row[1], row[0], prev[1], prev[2], row[1], prev[2], row[2], row[1]);
      prev = row;
    }
  }
}

/** A smooth pebble or cobble. Optional mossy top. */
export function pebble(g: Geo, r: R, moss?: RGB, q = 1): void {
  const b = blob(0.5, [0, 1, 2][q], r() * 60, 0.22, 0.55);
  const sx = 0.8 + r() * 0.4, sz = 0.8 + r() * 0.4;
  g.add(b, {
    m: M(0, 0.06, 0, 0, 0, 0, sx, 1, sz),
    color: (lp, _wp, n) => { const base = mix([0.6, 0.58, 0.62], [1.08, 1.06, 1.0], Math.min(1, Math.max(0, lp.y / 0.25 + 0.4))); return moss && n.y > 0.6 ? mix(base, moss, 0.75) : base; },
    mat: (lp, _wp, n) => [0, 0, moss && n.y > 0.6 ? 0 : 1, Math.min(1, 0.55 + lp.y * 2)], surf: [SURF.ROCK, 1, 1],
  });
}

/** Seashells lying on the sand: a ribbed fan, and a little turret beside it. Tinted. */
export function shell(g: Geo, r: R, q = 1): void {
  const ribs = q === 0 ? 5 : 8;
  const hinge = g.vert(V3(0, 0.02, -0.05), V3(0, 1, 0), [0.8, 0.72, 0.7], [0, 0.1, 1, 0.9], [SURF.GLOSS, 0, 0]);
  let prev: number[] = [];
  for (let k = 1; k <= 2; k++) {
    const row = Array.from({ length: ribs * 2 + 1 }, (_v, i) => {
      const a = -1.2 + (i / (ribs * 2)) * 2.4, t = k / 2, rr = 0.125 * t * (i % 2 ? 1.04 : 1), hh = (k === 1 ? 0.042 : 0.004) + (i % 2 ? 0.006 : -0.002) * k;
      return g.vert(V3(Math.sin(a) * rr, hh, -0.05 + Math.cos(a) * rr), V3(Math.sin(a) * 0.5 + (i % 2 ? 0 : Math.sign(a || 1) * 0.3), 1, Math.cos(a) * 0.55 * t).normalize(), i % 2 ? [1.12, 1.06, 1.02] : mix([0.92, 0.82, 0.8], [0.78, 0.6, 0.58], t), [0, 0.1, 1, i % 2 ? 1 : 0.8], [SURF.GLOSS, 0, 0]);
    });
    for (let i = 0; i < ribs * 2; i++) { if (k === 1) g.idx.push(hinge, row[i], row[i + 1]); else g.idx.push(prev[i], row[i], prev[i + 1], prev[i + 1], row[i], row[i + 1]); }
    prev = row;
  }
  if (q > 0) {
    const pts: THREE.Vector3[] = [], rad: number[] = [], n = 9;
    for (let i = 0; i <= n; i++) { const t = i / n; pts.push(V3(0.13 + t * 0.12, 0.022 * (1 - t * 0.6), 0.03 + t * 0.03)); rad.push(0.024 * (1 - t) * (i % 2 ? 0.86 : 1.08) + 0.002); }
    g.add(tube(pts, rad, 7, true), { color: (lp) => mix([1.05, 1, 0.95], [0.8, 0.62, 0.55], 0.5 + 0.5 * Math.sin(lp.x * 260)), mat: [0, 0.1, 1, 0.95], surf: [SURF.GLOSS, 1, 1] });
  }
  void r;
}
