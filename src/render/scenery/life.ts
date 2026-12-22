// Small life, all in one instanced kit (see lifeVertex in shaders/lit.ts for how each moves):
//   0 gull sitting, 1 gull gliding, 2 sailing boat, 3 buoy, 4 butterfly, 5 firefly,
//   6 reef fish (tall, striped), 7 slender fish, 8 turtle, 9 ray, 10 dolphin, 11 wader, 12 parrot
// Everything looks along +z. mat.x: how far out on a wing or flipper (-1 left .. 1 right), or how
// far up a wader's neck; mat.y: glow.
import * as THREE from "three";
import { C, Geo, M, mix, mul, smooth, tube, V3, type RGB } from "./geo";
import { PAINT } from "./wood";

export const LIFE = { gull: 0, glider: 1, boat: 2, buoy: 3, butterfly: 4, firefly: 5, reeffish: 6, fish: 7, turtle: 8, ray: 9, dolphin: 10, wader: 11, parrot: 12 } as const;

const WHITE: RGB = [0.95, 0.95, 0.93], GREY = C(0xa8b0b8), DARK = C(0x23252a), BEAK = C(0xf2b030);
type M4 = [number, number, number, number];

/** A body lofted through ovals: [z, half width, half height, centre y], nose last or first. */
function loft(g: Geo, rows: [number, number, number, number][], seg: number, paint: (p: THREE.Vector3, t: number) => RGB, mat: (p: THREE.Vector3) => M4 = () => [0, 0, 0, 1], m?: THREE.Matrix4): void {
  const geo = new THREE.BufferGeometry(), pos: number[] = [], idx: number[] = [];
  for (const [z, w, h, y] of rows) for (let j = 0; j <= seg; j++) {
    const a = -Math.PI / 2 + (j / seg) * Math.PI * 2;      // (the seam runs along the belly)
    pos.push(Math.cos(a) * w, y + Math.sin(a) * h, z);
  }
  const flip = rows[rows.length - 1][0] > rows[0][0];
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < seg; j++) {
    const a = i * (seg + 1) + j, b = a + seg + 1;
    if (flip) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const n = rows.length - 1;
  g.add(geo, { m, color: (lp, _wp, _n, i) => paint(lp, Math.floor(i / (seg + 1)) / n), mat: (lp) => mat(lp) });
}

/** A thin sheet (wing, fin, sail) through rows of points, each with its colour and mat. */
function sheet(g: Geo, rows: THREE.Vector3[][], paint: (u: number, v: number) => RGB, mat: (u: number, v: number) => M4): void {
  const ids = rows.map((row, i) => row.map((p, j) => {
    const a = rows[Math.max(0, i - 1)][j], b = rows[Math.min(rows.length - 1, i + 1)][j], c = row[Math.max(0, j - 1)], d = row[Math.min(row.length - 1, j + 1)];
    const n = b.clone().sub(a).cross(d.clone().sub(c)).normalize();
    if (!(n.length() > 0.5)) n.set(0, 1, 0);
    if (n.y < 0) n.negate();
    const u = i / (rows.length - 1), v = j / (row.length - 1);
    return g.vert(p, n, paint(u, v), mat(u, v), [0, 0, 0]);
  }));
  // (wound to face the way its normals do: left wings are right ones mirrored)
  const mid = Math.floor((rows.length - 1) / 2), at = (id: number, o: number[]) => V3(o[id * 3], o[id * 3 + 1], o[id * 3 + 2]);
  const p0 = at(ids[mid][0], g.pos), face = at(ids[mid + 1][0], g.pos).sub(p0).cross(at(ids[mid][1], g.pos).sub(p0));
  const back = face.dot(at(ids[mid][0], g.nor)) < 0;
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < rows[0].length - 1; j++) {
    const [a, b, c, d] = [ids[i][j], ids[i + 1][j], ids[i][j + 1], ids[i + 1][j + 1]];
    if (back) g.idx.push(a, c, b, b, c, d); else g.idx.push(a, b, c, b, d, c);
  }
}

/** A bird's wing: `span` long, its chord and sweep along it, dark at the tip. */
function wing(g: Geo, s: number, span: number, chord: number, y: number, z: number, n: number, paint: (u: number, v: number) => RGB): void {
  const rows = Array.from({ length: n + 1 }, (_v, i) => {
    const u = i / n, c = chord * (1 - 0.18 * u - 0.72 * u * u * u), lead = z + chord * (0.38 + 0.32 * Math.sin(Math.min(1, u * 1.6) * Math.PI) - 0.75 * u * u);
    const h = y + span * (0.17 * Math.sin(u * Math.PI * 0.85) - 0.03 * u);
    return [0, 0.35, 1].map((v) => V3(s * span * u, h + (v === 0.35 ? chord * 0.07 * (1 - u) : 0), lead - c * v));
  });
  sheet(g, rows, paint, (u) => [s * u, 0, 0, 1]);
}

function gullSitting(g: Geo): void {
  const feather = (p: THREE.Vector3): RGB => (p.z < -0.17 ? mix(WHITE, DARK, smooth(0.17, 0.24, -p.z)) : p.y > 0.125 && p.z < 0.06 ? GREY : WHITE);
  loft(g, [[-0.27, 0.004, 0.004, 0.15], [-0.2, 0.03, 0.022, 0.145], [-0.1, 0.066, 0.056, 0.13], [0, 0.08, 0.075, 0.122], [0.07, 0.07, 0.074, 0.13], [0.115, 0.045, 0.055, 0.165], [0.13, 0.034, 0.04, 0.2]], 10, feather);
  loft(g, [[0.085, 0.004, 0.004, 0.232], [0.1, 0.032, 0.03, 0.232], [0.13, 0.04, 0.038, 0.232], [0.16, 0.03, 0.028, 0.228], [0.176, 0.012, 0.012, 0.224]], 9, () => WHITE);
  loft(g, [[0.17, 0.011, 0.013, 0.224], [0.215, 0.008, 0.01, 0.221], [0.238, 0.003, 0.004, 0.214]], 6, (_p, t) => (t > 0.4 && t < 0.6 ? C(0xd84a2a) : BEAK));
  for (const s of [-1, 1]) {
    // folded wing, eye, leg and webbed foot
    loft(g, [[-0.25, 0.003, 0.003, 0.155], [-0.16, 0.018, 0.034, 0.145], [-0.04, 0.024, 0.05, 0.138], [0.05, 0.012, 0.03, 0.135], [0.075, 0.003, 0.008, 0.132]], 7, (p) => (p.z < -0.14 ? DARK : mul(GREY, 0.95)), () => [0, 0, 0, 1], M(s * 0.064, 0.004, 0, 0, s * 0.05, 0));
    g.add(new THREE.SphereGeometry(0.0065, 6, 4), { m: M(s * 0.034, 0.24, 0.145), color: DARK, mat: [0, 0, 0, 1] });
    g.add(tube([V3(s * 0.028, 0.0, 0.02), V3(s * 0.03, 0.07, 0.01)], [0.006, 0.007], 5, false), { color: BEAK, mat: [0, 0, 0, 0.8] });
    g.tris([s * 0.028, 0.004, 0.0, s * 0.028 - 0.022, 0.004, 0.05, s * 0.028 + 0.022, 0.004, 0.05], mul(BEAK, 0.9), [0, 0, 0, 0.7]);
  }
}

function gullGliding(g: Geo): void {
  loft(g, [[-0.28, 0.05, 0.006, 0.012], [-0.2, 0.034, 0.018, 0.008], [-0.1, 0.056, 0.05, 0], [0.02, 0.068, 0.066, -0.004], [0.12, 0.05, 0.052, 0.004], [0.18, 0.038, 0.038, 0.012], [0.225, 0.026, 0.026, 0.01], [0.245, 0.008, 0.008, 0.006]], 9, () => WHITE);
  loft(g, [[0.235, 0.011, 0.012, 0.006], [0.29, 0.003, 0.004, 0]], 5, () => BEAK);
  for (const s of [-1, 1]) wing(g, s, 0.72, 0.2, 0.03, -0.02, 6, (u, v) => (u > 0.84 ? DARK : v > 0.9 ? WHITE : mix(WHITE, GREY, 0.85)));
}

function sailboat(g: Geo): void {
  // a wooden hull with a sheer line, a deck, a cabin; sails that belly in the wind
  const hull = (z: number): [number, number] => { const t = z / 2; const w = 0.72 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t - (-0.12)) / (t > -0.12 ? 1.12 : 0.88), t > -0.12 ? 2 : 3.4)), 0.7); return [w, 0.28 + 0.13 * t * t + 0.06 * t]; };
  const zs = [-1.72, -1.6, -1.2, -0.7, -0.2, 0.3, 0.8, 1.3, 1.65, 1.95];
  sheet(g, zs.map((z) => { const [w, top] = hull(z); return [-1, -0.92, -0.62, 0, 0.62, 0.92, 1].map((a) => V3(a * w, top - (1 - Math.pow(Math.abs(a), 2.6)) * (0.42 + top * 0.6), z)); }), (_u, v) => (Math.abs(v - 0.5) > 0.42 ? PAINT.teal : PAINT.cream), () => [0, 0, 0, 1]);
  sheet(g, zs.map((z) => { const [w, top] = hull(z); return [-1, 0, 1].map((a) => V3(a * w * 0.98, top - 0.03 + 0.03 * (1 - a * a), z)); }), () => C(0xc09462), () => [0, 0, 0, 1]);
  g.add(new THREE.BoxGeometry(0.62, 0.22, 0.8, 1, 1, 1), { m: M(0, 0.42, 0.0), color: (lp) => (lp.y > 0.1 ? C(0xc09462) : PAINT.cream), mat: [0, 0, 0, 1], flat: true });
  g.add(new THREE.CylinderGeometry(0.028, 0.042, 3.7, 8), { m: M(0, 2.1, 0.42), color: C(0xd8c4a0), mat: [0, 0, 0, 1] });
  g.add(tube([V3(0, 0.72, 0.42), V3(0.12, 0.7, -1.5)], [0.03, 0.024], 6, true), { color: C(0xd8c4a0), mat: [0, 0, 0, 1] });
  const sail = (z0: number, z1: number, y0: number, y1: number, belly: number, band: RGB) => sheet(g, [0, 0.14, 0.3, 0.48, 0.68, 0.86, 1].map((u) => {
    const y = y0 + (y1 - y0) * u, w = (z1 - z0) * (1 - u) * (1 + 0.12 * Math.sin(u * 3.1));
    return [0, 0.25, 0.5, 0.75, 1].map((v) => V3(belly * Math.sin(v * Math.PI * 0.9) * Math.sin((0.15 + 0.85 * (1 - u)) * 1.6), y, z0 + w * v));
  }), (u) => (u > 0.4 && u < 0.6 ? band : u > 0.8 ? mul(PAINT.cream, 1.05) : PAINT.cream), () => [0, 0, 0, 1]);
  sail(0.36, -1.45, 0.78, 3.85, 0.26, PAINT.red);
  sail(0.5, 1.9, 0.55, 3.5, 0.2, PAINT.cream);
}

function buoy(g: Geo): void {
  g.add(new THREE.LatheGeometry([[0.001, -0.28], [0.22, -0.24], [0.36, -0.06], [0.37, 0.08], [0.3, 0.2], [0.2, 0.26], [0.13, 0.8], [0.11, 0.86], [0.001, 0.88]].map(([x, y]) => new THREE.Vector2(x, y)), 14), { color: (lp) => (lp.y > 0.42 && lp.y < 0.66 || lp.y < 0.0 ? PAINT.cream : PAINT.red), mat: [0, 0, 0, 1] });
  for (let k = 0; k < 3; k++) { const a = k * 2.094; g.add(tube([V3(Math.cos(a) * 0.12, 0.82, Math.sin(a) * 0.12), V3(0, 1.22, 0)], [0.014, 0.014], 4, false), { color: DARK, mat: [0, 0, 0, 1] }); }
  g.add(new THREE.SphereGeometry(0.075, 10, 8), { m: M(0, 1.26, 0), color: PAINT.yellow, mat: [0, 1, 0, 1] });
}

function butterfly(g: Geo): void {
  g.add(tube([V3(0, 0, -0.024), V3(0, 0.003, 0), V3(0, 0.002, 0.02)], [0.0022, 0.0042, 0.003], 5, true), { color: DARK, mat: [0, 0, 0, 1] });
  for (const s of [-1, 1]) {
    // a fore and a hind wing, each a fan with a dark hem
    const fan = (c: THREE.Vector3, a0: number, a1: number, len: (t: number) => number, dim: number) => {
      const up = V3(0, 1, 0), o = g.vert(c, up, [0.75 * dim, 0.75 * dim, 0.75 * dim], [0, 0, 0, 1], [0, 0, 0]);
      let prev: number[] = [];
      for (let i = 0; i <= 5; i++) {
        const t = i / 5, a = a0 + (a1 - a0) * t, l = len(t);
        const row = [0.78, 1].map((k) => { const x = Math.cos(a) * l * k; return g.vert(V3(s * x, 0.0, c.z + Math.sin(a) * l * k), up, k < 1 ? [dim, dim, dim] : mul(DARK, 1.2), [s * Math.min(1, x / 0.05), 0, 0, 1], [0, 0, 0]); });
        if (prev.length) { if (s < 0) g.idx.push(o, prev[0], row[0], prev[0], prev[1], row[0], prev[1], row[1], row[0]); else g.idx.push(o, row[0], prev[0], prev[0], row[0], prev[1], prev[1], row[0], row[1]); }
        prev = row;
      }
    };
    fan(V3(s * 0.002, 0, 0.006), -0.12, 1.05, (t) => 0.038 + 0.016 * Math.sin(t * 2.6 + 0.2), 1);
    fan(V3(s * 0.002, 0, -0.002), -1.25, -0.1, (t) => 0.03 + 0.009 * Math.sin(t * 3), 0.88);
  }
}

function firefly(g: Geo): void {
  g.add(new THREE.OctahedronGeometry(0.018, 0), { color: [1, 0.95, 0.5], mat: [0, 1, 0, 1] });
}

const eyes = (g: Geo, x: number, y: number, z: number, r: number) => { for (const s of [-1, 1]) g.add(new THREE.OctahedronGeometry(r, 0), { m: M(s * x, y, z), color: [0.02, 0.02, 0.03], mat: [0, 0, 0, 1] }); };

/** Butterfly and angel fish: a tall disc with black bands and long fins. */
function reefFish(g: Geo): void {
  const band = (z: number): RGB => (z > 0.055 && z < 0.085 || z > -0.01 && z < 0.012 || z < -0.075 && z > -0.092 ? [0.05, 0.05, 0.07] : [1, 1, 1]);
  loft(g, [[-0.12, 0.004, 0.018, 0], [-0.1, 0.008, 0.026, 0], [-0.08, 0.014, 0.052, 0], [-0.05, 0.02, 0.078, 0], [-0.01, 0.025, 0.088, 0], [0.012, 0.026, 0.084, 0], [0.055, 0.023, 0.062, 0], [0.085, 0.018, 0.038, -0.002], [0.11, 0.008, 0.014, -0.004], [0.122, 0.002, 0.003, -0.004]], 8, (p) => mul(band(p.z), p.y < -0.03 ? 1.1 : 1));
  const fin = (pts: number[][], c: RGB) => sheet(g, pts.map((q) => [V3(0, q[1], q[0]), V3(0, q[3], q[2])]), (_u, v) => mul(c, 1 - 0.25 * v), () => [0, 0, 0, 1]);
  fin([[0.03, 0.07, 0.0, 0.1], [-0.03, 0.08, -0.09, 0.15], [-0.08, 0.05, -0.125, 0.075]], [1, 0.95, 0.75]);
  fin([[0.02, -0.075, -0.01, -0.1], [-0.03, -0.08, -0.08, -0.14], [-0.08, -0.05, -0.12, -0.07]], [1, 0.95, 0.75]);
  fin([[-0.11, 0.02, -0.17, 0.05], [-0.112, 0, -0.155, 0], [-0.11, -0.02, -0.17, -0.05]], [1, 0.9, 0.55]);
  for (const s of [-1, 1]) g.tris([s * 0.022, 0.0, 0.03, s * 0.05, -0.012, -0.012, s * 0.022, -0.02, 0.018], [1, 0.95, 0.8], [0, 0, 0, 1]);
  eyes(g, 0.017, 0.012, 0.086, 0.007);
}

/** Fusiliers and wrasses: slender, a bright line along the side, a forked tail. */
function slimFish(g: Geo): void {
  loft(g, [[-0.15, 0.004, 0.012, 0], [-0.12, 0.009, 0.017, 0], [-0.06, 0.02, 0.034, 0], [0.01, 0.026, 0.043, 0], [0.07, 0.023, 0.036, 0], [0.115, 0.014, 0.02, 0], [0.135, 0.003, 0.004, -0.002]], 8, (p) => (Math.abs(p.y - 0.008) < 0.006 ? [1.2, 1.15, 0.7] : p.y < -0.012 ? mix([1, 1, 1], WHITE, 0.4) : mul([1, 1, 1], 0.9)));
  sheet(g, [[V3(0, 0.012, -0.145), V3(0, 0.06, -0.215)], [V3(0, 0, -0.15), V3(0, 0, -0.17)], [V3(0, -0.012, -0.145), V3(0, -0.06, -0.215)]], () => [1.1, 1.0, 0.4], () => [0, 0, 0, 1]);
  sheet(g, [[V3(0, 0.04, 0.03), V3(0, 0.062, 0.0)], [V3(0, 0.033, -0.06), V3(0, 0.046, -0.085)]], () => [1, 0.95, 0.6], () => [0, 0, 0, 1]);
  eyes(g, 0.0135, 0.006, 0.112, 0.0065);
}

function turtle(g: Geo): void {
  const shell = C(0x7a5a2a), pale = C(0xe0c88a), skin = C(0x6a8a4a);
  loft(g, [[-0.42, 0.02, 0.01, 0.02], [-0.36, 0.13, 0.06, 0.03], [-0.22, 0.26, 0.115, 0.045], [-0.02, 0.33, 0.145, 0.055], [0.16, 0.3, 0.125, 0.05], [0.28, 0.2, 0.08, 0.035], [0.34, 0.06, 0.03, 0.02]], 14, (p) => {
    // plates: a row down the back, one on each side, pale seams between them
    const row = Math.abs(p.x) < 0.1 ? 0 : 1, z = p.z * 6.2 + row * 0.5, seam = Math.abs(z - Math.round(z));
    if (p.y < 0.03) return pale;
    return mix(shell, C(0xc08a3a), seam > 0.32 ? 0.1 : 0.7);
  });
  loft(g, [[0.29, 0.055, 0.045, 0.02], [0.38, 0.058, 0.05, 0.035], [0.46, 0.068, 0.056, 0.045], [0.52, 0.05, 0.042, 0.04], [0.56, 0.012, 0.012, 0.03]], 9, (p) => mix(skin, pale, p.y < 0.03 ? 0.7 : 0.15));
  eyes(g, 0.056, 0.062, 0.49, 0.012);
  for (const s of [-1, 1]) {
    sheet(g, [0, 0.25, 0.5, 0.75, 1].map((u) => { const c = 0.13 * (1 - 0.55 * u * u), x = s * (0.24 + 0.46 * u), z = 0.2 - 0.02 * u - 0.3 * u * u; return [V3(x, 0.02, z + c * 0.6), V3(x, 0.034, z), V3(x, 0.02, z - c * 0.6)]; }), (u, v) => mix(skin, pale, Math.abs(v - 0.5) > 0.4 ? 0.6 : 0.12 + 0.12 * Math.sin(u * 20)), (u) => [s * (0.25 + 0.75 * u), 0, 0, 1]);
    sheet(g, [0, 0.5, 1].map((u) => { const c = 0.09 * (1 - 0.3 * u), x = s * (0.18 + 0.16 * u), z = -0.32 - 0.16 * u; return [V3(x + s * c * 0.4, 0.015, z + c * 0.5), V3(x - s * c * 0.4, 0.015, z - c * 0.5)]; }), () => mix(skin, pale, 0.25), (u) => [s * 0.3 * u, 0, 0, 1]);
  }
}

/** A spotted eagle ray: one wide sheet of a body, a long whip of a tail. */
function ray(g: Geo): void {
  const back = C(0x35506e), spot = C(0xd8ecf4);
  for (const s of [-1, 1]) sheet(g, [0, 0.12, 0.28, 0.46, 0.64, 0.82, 1].map((u) => {
    const lead = 0.34 - 0.34 * Math.pow(u, 1.5), tail = -0.3 + 0.24 * Math.pow(u, 0.8), h = 0.06 * Math.pow(1 - u, 1.6);
    return [0, 0.25, 0.5, 0.75, 1].map((v) => V3(s * 0.72 * u, h * Math.sin(Math.min(1, v * 1.2 + 0.1) * Math.PI) + 0.006, lead + (tail - lead) * v));
  }), (u, v) => (Math.sin(u * 31 + v * 5) * Math.sin(v * 23 + u * 9) > 0.62 ? spot : mix(back, mul(back, 1.4), u)), (u) => [s * u, 0, 0, 1]);
  loft(g, [[0.26, 0.07, 0.03, 0.02], [0.36, 0.055, 0.03, 0.02], [0.43, 0.02, 0.012, 0.015]], 8, () => mul(back, 1.15));
  g.add(tube([V3(0, 0.01, -0.28), V3(0, 0.012, -0.6), V3(0, 0.0, -1.05)], [0.014, 0.008, 0.002], 5, true), { color: mul(back, 0.8), mat: [0, 0, 0, 1] });
  eyes(g, 0.062, 0.035, 0.32, 0.013);
}

function dolphin(g: Geo): void {
  const back = C(0x5a7488), belly = C(0xe4ecf0);
  loft(g, [[-0.95, 0.02, 0.03, 0], [-0.8, 0.045, 0.06, 0], [-0.5, 0.11, 0.13, 0.01], [-0.1, 0.17, 0.19, 0.02], [0.25, 0.175, 0.19, 0.02], [0.5, 0.14, 0.15, 0.015], [0.66, 0.095, 0.095, 0], [0.73, 0.045, 0.04, -0.03], [0.86, 0.03, 0.024, -0.04], [0.9, 0.006, 0.006, -0.04]], 12, (p) => mix(back, belly, smooth(0.02, 0.11, -p.y + 0.02)));
  sheet(g, [[V3(0, 0.18, 0.14), V3(0, 0.2, -0.14)], [V3(0, 0.33, 0.0), V3(0, 0.31, -0.14)], [V3(0, 0.4, -0.13), V3(0, 0.39, -0.18)]], () => mul(back, 0.9), () => [0, 0, 0, 1]);
  for (const s of [-1, 1]) {
    sheet(g, [0, 0.5, 1].map((u) => [V3(s * (0.13 + 0.26 * u), -0.08 - 0.1 * u, 0.3 - 0.16 * u), V3(s * (0.13 + 0.22 * u), -0.09 - 0.1 * u, 0.14 - 0.13 * u)]), () => mul(back, 0.85), () => [0, 0, 0, 1]);
    sheet(g, [0, 0.5, 1].map((u) => [V3(s * 0.3 * u, 0, -0.86 - 0.14 * u * u), V3(s * 0.3 * u, 0, -0.98 - 0.07 * u)]), () => mul(back, 0.85), () => [0, 0, 0, 1]);
  }
  eyes(g, 0.09, 0.0, 0.62, 0.014);
}

/** Flamingos, herons, egrets: standing in the shallows on one leg or two, now and then dipping the bill. */
function wader(g: Geo): void {
  const pale: RGB = [1.08, 1.04, 1.04], deep: RGB = [0.92, 0.8, 0.8];
  loft(g, [[-0.34, 0.012, 0.012, 0.79], [-0.28, 0.05, 0.05, 0.8], [-0.16, 0.105, 0.1, 0.83], [0, 0.125, 0.125, 0.85], [0.12, 0.1, 0.105, 0.87], [0.2, 0.05, 0.06, 0.9], [0.23, 0.03, 0.035, 0.92]], 11, (p) => mix(deep, pale, smooth(0.72, 0.94, p.y)));
  // folded wings, dark flight feathers under them
  for (const s of [-1, 1]) {
    loft(g, [[-0.4, 0.004, 0.006, 0.76], [-0.28, 0.024, 0.045, 0.8], [-0.1, 0.034, 0.088, 0.85], [0.06, 0.022, 0.06, 0.87], [0.12, 0.004, 0.012, 0.88]], 8, (p) => (p.z < -0.24 && p.y < 0.8 ? [0.12, 0.06, 0.08] : mix(deep, [1, 0.94, 0.94], smooth(0.78, 0.93, p.y))), () => [0, 0, 0, 1], M(s * 0.098, 0, 0));
  }
  // the neck: an S up from the breast, thin, its bend weighted along it (mat.x) so it can dip
  const neck = [V3(0, 0.9, 0.2), V3(0, 0.96, 0.29), V3(0, 1.06, 0.31), V3(0, 1.17, 0.26), V3(0, 1.28, 0.2), V3(0, 1.38, 0.21), V3(0, 1.44, 0.27)];
  const path = new THREE.CatmullRomCurve3(neck).getPoints(14);
  const up = (p: THREE.Vector3) => Math.min(1, Math.max(0, (p.y - 0.9) / 0.4));
  g.add(tube(path, path.map((_p, i) => 0.034 - 0.013 * Math.sin((i / 14) * 2.2)), 8, false), { color: pale, mat: (lp) => [up(lp), 0, 0, 1] });
  loft(g, [[0.23, 0.01, 0.012, 1.45], [0.255, 0.03, 0.03, 1.452], [0.29, 0.032, 0.032, 1.45], [0.32, 0.022, 0.024, 1.44]], 8, () => pale, () => [1, 0, 0, 1]);
  g.add(tube([V3(0, 1.44, 0.315), V3(0, 1.425, 0.36), V3(0, 1.39, 0.392), V3(0, 1.35, 0.4)], [0.021, 0.02, 0.014, 0.004], 7, true), { color: (lp) => (lp.y < 1.4 ? [0.05, 0.04, 0.05] : [1.0, 0.9, 0.82]), mat: [1, 0, 0, 1] });
  for (const s of [-1, 1]) g.add(new THREE.OctahedronGeometry(0.007, 0), { m: M(s * 0.03, 1.456, 0.295), color: [0.1, 0.1, 0.02], mat: [1, 0, 0, 1] });
  // legs: one straight, one a step ahead, with knobbly knees
  const leg = (x: number, z0: number, z1: number) => g.add(tube([V3(x, 0.78, -0.02), V3(x, 0.42, z0), V3(x, 0.38, z0), V3(x, 0.0, z1)], [0.014, 0.0095, 0.0135, 0.0085], 6, false), { color: [0.95, 0.62, 0.62], mat: (lp) => [0, 0, 0, 0.6 + 0.4 * Math.min(1, lp.y)] });
  leg(-0.04, -0.03, -0.02); leg(0.04, 0.02, 0.1);
}

function parrot(g: Geo): void {
  const red = C(0xe02818), yellow = C(0xffc41a), blue = C(0x1a62d8);
  loft(g, [[-0.62, 0.006, 0.003, -0.02], [-0.4, 0.028, 0.008, -0.01], [-0.22, 0.036, 0.022, 0], [-0.12, 0.052, 0.048, 0], [0, 0.066, 0.062, 0], [0.1, 0.055, 0.056, 0.01], [0.17, 0.05, 0.052, 0.02], [0.215, 0.034, 0.036, 0.02], [0.23, 0.01, 0.01, 0.014]], 9, (p) => (p.z < -0.45 ? blue : p.z > 0.17 && p.y < 0.03 ? WHITE : red));
  g.add(tube([V3(0, 0.02, 0.22), V3(0, 0.012, 0.255), V3(0, -0.018, 0.262)], [0.022, 0.016, 0.003], 6, true), { color: [0.9, 0.86, 0.78], mat: [0, 0, 0, 1] });
  eyes(g, 0.04, 0.034, 0.185, 0.008);
  for (const s of [-1, 1]) wing(g, s, 0.48, 0.2, 0.03, 0, 5, (u, v) => (v < 0.2 && u < 0.6 ? red : v < 0.6 && u < 0.6 ? yellow : blue));
}

export function lifeGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  const parts = [gullSitting, gullGliding, sailboat, buoy, butterfly, firefly, reefFish, slimFish, turtle, ray, dolphin, wader, parrot];
  parts.forEach((f, i) => { g.variant = i; f(g); });
  return g.build();
}
