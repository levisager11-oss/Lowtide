// The sound lab: play every sound live, fake the sea, simulate strokes, and render any scene
// offline to measure it. Also exposes window.audioLab for dev/audio.analyse.mjs.
import { createBus } from "../src/core/bus";
import { BRUSHES, type BeachId, type BrushKind } from "../src/core/catalog";
import type { Phase, Sim } from "../src/core/contracts";
import { createEngine, type Engine } from "../src/audio/engine";
import { createAudio } from "../src/audio";
import { FakeSim, allScenes, analyse, render, spectrogram, type Scene } from "./audio.scenes";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const bus = createBus();
const sim = new FakeSim(bus);
let ctx: AudioContext | null = null;
let engine: Engine | null = null;
let lastBuffer: AudioBuffer | null = null;

function start() {
  if (ctx) { ctx.resume(); return; }
  ctx = new AudioContext({ latencyHint: "interactive" });
  engine = createEngine(ctx, ctx.destination, bus, sim);
  engine.setVolumes(+$<HTMLInputElement>("vsound").value, +$<HTMLInputElement>("vmusic").value);
  engine.setBeach(sim.beach);
  let last = performance.now();
  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (ctx && ctx.state === "running") {
      sim.step(dt);
      engine!.update(dt);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  setInterval(showStats, 250);
}

function showStats() {
  if (!engine || !ctx) return;
  const s = engine.stats();
  const p = engine.sea.plot;
  $("stats").textContent =
    `context ${ctx.state}   time ${ctx.currentTime.toFixed(1)} s\n` +
    `nodes alive ${s.live} (peak ${s.peak}, persistent ${s.persistent}), voices ${s.voices}\n` +
    `sea level ${sim.sea.level.toFixed(2)}  swell ${sim.sea.swell.toFixed(2)}  fronts ${sim.sea.fronts.map((f) => f.power.toFixed(1)).join(" ")}\n` +
    `plot water: up ${p.up.toFixed(4)}  back ${p.back.toFixed(4)}  foam ${p.foam.toFixed(3)}  wet ${p.wet.toFixed(2)}\n` +
    `limiter reduction ${engine.master.limiter.reduction.toFixed(1)} dB`;
}

// ---- controls ----
$("start").onclick = start;
$<HTMLSelectElement>("beach").onchange = (e) => {
  sim.beach = (e.target as HTMLSelectElement).value as BeachId;
  engine?.setBeach(sim.beach);
};
const vol = () => engine?.setVolumes(+$<HTMLInputElement>("vsound").value, +$<HTMLInputElement>("vmusic").value);
$("vsound").oninput = vol;
$("vmusic").oninput = vol;
$<HTMLSelectElement>("phase").onchange = (e) => bus.emit("game:phase", { phase: (e.target as HTMLSelectElement).value as Phase, tide: 1 });
$("survive").onclick = () => bus.emit("game:result", { tide: 1, lines: [], points: 0, total: 0, shells: 0, survived: true, lost: 0 });
$("over").onclick = () => bus.emit("game:over", { mode: "tide", beach: sim.beach, tides: 2, score: 0, shells: 0, tallest: 0, best: false, stars: 0 });
$<HTMLInputElement>("hidden").onchange = (e) => {
  if (!ctx) return;
  if ((e.target as HTMLInputElement).checked) ctx.suspend(); else ctx.resume().then(() => engine?.resync());
};
$("level").oninput = (e) => { sim.sea.target = +(e.target as HTMLInputElement).value; sim.rate = 0.05; };
$("swell").oninput = (e) => { sim.sea.swell = +(e.target as HTMLInputElement).value; };
$<HTMLInputElement>("auto").onchange = (e) => { sim.autoSwell = (e.target as HTMLInputElement).checked; };
document.querySelectorAll<HTMLButtonElement>("[data-wave]").forEach((b) => { b.onclick = () => sim.sendWave(+b.dataset.wave!); });

// ---- stroke pad ----
const tool = $<HTMLSelectElement>("tool");
for (const k of BRUSHES) tool.add(new Option(k, k));
const pad = $("pad");
let down = false, px = 0, py = 0, pt = 0, speed = 0, raf = 0;
const strokeFrame = () => {
  if (!down) return;
  const amount = +$<HTMLInputElement>("amount").value;
  bus.emit("game:stroke", {
    kind: tool.value as BrushKind, x: (px / pad.clientWidth - 0.5) * 10, y: 0, z: 0, radius: 0.15,
    amount, moist: +$<HTMLInputElement>("moist").value, speed,
  });
  speed *= 0.9;
  raf = requestAnimationFrame(strokeFrame);
};
pad.onpointerdown = (e) => {
  start();
  down = true; px = e.offsetX; py = e.offsetY; pt = performance.now(); speed = 0;
  pad.setPointerCapture(e.pointerId);
  raf = requestAnimationFrame(strokeFrame);
};
pad.onpointermove = (e) => {
  if (!down) return;
  const now = performance.now();
  const dt = Math.max(1, now - pt) / 1000;
  // 100 px on the pad is one metre of sand.
  const d = Math.hypot(e.offsetX - px, e.offsetY - py) / 100;
  speed = speed * 0.6 + 0.4 * (d / dt);
  px = e.offsetX; py = e.offsetY; pt = now;
};
pad.onpointerup = () => { down = false; cancelAnimationFrame(raf); bus.emit("game:strokeEnd", {}); };

// ---- single sounds, played live ----
const scenes = allScenes();
const sounds = $("sounds");
function playLive(scene: Scene) {
  start();
  if (!engine) return;
  const c = { bus, sim, engine };
  for (const a of scene.actions) setTimeout(() => a.run(c), a.t * 1000);
}
for (const s of scenes) {
  if (s.name.startsWith("bed.") || s.name.startsWith("music.") || s.name.startsWith("scene.")) continue;
  const b = document.createElement("button");
  b.textContent = s.name;
  b.onclick = () => playLive(s);
  sounds.appendChild(b);
}

// ---- offline ----
const sel = $<HTMLSelectElement>("scene");
for (const s of scenes) sel.add(new Option(s.name, s.name));
$("render").onclick = async () => {
  const scene = scenes.find((s) => s.name === sel.value)!;
  $("out").textContent = "rendering...";
  const r = await render(scene);
  lastBuffer = r.buffer;
  const a = await analyse(r.buffer);
  const img = new Image();
  img.src = spectrogram(r.buffer, scene.name);
  const pre = document.createElement("pre");
  pre.textContent = JSON.stringify({ ...a, nodesPeak: r.stats.peak, renderMs: Math.round(r.ms) }, null, 1);
  $("out").replaceChildren(img, pre);
};
$("playRender").onclick = () => {
  start();
  if (!ctx || !lastBuffer) return;
  const s = ctx.createBufferSource();
  s.buffer = lastBuffer;
  s.connect(ctx.destination);
  s.start();
};

/** The real wrapper must be safe before unlock, and must not throw afterwards. */
async function smokeTest(): Promise<string[]> {
  const log: string[] = [];
  const b = createBus();
  const fs = new FakeSim(b);
  const audio = createAudio({ bus: b, sim: fs as unknown as Sim });
  audio.update(0.016); audio.setVolumes(0.5, 0.5); audio.setBeach("nordic"); audio.suspend(true); audio.suspend(false);
  b.emit("game:bell", {});
  b.emit("game:stroke", { kind: "scoop", x: 0, y: 0, z: 0, radius: 0.1, amount: 1, moist: 0.2, speed: 1 });
  log.push("before unlock: ok");
  audio.unlock();
  for (let i = 0; i < 30; i++) { fs.step(0.016); audio.update(0.016); }
  b.emit("game:bell", {});
  b.emit("game:settings", { lang: null, quality: "auto", sound: 0, music: 0, crab: true, haptics: true, leftHanded: false, saver: false });
  audio.update(0.016);
  b.emit("game:settings", { lang: null, quality: "auto", sound: 0.7, music: 0.4, crab: true, haptics: true, leftHanded: false, saver: false });
  audio.suspend(true); audio.update(0.016); audio.suspend(false);
  log.push("after unlock: ok");
  return log;
}

(window as unknown as Record<string, unknown>).audioLab = { allScenes, render, analyse, spectrogram, smokeTest };
