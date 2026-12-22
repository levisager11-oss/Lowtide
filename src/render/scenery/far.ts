// The far distance: headlands with painted cliffs and green tops, sea stacks, a lighthouse, an
// islet, and the volcano. Big soft shapes that read as painted scenery behind the beach.
import * as THREE from "three";
import { fbm2, hash2, noise2, rng } from "../../core/noise";
import { C, Geo, M, mix, mul, smooth, SURF, tube, V3, vary, type RGB } from "./geo";
import { clump, frond, petal } from "./foliage";
import { PAINT } from "./wood";

export interface FarPaint {
  cliff: RGB;
  strata: RGB;
  top: RGB;
  topLit: RGB;
  base: RGB;
  trees: RGB;
  /** "pine" dots, "palm" tufts or none */
  treeKind: "pine" | "palm" | "none";
}

const lift = (c: RGB, k: number): RGB => mix(c, [1, 1, 1], k);

/** A headland ridge from `root` (inland, far) to `tip` (out at sea). Tree spots are pushed to `trees`. */
export function headland(g: Geo, root: THREE.Vector2, tip: THREE.Vector2, width: number, height: number, seed: number, p: FarPaint, trees: THREE.Vector3[] = [], NU = 80, NV = 26): void {
  const dirL = tip.clone().sub(root);
  const len = dirL.length();
  dirL.normalize();
  const dirW = new THREE.Vector2(-dirL.y, dirL.x);
  const geo = new THREE.PlaneGeometry(1, 1, NU, NV);
  const pos = geo.attributes.position;
  const hn: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) + 0.5, v = pos.getY(i) * 2;
    const taper = 1 - Math.pow(u, 2.5) * 0.7;
    // bays and points, and gullies the rain has cut into the cliffs
    const wv = width * (0.4 + 0.6 * taper) * (1 + (fbm2(u * 5, 1.3, 3, seed) - 0.5) * 0.7 - Math.abs(noise2(u * 34, v > 0 ? 3 : 9, seed) - 0.5) * 0.16);
    const across = Math.abs(v);
    // a plateau with rounded shoulders and steep cliffs to the sea
    const plateau = 1 - Math.pow(Math.min(1, across / 0.78), 5);
    const cliff = Math.min(1, Math.max(0, (1 - across) / 0.22));
    const hills = 0.35 + 1.15 * fbm2(u * 5, v * 1.3 + 4, 3, seed + 3) + 0.12 * Math.abs(noise2(u * 22, v * 5, seed + 8) - 0.5);
    let h = height * (0.3 + 0.7 * taper) * hills * (plateau * 0.85 + 0.15) * Math.pow(cliff, 0.5);
    if (u > 0.97) h *= Math.max(0, (1 - u) / 0.03);
    if (across > 0.985) h = -5;
    const x = root.x + dirL.x * u * len + dirW.x * v * wv * 0.5;
    const z = root.y + dirL.y * u * len + dirW.y * v * wv * 0.5;
    pos.setXYZ(i, x, h, z);
    hn.push(h / height);
    if (plateau > 0.6 && h > height * 0.2 && hash2(Math.round(u * NU), Math.round(v * NV), seed) < 0.18) trees.push(V3(x, h, z));
  }
  geo.computeVertexNormals();
  let up = 0;
  for (let i = 0; i < pos.count; i++) up += geo.attributes.normal.getY(i);
  if (up < 0) {      // laid the other way round: turn its faces up
    const ix = geo.index!;
    for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); }
    geo.computeVertexNormals();
  }
  const nrm = geo.attributes.normal, palmy = p.treeKind === "palm";
  g.add(geo, {
    color: (_lp, wp, _n, i) => {
      const ny = nrm.getY(i);
      // in the tropics the green hangs over the cliffs; it is mottled like a wood seen from far off
      const leafy = noise2(wp.x * 0.045 + wp.y * 0.05, wp.z * 0.045, seed + 4);
      const flat = palmy ? THREE.MathUtils.smoothstep(ny + (leafy - 0.5) * 0.7, 0.2, 0.5) : THREE.MathUtils.smoothstep(ny, 0.55, 0.8);
      const band = 0.5 + 0.5 * Math.sin(wp.y * 0.55 + noise2(wp.x * 0.02, wp.z * 0.02, seed) * 3);
      let c = mix(p.cliff, p.strata, band * 0.7);
      c = mix(c, lift(p.cliff, 0.15), THREE.MathUtils.smoothstep(hn[i], 0.5, 1) * 0.4);
      const grass = mul(mix(p.top, p.topLit, THREE.MathUtils.smoothstep(ny, 0.7, 1) * fbm2(wp.x * 0.03, wp.z * 0.03, 2, seed)), 0.72 + 0.5 * noise2(wp.x * 0.11, wp.z * 0.11, seed + 6));
      c = mix(c, grass, flat * THREE.MathUtils.smoothstep(hn[i], 0.08, 0.25));
      if (wp.y < 2.2) c = mix(p.base, c, Math.max(0, wp.y / 2.2));
      if (wp.y > -0.6 && wp.y < 0.7) c = mix(c, [0.95, 0.97, 1.0], 0.75);      // a ring of surf at the foot
      return c;
    },
    mat: (_lp, wp) => [0, 0, 0, Math.min(1, 0.55 + wp.y / height)],
  });
}

/**
 * Trees on far land. `fine` 0: specks on a headland half a mile out (a cone, a tuft of six
 * leaves); 1 and 2: the wood behind the beach, near enough to see palm fronds stir and pines
 * stand in tiers.
 */
export function farTrees(g: Geo, spots: THREE.Vector3[], p: FarPaint, size: number, seed: number, fine: 0 | 1 | 2 = 0): void {
  if (p.treeKind === "none") return;
  spots.forEach((s, i) => {
    const k = size * (0.7 + hash2(i, 5, seed) * 0.6);
    if (p.treeKind === "pine") {
      if (!fine) { g.add(new THREE.ConeGeometry(k * 0.35, k, 5, 1), { m: M(s.x, s.y + k * 0.45, s.z), color: (lp) => mix(mul(p.trees, 0.6), p.trees, lp.y / k + 0.5), mat: [0, 0, 0, 0.8], flat: true }); return; }
      const tiers = fine === 2 ? 5 : 4;
      g.add(new THREE.CylinderGeometry(k * 0.02, k * 0.035, k * 0.5, 5, 1, true), { m: M(s.x, s.y + k * 0.2, s.z), color: C(0x6a4a34), mat: [0, 0, 0, 0.5] });
      for (let t = 0; t < tiers; t++) {
        const u = t / tiers, rad = k * 0.3 * (1 - u * 0.78), y = s.y + k * (0.2 + 0.66 * u), hh = k * 0.3 * (1 - 0.35 * u);
        const cone = new THREE.ConeGeometry(rad, hh, fine === 2 ? 11 : 8, 1, true), cp = cone.attributes.position;
        // boughs: every other point of the hem hangs lower and further out
        for (let v = 0; v < cp.count; v++) if (cp.getY(v) < 0) { const j = v % 2, a = Math.atan2(cp.getZ(v), cp.getX(v)); const kk = (j ? 1.12 : 0.8) + 0.12 * Math.sin(a * 3 + i + t); cp.setXYZ(v, cp.getX(v) * kk, cp.getY(v) - (j ? 0.12 : 0) * hh, cp.getZ(v) * kk); }
        cone.computeVertexNormals();
        g.add(cone, { m: M(s.x, y + hh * 0.5, s.z, 0, hash2(i, t, seed) * 6.28, 0), color: (lp) => mul(mix(mul(p.trees, 0.5), mix(p.trees, [0.6, 0.8, 0.3], 0.12), lp.y / hh + 0.5), 0.85 + 0.3 * hash2(i, 9, seed)), mat: (lp) => [0.4 + u, 0.1, 0, 0.45 + 0.55 * (lp.y / hh + 0.5)] });
      }
      return;
    }
    if (fine) {
      const r = rng(Math.round(i * 71 + seed * 13));
      const la = r() * 6.28, lean = k * (0.1 + 0.22 * r());
      const at = (t: number) => V3(s.x + Math.cos(la) * lean * t * t, s.y - 0.4 + (k + 0.4) * t, s.z + Math.sin(la) * lean * t * t);
      const ts = fine === 2 ? [0, 0.3, 0.6, 1] : [0, 0.5, 1];
      g.add(tube(ts.map(at), ts.map((t) => k * (0.026 - 0.01 * t)), fine === 2 ? 5 : 4, false), { color: (_l, wp) => mix(C(0x7a6248), C(0xb89c7c), (wp.y - s.y) / k), mat: (_l, wp) => [Math.max(0, (wp.y - s.y) / k) ** 2, 0, 0, 0.75], surf: [SURF.WOOD, 1, 1] });
      const top = at(1), n = fine === 2 ? 13 : 9, tone = 0.8 + 0.35 * r(), leaf = mul(mix(p.trees, C(0x6a9a2a), r() * 0.3), tone);
      for (let f = 0; f < n; f++) {
        const u = f / n;
        frond(g, top, f * 2.39996 + r(), r, { len: k * (0.46 + 0.1 * r()) * (1 - 0.3 * u * u), rise: 0.05 + 0.95 * u, droop: 0.85 - 0.25 * u + 0.2 * r(), pairs: fine === 2 ? 4 : 3, rows: -1, leaflet: 0.27, width: 0, leaf: mix(mul(leaf, 0.75), leaf, u), tip: mix(leaf, [0.7, 0.8, 0.15], 0.15), rib: mix(leaf, [0.8, 0.75, 0.35], 0.5), sway: [1, 2.4], occ: 0.5 + 0.3 * u });
      }
      return;
    }
    {
      g.add(new THREE.CylinderGeometry(k * 0.022, k * 0.035, k * 0.62, 4, 1, true), { m: M(s.x, s.y + k * 0.3, s.z, 0.1, 0, 0.12), color: C(0x8a6a4a), mat: [0, 0, 0, 1] });
      // a crown of drooping fronds: six long leaves, each a pair of triangles bent at the middle
      const tx = s.x + k * 0.07, ty = s.y + k * 0.6, tz = s.z + k * 0.04;
      const pts: number[] = [], cols: RGB[] = [];
      for (let f = 0; f < 6; f++) {
        const a = f / 6 * Math.PI * 2 + i * 1.7, dx = Math.cos(a), dz = Math.sin(a), wx = -dz * k * 0.13, wz = dx * k * 0.13;
        const mx = tx + dx * k * 0.22, my = ty + k * 0.05, mz = tz + dz * k * 0.22;
        const ex = tx + dx * k * 0.5, ey = ty - k * 0.2, ez = tz + dz * k * 0.5;
        pts.push(tx, ty, tz, mx - wx, my, mz - wz, mx + wx, my, mz + wz, mx - wx, my, mz - wz, ex, ey, ez, mx + wx, my, mz + wz);
        cols.push(mul(p.trees, 0.7), p.trees, p.trees, p.trees, mix(p.trees, [0.9, 1, 0.5], 0.15), p.trees);
      }
      g.tris(pts, cols, [0, 0.4, 0, 1]);
    }
  });
}

/** Undergrowth along the wood behind the beach: heaps of big leaves, some in flower. */
export function thicket(g: Geo, spots: THREE.Vector3[], leaves: RGB[], flowers: RGB[], q: number, seed: number): void {
  spots.forEach((s, i) => {
    const r = rng(Math.round(i * 37 + seed * 7 + 3)), size = 1.1 + r() * 1.3;
    const leaf = vary(leaves[Math.floor(r() * leaves.length)], r(), 0.16);
    const on = clump(g, V3(s.x, s.y + size * 0.35, s.z), size, size * (0.6 + r() * 0.25), r, {
      n: [8, 14, 24][q], leaf, len: size * 0.55, width: size * [0.28, 0.21, 0.16][q], sway: 0.7, low: -0.1, foot: 0.35, trans: 0.4,
    });
    if (flowers.length && r() < 0.4) {
      const c = flowers[Math.floor(r() * flowers.length)];
      for (let k = 0; k < [5, 9, 16][q]; k++) { const [p, n] = on(k); if (p.y < s.y + size * 0.3) continue; petal(g, { at: p, up: n, out: V3(r() - 0.5, 0.2, r() - 0.5), len: size * 0.17, width: size * 0.1, a0: 1.2, a1: 1.6, rows: 1, throat: mul(c, 0.8), body: c, rim: mul(c, 1.1), tint: [0, 0], soft: true, sway: 0.7 }); }
    }
  });
}

/**
 * A pillar of rock in the sea: undercut where the waves gnaw at it, fluted and stained by the rain,
 * overgrown on top. `fine` 0: a coarse one. Adds places for bushes and trees to `spots`.
 */
export function seaStack(g: Geo, x: number, z: number, h: number, r: number, seed: number, p: FarPaint, fine: 0 | 1 | 2, spots: THREE.Vector3[]): void {
  const NA = [14, 26, 40][fine], NT = [9, 18, 28][fine], sea = -0.42, foot = -3;
  const lean = (noise2(seed, 1, 3) - 0.5) * 0.3, slant = (noise2(seed, 8, 3) - 0.5) * 1.1, tw = noise2(seed, 2, 3) * 6.28, squash = 0.75 + 0.35 * noise2(seed, 5, 3);
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= NT; i++) {
    const t = i / NT, y = foot + (h - foot) * (1 - Math.pow(1 - t, 1.25)), up = (y - sea) / (h - sea);
    // the notch at the water line, a belly over it, shoulders rounding in to the top
    const notch = 1 - 0.3 * Math.exp(-Math.pow((y - sea - h * 0.035) / (h * 0.055), 2));
    const body = (1.02 - 0.24 * up + 0.07 * Math.sin(up * 5 + seed)) * notch * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (up - 0.7) / 0.3), 2.6)));
    for (let j = 0; j <= NA; j++) {
      const a = (j / NA) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const flute = Math.abs(noise2(ca * 2.6 + 9, sa * 2.6 + up * 0.7, seed) - 0.5) * 2, big = noise2(ca * 1.1 + 4, sa * 1.1 + up * 1.5, seed + 3) - 0.5;
      const ledge = Math.pow(Math.abs(Math.sin(up * 11 + big * 5 + seed)), 6);
      const k = r * body * (1 + big * 0.95 + (flute - 0.3) * 0.26 - ledge * 0.09);
      const top = (Math.max(0, up - 0.45) * ca * slant + (noise2(ca * 1.6, sa * 1.6, seed + 7) - 0.5) * Math.max(0, up - 0.6) * 1.8) * r * Math.min(1, body * 1.6);
      pos.push(ca * k + lean * h * up * up, y + top, sa * k * squash);
    }
  }
  for (let i = 0; i < NT; i++) for (let j = 0; j < NA; j++) {
    const a = i * (NA + 1) + j, b = a + NA + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const palmy = p.treeKind === "palm";
  g.add(geo, {
    m: M(x, 0, z, 0, tw, 0), surf: [SURF.ROCK, 0, 0],
    color: (lp, wp, n) => {
      const up = (lp.y - sea) / (h - sea), a = Math.atan2(lp.z, lp.x);
      const band = 0.5 + 0.5 * Math.sin(lp.y * 1.1 + noise2(Math.cos(a) * 2, Math.sin(a) * 2, seed) * 5);
      let c = mix(p.cliff, p.strata, band * 0.6);
      const run = noise2(Math.cos(a) * 7 + 3, Math.sin(a) * 7 + lp.y * 0.05, seed + 1);   // stains running down
      c = mix(c, mul(p.strata, 0.55), smooth(0.58, 0.8, run) * 0.6 * smooth(0.0, 0.4, up));
      c = mix(c, lift(p.cliff, 0.35), smooth(0.4, 0.2, run) * 0.5);
      const grow = noise2(Math.cos(a) * 3 + lp.y * 0.12, Math.sin(a) * 3 + lp.y * 0.2, seed + 2);
      const green = Math.max(smooth(0.35, 0.7, n.y) * smooth(0.12, 0.3, up), palmy ? smooth(0.5, 0.75, grow * 0.6 + up * 0.5) * 0.9 : smooth(0.8, 0.95, up) * 0.7);
      c = mix(c, mix(p.top, p.topLit, 0.2 + 0.6 * grow), green);
      if (wp.y < sea + 1.4) c = mix(mul(p.base, 0.8), c, Math.max(0, (wp.y - sea) / 1.4));
      if (wp.y < sea + 0.45) c = mix(c, [0.95, 0.97, 1], 0.8);      // surf at the foot
      return c;
    },
    mat: (lp) => [0, 0, 0, Math.min(1, 0.45 + Math.max(0, lp.y - sea) / (h * 0.3))],
  });
  // where something can hold on: the rim of the top, and a ledge here and there
  const cy = Math.cos(tw), sy = Math.sin(tw);
  for (let i = Math.floor(NT * 0.45); i <= NT; i++) for (let j = 0; j < NA; j++) {
    const o = (i * (NA + 1) + j) * 3, nn = geo.attributes.normal;
    if (nn.getY(i * (NA + 1) + j) < 0.42 || hash2(i * 31 + j, seed, 5) > (i > NT * 0.8 ? 0.2 : 0.35) * 30 / NA) continue;
    spots.push(V3(x + pos[o] * cy + pos[o + 2] * sy, pos[o + 1] - r * 0.04, z - pos[o] * sy + pos[o + 2] * cy));
  }
}

/** A lighthouse on a rocky base with a keeper's house. Returns the lamp position. */
export function lighthouse(g: Geo, glow: Geo, x: number, y: number, z: number, s = 1): THREE.Vector3 {
  const m = (px: number, py: number, pz: number, ry = 0) => M(x + px * s, y + py * s, z + pz * s, 0, ry, 0, s);
  const tower = new THREE.CylinderGeometry(2.0, 3.2, 24, 16, 6);
  g.add(tower, { m: m(0, 12, 0), color: (lp) => (Math.floor((lp.y + 12) / 4.8) % 2 ? PAINT.red : PAINT.cream), mat: [0, 0, 0, 1] });
  g.add(new THREE.CylinderGeometry(3.1, 2.4, 0.9, 16), { m: m(0, 24.4, 0), color: PAINT.teal, mat: [0, 0, 0, 1] });
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    g.add(new THREE.BoxGeometry(0.12, 1.0, 0.12), { m: m(Math.cos(a) * 2.95, 25.3, Math.sin(a) * 2.95), color: PAINT.cream, mat: [0, 0, 0, 1] });
  }
  g.add(new THREE.TorusGeometry(2.95, 0.08, 4, 24), { m: M(x, y + 25.8 * s, z, Math.PI / 2, 0, 0, s), color: PAINT.cream, mat: [0, 0, 0, 1] });
  const lampAt = V3(x, y + 26.6 * s, z);
  glow.add(new THREE.CylinderGeometry(1.5, 1.5, 2.4, 12), { m: m(0, 26.6, 0), color: [1, 0.9, 0.62], mat: [0, 0, 0, 1] });
  g.add(new THREE.SphereGeometry(1.9, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), { m: m(0, 27.8, 0), color: PAINT.red, mat: [0, 0, 0, 1] });
  g.add(new THREE.ConeGeometry(0.25, 1.2, 6), { m: m(0, 30, 0), color: PAINT.teal, mat: [0, 0, 0, 1] });
  // keeper's house
  g.add(new THREE.BoxGeometry(7, 4, 5), { m: m(6, 2, 0.5), color: (lp, _wp, n) => (n.y > 0.5 ? PAINT.cream : lp.y < -1.6 ? mul(PAINT.cream, 0.8) : PAINT.cream), mat: [0, 0, 0, 1], flat: true });
  const roof = new THREE.CylinderGeometry(0.01, 4.1, 2.4, 4, 1);
  g.add(roof, { m: M(x + 6 * s, y + 5.2 * s, z + 0.5 * s, 0, Math.PI / 4, 0, s * 1.25, s, s * 0.9), color: PAINT.red, mat: [0, 0, 0, 1], flat: true });
  for (const dx of [4.4, 7.6]) g.add(new THREE.BoxGeometry(0.9, 1.1, 0.1), { m: m(dx, 2.2, 3.02), color: PAINT.teal, mat: [0, 0, 0, 1] });
  g.add(new THREE.BoxGeometry(0.4, 1.6, 0.4), { m: m(7.8, 6.2, 0.5), color: PAINT.cream, mat: [0, 0, 0, 1] });
  return lampAt;
}

/** A small island: sandy rim, green hump. */
export function islet(g: Geo, x: number, z: number, r: number, h: number, sand: RGB, green: RGB, seed: number): THREE.Vector3[] {
  const geo = new THREE.CircleGeometry(1, 40, 0, Math.PI * 2);
  // turn the disc into a rounded hill (radial rings)
  const rings = 8, segs = 40;
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    for (let k = 0; k < segs; k++) {
      const a = (k / segs) * Math.PI * 2;
      const rr = r * t * (1 + (noise2(Math.cos(a) * 2, Math.sin(a) * 2, seed) - 0.5) * 0.5) * (1 + (i === rings ? 0.04 : 0));
      const y = h * Math.pow(Math.max(0, 1 - t * t), 1.5) - (i === rings ? 1.5 : 0) + (i === rings - 1 ? 0.15 : 0);
      pos.push(x + Math.cos(a) * rr * 1.5, y, z + Math.sin(a) * rr);
    }
  }
  for (let i = 0; i < rings; i++) for (let k = 0; k < segs; k++) {
    const a = i * segs + k, b = i * segs + ((k + 1) % segs), c = a + segs, d = b + segs;
    idx.push(a, c, b, b, c, d);
  }
  geo.dispose();
  const bg = new THREE.BufferGeometry();
  bg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  bg.setIndex(idx);
  bg.computeVertexNormals();
  g.add(bg, { color: (_lp, wp) => (wp.y > 1.2 ? mix(green, lift(green, 0.2), Math.min(1, (wp.y - 1.2) / h)) : wp.y > 0.3 ? sand : [0.95, 0.97, 1]), mat: [0, 0, 0, 1] });
  const spots: THREE.Vector3[] = [];
  for (let k = 0; k < 7; k++) {
    const a = hash2(k, 1, seed) * Math.PI * 2, d = hash2(k, 2, seed) * r * 0.55;
    const px = x + Math.cos(a) * d * 1.5, pz = z + Math.sin(a) * d;
    const t = d / r;
    spots.push(V3(px, h * Math.pow(Math.max(0, 1 - t * t), 1.5), pz));
  }
  return spots;
}

/** The volcano: ridged slopes, ash bands, a dark summit with a glowing rim. */
export function volcano(g: Geo, glow: Geo, x: number, z: number, height: number, radius: number): void {
  const pts: THREE.Vector2[] = [];
  const n = 26;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const rr = radius * Math.pow(1 - t, 1.35) + radius * 0.08 * t;
    const y = height * (t < 0.97 ? Math.pow(t, 0.9) : 0.97 - (t - 0.97) * 2);
    pts.push(new THREE.Vector2(rr, y));
  }
  const geo = new THREE.LatheGeometry(pts, 64);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
    const a = Math.atan2(pz, px);
    const ridge = Math.pow(Math.abs(Math.sin(a * 9 + noise2(py * 0.01, a, 3) * 2)), 0.6);
    const k = 1 + (ridge - 0.6) * 0.07 * (1 - py / height) + (noise2(a * 5, py * 0.02, 5) - 0.5) * 0.12 * (1 - py / height);
    p.setXYZ(i, px * k, py, pz * k);
  }
  geo.computeVertexNormals();
  const ash = C(0x3a2e38), rust = C(0x8a4a34), green = C(0x4f6a3a), dark = C(0x241c22);
  g.add(geo, {
    m: M(x, -6, z),
    color: (lp, _wp, nn) => {
      const t = lp.y / height;
      let c = mix(green, ash, THREE.MathUtils.smoothstep(t, 0.05, 0.3));
      c = mix(c, rust, (0.5 + 0.5 * Math.sin(t * 22 + Math.atan2(lp.z, lp.x) * 2)) * 0.35 * THREE.MathUtils.smoothstep(t, 0.25, 0.5));
      c = mix(c, dark, THREE.MathUtils.smoothstep(t, 0.8, 0.95));
      if (t > 0.95) c = mix(c, [1, 0.35, 0.1], 0.6);
      return mix(c, lift(c, 0.12), Math.max(0, nn.y - 0.6));
    },
    mat: [0, 0, 0, 1],
  });
  // lava runs: thin glowing streaks down one side
  for (let s = 0; s < 3; s++) {
    const a0 = -2.2 + s * 0.25;
    const path: THREE.Vector3[] = [];
    for (let i = 0; i <= 10; i++) {
      const t = 0.95 - i * 0.04;
      const rr = radius * Math.pow(1 - t, 1.35) + radius * 0.08 * t;
      const a = a0 + Math.sin(i * 0.8 + s) * 0.04;
      path.push(V3(x + Math.cos(a) * rr * 1.01, -6 + height * Math.pow(t, 0.9) + 1, z + Math.sin(a) * rr * 1.01));
    }
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      const w = (1 - i / 10) * 7 + 2;
      const side = V3(-(b.z - a.z), 0, b.x - a.x).normalize().multiplyScalar(w);
      glow.tris([a.x - side.x, a.y, a.z - side.z, a.x + side.x, a.y, a.z + side.z, b.x, b.y, b.z], [[1, 0.5, 0.12], [1, 0.5, 0.12], [1, 0.3, 0.06]], [0, 0, 0, 1]);
    }
  }
}

/**
 * The land behind the beach: a ridge of grassy dunes rising just past the back of the beach (it
 * also hides where the beach's ground ends), and spots for a wood along its crest and back. The
 * ridge's ends sink into the sea at the sides. `ground` is the beach's height; `sand` the dry sand.
 */
export function duneRidge(g: Geo, ground: (x: number, z: number) => number, sand: RGB, p: FarPaint, seed: number, trees: THREE.Vector3[], NU = 120, NV = 9, face: THREE.Vector3[] = []): void {
  const X = 150, Z0 = -42.5, DEPTH = 34;
  const pos: number[] = [], idx: number[] = [], hn: number[] = [];
  for (let j = 0; j <= NV; j++) {
    for (let i = 0; i <= NU; i++) {
      const u = i / NU, v = j / NV;
      const x = -X + 2 * X * u;
      const ends = 1 - THREE.MathUtils.smoothstep(Math.abs(x), 90, X);
      const front = Z0 + Math.sin(x * 0.021 + seed) * 1.2;
      const z = front - v * DEPTH * (0.8 + 0.4 * noise2(x * 0.01, 3, seed));
      // the crest a third of the way back, higher and steeper towards the sides
      const crestV = 0.36 + 0.2 * noise2(x * 0.012, 7, seed);
      // hummocks and saddles along the ridge, a little higher towards the sides
      const hump = fbm2(x * 0.016, 1.3, 3, seed), knob = noise2(x * 0.07, 5, seed + 3);
      const crestH = (1.6 + 7.5 * hump * hump + 1.6 * knob) * (1 + 0.45 * THREE.MathUtils.smoothstep(Math.abs(x), 30, 110));
      const prof = v < crestV ? Math.pow(THREE.MathUtils.smoothstep(v, 0, crestV), 1.1) : 1 - 0.5 * THREE.MathUtils.smoothstep(v, crestV, 1);
      const foot = ground(x, front);
      let y = foot - 0.35 + crestH * prof * ends + (fbm2(x * 0.08, z * 0.08, 2, seed + 1) - 0.5) * 1.1 * prof;
      if (j === 0) y = foot - 2.5;                         // a skirt below the beach's back edge
      if (ends < 1) y = y * ends + (1 - ends) * -3;       // the ends sink into the sea
      pos.push(x, y, z);
      hn.push(prof * ends);
      if (j > 0 && v < crestV && ends > 0.6) face.push(V3(x, y, z));
      if (v > crestV * 0.7 && v < 0.95 && ends > 0.6 && hash2(i, j, seed) < 0.45) trees.push(V3(x + (hash2(i, j, seed + 1) - 0.5) * 3, y - 0.3, z));
    }
  }
  const W = NU + 1;
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const dry = mix(sand, [1, 1, 1], 0.05), shade = mul(sand, 0.82);
  g.add(geo, {
    color: (_lp, wp, n, i) => {
      // sand on the steep seaward faces, marram and scrub over the tops and the back
      const steep = 1 - THREE.MathUtils.smoothstep(n.y, 0.7, 0.95);
      const patch = fbm2(wp.x * 0.07, wp.z * 0.07, 3, seed + 2);
      const green = mix(mix(p.top, sand, 0.1), p.topLit, THREE.MathUtils.smoothstep(patch, 0.4, 0.8) * 0.6);
      const cover = THREE.MathUtils.smoothstep(hn[i], 0.08, 0.45) * (1 - steep * 0.45) * THREE.MathUtils.smoothstep(patch, 0.2, 0.42);
      return mix(mix(dry, shade, steep * 0.5), green, cover * 0.95);
    },
    mat: (_lp, _wp, n) => [0, 0, 0, 0.75 + 0.25 * Math.max(0, n.y)],
  });
}
