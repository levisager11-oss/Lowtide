// Everything around the plot that isn't sand or sea: a dune garden of grasses and flowers,
// trees, rocks, a reef in the shallows, woodwork with torches, small life, the lifeguard hut and
// the far headlands. The dressing per beach lives in scenery/ (beaches.ts says what, dress.ts
// where); this file turns it into meshes, keeps the lights burning and the smoke rising.
import * as THREE from "three";
import { HALF } from "../core/constants";
import { beachProfile } from "../core/beachProfile";
import type { BeachId } from "../core/catalog";
import { rng } from "../core/noise";
import type { Look } from "./looks";
import type { Shared } from "./uniforms";
import { createHut, type Hut } from "./hut";
import { sceneryLights, type GlowLight } from "./lights";
import { createSceneryMaterials } from "./scenery/materials";
import { kitMeshes } from "./scenery/kit";
import { dressBeach, type LampOut } from "./scenery/dress";
import { lifeGeometry } from "./scenery/life";
import { DRESSINGS } from "./scenery/beaches";

// Smoke from the volcano: soft puffs on camera-facing quads.
const smokeVertex = /* glsl */ `
attribute vec4 iPuff;
varying vec2 vUv;
varying float vAge;
uniform float uTime;
uniform vec2 uWind;
void main() {
  vUv = uv;
  float age = fract(iPuff.w + uTime * 0.012);
  vAge = age;
  vec3 c = iPuff.xyz + vec3(uWind.x, 0.0, uWind.y) * age * 60.0 + vec3(0.0, age * 260.0, 0.0);
  float size = 40.0 + age * 160.0;
  vec4 mv = viewMatrix * modelMatrix * vec4(c, 1.0);
  mv.xy += position.xy * size;
  gl_Position = projectionMatrix * mv;
}
`;
const smokeFragment = /* glsl */ `
varying vec2 vUv;
varying float vAge;
uniform vec3 uColor;
uniform vec3 uLit;
void main() {
  vec2 d = vUv - 0.5;
  float r = length(d);
  float a = smoothstep(0.5, 0.1, r) * (1.0 - vAge) * smoothstep(0.0, 0.1, vAge) * 0.5;
  vec3 col = mix(uColor, uLit, smoothstep(0.3, -0.3, d.y));
  gl_FragColor = vec4(col * a, a);
  #include <colorspace_fragment>
}
`;

export interface World {
  group: THREE.Group;
  /** Things whose shadows fall on the plot (the hut, nearby trees, rocks and woodwork). */
  casters: THREE.Object3D[];
  hut: Hut;
  build(beach: BeachId, look: Look, q: number): void;
  update(t: number, windX: number, windZ: number, light: { sun: THREE.Color; horizon: THREE.Color; night: number }): void;
  dispose(): void;
}

/** The hut's place: at the back of the beach, behind the plot's left corner, square to the beach
 *  and looking out to sea (its ramp runs down beside the plot, never onto it). From the title's
 *  view across the castle from the water's edge it stands right behind the castle. */
const HUT = { x: -HALF - 4.3, z: -HALF - 3.9, yaw: 0 };

export function createWorld(u: Shared): World {
  const group = new THREE.Group();
  group.name = "lowtide-world";
  const mats = createSceneryMaterials(u);
  const lavaMat = new THREE.ShaderMaterial({ vertexShader: mats.glow.vertexShader, fragmentShader: mats.glow.fragmentShader, defines: { ...mats.glow.defines }, uniforms: { ...mats.glow.uniforms, uEmissive: { value: 2.2 } }, side: THREE.DoubleSide });
  const smokeU = { uTime: u.uTime, uWind: u.uWind, uColor: { value: new THREE.Color(0x4a4040) }, uLit: { value: new THREE.Color(0xa08070) } };
  const smokeMat = new THREE.ShaderMaterial({
    vertexShader: smokeVertex, fragmentShader: smokeFragment, uniforms: smokeU, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const glowTex = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const x = c.getContext("2d")!;
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.25, "rgba(255,255,255,0.45)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const spriteMat = (color: number) => new THREE.SpriteMaterial({ color, map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uK: { value: 0 } },
    vertexShader: `varying float vX; void main(){ vX = position.x; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
    fragmentShader: `varying float vX; uniform float uK; void main(){ float a = uK * smoothstep(260.0, 0.0, vX) * 0.12; gl_FragColor = vec4(vec3(1.0,0.92,0.75)*a, a);} `,
  });
  const lifeGeo = lifeGeometry();

  const hut = createHut(u, mats);
  const dyn = new THREE.Group();
  group.add(hut.group, dyn);
  const casters: THREE.Object3D[] = [hut.group];
  let lamps: LampOut[] = [];
  let lights: GlowLight[] = [];
  let beaconSprite: THREE.Sprite | null = null, beam: THREE.Mesh | null = null, craterSprite: THREE.Sprite | null = null;
  let lampSprites: THREE.Sprite[] = [];
  let builtKey = "";

  function clear(): void {
    for (const o of [...dyn.children]) {
      dyn.remove(o);
      o.traverse((m) => {
        const mesh = m as THREE.Mesh;
        if (mesh.geometry && mesh.geometry !== lifeGeo) {
          // kits share attributes with their base geometry: dispose the instanced copy (it owns them all)
          mesh.geometry.dispose();
        }
        if ((m as THREE.Sprite).isSprite) ((m as THREE.Sprite).material as THREE.Material).dispose();
      });
    }
    casters.length = 1;
    lamps = []; lights = []; lampSprites = [];
    beaconSprite = null; beam = null; craterSprite = null;
    sceneryLights.length = 0;
  }

  function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, name: string): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.matrixAutoUpdate = false;
    dyn.add(m);
    return m;
  }

  return {
    group, casters, hut,
    build(beach, look, q) {
      // The scenery depends on the beach and the level only: built again only when one changes.
      const key = beach + ":" + q;
      if (key === builtKey) return;
      builtKey = key;
      clear();
      mats.setQuality(q);
      hut.setQuality(q);
      const D = DRESSINGS[beach];
      mats.setSeaGlow(new THREE.Color(...D.seaGlow));
      void look;

      // The hut at the back of the beach, facing the plot.
      hut.setBeach(beach);
      // stand it on the lowest of the ground under its stilts, so no stilt floats
      let gy = Infinity;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) gy = Math.min(gy, beachProfile(beach, HUT.x + sx * 1.7, HUT.z + sz * 1.6));
      hut.group.position.set(HUT.x, gy - 0.06, HUT.z);
      hut.group.rotation.y = HUT.yaw;
      hut.group.updateMatrixWorld(true);
      const foot = hut.rampFoot.clone().applyMatrix4(hut.group.matrixWorld);

      const d = dressBeach(beach, q, { hut: { x: HUT.x, z: HUT.z, yaw: HUT.yaw, rampFoot: new THREE.Vector2(foot.x, foot.z), box: hut.box.clone() } });
      const near = mesh(d.near, mats.land, "scenery-near");
      casters.push(near);
      mesh(d.far, mats.land, "scenery-far");
      mesh(d.glow, mats.glow, "scenery-flames");
      if (d.lava) mesh(d.lava, lavaMat, "volcano-lava");
      for (const k of d.kits) {
        for (const m of kitMeshes(k.base, k.inst, k.sea ? mats.sea : mats.plants, k.name)) {
          dyn.add(m);
          // the big leafy plants cast real shadows (the shadow map draws them with their own
          // instanced material); grass, flowers and the reef don't need to
          if (q > 0 && /shrub|hibiscus|bougain|frangipani|seagrape|leaf|monstera|fern|reed|bird|ginger/.test(k.name)) casters.push(m);
        }
        k.base.dispose();
      }
      // Soft contact shadows on the beach.
      if (d.blobs.length) {
        const quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
        const g = new THREE.InstancedBufferGeometry();
        g.index = quad.index; g.setAttribute("position", quad.attributes.position);
        const n = d.blobs.length / 6;
        const a = new Float32Array(n * 4), b = new Float32Array(n * 2);
        for (let i = 0; i < n; i++) {
          a.set([d.blobs[i * 6], d.blobs[i * 6 + 1], d.blobs[i * 6 + 2], d.blobs[i * 6 + 3] * 2.2], i * 4);
          b.set([d.blobs[i * 6 + 4], d.blobs[i * 6 + 5]], i * 2);
        }
        g.setAttribute("iBlob", new THREE.InstancedBufferAttribute(a, 4));
        g.setAttribute("iBlobK", new THREE.InstancedBufferAttribute(b, 2));
        g.instanceCount = n;
        const m = mesh(g, mats.blob, "scenery-blobs");
        m.frustumCulled = false;
        m.renderOrder = 0.5;
      }
      // Small life (one kit).
      if (d.life.count) {
        for (const m of kitMeshes(lifeGeo, d.life, mats.life, "scenery-life")) { m.frustumCulled = false; dyn.add(m); }
      }
      // Lights: torches and lanterns light the sand (renderer) and the scenery (our shaders).
      lamps = d.lamps;
      for (const l of lamps) {
        const gl: GlowLight = { x: l.at.x, y: l.at.y, z: l.at.z, color: l.color.clone(), radius: l.radius, power: 0 };
        lights.push(gl);
        if (q > 0) {
          const s = new THREE.Sprite(spriteMat(0xffb060));
          s.position.copy(l.at); s.scale.setScalar(0.9); s.renderOrder = 4;
          dyn.add(s); lampSprites.push(s);
        }
      }
      for (const h of hut.lights) lights.push(h);
      sceneryLights.length = 0;
      sceneryLights.push(...lights);

      if (d.beacon) {
        beaconSprite = new THREE.Sprite(spriteMat(0xffd9a0));
        beaconSprite.position.copy(d.beacon); beaconSprite.scale.setScalar(26);
        dyn.add(beaconSprite);
        const bg = new THREE.ConeGeometry(14, 260, 24, 1, true);
        bg.translate(0, -130, 0); bg.rotateZ(Math.PI / 2);
        beam = new THREE.Mesh(bg, beamMat);
        beam.position.copy(d.beacon);
        dyn.add(beam);
      }
      if (d.crater) {
        const rr = rng(5);
        const puffs = 14;
        const pg = new THREE.InstancedBufferGeometry();
        const plane = new THREE.PlaneGeometry(1, 1);
        pg.index = plane.index; pg.setAttribute("position", plane.attributes.position); pg.setAttribute("uv", plane.attributes.uv);
        const ip = new Float32Array(puffs * 4);
        for (let k = 0; k < puffs; k++) { ip[k * 4] = (rr() - 0.5) * 20; ip[k * 4 + 2] = (rr() - 0.5) * 20; ip[k * 4 + 3] = k / puffs; }
        pg.setAttribute("iPuff", new THREE.InstancedBufferAttribute(ip, 4));
        pg.instanceCount = puffs;
        const sm = new THREE.Mesh(pg, smokeMat);
        sm.position.copy(d.crater);
        sm.frustumCulled = false;
        sm.renderOrder = 3;
        dyn.add(sm);
        craterSprite = new THREE.Sprite(spriteMat(0xff6a2a));
        craterSprite.position.copy(d.crater);
        craterSprite.scale.set(140, 60, 1);
        dyn.add(craterSprite);
      }
      dyn.updateMatrixWorld(true);
      for (const o of dyn.children) o.updateMatrix();
    },
    update(t, wx, wz, light) {
      // How dark it is: the renderer's shared darkness (uLightAmt, set every frame), or our own
      // guess from the sun until it has one: flames burn whenever the sun is low.
      const sy = u.uSunDir.value.y;
      const dark = Math.min(1, Math.max(light.night, u.uLightAmt.value, 1 - THREE.MathUtils.smoothstep(sy, 0.05, 0.3)));
      const day = 1 - dark;
      hut.update(t, wx, wz, dark);
      mats.setDay(day);
      mats.setEmissive(dark > 0.02 ? 1.5 + dark * 3.5 : 0);
      // Flicker the lamps and hand the brightest ones to our own shaders.
      lamps.forEach((l, i) => {
        const fl = 0.82 + 0.12 * Math.sin(t * 13 + l.phase) + 0.06 * Math.sin(t * 29 + l.phase * 2);
        // The renderer scales by darkness itself: hand it the flicker only.
        lights[i].power = fl;
        const s = lampSprites[i];
        if (s) { s.visible = dark > 0.05; s.material.opacity = dark * fl * 0.7; }
      });
      if (beaconSprite) {
        const blink = 0.55 + 0.45 * Math.max(0, Math.sin(t * 1.4));
        beaconSprite.material.opacity = dark * blink;
        beaconSprite.visible = dark > 0.01;
      }
      if (beam) {
        beam.rotation.y = t * 0.9;
        beamMat.uniforms.uK.value = light.night;
        beam.visible = light.night > 0.3;
      }
      if (craterSprite) craterSprite.material.opacity = 0.5 + 0.2 * Math.sin(t * 0.7);
      smokeU.uLit.value.copy(light.horizon).lerp(light.sun.clone().multiplyScalar(0.25), 0.3);
      smokeU.uColor.value.copy(light.horizon).multiplyScalar(0.35);
    },
    dispose() {
      clear();
      builtKey = "";
      hut.dispose();
      mats.dispose();
      lavaMat.dispose(); smokeMat.dispose(); beamMat.dispose(); glowTex.dispose(); lifeGeo.dispose();
    },
  };
}
