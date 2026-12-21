// Dev harness for the props and effects. Open /dev/props.html with a view:
//   ?view=grid&set=all|decor|dunes|lagoon|nordic|moonlit|volcanic   every model on a turntable
//   ?view=one&kind=compass                                           one model, close
//   ?view=flags                                                      the ten flags in the wind
//   ?view=pieces                                                     arch and bridge crumbling
//   ?view=crab&shell=spiral                                          the hermit crab, with buttons
//   ?view=fx&fire=pour                                               effects (fire repeats one)
//   ?view=scene                                                      a little castle scene
// Common: &beach=dunes &night=0..1 &wind=3 &still=1 (no turntable) &q=low|medium|high &ghost=1
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { createBus } from "../src/core/bus";
import type { RenderCtx, RenderEnv, Sim, Thing, ThingState, Quality } from "../src/core/contracts";
import { BEACHES, CRAB_SHELLS, FLAGS, THING_KINDS, THINGS, TREASURES, type BeachId, type BrushKind, type CrabShellId, type ThingKind, treasuresOf } from "../src/core/catalog";
import { HALF, LOW_TIDE, N, cellX, cellZ, clamp, colOf, rowOf } from "../src/core/constants";
import { beachProfile } from "../src/core/beachProfile";
import { createProps } from "../src/render/props";
import { createFx } from "../src/render/fx";
import { MISSING, looksOf } from "../src/render/props/models";
import { crabModel } from "../src/render/props/crab";

const Q = new URLSearchParams(location.search);
const view = Q.get("view") ?? "grid";
const beach = (Q.get("beach") ?? "dunes") as BeachId;
const night = Number(Q.get("night") ?? (beach === "moonlit" ? 1 : 0));
const still = Q.get("still") === "1";
const quality = (Q.get("q") ?? "high") as Quality;
const windSpeed = Number(Q.get("wind") ?? 3.5);

// ---------------------------------------------------------------------------------------------
// Light per beach (a stand-in for the renderer's own)
// ---------------------------------------------------------------------------------------------
const LOOKS: Record<BeachId, { sky: number; sun: number; fog: number; dry: number; wet: number; sunDir: [number, number, number] }> = {
  dunes: { sky: 0x9fb8c8, sun: 0xffc488, fog: 0xe9c9a4, dry: 0xe2c193, wet: 0xa8875c, sunDir: [0.35, 0.32, 0.88] },
  lagoon: { sky: 0x9fd0e0, sun: 0xfff0d6, fog: 0xdcefee, dry: 0xf3ead8, wet: 0xc9b99a, sunDir: [0.4, 0.55, 0.7] },
  nordic: { sky: 0x9aa4ab, sun: 0xe6e2da, fog: 0xb9c0c2, dry: 0x9c958a, wet: 0x5f5a53, sunDir: [-0.3, 0.4, 0.86] },
  moonlit: { sky: 0x22304f, sun: 0x9fb4e0, fog: 0x1b2540, dry: 0xb9b3a6, wet: 0x6f6a62, sunDir: [0.2, 0.5, 0.84] },
  volcanic: { sky: 0x8a5a5a, sun: 0xff8a50, fog: 0x8a4f45, dry: 0x3b3735, wet: 0x1f1d1c, sunDir: [0.5, 0.25, 0.83] },
  coral: { sky: 0xa8d8e8, sun: 0xfff0e6, fog: 0xf0dce0, dry: 0xf6d2c8, wet: 0xb07470, sunDir: [0.4, 0.5, 0.76] },
  delta: { sky: 0x9cc0e0, sun: 0xfff0d4, fog: 0xf0dcb4, dry: 0xe8a070, wet: 0x80402a, sunDir: [-0.4, 0.45, 0.8] },
};
const look = LOOKS[beach];
const lin = (hex: number) => new THREE.Color().setHex(hex);

const env: RenderEnv = {
  sunDir: new THREE.Vector3(...look.sunDir).normalize(),
  sunColor: lin(look.sun).lerp(new THREE.Color(0.55, 0.65, 0.95), night * 0.6),
  skyColor: lin(look.sky).multiplyScalar(1 - night * 0.6),
  fogColor: lin(look.fog).multiplyScalar(1 - night * 0.5),
  sandDry: lin(look.dry),
  sandWet: lin(look.wet),
  night,
  windX: windSpeed * 0.9,
  windZ: windSpeed * -0.3,
  time: 0,
  quality,
};

// ---------------------------------------------------------------------------------------------
// A small fake simulation: the untouched beach, a still sea, and a list of things
// ---------------------------------------------------------------------------------------------
const flat = view === "grid" || view === "one" || view === "pieces" || view === "flags" || view === "sheet";
const fields = {
  base: new Float32Array(N * N), bed: new Float32Array(N * N), ground: new Float32Array(N * N), moist: new Float32Array(N * N),
  pack: new Float32Array(N * N), water: new Float32Array(N * N), vx: new Float32Array(N * N), vz: new Float32Array(N * N),
  foam: new Float32Array(N * N), silt: new Float32Array(N * N),
};
const sea = { level: LOW_TIDE, target: LOW_TIDE, swell: 0.2, fronts: [] as never[] };
function profile(x: number, z: number) { return flat ? 0 : beachProfile(beach, x, z); }
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const h = profile(cellX(i), cellZ(j));
  const k = j * N + i;
  fields.base[k] = fields.ground[k] = h;
  fields.moist[k] = clamp((LOW_TIDE + 0.35 - h) * 3, 0.05, 1);
}
function groundAt(x: number, z: number): number {
  const fi = colOf(x) - 0.5, fj = rowOf(z) - 0.5;
  if (fi < 0 || fj < 0 || fi > N - 1 || fj > N - 1) return profile(x, z);
  const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j;
  const g = fields.ground, i1 = Math.min(N - 1, i + 1), j1 = Math.min(N - 1, j + 1);
  return (g[j * N + i] * (1 - u) + g[j * N + i1] * u) * (1 - v) + (g[j1 * N + i] * (1 - u) + g[j1 * N + i1] * u) * v;
}
const things: Thing[] = [];
let nextId = 1;
const sim = {
  fields, sea, things, beach, time: 0, waterActive: false,
  groundAt,
  waterAt: (x: number, z: number) => Math.max(0, sea.level - groundAt(x, z)),
  addThing(spec: { kind: ThingKind; variant?: number; x: number; z: number; rot?: number; scale?: number; buried?: number }) {
    const t: Thing = { id: nextId++, kind: spec.kind, variant: spec.variant ?? 0, x: spec.x, y: groundAt(spec.x, spec.z), z: spec.z, rot: spec.rot ?? 0, scale: spec.scale ?? 1, tilt: 0, tiltDir: 0, state: spec.buried ? "buried" : "ok", integrity: 1 };
    things.push(t);
    return t.id;
  },
  removeThing(id: number) { const i = things.findIndex((t) => t.id === id); if (i >= 0) things.splice(i, 1); },
  unbury() { },
  thing(id: number) { return things.find((t) => t.id === id); },
} as unknown as Sim & { addThing(s: object): number };

/** Raise a mound (for the crab to climb and the fx to land on). */
function mound(x: number, z: number, r: number, h: number) {
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const d = Math.hypot(cellX(i) - x, cellZ(j) - z) / r;
    if (d < 1) fields.ground[j * N + i] += h * (Math.cos(d * Math.PI) * 0.5 + 0.5);
  }
}

// ---------------------------------------------------------------------------------------------
// Three: renderer, light, a sand ground and a sea
// ---------------------------------------------------------------------------------------------
const canvas = document.getElementById("c") as HTMLCanvasElement;
const gl = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
gl.setPixelRatio(Math.min(2, devicePixelRatio));
gl.setSize(innerWidth, innerHeight);
gl.shadowMap.enabled = true;
gl.shadowMap.type = THREE.PCFShadowMap;
gl.toneMapping = THREE.ACESFilmicToneMapping;
gl.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
scene.background = env.fogColor.clone().lerp(env.skyColor, 0.5);
scene.fog = new THREE.Fog(env.fogColor, 18, 60);
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.01, 200);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;

const hemi = new THREE.HemisphereLight(env.skyColor, env.sandDry.clone().multiplyScalar(0.5), 1.1 - night * 0.6);
const sun = new THREE.DirectionalLight(env.sunColor, 3.2 * (1 - night * 0.75));
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.01;
scene.add(hemi, sun, sun.target);

function aimShadow(cx: number, cz: number, size: number) {
  sun.target.position.set(cx, 0, cz);
  sun.position.copy(env.sunDir).multiplyScalar(12).add(sun.target.position);
  const c = sun.shadow.camera;
  c.left = -size; c.right = size; c.top = size; c.bottom = -size; c.near = 0.1; c.far = 40;
  c.updateProjectionMatrix();
}

// Ground: sand with grain, a little darker and shinier where wet.
const sandTex = (() => {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 256;
  const c = cv.getContext("2d")!;
  c.fillStyle = "#fff"; c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) {
    const v = 200 + Math.random() * 55;
    c.fillStyle = `rgb(${v},${v},${v})`;
    c.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 1.5);
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(60, 60);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
const groundGeo = new THREE.PlaneGeometry(30, 30, 300, 300).rotateX(-Math.PI / 2);
const groundCol = new Float32Array(groundGeo.attributes.position.count * 3);
groundGeo.setAttribute("color", new THREE.BufferAttribute(groundCol, 3));
function refreshGround() {
  const p = groundGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), y = groundAt(x, z);
    p.setY(i, y);
    const wet = clamp((sea.level + 0.25 - y) * 4, 0, 1);
    const c = env.sandDry.clone().lerp(env.sandWet, wet);
    groundCol[i * 3] = c.r; groundCol[i * 3 + 1] = c.g; groundCol[i * 3 + 2] = c.b;
  }
  p.needsUpdate = true;
  groundGeo.attributes.color.needsUpdate = true;
  groundGeo.computeVertexNormals();
}
refreshGround();
const ground = new THREE.Mesh(groundGeo, new THREE.MeshStandardMaterial({ vertexColors: true, map: sandTex, roughness: 0.95 }));
ground.receiveShadow = true;
scene.add(ground);
const water = new THREE.Mesh(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: beach === "lagoon" ? 0x3fb5b0 : 0x2f6f78, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.82 }));
water.position.y = sea.level;
water.visible = !flat;
scene.add(water);

// ---------------------------------------------------------------------------------------------
// Props and effects
// ---------------------------------------------------------------------------------------------
const bus = createBus();
const ctx: RenderCtx = { scene, camera, gl, sim, bus, env };
const props = createProps(ctx);
const fx = createFx(ctx);
scene.add(props.group, fx.group);
if (MISSING.length) console.warn("models missing:", MISSING.join(", "));

const labels = document.getElementById("labels")!;
const bar = document.getElementById("bar")!;
const info = document.getElementById("info")!;
const labelled: { obj: THREE.Object3D; el: HTMLDivElement; y: number }[] = [];
function label(text: string, obj: THREE.Object3D, y: number) {
  const el = document.createElement("div");
  el.textContent = text;
  labels.appendChild(el);
  labelled.push({ obj, el, y });
}
function button(text: string, fn: () => void) {
  const b = document.createElement("button");
  b.textContent = text;
  b.onclick = fn;
  bar.appendChild(b);
}
for (const v of ["grid", "flags", "pieces", "crab", "fx", "scene"]) {
  const a = document.createElement("a");
  a.textContent = v;
  a.href = `?view=${v}&beach=${beach}`;
  if (v === view) a.className = "on";
  bar.appendChild(a);
}

/** Models shown directly (not through the sim): the turntable grid. */
const turntable: THREE.Object3D[] = [];
let update: (dt: number) => void = () => {};

// ---------------------------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------------------------
let sheet: { obj: THREE.Object3D; r: number; cy: number }[] | null = null;
if (view === "sheet" && Q.get("set") === "crabs") {
  // The crab in each of its shells.
  sheet = CRAB_SHELLS.map((sh, i) => {
    const o = crabModel(sh);
    o.visible = false;
    scene.add(o);
    const el = document.createElement("div");
    el.textContent = sh;
    labels.appendChild(el);
    el.style.left = (((i % 3) + 0.5) * innerWidth) / 3 + "px";
    el.style.top = ((Math.floor(i / 3) + 1) * innerHeight) / 2 - 16 + "px";
    const sph = new THREE.Box3().setFromObject(o).getBoundingSphere(new THREE.Sphere());
    return { obj: o, r: sph.radius, cy: sph.center.y };
  });
  (sheet as any).cols = 3; (sheet as any).rows = 2;
} else if (view === "sheet") {
  // A contact sheet: every model in its own little frame, framed to its size.
  const set = Q.get("set") ?? "all";
  const variant = Number(Q.get("variant") ?? 0);
  // set=garden: every garden thing in every look; set=treasures: all forty; set=kinds&kinds=a,b:1,c
  const GARDEN: ThingKind[] = ["torch", "marram", "thrift", "daisies", "sea_lavender", "poppies", "shrub", "little_pine", "kelp", "coral_fan", "coral_dome", "fence", "beach_ball"];
  const items: [ThingKind, number][] =
    set === "garden" ? GARDEN.flatMap((k) => Array.from({ length: looksOf(k) }, (_, v) => [k, v] as [ThingKind, number])) :
    set === "kinds" ? (Q.get("kinds") ?? "").split(",").map((s) => { const [k, v] = s.split(":"); return [k as ThingKind, Number(v ?? 0)]; }) :
    (set === "all" ? THING_KINDS : set === "treasures" ? TREASURES : set === "decor" ? THING_KINDS.filter((k) => !TREASURES.includes(k)) : treasuresOf(set as BeachId)).map((k) => [k, variant]);
  const kinds = items.map((i) => i[0]);
  sheet = items.map(([k, v]) => {
    const o = Q.get("ghost") === "1" ? props.ghost(k, v) : props.build(k, v);
    o.visible = false;
    scene.add(o);
    const box = new THREE.Box3().setFromObject(o);
    const sph = box.getBoundingSphere(new THREE.Sphere());
    return { obj: o, r: sph.radius, cy: sph.center.y };
  });
  const cols = Math.ceil(Math.sqrt(kinds.length * (innerWidth / innerHeight)));
  const rows = Math.ceil(kinds.length / cols);
  kinds.forEach((k, i) => {
    const el = document.createElement("div");
    el.textContent = set === "garden" || set === "kinds" ? `${k} ${items[i][1]}` : k;
    el.style.left = (((i % cols) + 0.5) * innerWidth) / cols + "px";
    el.style.top = ((Math.floor(i / cols) + 1) * innerHeight) / rows - 16 + "px";
    labels.appendChild(el);
  });
  (sheet as any).cols = cols; (sheet as any).rows = rows;
  update = (dt) => { if (!still) for (const c of sheet!) c.obj.rotation.y += dt * 0.5; };
} else if (view === "grid" || view === "one") {
  const set = Q.get("set") ?? "all";
  let kinds: ThingKind[] =
    view === "one" ? [Q.get("kind") as ThingKind] :
    set === "all" ? THING_KINDS :
    set === "decor" ? THING_KINDS.filter((k) => !TREASURES.includes(k)) :
    treasuresOf(set as BeachId);
  const ghost = Q.get("ghost") === "1";
  // Lay them out in rows, spaced by size.
  const cols = view === "one" ? 1 : Math.ceil(Math.sqrt(kinds.length * 1.6));
  let x = 0, z = 0, rowH = 0, maxX = 0;
  const cells: { k: ThingKind; x: number; z: number; s: number }[] = [];
  kinds.forEach((k, i) => {
    const d = THINGS[k];
    const s = Math.max(0.12, d.radius * 2.4, d.height * 1.3);
    if (i % cols === 0 && i) { z += rowH; x = 0; rowH = 0; }
    cells.push({ k, x: x + s / 2, z: z + s / 2, s });
    x += s; rowH = Math.max(rowH, s + 0.06); maxX = Math.max(maxX, x);
  });
  const W = maxX, D = z + rowH;
  for (const c of cells) {
    const o = ghost ? props.ghost(c.k, 0) : props.build(c.k, Number(Q.get("variant") ?? 0));
    o.position.set(c.x - W / 2, 0, c.z - D / 2);
    scene.add(o);
    turntable.push(o);
    label(c.k, o, -0.005);
  }
  const span = Math.max(W, D);
  const dist = Number(Q.get("dist") ?? span * 1.05 + 0.15);
  camera.position.set(0, dist * 0.75, dist * 0.85);
  controls.target.set(0, view === "one" ? THINGS[kinds[0]].height * 0.4 : 0, 0.02 * span);
  aimShadow(0, 0, Math.max(1, span));
  update = (dt) => { if (!still) for (const o of turntable) o.rotation.y += dt * 0.5; };
  info.textContent = `${kinds.length} models` + (MISSING.length ? ` — missing: ${MISSING.join(", ")}` : "");
} else if (view === "flags") {
  FLAGS.forEach((f, i) => sim.addThing({ kind: "flag", variant: i, x: (i % 5) * 0.34 - 0.68, z: Math.floor(i / 5) * 0.42 - 0.2 }));
  things.forEach((t) => label(FLAGS[t.variant], fakeObj(t), -0.02));
  camera.position.set(0.1, 0.55, 1.6);
  controls.target.set(0, 0.28, 0);
  aimShadow(0, 0, 2);
  button("calm", () => { env.windX = 0.3; env.windZ = 0; });
  button("breeze", () => { env.windX = 3.5; env.windZ = -1; });
  button("gale", () => { env.windX = 9; env.windZ = -3; });
  button("fell one", () => { const t = things[3]; t.state = "fallen"; t.tilt = 1; t.tiltDir = 1.2; });
} else if (view === "pieces") {
  const ints = [1, 0.75, 0.5, 0.28];
  ints.forEach((v, i) => {
    const a = sim.addThing({ kind: "arch", x: -1.35 + i * 0.95, z: -0.4, rot: 0.25 });
    const b = sim.addThing({ kind: "bridge", x: -1.35 + i * 0.95, z: 0.55, rot: 0.25, scale: 0.7 });
    sim.thing(a)!.integrity = v; sim.thing(b)!.integrity = v;
    label(`integrity ${v}`, fakeObj(sim.thing(b)!), -0.06);
  });
  camera.position.set(0, 1.5, 3.4);
  controls.target.set(0, 0.15, 0.1);
  aimShadow(0, 0, 3);
  let crumble = false;
  button("crumble", () => { crumble = !crumble; });
  update = (dt) => { if (crumble) for (const t of things) { t.integrity = Math.max(0, t.integrity - dt * 0.08); if (t.integrity <= 0) t.integrity = 1; } };
} else if (view === "crab") {
  mound(0.6, -1.2, 0.5, 0.25);
  const shell = (Q.get("shell") ?? "spiral") as CrabShellId;
  props.setCrab(true, shell);
  sim.addThing({ kind: "old_coin", x: 0.4, z: -0.6, buried: 0.05 });
  sim.addThing({ kind: "flag", variant: 9, x: -0.6, z: -1.2 });
  sim.addThing({ kind: "rock", x: -0.3, z: -0.4 });
  const follow = Q.get("follow") !== "0";
  camera.position.set(0.0, 0.5, -1.2);
  controls.target.set(0, 0.0, -1.8);
  for (const s of CRAB_SHELLS) button(s, () => props.setCrab(true, s));
  button("cheer", () => bus.emit("game:crab", { mood: "cheer" }));
  button("scared", () => bus.emit("game:crab", { mood: "scared" }));
  button("dig", () => bus.emit("game:crab", { mood: "dig" }));
  button("curious", () => { const p = props.crabPosition()!; bus.emit("game:crab", { mood: "curious", x: p.x + 0.3, z: p.z + 0.2 }); });
  button("come here", () => bus.emit("game:crab", { x: 0, z: -1.5 }));
  button("stamp", () => { const p = props.crabPosition()!; bus.emit("game:stamp", { mold: "bucket", x: p.x + 0.5, y: groundAt(p.x + 0.5, p.z), z: p.z, radius: 0.12, ok: true }); });
  button("collapse", () => { const p = props.crabPosition()!; bus.emit("sim:collapse", { x: p.x + 0.3, z: p.z, volume: 0.01 }); });
  button("tide up", () => { sea.level += 0.15; water.position.y = sea.level; });
  button("tide down", () => { sea.level = LOW_TIDE; water.position.y = sea.level; });
  button("off/on", () => props.setCrab(!props.crabPosition(), shell));
  const at = new THREE.Vector3();
  const off = new THREE.Vector3(0.25, 0.22, 0.42).multiplyScalar(Number(Q.get("zoom") ?? 1));
  let first = true;
  update = () => {
    const p = props.crabPosition();
    if (p && follow) {
      at.set(p.x, p.y, p.z);
      if (first) { controls.target.copy(at); camera.position.copy(at).add(off); first = false; }
      const d = at.clone().sub(controls.target).multiplyScalar(0.08);
      controls.target.add(d);
      camera.position.add(d);
    }
  };
  aimShadow(0, -1.5, 3);
  const auto = Q.get("act");
  if (auto) setTimeout(() => (bar.querySelector(`button:nth-of-type(${[...bar.querySelectorAll("button")].findIndex((b) => b.textContent === auto) + 1})`) as HTMLButtonElement)?.click(), Number(Q.get("actAt") ?? 1500));
} else if (view === "fx") {
  mound(0, -0.3, 0.6, 0.18);
  const kinds: BrushKind[] = ["scoop", "pour", "pat", "carve", "trench", "water", "drip", "rake", "finger", "wall"];
  let holding: BrushKind | null = null;
  let moist = Number(Q.get("moist") ?? 0.2);
  let t0 = 0;
  for (const k of kinds) button(k, () => { holding = holding === k ? null : k; });
  button("moist", () => { moist = moist > 0.5 ? 0.15 : 0.7; });
  const fire: Record<string, () => void> = {
    stamp: () => bus.emit("game:stamp", { mold: "bucket", x: 0.4, y: groundAt(0.4, 0.2), z: 0.2, radius: 0.14, ok: true }),
    collapse: () => bus.emit("sim:collapse", { x: 0, z: -0.3, volume: 0.02 }),
    splash: () => bus.emit("sim:splash", { x: 0.2, z: HALF - 0.7, power: 0.8 }),
    wave: () => bus.emit("sim:wave", { power: 1 }),
    found: () => bus.emit("game:found", { kind: "gold_doubloon", variant: 0, x: -0.4, y: groundAt(-0.4, 0.2), z: 0.2, first: true, shells: 10 }),
    place: () => bus.emit("game:place", { kind: "rock", id: 0, x: -0.4, y: groundAt(-0.4, 0.4), z: 0.4 }),
  };
  for (const k of Object.keys(fire)) button(k, fire[k]);
  const auto = Q.get("fire");
  if (auto && kinds.includes(auto as BrushKind)) holding = auto as BrushKind;
  const sea2 = Q.get("cam") === "sea";
  camera.position.set(0.0, sea2 ? 1.2 : 0.9, sea2 ? HALF - 3 : 1.6);
  controls.target.set(0, 0.1, sea2 ? HALF : -0.2);
  aimShadow(0, 0, 3);
  update = (dt) => {
    t0 += dt;
    if (holding) {
      const x = Math.sin(t0 * 0.8) * 0.35, z = -0.3 + Math.cos(t0 * 0.6) * 0.15;
      bus.emit("game:stroke", { kind: holding, x, y: groundAt(x, z), z, radius: 0.12, amount: 0.8, moist, speed: 0.3 });
    }
    if (auto && fire[auto] && (t0 % 1.6) < dt) fire[auto]();
  };
} else if (view === "scene") {
  mound(-0.2, -1.4, 0.45, 0.32);
  mound(0.5, -1.2, 0.3, 0.22);
  const add = (kind: ThingKind, x: number, z: number, o: Partial<Thing> = {}) => {
    const id = sim.addThing({ kind, x, z, rot: o.rot ?? Math.random() * 6, variant: o.variant ?? 0 });
    const t = sim.thing(id)!;
    Object.assign(t, o);
    t.y = groundAt(t.x, t.z);
    return t;
  };
  add("flag", -0.2, -1.4, { variant: 1, rot: 0 });
  add("flag", 0.5, -1.2, { variant: 7, rot: 0 });
  add("arch", 0.15, -0.9, { rot: 0.1 });
  add("lantern", -0.8, -1.0);
  add("lantern", 0.95, -0.85);
  add("pinwheel", -0.7, -0.6);
  add("parasol", 1.3, -1.6);
  add("rock", 1.5, -0.4);
  add("chest", -1.3, -0.3);
  add("driftwood", -0.4, 0.1);
  add("shell_small", 0.3, -0.2, { variant: 2 });
  add("starfish", 0.6, 0.0);
  add("pebbles", -0.9, 0.25);
  add("seaweed", 0.9, 0.35);
  add("paper_boat", 0.2, 0.4);
  add("bottle", -0.2, 0.45);
  add("gold_doubloon", 1.0, -0.1);
  add("conch", -1.1, -1.4);
  add("old_coin", 0.1, -0.4, { state: "buried" as ThingState });
  add("flag", 1.1, 0.0, { variant: 3, state: "fallen" as ThingState, tilt: 1, tiltDir: 2.2 });
  // The garden around the castle.
  add("torch", -0.45, -0.95, { variant: 0 });
  add("torch", 0.55, -0.85, { variant: 1 });
  add("torch", 1.2, -1.15, { variant: 2 });
  add("marram", -1.0, -0.75, { variant: 0 });
  add("marram", 1.35, -0.75, { variant: 1 });
  add("thrift", -0.6, -0.35, { variant: 0 });
  add("daisies", 0.75, -0.45, { variant: 1 });
  add("poppies", -0.25, -0.6, { variant: 0 });
  add("sea_lavender", 1.05, -0.5, { variant: 2 });
  add("shrub", -1.25, -1.0, { variant: 0 });
  add("little_pine", -0.95, -1.7, { variant: 1 });
  add("fence", -0.05, -0.15, { variant: 0, rot: 0 });
  add("beach_ball", 0.45, 0.2, { variant: 1 });
  add("coral_dome", -0.6, 0.45, { variant: 0 });
  add("coral_fan", -0.75, 0.55, { variant: 1 });
  add("kelp", 0.65, 0.55, { variant: 0 });
  props.setCrab(true, (Q.get("shell") ?? "striped") as CrabShellId);
  refreshGround();
  if (Q.get("cam") === "land") {
    // The game's usual view: from the land towards the sea, into the low sun.
    camera.position.set(-0.4, 1.3, -3.4);
    controls.target.set(0.1, 0.05, -0.6);
  } else {
    camera.position.set(0.3, 1.25, 1.9);
    controls.target.set(0.05, 0.0, -0.6);
  }
  aimShadow(0, -0.6, 3);
}

/** An object that follows a thing, for labels. */
function fakeObj(t: Thing): THREE.Object3D {
  const o = new THREE.Object3D();
  o.position.set(t.x, t.y, t.z);
  return o;
}
refreshGround();

// ---------------------------------------------------------------------------------------------
// Frame loop
// ---------------------------------------------------------------------------------------------
const clock = new THREE.Timer();
const v = new THREE.Vector3();
let frames = 0, fpsT = 0;
function frame() {
  clock.update();
  const dt = Math.min(0.05, clock.getDelta());
  env.time += dt;
  update(dt);
  props.update(dt);
  fx.update(dt);
  controls.update();
  if (sheet) renderSheet(); else gl.render(scene, camera);
  for (const L of labelled) {
    L.obj.getWorldPosition(v);
    v.y += L.y;
    v.project(camera);
    L.el.style.left = ((v.x * 0.5 + 0.5) * innerWidth).toFixed(0) + "px";
    L.el.style.top = ((-v.y * 0.5 + 0.5) * innerHeight + 4).toFixed(0) + "px";
  }
  frames++; fpsT += dt;
  if (fpsT > 1) { (window as any).fps = frames / fpsT; frames = 0; fpsT = 0; }
  requestAnimationFrame(frame);
}
function renderSheet() {
  const cols = (sheet as any).cols as number, rows = (sheet as any).rows as number;
  const w = innerWidth / cols, h = innerHeight / rows;
  gl.setScissorTest(true);
  gl.setClearColor(scene.background as THREE.Color);
  const cam = new THREE.PerspectiveCamera(30, w / h, 0.002, 20);
  const yaw = Number(Q.get("yaw") ?? 0.6), pitch = Number(Q.get("pitch") ?? 0.55);
  sheet!.forEach((c, i) => {
    const x = (i % cols) * w, y = innerHeight - (Math.floor(i / cols) + 1) * h;
    gl.setViewport(x, y, w, h);
    gl.setScissor(x, y, w, h);
    const d = (c.r / Math.sin((15 * Math.PI) / 180)) * 1.05;
    cam.position.set(Math.sin(yaw) * Math.cos(pitch) * d, c.cy + Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d);
    cam.lookAt(0, c.cy, 0);
    aimShadow(0, 0, Math.max(0.05, c.r * 1.5));
    sun.shadow.camera.far = 30;
    c.obj.visible = true;
    gl.render(scene, cam);
    c.obj.visible = false;
  });
  gl.setScissorTest(false);
}
addEventListener("resize", () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); gl.setSize(innerWidth, innerHeight); });
camera.aspect = innerWidth / innerHeight;
camera.updateProjectionMatrix();
frame();

(window as any).h = { props, fx, sim, bus, env, scene, camera, controls, things, sea, gl };
void BEACHES;
