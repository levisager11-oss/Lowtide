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
import { HALF, MAX_HEIGHT, WAVE_RUNUP, Z_MAX, Z_MIN } from "../core/constants";
import { thingDef, type BeachId, type CrabShellId, type MoldId, type ThingKind } from "../core/catalog";
import { createPacer, SCALES } from "./pacer";
import type { CameraMode, CursorSpec, FxSystem, PropSystem, Quality, RenderCtx, RenderEnv, Renderer, Sim } from "../core/contracts";
import { createProps } from "./props";
import { createFx } from "./fx";
import { LOOKS, lightAt, type Light, type Look } from "./looks";
import { createDetail } from "./detail";
import { createShared } from "./uniforms";
import { createPlotData } from "./plotdata";
import { createTerrain } from "./terrain";
import { createSky } from "./sky";
import { createWorld } from "./world";
import { CameraRig, createInput } from "./input";
import { createCursor } from "./cursor";
import { createPost } from "./post";
import { createIcons, targetToCanvas } from "./icons";
import { darknessOf, updateLights } from "./lights";
import { DIST_MIN, DIST_MAX, LENS } from "./input";
import type { DofOpts, GradeOpts } from "./post";

const QN: Record<Quality, number> = { low: 0, medium: 1, high: 2 };
/** Vertical field of view in landscape (degrees): a longer lens, like a photo of a model. */
const FOV = 30;
const SHADOW_LAYER = 5;
/** The picture is never drawn coarser than this many pixels per CSS pixel. */
const MIN_RATIO = 0.7;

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
/**
 * Start compiling an object's programs (as three's compile) for drawing into `rt` (null: the
 * screen; it decides the output colour space and tone mapping, so it must be the real one, or the
 * program made is not the one drawn with). Resolves when they are ready to draw with.
 */
export type Compile = (o: THREE.Object3D, cam: THREE.Camera, rt: THREE.WebGLRenderTarget | null, scene?: THREE.Scene) => Promise<unknown>;

export function createRenderer(canvas: HTMLCanvasElement, sim: Sim, bus: Bus): Renderer {
  // The scene is drawn into its own target and smoothed there (post.ts); the screen only receives
  // the finished picture, so smoothing its buffer as well would be paid for nothing.
  const gl = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance", stencil: false });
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
  const detail = createDetail(gl, u);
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
  // The shadow pass sees the same lights (and fog) as the picture, so a material that draws itself
  // there is the very same shader program, compiled once (see drawCascade).
  sunLight.layers.enable(SHADOW_LAYER);
  hemi.layers.enable(SHADOW_LAYER);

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

  // ---- Shadows on the sand, from depth maps looking down the sun, in two cascades:
  //   near  the plot and a margin (things, the castle area): crisp, redrawn every frame;
  //   wide  the scenery around (the hut, trees, rocks, woodwork): redrawn only when the sun or
  //         the scenery moved, so it costs nearly nothing (medium and high).
  // Casters draw with a depth-only material, except where their own material shapes them: a
  // customDepthMaterial, alpha-tested cut-outs (foliage), or a ShaderMaterial (wind, instancing).
  interface Cascade { size: number; rt: THREE.WebGLRenderTarget | null; cam: THREE.OrthographicCamera; box: THREE.Box3; }
  const mkCascade = (box: THREE.Box3): Cascade => {
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
    cam.layers.set(SHADOW_LAYER);
    return { size: 0, rt: null, cam, box };
  };
  // (The near one ends a metre beyond the plot's seaward edge: out there everything stands in water,
  // where shadows are soft anyway.)
  const nearC = mkCascade(new THREE.Box3(new THREE.Vector3(-HALF - 1.4, -1.2, Z_MIN - 1.4), new THREE.Vector3(HALF + 1.4, MAX_HEIGHT + 2.6, Z_MAX + 1.0)));
  const wideC = mkCascade(new THREE.Box3(new THREE.Vector3(-HALF - 18, -1.2, Z_MIN - 16), new THREE.Vector3(HALF + 16, 12, Z_MAX + 4)));
  let wideDirty = true;
  const depthMat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, fog: false });
  const cutMats = new WeakMap<THREE.Material, THREE.Material>();
  const corner = new THREE.Vector3();
  const swapped: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [];

  function setShadowSize(c: Cascade, s: number): void {
    if (s === c.size) return;
    c.size = s;
    c.rt?.dispose();
    c.rt = null;
    if (!s) return;
    const dt = new THREE.DepthTexture(s, s);
    dt.type = THREE.UnsignedIntType;
    c.rt = new THREE.WebGLRenderTarget(s, s, { depthTexture: dt, depthBuffer: true, type: THREE.UnsignedByteType });
  }
  function syncShadowUniforms(): void {
    u.uPropShadow.value = nearC.rt?.depthTexture ?? null;
    u.uPropShadowTexel.value.set(1 / Math.max(1, nearC.size), 1 / Math.max(1, nearC.size));
    u.uPropShadow2.value = wideC.rt?.depthTexture ?? null;
    u.uPropShadowTexel2.value.set(1 / Math.max(1, wideC.size), 1 / Math.max(1, wideC.size));
    if (!nearC.rt) u.uPropShadowOn.value = 0;
    if (!wideC.rt) u.uPropShadowOn2.value = 0;
  }

  /** The material a caster draws with in the shadow pass. */
  function casterMat(m: THREE.Mesh): THREE.Material | null {
    if (m.customDepthMaterial) return m.customDepthMaterial;
    const mat = m.material as THREE.Material;
    if (!mat || Array.isArray(mat)) return depthMat;
    if (mat.userData.depth) return mat.userData.depth as THREE.Material;
    if ((mat as THREE.ShaderMaterial).isShaderMaterial) return null;   // its own: wind, instancing, discard
    const mm = mat as THREE.MeshStandardMaterial;
    if (mat.alphaTest > 0 && (mm.map || mm.alphaMap)) {
      let c = cutMats.get(mat);
      if (!c) {
        c = new THREE.MeshBasicMaterial({ colorWrite: false, map: mm.map ?? null, alphaMap: mm.alphaMap ?? null, alphaTest: mat.alphaTest, side: THREE.DoubleSide, fog: false });
        cutMats.set(mat, c);
      }
      return c;
    }
    if (mat.onBeforeCompile && mat.onBeforeCompile.toString() !== THREE.Material.prototype.onBeforeCompile.toString()) return null;
    return depthMat;
  }

  function markCasters(root: THREE.Object3D, own: boolean): number {
    let n = 0;
    root.traverseVisible((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = m.material as THREE.Material;
      if ((mat && !Array.isArray(mat) && mat.transparent && !mat.depthWrite && !m.customDepthMaterial) || (own && m.castShadow === false)) { m.layers.disable(SHADOW_LAYER); return; }
      m.layers.enable(SHADOW_LAYER);
      const cm = casterMat(m);
      if (cm) { swapped.push([m, m.material]); m.material = cm; }
      n++;
    });
    return n;
  }

  function fitCascade(c: Cascade, box: THREE.Box3): void {
    const sd = u.uSunDir.value;
    const cam = c.cam;
    cam.position.copy(sd).multiplyScalar(60).add(box.getCenter(corner));
    cam.up.set(0, 1, 0);
    if (Math.abs(sd.y) > 0.98) cam.up.set(0, 0, 1);
    cam.lookAt(box.getCenter(corner));
    cam.updateMatrixWorld();
    const inv = cam.matrixWorldInverse;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(inv);
      x0 = Math.min(x0, corner.x); x1 = Math.max(x1, corner.x); y0 = Math.min(y0, corner.y); y1 = Math.max(y1, corner.y);
      z0 = Math.min(z0, corner.z); z1 = Math.max(z1, corner.z);
    }
    // Snap to whole texels so the map doesn't shimmer as the sun moves slowly.
    const tx = (x1 - x0) / Math.max(1, c.size), ty = (y1 - y0) / Math.max(1, c.size);
    x0 = Math.floor(x0 / tx) * tx; y0 = Math.floor(y0 / ty) * ty;
    cam.left = x0; cam.right = x0 + tx * c.size; cam.bottom = y0; cam.top = y0 + ty * c.size;
    cam.near = Math.max(0.01, -z1 - 20); cam.far = -z0 + 1;
    cam.updateProjectionMatrix();
  }

  function drawCascade(c: Cascade, roots: [THREE.Object3D, boolean][]): boolean {
    if (!c.rt) return false;
    let n = 0;
    for (const [r, own] of roots) n += markCasters(r, own);
    if (!n) { restoreCasters(); return false; }
    // Casters that draw with their own material get the picture's lights and fog here too: only
    // depth is kept, and the same lights and fog mean the same program as in the picture (one
    // compile each, and no switching between two programs every frame). Lights added later (the
    // lanterns' lights) join here.
    for (const o of scene.children) if ((o as THREE.Light).isLight) o.layers.enable(SHADOW_LAYER);
    const prevOverride = scene.overrideMaterial;
    const prevBg = scene.background;
    scene.overrideMaterial = null;
    const prevTarget = gl.getRenderTarget();
    gl.setRenderTarget(c.rt);
    gl.clear();
    gl.render(scene, c.cam);
    gl.setRenderTarget(prevTarget);
    scene.overrideMaterial = prevOverride;
    scene.background = prevBg;
    restoreCasters();
    return true;
  }
  function restoreCasters(): void {
    for (const [m, mat] of swapped) m.material = mat;
    swapped.length = 0;
  }

  function propShadowPass(): void {
    if (u.uSunDir.value.y <= 0.02) { u.uPropShadowOn.value = 0; u.uPropShadowOn2.value = 0; return; }
    // Near: things on the plot and the scenery right next to it.
    if (nearC.rt) {
      fitCascade(nearC, nearC.box);
      const roots: [THREE.Object3D, boolean][] = world.casters.map((c) => [c, false]);
      if (props) roots.push([props.group, true]);
      const ok = drawCascade(nearC, roots);
      u.uPropShadowOn.value = ok ? 1 : 0;
      if (ok) u.uPropShadowMatrix.value.multiplyMatrices(nearC.cam.projectionMatrix, nearC.cam.matrixWorldInverse);
    }
    // Wide: only the scenery, only when needed.
    if (wideC.rt && (wideDirty || sunMovedWide())) {
      wideDirty = false;
      fitCascade(wideC, wideC.box);
      const ok = drawCascade(wideC, world.casters.map((c) => [c, false]));
      u.uPropShadowOn2.value = ok ? 1 : 0;
      if (ok) u.uPropShadowMatrix2.value.multiplyMatrices(wideC.cam.projectionMatrix, wideC.cam.matrixWorldInverse);
    }
  }
  const lastSunWide = new THREE.Vector3();
  function sunMovedWide(): boolean {
    const moved = lastSunWide.distanceToSquared(u.uSunDir.value) > 4e-6;
    if (moved) lastSunWide.copy(u.uSunDir.value);
    return moved;
  }

  // ---- State.
  let beach: BeachId = sim.beach ?? "dunes";
  let look: Look = LOOKS[beach];
  let tod: number | null = null;
  const light: Light = lightAt(look, null);
  let quality: Quality = "medium";
  let auto = true;
  /** Battery saver: the lowest level, held (the player's own choice waits in `wanted`). */
  let saver = false;
  let wanted: Quality | "auto" = "auto";
  let q = 1;
  let time = 0;
  let first = true;
  let frameNo = 0;
  let inputOn = true;
  const lastSun = new THREE.Vector3();
  const tracked: Tracked[] = [];
  const landed: { t0: number; power: number; phase: number }[] = [];
  /** Fronts the sim has taken over at the plot's seaward edge, still rolling on beside the plot. */
  const rolling: Tracked[] = [];
  const offs: (() => void)[] = [];
  let runupMem = 0;
  let perfLast = 0, wasIdle = false;
  // Last step of auto quality: low and still slow drops the pixel ratio to 1.
  let lowDpr = false;
  // The picture's resolution follows what the device manages (pacer.ts).
  const pacer = createPacer((at) => dprCap() * SCALES[at] > MIN_RATIO);
  /** A fixed resolution scale (for pictures and tests), or null: adapt. */
  let scalePinned: number | null = null;
  let width = 0, height = 0;

  function applyLookStatics(): void {
    const c = (hex: number) => new THREE.Color(hex);
    u.uSandDry.value.copy(c(look.sandDry)); u.uSandDamp.value.copy(c(look.sandDamp));
    u.uSandWet.value.copy(c(look.sandWet)); u.uSandSpeck.value.copy(c(look.sandSpeck));
    u.uGrain.value = look.grain; u.uGlitter.value = look.glitter; u.uSheen.value = look.sheen ?? 0; u.uGlitterTint.value.copy(c(look.glitterTint));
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
    detail.setQuality(q);
    post.setQuality(q);
    terrain.build(beach, q);
    sky.setQuality(q);
    world.build(beach, look, q);
    plotData.setShadeQuality(q);
    setShadowSize(nearC, q === 0 ? 1024 : q === 1 ? 1536 : 2048);
    setShadowSize(wideC, q === 0 ? 0 : q === 1 ? 1024 : 2048);
    syncShadowUniforms();
    wideDirty = true;
    // A new level costs differently: start again from the full resolution.
    pacer.restart(4);
    updateHut();
    resize();
  }

  // The hut (and its deck, stairs and flag): the camera stays out of it and never looks through it.
  const hutBounds = new THREE.Box3();
  function updateHut(): void {
    const b = world.hut.box;
    u.uHutMin.value.copy(b.min); u.uHutMax.value.copy(b.max);
    world.hut.group.updateMatrixWorld(true);
    hutBounds.setFromObject(world.hut.group).union(b);
    if (hutBounds.isEmpty()) rig.obstacles = [];
    else {
      // The flagpole and lamps are thin: keep the solid part (a little below the very top).
      hutBounds.max.y = Math.min(hutBounds.max.y, b.max.y + 0.6);
      rig.obstacles = [hutBounds];
    }
    wideDirty = true;
  }

  function dprCap(): number {
    const dpr = window.devicePixelRatio || 1;
    const cap = q === 0 ? (lowDpr ? 1 : Math.min(Math.max(dpr, 1), 1.5)) : q === 1 ? Math.min(dpr, 1.75) : Math.min(dpr, 2);
    return saver ? Math.min(cap, 1.5) : cap;
  }

  function resize(): void {
    const w = Math.max(1, canvas.clientWidth || window.innerWidth), h = Math.max(1, canvas.clientHeight || window.innerHeight);
    width = w; height = h;
    const cap = dprCap();
    gl.setPixelRatio(Math.min(cap, Math.max(MIN_RATIO, cap * (scalePinned ?? pacer.scale))));
    gl.setSize(w, h, false);
    const pr = gl.getPixelRatio();
    // On a dense picture two samples per pixel smooth the edges as well as four on a coarse one.
    post.setSamples(pr >= 1.5 ? 2 : 4);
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
    // Where the simulated water ends: beyond it the plot's water is drawn as open sea.
    const edge = sea.edge ?? HALF;
    u.uEdge.value = edge;
    terrain.setEdge(edge);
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
    // The sim takes a front over at the edge of its water (sea.edge). Beside the plot the sea is
    // still drawn here: the front rolls on there until it reaches the beach (z = HALF), in the
    // sea.toBeach seconds the sim's water takes for it, then lands and runs up. (With the edge at
    // HALF it lands at once.)
    const toBeach = sea.toBeach ?? 0;
    tracked.forEach((t, i) => {
      if (used.has(i) || t.z > edge + 4) return;
      if (edge > HALF + 0.01 && toBeach > 0) rolling.push({ ...t, z: Math.min(t.z, edge), speed: (edge - HALF) / toBeach });
      else rolling.push({ ...t, z: HALF });
    });
    for (let i = rolling.length - 1; i >= 0; i--) {
      const r = rolling[i];
      r.z -= r.speed * dt;
      if (r.z <= HALF) {
        landed.push({ t0: time, power: r.power, phase: r.phase });
        runupMem = Math.max(runupMem, r.power * 0.3);
        rolling.splice(i, 1);
      }
    }
    tracked.length = 0;
    tracked.push(...now);
    while (landed.length > 4 || (landed.length && time - landed[0].t0 > 12)) landed.shift();
    const fr = u.uFronts.value;
    for (let i = 0; i < 8; i++) {
      const t = i < tracked.length ? tracked[i] : rolling[i - tracked.length];
      if (t) {
        // Grow in from where the sim spawns them, so they never pop up.
        const grow = THREE.MathUtils.smoothstep(Z_MAX + WAVE_RUNUP + 0.5 - t.z, 0, 5);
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
    // half-depth kept sharp around the focus (m; title: the castle's own radius), blur scale and
    // max (fractions of the picture height). Play keeps a whole 5 m castle sharp; the blur starts
    // beyond it.
    play: [4.6, 0.009, 0.0062],
    visit: [4.4, 0.011, 0.007],
    title: [0, 0.06, 0.013],
    photo: [3.4, 0.02, 0.01],
  };
  const dofNow = { band: 4.6, scale: 0.009, max: 0.0062 };
  const dofOpts: DofOpts = { focus: 10, band: 0.2, scale: 0.02, max: 0.012 };
  const grade: GradeOpts = { saturation: 1, contrast: 0, split: 0, lift: 0, shadowTint: new THREE.Color(), highTint: new THREE.Color() };
  const fwd = new THREE.Vector3();

  function updateDof(dt: number): void {
    const want = DOF[rig.mode];
    const k = dt > 0 ? 1 - Math.exp(-dt * 3) : 1;
    const band = rig.mode === "title" ? rig.titleRadius * 0.8 : want[0];
    dofNow.band += (band - dofNow.band) * k;
    dofNow.scale += (want[1] - dofNow.scale) * k;
    dofNow.max += (want[2] - dofNow.max) * k;
  }
  function dofFor(cam: THREE.PerspectiveCamera): DofOpts | null {
    if (q === 0) return null;
    cam.getWorldDirection(fwd);
    dofOpts.focus = Math.max(0.5, fwd.dot(rig.focus.clone().sub(cam.position)));
    // The sharp zone in metres around the focus, as relative defocus; close up it never gets
    // narrower than a third of the distance, so what you build on stays sharp.
    dofOpts.band = Math.max(dofNow.band / dofOpts.focus, 0.33 * Math.min(1, 8 / dofOpts.focus));
    dofOpts.scale = dofNow.scale; dofOpts.max = dofNow.max;
    return dofOpts;
  }

  /** The title's framing: a lens shift so the focus sits off-centre (where the menu leaves room). */
  function applyViewOffset(cam: THREE.PerspectiveCamera): void {
    const ox = -rig.frameX / 2, oy = rig.frameY / 2;
    if (Math.abs(ox) < 1e-4 && Math.abs(oy) < 1e-4) { if (cam.view?.enabled) { cam.clearViewOffset(); } return; }
    // (setViewOffset sets the camera's aspect from the full size: give it the real shape.)
    const a = cam.aspect;
    cam.setViewOffset(a, 1, ox * a, oy, a, 1);
  }

  /** The things nearest the focus that stand on the sand or in the water, for the shaders. */
  const thingSlots: { d: number; x: number; z: number; r: number; h: number }[] = [];
  function updateThings(): void {
    thingSlots.length = 0;
    const fx = rig.focus.x, fz = rig.focus.z;
    for (const t of sim.things) {
      if (t.state === "buried" || t.state === "gone") continue;
      let def;
      try { def = thingDef(t.kind); } catch { continue; }
      const sc = t.scale || 1;
      const fallen = t.state === "fallen" || t.tilt > 0.6;
      const r = def.radius * sc * (fallen ? 1.3 : 1);
      const h = (fallen ? Math.min(def.height, def.radius * 2) : def.height) * sc * (t.integrity ?? 1);
      if (r < 0.03 || h <= 0) continue;
      // Hovering above the ground (carried, floating high): no contact.
      let gy = t.y;
      try { gy = sim.groundAt(t.x, t.z); } catch { /* */ }
      const water = Math.max(0, (() => { try { return sim.waterAt(t.x, t.z); } catch { return 0; } })());
      if (t.y - gy - water > 0.15) continue;
      thingSlots.push({ d: Math.hypot(t.x - fx, t.z - fz), x: t.x, z: t.z, r, h: Math.max(0.01, h) });
    }
    thingSlots.sort((a, b) => a.d - b.d);
    const arr = u.uThings.value;
    for (let i = 0; i < arr.length; i++) {
      const t = thingSlots[i];
      if (t) arr[i].set(t.x, t.z, t.r, t.h); else arr[i].set(0, 0, 0, 0);
    }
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
    wideDirty = true;
  }

  // ---- Start.
  applyLookStatics();
  setQualityLevel(guessQuality(gl));
  applyLight();

  function applyQuality(qq: Quality | "auto"): void {
    auto = qq === "auto";
    if (lowDpr) { lowDpr = false; resize(); }
    const next = qq === "auto" ? guessQuality(gl) : qq;
    // (The start already set up the guessed level: the same level again would only build it twice.)
    if (next !== quality) setQualityLevel(next);
  }

  const renderer: Renderer = {
    get quality() { return quality; },
    setQuality(qq) {
      wanted = qq;
      if (!saver) applyQuality(qq);
    },
    setSaver(on) {
      if (on === saver) return;
      saver = on;
      if (on) {
        // The lowest level, and the automatic steps leave it alone.
        auto = false; lowDpr = false;
        if (quality !== "low") setQualityLevel("low"); else resize();
      } else {
        applyQuality(wanted);
        resize();
      }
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
    frame(dt, idle = false, fps = 60) {
      // The real time the last frame took (dt is capped and may be the game's own clock), as if
      // the caller aimed for 60 pictures a second (the title draws 30: twice the time is as smooth).
      const nowMs = performance.now();
      const real = perfLast && !document.hidden && !idle && !wasIdle ? ((nowMs - perfLast) / 1000) * Math.min(1, fps / 60) : 0;
      perfLast = nowMs; wasIdle = idle;
      gl.info.reset();
      time += dt;
      frameNo++;
      u.uTime.value = time;
      env.time = time;

      if (first && sim.beach && sim.beach !== beach) setBeach(sim.beach);
      const first0 = first;
      // (Low sends the water every other picture; at 30 pictures a second that would be too few.)
      plotData.sync(gl, first, q === 0 && fps > 40 ? 2 : 1);
      terrain.setTiles(plotData.tiles, plotData.tilesVersion);
      u.uPlotTop.value = plotData.maxHeight + 0.02;
      first = false;
      applyLight();
      updateSea(dt);

      rig.sun.copy(light.sunDir);
      rig.update(dt, camera, sim);
      applyViewOffset(camera);
      updateDof(dt);
      updateThings();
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
      // The shared darkness (DARKNESS in lights.ts): everything lights its flames by it.
      const dark = darknessOf(light.sunDir.y, look.night);
      u.uLightAmt.value = dark;
      world.update(time, look.wind[0], look.wind[1], { sun: light.sun, horizon: light.horizon, night: look.night });

      // Warm lights: stronger the darker it is.
      updateLights(sim, time, dark, rig.focus, u.uLightPos.value, u.uLightCol.value);

      // Every other frame is plenty for the shadows of things that sway and walk (every frame when
      // only 30 are drawn a second).
      if (frameNo % 2 === 0 || first0 || fps <= 40) propShadowPass();
      plotData.bakeShade(gl, sunMovedSince());
      renderScene(null, false);

      // Auto quality: step down when frames stay slow for a while.
      // Smooth first: the resolution follows the device at every level (pacer.ts). With the level
      // on "auto", a device that is still slow at a clearly lower resolution steps a level down.
      if (scalePinned === null && pacer.tick(real)) resize();
      if (auto && pacer.spent && !pacer.trying) {
        if (pacer.slowFor > 4 && q > 0) { setQualityLevel(q === 2 ? "medium" : "low"); console.info("[render] quality stepped down to", quality); }
        else if (pacer.slowFor > 6 && q === 0 && !lowDpr && (window.devicePixelRatio || 1) > 1) { lowDpr = true; pacer.pause(4); resize(); console.info("[render] pixel ratio lowered to 1"); }
      }
    },
    resize,
    warmUp() {
      // The shader programs the first picture needs: the visible things the camera sees, the depth
      // material of the shadow pass, the plot's bakes and the passes after the scene. Compiling is
      // only started here (the GPU works on it while the page gets ready); three checks each program
      // when it is first drawn with.
      const waits: Promise<unknown>[] = [];
      // Where the device compiles in the background (KHR_parallel_shader_compile) the start waits
      // until the programs are ready; elsewhere they are only started early.
      const parallel = gl.extensions.has("KHR_parallel_shader_compile");
      const compile: Compile = (o, cam, rt, target) => {
        const was = gl.getRenderTarget();
        gl.setRenderTarget(rt);
        try {
          if (parallel) return gl.compileAsync(o, cam, target ?? null);
          gl.compile(o, cam, target ?? null);
          return Promise.resolve();
        } finally { gl.setRenderTarget(was); }
      };
      // The scene is drawn into the post chain's own target (any target gives the same programs).
      const sceneRT = post.hdr ? nearC.rt : null;
      try {
        applyLight();
        // The things on the beach and their environment map, as the first picture has them.
        props?.update(0);
        camera.updateMatrixWorld();
        const seen = new Set<THREE.Material>();
        scene.traverseVisible((o) => {
          const m = o as THREE.Mesh;
          if (!(m.isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite)) return;
          if (!o.layers.test(camera.layers)) return;
          const mats = (Array.isArray(m.material) ? m.material : [m.material]).filter((x) => x && !seen.has(x));
          if (!mats.length) return;
          for (const x of mats) seen.add(x);
          waits.push(compile(o, camera, sceneRT, scene));
          // What it throws its shadow with.
          const d = (mats[0].userData.depth as THREE.Material | undefined);
          if (d && nearC.rt) { const was = m.material; m.material = d; waits.push(compile(o, nearC.cam, nearC.rt, scene)); m.material = was; }
        });
        const probe = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), depthMat);
        probe.layers.set(SHADOW_LAYER);
        if (nearC.rt) waits.push(compile(probe, nearC.cam, nearC.rt, scene).finally(() => probe.geometry.dispose()));
        waits.push(plotData.warmUp(compile), post.warmUp(compile));
        // Off to the GPU now, not at the end of this task.
        gl.getContext().flush();
      } catch (e) { console.warn("[render] warm-up", e); }
      // Never hold the start for long on a device that keeps a shader waiting.
      return Promise.race([Promise.all(waits).then(() => undefined, () => undefined), new Promise<void>((r) => setTimeout(r, 5000))]);
    },
    async capture(w, h, type = "image/jpeg", quality = 0.9, frame = false) {
      const restore = cursor.hideNow();
      const prevAspect = camera.aspect, prevFov = camera.fov;
      // The picture's own shape: refit the lens and place the camera for it (no easing), without
      // the title's lens shift.
      fitCamera(camera, w / h);
      const fx = rig.frameX, fy = rig.frameY;
      rig.frameX = 0; rig.frameY = 0;
      const unframe = frame ? rig.frameCastle(camera, sim) : null;
      rig.update(0, camera, sim);
      applyViewOffset(camera);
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
      camera.aspect = prevAspect; camera.fov = prevFov;
      fitCamera(camera, prevAspect);
      rig.frameX = fx; rig.frameY = fy;
      unframe?.();
      rig.update(0, camera, sim);
      applyViewOffset(camera);
      restore();
      return new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("render: capture failed"))), type, quality));
    },
    thingIcon(kind: ThingKind, variant = 0, size = 96) { return icons.thing(kind, variant, size); },
    moldIcon(mold: MoldId, size = 96) { return icons.mold(mold, size, u.uSandDry.value.clone()); },
    setCrab(on: boolean, shell: CrabShellId) { try { props?.setCrab(on, shell); } catch (e) { console.error(e); } },
    dispose() {
      for (const off of offs) off();
      input.dispose();
      cursor.dispose();
      try { props?.dispose(); } catch { /* */ }
      try { fx?.dispose(); } catch { /* */ }
      detail.dispose(); terrain.dispose(); sky.dispose(); world.dispose(); plotData.dispose(); post.dispose(); icons.dispose();
      nearC.rt?.dispose(); wideC.rt?.dispose(); depthMat.dispose();
      gl.dispose();
    },
  };
  // What the ground feels goes through the camera: a tower coming down, a big wave, the flag's fall,
  // a mold pressed into the sand. Small on purpose (a few pixels), and never on the title.
  const played = () => rig.mode === "play" || rig.mode === "photo";
  offs.push(
    bus.on("sim:collapse", (e) => {
      if (!played()) return;
      const away = Math.hypot(e.x - rig.focus.x, e.z - rig.focus.z);
      rig.shake(Math.min(0.55, 0.12 + e.volume * 2.4) * THREE.MathUtils.clamp(1.3 - away / 9, 0.2, 1));
    }),
    bus.on("sim:wave", (e) => { if (played() && e.power > 0.45) rig.shake(Math.min(0.45, 0.12 + (e.power - 0.45) * 0.5)); }),
    bus.on("sim:thing", (e) => { if (played() && e.kind === "flag" && e.what === "fell") rig.shake(0.5); }),
    bus.on("game:stamp", (e) => { if (e.ok) rig.thud(Math.min(1, 0.3 + e.radius * 0.45)); }),
  );
  resize();
  // For the dev harness and tinkering in the console (not part of the contract).
  Object.defineProperty(renderer, "__debug", {
    value: {
      rig, u, scene, camera, gl, plotData,
      /** Fix the resolution scale (1: full) for pictures and tests; null lets it adapt again. */
      setScale(v: number | null) { scalePinned = v; resize(); },
      scale: () => ({ at: pacer.at, scale: scalePinned ?? pacer.scale, ratio: gl.getPixelRatio(), avg: pacer.avg }),
      info: () => ({ calls: gl.info.render.calls, triangles: gl.info.render.triangles, programs: gl.info.programs?.length ?? 0, quality, saver, auto }),
    },
  });
  return renderer;
}
