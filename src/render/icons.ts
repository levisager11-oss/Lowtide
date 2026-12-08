// Small transparent pictures of things and molds for the interface, rendered once and cached,
// and full-size captures of the beach. Both draw offscreen and read the pixels back.
import * as THREE from "three";
import type { MoldId, ThingKind } from "../core/catalog";
import type { PropSystem } from "../core/contracts";
import { getMoldShape } from "../sim";
import { moldGeometry } from "./cursor";
import { createPost, type Post } from "./post";

/** Read an 8-bit render target into a canvas (flipped the right way up). */
export function targetToCanvas(gl: THREE.WebGLRenderer, rt: THREE.WebGLRenderTarget): HTMLCanvasElement {
  const w = rt.width, h = rt.height;
  const buf = new Uint8Array(w * h * 4);
  gl.readRenderTargetPixels(rt, 0, 0, w, h, buf);
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) img.data.set(buf.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
  ctx.putImageData(img, 0, 0);
  return c;
}

export interface Icons {
  thing(kind: ThingKind, variant: number, size: number): Promise<string>;
  mold(mold: MoldId, size: number, sand: THREE.Color): Promise<string>;
  offPost(): Post;
  dispose(): void;
}

export function createIcons(gl: THREE.WebGLRenderer, props: () => PropSystem | null): Icons {
  const cache = new Map<string, Promise<string>>();
  let post: Post | null = null;
  const offPost = () => (post ??= createPost(gl));

  const scene = new THREE.Scene();
  const key = new THREE.DirectionalLight(0xfff0dc, Math.PI * 2.2);
  key.position.set(-2, 3, 2.5);
  const rim = new THREE.DirectionalLight(0xbfd8ff, Math.PI * 0.8);
  rim.position.set(2, 1.5, -2);
  scene.add(key, rim, new THREE.HemisphereLight(0xdfe9f5, 0x8a7458, Math.PI * 0.55));
  const cam = new THREE.PerspectiveCamera(26, 1, 0.01, 100);

  function shoot(obj: THREE.Object3D, size: number): string {
    scene.add(obj);
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const r = Math.max(sphere.radius, 0.01);
    const d = r / Math.sin((cam.fov * Math.PI) / 360) * 1.05;
    const dir = new THREE.Vector3(0.55, 0.62, 1).normalize();
    cam.position.copy(sphere.center).addScaledVector(dir, d);
    cam.near = d / 50; cam.far = d * 4;
    cam.lookAt(sphere.center);
    cam.updateProjectionMatrix();
    const px = size * 2;
    const rt = new THREE.WebGLRenderTarget(px, px, { type: THREE.UnsignedByteType });
    const p = offPost();
    p.setSize(px, px);
    p.render(scene, cam, rt, { bloom: 0, vignette: 0, exposure: 1, straightAlpha: true, clearAlpha: 0 });
    const c = targetToCanvas(gl, rt);
    rt.dispose();
    scene.remove(obj);
    // Downscale for smooth edges.
    const out = document.createElement("canvas");
    out.width = out.height = size;
    const ctx = out.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(c, 0, 0, size, size);
    return out.toDataURL("image/png");
  }

  return {
    offPost,
    thing(kind, variant, size) {
      const k = `t:${kind}:${variant}:${size}`;
      let pr = cache.get(k);
      if (!pr) {
        pr = new Promise<string>((resolve, reject) => {
          const p = props();
          if (!p) { reject(new Error("render: no props")); return; }
          try {
            const obj = p.build(kind, variant);
            resolve(shoot(obj, size));
          } catch (e) { reject(e); }
        });
        pr.catch(() => cache.delete(k));
        cache.set(k, pr);
      }
      return pr;
    },
    mold(mold, size, sand) {
      const k = `m:${mold}:${size}`;
      let pr = cache.get(k);
      if (!pr) {
        pr = new Promise<string>((resolve, reject) => {
          try {
            const g = moldGeometry(getMoldShape(mold));
            const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: sand, roughness: 0.95 }));
            const url = shoot(m, size);
            g.dispose(); (m.material as THREE.Material).dispose();
            resolve(url);
          } catch (e) { reject(e); }
        });
        pr.catch(() => cache.delete(k));
        cache.set(k, pr);
      }
      return pr;
    },
    dispose() { post?.dispose(); cache.clear(); },
  };
}
