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

/** A mesh drawing `base` once per instance. `size`: the base geometry's radius at scale 1. */
export function kitMesh(base: THREE.BufferGeometry, inst: Instances, mat: THREE.Material, name: string): THREE.Mesh | null {
  const n = inst.count;
  base.computeBoundingSphere();
  if (!n) { base.dispose(); return null; }
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  for (const k of ["position", "normal", "color", "aMat", "aVar"]) if (base.attributes[k]) g.setAttribute(k, base.attributes[k]);
  g.setAttribute("iPos", new THREE.InstancedBufferAttribute(new Float32Array(inst.pos), 4));
  g.setAttribute("iShape", new THREE.InstancedBufferAttribute(new Float32Array(inst.shape), 4));
  g.setAttribute("iTint", new THREE.InstancedBufferAttribute(new Float32Array(inst.tint), 3));
  g.instanceCount = n;
  // Bounds of all copies, so the kit is culled when off screen.
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) box.expandByPoint(v.set(inst.pos[i * 4], inst.pos[i * 4 + 1], inst.pos[i * 4 + 2]));
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  sphere.radius += (base.boundingSphere?.radius ?? 1) * inst.maxScale + 1;
  g.boundingSphere = sphere;
  const m = new THREE.Mesh(g, mat);
  m.name = name;
  m.matrixAutoUpdate = false;
  return m;
}
