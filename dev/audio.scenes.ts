// Shared by the audio harness page and the offline analysis: a small fake simulation that
// behaves like the real sea as far as the sound can tell (waves roll in as fronts, break, run up
// the plot and drag back), the list of single sounds, the scenes, an offline renderer and the
// measurements (levels, spectrum, spectrogram).
import { createBus, type Bus } from "../src/core/bus";
import type { BeachId, BrushKind, ThingKind } from "../src/core/catalog";
import { HALF, LOW_TIDE, N, WAVE_RUNUP, cellZ, clamp } from "../src/core/constants";
import type { Events, SeaDrive, SimFields, WaveFront } from "../src/core/contracts";
import { createEngine, type Engine, type EngineOptions, type EngineStats, type SimView } from "../src/audio/engine";
import { rng } from "../src/core/noise";

// ---------------------------------------------------------------------------------------------
// Fake sim
// ---------------------------------------------------------------------------------------------

interface Run { t0: number; power: number; reach: number; skew: number; }

/** What a scene drives: the fake below, or the real simulation (src/sim). */
export interface SceneSim extends SimView {
  sendWave(power: number): void;
  step(dt: number): void;
  setSea(d: SeaDrive): void;
}

export class FakeSim implements SceneSim {
  beach: BeachId = "dunes";
  sea = { level: LOW_TIDE, target: LOW_TIDE, swell: 0.3, fronts: [] as WaveFront[] };
  fields: SimFields;
  waterActive = false;
  time = 0;
  /** Small waves by themselves every `period` seconds (like the real sea's swell). */
  autoSwell = true;
  period = 9;
  rate = 0.004;
  private runs: Run[] = [];
  private nextSwell = 3;
  private r = rng(7);

  constructor(private bus: Bus) {
    const a = () => new Float32Array(N * N);
    this.fields = { base: a(), bed: a(), ground: a(), moist: a(), pack: a(), water: a(), vx: a(), vz: a(), foam: a(), silt: a() };
  }

  setSea(d: SeaDrive) {
    if (d.level !== undefined) this.sea.target = d.level;
    if (d.rate !== undefined) this.rate = d.rate;
    if (d.swell !== undefined) this.sea.swell = d.swell;
    if (d.period !== undefined) this.period = d.period;
  }

  sendWave(power: number) {
    this.sea.fronts.push({ z: HALF + WAVE_RUNUP, power, speed: 2.6 + 1.4 * power });
  }

  step(dt: number) {
    this.time += dt;
    const t = this.time;
    const sea = this.sea;
    if (this.autoSwell && sea.swell > 0.02 && t >= this.nextSwell) {
      this.sendWave(sea.swell * (0.25 + 0.35 * this.r()));
      this.nextSwell = t + this.period * (0.7 + 0.6 * this.r());
    }
    const d = sea.target - sea.level;
    sea.level += clamp(d, -this.rate * dt, this.rate * dt);
    const fr = sea.fronts;
    for (let i = fr.length - 1; i >= 0; i--) {
      fr[i].z -= fr[i].speed * dt;
      if (fr[i].z <= HALF) {
        const p = fr[i].power;
        fr.splice(i, 1);
        this.bus.emit("sim:wave", { power: p });
        const high = clamp((sea.level - LOW_TIDE) / 0.9, 0, 1);
        this.runs.push({ t0: t, power: p, reach: 1.5 + 5.5 * Math.min(1, p) + 3 * high, skew: this.r() * 2 - 1 });
      }
    }
    this.fillFields();
  }

  private fillFields() {
    const { water, vx, vz, foam } = this.fields;
    water.fill(0); vz.fill(0); vx.fill(0); foam.fill(0);
    const t = this.time;
    let any = false;
    for (let k = this.runs.length - 1; k >= 0; k--) {
      const run = this.runs[k];
      const a = t - run.t0;
      if (a > 7.5) { this.runs.splice(k, 1); continue; }
      any = true;
      // Distance the water has run up from the seaward edge, and how fast it flows (shaped after
      // what the real simulation does with a wave: ~2.5 s up at up to 1.4 m/s, ~4 s back at up to 1.9 m/s).
      const up = a < 2.5;
      const dist = up ? run.reach * (1 - Math.exp(-a / 0.9)) : run.reach * (0.94 * Math.exp(-(a - 2.5) / 1.8));
      const speed = up ? 1.4 * Math.exp(-a / 1.6) + 0.15 : -1.9 * Math.sin(Math.min(1, (a - 2.5) / 4) * Math.PI);
      const depth0 = 0.1 * Math.min(1.3, run.power);
      for (let j = N - 1; j >= 0; j--) {
        const fromEdge = HALF - cellZ(j);
        if (fromEdge > dist) break;
        const u = fromEdge / Math.max(dist, 1e-3);
        const w = depth0 * (1 - u * 0.8);
        const v = up ? speed * (0.5 + 0.5 * u) : speed * (0.6 + 0.4 * u);
        const fo = up ? Math.exp(-(dist - fromEdge) / 0.4) : 0.5 * Math.exp(-(dist - fromEdge) / 1.5);
        const row = j * N;
        for (let i = 0; i < N; i++) {
          const s = 1 + 0.6 * run.skew * ((i / N) * 2 - 1);
          const id = row + i;
          water[id] += w * s;
          vz[id] += -v * s; // run-up moves towards -z
          foam[id] = Math.min(1, foam[id] + fo * s);
        }
      }
    }
    // Standing sea over the plot when the tide is high (still, so quiet).
    this.waterActive = any;
  }
}

// ---------------------------------------------------------------------------------------------
// Timelines
// ---------------------------------------------------------------------------------------------

export interface Action { t: number; run(ctx: SceneCtx): void; }
export interface SceneCtx { bus: Bus; sim: SceneSim; engine: Engine; }
export interface Scene {
  name: string;
  seconds: number;
  opts?: EngineOptions;
  music?: number;
  beach?: BeachId;
  /** Drive the real simulation (src/sim) instead of the fake. */
  real?: boolean;
  /** Setup before rendering. */
  setup?(c: SceneCtx): void;
  actions: Action[];
}

const emit = <K extends keyof Events>(name: K, data: Events[K]) => (c: SceneCtx) => c.bus.emit(name, data);

/** A stroke held for `dur` seconds: a stroke event every 1/30 s, then strokeEnd. */
function strokeActions(t0: number, dur: number, kind: BrushKind, moist: number, speed = 0.6, amount = 0.7): Action[] {
  const out: Action[] = [];
  const r = rng(kind.length * 13 + Math.round(moist * 10));
  for (let t = 0; t < dur; t += 1 / 30) {
    const wob = 0.75 + 0.5 * r();
    out.push({ t: t0 + t, run: emit("game:stroke", { kind, x: Math.sin(t * 2) * 1.5, y: 0, z: 0, radius: 0.15, amount: amount * wob, moist, speed: speed * (0.7 + 0.6 * r()) }) });
  }
  out.push({ t: t0 + dur, run: emit("game:strokeEnd", {}) });
  return out;
}

const SOLO: EngineOptions = { sea: false, ambience: false, music: false };
const one = (name: string, seconds: number, run: (c: SceneCtx) => void): Scene =>
  ({ name, seconds, opts: SOLO, actions: [{ t: 0.1, run }] });

/** Every single sound, alone. */
export function singleSounds(): Scene[] {
  const s: Scene[] = [];
  const kinds: BrushKind[] = ["scoop", "pour", "pat", "smooth", "carve", "level", "trench", "wall", "water", "drip", "rake", "finger"];
  for (const kind of kinds) {
    for (const [wet, moist] of [["dry", 0.1], ["wet", 0.8]] as const) {
      s.push({ name: `sand.${kind}.${wet}`, seconds: 2.6, opts: SOLO, actions: strokeActions(0.1, 2, kind, moist) });
    }
  }
  s.push({ name: "sand.scoop.amount0", seconds: 1.5, opts: SOLO, actions: strokeActions(0.1, 1, "scoop", 0.2, 0.6, 0) });
  s.push(one("fx.stamp.small", 1.2, emit("game:stamp", { mold: "bucket", x: 0, y: 0, z: 0, radius: 0.12, ok: true })));
  s.push(one("fx.stamp.big", 1.2, emit("game:stamp", { mold: "keep", x: 0, y: 0, z: 0, radius: 0.55, ok: true })));
  s.push(one("fx.stamp.no", 0.6, emit("game:stamp", { mold: "bucket", x: 0, y: 0, z: 0, radius: 0.12, ok: false })));
  for (const kind of ["flag", "rock", "shell_small", "driftwood", "arch"] as ThingKind[]) {
    s.push(one(`fx.place.${kind}`, 1, emit("game:place", { kind, id: 1, x: 0, y: 0, z: 0 })));
  }
  s.push(one("fx.take", 0.8, emit("game:take", { kind: "shell_small", x: 0, y: 0, z: 0 })));
  s.push(one("fx.collapse.small", 1.2, emit("sim:collapse", { x: 0, z: 0, volume: 0.0008 })));
  s.push(one("fx.collapse.big", 2.2, emit("sim:collapse", { x: 0, z: 0, volume: 0.04 })));
  s.push(one("fx.splash.small", 1.2, emit("sim:splash", { x: 0, z: 0, power: 0.25 })));
  s.push(one("fx.splash.big", 1.5, emit("sim:splash", { x: 0, z: 0, power: 1 })));
  for (const what of ["fell", "floated", "stranded", "unearthed", "buried", "lost"] as const) {
    s.push(one(`fx.thing.${what}`, 1.3, emit("sim:thing", { id: 1, kind: what === "fell" ? "flag" : what === "unearthed" ? "old_coin" : "paper_boat", what, x: 0, z: 0 })));
  }
  for (const mood of ["cheer", "scared", "curious", "dig"] as const) {
    s.push(one(`fx.crab.${mood}`, 1.4, emit("game:crab", { mood, x: 1, z: 0 })));
  }
  s.push(one("reward.bell", 9, emit("game:bell", {})));
  s.push(one("reward.found", 2.4, emit("game:found", { kind: "scallop", variant: 0, x: 0, y: 0, z: 0, first: false, shells: 2 })));
  s.push(one("reward.found.first", 4, emit("game:found", { kind: "old_coin", variant: 0, x: 0, y: 0, z: 0, first: true, shells: 10 })));
  s.push(one("reward.shells.5", 1, emit("game:shells", { delta: 5, total: 10 })));
  s.push(one("reward.shells.30", 1.2, emit("game:shells", { delta: 30, total: 40 })));
  s.push(one("reward.unlock", 3.5, emit("game:unlock", { items: ["tool:smooth"], milestone: "m" })));
  s.push(one("reward.goal", 1.8, emit("game:goal", { index: 0, done: true })));
  s.push(one("reward.denied", 0.6, emit("game:denied", { why: "sand" })));
  s.push(one("reward.end", 6.5, emit("game:over", { mode: "tide", beach: "dunes", tides: 3, score: 100, shells: 5, tallest: 40, best: false, stars: 0 })));
  for (const kind of ["tap", "tab", "open", "close", "sign", "chalk", "buy", "deny", "star"] as const) {
    s.push(one(`ui.${kind}`, kind === "star" ? 2 : 1.4, emit("ui:sound", { kind })));
  }
  // The sea alone: a calm bed, one wave of each size arriving.
  for (const p of [0.3, 1, 1.5]) {
    s.push({
      name: `sea.wave.${p}`, seconds: 14, opts: { ambience: false, music: false },
      setup: (c) => { if (c.sim instanceof FakeSim) c.sim.autoSwell = false; c.sim.setSea({ swell: 0.2 }); },
      actions: [{ t: 0.5, run: (c) => c.sim.sendWave(p) }],
    });
  }
  return s;
}

/** Beds: the sea and ambience of each beach, and the music of each beach. */
export function beds(): Scene[] {
  const s: Scene[] = [];
  for (const beach of ["dunes", "lagoon", "nordic", "moonlit", "volcanic"] as BeachId[]) {
    s.push({ name: `bed.${beach}`, seconds: 30, beach, opts: { music: false }, actions: [] });
    s.push({ name: `music.${beach}`, seconds: 40, beach, music: 1, opts: { sea: false, ambience: false }, actions: [] });
  }
  // The music through a tide: calm, the surge tightening it, the ebb, and a warm resolve.
  s.push({
    name: "music.tide", seconds: 70, music: 1, opts: { sea: false, ambience: false },
    actions: [
      { t: 0, run: emit("game:phase", { phase: "build", tide: 1 }) },
      { t: 20, run: emit("game:phase", { phase: "surge", tide: 1 }) },
      { t: 45, run: emit("game:phase", { phase: "ebb", tide: 1 }) },
      { t: 52, run: emit("game:result", { tide: 1, lines: [], points: 0, total: 0, shells: 0, survived: true, lost: 0 }) },
    ],
  });
  return s;
}

/** 60 seconds of calm building on the dunes. */
export function calmScene(): Scene {
  const a: Action[] = [];
  const kinds: [BrushKind, number][] = [["scoop", 0.3], ["pour", 0.2], ["pat", 0.5], ["smooth", 0.5], ["carve", 0.6], ["trench", 0.4], ["drip", 0.9], ["rake", 0.3]];
  let t = 1;
  for (const [kind, moist] of kinds) {
    a.push(...strokeActions(t, 3, kind, moist));
    t += 4;
    a.push({ t: t - 0.5, run: emit("ui:sound", { kind: "tap" }) });
  }
  a.push({ t: 6.5, run: emit("game:stamp", { mold: "bucket", x: 0.5, y: 0, z: 0, radius: 0.15, ok: true }) });
  a.push({ t: 15.5, run: emit("game:stamp", { mold: "keep", x: -0.5, y: 0, z: 0, radius: 0.5, ok: true }) });
  a.push({ t: 20.2, run: emit("game:place", { kind: "flag", id: 1, x: 0, y: 0, z: 0 }) });
  a.push({ t: 28, run: emit("sim:thing", { id: 2, kind: "old_coin", what: "unearthed", x: 1, z: 0 }) });
  a.push({ t: 29, run: emit("game:found", { kind: "old_coin", variant: 0, x: 0, y: 0, z: 0, first: true, shells: 5 }) });
  a.push({ t: 29.6, run: emit("game:shells", { delta: 5, total: 20 }) });
  a.push({ t: 33.2, run: emit("game:crab", { mood: "curious", x: 1 }) });
  a.push({ t: 34, run: emit("sim:collapse", { x: 0, z: 0, volume: 0.002 }) });
  a.push({ t: 38, run: emit("ui:sound", { kind: "sign" }) });
  a.push({ t: 40, run: emit("ui:sound", { kind: "chalk" }) });
  a.push(...strokeActions(42, 6, "scoop", 0.6, 0.9, 0.9));
  a.push(...strokeActions(49, 4, "pat", 0.6));
  a.push({ t: 54, run: emit("game:stamp", { mold: "square", x: 0, y: 0, z: 0, radius: 0.25, ok: true }) });
  a.push({ t: 56, run: emit("game:goal", { index: 0, done: true }) });
  return {
    name: "scene.calm", seconds: 60, music: 0.7,
    setup: (c) => { c.sim.setSea({ swell: 0.3 }); c.bus.emit("game:phase", { phase: "build", tide: 1 }); },
    actions: a,
  };
}

/** A full surge: the bell, the tide rising, five waves, damage, and a survived result. */
export function surgeScene(): Scene {
  const a: Action[] = [];
  a.push({ t: 1, run: emit("game:bell", {}) });
  a.push({ t: 2, run: (c) => { c.bus.emit("game:phase", { phase: "surge", tide: 2 }); c.sim.setSea({ level: 0.3, rate: 0.02, swell: 0.6 }); } });
  const waves = [[4, 0.6], [12, 0.9], [19, 1.1], [27, 1.4], [35, 1.0]];
  for (const [t, p] of waves) a.push({ t, run: (c) => c.sim.sendWave(p) });
  a.push({ t: 10, run: emit("sim:splash", { x: 1, z: 2, power: 0.5 }) });
  a.push({ t: 17.5, run: emit("sim:splash", { x: -1, z: 2, power: 0.8 }) });
  a.push({ t: 18, run: emit("sim:collapse", { x: 0, z: 1, volume: 0.006 }) });
  a.push({ t: 24, run: emit("game:crab", { mood: "scared", x: -1 }) });
  a.push(...strokeActions(20, 3, "pat", 0.8));
  a.push({ t: 25.5, run: emit("sim:splash", { x: 0, z: 1, power: 1 }) });
  a.push({ t: 26, run: emit("sim:collapse", { x: 0.5, z: 1, volume: 0.03 }) });
  a.push({ t: 33, run: emit("sim:thing", { id: 3, kind: "paper_boat", what: "floated", x: 1, z: 2 }) });
  a.push({ t: 42, run: (c) => { c.bus.emit("game:phase", { phase: "ebb", tide: 2 }); c.sim.setSea({ level: LOW_TIDE, swell: 0.3 }); } });
  a.push({ t: 50, run: (c) => {
    c.bus.emit("game:phase", { phase: "result", tide: 2 });
    c.bus.emit("game:result", { tide: 2, lines: [], points: 100, total: 300, shells: 10, survived: true, lost: 0.2 });
  } });
  a.push({ t: 51, run: emit("ui:sound", { kind: "chalk" }) });
  a.push({ t: 53, run: emit("game:shells", { delta: 10, total: 30 }) });
  return { name: "scene.surge", seconds: 60, music: 0.7, beach: "dunes", setup: (c) => { c.sim.setSea({ swell: 0.4 }); }, actions: a };
}

/** The same sea, driven by the real simulation (to check the sound reads its fields right). */
export function realScenes(): Scene[] {
  return [
    {
      name: "real.wave.1", seconds: 16, real: true, opts: { ambience: false, music: false },
      setup: (c) => c.sim.setSea({ swell: 0 }),
      actions: [{ t: 0.5, run: (c) => c.sim.sendWave(1) }, { t: 8, run: (c) => c.sim.sendWave(1.4) }],
    },
    { ...surgeScene(), name: "real.surge", real: true },
  ];
}

// ---------------------------------------------------------------------------------------------
// Offline rendering
// ---------------------------------------------------------------------------------------------

export interface Rendered {
  buffer: AudioBuffer;
  stats: EngineStats;
  /** Nodes alive, sampled every step. */
  nodes: number[];
  ms: number;
}

export async function render(scene: Scene, sampleRate = 44100): Promise<Rendered> {
  const t0 = performance.now();
  const len = Math.ceil(scene.seconds * sampleRate);
  const ctx = new OfflineAudioContext(2, len, sampleRate);
  const bus = createBus();
  let sim: SceneSim;
  if (scene.real) {
    const { createSim } = await import("../src/sim");
    const real = createSim(bus);
    real.reset(scene.beach ?? "dunes");
    sim = real;
  } else {
    const fake = new FakeSim(bus);
    if (scene.beach) fake.beach = scene.beach;
    sim = fake;
  }
  const engine = createEngine(ctx, ctx.destination, bus, sim, scene.opts);
  engine.setVolumes(1, scene.music ?? 0);
  const c: SceneCtx = { bus, sim, engine };
  scene.setup?.(c);
  const actions = [...scene.actions].sort((x, y) => x.t - y.t);
  let ai = 0;
  const quantum = 128;
  const stepFrames = quantum * Math.round((0.05 * sampleRate) / quantum);
  const step = stepFrames / sampleRate;
  const nodes: number[] = [];
  const tick = () => {
    const now = ctx.currentTime;
    while (ai < actions.length && actions[ai].t <= now + 1e-6) actions[ai++].run(c);
    sim.step(step);
    engine.update(step);
    nodes.push(engine.stats().live);
  };
  tick();
  for (let f = stepFrames; f < len; f += stepFrames) {
    const at = f / sampleRate;
    ctx.suspend(at).then(() => { tick(); ctx.resume(); });
  }
  const buffer = await ctx.startRendering();
  return { buffer, stats: engine.stats(), nodes, ms: performance.now() - t0 };
}

// ---------------------------------------------------------------------------------------------
// Measuring
// ---------------------------------------------------------------------------------------------

export interface Analysis {
  peakDb: number;
  rmsDb: number;
  /** Loudest 400 ms (K-weighted, roughly LUFS momentary max). */
  loudMax: number;
  /** Mean K-weighted loudness over the whole render (for beds). */
  loudMean: number;
  /** loudMax as heard on a phone speaker (nothing below 300 Hz). */
  phoneMax: number;
  dc: number;
  nan: number;
  clipped: number;
  /** Energy split into bands (fractions): < 150 Hz, 150..800, 800..4k, > 4k. */
  bands: number[];
  centroid: number;
  /** Seconds above -60 dB from the first sound to the last. */
  length: number;
  /** Correlation between left and right (1: mono). */
  corr: number;
}

const db = (v: number) => (v > 0 ? 20 * Math.log10(v) : -200);

async function kWeighted(buf: AudioBuffer, phone = false): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(buf.numberOfChannels, buf.length, buf.sampleRate);
  const s = ctx.createBufferSource();
  s.buffer = buf;
  let src: AudioNode = s;
  if (phone) {
    // A phone speaker: almost nothing below 300 Hz.
    for (let i = 0; i < 2; i++) {
      const f = ctx.createBiquadFilter();
      f.type = "highpass"; f.frequency.value = 300; f.Q.value = 0.7;
      src.connect(f); src = f;
    }
  }
  const shelf = ctx.createBiquadFilter();
  shelf.type = "highshelf"; shelf.frequency.value = 1680; shelf.gain.value = 4;
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass"; hp.frequency.value = 38; hp.Q.value = 0.5;
  src.connect(shelf).connect(hp).connect(ctx.destination);
  s.start();
  return ctx.startRendering();
}

export async function analyse(buf: AudioBuffer): Promise<Analysis> {
  const L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
  const n = buf.length, sr = buf.sampleRate;
  let peak = 0, sum = 0, dc = 0, nan = 0, clipped = 0, lr = 0, ll = 0, rr = 0;
  let first = -1, lastI = -1;
  for (let i = 0; i < n; i++) {
    const a = L[i], b = R[i];
    if (!Number.isFinite(a) || !Number.isFinite(b)) { nan++; continue; }
    const m = Math.max(Math.abs(a), Math.abs(b));
    if (m > peak) peak = m;
    if (m >= 0.999) clipped++;
    if (m > 0.001) { if (first < 0) first = i; lastI = i; }
    sum += a * a + b * b;
    dc += a + b;
    lr += a * b; ll += a * a; rr += b * b;
  }
  const win = Math.floor(0.4 * sr), hop = Math.floor(0.1 * sr);
  const momentaryMax = (b: AudioBuffer) => {
    const KL = b.getChannelData(0), KR = b.numberOfChannels > 1 ? b.getChannelData(1) : KL;
    let mx = -200, total = 0;
    for (let i = 0; i < n; i++) total += KL[i] * KL[i] + KR[i] * KR[i];
    for (let s0 = 0; s0 + win <= n; s0 += hop) {
      let e = 0;
      for (let i = s0; i < s0 + win; i++) e += KL[i] * KL[i] + KR[i] * KR[i];
      const l = -0.691 + 10 * Math.log10(e / win + 1e-20);
      if (l > mx) mx = l;
    }
    return { mx, total };
  };
  const { mx: loudMax, total } = momentaryMax(await kWeighted(buf));
  const { mx: phoneMax } = momentaryMax(await kWeighted(buf, true));
  // Spectrum: average of FFT frames over the sounding part.
  const size = 2048;
  const spec = new Float64Array(size / 2);
  const re = new Float64Array(size), im = new Float64Array(size);
  let frames = 0;
  const startI = Math.max(0, first), endI = Math.max(startI + size, lastI);
  const stride = Math.max(size, Math.floor((endI - startI) / 200));
  for (let s0 = startI; s0 + size <= Math.min(n, endI + size); s0 += stride) {
    for (let i = 0; i < size; i++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
      re[i] = ((L[s0 + i] + R[s0 + i]) / 2) * w; im[i] = 0;
    }
    fft(re, im);
    for (let k = 0; k < size / 2; k++) spec[k] += re[k] * re[k] + im[k] * im[k];
    frames++;
  }
  const edges = [150, 800, 4000];
  const bands = [0, 0, 0, 0];
  let cnum = 0, cden = 0, all = 0;
  for (let k = 1; k < size / 2; k++) {
    const f = (k * sr) / size;
    const e = spec[k];
    const b = f < edges[0] ? 0 : f < edges[1] ? 1 : f < edges[2] ? 2 : 3;
    bands[b] += e; all += e;
    cnum += f * e; cden += e;
  }
  return {
    peakDb: db(peak),
    rmsDb: db(Math.sqrt(sum / (2 * n))),
    loudMax,
    loudMean: -0.691 + 10 * Math.log10(total / n + 1e-20),
    phoneMax,
    dc: dc / (2 * n),
    nan, clipped,
    bands: bands.map((b) => (all > 0 ? b / all : 0)),
    centroid: cden > 0 ? cnum / cden : 0,
    length: first < 0 ? 0 : (lastI - first) / sr,
    corr: ll > 0 && rr > 0 ? lr / Math.sqrt(ll * rr) : 1,
  };
}

function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k], ai = im[i + k];
        const br = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const bi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ar + br; im[i + k] = ai + bi;
        re[i + k + len / 2] = ar - br; im[i + k + len / 2] = ai - bi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

/** A spectrogram (log frequency 30 Hz..16 kHz, dB colours) with the waveform under it, as a PNG data URL. */
export function spectrogram(buf: AudioBuffer, title = ""): string {
  const L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
  const sr = buf.sampleRate, n = buf.length;
  const size = 2048;
  const W = Math.min(1400, Math.max(300, Math.ceil(buf.duration * 60)));
  const H = 300, WH = 70, TOP = 18;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = TOP + H + WH;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#000"; g.fillRect(0, 0, W, canvas.height);
  const img = g.createImageData(W, H);
  const re = new Float64Array(size), im = new Float64Array(size);
  const fLo = Math.log(30), fHi = Math.log(16000);
  for (let x = 0; x < W; x++) {
    const s0 = Math.floor((x / W) * (n - size));
    for (let i = 0; i < size; i++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
      const v = s0 + i < n ? (L[s0 + i] + R[s0 + i]) / 2 : 0;
      re[i] = v * w; im[i] = 0;
    }
    fft(re, im);
    for (let y = 0; y < H; y++) {
      const f = Math.exp(fLo + ((H - 1 - y) / (H - 1)) * (fHi - fLo));
      const k = Math.min(size / 2 - 1, Math.max(1, Math.round((f * size) / sr)));
      const mag = Math.sqrt(re[k] * re[k] + im[k] * im[k]) / (size / 4);
      const d = clamp((db(mag) + 110) / 100, 0, 1);
      const [r, gg, b] = heat(d);
      const o = (y * W + x) * 4;
      img.data[o] = r; img.data[o + 1] = gg; img.data[o + 2] = b; img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, TOP);
  // Frequency grid.
  g.fillStyle = "rgba(255,255,255,0.5)";
  g.font = "10px monospace";
  for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
    const y = TOP + (H - 1) - ((Math.log(f) - fLo) / (fHi - fLo)) * (H - 1);
    g.fillRect(0, y, 6, 1);
    g.fillText(f >= 1000 ? `${f / 1000}k` : `${f}`, 8, y + 3);
  }
  // Waveform (peak per column).
  const mid = TOP + H + WH / 2;
  g.fillStyle = "#6cf";
  for (let x = 0; x < W; x++) {
    const a = Math.floor((x / W) * n), b = Math.floor(((x + 1) / W) * n);
    let p = 0;
    for (let i = a; i < b; i++) p = Math.max(p, Math.abs(L[i]), Math.abs(R[i]));
    const h = Math.max(1, p * (WH / 2 - 2));
    g.fillRect(x, mid - h, 1, 2 * h);
  }
  g.fillStyle = "#fff";
  g.fillText(`${title}  ${buf.duration.toFixed(1)} s`, 4, 12);
  return canvas.toDataURL("image/png");
}

function heat(v: number): [number, number, number] {
  // black -> blue -> red -> yellow -> white
  const stops: [number, number, number][] = [[0, 0, 0], [20, 20, 110], [170, 30, 90], [250, 170, 30], [255, 255, 220]];
  const x = v * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  const f = x - i;
  const a = stops[i], b = stops[i + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

export const allScenes = (): Scene[] => [...singleSounds(), ...beds(), calmScene(), surgeScene(), ...realScenes()];
