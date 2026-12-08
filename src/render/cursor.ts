// What follows the pointer over the sand: a soft ring draped on the sand (drawn by the sand
// shader itself, so it hugs every bump), a ghost of the mold or of the thing about to be placed.
import * as THREE from "three";
import { thingDef } from "../core/catalog";
import type { CursorSpec, MoldShape, PropSystem, Sim } from "../core/contracts";
import { getMoldShape } from "../sim";
import type { Shared } from "./uniforms";

/** A mold's shape as a mesh (heights over a square), y up from 0, centred. Dents are shown raised. */
export function moldGeometry(shape: MoldShape): THREE.BufferGeometry {
  const { res, size, heights } = shape;
  const pos = new Float32Array(res * res * 3);
  for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
    const k = j * res + i;
    pos[k * 3] = (i / (res - 1) - 0.5) * size;
    pos[k * 3 + 1] = Math.abs(heights[k]);
    pos[k * 3 + 2] = (j / (res - 1) - 0.5) * size;
  }
  const idx: number[] = [];
  for (let j = 0; j < res - 1; j++) for (let i = 0; i < res - 1; i++) {
    const a = j * res + i, b = a + 1, c = a + res, d = c + 1;
    if (heights[a] === 0 && heights[b] === 0 && heights[c] === 0 && heights[d] === 0) continue;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export interface Cursor {
  set(spec: CursorSpec): void;
  /** at: where the pointer is on the sand (null: nowhere); show: allowed to be seen now. */
  update(dt: number, at: THREE.Vector3 | null, show: boolean): void;
  /** Hide everything at once (for captures). */
  hideNow(): () => void;
  dispose(): void;
}

export function createCursor(scene: THREE.Scene, u: Shared, sim: Sim, props: () => PropSystem | null): Cursor {
  let spec: CursorSpec = { kind: "none" };
  let alpha = 0;
  const molds = new Map<string, THREE.BufferGeometry | null>();
  const ghostMat = new THREE.MeshStandardMaterial({
    color: 0xfff3dc, roughness: 0.7, transparent: true, opacity: 0.5, depthWrite: false, emissive: 0x6a5a40, emissiveIntensity: 0.25,
  });
  const moldMesh = new THREE.Mesh(new THREE.BufferGeometry(), ghostMat);
  moldMesh.name = "cursor-mold";
  moldMesh.visible = false;
  moldMesh.renderOrder = 5;
  scene.add(moldMesh);
  let thing: THREE.Object3D | null = null;
  let thingKey = "";
  const okCol = new THREE.Color(1.0, 0.96, 0.88), badCol = new THREE.Color(1.0, 0.32, 0.26);
  let ringR = 0;

  function moldGeo(id: string): THREE.BufferGeometry | null {
    if (!molds.has(id)) {
      let g: THREE.BufferGeometry | null = null;
      try { g = moldGeometry(getMoldShape(id as never)); } catch { g = null; }
      molds.set(id, g);
    }
    return molds.get(id)!;
  }

  return {
    set(s) {
      spec = { ...s };
      // Mold ghost.
      if (s.kind === "mold" && s.mold) {
        const g = moldGeo(s.mold);
        if (g) moldMesh.geometry = g;
        moldMesh.userData.has = !!g;
      } else moldMesh.userData.has = false;
      // Thing ghost.
      const key = s.kind === "thing" && s.thing ? `${s.thing}:${s.variant ?? 0}` : "";
      if (key !== thingKey) {
        if (thing) { scene.remove(thing); thing = null; }
        thingKey = key;
        const p = props();
        if (key && p) {
          try { thing = p.ghost(s.thing!, s.variant ?? 0); thing.name = "cursor-thing"; scene.add(thing); } catch { thing = null; }
        }
      }
      // The ring's radius.
      ringR = 0;
      if (s.kind === "brush") ringR = s.radius ?? 0.1;
      else if (s.kind === "mold" && s.mold) { try { ringR = sim.moldInfo(s.mold, s.scale ?? 1).radius; } catch { ringR = 0.25 * (s.scale ?? 1); } }
      else if (s.kind === "thing" && s.thing) ringR = Math.max(0.05, thingDef(s.thing).radius * (s.scale ?? 1));
      const bad = s.ok === false;
      u.uCursorColor.value.copy(bad ? badCol : okCol);
      ghostMat.color.set(bad ? 0xff6a5a : 0xfff3dc);
      ghostMat.emissive.set(bad ? 0x802018 : 0x6a5a40);
    },
    update(dt, at, show) {
      const want = show && at && spec.kind !== "none" ? 1 : 0;
      alpha += (want - alpha) * (1 - Math.exp(-dt * 14));
      if (want === 0 && alpha < 0.02) alpha = 0;
      if (at) u.uCursor.value.set(at.x, at.z, ringR, alpha * (spec.kind === "brush" ? 1 : 0.6));
      else u.uCursor.value.w = alpha * (spec.kind === "brush" ? 1 : 0.6);
      const rot = spec.rot ?? 0, sc = spec.scale ?? 1;
      const vis = !!at && show && alpha > 0.05;
      moldMesh.visible = vis && spec.kind === "mold" && moldMesh.userData.has === true;
      if (moldMesh.visible && at) {
        moldMesh.position.set(at.x, sim.groundAt(at.x, at.z) + 0.004, at.z);
        moldMesh.rotation.set(0, rot, 0);
        moldMesh.scale.setScalar(sc);
        ghostMat.opacity = 0.45 * alpha;
      }
      if (thing) {
        thing.visible = vis && spec.kind === "thing";
        if (thing.visible && at) {
          thing.position.set(at.x, sim.groundAt(at.x, at.z), at.z);
          thing.rotation.set(0, rot, 0);
          thing.scale.setScalar(sc);
        }
      }
    },
    hideNow() {
      const w = u.uCursor.value.w, mv = moldMesh.visible, tv = thing?.visible ?? false;
      u.uCursor.value.w = 0; moldMesh.visible = false; if (thing) thing.visible = false;
      return () => { u.uCursor.value.w = w; moldMesh.visible = mv; if (thing) thing.visible = tv; };
    },
    dispose() {
      scene.remove(moldMesh);
      if (thing) scene.remove(thing);
      for (const g of molds.values()) g?.dispose();
      ghostMat.dispose();
    },
  };
}
