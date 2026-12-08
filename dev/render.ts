// Renderer harness: the real renderer on a fake (or, with ?real=1, the real) simulation.
//
// Query options (all optional):
//   beach=dunes|lagoon|nordic|moonlit|volcanic   quality=low|medium|high|auto   t=0..1 (time of day)
//   cam=<preset> or cam=yaw,pitchDeg,dist,fx,fz   presets: default, dry, mirror, water, sea, shadow, hut, wide, top, castle
//   level=<sea level m>   time=<seconds of scripted sea>   freeze=1 (stop time: repeatable screenshots)
//   waves=<seconds between waves, 0 none>   power=<wave power>   mode=play|visit|photo|title
//   cursor=brush|mold|none   ui=0 (hide the panel)   real=1 (use src/sim's createSim)
//   things=1 (lanterns and torches round the castle)
import { createBus } from "../src/core/bus";
import { BEACHES, type BeachId } from "../src/core/catalog";
import type { CameraMode, Quality, Renderer, Sim } from "../src/core/contracts";
import { createRenderer } from "../src/render";
import { createFakeSim, type FakeSim } from "./fakeSim";

const qs = new URLSearchParams(location.search);
const num = (k: string, d: number) => (qs.has(k) ? Number(qs.get(k)) : d);
const beach = (qs.get("beach") as BeachId) || "dunes";
const canvas = document.getElementById("stage") as HTMLCanvasElement;
const bus = createBus();

let sim: Sim;
let fake: FakeSim | null = null;
if (qs.get("real") === "1") {
  try {
    const mod = await import("../src/sim");
    sim = mod.createSim(bus);
    sim.reset(beach);
    sim.settle(1);
  } catch (e) {
    console.warn("[harness] real sim not ready, using the fake one:", e);
    sim = fake = createFakeSim(beach);
  }
} else sim = fake = createFakeSim(beach);

if (fake) {
  fake.wavePeriod = num("waves", 9);
  fake.wavePower = num("power", 0.8);
  if (qs.has("level")) { const l = num("level", -0.42); fake.setSea({ level: l, rate: 100 }); fake.step(0.01); }
  if (qs.has("time")) fake.setTime(num("time", 0));
}

// things=1: lanterns and torches round the castle (to see the warm lights at dusk and night).
if (qs.get("things") === "1") {
  for (const [kind, x, z] of [["torch", -1.3, 1.45], ["torch", 1.3, 1.45], ["lantern", -0.5, 1.5], ["lantern", 3.0, -3.9], ["lantern", -2.9, 1.5], ["rock", 2.2, 4.4], ["flag", 0, -1.0]] as const) {
    try { sim.addThing({ kind, x, z }); } catch (e) { console.warn(e); }
  }
}
const r: Renderer = createRenderer(canvas, sim, bus);
const dbg = (r as unknown as { __debug: any }).__debug;
r.setBeach(beach);
r.setQuality((qs.get("quality") as Quality) || "auto");
if (qs.has("t")) r.setTimeOfDay(num("t", 0.9));
r.setCameraMode((qs.get("mode") as CameraMode) || "play");

const D = Math.PI / 180;
const PRESETS: Record<string, [number, number, number, number, number]> = {
  default: [0, 34, 10.5, 0, 0.6],
  wide: [0.25, 22, 15, 0, 1],
  castle: [0.5, 26, 4.2, 0, -1.4],
  dry: [-0.5, 32, 1.7, -3.0, -3.3],
  mirror: [0.05, 13, 3.2, 1.2, 3.4],
  water: [-0.35, 42, 2.6, 0.6, 2.9],
  sea: [0.1, 12, 6, 0, 4.2],
  shadow: [2.6, 30, 5.5, 0, -2.2],
  hut: [-2.3, 18, 13, -4, -3],
  top: [0, 85, 14, 0, 0],
  moat: [0.9, 35, 3.4, 1.3, -0.4],
};
function setCam(yaw: number, pitchDeg: number, dist: number, fx: number, fz: number): void {
  const rig = dbg.rig;
  rig.yaw = rig.tYaw = yaw;
  rig.pitch = rig.tPitch = pitchDeg * D;
  rig.dist = rig.tDist = dist;
  rig.focus.set(fx, 0, fz); rig.tFocus.set(fx, 0, fz);
}
const cam = qs.get("cam");
if (cam) {
  const p = PRESETS[cam] ?? (cam.split(",").map(Number) as [number, number, number, number, number]);
  setCam(...p);
}

// The cursor.
const cur = qs.get("cursor") || "brush";
if (cur === "brush") r.setCursor({ kind: "brush", radius: 0.22, ok: true });
else if (cur === "mold") r.setCursor({ kind: "mold", mold: "bucket", scale: 1, rot: 0, ok: true });

// A tiny dev tool so the sand can be poked: drag to raise, shift-wheel-free: alt-drag to dig.
let held = false, dig = false;
bus.on("input:down", (e) => { held = true; dig = (window.event as PointerEvent | undefined)?.altKey ?? false; fake?.poke(e.x, e.z, 0.22, dig ? -0.01 : 0.01); });
bus.on("input:move", (e) => { if (held) fake?.poke(e.x, e.z, 0.22, dig ? -0.008 : 0.008); });
bus.on("input:up", () => { held = false; });
bus.on("input:tap", (e) => console.log("[harness] tap", e));

// ---- The panel.
const panel = document.getElementById("panel")!;
if (qs.get("ui") === "0") panel.classList.add("hidden");
function row(label: string, el: HTMLElement): void { const l = document.createElement("label"); l.textContent = label; panel.append(l, el); }
const sel = (opts: readonly string[], val: string, fn: (v: string) => void) => {
  const s = document.createElement("select");
  for (const o of opts) { const op = document.createElement("option"); op.value = op.textContent = o; s.append(op); }
  s.value = val; s.onchange = () => fn(s.value);
  return s;
};
const range = (min: number, max: number, step: number, val: number, fn: (v: number) => void) => {
  const i = document.createElement("input"); i.type = "range"; i.min = String(min); i.max = String(max); i.step = String(step); i.value = String(val);
  i.oninput = () => fn(Number(i.value));
  return i;
};
row("beach", sel(BEACHES, beach, (v) => { if (fake) fake.reset(v as BeachId); else sim.reset(v as BeachId); r.setBeach(v as BeachId); }));
row("quality", sel(["auto", "low", "medium", "high"], qs.get("quality") || "auto", (v) => r.setQuality(v as Quality | "auto")));
row("time of day", range(-0.05, 1, 0.01, qs.has("t") ? num("t", 0.9) : -0.05, (v) => r.setTimeOfDay(v < 0 ? null : v)));
row("sea level", range(-0.6, 0.6, 0.01, sim.sea.level, (v) => sim.setSea({ level: v, rate: 0.3 })));
row("swell", range(0, 1, 0.05, sim.sea.swell, (v) => sim.setSea({ swell: v })));
row("camera", sel(["play", "visit", "photo", "title"], qs.get("mode") || "play", (v) => r.setCameraMode(v as CameraMode)));
row("cam preset", sel(Object.keys(PRESETS), cam && PRESETS[cam] ? cam : "default", (v) => setCam(...PRESETS[v])));
const wave = document.createElement("button"); wave.textContent = "send a wave"; wave.onclick = () => sim.sendWave(1.0);
panel.append(wave);
const shot = document.createElement("button"); shot.textContent = "capture 1200x800"; shot.onclick = async () => {
  const b = await r.capture(1200, 800, "image/jpeg", 0.9); window.open(URL.createObjectURL(b));
};
panel.append(shot);
const stats = document.createElement("div"); stats.id = "stats"; panel.append(stats);

// ---- The loop.
const freeze = qs.get("freeze") === "1";
let last = performance.now(), fpsAvg = 60, frames = 0;
function frame(now: number): void {
  const real = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
  last = now;
  const dt = freeze ? 0 : real;
  if (!freeze) sim.step(dt);
  r.frame(freeze ? (frames < 3 ? 1 / 60 : 0) : dt);
  frames++;
  fpsAvg += (1 / real - fpsAvg) * 0.05;
  if (frames % 15 === 0) {
    const i = dbg.info();
    stats.textContent = `${fpsAvg.toFixed(0)} fps  q=${r.quality}\ncalls ${i.calls}  tris ${(i.triangles / 1000).toFixed(0)}k  programs ${i.programs}`;
  }
  requestAnimationFrame(frame);
}
window.addEventListener("resize", () => r.resize());
requestAnimationFrame(frame);

Object.assign(window as unknown as Record<string, unknown>, { R: r, S: sim, bus, dbg, setCam, frames: () => frames });
