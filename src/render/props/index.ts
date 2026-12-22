// The props: models of every thing on the beach, kept in step with the simulation, and the
// hermit crab. Models are shared prototypes (see models.ts); each thing on the beach is a cheap
// clone. Animated bits are found by name: "vane" (turns downwind), "spin" (pinwheel), "swing"
// (lantern), "flame", "glint" (the twinkle on legendary finds).
import * as THREE from "three";
import type { PropSystem, RenderCtx, Thing } from "../../core/contracts";
import { type CrabShellId, type ThingKind, thingDef } from "../../core/catalog";
import { instance, clearProtos } from "./models";
import { createEnvMapper } from "./envmap";
import { disposeKit, glintSprite, rimUniforms, setEnvMap } from "./kit";
import { gardenUniforms, torchFlameMaterial } from "./garden";
import { flagUniforms } from "./flags";
import { flameMaterial, lanternGlass } from "./stakes";
import { ownPieceMaterials, sandUniforms } from "./sandPieces";
import { createCrab } from "./crab";
import { TOY } from "../../core/constants";

/** One thing's model on the beach and the bits of it that move. */
interface Live {
  thing: Thing;
  obj: THREE.Object3D;
  /** Holds the model; tilt and bobbing go here so the model can keep its own transforms. */
  holder: THREE.Group;
  vane: THREE.Object3D | null;
  spin: THREE.Object3D | null;
  swing: THREE.Object3D | null;
  flame: THREE.Object3D | null;
  glint: THREE.Sprite | null;
  glintBase: number;
  integrity: { value: number } | null;
  lantern: boolean;
  torch: boolean;
  sway: boolean;
  seed: number;
  /** For buried treasures: when the next faint glint shows. */
  nextGlint: number;
  seen: boolean;
  /** Seconds since a player put it there (it drops in and settles with a little bounce); done: -1. */
  pop: number;
  /** The lean as shown: it follows the thing's own on a spring, so what topples lands and rocks. */
  lean: number;
  leanV: number;
}

/** How long a placed thing takes to drop in and settle (s), and when it touches the sand. */
const POP = 0.6, LAND = 0.1;

const UP = new THREE.Vector3(0, 1, 0);

export function createProps(ctx: RenderCtx): PropSystem {
  const group = new THREE.Group();
  group.name = "props";
  const live = new Map<number, Live>();
  const envMapper = createEnvMapper(ctx.gl);
  const crab = createCrab(ctx);
  group.add(crab.group);
  let time = 0;

  // Lantern lights: a few real lights shared by the lanterns nearest the camera, only at night.
  const maxLights = ctx.env.quality === "high" ? 3 : ctx.env.quality === "medium" ? 2 : 0;
  const lights: THREE.PointLight[] = [];
  function ensureLights() {
    if (lights.length || !maxLights) return;
    for (let i = 0; i < maxLights; i++) {
      const l = new THREE.PointLight(0xffb35a, 0, 2.2 * TOY, 2);
      l.castShadow = false;
      lights.push(l);
      // In the scene, not in the props' group: the renderer looks for lights there.
      ctx.scene.add(l);
    }
  }

  // Faint glints over buried treasures: a small pool of sprites.
  const buriedGlints: { s: THREE.Sprite; t: number; on: boolean }[] = [];
  for (let i = 0; i < 6; i++) {
    const s = glintSprite("buriedGlint", 0xfff4dc);
    s.visible = false;
    group.add(s);
    buriedGlints.push({ s, t: 0, on: false });
  }

  /** Things a player has just put down: they drop in (see POP). */
  const fresh = new Set<number>();
  const calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const offPlace = ctx.bus.on("game:place", (e) => { if (calm) return; const L = live.get(e.id); if (L) L.pop = 0; else fresh.add(e.id); });

  function make(t: Thing): Live {
    const obj = instance(t.kind, t.variant);
    const holder = new THREE.Group();
    holder.name = "thing:" + t.id;
    holder.userData.thingId = t.id;
    holder.add(obj);
    const find = (n: string) => obj.getObjectByName(n) ?? null;
    const glint = find("glint") as THREE.Sprite | null;
    const L: Live = {
      thing: t, obj, holder,
      vane: find("vane"), spin: find("spin"), swing: find("swing"), flame: find("flame"),
      glint, glintBase: obj.userData.legendary ? 1 : (obj.userData.glint ?? 0),
      integrity: obj.userData.piece ? ownPieceMaterials(obj, t.kind, t.id * 7 + 3) : null,
      lantern: !!obj.userData.lantern, torch: !!obj.userData.torch, sway: !!obj.userData.sway,
      seed: (t.id * 0.6180339) % 1,
      nextGlint: time + 1 + Math.random() * 5,
      seen: true, pop: fresh.delete(t.id) ? 0 : -1, lean: -1, leanV: 0,
    };
    group.add(holder);
    return L;
  }

  function drop(L: Live) {
    group.remove(L.holder);
    if (L.integrity) {
      // Pieces own their materials.
      L.obj.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) { (m.material as THREE.Material).dispose(); m.customDepthMaterial?.dispose(); }
      });
    }
  }

  const qYaw = new THREE.Quaternion(), qTilt = new THREE.Quaternion(), axis = new THREE.Vector3();

  function place(L: Live, dt: number) {
    const t = L.thing;
    const def = thingDef(t.kind);
    const h = L.holder;
    let y = t.y;
    let tilt = t.tilt;
    let tiltDir = t.tiltDir;
    let yaw = t.rot;
    if (t.state === "fallen" && def.cls === "stake") tilt = Math.max(tilt, 1);
    if (t.state === "floating") {
      // Bob and roll on the little waves, turning slowly with the water.
      const ph = time * 1.7 + L.seed * 20;
      y += (0.006 + Math.sin(ph) * 0.006) * TOY;
      tilt = Math.max(tilt, 0.05 + 0.04 * Math.sin(ph * 0.8));
      tiltDir += Math.sin(ph * 0.3) * 2;
      yaw += Math.sin(time * 0.21 + L.seed * 9) * 0.6;
    }
    if (t.state === "fallen" && def.cls === "piece") y -= 0.03 * TOY * (1 - t.integrity);
    if (t.state === "floating" || L.lean < 0) { L.lean = tilt; L.leanV = 0; }
    else if (Math.abs(tilt - L.lean) > 1e-3 || Math.abs(L.leanV) > 1e-3) {
      for (let left = Math.min(dt, 0.1); left > 0; left -= 0.01) { const s = Math.min(left, 0.01); L.leanV += ((tilt - L.lean) * 190 - L.leanV * 15) * s; L.lean += L.leanV * s; }
      if (L.lean < 0) { L.lean = 0; L.leanV = 0; }
      tilt = L.lean;
    }
    // Lying down: lift it so it rests on its side, not half in the sand.
    if (tilt > 0.6 && def.cls === "stake") y += 0.012 * TOY * t.scale;
    h.position.set(t.x, y, t.z);
    qYaw.setFromAxisAngle(UP, yaw);
    if (tilt > 0.001) {
      // Lean towards tiltDir (0 points to +z, the sea).
      axis.set(Math.cos(tiltDir), 0, -Math.sin(tiltDir));
      qTilt.setFromAxisAngle(axis, tilt * Math.PI * 0.5);
      h.quaternion.copy(qTilt).multiply(qYaw);
    } else {
      h.quaternion.copy(qYaw);
    }
    h.scale.setScalar(t.scale);
    if (L.pop >= 0) {
      // Drops from a hand's height, lands, squashes a little and stands up again.
      L.pop += dt;
      if (L.pop >= POP) L.pop = -1;
      else if (L.pop < LAND) { const u = 1 - L.pop / LAND; h.position.y += u * u * 0.16 * TOY; h.scale.multiplyScalar(1 - 0.3 * u); }
      else {
        const u = (L.pop - LAND) / (POP - LAND), sq = Math.sin(u * Math.PI * 3.2) * Math.exp(-u * 4.2) * 0.26;
        h.scale.set(t.scale * (1 + sq * 0.6), t.scale * (1 - sq), t.scale * (1 + sq * 0.6));
      }
    }
  }

  function animate(L: Live, dt: number) {
    const env = ctx.env;
    const lit = litness;
    const wind = Math.hypot(env.windX, env.windZ);
    const windYaw = Math.atan2(env.windX, env.windZ);
    const t = L.thing;
    if (L.vane) {
      // Turn the cloth or the pinwheel to the wind (in the thing's own frame), with a little lag.
      const isFlag = t.kind === "flag";
      const want = (isFlag ? windYaw - Math.PI / 2 : windYaw + Math.PI) - t.rot;
      let d = want - L.vane.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      L.vane.rotation.y += d * Math.min(1, dt * 2) + Math.sin(time * 1.3 + L.seed * 30) * 0.002 * wind;
    }
    if (L.spin) L.spin.rotation.z -= dt * (1.5 + wind * 3.2) * (t.state === "ok" ? 1 : 0.2);
    if (L.swing) {
      L.swing.rotation.z = Math.sin(time * 1.9 + L.seed * 10) * 0.04 * (0.4 + wind * 0.15);
      L.swing.rotation.x = Math.sin(time * 1.4 + L.seed * 7) * 0.03 * (0.4 + wind * 0.15);
    }
    if (L.flame) {
      const f = 0.85 + 0.15 * Math.sin(time * 17 + L.seed * 50) + 0.08 * Math.sin(time * 31 + L.seed * 9);
      const on = lit > 0.08 && t.state === "ok";
      L.flame.visible = on;
      if (on) {
        const k = 0.55 + 0.45 * Math.min(1, lit * 1.6);
        if (L.torch) {
          // A torch flame leans away from the wind and licks about.
          L.flame.scale.set(k * (1 + 0.08 * Math.sin(time * 23 + L.seed * 7)), k * f, k);
          const lean = Math.min(0.6, wind * 0.07);
          const wl = windYaw - t.rot;
          L.flame.rotation.set(Math.cos(wl) * lean + Math.sin(time * 9 + L.seed) * 0.06, 0, -Math.sin(wl) * lean + Math.sin(time * 7.3 + L.seed * 3) * 0.06);
        } else {
          L.flame.scale.set(1, f, 1);
        }
      }
    }
    if (L.sway) {
      L.obj.rotation.z = Math.sin(time * 1.1 + L.seed * 4) * 0.015 * (0.5 + wind * 0.2);
    }
    if (L.glint) {
      // A twinkle every few seconds: legendary finds glint more often.
      const ph = (time * (0.22 + L.glintBase * 0.12) + L.seed * 7) % 1;
      const k = ph < 0.14 ? Math.sin((ph / 0.14) * Math.PI) : 0;
      // A small, brief twinkle: it should hint, not hide the find.
      const s = 0.03 * k * (L.glintBase || 0.5);
      L.glint.scale.set(s, s, 1);
      L.glint.material.rotation = time * 0.5;
      L.glint.visible = s > 0.002;
    }
    if (L.integrity) {
      L.integrity.value = t.integrity;
      // Soaked up to the waterline where its feet stand in water.
      const wy = L.obj.userData.waterY as { value: number } | undefined;
      if (wy) {
        const w = ctx.sim.waterAt(t.x, t.z);
        wy.value = w > 0.003 ? ctx.sim.groundAt(t.x, t.z) + w : -10;
      }
    }
  }

  /** Faint glints at the sand over buried treasures, now and then. */
  function buried(L: Live) {
    const t = L.thing;
    if (time < L.nextGlint) return;
    L.nextGlint = time + 4 + Math.random() * 7;
    if (ctx.sim.waterAt(t.x, t.z) > 0.01) return;
    const free = buriedGlints.find((g) => !g.on);
    if (!free) return;
    free.on = true;
    free.t = 0;
    free.s.position.set(t.x + (Math.random() - 0.5) * 0.04 * TOY, ctx.sim.groundAt(t.x, t.z) + 0.012 * TOY, t.z + (Math.random() - 0.5) * 0.04 * TOY);
  }

  function updateLights() {
    const night = litness;
    lanternGlass().emissiveIntensity = 0.2 + night * 5;
    flameMaterial().color.setRGB(4.2, 2.6 + 0.4 * Math.sin(time * 13), 0.9);
    torchFlameMaterial(false).color.setRGB(3.6, 1.3 + 0.25 * Math.sin(time * 11.3), 0.25);
    if (!maxLights) return;
    if (night < 0.12 && !lights.length) return;
    ensureLights();
    // The lanterns closest to the camera get the real lights.
    const cam = ctx.camera.position;
    const lit: Live[] = [];
    for (const L of live.values()) if (L.lantern && L.holder.visible && L.thing.state === "ok") lit.push(L);
    lit.sort((a, b) => a.holder.position.distanceToSquared(cam) - b.holder.position.distanceToSquared(cam));
    lights.forEach((l, i) => {
      const L = lit[i];
      if (!L || night < 0.12) { l.intensity = 0; return; }
      const flame = L.flame ?? L.holder;
      flame.getWorldPosition(l.position);
      l.intensity = night * (L.torch ? 0.9 : 0.8) * TOY * TOY * (0.9 + 0.1 * Math.sin(time * 15 + i));
    });
  }

  /** 0 in daylight .. 1 at night: when flames burn. Also lit when the sun is low. */
  let litness = 0;

  function update(dt: number) {
    time += dt;
    const env = ctx.env;
    litness = Math.max(env.night, Math.min(1, Math.max(0, (0.16 - env.sunDir.y) / 0.14)));
    gardenUniforms.uGTime.value = time;
    gardenUniforms.uGWind.value.set(env.windX, env.windZ);
    // Sky light on every prop's edge, and a little fill so nothing goes black at night.
    rimUniforms.uRimColor.value.copy(env.skyColor).multiplyScalar(0.55 + env.night * 0.9);
    rimUniforms.uFillColor.value.copy(env.skyColor).multiplyScalar(0.04 + env.night * 0.22);
    flagUniforms.uTime.value = time;
    flagUniforms.uWind.value = Math.hypot(env.windX, env.windZ);
    sandUniforms.uSandDry.value.copy(env.sandDry);
    sandUniforms.uSandWet.value.copy(env.sandWet);
    if (envMapper.update(env)) setEnvMap(envMapper.texture);

    // Follow the simulation's things.
    for (const L of live.values()) L.seen = false;
    for (const t of ctx.sim.things) {
      if (t.state === "gone") continue;
      let L = live.get(t.id);
      if (!L || L.thing !== t || L.thing.kind !== t.kind) {
        if (L) drop(L);
        L = make(t);
        live.set(t.id, L);
      }
      L.seen = true;
      const vis = t.state !== "buried";
      L.holder.visible = vis;
      if (vis) {
        place(L, dt);
        animate(L, dt);
      } else if (thingDef(t.kind).treasure || t.kind === "bottle") {
        buried(L);
      }
    }
    for (const [id, L] of live) if (!L.seen) { drop(L); live.delete(id); }

    for (const g of buriedGlints) {
      if (!g.on) continue;
      g.t += dt;
      const k = Math.sin(Math.min(1, g.t / 0.9) * Math.PI);
      const s = 0.05 * TOY * k * k;
      g.s.scale.set(s, s, 1);
      g.s.visible = true;
      if (g.t > 0.9) { g.on = false; g.s.visible = false; }
    }
    updateLights();
    crab.update(dt);
  }

  // Picking: a sphere round each thing, a bit bigger than the thing so fingers can hit it.
  const centre = new THREE.Vector3(), hitP = new THREE.Vector3();
  function pick(ray: THREE.Ray): number | null {
    let best: number | null = null, bestT = Infinity;
    for (const L of live.values()) {
      const t = L.thing;
      if (t.state === "buried" || t.state === "gone" || !L.holder.visible) continue;
      const def = thingDef(t.kind);
      const lying = t.tilt > 0.5 || t.state === "fallen";
      const h = lying ? Math.min(def.height, 0.08 * TOY) : def.height;
      const r = (Math.max(def.radius, h * 0.5) + 0.05 * TOY) * t.scale;
      centre.set(t.x, t.y + h * 0.5 * t.scale, t.z);
      if (lying && def.cls === "stake") {
        // A fallen stake lies along its lean direction.
        centre.x += Math.sin(t.tiltDir) * def.height * 0.4 * t.scale;
        centre.z += Math.cos(t.tiltDir) * def.height * 0.4 * t.scale;
      }
      if (ray.distanceSqToPoint(centre) > r * r) continue;
      const hit = ray.intersectSphere(new THREE.Sphere(centre, r), hitP);
      const d = hit ? hit.distanceTo(ray.origin) : ray.origin.distanceTo(centre);
      if (d < bestT) { bestT = d; best = t.id; }
    }
    return best;
  }

  // Ghosts: the same model in see-through materials.
  const ghostMats = new Map<THREE.Material, THREE.Material>();
  function ghostOf(m: THREE.Material): THREE.Material {
    let g = ghostMats.get(m);
    if (!g) {
      g = m.clone();
      g.transparent = true;
      g.opacity = 0.45 * ((m as THREE.MeshStandardMaterial).transparent ? (m as THREE.MeshStandardMaterial).opacity : 1);
      g.depthWrite = false;
      if ((g as THREE.MeshStandardMaterial).emissive) {
        (g as THREE.MeshStandardMaterial).emissive.add(new THREE.Color(0.08, 0.08, 0.06));
      }
      ghostMats.set(m, g);
    }
    return g;
  }

  return {
    group,
    update,
    build(kind: ThingKind, variant: number) {
      const o = instance(kind, variant);
      if (o.userData.piece) ownPieceMaterials(o, kind, 1);
      // Icons show torches and lanterns unlit, the way they come out of the shop.
      o.traverse((c) => { if (c.name === "flame") c.visible = false; });
      return o;
    },
    ghost(kind: ThingKind, variant: number) {
      const o = instance(kind, variant);
      o.traverse((c) => {
        const m = c as THREE.Mesh;
        if (m.isMesh) {
          m.material = Array.isArray(m.material) ? m.material.map(ghostOf) : ghostOf(m.material);
          m.castShadow = false;
          m.receiveShadow = false;
          m.renderOrder = 3;
        }
        if ((c as THREE.Sprite).isSprite) c.visible = false;
      });
      o.userData.ghost = true;
      return o;
    },
    pick,
    setCrab(on: boolean, shell: CrabShellId) {
      crab.set(on, shell);
    },
    crabPosition() {
      return crab.position();
    },
    dispose() {
      for (const L of live.values()) drop(L);
      live.clear();
      for (const l of lights) { ctx.scene.remove(l); l.dispose(); }
      lights.length = 0;
      offPlace();
      crab.dispose();
      envMapper.dispose();
      for (const g of ghostMats.values()) g.dispose();
      ghostMats.clear();
      clearProtos();
      disposeKit();
      group.clear();
    },
  };
}
