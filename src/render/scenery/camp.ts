// A spot on the beach somebody has made their own: a striped parasol, two deck chairs with sagging
// cloth, a towel, a beach ball and a coconut to drink from.
import * as THREE from "three";
import { C, Geo, M, mix, mul, SURF, tube, V3, type RGB } from "./geo";
import { plank, type Ground } from "./wood";

const POLE = C(0xe8d8bc), WOODEN = C(0xc89a62);

/** A piece of cloth through rows of points (in the space of `m`), lit from both sides alike. */
function cloth(g: Geo, m: THREE.Matrix4, rows: THREE.Vector3[][], paint: (u: number, v: number) => RGB, sway = 0): void {
  const nm = new THREE.Matrix3().getNormalMatrix(m), nr = rows.length, nc = rows[0].length;
  const ids = rows.map((row, i) => row.map((p, j) => {
    const a = rows[Math.max(0, i - 1)][j], b = rows[Math.min(nr - 1, i + 1)][j], c = row[Math.max(0, j - 1)], d = row[Math.min(nc - 1, j + 1)];
    const n = b.clone().sub(a).cross(d.clone().sub(c));
    if (n.lengthSq() < 1e-12) n.set(0, 1, 0);
    n.normalize().applyMatrix3(nm).normalize();
    if (n.y < 0) n.negate();
    const u = i / (nr - 1), v = j / (nc - 1);
    return g.vert(p.clone().applyMatrix4(m), n, paint(u, v), [sway * u, 0.45, 0, 1], [0, 0, 0]);
  }));
  const at = (id: number, o: number[]) => V3(o[id * 3], o[id * 3 + 1], o[id * 3 + 2]);
  const o0 = at(ids[0][0], g.pos), flip = at(ids[1][0], g.pos).sub(o0).cross(at(ids[1][1], g.pos).sub(o0)).dot(at(ids[1][0], g.nor)) < 0;
  for (let i = 0; i < nr - 1; i++) for (let j = 0; j < nc - 1; j++) {
    const [a, b, c, d] = [ids[i][j], ids[i + 1][j], ids[i][j + 1], ids[i + 1][j + 1]];
    if (flip) g.idx.push(a, d, b, a, c, d); else g.idx.push(a, b, d, a, d, c);
  }
}

/** A parasol, its pole stuck in the sand at `at`, leaning a little. */
export function parasol(g: Geo, at: THREE.Vector3, s: number, yaw: number, a: RGB, b: RGB, q: number): void {
  const m = M(at.x, at.y, at.z, 0.09, yaw, 0.13, s), panels = 10, H = 2.15, R = 1.25, nu = [3, 5, 7][q], nv = [3, 4, 6][q];
  g.add(tube([V3(0, -0.2, 0), V3(0, H + 0.02, 0)], [0.028, 0.026], q ? 9 : 6, true), { m, color: POLE, mat: [0, 0, 0, 1] });
  g.add(new THREE.SphereGeometry(0.05, 10, 7), { m: m.clone().multiply(M(0, H + 0.05, 0)), color: a, mat: [0, 0, 0, 1] });
  // each panel hangs between two ribs, a little hollow, its hem scalloped below them
  const rib = (u: number) => [R * Math.sin(u * 1.25) / Math.sin(1.25), H - 0.52 * (1 - Math.cos(u * 1.35)) / (1 - Math.cos(1.35))] as const;
  for (let k = 0; k < panels; k++) {
    const a0 = (k / panels) * Math.PI * 2, da = (Math.PI * 2) / panels, c = k % 2 ? b : a;
    const pt = (u: number, v: number) => { const [r, y] = rib(u), h = Math.sin(v * Math.PI), aa = a0 + da * v; return V3(Math.cos(aa) * r * (1 - h * 0.045 * u), y - h * 0.035 * u, Math.sin(aa) * r * (1 - h * 0.045 * u)); };
    cloth(g, m, Array.from({ length: nu + 1 }, (_x, i) => Array.from({ length: nv + 1 }, (_y, j) => pt(i / nu, j / nv))), (u) => mul(c, 0.94 + 0.08 * u));
    cloth(g, m, [0, 1].map((e) => Array.from({ length: nv + 1 }, (_y, j) => { const v = j / nv, p = pt(1, v); return e ? V3(p.x * 1.012, p.y - 0.08 - 0.07 * Math.sin(v * Math.PI), p.z * 1.012) : p; })), (u) => mul(c, 0.92 + u * 0.06), 0.25);
    const [r1, y1] = rib(0.62);
    if (q) g.add(tube([V3(Math.cos(a0) * r1, y1 - 0.02, Math.sin(a0) * r1), V3(0, H - 0.5, 0)], [0.007, 0.009], 4, false), { m, color: POLE, mat: [0, 0, 0, 0.8] });
  }
}

/** A wooden deck chair with a striped sling. */
export function deckChair(g: Geo, at: THREE.Vector3, s: number, yaw: number, a: RGB, b: RGB, q: number): void {
  const m = M(at.x, at.y, at.z, 0, yaw, 0, s), W = 0.56;
  const bar = (x: number, p: [number, number], e: [number, number], w = 0.045, h = 0.028) => {
    const dy = e[0] - p[0], dz = e[1] - p[1], len = Math.hypot(dy, dz);
    plank(g, m.clone().multiply(M(x, (p[0] + e[0]) / 2, (p[1] + e[1]) / 2, -Math.atan2(dy, dz), 0, 0)), h, w, len, WOODEN);
  };
  for (const sd of [-1, 1]) {
    bar(sd * W / 2, [0.02, 0.6], [1.02, -0.62]);                 // the long rail up to the head
    bar(sd * (W / 2 - 0.035), [0.02, -0.5], [0.44, 0.62]);       // the seat rail across it
    bar(sd * (W / 2 + 0.035), [0.04, -0.72], [0.68, -0.2]);      // the strut behind
  }
  for (const [y, z] of [[1.0, -0.6], [0.43, 0.6], [0.05, -0.68], [0.05, 0.56]]) g.add(tube([V3(-W / 2 - 0.04, y, z), V3(W / 2 + 0.04, y, z)], [0.017, 0.017], q ? 7 : 5, true), { m, color: mul(WOODEN, 0.92), mat: [0, 0, 0, 1], surf: [SURF.WOOD, 1, 1] });
  // the cloth hangs from the head bar down to the seat's front in one long sag
  const sag = new THREE.CatmullRomCurve3([V3(0, 1.0, -0.6), V3(0, 0.68, -0.37), V3(0, 0.34, -0.08), V3(0, 0.27, 0.2), V3(0, 0.45, 0.6)]).getPoints([6, 10, 14][q]);
  const stripes = 7;
  for (let k = 0; k < stripes; k++) {
    const x0 = (k / stripes - 0.5) * (W - 0.05), x1 = ((k + 1) / stripes - 0.5) * (W - 0.05), hang = (x: number) => -0.035 * (1 - (2 * x / W) ** 2);
    cloth(g, m, sag.map((p, i) => [x0, x1].map((x) => V3(x, p.y + hang(x) * Math.sin((i / (sag.length - 1)) * Math.PI), p.z))), () => (k % 2 ? b : a));
  }
}

/** A striped towel lying on the sand, following it, a corner turned over. */
export function towel(g: Geo, x: number, z: number, s: number, yaw: number, G: Ground, a: RGB, b: RGB, q: number): void {
  const L = 1.5 * s, W = 0.72 * s, n = [10, 18, 26][q], cy = Math.cos(yaw), sy = Math.sin(yaw), id = new THREE.Matrix4();
  const at = (u: number, v: number) => {
    const lx = (v - 0.5) * W * (1 + 0.02 * Math.sin(u * 9)), lz = (u - 0.5) * L, wx = x + lx * cy + lz * sy, wz = z - lx * sy + lz * cy;
    return V3(wx, G(wx, wz) + 0.022 + 0.014 * s * (1 + Math.sin(u * 17 + v * 3) * Math.sin(v * 5 + 1)), wz);
  };
  for (let k = 0; k < n; k++) {
    const u0 = k / n, u1 = (k + 1) / n, band = Math.floor((k / n) * 9), c = band === 0 || band === 8 ? b : band % 2 ? a : mix(b, a, 0.12);
    cloth(g, id, [u0, u1].map((u) => [0, 0.2, 0.4, 0.6, 0.8, 1].map((v) => at(u, v))), () => c);
  }
}

/** A beach ball: six coloured gores and a white cap at each end. */
export function beachBall(g: Geo, at: THREE.Vector3, rad: number, colors: RGB[], q: number): void {
  const m = M(at.x, at.y + rad * 0.93, at.z, 0.5, 0.4, 0.35), nv = [6, 10, 14][q], nu = [2, 3, 4][q], white: RGB = [0.95, 0.95, 0.93];
  for (let k = 0; k < 6; k++) {
    const sph = new THREE.SphereGeometry(rad, nu, nv, (k / 6) * Math.PI * 2, Math.PI / 3);
    g.add(sph, { m, color: (lp) => (Math.abs(lp.y) > rad * 0.965 ? white : k % 2 ? white : colors[(k / 2) % colors.length]), mat: [0, 0.1, 0, 1], surf: [SURF.GLOSS, 1, 1] });
  }
}

/** An opened coconut with a straw and a little paper umbrella. */
export function coconut(g: Geo, at: THREE.Vector3, s: number, q: number): void {
  const m = M(at.x, at.y, at.z, 0.06, 0.4, 0.08, s), sides = [8, 12, 16][q];
  g.add(new THREE.LatheGeometry([[0.001, 0], [0.045, 0.008], [0.085, 0.045], [0.092, 0.09], [0.078, 0.135], [0.062, 0.152], [0.055, 0.15], [0.052, 0.13], [0.001, 0.128]].map(([x, y]) => new THREE.Vector2(x, y)), sides), { m, color: (lp) => (lp.y > 0.125 && Math.hypot(lp.x, lp.z) < 0.06 ? [0.97, 0.97, 0.94] : lp.y > 0.14 ? C(0xf4ead0) : C(0x6f9a3a)), mat: [0, 0, 0, 1] });
  g.add(tube([V3(0.01, 0.12, 0), V3(0.035, 0.23, 0.01), V3(0.085, 0.265, 0.02)], [0.006, 0.006, 0.006], 5, false), { m, color: C(0xf2505a), mat: [0, 0, 0, 1] });
  g.add(new THREE.ConeGeometry(0.06, 0.03, 10, 1, true), { m: m.clone().multiply(M(-0.045, 0.235, 0.02, 0.3, 0, 0.5)), color: (lp) => (lp.y > 0 ? C(0xffd84a) : C(0xff6a9a)), mat: [0, 0.4, 0, 1] });
  g.add(tube([V3(-0.02, 0.12, 0.01), V3(-0.05, 0.25, 0.02)], [0.0025, 0.0025], 4, false), { m, color: POLE, mat: [0, 0, 0, 1] });
}
