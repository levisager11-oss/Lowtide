// Building blocks for procedural scenery: a geometry builder that merges many small shapes into
// one vertex-coloured mesh (with the scenery attributes, see shaders/lit.ts), colour helpers and a
// few shape generators (tubes along a curve, leaf ribbons, lumpy blobs).
import * as THREE from "three";
import { noise2 } from "../../core/noise";

export type RGB = [number, number, number];
/** sway, translucency, tint mask, occlusion */
export type Mat4 = [number, number, number, number];

/**
 * What a surface is made of (aSurf.x, see shaders/lit.ts) and where on it a vertex lies (aSurf.yz):
 *   PLAIN  nothing more to it
 *   LEAF   y: across, -1 .. 1 (0 the midrib); z: along, counted in pairs of side veins
 *   ROCK   (by its place in the world)
 *   WOOD   y: round the trunk or across the board, z: along the grain (m)
 *   CORAL  (by its place in the world) polyps
 *   GLOSS  smooth and shining: shells, fruit, wet skin
 *   PETAL  y: across, -1 .. 1; z: along, 0 the throat .. 1 the edge
 *   FUR    woven or thatched: y across, z along the strands (m)
 *   TUFT   a leaf among many: lit as part of the round clump it belongs to (its normals point out)
 *   LACE   a sea fan: holes between its branches; z: how open (0 at the foot .. 1 at the rim)
 *   MONSTERA  as LEAF, with slots and holes between the veins
 *   GOAT, ROUND, OVAL  leaves the shader cuts out of a plain strip (y: across, -1 .. 1; z: 0 the
 *          foot .. 1 the tip), with smooth outlines however few triangles they have. ROUND and OVAL
 *          are lit like TUFT.
 *   FROND  a whole palm frond cut out of a strip: leaflets off both sides of a rib (y: across;
 *          z: 0 the foot .. 1 the tip)
 *   STRAW  a layer of thatch (y: across in m; z: 0 its top .. 1 its ragged lower edge, cut out)
 *   BLOOM  as PETAL, its rim cut round and ruffled out of a wider strip
 */
export const SURF = { PLAIN: 0, LEAF: 1, ROCK: 2, WOOD: 3, CORAL: 4, GLOSS: 5, PETAL: 6, FUR: 7, TUFT: 8, LACE: 9, MONSTERA: 10, GOAT: 11, ROUND: 12, OVAL: 13, BLOOM: 14, FROND: 15, STRAW: 16, GLASS: 17 } as const;
export type Surf = [number, number, number];

const tmpC = new THREE.Color();
/** Linear colour from an sRGB hex. */
export const C = (hex: number): RGB => { tmpC.setHex(hex); return [tmpC.r, tmpC.g, tmpC.b]; };
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mul = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
/** A colour nudged in brightness and hue by a random 0..1 value. */
export const vary = (a: RGB, r: number, amt = 0.12): RGB => {
  const k = 1 + (r - 0.5) * 2 * amt;
  const h = (r * 7.31) % 1 - 0.5;
  return [a[0] * k * (1 + h * amt * 0.5), a[1] * k, a[2] * k * (1 - h * amt * 0.5)];
};

export const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

type Paint = RGB | ((lp: THREE.Vector3, wp: THREE.Vector3, n: THREE.Vector3, i: number) => RGB);
type MatFn = Mat4 | ((lp: THREE.Vector3, wp: THREE.Vector3, n: THREE.Vector3) => Mat4);

export interface AddOpts {
  m?: THREE.Matrix4;
  color?: Paint;
  mat?: MatFn;
  /** Facet normals (crisp edges: boards, cut stone). */
  flat?: boolean;
  /** What it is made of; y and z scale the shape's own uv (1 if it has none given). */
  surf?: Surf;
}

const lp = new THREE.Vector3(), wp = new THREE.Vector3(), wn = new THREE.Vector3();
const nm = new THREE.Matrix3();

/** Accumulates shapes into one indexed geometry. */
export class Geo {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  mat: number[] = [];
  vr: number[] = [];
  sf: number[] = [];
  idx: number[] = [];
  /** Variant id given to vertices added from now on (instanced kits). */
  variant = 0;

  get vertices(): number { return this.pos.length / 3; }
  get triangles(): number { return this.idx.length / 3; }

  add(g: THREE.BufferGeometry, o: AddOpts = {}): this {
    let src = g;
    if (o.flat) {
      src = g.index ? g.toNonIndexed() : g;
      src.deleteAttribute("normal");
      src.computeVertexNormals();
    } else if (!src.attributes.normal) src.computeVertexNormals();
    const p = src.attributes.position, n = src.attributes.normal, uv = src.attributes.uv;
    const base = this.vertices;
    if (o.m) nm.getNormalMatrix(o.m);
    for (let i = 0; i < p.count; i++) {
      lp.fromBufferAttribute(p, i);
      wp.copy(lp);
      wn.fromBufferAttribute(n, i);
      if (o.m) { wp.applyMatrix4(o.m); wn.applyMatrix3(nm).normalize(); }
      this.pos.push(wp.x, wp.y, wp.z);
      this.nor.push(wn.x, wn.y, wn.z);
      const c = typeof o.color === "function" ? o.color(lp, wp, wn, i) : o.color ?? [1, 1, 1];
      this.col.push(c[0], c[1], c[2]);
      const m = typeof o.mat === "function" ? o.mat(lp, wp, wn) : o.mat ?? [0, 0, 0, 1];
      this.mat.push(m[0], m[1], m[2], m[3]);
      this.vr.push(this.variant);
      if (o.surf) this.sf.push(o.surf[0], uv ? uv.getX(i) * o.surf[1] : 0, uv ? uv.getY(i) * o.surf[2] : 0);
      else this.sf.push(0, 0, 0);
    }
    if (src.index) for (let i = 0; i < src.index.count; i++) this.idx.push(base + src.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    if (src !== g) src.dispose();
    g.dispose();
    return this;
  }

  /** Raw triangles (positions already in place), one colour and material per call. */
  tris(points: number[], color: RGB | RGB[], mat: Mat4 | Mat4[] = [0, 0, 0, 1], normals?: number[], surf?: Surf | Surf[]): this {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    if (normals) g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    else g.computeVertexNormals();
    const cs = Array.isArray(color[0]) ? (color as RGB[]) : null;
    const ms = Array.isArray(mat[0]) ? (mat as Mat4[]) : null;
    const ss = surf && Array.isArray(surf[0]) ? (surf as Surf[]) : null;
    const base = this.vertices;
    const pp = g.attributes.position, nn = g.attributes.normal;
    for (let i = 0; i < pp.count; i++) {
      this.pos.push(pp.getX(i), pp.getY(i), pp.getZ(i));
      this.nor.push(nn.getX(i), nn.getY(i), nn.getZ(i));
      const c = cs ? cs[i] : (color as RGB);
      this.col.push(c[0], c[1], c[2]);
      const m = ms ? ms[i] : (mat as Mat4);
      this.mat.push(m[0], m[1], m[2], m[3]);
      this.vr.push(this.variant);
      const sv = ss ? ss[i] : (surf as Surf | undefined) ?? [0, 0, 0];
      this.sf.push(sv[0], sv[1], sv[2]);
      this.idx.push(base + i);
    }
    g.dispose();
    return this;
  }

  /** One vertex (then join them with `idx`); returns its number. */
  vert(p: THREE.Vector3, n: THREE.Vector3, c: RGB, m: Mat4, s: Surf): number {
    this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z);
    this.col.push(c[0], c[1], c[2]); this.mat.push(m[0], m[1], m[2], m[3]);
    this.sf.push(s[0], s[1], s[2]); this.vr.push(this.variant);
    return this.pos.length / 3 - 1;
  }

  /** Scale everything added since vertex `from` by `s` about `p` (uniform, so normals stay). */
  scaleFrom(from: number, p: THREE.Vector3, s: number): this {
    for (let i = from * 3; i < this.pos.length; i += 3) {
      this.pos[i] = p.x + (this.pos[i] - p.x) * s;
      this.pos[i + 1] = p.y + (this.pos[i + 1] - p.y) * s;
      this.pos[i + 2] = p.z + (this.pos[i + 2] - p.z) * s;
    }
    return this;
  }

  append(o: Geo): this {
    const base = this.vertices;
    for (const v of o.pos) this.pos.push(v);
    for (const v of o.nor) this.nor.push(v);
    for (const v of o.col) this.col.push(v);
    for (const v of o.mat) this.mat.push(v);
    for (const v of o.sf) this.sf.push(v);
    for (let i = 0; i < o.vr.length; i++) this.vr.push(this.variant);
    for (const i of o.idx) this.idx.push(base + i);
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("aMat", new THREE.Float32BufferAttribute(this.mat, 4));
    g.setAttribute("aSurf", new THREE.Float32BufferAttribute(this.sf, 3));
    g.setAttribute("aVar", new THREE.Float32BufferAttribute(this.vr, 1));
    g.setIndex(this.vertices > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    return g;
  }
}

// ---------------------------------------------------------------------------------------------
// Matrices

const q = new THREE.Quaternion(), e = new THREE.Euler(), s3 = new THREE.Vector3(), t3 = new THREE.Vector3();
/** Translation, rotation (Euler XYZ, or YXZ with `order`), scale. */
export function M(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx, order: THREE.EulerOrder = "XYZ"): THREE.Matrix4 {
  return new THREE.Matrix4().compose(t3.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, order)), s3.set(sx, sy, sz));
}
/** A matrix that takes +y to `dir` and moves to `at`. */
export function alongY(at: THREE.Vector3, dir: THREE.Vector3, sx = 1, sy = 1, sz = sx): THREE.Matrix4 {
  q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  return new THREE.Matrix4().compose(at, q, s3.set(sx, sy, sz));
}

// ---------------------------------------------------------------------------------------------
// Shapes

/** A tube through points with a radius per point; `sides` around. Open ends unless capped. */
export function tube(points: THREE.Vector3[], radii: number[], sides = 6, cap = true): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const n = points.length;
  let along = 0;
  let prevSide = new THREE.Vector3(1, 0, 0);
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)];
    const tg = b.clone().sub(a).normalize();
    let side = prevSide.clone().sub(tg.clone().multiplyScalar(prevSide.dot(tg)));
    if (side.lengthSq() < 1e-6) side = new THREE.Vector3(0, 0, 1).cross(tg);
    side.normalize();
    prevSide = side;
    const up = new THREE.Vector3().crossVectors(tg, side).normalize();
    for (let k = 0; k < sides; k++) {
      const ang = (k / sides) * Math.PI * 2;
      const d = side.clone().multiplyScalar(Math.cos(ang)).add(up.clone().multiplyScalar(Math.sin(ang)));
      const p = points[i].clone().addScaledVector(d, radii[i]);
      pos.push(p.x, p.y, p.z); nor.push(d.x, d.y, d.z);
      // (Round and back again: no seam where the ends meet.)
      uv.push(Math.abs((k / sides) * 2 - 1) * Math.PI * radii[i], along);
    }
    if (i < n - 1) along += points[i].distanceTo(points[i + 1]);
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
    const a = i * sides + k, b = i * sides + ((k + 1) % sides), c = a + sides, d = b + sides;
    idx.push(a, b, c, b, d, c);
  }
  if (cap) {
    const last = points[n - 1], tg = last.clone().sub(points[n - 2]).normalize();
    const ci = pos.length / 3;
    pos.push(last.x, last.y, last.z); nor.push(tg.x, tg.y, tg.z); uv.push(0, along);
    for (let k = 0; k < sides; k++) idx.push((n - 1) * sides + k, (n - 1) * sides + ((k + 1) % sides), ci);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/**
 * A leaf or blade: a strip along `spine` points with half-widths `w`, folded a little along its
 * midrib (fold > 0 makes a V). The strip faces `side` (the direction of its width).
 */
export function ribbon(spine: THREE.Vector3[], w: number[], side: THREE.Vector3, fold = 0.25): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const n = spine.length;
  for (let i = 0; i < n; i++) {
    const a = spine[Math.max(0, i - 1)], b = spine[Math.min(n - 1, i + 1)];
    const tg = b.clone().sub(a).normalize();
    const sd = side.clone().sub(tg.clone().multiplyScalar(side.dot(tg))).normalize();
    const nrm = new THREE.Vector3().crossVectors(sd, tg).normalize();
    const p = spine[i];
    const lift = nrm.clone().multiplyScalar(w[i] * fold);
    const l = p.clone().addScaledVector(sd, -w[i]).add(lift), r = p.clone().addScaledVector(sd, w[i]).add(lift);
    pos.push(l.x, l.y, l.z, p.x, p.y, p.z, r.x, r.y, r.z);
    uv.push(-1, i / (n - 1), 0, i / (n - 1), 1, i / (n - 1));
  }
  for (let i = 0; i < n - 1; i++) {
    const a = i * 3;
    idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A lumpy rounded blob (leaf clumps, cushions, stones). */
export function blob(r: number, detail: number, seed: number, lump = 0.3, sy = 1): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = v.clone().normalize();
    const k = 1 + (noise2(n.x * 2.3 + seed * 1.7, n.z * 2.3 + n.y * 1.9, seed) - 0.5) * 2 * lump;
    v.multiplyScalar(k);
    v.y *= sy;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  // Merge seams so the lumps stay closed (IcosahedronGeometry is non-indexed).
  const merged = mergeVerts(g);
  merged.computeVertexNormals();
  return merged;
}

/** Weld identical positions (non-indexed in, indexed out). */
export function mergeVerts(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.attributes.position;
  const map = new Map<string, number>();
  const pos: number[] = [], idx: number[] = [];
  const src = g.index ? g.toNonIndexed() : g;
  const sp = src.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i);
    const key = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
    let k = map.get(key);
    if (k === undefined) { k = pos.length / 3; map.set(key, k); pos.push(x, y, z); }
    idx.push(k);
  }
  void p;
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(idx);
  if (src !== g) src.dispose();
  g.dispose();
  return out;
}

/** Points along a quadratic curve from a through control c to b. */
export function curve(a: THREE.Vector3, c: THREE.Vector3, b: THREE.Vector3, n: number): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push(new THREE.Vector3(
      u * u * a.x + 2 * u * t * c.x + t * t * b.x,
      u * u * a.y + 2 * u * t * c.y + t * t * b.y,
      u * u * a.z + 2 * u * t * c.z + t * t * b.z,
    ));
  }
  return out;
}

export const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/**
 * A board or beam, `w` by `h` by `d`, its edges taken off by `bevel` and shaded round (0: sharp,
 * 12 triangles; otherwise 44). Its uv is in metres: across the grain, along the grain, which runs
 * along the longest side; `shift` moves the grain so no two boards look the same.
 */
export function beam(w: number, h: number, d: number, bevel = 0, shift = 0): THREE.BufferGeometry {
  const H = [w / 2, h / 2, d / 2], b = Math.min(bevel, H[0] * 0.6, H[1] * 0.6, H[2] * 0.6);
  const long = w >= h && w >= d ? 0 : h >= d ? 1 : 2;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  const put = (p: number[], n: number[], face: number) => {
    pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]);
    const o = [0, 1, 2].filter((k) => k !== long);
    const across = face === o[0] ? p[o[1]] : face === o[1] ? p[o[0]] + 0.31 : p[o[0]] + p[o[1]];
    uv.push(across + shift * 0.77, (face === long ? p[o[0]] : p[long]) + shift);
  };
  const N = (a: number, s: number) => { const n = [0, 0, 0]; n[a] = s; return n; };
  /** A point on face (a, s), at the corner the signs give. */
  const P = (a: number, sg: number[]) => [0, 1, 2].map((k) => sg[k] * (k === a ? H[k] : H[k] - b));
  const tri = (v: [number[], number[], number][]) => {
    const [A, B, D] = v.map((x) => new THREE.Vector3(...(x[0] as [number, number, number])));
    const n = B.clone().sub(A).cross(D.clone().sub(A));
    const m = new THREE.Vector3(v[0][1][0] + v[1][1][0] + v[2][1][0], v[0][1][1] + v[1][1][1] + v[2][1][1], v[0][1][2] + v[1][1][2] + v[2][1][2]);
    for (const x of n.dot(m) >= 0 ? v : [v[0], v[2], v[1]]) put(x[0], x[1], x[2]);
  };
  const quad = (q: [number[], number[], number][]) => { tri([q[0], q[1], q[2]]); tri([q[0], q[2], q[3]]); };
  for (let a = 0; a < 3; a++) {
    const o = [(a + 1) % 3, (a + 2) % 3];
    for (const s of [-1, 1]) {
      const at = (u: number, v: number): [number[], number[], number] => { const g = [0, 0, 0]; g[a] = s; g[o[0]] = u; g[o[1]] = v; return [P(a, g), N(a, s), a]; };
      quad([at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)]);
    }
    if (b > 0) for (const s of [-1, 1]) for (const t of [-1, 1]) {
      // the edge between faces a (s) and o[0] (t), running along o[1]
      const at = (f: number, e: number): [number[], number[], number] => { const g = [0, 0, 0]; g[a] = s; g[o[0]] = t; g[o[1]] = e; return [P(f, g), f === a ? N(a, s) : N(o[0], t), f]; };
      quad([at(a, -1), at(o[0], -1), at(o[0], 1), at(a, 1)]);
    }
  }
  if (b > 0) for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) { const g = [x, y, z]; tri([[P(0, g), N(0, x), 0], [P(1, g), N(1, y), 1], [P(2, g), N(2, z), 2]]); }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return out;
}
