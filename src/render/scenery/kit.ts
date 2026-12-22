// Instanced kits: one small base geometry (possibly several variants, see Geo.variant) drawn many
// times in one call, each copy placed, turned, scaled and tinted (see shaders/lit.ts).
import * as THREE from "three";
import type { RGB } from "./geo";

export class Instances {
  pos: number[] = [];
  shape: number[] = [];
  tint: number[] = [];
  private r = 0;
  get count(): number { return this.pos.length / 4; }
  /** x, y, z, yaw; width and height scale; sway phase; variant; tint. */
  push(x: number, y: number, z: number, yaw: number, sw: number, sh: number, phase: number, variant: number, tint: RGB): void {
    this.pos.push(x, y, z, yaw);
    this.shape.push(sw, sh, phase, variant);
    this.tint.push(tint[0], tint[1], tint[2]);
    this.r = Math.max(this.r, sw, sh);
  }
  /** Keep only every n-th (thinning for lower quality), deterministic. */
  thin(keep: (i: number) => boolean): void {
    const p: number[] = [], s: number[] = [], t: number[] = [];
    for (let i = 0; i < this.count; i++) {
      if (!keep(i)) continue;
      p.push(...this.pos.slice(i * 4, i * 4 + 4)); s.push(...this.shape.slice(i * 4, i * 4 + 4)); t.push(...this.tint.slice(i * 3, i * 3 + 3));
    }
    this.pos = p; this.shape = s; this.tint = t;
  }
  get maxScale(): number { return this.r; }
}

/**
 * Meshes drawing `base` once per instance. A base with several variants (see Geo.variant) is drawn
 * as one mesh per variant, each with only its own triangles and its own instances: drawn as one
 * mesh, every instance would run every variant's vertices and throw away all but its own.
 */
export function kitMeshes(base: THREE.BufferGeometry, inst: Instances, mat: THREE.Material, name: string): THREE.Mesh[] {
  const n = inst.count;
  if (!n) { base.dispose(); return []; }
  base.computeBoundingSphere();
  const ranges = variantRanges(base);
  if (!ranges || ranges.size < 2) {
    const m = kitPart(base, inst.pos, inst.shape, inst.tint, mat, name, inst.maxScale, 0, base.index ? base.index.count : Infinity);
    return [m];
  }
  const out: THREE.Mesh[] = [];
  for (const [v, [start, end]] of ranges) {
    const p: number[] = [], s: number[] = [], t: number[] = [];
    let r = 0;
    for (let i = 0; i < n; i++) {
      if (Math.round(inst.shape[i * 4 + 3]) !== v) continue;
      for (let k = 0; k < 4; k++) { p.push(inst.pos[i * 4 + k]); s.push(inst.shape[i * 4 + k]); }
      for (let k = 0; k < 3; k++) t.push(inst.tint[i * 3 + k]);
      r = Math.max(r, inst.shape[i * 4], inst.shape[i * 4 + 1]);
    }
    if (p.length) out.push(kitPart(base, p, s, t, mat, `${name}-${v}`, r, start, end - start));
  }
  return out;
}

/** The index range of each variant in a kit's base geometry (null if they are not contiguous). */
function variantRanges(base: THREE.BufferGeometry): Map<number, [number, number]> | null {
  const idx = base.index, vr = base.attributes.aVar;
  if (!idx || !vr) return null;
  const ranges = new Map<number, [number, number]>();
  let cur = -1;
  for (let i = 0; i < idx.count; i += 3) {
    const v = Math.round(vr.getX(idx.getX(i)));
    if (v !== cur) {
      if (ranges.has(v)) return null;
      ranges.set(v, [i, i + 3]);
      cur = v;
    } else ranges.get(v)![1] = i + 3;
  }
  return ranges;
}

function kitPart(base: THREE.BufferGeometry, pos: number[], shape: number[], tint: number[], mat: THREE.Material, name: string, maxScale: number, start: number, count: number): THREE.Mesh {
  const n = pos.length / 4;
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  for (const k of ["position", "normal", "color", "aMat", "aSurf", "aVar"]) if (base.attributes[k]) g.setAttribute(k, base.attributes[k]);
  g.setAttribute("iPos", new THREE.InstancedBufferAttribute(new Float32Array(pos), 4));
  g.setAttribute("iShape", new THREE.InstancedBufferAttribute(new Float32Array(shape), 4));
  g.setAttribute("iTint", new THREE.InstancedBufferAttribute(new Float32Array(tint), 3));
  g.instanceCount = n;
  g.setDrawRange(start, count);
  // Bounds of all copies, so the kit is culled when off screen.
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) box.expandByPoint(v.set(pos[i * 4], pos[i * 4 + 1], pos[i * 4 + 2]));
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  sphere.radius += (base.boundingSphere?.radius ?? 1) * maxScale + 1;
  g.boundingSphere = sphere;
  const m = new THREE.Mesh(g, mat);
  m.name = name;
  m.matrixAutoUpdate = false;
  return m;
}
