// Lowtide's renderer: the picture, the camera and the pointer.
//
//   looks.ts      every tunable look value per beach, and the light at a time of day
//   uniforms.ts   one set of uniforms shared by all materials
//   plotdata.ts   the simulation's grids as textures; the baked shade (long shadows, occlusion)
//   terrain.ts    the plot's sand, the beach around it, the plot's water and the far sea
//   sky.ts        the sky dome
//   world.ts      dune grass, far scenery; hut.ts: the lifeguard hut
//   input.ts      the orbit camera and pointer gestures; cursor.ts: what follows the pointer
//   post.ts       HDR target, depth of field, bloom, colour grade, vignette, FXAA (every level)
//   lights.ts     warm point lights (lanterns, torches, the scenery's lamps) for the sand and water
//   icons.ts      small pictures of things and molds
//   shaders/      GLSL, one file per material family
import * as THREE from "three";
import type { Bus } from "../core/bus";
import { HALF } from "../core/constants";
import type { BeachId, CrabShellId, MoldId, ThingKind } from "../core/catalog";
import type { CameraMode, CursorSpec, FxSystem, PropSystem, Quality, RenderCtx, RenderEnv, Renderer, Sim } from "../core/contracts";
import { createProps } from "./props";
import { createFx } from "./fx";
import { LOOKS, lightAt, type Light, type Look } from "./looks";
import { createShared } from "./uniforms";
import { createPlotData } from "./plotdata";
import { createTerrain } from "./terrain";
import { createSky } from "./sky";
import { createWorld } from "./world";
import { CameraRig, createInput } from "./input";
import { createCursor } from "./cursor";
import { createPost } from "./post";
import { createIcons, targetToCanvas } from "./icons";
import { updateLights } from "./lights";
import { DIST_MIN, DIST_MAX, LENS } from "./input";
import type { DofOpts, GradeOpts } from "./post";

const QN: Record<Quality, number> = { low: 0, medium: 1, high: 2 };
/** Vertical field of view in landscape (degrees): a longer lens, like a photo of a model. */
const FOV = 30;
const SHADOW_LAYER = 5;

/** A first guess at what the device can do. */
function guessQuality(gl: THREE.WebGLRenderer): Quality {
  let name = "";
  try {
    const ctx = gl.getContext();
    const ext = ctx.getExtension("WEBGL_debug_renderer_info");
    name = String(ext ? ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ctx.getParameter(ctx.RENDERER));
  } catch { /* */ }
  if (/swiftshader|llvmpipe|software|basic render/i.test(name)) return "low";
  const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  const small = Math.min(screen.width, screen.height) < 820;
  if (coarse && small) return "low";
  if (coarse) return "medium";
  if (/intel/i.test(name) && !/arc/i.test(name)) return "medium";
  if (/mali|adreno [1-5]|powervr/i.test(name)) return "low";
  return "high";
}

interface Tracked { z: number; power: number; speed: number; phase: number; }

export function createRenderer(canvas: HTMLCanvasElement, sim: Sim, bus: Bus): Renderer {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance", stencil: false });
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  gl.outputColorSpace = THREE.SRGBColorSpace;
  gl.setClearColor(0x1f5d66, 1);
  gl.info.autoReset = false;
  canvas.style.touchAction = "none";

  const scene = new THREE.Scene();
  scene.name = "lowtide";
  scene.fog = new THREE.FogExp2(0xffcf9c, 0.001);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.08, 12000);
  camera.layers.enable(0);

  const u = createShared();
  const env: RenderEnv = {
    sunDir: new THREE.Vector3(0, 0.2, 1).normalize(), sunColor: new THREE.Color(), skyColor: new THREE.Color(), fogColor: new THREE.Color(),
    sandDry: new THREE.Color(), sandWet: new THREE.Color(), night: 0, windX: 0, windZ: 0, time: 0, quality: "medium",
  };

  // ---- Lights for three's own materials (the hut, things on the beach).
  const sunLight = new THREE.DirectionalLight(0xffffff, 1);
  sunLight.name = "lowtide-sun";
  const hemi = new THREE.HemisphereLight(0xffffff, 0x886644, 1);
  hemi.name = "lowtide-sky";
  scene.add(sunLight, sunLight.target, hemi);

  // ---- Building blocks.
  const plotData = createPlotData(sim, u);
  const terrain = createTerrain(u);
  const sky = createSky(u);
  const world = createWorld(u);
  scene.add(sky.mesh, terrain.group, world.group);

  const ctx: RenderCtx = { scene, camera, gl, sim, bus, env };
  let props: PropSystem | null = null;
  let fx: FxSystem | null = null;
  try { props = createProps(ctx); scene.add(props.group); } catch (e) { console.warn("[render] props unavailable:", (e as Error).message); props = null; }
  try { fx = createFx(ctx); scene.add(fx.group); } catch (e) { console.warn("[render] fx unavailable:", (e as Error).message); fx = null; }
  // If the props bring their own lights, ours would light them twice.
  let ownLightsChecked = false;

  const rig = new CameraRig();
  const input = createInput({ canvas, camera, rig, sim, bus, pick: (ray) => (props ? props.pick(ray) : null) });
  const cursor = createCursor(scene, u, sim, () => props);
  const post = createPost(gl, 1);
  const icons = createIcons(gl, () => props);

  // ---- Shadows of things on the sand: a small depth map looking down the sun.
  let shadowSize = 0;
  let shadowRT: THREE.WebGLRenderTarget | null = null;
  const shadowCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  shadowCam.layers.set(SHADOW_LAYER);
  const depthMat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  // What the shadow map covers: the plot, the beach around it and the hut at the back.
  const shadowBox = new THREE.Box3(new THREE.Vector3(-HALF - 6.5, -0.7, -HALF - 6), new THREE.Vector3(HALF + 4, 3.2, HALF + 3));
  const corner = new THREE.Vector3();

  function setShadowSize(s: number): void {
    if (s === shadowSize) return;
    shadowSize = s;
    shadowRT?.dispose();
    if (!s) { shadowRT = null; u.uPropShadowOn.value = 0; return; }
    const dt = new THREE.DepthTexture(s, s);
    dt.type = THREE.UnsignedIntType;
    shadowRT = new THREE.WebGLRenderTarget(s, s, { depthTexture: dt, depthBuffer: true, type: THREE.UnsignedByteType });
    u.uPropShadow.value = dt;
    u.uPropShadowTexel.value.set(1 / s, 1 / s);
  }

  function markCasters(root: THREE.Object3D): number {
    let n = 0;
    root.traverseVisible((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = m.material as THREE.Material;
      if (mat && !Array.isArray(mat) && mat.transparent && !mat.depthWrite) { m.layers.disable(SHADOW_LAYER); return; }
      m.layers.enable(SHADOW_LAYER);
      n++;
    });
    return n;
  }

  function propShadowPass(): void {
    if (!shadowRT) return;
    let n = 0;
    if (props) n += markCasters(props.group);
    for (const c of world.casters) n += markCasters(c);
    if (!n || u.uSunDir.value.y <= 0.02) { u.uPropShadowOn.value = 0; return; }
    const sd = u.uSunDir.value;
    shadowCam.position.copy(sd).multiplyScalar(40);
    shadowCam.up.set(0, 1, 0);
    if (Math.abs(sd.y) > 0.98) shadowCam.up.set(0, 0, 1);
    shadowCam.lookAt(0, 0, 0);
    shadowCam.updateMatrixWorld();
    const inv = shadowCam.matrixWorldInverse;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? shadowBox.max.x : shadowBox.min.x, i & 2 ? shadowBox.max.y : shadowBox.min.y, i & 4 ? shadowBox.max.z : shadowBox.min.z).applyMatrix4(inv);
      x0 = Math.min(x0, corner.x); x1 = Math.max(x1, corner.x); y0 = Math.min(y0, corner.y); y1 = Math.max(y1, corner.y);
      z0 = Math.min(z0, corner.z); z1 = Math.max(z1, corner.z);
    }
    shadowCam.left = x0; shadowCam.right = x1; shadowCam.bottom = y0; shadowCam.top = y1;
    shadowCam.near = Math.max(0.01, -z1 - 8); shadowCam.far = -z0 + 1;
    shadowCam.updateProjectionMatrix();
    u.uPropShadowMatrix.value.multiplyMatrices(shadowCam.projectionMatrix, shadowCam.matrixWorldInverse);
    const prevOverride = scene.overrideMaterial;
    const prevFog = scene.fog;
    scene.overrideMaterial = depthMat;
    scene.fog = null;
    const prevTarget = gl.getRenderTarget();
    gl.setRenderTarget(shadowRT);
    gl.clear();
    gl.render(scene, shadowCam);
    gl.setRenderTarget(prevTarget);
    scene.overrideMaterial = prevOverride;
    scene.fog = prevFog;
    u.uPropShadowOn.value = 1;
  }

  // ---- State.
  let beach: BeachId = sim.beach ?? "dunes";
  let look: Look = LOOKS[beach];
  let tod: number | null = null;
  const light: Light = lightAt(look, null);
  let quality: Quality = "medium";
  let auto = true;
  let q = 1;
  let time = 0;
  let first = true;
  let frameNo = 0;
  let inputOn = true;
  const lastSun = new THREE.Vector3();
  const tracked: Tracked[] = [];
  const landed: { t0: number; power: number; phase: number }[] = [];
  let runupMem = 0;
  let perfAvg = 1 / 60, perfLast = 0, perfSlow = 0, perfGrace = 4;
  let width = 0, height = 0;

  function applyLookStatics(): void {
    const c = (hex: number) => new THREE.Color(hex);
    u.uSandDry.value.copy(c(look.sandDry)); u.uSandDamp.value.copy(c(look.sandDamp));
    u.uSandWet.value.copy(c(look.sandWet)); u.uSandSpeck.value.copy(c(look.sandSpeck));
    u.uGrain.value = look.grain; u.uGlitter.value = look.glitter; u.uGlitterTint.value.copy(c(look.glitterTint));
    u.uWaterScatter.value.copy(c(look.waterScatter)); u.uAbsorb.value.set(...look.absorb);
    u.uFoamColor.value.copy(c(look.foam)); u.uSiltColor.value.copy(c(look.silt));
    u.uCloudCover.value = look.cloudCover; u.uCloudSharp.value = look.cloudSharp;
    u.uDiscCos.value = Math.cos((look.discSize / 2) * Math.PI / 180);
    u.uDiscIntensity.value = look.discIntensity;
    u.uNight.value = look.night; u.uStars.value = look.stars; u.uBiolum.value = look.biolum;
    u.uFogDensity.value = look.fogDensity;
    u.uSandPacked.value.copy(c(look.sandPacked));
    u.uPebbles.value = look.pebbles; u.uPebbleColor.value.copy(c(look.pebble)); u.uShellColor.value.copy(c(look.shell));
    u.uWaterShallow.value.copy(c(look.waterShallow)); u.uWaterMid.value.copy(c(look.waterMid));
    u.uWaterDeep.value.copy(c(look.waterDeep)); u.uSeaFar.value.copy(c(look.seaFar));
    u.uCaustics.value = look.caustics;
    grade.saturation = look.grade.saturation; grade.contrast = look.grade.contrast; grade.split = look.grade.split; grade.lift = look.grade.lift;
    grade.shadowTint.setHex(look.grade.shadowTint); grade.highTint.setHex(look.grade.highTint);
    u.uWind.value.set(look.wind[0], look.wind[1]);
    gl.toneMappingExposure = look.exposure;
    env.sandDry.copy(u.uSandDry.value); env.sandWet.copy(u.uSandWet.value);
    env.night = look.night; env.windX = look.wind[0]; env.windZ = look.wind[1];
  }

  function applyLight(): void {
    lightAt(look, tod, light);
    u.uSunDir.value.copy(light.sunDir);
    u.uSunColor.value.copy(light.sun);
    u.uZenith.value.copy(light.zenith); u.uHorizon.value.copy(light.horizon); u.uGlow.value.copy(light.glow);
    u.uAmbient.value.copy(light.ambient); u.uBounce.value.copy(light.bounce);
    u.uCloudLit.value.copy(light.cloudLit); u.uCloudShade.value.copy(light.cloudShade);
    // The disc: the sun's colour (normalised), very bright.
    const m = Math.max(light.sun.r, light.sun.g, light.sun.b, 1e-4);
    u.uDiscColor.value.copy(light.sun).multiplyScalar(look.discIntensity / m);
    env.sunDir.copy(light.sunDir); env.sunColor.copy(light.sun); env.skyColor.copy(light.ambient); env.fogColor.copy(light.horizon);
    sunLight.color.copy(light.sun).multiplyScalar(1 / m);
    sunLight.intensity = m * Math.PI * (light.sunDir.y > 0 ? 1 : 0);
    sunLight.position.copy(light.sunDir).multiplyScalar(30);
    hemi.color.copy(light.ambient); hemi.groundColor.copy(light.bounce).multiplyScalar(0.5);
    hemi.intensity = Math.PI;
    (scene.fog as THREE.FogExp2).color.copy(light.horizon);
    (scene.fog as THREE.FogExp2).density = look.fogDensity;
  }

  function setQualityLevel(qq: Quality): void {
    quality = qq; q = QN[qq]; env.quality = qq;
    post.setQuality(q);
    terrain.build(beach, q);
    sky.setQuality(q);
    world.build(beach, look, q);
    plotData.setShadeQuality(q);
    setShadowSize(q === 0 ? 512 : q === 1 ? 1024 : 2048);
    perfGrace = 4; perfSlow = 0;
    updateHut();
    resize();
  }

  function updateHut(): void {
    const b = world.hut.box;
    u.uHutMin.value.copy(b.min); u.uHutMax.value.copy(b.max);
  }

  function dprCap(): number {
    const dpr = window.devicePixelRatio || 1;
    return q === 0 ? Math.min(Math.max(dpr, 1), 1.5) : q === 1 ? Math.min(dpr, 1.75) : Math.min(dpr, 2);
  }

  function resize(): void {
    const w = Math.max(1, canvas.clientWidth || window.innerWidth), h = Math.max(1, canvas.clientHeight || window.innerHeight);
    width = w; height = h;
    gl.setPixelRatio(dprCap());
    gl.setSize(w, h, false);
    const pr = gl.getPixelRatio();
    post.setSize(w * pr, h * pr);
    fitCamera(camera, w / h);
  }
  function fitCamera(cam: THREE.PerspectiveCamera, aspect: number): void {
    cam.aspect = aspect;
    // Tall phone screens: keep a horizontal view about as wide as a square screen's, widen the
    // vertical view to match, and step back a little so the plot still fits across.
    const t = Math.tan((FOV * Math.PI) / 360);
    if (aspect >= 1) { cam.fov = FOV; rig.distScale = 1; }
    else {
      const ht = t * 1.08;
      cam.fov = Math.min(66, (2 * Math.atan(ht / aspect) * 180) / Math.PI);
      const fitted = Math.tan((cam.fov * Math.PI) / 360) * aspect;
      rig.distScale = THREE.MathUtils.clamp(ht / fitted, 1, 1.6) * THREE.MathUtils.lerp(1, 1.18, THREE.MathUtils.smoothstep(aspect, 0.9, 0.5));
    }
    cam.updateProjectionMatrix();
  }

  // ---- The sea: incoming fronts, waves that landed (run-up beyond the plot), the wet line.
  function updateSea(dt: number): void {
    const sea = sim.sea;
    u.uSeaLevel.value = sea.level;
    u.uSwell.value = 0.025 + sea.swell * 0.11 + look.chop * 0.03;
    // Follow fronts from frame to frame to give each a stable wobble, and catch the ones that land.
    const now: Tracked[] = [];
    const used = new Set<number>();
    for (const f of sea.fronts) {
      let best = -1, bd = Infinity;
      tracked.forEach((t, i) => {
        if (used.has(i) || Math.abs(t.power - f.power) > 1e-6) return;
        const d = t.z - f.z;
        if (d > -0.05 && d < 3 + f.speed * dt * 4 && d < bd) { bd = d; best = i; }
      });
      if (best >= 0) { used.add(best); now.push({ ...tracked[best], z: f.z, speed: f.speed }); }
      else now.push({ z: f.z, power: f.power, speed: f.speed, phase: Math.random() * 6.28 });
    }
    tracked.forEach((t, i) => {
      if (!used.has(i) && t.z < HALF + 4) {
        landed.push({ t0: time, power: t.power, phase: t.phase });
        runupMem = Math.max(runupMem, t.power * 0.3);
      }
    });
    tracked.length = 0;
    tracked.push(...now);
    while (landed.length > 4 || (landed.length && time - landed[0].t0 > 12)) landed.shift();
    const fr = u.uFronts.value;
    for (let i = 0; i < 8; i++) {
      const t = tracked[i];
      if (t) {
        // Grow in from where the sim spawns them, so they never pop up.
        const grow = THREE.MathUtils.smoothstep(HALF + 14.5 - t.z, 0, 5);
        fr[i].set(t.z, t.power * grow, t.speed, t.phase);
      } else fr[i].set(0, 0, 0, 0);
    }
    const la = u.uLanded.value;
    for (let i = 0; i < 4; i++) {
      const l = landed[i];
      if (l) la[i].set(l.t0, l.power, l.phase, 0); else la[i].set(0, 0, 0, 0);
    }
    runupMem = Math.max(0, runupMem - dt * 0.004);
    u.uWetLine.value = sea.level + 0.07 + runupMem;
  }

  function sunMovedSince(): boolean {
    const moved = lastSun.distanceToSquared(u.uSunDir.value) > 1e-7;
    if (moved) lastSun.copy(u.uSunDir.value);
    return moved;
  }

  // ---- Depth of field per camera mode, eased from one to the next.
  const DOF: Record<CameraMode, [number, number, number]> = {
    // band (relative defocus kept sharp), blur scale and max (fractions of the picture height)
    play: [0.22, 0.016, 0.012],
    visit: [0.2, 0.02, 0.014],
    title: [0.06, 0.05, 0.022],
    photo: [0.1, 0.04, 0.02],
  };
  const dofNow = { band: 0.22, scale: 0.016, max: 0.012 };
  const dofOpts: DofOpts = { focus: 10, band: 0.2, scale: 0.02, max: 0.012 };
  const grade: GradeOpts = { saturation: 1, contrast: 0, split: 0, lift: 0, shadowTint: new THREE.Color(), highTint: new THREE.Color() };
  const fwd = new THREE.Vector3();

  function updateDof(dt: number): void {
    const want = DOF[rig.mode];
    const k = dt > 0 ? 1 - Math.exp(-dt * 3) : 1;
    dofNow.band += (want[0] - dofNow.band) * k;
    dofNow.scale += (want[1] - dofNow.scale) * k;
    dofNow.max += (want[2] - dofNow.max) * k;
  }
  function dofFor(cam: THREE.PerspectiveCamera): DofOpts | null {
    if (q === 0) return null;
    cam.getWorldDirection(fwd);
    dofOpts.focus = Math.max(0.5, fwd.dot(rig.focus.clone().sub(cam.position)));
    // Close up, the sharp zone widens (relative to the distance) so what you build on stays sharp.
    dofOpts.band = dofNow.band * (1 + THREE.MathUtils.clamp(6 / dofOpts.focus - 0.4, 0, 2));
    dofOpts.scale = dofNow.scale; dofOpts.max = dofNow.max;
    return dofOpts;
  }

  function renderScene(target: THREE.WebGLRenderTarget | null, forcePost: boolean): void {
    if (post.hdr || forcePost) {
      post.render(scene, camera, target, {
        bloom: look.bloom * (q === 0 ? 0.8 : 1), vignette: 0.14, exposure: gl.toneMappingExposure,
        dof: dofFor(camera), grade,
      });
    } else {
      gl.setRenderTarget(target);
      gl.render(scene, camera);
    }
  }

  function setBeach(b: BeachId): void {
    beach = b;
    look = LOOKS[b];
    applyLookStatics();
    terrain.build(beach, q);
    world.build(beach, look, q);
    updateHut();
    applyLight();
    first = true;
  }

  // ---- Start.
  applyLookStatics();
  setQualityLevel(guessQuality(gl));
  applyLight();

  const renderer: Renderer = {
    get quality() { return quality; },
    setQuality(qq) {
      auto = qq === "auto";
      const next = qq === "auto" ? guessQuality(gl) : qq;
      if (next !== quality || first) setQualityLevel(next);
    },
    setBeach,
    setTimeOfDay(t) { tod = t === null ? null : Math.min(1, Math.max(0, t)); },
    setCameraMode(mode: CameraMode) {
      input.cancel();
      rig.setMode(mode);
    },
    focus(x, z, distance) {
      rig.tFocus.set(x, 0, z); rig.clampFocus();
      if (distance !== undefined) rig.tDist = THREE.MathUtils.clamp(distance * LENS, DIST_MIN, DIST_MAX);
    },
    setCursor(c: CursorSpec) { cursor.set(c); },
    setInput(on) { inputOn = on; input.enabled = on; },
    shake(a) { rig.shake(a); },
    project(x, y, z) {
      const v = new THREE.Vector3(x, y, z).project(camera);
      const visible = v.z > -1 && v.z < 1 && Math.abs(v.x) <= 1.05 && Math.abs(v.y) <= 1.05;
      return { x: (v.x * 0.5 + 0.5) * width, y: (-v.y * 0.5 + 0.5) * height, visible };
    },
    frame(dt) {
      const nowMs = performance.now();
      if (perfLast) {
        const real = Math.min(0.25, (nowMs - perfLast) / 1000);
        perfAvg += (real - perfAvg) * 0.05;
      }
      perfLast = nowMs;
      gl.info.reset();
      time += dt;
      frameNo++;
      u.uTime.value = time;
      env.time = time;

      if (first && sim.beach && sim.beach !== beach) setBeach(sim.beach);
      plotData.sync(first, q === 0 ? 2 : 1);
      first = false;
      applyLight();
      updateSea(dt);

      rig.update(dt, camera, sim);
      updateDof(dt);
      sky.follow(camera);
      input.update(dt);
      const showCursor = inputOn && rig.mode === "play" && (!input.touch || input.toolActive);
      cursor.update(dt, input.cursorAt, showCursor);

      if (props) {
        try { props.update(dt); } catch (e) { console.error("[render] props.update", e); }
        if (!ownLightsChecked) {
          ownLightsChecked = true;
          let theirs = false;
          props.group.traverse((o) => { if ((o as THREE.Light).isLight) theirs = true; });
          if (theirs) { sunLight.visible = false; hemi.visible = false; }
        }
      }
      if (fx) { try { fx.update(dt); } catch (e) { console.error("[render] fx.update", e); } }
      world.update(time, look.wind[0], look.wind[1], { sun: light.sun, horizon: light.horizon, night: look.night });

      // Warm lights: stronger the darker it is.
      const dark = Math.max(look.night, THREE.MathUtils.smoothstep(0.32, 0.02, light.sunDir.y) * 0.9);
      u.uLightAmt.value = dark;
      updateLights(sim, time, dark, rig.focus, u.uLightPos.value, u.uLightCol.value);

      if (q > 0 || frameNo % 2 === 0) propShadowPass();
      plotData.bakeShade(gl, sunMovedSince());
      renderScene(null, false);

      // Auto quality: step down when frames stay slow for a while.
      if (perfGrace > 0) perfGrace -= dt;
      else if (auto && !document.hidden) {
        if (perfAvg > 1 / 42) perfSlow += dt; else perfSlow = Math.max(0, perfSlow - dt * 0.5);
        if (perfSlow > 4 && q > 0) { setQualityLevel(q === 2 ? "medium" : "low"); console.info("[render] quality stepped down to", quality); }
      }
    },
    resize,
    async capture(w, h, type = "image/jpeg", quality = 0.9) {
      const restore = cursor.hideNow();
      const prevAspect = camera.aspect, prevFov = camera.fov;
      fitCamera(camera, w / h);
      const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType });
      const p = icons.offPost();
      p.setSize(w, h);
      plotData.bakeShade(gl, true);
      p.setQuality(2);
      camera.updateMatrixWorld();
      const qWas = q; q = Math.max(q, 1);
      p.render(scene, camera, rt, { bloom: look.bloom, vignette: 0.14, exposure: gl.toneMappingExposure, dof: dofFor(camera), grade });
      q = qWas;
      const c = targetToCanvas(gl, rt);
      rt.dispose();
      camera.aspect = prevAspect; camera.fov = prevFov; camera.updateProjectionMatrix();
      restore();
      return new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("render: capture failed"))), type, quality));
    },
    thingIcon(kind: ThingKind, variant = 0, size = 96) { return icons.thing(kind, variant, size); },
    moldIcon(mold: MoldId, size = 96) { return icons.mold(mold, size, u.uSandDry.value.clone()); },
    setCrab(on: boolean, shell: CrabShellId) { try { props?.setCrab(on, shell); } catch (e) { console.error(e); } },
    dispose() {
      input.dispose();
      cursor.dispose();
      try { props?.dispose(); } catch { /* */ }
      try { fx?.dispose(); } catch { /* */ }
      terrain.dispose(); sky.dispose(); world.dispose(); plotData.dispose(); post.dispose(); icons.dispose();
      shadowRT?.dispose(); depthMat.dispose();
      gl.dispose();
    },
  };
  resize();
  // For the dev harness and tinkering in the console (not part of the contract).
  Object.defineProperty(renderer, "__debug", {
    value: {
      rig, u, scene, camera, gl,
      info: () => ({ calls: gl.info.render.calls, triangles: gl.info.render.triangles, programs: gl.info.programs?.length ?? 0, quality }),
    },
  });
  return renderer;
}
