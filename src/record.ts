// Recording mode for promo videos (?record=1&scene=<n>&seed=<number>).
// Only loaded with ?record=1 (see main.ts): normal players never run this. Castles build
// themselves and the sea comes in, with no interface on screen, and `window.__record` tells the
// recorder in toki-clips (github.com/levisager11-oss/toki-clips, RECORDING.md) what happens.
// The recorder drives time itself. The sand, the water and the castles are the game's own: the
// builds are the picks' recipes, played piece by piece.
import type { Bus } from "./core/bus";
import type { BeachId, BrushKind, MoldId, ThingKind } from "./core/catalog";
import { clamp, LOW_TIDE } from "./core/constants";
import type { Quality, Renderer, Sim } from "./core/contracts";
import { createBuilder, type Builder } from "./game/builder";
import { pickById } from "./game/picks";
import type { CameraRig } from "./render/input";

interface SceneInfo { id: number; name: string; about: string }
interface Moment { t: number; kind: string; text: string }

const SCENES: SceneInfo[] = [
  { id: 0, name: "build-and-tide", about: "A whole castle builds itself from flat sand, piece by piece, then the tide comes in and the waves take it apart." },
  { id: 1, name: "wipe-out", about: "Last light on the dunes: big waves roll in and crash over a finished sandcastle, the moat floods, walls slump and towers fall." },
  { id: 2, name: "lantern-fort", about: "Night on a moonlit beach: a sand fort builds itself behind its moat, tower by tower, and then lanterns and torches light up all round it." },
  { id: 3, name: "hand-built", about: "Bright midday at the lagoon, close to the sand: molds press one spired tower after another and sand sprays as a whole drip castle grows." },
  { id: 4, name: "volcanic-storm", about: "Sunset on a black volcanic beach: storm waves slam into a field of sand pyramids with torches burning on them." },
];

export interface Started { bus: Bus; sim: Sim; renderer: Renderer; canvas: HTMLCanvasElement }

const DEG = Math.PI / 180;
const smooth = (v: number) => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };

/** A small seeded random number generator, so a seed always gives the same video. */
function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One step of a build: what it does, where, and how long it takes (s, before the build is fitted into its time). */
interface Step { x: number; z: number; cost: number; run(): void }

/** A builder that does nothing yet: it writes down the steps of a recipe, to be played one by one. */
function planner(sim: Sim, bus: Bus, say: (kind: string, text: string) => void): { builder: Builder; steps: Step[] } {
  const real = createBuilder(sim), steps: Step[] = [];
  const stroke = (kind: BrushKind, x: number, z: number, radius: number, speed: number) =>
    bus.emit("game:stroke", { kind, x, y: sim.groundAt(x, z), z, radius, amount: 0.7, moist: 0.5, speed });
  const builder: Builder = {
    ...real,
    mold(mold: MoldId, x, z, scale = 1, rot = 0) {
      steps.push({
        x, z, cost: mold === "keep" || mold === "turtle" ? 0.9 : 0.45, run() {
          const ok = real.mold(mold, x, z, scale, rot);
          bus.emit("game:stamp", { mold, x, y: sim.groundAt(x, z), z, radius: sim.moldInfo(mold, scale).radius, ok });
          if (ok && (mold === "keep" || mold === "turtle" || (mold === "pyramid" && scale > 1.5))) say("build", `a big ${mold} is pressed out of the sand`);
        },
      });
      return true;
    },
    path(kind, pts, radius, passes = 1, strength = 1, levelY) {
      // The passes one after the other, each cut into short pieces along the path.
      for (let p = 0; p < passes; p++) for (let s = 1; s < pts.length; s++) {
        const a = pts[s - 1], c = pts[s], len = Math.hypot(c[0] - a[0], c[1] - a[1]);
        const n = Math.max(1, Math.ceil(len / 0.3));
        for (let k = 0; k < n; k++) {
          const at = (u: number): [number, number] => [a[0] + (c[0] - a[0]) * u, a[1] + (c[1] - a[1]) * u];
          const from = at(k / n), to = at((k + 1) / n);
          steps.push({ x: to[0], z: to[1], cost: (len / n) * 0.07, run() { real.path(kind, [from, to], radius, 1, strength, levelY); stroke(kind, to[0], to[1], radius, 2); } });
        }
      }
    },
    dab(kind, x, z, radius, seconds, strength = 1) {
      for (let k = 0, n = Math.max(1, Math.round(seconds / 0.1)); k < n; k++) steps.push({ x, z, cost: 0.06, run() { real.dab(kind, x, z, radius, 0.1, strength); stroke(kind, x, z, radius, 0); } });
    },
    thing(kind: ThingKind, x, z, variant = 0, rot = 0, scale = 1) {
      steps.push({
        x, z, cost: kind === "flag" ? 0.5 : 0.13, run() {
          const id = real.thing(kind, x, z, variant, rot, scale);
          bus.emit("game:place", { kind, id, x, y: sim.groundAt(x, z), z });
          if (kind === "flag") say("flag", "the flag goes up on the castle");
        },
      });
      return 0;
    },
  };
  return { builder, steps };
}

/** Films the scene named in the address. Everything random from here on comes from the seed. */
export function film({ bus, sim, renderer, canvas }: Started): void {
  const q = new URLSearchParams(location.search);
  const seed = Math.floor(Number(q.get("seed") ?? 1)) || 1;
  Math.random = mulberry32(seed * 7919 + 13);
  const rnd = mulberry32(seed * 104729 + 7);
  const one = <T>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)];
  const scene = SCENES[clamp(Number(q.get("scene") ?? 0) || 0, 0, SCENES.length - 1)];
  const moments: Moment[] = [];
  const rec = { ready: false, canvas: canvas as HTMLCanvasElement | null, scene, scenes: SCENES, seed, moments, stats: {} as Record<string, number> };
  (window as unknown as { __record: typeof rec }).__record = rec;
  let t0 = -1;
  const say = (kind: string, text: string) => { if (t0 >= 0) moments.push({ t: +((performance.now() - t0) / 1000).toFixed(2), kind, text }); };

  // Nothing but the picture, at a fixed quality and size.
  const style = document.createElement("style");
  style.textContent = "#ui{display:none!important}";
  document.head.append(style);
  const level = q.get("q");
  const debug = (renderer as unknown as { __debug: { rig: CameraRig; setScale(v: number | null): void } }).__debug;
  // "low" films best: no blur in the distance, and a third of the time per frame in software.
  renderer.setQuality((level === "medium" || level === "high" ? level : "low") as Quality);
  debug.setScale(clamp(Number(q.get("scale") ?? 0.89) || 0.89, 0.4, 1));
  renderer.setInput(false);
  renderer.setCursor({ kind: "none" });
  renderer.setCameraMode("photo");
  renderer.setCrab(true, "spiral");

  // ---- what happens on the beach, for the script of the video ----
  let lost = 0, lostSaid = -9, time = 0;
  bus.on("sim:collapse", (e) => {
    lost += e.volume;
    if (e.volume > 0.004 && time - lostSaid > 2.5) { lostSaid = time; say("collapse", "part of the castle gives way and slides into the water"); }
  });
  bus.on("sim:wave", (e) => { if (e.power > 0.55) say("wave", e.power > 1.1 ? "a huge wave hits the beach" : "a big wave hits the beach"); });
  bus.on("sim:thing", (e) => { if (e.kind === "flag" && (e.what === "fell" || e.what === "floated")) say("flag", "the flag falls into the sea"); });

  // ---- the camera: a slow turn round what is worth seeing ----
  const rig = debug.rig;
  const cam = { yaw: 0.8, pitch: 24, dist: 10, x: 0, z: -2 };
  const aimRig = (snap: boolean) => {
    rig.tYaw = cam.yaw; rig.tPitch = cam.pitch * DEG; rig.tDist = cam.dist; rig.tFocus.set(cam.x, 0, cam.z);
    if (snap) { rig.yaw = rig.tYaw; rig.pitch = rig.tPitch; rig.dist = rig.tDist; rig.focus.copy(rig.tFocus); }
  };
  /** From which side: over the castle out to sea, from the left or from the right. */
  const side = rnd() < 0.5 ? -1 : 1;

  // ---- the pieces scenes are made of ----
  const beach = (b: BeachId, tod: number | null) => { sim.reset(b); renderer.setBeach(b); renderer.setTimeOfDay(tod); };
  const finished = (id: string) => { pickById(id)!.build(createBuilder(sim)); sim.settle(0.6); sim.clearHistory(); };
  const plan = (id: string, seconds: number) => {
    const { builder, steps } = planner(sim, bus, say);
    pickById(id)!.build(builder);
    const total = steps.reduce((s, p) => s + p.cost, 0);
    let next = 0, credit = 0;
    const self = {
      get done() { return next >= steps.length; },
      get at(): Step { return steps[Math.min(next, steps.length - 1)]; },
      step(dt: number) {
        credit += (dt * total) / seconds;
        while (next < steps.length && credit >= steps[next].cost) { credit -= steps[next].cost; steps[next++].run(); }
        if (next >= steps.length) bus.emit("game:strokeEnd", {});
      },
    };
    return self;
  };
  /** Waves at these times, each this strong. */
  const waves = (list: [number, number][]) => { let k = 0; return (t: number) => { while (k < list.length && t >= list[k][0]) sim.sendWave(list[k++][1]); }; };
  const storm = (from: number, to: number, gap: number, p0: number, p1: number): [number, number][] => {
    const out: [number, number][] = [];
    for (let t = from; t < to; t += gap * (0.85 + rnd() * 0.3)) out.push([t, p0 + (p1 - p0) * clamp((t - from) / Math.max(1, to - from), 0, 1) + (rnd() - 0.5) * 0.1]);
    return out;
  };

  let script: (t: number, dt: number) => void;
  let warmUp = 0.3;   // seconds that pass before the camera rolls

  if (scene.id === 0) {
    const [id, b, tod, mid] = one([["classic_keep", "dunes", 0.72, -1.7], ["harbour_town", "dunes", 0.6, -1.1], ["spire_garden", "lagoon", 0.4, -1.7]] as const);
    beach(b, tod);
    sim.setSea({ level: LOW_TIDE, rate: 1, swell: 0.2, period: 8 });
    const build = plan(id, 52), y0 = side * (0.95 + rnd() * 0.25);
    const roll = waves(storm(62, 96, 4.2, 0.65, 1.4));
    let bell = false;
    script = (t, dt) => {
      build.step(dt);
      if (build.done && !bell && t > 55) { bell = true; bus.emit("game:bell", {}); say("tide", "the tide starts to come in"); sim.setSea({ level: 0.82, rate: 0.034, swell: 0.5, period: 5 }); }
      roll(t);
      cam.yaw = y0 - side * smooth(t / 96) * 0.75; cam.pitch = 28 - 10 * smooth(t / 60);
      cam.dist = 10.4 - 1.1 * smooth(t / 30) + 0.7 * smooth((t - 60) / 14); cam.z = mid;
    };
  } else if (scene.id === 1) {
    beach("dunes", 0.8 + rnd() * 0.12);
    finished(one(["classic_keep", "classic_keep", "harbour_town"] as const));
    sim.setSea({ level: 0.25, rate: 1, swell: 0.45, period: 5 });
    warmUp = 5.5;
    const roll = waves([[0.6, 0.95], ...storm(5.4, 60, 4.4, 0.8, 1.35)]), y0 = side * (0.95 + rnd() * 0.3);
    script = (t) => {
      if (t > warmUp) sim.setSea({ level: 0.74, rate: 0.02, swell: 0.55, period: 4.5 });
      roll(t);
      cam.yaw = y0 - side * smooth((t - warmUp) / 34) * 0.6; cam.pitch = 17 + 5 * smooth((t - warmUp) / 20); cam.dist = 9.2 + 1.2 * smooth((t - warmUp) / 24); cam.z = -1.6;
    };
  } else if (scene.id === 2) {
    beach("moonlit", null);
    sim.setSea({ level: LOW_TIDE, rate: 1, swell: 0.25, period: 7 });
    const build = plan("lantern_fort", 40), y0 = side * (0.7 + rnd() * 0.5);
    // Begin with the moat dug and the first wall standing.
    for (let t = 0; t < 12.5; t += 0.1) build.step(0.1);
    let lit = 0;
    bus.on("game:place", (e) => { if ((e.kind === "lantern" || e.kind === "torch") && ++lit === 3) say("light", "lanterns and torches light up all round the fort"); });
    script = (t, dt) => {
      build.step(dt);
      cam.yaw = y0 - side * smooth(t / 40) * 0.8; cam.pitch = 26 - 5 * smooth(t / 24); cam.dist = 8.2 + 0.8 * smooth((t - 12) / 12); cam.z = -1.9;
    };
  } else if (scene.id === 3) {
    beach("lagoon", 0.36 + rnd() * 0.3);
    sim.setSea({ level: LOW_TIDE, rate: 1, swell: 0.2, period: 8 });
    const build = plan("spire_garden", 30), y0 = side * (0.85 + rnd() * 0.3);
    // Begin where there is already something to see: the keep in the middle stands.
    for (let t = 0; t < 1.6; t += 0.1) build.step(0.1);
    let fx = build.at.x, fz = build.at.z;
    script = (t, dt) => {
      build.step(dt);
      // Stay close to the hand that builds, then step back for the whole garden.
      const back = smooth((t - 19) / 9), k = Math.min(1, dt * 0.9);
      fx += (clamp(build.at.x, -2.6, 2.6) * 0.55 - fx) * k; fz += (-2 + (clamp(build.at.z, -4.5, 0.5) + 2) * 0.55 - fz) * k;
      cam.x = fx * (1 - back); cam.z = fz + (-1.9 - fz) * back;
      cam.yaw = y0 - side * t * 0.018; cam.pitch = 36 - 10 * back; cam.dist = 6.4 + 2.8 * back;
    };
  } else {
    beach("volcanic", 0.88 + rnd() * 0.08);
    finished("pyramid_field");
    sim.setSea({ level: 0.3, rate: 1, swell: 0.55, period: 4.5 });
    warmUp = 5.4;
    const roll = waves([[0.6, 1.1], ...storm(5, 60, 4, 0.85, 1.4)]), y0 = side * (1.06 + rnd() * 0.06);   // between the steam vents
    script = (t) => {
      if (t > warmUp) sim.setSea({ level: 0.72, rate: 0.02, swell: 0.7, period: 4 });
      roll(t);
      cam.yaw = y0 - side * smooth((t - warmUp) / 34) * 0.14; cam.pitch = 16 + 6 * smooth((t - warmUp) / 20); cam.dist = 9.6 + 1 * smooth((t - warmUp) / 24); cam.z = -1.7;
    };
  }

  const tick = (dt: number) => {
    // The sand and the water take small steps, also when the film runs at four times the speed.
    for (let n = Math.max(1, Math.ceil(dt / (1 / 30))), k = 0; k < n; k++) { time += dt / n; script(time, dt / n); sim.step(dt / n); }
    aimRig(t0 < 0);
  };
  while (time < warmUp) tick(1 / 30);
  let last = performance.now(), drawn = 0, measured = -9;
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    const dt = Math.min(0.2, Math.max(0, (now - last) / 1000)); last = now;
    if (dt <= 0) return;
    tick(dt);
    if (time - measured > 1) { measured = time; const m = sim.measure(); rec.stats = { tallestCm: Math.round(m.tallest * 100), sandLitres: Math.round(m.built * 1000), floodedPercent: Math.round(m.flooded * 100) }; }
    renderer.frame(dt);
    if (++drawn === 2) { t0 = performance.now(); rec.ready = true; }
  };
  requestAnimationFrame(frame);
}
