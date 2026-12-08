// The prop maker's workbench: small helpers every model file uses.
//
// - Geometry helpers that give every piece the same attributes (position, normal, uv, color,
//   indexed), so pieces of one finish can be merged into one mesh per model.
// - Painting: models are coloured with vertex colours, painted by small functions of position.
// - Shared materials ("finishes"): one material per finish for the whole game, coloured by the
//   vertex colours. Metals and glass get a small warm environment map made from the scene's light.
// - Small canvas textures for faces, reliefs and labels.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { hash2 } from "../../core/noise";

// ---------------------------------------------------------------------------------------------
// Noise
// ---------------------------------------------------------------------------------------------

/** A number in [0, 1) for three integers. */
export function hash3(x: number, y: number, z: number, seed = 0): number {
  return hash2(Math.imul(x | 0, 73856093) ^ (y | 0), Math.imul(z | 0, 19349663) + (y | 0) * 31, seed);
}

/** Smooth 3D value noise in [0, 1]. */
export function noise3(x: number, y: number, z: number, seed = 0): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const L = (a: number, b: number, t: number) => a + (b - a) * t;
  const h = (dx: number, dy: number, dz: number) => hash3(ix + dx, iy + dy, iz + dz, seed);
  return L(
    L(L(h(0, 0, 0), h(1, 0, 0), ux), L(h(0, 1, 0), h(1, 1, 0), ux), uy),
    L(L(h(0, 0, 1), h(1, 0, 1), ux), L(h(0, 1, 1), h(1, 1, 1), ux), uy),
    uz,
  );
}

export function fbm3(x: number, y: number, z: number, oct = 3, seed = 0): number {
  let s = 0, a = 0.5, n = 0;
  for (let o = 0; o < oct; o++) { s += a * noise3(x, y, z, seed + o * 13); n += a; x *= 2.1; y *= 2.1; z *= 2.1; a *= 0.5; }
  return s / n;
}

// ---------------------------------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------------------------------

const tmpC = new THREE.Color();
/** A colour from a hex number (sRGB), as linear RGB numbers for vertex colours. */
export function rgb(hex: number): [number, number, number] {
  tmpC.setHex(hex);
  return [tmpC.r, tmpC.g, tmpC.b];
}
export function mix(a: number[], b: number[], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
export function shade(a: number[], k: number): [number, number, number] {
  return [a[0] * k, a[1] * k, a[2] * k];
}
export const sat = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const sstep = (a: number, b: number, v: number) => {
  const t = sat((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------------------------

type G = THREE.BufferGeometry;

/** Give a geometry the attributes every piece has: index, normal, uv, color (white). */
export function norm(g: G): G {
  const n = g.attributes.position.count;
  if (!g.index) {
    const idx = new (n > 65535 ? Uint32Array : Uint16Array)(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    g.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!g.attributes.color) {
    const c = new Float32Array(n * 3).fill(1);
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  }
  for (const k of Object.keys(g.attributes)) {
    if (k !== "position" && k !== "normal" && k !== "uv" && k !== "color") g.deleteAttribute(k);
  }
  g.clearGroups();
  return g;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
/** Scale, rotate (Euler XYZ), then move a geometry. */
export function tf(g: G, p: [number, number, number] = [0, 0, 0], r: [number, number, number] = [0, 0, 0], s: number | [number, number, number] = 1): G {
  _e.set(r[0], r[1], r[2]);
  _q.setFromEuler(_e);
  if (typeof s === "number") _s.set(s, s, s); else _s.set(s[0], s[1], s[2]);
  _m.compose(_v.set(p[0], p[1], p[2]), _q, _s);
  g.applyMatrix4(_m);
  return g;
}

/** Paint every vertex: fn gets the position and normal and returns linear RGB. */
export function paint(g: G, fn: (x: number, y: number, z: number, nx: number, ny: number, nz: number, i: number) => number[]): G {
  norm(g);
  const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color;
  for (let i = 0; i < p.count; i++) {
    const col = fn(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), i);
    c.setXYZ(i, col[0], col[1], col[2]);
  }
  c.needsUpdate = true;
  return g;
}
/** One colour all over (hex). */
export function fill(g: G, hex: number): G {
  const c = rgb(hex);
  return paint(g, () => c);
}

/** Push vertices along their normal by noise, for things made by nature or by hand. Seams stay closed. */
export function jitter(g: G, amp: number, freq: number, seed = 1, normalFirst = true): G {
  if (normalFirst) g.computeVertexNormals();
  const p = g.attributes.position;
  // Average normals of vertices at the same place, so seams move together.
  const key = (i: number) => `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
  const nAt = new Map<string, THREE.Vector3>();
  const n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const k = key(i);
    const v = nAt.get(k) ?? new THREE.Vector3();
    v.x += n.getX(i); v.y += n.getY(i); v.z += n.getZ(i);
    nAt.set(k, v);
  }
  for (const v of nAt.values()) v.normalize();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const d = (fbm3(x * freq, y * freq, z * freq, 3, seed) - 0.5) * 2 * amp;
    const nv = nAt.get(key(i))!;
    p.setXYZ(i, x + nv.x * d, y + nv.y * d, z + nv.z * d);
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

/** Recompute smooth normals, welding vertices that share a place (no hard seams). */
export function smoothNormals(g: G): G {
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal;
  const key = (i: number) => `${Math.round(p.getX(i) * 1e5)},${Math.round(p.getY(i) * 1e5)},${Math.round(p.getZ(i) * 1e5)}`;
  const acc = new Map<string, THREE.Vector3>();
  for (let i = 0; i < p.count; i++) {
    const k = key(i);
    const v = acc.get(k) ?? new THREE.Vector3();
    v.x += n.getX(i); v.y += n.getY(i); v.z += n.getZ(i);
    acc.set(k, v);
  }
  for (let i = 0; i < p.count; i++) {
    const v = acc.get(key(i))!;
    const l = Math.hypot(v.x, v.y, v.z) || 1;
    n.setXYZ(i, v.x / l, v.y / l, v.z / l);
  }
  n.needsUpdate = true;
  return g;
}

/** A solid of revolution around y from [radius, y] pairs (bottom to top). */
export function lathe(profile: [number, number][], segs = 16, phiStart = 0, phiLength = Math.PI * 2): G {
  return norm(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y)), segs, phiStart, phiLength));
}

export const box = (w: number, h: number, d: number) => norm(new THREE.BoxGeometry(w, h, d));
export const cyl = (rt: number, rb: number, h: number, segs = 12, open = false) => norm(new THREE.CylinderGeometry(rt, rb, h, segs, 1, open));
export const sphere = (r: number, ws = 14, hs = 10) => norm(new THREE.SphereGeometry(r, ws, hs));
export const ico = (r: number, detail = 1) => norm(new THREE.IcosahedronGeometry(r, detail));
export const torus = (r: number, tube: number, rs = 8, ts = 24, arc = Math.PI * 2) => norm(new THREE.TorusGeometry(r, tube, rs, ts, arc));
export const cone = (r: number, h: number, segs = 10) => norm(new THREE.ConeGeometry(r, h, segs));

/** A tube along a curve with a radius that can change along it; ends closed with little caps. */
export function tube(curve: THREE.Curve<THREE.Vector3>, tubular: number, radial: number, radius: (t: number) => number, caps = true): G {
  const frames = curve.computeFrenetFrames(tubular, false);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const P = new THREE.Vector3();
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular;
    curve.getPointAt(t, P);
    const N = frames.normals[i], B = frames.binormals[i];
    const r = radius(t);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const cx = Math.cos(a), sx = Math.sin(a);
      pos.push(P.x + r * (cx * N.x + sx * B.x), P.y + r * (cx * N.y + sx * B.y), P.z + r * (cx * N.z + sx * B.z));
      uv.push(t, j / radial);
    }
  }
  const row = radial + 1;
  for (let i = 0; i < tubular; i++) for (let j = 0; j < radial; j++) {
    const a = i * row + j, b = (i + 1) * row + j;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  if (caps) {
    for (const end of [0, 1]) {
      const c = pos.length / 3;
      curve.getPointAt(end, P);
      pos.push(P.x, P.y, P.z); uv.push(end, 0.5);
      const base = end * tubular * row;
      for (let j = 0; j < radial; j++) {
        if (end === 0) idx.push(c, base + j, base + j + 1); else idx.push(c, base + j + 1, base + j);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return norm(g);
}

/** A smooth curve through points. */
export const curve = (pts: [number, number, number][], closed = false) =>
  new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])), closed, "centripetal");

/** A grid surface from a function (u, v in 0..1) -> point. Used for fans, petals, cloth. */
export function surface(nu: number, nv: number, fn: (u: number, v: number) => [number, number, number]): G {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const p = fn(i / nu, j / nv);
    pos.push(p[0], p[1], p[2]); uv.push(i / nu, j / nv);
  }
  const row = nu + 1;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * row + i;
    idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return norm(g);
}

/** A flat shape pushed out into a solid (from the x-y plane, depth along z, centred). */
export function extrude(shape: THREE.Shape, depth: number, bevel = 0, curveSegments = 8): G {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, curveSegments, steps: 1,
    bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2,
  });
  g.translate(0, 0, -depth / 2);
  return norm(g);
}

export interface ShellOpts {
  /** Whorls from tip to mouth. */
  turns: number;
  /** How much bigger each whorl is than the one before. */
  growth: number;
  /** Distance of the tube's centre from the axis, in tube radii. */
  coil: number;
  /** How far each whorl drops along the axis, in tube radii (0: flat like an ammonite). */
  drop: number;
  /** Squash of the tube's cross-section along the axis. */
  squash?: number;
  /** Optional bumps: returns a radius factor for (t along the coil, phi around the tube). */
  bump?: (t: number, phi: number, theta: number) => number;
  seg?: number;
  ring?: number;
}

/**
 * A gastropod shell (a tube winding round an axis while it grows: conch, snail, ammonite).
 * The axis is y, the tip on top, the mouth at the bottom facing +x. uv.x runs along the coil
 * (0 tip .. 1 mouth), uv.y round the tube. Size: tube radius 1 at the mouth.
 */
export function shellSurface(o: ShellOpts): G {
  const seg = o.seg ?? Math.round(o.turns * 26);
  const ring = o.ring ?? 14;
  const k = Math.log(o.growth) / (Math.PI * 2);
  const thMax = o.turns * Math.PI * 2;
  const sq = o.squash ?? 1;
  return surface(ring, seg, (u, v) => {
    const t = v;
    const th = t * thMax;
    const g = Math.exp(k * (th - thMax));
    const phi = u * Math.PI * 2;
    const bump = o.bump ? o.bump(t, phi, th) : 1;
    const r = (o.coil + Math.cos(phi) * bump) * g;
    // Rotate so that the mouth (theta = thMax) faces +x.
    const a = th - thMax;
    return [r * Math.cos(a), (-o.drop + Math.sin(phi) * sq * bump) * g, r * Math.sin(a)];
  });
}

/** Scale a geometry so its largest side is `size`, and centre it on x/z with its bottom at y = 0. */
export function fitTo(g: G, size: number): G {
  g.computeBoundingBox();
  const b = g.boundingBox!;
  const s = size / Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
  g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
  g.scale(s, s, s);
  return g;
}

// ---------------------------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------------------------

/** Shared materials by name. Created once, used by every model. */
const mats = new Map<string, THREE.Material>();
/** Materials that reflect the environment map, so it can be swapped when the light changes. */
const envMats = new Set<THREE.MeshStandardMaterial>();
let envTex: THREE.Texture | null = null;

/**
 * Light every prop gets on top of the scene's lights, so nothing goes black on the night beach
 * and every silhouette has a soft edge: a sky-coloured rim (fresnel) and a little fill. The prop
 * system sets both from the beach's light each frame.
 */
export const rimUniforms = {
  uRimColor: { value: new THREE.Color(0.25, 0.3, 0.38) },
  uFillColor: { value: new THREE.Color(0, 0, 0) },
};

const RIM_FRAG = /* glsl */ `
#include <emissivemap_fragment>
{
  vec3 rimV = normalize(vViewPosition);
  float rimF = 1.0 - clamp(dot(normal, rimV), 0.0, 1.0);
  totalEmissiveRadiance += diffuseColor.rgb * (uRimColor * (rimF * rimF * rimF) + uFillColor);
}
`;

/** Add the rim and fill light to a standard material (keeps any patch it already has). */
export function withRim<T extends THREE.Material>(m: T): T {
  const sm = m as unknown as THREE.MeshStandardMaterial;
  if (!sm.isMeshStandardMaterial || m.userData.rim) return m;
  m.userData.rim = true;
  const prev = m.onBeforeCompile;
  const prevKey = m.customProgramCacheKey;
  m.onBeforeCompile = (s, r) => {
    prev.call(m, s, r);
    s.uniforms.uRimColor = rimUniforms.uRimColor;
    s.uniforms.uFillColor = rimUniforms.uFillColor;
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uRimColor;\nuniform vec3 uFillColor;")
      .replace("#include <emissivemap_fragment>", RIM_FRAG);
  };
  m.customProgramCacheKey = () => prevKey.call(m) + "|rim";
  return m;
}

export function material<T extends THREE.Material>(name: string, make: () => T): T {
  let m = mats.get(name) as T | undefined;
  if (!m) {
    m = make();
    m.name = name;
    if (!m.userData.noRim) withRim(m);
    mats.set(name, m);
    if ((m as unknown as THREE.MeshStandardMaterial).isMeshStandardMaterial && m.userData.env) {
      envMats.add(m as unknown as THREE.MeshStandardMaterial);
      (m as unknown as THREE.MeshStandardMaterial).envMap = envTex;
    }
  }
  return m;
}

export function setEnvMap(tex: THREE.Texture | null): void {
  envTex = tex;
  for (const m of envMats) { m.envMap = tex; m.needsUpdate = true; }
}

export type Finish =
  | "matte" | "satin" | "gloss" | "glaze" | "facet" | "facetGloss" | "metal" | "metalWorn"
  | "pearl" | "glass" | "frost" | "wood" | "cloth";

/** A vertex-coloured material with a finish. */
export function finish(f: Finish): THREE.Material {
  return material("finish:" + f, () => {
    const base = { vertexColors: true, color: 0xffffff } as const;
    let m: THREE.MeshStandardMaterial;
    switch (f) {
      case "matte": m = new THREE.MeshStandardMaterial({ ...base, roughness: 0.92 }); break;
      case "wood": m = new THREE.MeshStandardMaterial({ ...base, roughness: 0.85 }); break;
      case "cloth": m = new THREE.MeshStandardMaterial({ ...base, roughness: 0.95, side: THREE.DoubleSide }); break;
      case "satin": m = new THREE.MeshStandardMaterial({ ...base, roughness: 0.55, side: THREE.DoubleSide }); m.userData.env = 0.4; break;
      case "gloss": m = new THREE.MeshStandardMaterial({ ...base, roughness: 0.28, side: THREE.DoubleSide }); m.userData.env = 0.6; break;
      case "glaze": m = new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12 }); m.userData.env = 0.8; break;
      case "facet": m = new THREE.MeshStandardMaterial({ ...base, roughness: 0.8, flatShading: true }); break;
      case "facetGloss": m = new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.12, flatShading: true, clearcoat: 1, clearcoatRoughness: 0.05 }); m.userData.env = 1; break;
      case "metal": m = new THREE.MeshStandardMaterial({ ...base, roughness: 0.3, metalness: 0.92 }); m.userData.env = 1; break;
      case "metalWorn": m = new THREE.MeshStandardMaterial({ ...base, roughness: 0.55, metalness: 0.7 }); m.userData.env = 1; break;
      case "pearl": m = new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08, iridescence: 1, iridescenceIOR: 1.35, sheen: 0.6, sheenColor: new THREE.Color(0xfff2e0) }); m.userData.env = 1; break;
      // Glass writes depth (for the depth of field and the shadow map): its insides are drawn first.
      case "glass": m = new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.05, transparent: true, opacity: 0.62, clearcoat: 1, clearcoatRoughness: 0.02, specularIntensity: 1, depthWrite: true }); m.userData.env = 1.2; break;
      case "frost": m = new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.5, transparent: true, opacity: 0.86, sheen: 1, sheenRoughness: 0.4, sheenColor: new THREE.Color(0xffffff) }); m.userData.env = 0.6; break;
    }
    m.userData.env ??= 0;
    if (m.userData.env) m.envMapIntensity = m.userData.env;
    return m;
  });
}

/** A material that shines by itself a little (embers, amber, glowing stars). Vertex coloured. */
export function glowing(name: string, emissive: number, intensity: number, rough = 0.4): THREE.MeshStandardMaterial {
  return material("glow:" + name, () => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, emissive, emissiveIntensity: intensity });
    m.userData.env = 0.6; m.envMapIntensity = 0.6;
    return m;
  });
}

// ---------------------------------------------------------------------------------------------
// Canvas textures
// ---------------------------------------------------------------------------------------------

const texCache = new Map<string, THREE.CanvasTexture>();
/** A small texture drawn once on a canvas (cached by name). */
export function canvasTex(name: string, w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true): THREE.CanvasTexture {
  let t = texCache.get(name);
  if (t) return t;
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const c = cv.getContext("2d")!;
  draw(c, w, h);
  t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  texCache.set(name, t);
  return t;
}

/** A textured material (map, optional bump from the same or another canvas). */
export function texMat(name: string, opts: THREE.MeshPhysicalMaterialParameters & { env?: number }): THREE.MeshStandardMaterial {
  return material("tex:" + name, () => {
    const { env, ...rest } = opts;
    const m = new THREE.MeshPhysicalMaterial(rest);
    m.userData.env = env ?? 0;
    if (env) m.envMapIntensity = env;
    return m;
  });
}

/** Little grain on a canvas, so painted surfaces don't look like plastic. */
export function speckle(c: CanvasRenderingContext2D, w: number, h: number, alpha = 0.08, seed = 3): void {
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < (w * h) / 6; i++) {
    c.fillStyle = r() < 0.5 ? `rgba(0,0,0,${alpha * r()})` : `rgba(255,255,255,${alpha * r()})`;
    c.fillRect(r() * w, r() * h, 1 + r() * 1.5, 1 + r() * 1.5);
  }
}

// ---------------------------------------------------------------------------------------------
// The model builder
// ---------------------------------------------------------------------------------------------

/**
 * Collects the pieces of one model. Pieces with the same finish are merged into one mesh;
 * pieces with their own material (textured faces) stay separate meshes.
 */
export class Builder {
  private byMat = new Map<THREE.Material, G[]>();
  private extra: THREE.Object3D[] = [];

  /** Add a piece with a finish (or any material). Painted pieces keep their colours; `hex` paints it plain. */
  add(g: G, f: Finish | THREE.Material, hex?: number): this {
    norm(g);
    if (hex !== undefined) fill(g, hex);
    const m = typeof f === "string" ? finish(f) : f;
    const list = this.byMat.get(m) ?? [];
    list.push(g);
    this.byMat.set(m, list);
    return this;
  }
  /** Add a finished object as it is (a named part that animates, a sprite, ...). */
  obj(o: THREE.Object3D): this {
    this.extra.push(o);
    return this;
  }
  /** All pieces as one group. */
  done(name = "model"): THREE.Group {
    const grp = new THREE.Group();
    grp.name = name;
    for (const [m, list] of this.byMat) {
      const g = list.length === 1 ? list[0] : mergeGeometries(list, false)!;
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = !(m as THREE.MeshStandardMaterial).transparent || (m as THREE.MeshStandardMaterial).opacity > 0.7;
      mesh.receiveShadow = true;
      if ((m as THREE.MeshStandardMaterial).transparent) mesh.renderOrder = 2;
      grp.add(mesh);
    }
    for (const o of this.extra) grp.add(o);
    return grp;
  }
}

/** A mesh from one piece, for parts that move on their own. */
export function partMesh(g: G, f: Finish | THREE.Material, name: string, hex?: number): THREE.Mesh {
  norm(g);
  if (hex !== undefined) fill(g, hex);
  const m = new THREE.Mesh(g, typeof f === "string" ? finish(f) : f);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// ---------------------------------------------------------------------------------------------
// Glints (the little star of light on treasures)
// ---------------------------------------------------------------------------------------------

export function glintTexture(): THREE.CanvasTexture {
  return canvasTex("glint", 64, 64, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.15, "rgba(255,245,220,0.7)");
    g.addColorStop(0.4, "rgba(255,230,180,0.12)");
    g.addColorStop(1, "rgba(255,230,180,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    // Four thin rays.
    c.globalCompositeOperation = "lighter";
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const lg = c.createLinearGradient(w / 2 - (dx * w) / 2, h / 2 - (dy * h) / 2, w / 2 + (dx * w) / 2, h / 2 + (dy * h) / 2);
      lg.addColorStop(0, "rgba(255,255,255,0)");
      lg.addColorStop(0.5, "rgba(255,255,255,0.95)");
      lg.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = lg;
      if (dx) c.fillRect(0, h / 2 - 1.2, w, 2.4); else c.fillRect(w / 2 - 1.2, 0, 2.4, h);
    }
  });
}

/** A twinkling star sprite (the caller animates its scale). */
export function glintSprite(name = "glint", color = 0xfff1d0): THREE.Sprite {
  const m = material("glint:" + color.toString(16), () => new THREE.SpriteMaterial({
    map: glintTexture(), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
  }));
  const s = new THREE.Sprite(m as THREE.SpriteMaterial);
  s.name = name;
  s.scale.setScalar(0.016);
  s.renderOrder = 5;
  return s;
}

export function disposeKit(): void {
  for (const m of mats.values()) m.dispose();
  mats.clear();
  envMats.clear();
  for (const t of texCache.values()) t.dispose();
  texCache.clear();
}

/** UVs seen from above: x and z over a square of side `size` centred on the origin. */
export function planarUV(g: G, size: number, cx = 0, cz = 0): G {
  norm(g);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - cx) / size + 0.5, 0.5 - (p.getZ(i) - cz) / size);
  uv.needsUpdate = true;
  return g;
}

/** Bend a geometry's vertices with a function (for sagging, curling, squashing). */
export function warp(g: G, fn: (v: THREE.Vector3) => void): G {
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i), p.getY(i), p.getZ(i));
    fn(v);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}
