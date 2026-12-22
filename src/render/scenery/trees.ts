// Trees and big plants for silhouette and depth, merged into the beach's static scenery: coconut
// palms, bananas, great flowering bushes, wind-shaped pines, birches and rowans. `q` is the
// picture level (0, 1, 2); `far` trees standing well behind the beach are drawn more simply.
import * as THREE from "three";
import { C, curve, Geo, M, mix, mul, SURF, tube, V3, vary, type RGB } from "./geo";
import { bract, clump, flower, frangipani, frond, hibiscus, leaf, SHAPES, type R } from "./foliage";

function trunk(g: Geo, pts: THREE.Vector3[], radii: number[], sides: number, paint: (t: number, lp: THREE.Vector3, n: THREE.Vector3) => RGB, sway: (t: number) => number, wood: [number, number] = [1, 1]): void {
  const h0 = pts[0].y, h1 = pts[pts.length - 1].y;
  g.add(tube(pts, radii, sides, true), {
    color: (lp, _wp, n) => paint((lp.y - h0) / Math.max(1e-3, h1 - h0), lp, n),
    mat: (lp) => { const t = (lp.y - h0) / Math.max(1e-3, h1 - h0); return [sway(t), 0, 0, 0.4 + 0.6 * Math.min(1, t * 3)]; },
    surf: [SURF.WOOD, wood[0], wood[1]],
  });
}
const taper = (n: number, r0: number, r1: number) => Array.from({ length: n }, (_v, i) => r0 + (r1 - r0) * (i / (n - 1)));

/** A wind-shaped pine: a leaning trunk and flat cloud-like layers of needles. */
export function pine(g: Geo, at: THREE.Vector3, h: number, lean: THREE.Vector2, r: R, leafC: RGB = C(0x3f6e3a), q = 1): void {
  const top = V3(at.x + lean.x * h * 0.45, at.y + h * 0.82, at.z + lean.y * h * 0.45);
  const mid = V3(at.x + lean.x * h * 0.05, at.y + h * 0.45, at.z + lean.y * h * 0.05);
  const pts = curve(V3(at.x, at.y - 0.3, at.z), mid, top, 7);
  const bark = C(0x7a4e36), barkL = C(0xb8764a);
  trunk(g, pts, taper(8, h * 0.045, h * 0.016), 8, (t) => mix(mul(bark, 0.8), barkL, t * 0.8), (t) => t * t * 1.2);
  const clouds: [THREE.Vector3, number][] = [[top.clone().add(V3(0, h * 0.05, 0)), h * 0.3]];
  for (let i = 0; i < 4; i++) {
    const t = 0.5 + i * 0.12, p = pts[Math.round(t * (pts.length - 1))];
    const a = i * 2.4 + r(), len = h * (0.22 + r() * 0.12);
    const e = V3(p.x + Math.cos(a) * len + lean.x * len * 0.6, p.y + len * 0.35, p.z + Math.sin(a) * len + lean.y * len * 0.6);
    g.add(tube([p, p.clone().lerp(e, 0.5).add(V3(0, len * 0.12, 0)), e], [h * 0.016, h * 0.012, h * 0.008], 5, false), { color: bark, mat: [t * t, 0, 0, 0.6], surf: [SURF.WOOD, 1, 1] });
    clouds.push([e, h * (0.17 + r() * 0.07)]);
  }
  clouds.forEach(([c, rad], i) => {
    clump(g, c, rad, rad * 0.42, r, { n: Math.round([26, 60, 100][q] * (i ? 0.7 : 1)), leaf: vary(leafC, r(), 0.1), len: rad * 0.42, width: rad * [0.09, 0.06, 0.045][q], shape: SHAPES.lance, veins: 0, sway: 1.2, low: -0.35, droop: -0.1, trans: 0.25 });
  });
}

/** A coconut palm: a ringed trunk swinging up to a crown of feathery fronds, dead ones hanging under
 *  it, coconuts between. */
export function palm(g: Geo, at: THREE.Vector3, h: number, lean: THREE.Vector2, r: R, leafC: RGB = C(0x4f9a38), q = 1, far = false): void {
  const lod = far ? Math.max(0, q - 1) : q;
  // The trunk swings out low down and rights itself towards the crown.
  const pt = (t: number) => V3(at.x + lean.x * h * (1 - Math.pow(1 - t, 1.9)) * 0.95, at.y - 0.25 + (h + 0.25) * t, at.z + lean.y * h * (1 - Math.pow(1 - t, 1.9)) * 0.95);
  const segs = [9, 26, 40][lod];
  const pts: THREE.Vector3[] = [], rad: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    pts.push(pt(t));
    const foot = Math.pow(Math.max(0, 1 - t * 9), 2) * 0.55;
    // Every other ring stands out a little: the scars of fallen fronds.
    rad.push(h * (0.0225 - 0.007 * t) * (1 + foot) * (lod === 0 ? 1 : i % 2 ? 1.07 : 0.94));
  }
  const bark = C(0xb59a7c), scar = C(0x7c654f);
  trunk(g, pts, rad, [6, 8, 10][lod], (t, lp) => {
    const i = Math.round(t * segs);
    const c = mix(mix(C(0x8a7058), bark, Math.min(1, t * 5)), C(0xcdb698), t * 0.35);
    return lod === 0 || i % 2 ? c : mix(c, scar, 0.5 + 0.2 * Math.sin(lp.x * 31 + lp.z * 27));
  }, (t) => t * t * 1.6, [1, 0.6]);
  const top = pt(1).add(V3(0, -h * 0.004, 0));
  // Fibre and old leaf bases round the crown's foot.
  g.add(new THREE.CylinderGeometry(h * 0.026, h * 0.017, h * 0.05, 8, 1, true), { m: M(top.x, top.y - h * 0.012, top.z), color: (lp) => (lp.y > 0 ? mix(leafC, C(0x9a7a4a), 0.55) : C(0x7a5a3a)), mat: [1.6, 0, 0, 0.55], surf: [SURF.FUR, 0.6, 0.4] });
  const strip = q === 0 || far, nf = [11, 15, 20][lod], pairs = strip ? [4, 5, 6][lod] : [11, 19, 27][lod];
  const tip = mix(leafC, [0.75, 0.85, 0.15], 0.16), rib = mix(leafC, [0.8, 0.75, 0.3], 0.55);
  for (let f = 0; f < nf; f++) {
    const k = f / nf;                       // 0 the lowest, oldest fronds .. 1 the spear in the middle
    const L = h * (0.44 + r() * 0.08) * (1 - 0.32 * k * k);
    frond(g, top, f * 2.39996 + r() * 0.3, r, {
      len: L, rise: 0.08 + 1.05 * Math.pow(k, 1.2) + r() * 0.1, droop: 0.78 - 0.25 * k + r() * 0.16, pairs, rows: strip ? -1 : lod === 2 ? 1 : 0,
      leaflet: 0.3, width: [0.0175, 0.0115, 0.0085][lod], leaf: vary(mix(mix(leafC, C(0xa09030), 0.16 * (1 - k)), leafC, k), r(), 0.1), tip, rib,
      sway: [1.6, 3.8], thick: 0.0085, bare: 0.1, occ: 0.42 + 0.3 * k,
    });
  }
  // Two or three dead ones hang down against the trunk.
  for (let f = 0; f < (lod === 0 ? 1 : 3); f++) {
    frond(g, top.clone().add(V3(0, -h * 0.012, 0)), f * 2.3 + r() * 2, r, { len: h * 0.27, rise: -0.55, droop: 1.35, pairs: strip ? 4 : Math.round(pairs * 0.6), rows: strip ? -1 : 0, leaflet: 0.2, width: 0.012, leaf: C(0xa8824c), tip: C(0xcaa870), rib: C(0x8a6a40), sway: [1.6, 2.6], occ: 0.5 });
  }
  const nuts = lod === 0 ? 4 : 8;
  for (let k = 0; k < nuts; k++) {
    const a = k * 2.4 + r() * 0.5, d = h * (0.022 + r() * 0.012), s = h * (0.0165 + r() * 0.004);
    const c = r() < 0.6 ? C(0x7aa03a) : r() < 0.6 ? C(0xd89a3a) : C(0x7a4e2a);
    g.add(new THREE.IcosahedronGeometry(1, lod === 0 ? 0 : 1).scale(s, s * 1.2, s), { m: M(top.x + Math.cos(a) * d, top.y - h * (0.018 + r() * 0.02), top.z + Math.sin(a) * d), color: (lp) => mul(c, 0.75 + 0.35 * (lp.y / s)), mat: [1.6, 0, 0, 0.6], surf: [SURF.GLOSS, 1, 1] });
  }
}

/** A birch (white trunk with dark marks) or a rowan (red berries). */
export function birch(g: Geo, at: THREE.Vector3, h: number, r: R, leafC: RGB, berries?: RGB, q = 1): void {
  const lean = V3((r() - 0.5) * 0.25, 1, (r() - 0.5) * 0.25);
  const top = at.clone().addScaledVector(lean, h * 0.75);
  const pts = curve(V3(at.x, at.y - 0.2, at.z), at.clone().addScaledVector(lean, h * 0.4).add(V3((r() - 0.5) * 0.3, 0, (r() - 0.5) * 0.3)), top, 14);
  const white = berries ? C(0x8a7a6a) : C(0xf0ece2), mark = C(0x3a3430);
  trunk(g, pts, taper(15, h * 0.028, h * 0.012), 8, (t, lp) => {
    if (berries) return mix(mul(white, 0.8), white, t);
    const m = Math.sin(lp.y * 17 + Math.sin(lp.x * 40) * 2) > 0.7 ? 1 : 0;
    return mix(mix(mul(white, 0.85), white, Math.min(1, t * 2)), mark, m * 0.8 + (t < 0.08 ? 0.5 : 0));
  }, (t) => t * t * 0.8, [1, 0.3]);
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + r(), y = h * (0.45 + (i / n) * 0.45), d = h * (0.13 + r() * 0.08) * (1.25 - y / h);
    const foot = at.clone().addScaledVector(lean, y - h * 0.08);
    const c = V3(at.x + lean.x * y + Math.cos(a) * d, at.y + y, at.z + lean.z * y + Math.sin(a) * d);
    g.add(tube([foot, c], [h * 0.009, h * 0.005], 4, false), { color: berries ? mul(white, 0.8) : mix(white, mark, 0.3), mat: [0.5, 0, 0, 0.5], surf: [SURF.WOOD, 1, 1] });
    const rad = h * (0.125 + r() * 0.05);
    const on = clump(g, c, rad, rad * 0.85, r, { n: [22, 44, 80][q], leaf: vary(leafC, r(), 0.12), len: rad * 0.42, width: rad * [0.2, 0.15, 0.12][q], sway: 0.9, low: -0.8, trans: 0.6 });
    if (berries) for (let k = 0; k < 4; k++) { const [p] = on(k * 3 + 6); for (let j = 0; j < 3; j++) g.add(new THREE.IcosahedronGeometry(h * 0.012, 0), { m: M(p.x + (r() - 0.5) * h * 0.03, p.y + (r() - 0.5) * h * 0.02, p.z + (r() - 0.5) * h * 0.03), color: berries, mat: [0.9, 0.3, 0, 1], surf: [SURF.GLOSS, 1, 1] }); }
  }
}

export type BushFlower = "hibiscus" | "bougain" | "frangipani" | "plain";

/** A great round bush, in flower: heaps of leaves with blossoms (or, for bougainvillea, whole
 *  cascades of coloured bracts) on them. */
export function bush(g: Geo, at: THREE.Vector3, size: number, r: R, leafC: RGB, flowers: RGB | undefined, nFlowers: number, q: number, kind: BushFlower = "plain"): void {
  const n = 5, spin = r() * 6.28;
  const spots: ((k: number) => [THREE.Vector3, THREE.Vector3])[] = [];
  for (let i = 0; i < n; i++) {
    const a = spin + i * 1.7, d = i === 0 ? 0 : size * (0.42 + r() * 0.16);
    const rad = size * (i === 0 ? 0.5 : 0.32 + r() * 0.1);
    const c = V3(at.x + Math.cos(a) * d, at.y + rad * (i === 0 ? 0.95 : 0.6), at.z + Math.sin(a) * d);
    spots.push(clump(g, c, rad, rad * 0.88, r, {
      n: Math.round([44, 90, 170][q] * (i === 0 ? 1.2 : 0.7)), leaf: vary(leafC, r(), 0.08), len: size * [0.2, 0.17, 0.145][q], width: size * [0.072, 0.058, 0.048][q], sway: 0.35, low: -0.7, foot: 0.32,
    }));
  }
  if (!flowers) return;
  const paint = (from: number) => { for (let i = from * 3; i < g.col.length; i += 3) { const v = i / 3, k = g.mat[v * 4 + 2]; g.col[i] *= 1 + (flowers[0] - 1) * k; g.col[i + 1] *= 1 + (flowers[1] - 1) * k; g.col[i + 2] *= 1 + (flowers[2] - 1) * k; g.mat[v * 4 + 2] = 0; g.mat[v * 4] *= 0.4; } };
  const from = g.vertices;
  const count = Math.round(nFlowers * [0.55, 0.8, 1][q]);
  for (let i = 0; i < count; i++) {
    const [p, nn] = spots[i % n](Math.floor(i / n) + 1);
    if (p.y < at.y + size * 0.1) continue;
    const s = size * (0.9 + r() * 0.35);
    if (kind === "hibiscus") hibiscus(g, p, nn, s * 0.088, r() * 6.28, q === 2 ? 2 : 1);
    else if (kind === "frangipani") frangipani(g, p, nn, s * 0.064, r() * 6.28, q === 2 ? 2 : 1);
    else if (kind === "bougain") for (let k = 0; k < [2, 3, 5][q]; k++) bract(g, p.clone().add(V3(r() - 0.5, (r() - 0.5) * 0.7, r() - 0.5).multiplyScalar(size * 0.13)), nn.clone().add(V3(r() - 0.5, r() * 0.3, r() - 0.5)).normalize(), s * [0.064, 0.055, 0.047][q], r() * 6.28);
    else flower(g, p, nn, s * 0.05, r() * 6.28, 5, { width: 0.5, a0: 0.8, a1: 1.5, rows: 1, throat: [0.8, 0.7, 0.5], body: [1, 1, 1], rim: [1.1, 1.1, 1.1] });
  }
  paint(from);
}

/** A banana plant: a thick stem of old leaf sheaths, great torn leaves, a hand of fruit. */
export function banana(g: Geo, at: THREE.Vector3, h: number, r: R, leafC: RGB = C(0x5aa83c), q = 1): void {
  const stemC = C(0x97a858);
  for (let s = 0; s < 2; s++) {
    const k = s === 0 ? 1 : 0.62, ox = s * h * 0.22, oz = s * -h * 0.12, H = h * k;
    const foot = V3(at.x + ox, at.y - 0.1, at.z + oz), top = V3(at.x + ox + 0.05 * k, at.y + H * 0.52, at.z + oz);
    trunk(g, [foot, foot.clone().lerp(top, 0.5), top], [H * 0.06, H * 0.048, H * 0.032], 8, (t, lp) => mix(mix(C(0x8a6a44), stemC, Math.min(1, t * 1.4)), mul(stemC, 0.7), 0.5 + 0.5 * Math.sin(lp.y * 14 / h + lp.x * 30)), (t) => t * 0.6, [1, 0.5]);
    const nl = [6, 7, 9][q];
    for (let i = 0; i < nl; i++) {
      const a = i * 2.39996 + r() * 0.3, d = V3(Math.cos(a), 0, Math.sin(a)), u = i / nl;
      const L = H * (0.56 + r() * 0.12) * (1 - 0.25 * u);
      // The blade tears between its veins: notches along both edges.
      const cuts = [0, 5, 8][q], ts: number[] = [0.08];
      if (!cuts) ts.push(0.35, 0.7, 0.92);
      for (let c = 0; c < cuts; c++) { const t0 = 0.12 + (c / cuts) * 0.8, dd = 0.8 / cuts; ts.push(t0 + dd * 0.08, t0 + dd * 0.78, t0 + dd * 0.9); }
      const c = vary(leafC, r(), 0.1), torn = 0.25 + r() * 0.4;
      leaf(g, {
        at: top, dir: V3(d.x * (0.75 - 0.5 * u), 0.75 + 0.6 * u, d.z * (0.75 - 0.5 * u)), len: L, width: L * 0.155, ts,
        shape: (t) => { const w = SHAPES.paddle(t); if (!cuts || t < 0.12) return w * (t < 0.1 ? 0.35 : 1); const f = ((t - 0.12) / 0.8 * cuts) % 1; return w * (f > 0.86 ? 1 - torn * (0.6 + 0.4 * Math.sin(t * 40 + i)) : 1); },
        sweep: () => 0.04, droop: 0.72 - 0.45 * u, fold: 0.22, veins: 22, wave: 0.03, foot: mix(mul(c, 0.7), [0.7, 0.75, 0.25], 0.2), tip: mix(c, [0.85, 0.9, 0.25], 0.12), trans: 0.75,
        sway: (t) => 0.4 + t * 1.4, occ: (t) => 0.5 + 0.5 * t,
      });
    }
    if (s === 0 && q > 0) {
      // the fruit: hands of bananas on a bent stalk, the red bud below
      const f = top.clone().add(V3(h * 0.09, -h * 0.02, h * 0.1)), end = f.clone().add(V3(h * 0.02, -h * 0.17, h * 0.03));
      g.add(tube([top, top.clone().add(V3(h * 0.05, h * 0.05, h * 0.06)), f, end], [h * 0.009, h * 0.009, h * 0.008, h * 0.006], 5, false), { color: stemC, mat: [0.5, 0, 0, 0.8] });
      for (let k = 0; k < 14; k++) {
        const a = k * 1.05, y = Math.floor(k / 7), p = f.clone().add(V3(0, -h * (0.03 + 0.045 * y), 0)), d = V3(Math.cos(a), 0, Math.sin(a));
        const s0 = h * 0.02, b = p.clone().addScaledVector(d, s0 * 1.5).add(V3(0, s0 * 0.1, 0)), e = p.clone().addScaledVector(d, s0 * 1.7).add(V3(0, s0 * 1.7, 0));
        g.add(tube([p, b, e], [s0 * 0.3, s0 * 0.42, s0 * 0.16], 5, true), { color: y ? C(0xa8b840) : C(0xf2cc3a), mat: [0.5, 0, 0, 0.9], surf: [SURF.GLOSS, 1, 1] });
      }
      g.add(new THREE.SphereGeometry(h * 0.017, 8, 6), { m: M(end.x, end.y - h * 0.018, end.z, 0, 0, 0, 1, 1.7, 1), color: C(0x8a2a4a), mat: [0.5, 0.1, 0, 1], surf: [SURF.GLOSS, 1, 1] });
    }
  }
}
