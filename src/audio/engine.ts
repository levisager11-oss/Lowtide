// The sound engine on any BaseAudioContext: the live game uses it on an AudioContext, the
// harness renders it on an OfflineAudioContext to measure it. It listens to the bus, follows
// the sea, and hands each event to the family of sounds it belongs to.
import type { Bus } from "../core/bus";
import type { BeachId } from "../core/catalog";
import type { Sim } from "../core/contracts";
import { createAmbience, type Ambience } from "./ambience";
import { Drift, Kit } from "./kit";
import { createMaster, type Master } from "./master";
import { BEACH_SOUND } from "./mix";
import { createMusic, type Music } from "./music";
import { createRewards, type Rewards } from "./rewards";
import { createSand, type Sand } from "./sand";
import { createSea, type Sea } from "./sea";
import { createThings, type Things } from "./things";
import { createUiSounds, type UiSounds } from "./ui";

/** What the sound reads from the simulation. */
export type SimView = Pick<Sim, "sea" | "fields" | "waterActive" | "beach">;

export interface EngineOptions {
  /** Leave layers out (to render one sound alone). All on by default. */
  sea?: boolean;
  ambience?: boolean;
  music?: boolean;
  seed?: number;
}

export interface EngineStats {
  /** Nodes alive now, the most so far, those in persistent graphs, and one-shot voices sounding. */
  live: number;
  peak: number;
  persistent: number;
  voices: number;
}

export interface Engine {
  readonly kit: Kit;
  readonly master: Master;
  readonly sea: Sea;
  readonly amb: Ambience;
  readonly sand: Sand;
  readonly things: Things;
  readonly rewards: Rewards;
  readonly ui: UiSounds;
  readonly music: Music;
  setVolumes(sound: number, music: number): void;
  setBeach(beach: BeachId): void;
  update(dt: number): void;
  /** After the context was suspended: schedulers start again from now. */
  resync(): void;
  stats(): EngineStats;
  dispose(): void;
}

export function createEngine(ctx: BaseAudioContext, out: AudioNode, bus: Bus, sim: SimView, opts: EngineOptions = {}): Engine {
  const k = new Kit(ctx, opts.seed ?? 1);
  const master = createMaster(k, out);
  const sea = createSea(k, master);
  const amb = createAmbience(k, master);
  const sand = createSand(k, master);
  const things = createThings(k, master);
  const music = createMusic(k, master);
  let beach: BeachId = sim.beach ?? "dunes";
  const rewards = createRewards(k, master, () => BEACH_SOUND[beach].music);
  const ui = createUiSounds(k, master, () => rewards.star());

  const useSea = opts.sea !== false, useAmb = opts.ambience !== false, useMusic = opts.music !== false;
  if (!useSea) master.bus.sea.gain.value = 0;
  if (!useAmb) master.bus.amb.gain.value = 0;
  let soundVol = 0.8, musicVol = 0.5;
  // The shared noise beds wander a little in speed, so their loops never repeat the same way.
  const wander = [new Drift(k, 0.96, 1.04, 6, 14), new Drift(k, 0.96, 1.04, 6, 14), new Drift(k, 0.97, 1.03, 5, 12)];
  const wandering = [master.pink.playbackRate, master.brown.playbackRate, master.white.playbackRate];
  let lastDeny = -1;
  const quiet = () => soundVol < 0.002;

  const offs: (() => void)[] = [];
  const on: Bus["on"] = (name, fn) => {
    const off = bus.on(name, (d) => { try { fn(d); } catch (err) { console.warn("[audio]", name, err); } });
    offs.push(off);
    return off;
  };

  on("game:stroke", (e) => { if (!quiet()) sand.stroke(e); });
  on("game:strokeEnd", () => sand.end());
  on("game:stamp", (e) => { if (!quiet()) things.stamp(e.mold, e.x, e.radius, e.ok); });
  on("game:place", (e) => { if (!quiet()) things.place(e.kind, e.x); });
  on("game:take", (e) => { if (!quiet()) things.take(e.kind, e.x); });
  on("sim:collapse", (e) => { if (!quiet()) things.collapse(e.x, e.volume); });
  on("sim:splash", (e) => { if (!quiet()) things.splash(e.x, e.power); });
  on("sim:wave", (e) => { if (!quiet() && useSea) sea.wave(e.power); });
  on("sim:thing", (e) => { if (!quiet()) things.thing(e.kind, e.what, e.x); });
  on("game:crab", (e) => { if (!quiet()) things.crab(e.mood, e.x); });
  on("game:bell", () => { if (!quiet()) rewards.bell(); });
  on("game:found", (e) => { if (!quiet()) rewards.found(e.first); });
  on("game:shells", (e) => { if (!quiet()) rewards.shells(e.delta); });
  on("game:unlock", () => { if (!quiet()) rewards.unlock(); });
  on("game:goal", (e) => { if (e.done && !quiet()) rewards.goal(); });
  on("game:denied", () => {
    if (quiet() || k.now - lastDeny < 0.15) return;
    lastDeny = k.now;
    rewards.denied();
  });
  on("game:phase", (e) => music.phase(e.phase));
  on("game:result", (e) => {
    if (!e.survived) return;
    if (!quiet()) rewards.survived();
    music.resolve();
  });
  on("game:over", () => {
    if (!quiet()) rewards.end();
    music.rest(9);
  });
  on("ui:sound", (e) => {
    if (quiet()) return;
    if (e.kind === "deny") {
      if (k.now - lastDeny < 0.15) return;
      lastDeny = k.now;
    }
    ui.play(e.kind);
  });

  function setBeach(b: BeachId) {
    beach = b;
    sea.setBeach(b);
    amb.setBeach(b);
    music.setBeach(b);
  }
  setBeach(beach);

  return {
    kit: k, master, sea, amb, sand, things, rewards, ui, music,
    setVolumes(s, m) {
      soundVol = Math.max(0, Math.min(1, s));
      musicVol = Math.max(0, Math.min(1, m));
      master.setVolumes(soundVol, musicVol, k.now);
    },
    setBeach(b) { if (b !== beach) setBeach(b); },
    update(dt) {
      const now = k.now;
      const d = Math.min(0.1, Math.max(0, dt));
      if (sim.beach && sim.beach !== beach) setBeach(sim.beach);
      for (let i = 0; i < 3; i++) if (wander[i].tick(now)) wandering[i].setTargetAtTime(wander[i].v, now, wander[i].tau);
      if (useSea) sea.update(now, d, sim);
      if (useAmb) amb.update(now, d);
      sand.update(now, d);
      music.update(now, useMusic && musicVol > 0.002);
      k.live(now);
    },
    resync() { music.resync(k.now); },
    stats() {
      const now = k.now;
      return { live: k.live(now), peak: k.peak, persistent: k.persistent, voices: k.voiceCount(now) };
    },
    dispose() { for (const off of offs) off(); offs.length = 0; },
  };
}
