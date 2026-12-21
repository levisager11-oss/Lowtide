// The rounds with a sea: rising tides (DESIGN section 6), the tide of the day and challenges.
// build → surge → ebb → result → build ... until the flag falls; the clock and the bell; the tide
// script driving the sea; scoring, shells, bests and Toki scores. Also the free build's
// invited tide, and what the player may put down in each mode.
import { MOLDS, TOOLS, TREASURES, type BeachId, type ThingKind } from "../core/catalog";
import {LOW_TIDE} from "../core/constants";
import type { DailyInfo, Forecast, Metrics, Mode, RunSummary, TideResult } from "../core/contracts";
import { seedOf } from "../core/noise";
import { createBuilder } from "./builder";
import { challengeDef, evaluateChallenge, TOWER_MOLDS, type ChallengeDef, type GoalFacts } from "./challenges";
import type { Ctx } from "./ctx";
import { DAILY_TIDES, dailyPlan, dayNumber, forecastFor, levelAt, tideScript, utcDate, type TideScript } from "./forecast";
import { DECORATIONS } from "./progress";
import { FIRST } from "./first";
import { scoreTide } from "./scoring";
import { BEACH_THINGS, BUCKET_START, BUCKET_START_MOIST, BURY, FREE_ALLOWANCE, RIVER_LITRES_EVERY, IDLE_SEA, STAR_SHELLS, THING_ALLOWANCE, TIDE, TREASURE_PLACE_CAP, WASHED, TOY_LITRE, TOY_CM } from "./tables";

export interface Round {
  startTide(beach: BeachId): void;
  startFirst(): void;
  startDaily(): void;
  startChallenge(id: string): void;
  ringBell(): void;
  nextTide(): void;
  endRun(): void;
  retry(): void;
  /** Stop the round (going to the title, free build or a visit). */
  leave(): void;
  update(dt: number): void;
  /** Work out what may be put down again (after a find, a purchase, a mode change). */
  refreshAllowance(forgetLost?: boolean): void;
  /** Work out the tools and molds of this round again. */
  refreshTools(): void;
  /** Free build: let a tide in, 0..1 strong. */
  inviteTide(strength: number): void;
  /** True while an invited tide runs in free build. */
  freeTideRunning(): boolean;
  daily(now?: number): DailyInfo;
  /** For tests: the current tide script. */
  script(): TideScript | null;
  /** Prepare a fresh beach for a mode (reset, camera, things). */
  freshBeach(beach: BeachId): void;
}

interface Run {
  mode: Mode;
  /** The guided first castle (tide 1 only: no clock while it runs, a gentle tide). */
  guided: boolean;
  beach: BeachId;
  seed: number;
  /** The run's score and shells so far, and the tallest castle that survived a tide (cm). */
  score: number;
  shells: number;
  tallest: number;
  survived: number;
  challenge: ChallengeDef | null;
  dailyDate: string | null;
  dailyForecasts: Forecast[];
  // This tide:
  script: TideScript | null;
  t: number;
  sent: number;
  before: Metrics | null;
  bellLeft: number;
  bellSeconds: number;
  flagWet: boolean;
  flagDown: boolean;
  fallTimer: number;
  wet: Set<number>;
  tideDone: boolean;
  evalTimer: number;
}

export function createRound(ctx: Ctx): Round {
  const { sim, bus, state, renderer } = ctx;
  const P = () => ctx.parts;
  let run: Run | null = null;
  let freeTide: { script: TideScript; t: number; sent: number } | null = null;
  let lastGoals: boolean[] = [];

  // ---- Helpers -----------------------------------------------------------------------------

  const clockFor = (n: number) => Math.max(TIDE.clockMin, TIDE.clockFirst - TIDE.clockStep * (n - 1));

  function idleSea(): void {
    sim.setSea({ level: LOW_TIDE, rate: IDLE_SEA.rate, swell: IDLE_SEA.swell, period: IDLE_SEA.period });
  }

  function setPhase(phase: typeof state.phase): void {
    state.phase = phase;
    bus.emit("game:phase", { phase, tide: state.tide?.number ?? 0 });
    P().tools.refreshCursor();
    ctx.store.changed();
  }

  function screenEvent(): void {
    bus.emit("game:screen", { screen: state.screen, mode: state.mode, beach: state.beach });
  }

  /** Allowance of things for the current mode. */
  function allowance(): Partial<Record<ThingKind, number>> {
    const a: Partial<Record<ThingKind, number>> = {};
    const prof = state.profile;
    const mode = state.mode;
    if (!mode || mode === "visit") return a;
    if (mode === "challenge") {
      const def = run?.challenge;
      if (def) Object.assign(a, def.things);
      return a;
    }
    const free = mode === "free";
    for (const k of DECORATIONS) if (P().progress.owns("thing:" + k)) a[k] = free ? FREE_ALLOWANCE : THING_ALLOWANCE[k] ?? 2;
    a.flag = free ? 10 : 1;
    for (const k of TREASURES) {
      const n = prof.treasures[k] ?? 0;
      if (n > 0) a[k] = Math.min(free ? TREASURE_PLACE_CAP * 4 : TREASURE_PLACE_CAP, n);
    }
    // A beach's own bits lie about for anyone to use there.
    for (const [k, n] of Object.entries(BEACH_THINGS[state.beach] ?? {}) as [ThingKind, number][]) a[k] = Math.max(a[k] ?? 0, free ? FREE_ALLOWANCE : n);
    return a;
  }

  function refreshTools(): void {
    const mode = state.mode;
    if (!mode || mode === "visit") { state.tools = []; state.molds = []; }
    else if (mode === "challenge" && run?.challenge) {
      state.tools = [...run.challenge.tools];
      state.molds = [...run.challenge.molds];
    } else {
      state.molds = MOLDS.filter((m) => P().progress.owns("mold:" + m));
      state.tools = TOOLS.filter((t) => P().progress.owns("tool:" + t));
    }
    if (!state.molds.length) state.tools = state.tools.filter((t) => t !== "mold");
    if (!Object.keys(state.stock).length) state.tools = state.tools.filter((t) => t !== "place");
    if (state.tools.length && !state.tools.includes(state.tool)) state.tool = state.tools[0];
    if (state.molds.length && !state.molds.includes(state.mold)) state.mold = state.molds[0];
    const stockKinds = Object.keys(state.stock) as ThingKind[];
    if (stockKinds.length && !stockKinds.includes(state.thing)) state.thing = stockKinds.includes("flag") ? "flag" : stockKinds[0];
    P().tools.refreshCursor();
    ctx.store.changed();
  }

  function refreshAllowance(forgetLost = false): void {
    P().book.setAllowance(allowance(), forgetLost);
    refreshTools();
  }

  function freshBeach(beach: BeachId): void {
    P().tools.cancel();
    freeTide = null;
    state.beach = beach;
    sim.reset(beach);
    sim.clearHistory();
    idleSea();
    P().book.reset({});
    P().tools.stamps.length = 0;
    renderer.setBeach(beach);
    renderer.setTimeOfDay(null);
    renderer.setCrab(state.profile.settings.crab, state.profile.crabShell);
    state.canUndo = false;
    state.canRedo = false;
  }

  function fillBucket(litres: number, capacity: number): void {
    state.bucket = { litres: Math.min(litres, capacity), capacity, moist: BUCKET_START_MOIST, endless: false };
  }

  function newRun(mode: Mode, beach: BeachId, seed: number, challenge: ChallengeDef | null = null): Run {
    return {
      mode, guided: false, beach, seed, score: 0, shells: 0, tallest: 0, survived: 0, challenge,
      dailyDate: null, dailyForecasts: [],
      script: null, t: 0, sent: 0, before: null, bellLeft: 0, bellSeconds: 0,
      flagWet: false, flagDown: false, fallTimer: 0, wet: new Set(), tideDone: false, evalTimer: 0,
    };
  }

  function enterPlay(mode: Mode): void {
    state.screen = "play";
    state.mode = mode;
    state.paused = false;
    state.summary = null;
    state.challenge = null;
    state.free = null;
    state.visit = null;
    state.tide = null;
    renderer.setCameraMode("play");
    renderer.focus(0, -0.6);
  }

  // ---- Starting rounds ---------------------------------------------------------------------

  function startTide(beach: BeachId): void {
    if (!P().progress.owns("beach:" + beach)) beach = "dunes";
    leave();
    enterPlay("tide");
    freshBeach(beach);
    run = newRun("tide", beach, (ctx.random() * 2 ** 31) | 0);
    fillBucket(BUCKET_START, P().progress.bucketLevel());
    P().progress.add("runs");
    beginBuild(1);
    P().crab.startGuide();
    newBeachEvent(beach);
    screenEvent();
  }

  /** The guided first castle: a rising-tides run on the dunes, its first low tide led step by step. */
  function startFirst(): void {
    leave();
    enterPlay("tide");
    freshBeach("dunes");
    run = newRun("tide", "dunes", (ctx.random() * 2 ** 31) | 0);
    run.guided = true;
    fillBucket(BUCKET_START, P().progress.bucketLevel());
    P().progress.add("runs");
    beginBuild(1);
    P().first.start();
    screenEvent();
  }

  function newBeachEvent(beach: BeachId): void {
    if (beach === "coral" || beach === "delta") P().progress.event("new_beach");
  }

  function startDaily(): void {
    const date = utcDate(Date.now());
    const plan = dailyPlan(date);
    leave();
    enterPlay("daily");
    freshBeach(plan.beach);
    run = newRun("daily", plan.beach, plan.seed);
    run.dailyDate = date;
    run.dailyForecasts = plan.forecasts;
    fillBucket(BUCKET_START, P().progress.bucketLevel());
    const stats = state.profile.stats;
    if (stats.dailyDay !== dayNumber(date)) {
      stats.dailyDay = dayNumber(date);
      P().progress.add("dailyDays");
      P().progress.event("daily_played");
      P().progress.check();
    }
    beginBuild(1);
    newBeachEvent(plan.beach);
    screenEvent();
  }

  function startChallenge(id: string): void {
    const def = challengeDef(id);
    if (!def) return;
    leave();
    enterPlay("challenge");
    freshBeach(def.beach);
    run = newRun("challenge", def.beach, seedOf("challenge-" + id), def);
    fillBucket(def.sand, def.capacity);
    if (def.setup) {
      const before = new Set(sim.things.map((t) => t.id));
      def.setup(createBuilder(sim));
      for (const t of sim.things) if (!before.has(t.id)) P().book.mark(t.id, "setup");
      sim.settle(1.5);
      sim.clearHistory();
    }
    lastGoals = [];
    beginBuild(1);
    screenEvent();
  }

  function retry(): void {
    if (!run) return;
    if (run.mode === "tide") startTide(run.beach);
    else if (run.mode === "daily") startDaily();
    else if (run.mode === "challenge" && run.challenge) startChallenge(run.challenge.id);
  }

  function leave(): void {
    if (state.mode === "free") P().free.autosave();
    if (run && state.phase !== "over" && state.phase !== "idle" && run.mode !== "challenge") {
      // Leaving mid-run still counts what was scored.
      finishRun(false);
    }
    P().crab.stopGuide();
    P().first.stop();
    run = null;
    freeTide = null;
  }

  // ---- Phases ------------------------------------------------------------------------------

  function forecastOf(n: number): Forecast {
    if (!run) return forecastFor(n, "dunes", 0);
    if (run.mode === "daily") return run.dailyForecasts[n - 1] ?? forecastFor(n * 2, run.beach, run.seed);
    if (run.mode === "challenge") return run.challenge?.tide ?? { height: 0, chop: 0, waves: 0, special: null };
    if (run.guided && n === 1) return { ...FIRST.forecast };
    return forecastFor(n, run.beach, run.seed);
  }

  function beginBuild(n: number): void {
    if (!run) return;
    const total = run.mode === "challenge" && run.challenge ? run.challenge.time : clockFor(n);
    state.tide = {
      number: n, clock: total, clockTotal: total, forecast: forecastOf(n), progress: 0,
      score: run.score, flagPlaced: false, last: state.tide?.last ?? null,
    };
    if (run.mode === "challenge") state.tide.last = null;
    run.script = null;
    run.t = 0; run.sent = 0; run.before = null; run.bellLeft = 0; run.bellSeconds = 0;
    run.flagWet = false; run.flagDown = false; run.fallTimer = 0; run.tideDone = false;
    run.wet = new Set();
    sim.clearHistory();
    state.canUndo = false; state.canRedo = false;
    idleSea();
    refreshAllowance(true);
    const bury = run.mode === "challenge" ? BURY.challenge : run.mode === "daily" ? BURY.daily : BURY.tide;
    P().treasures.bury(bury);
    if (run.mode === "challenge") evaluate();
    setPhase("build");
    if (state.tide.forecast.special && run.mode !== "challenge") P().crab.tip("crab.tip.special." + state.tide.forecast.special);
    if (run.mode !== "challenge" && (state.beach === "coral" || state.beach === "delta")) P().crab.tip("crab.tip.beach." + state.beach);
  }

  function ringBell(): void {
    if (!run || state.phase !== "build" || !state.tide) {
      if (state.screen === "play") bus.emit("game:denied", { why: "phase" });
      return;
    }
    const tide = state.tide;
    if (run.mode !== "challenge" && P().book.flag() === null) {
      bus.emit("game:denied", { why: "phase" });
      P().crab.say("crab.note.flagFirst");
      return;
    }
    P().tools.cancel();
    P().first.bell();
    run.bellLeft = tide.clockTotal > 0 ? tide.clock / tide.clockTotal : 0;
    run.bellSeconds = tide.clock;
    bus.emit("game:bell", {});
    ctx.buzz(35);
    P().progress.add("bells");
    if (run.bellLeft > 0.5) P().progress.add("earlyBells");
    P().progress.check();
    startSurge();
  }

  function startSurge(): void {
    if (!run || !state.tide) return;
    run.before = sim.measure();
    if (run.mode === "challenge" && !run.challenge?.tide) {
      // No sea in this challenge: the bell ends it.
      run.tideDone = true;
      finishChallenge();
      return;
    }
    run.script = tideScript(state.tide.forecast, run.beach, run.seed + state.tide.number * 131);
    run.t = 0;
    run.sent = 0;
    sim.setSea({ swell: run.script.swell, period: run.script.period });
    sim.clearHistory();
    setPhase("surge");
  }

  function driveSea(script: TideScript, t: number, sentIn: number): number {
    const ahead = levelAt(script.levels, t + 1);
    sim.setSea({ level: ahead, rate: Math.max(0.004, Math.abs(ahead - sim.sea.level) / 1 + 0.002) });
    let sent = sentIn;
    while (sent < script.waves.length && script.waves[sent].t <= t) {
      sim.sendWave(script.waves[sent].power);
      sent++;
    }
    return sent;
  }

  function flagThing() {
    const id = P().book.flag();
    return id === null ? null : sim.thing(id) ?? null;
  }

  function updateSurge(dt: number): void {
    if (!run || !run.script || !state.tide) return;
    const s = run.script;
    // After the flag fell: a moment to watch it, then the result.
    if (run.flagDown) {
      run.fallTimer -= dt;
      sim.setSea({ level: LOW_TIDE, rate: 0.03 });
      if (run.fallTimer <= 0) finishTide();
      return;
    }
    run.t += dt;
    run.sent = driveSea(s, run.t, run.sent);
    state.tide.progress = Math.min(1, run.t / (s.surge + s.ebb));
    // Who got wet.
    const flag = flagThing();
    if (flag && sim.waterAt(flag.x, flag.z) > TIDE.wet) run.flagWet = true;
    for (const t of sim.things) if (t.kind === "chest" && sim.waterAt(t.x, t.z) > TIDE.wet) run.wet.add(t.id);
    if (run.mode !== "challenge" && (!flag || flag.state === "fallen" || flag.state === "floating" || flag.state === "gone")) {
      flagFell();
      return;
    }
    if (state.phase === "surge" && run.t >= s.surge) setPhase("ebb");
    if (run.t >= s.surge + s.ebb) finishTide();
    if (run.mode === "challenge") { run.evalTimer -= dt; if (run.evalTimer <= 0) { run.evalTimer = 0.5; evaluate(); } }
    ctx.store.changed();
  }

  function flagFell(): void {
    if (!run || run.flagDown) return;
    run.flagDown = true;
    run.fallTimer = TIDE.fallDelay;
    bus.emit("game:crab", { mood: "scared" });
    ctx.buzz([40, 60, 40]);
  }

  // ---- Results -----------------------------------------------------------------------------

  function finishTide(): void {
    if (!run || !state.tide) return;
    run.tideDone = true;
    idleSea();
    P().book.sync(true);
    if (run.mode === "challenge") { finishChallenge(); return; }
    const after = sim.measure();
    const flag = flagThing();
    const standing = !run.flagDown && !!flag && flag.state === "ok";
    const kept = P().book.ids("player").map((id) => sim.thing(id)).filter((t) => t && t.kind !== "flag" && t.state === "ok").length;
    const n = state.tide.number;
    const sc = scoreTide({
      tide: n, before: run.before ?? after, after, flagStanding: standing, flagDry: !run.flagWet,
      thingsKept: kept, bellLeft: run.bellLeft, bellSeconds: run.bellSeconds,
    });
    run.score += sc.points;
    const result: TideResult = { tide: n, lines: sc.lines, points: sc.points, total: run.score, shells: sc.shells, survived: standing, lost: sc.lost, first: run.guided && n === 1 };
    state.tide.last = result;
    state.tide.score = run.score;
    state.tide.progress = 1;
    if (standing) {
      run.survived = n;
      run.tallest = Math.max(run.tallest, sc.tallestCm);
      P().progress.add("tidesTotal");
      P().progress.add("tides." + run.beach);
      P().progress.max("moatBest", Math.round(after.moat / TOY_LITRE));
      if (run.mode === "tide") {
        const best = state.profile.best;
        best.tallest = Math.max(best.tallest, sc.tallestCm);
        best.tides = Math.max(best.tides, n);
      }
      if (n === 1) P().progress.event("tide_1");
      if (n === 3) P().progress.event("tide_3");
      if (n === 5) P().progress.event("tide_5");
      if (sc.shells) { P().progress.shells(sc.shells); run.shells += sc.shells; }
      P().treasures.washUp(WASHED.min + Math.floor(ctx.random() * (WASHED.max - WASHED.min + 1)));
      // Keep a running score on Toki in case the tab is closed mid-run.
      if (run.mode === "tide") ctx.toki.score(run.score);
    }
    if (run.guided && n === 1) P().first.tideDone(standing);
    P().progress.check();
    bus.emit("game:result", result);
    P().book.recount();
    const lastDaily = run.mode === "daily" && n >= DAILY_TIDES;
    if (!standing || lastDaily) {
      setPhase("result");
      finishRun(true);
    } else setPhase("result");
  }

  function finishRun(emit: boolean): void {
    if (!run) return;
    const prof = state.profile;
    let best = false;
    const beachBest = "best." + run.beach;
    if (run.mode !== "challenge" && run.score > (prof.stats[beachBest] ?? 0)) prof.stats[beachBest] = run.score;
    if (run.mode === "tide") {
      if (run.score > prof.best.score) { prof.best.score = run.score; best = run.score > 0; }
      ctx.toki.score(run.score);
      if (run.survived > 0) ctx.toki.score(run.survived, "tides");
      if (run.tallest > 0) ctx.toki.score(run.tallest, "tallest");
      // The two newest beaches have lists of their own.
      if ((run.beach === "coral" || run.beach === "delta") && run.score > 0) ctx.toki.score(run.score, run.beach);
    } else if (run.mode === "daily" && run.dailyDate) {
      const day = dayNumber(run.dailyDate);
      const prev = prof.stats.dailyBestDay === day ? prof.stats.dailyBest ?? 0 : -1;
      if (run.score > prev) {
        best = true;
        prof.stats.dailyBestDay = day;
        prof.stats.dailyBest = run.score;
      }
      ctx.toki.score(run.score, "daily");
    }
    P().progress.event("run_over");
    P().progress.check();
    const summary: RunSummary = {
      mode: run.mode, beach: run.beach, tides: run.survived, score: run.score, shells: run.shells,
      tallest: run.tallest, best, stars: 0,
    };
    state.summary = summary;
    ctx.profileChanged();
    if (emit) {
      P().tools.cancel();
      setPhase("over");
      bus.emit("game:over", summary);
    }
  }

  // ---- Challenges --------------------------------------------------------------------------

  function towersStanding(): number {
    const towers = P().tools.stamps.filter((s) => (TOWER_MOLDS as string[]).includes(s.mold));
    // Molds stacked on the same spot count once.
    const spots: typeof towers = [];
    for (const s of towers) {
      const near = spots.find((o) => Math.hypot(o.x - s.x, o.z - s.z) < Math.max(o.radius, s.radius) * 0.8);
      if (near) { if (s.height > near.height) Object.assign(near, s); }
      else spots.push({ ...s });
    }
    let n = 0;
    for (const s of spots) {
      const m = sim.measureAround(s.x, s.z, s.radius * 0.7);
      if (m.tallest >= s.height * 0.6) n++;
    }
    return n;
  }

  function facts(): GoalFacts {
    return {
      sim, now: sim.measure(), before: run?.before ?? null, tideDone: !!run?.tideDone,
      wet: run?.wet ?? new Set(), towers: towersStanding(),
      bellLeft: run && run.before ? run.bellSeconds : null, things: sim.things,
    };
  }

  function evaluate(): void {
    if (!run?.challenge) return;
    const e = evaluateChallenge(run.challenge, facts());
    state.challenge = { id: run.challenge.id, goals: e.goals, stars: e.stars, nextStar: e.nextStar };
    e.goals.forEach((g, i) => {
      if (lastGoals[i] !== g.done) bus.emit("game:goal", { index: i, done: g.done });
    });
    lastGoals = e.goals.map((g) => g.done);
    ctx.store.changed();
  }

  function finishChallenge(): void {
    if (!run?.challenge) return;
    const def = run.challenge;
    run.tideDone = true;
    evaluate();
    const stars = state.challenge?.stars ?? 0;
    const prof = state.profile;
    const had = prof.stars[def.id] ?? 0;
    let shells = 0;
    if (stars > had) {
      prof.stars[def.id] = stars;
      shells = (stars - had) * STAR_SHELLS;
      P().progress.shells(shells);
      if (had === 0) P().progress.give(def.gives, null);
      P().progress.add("challengesDone", had === 0 ? 1 : 0);
    }
    if (stars > 0) P().progress.event("challenge_done");
    P().progress.check();
    const summary: RunSummary = {
      mode: "challenge", beach: def.beach, tides: run.challenge.tide && stars > 0 ? 1 : 0, score: 0,
      shells, tallest: Math.round(sim.measure().tallest / TOY_CM), best: stars > had, stars,
    };
    state.summary = summary;
    ctx.profileChanged();
    P().tools.cancel();
    idleSea();
    setPhase("over");
    bus.emit("game:over", summary);
  }

  // ---- Every frame -------------------------------------------------------------------------

  /** On the delta: how much of the river the player has led into holes of their own (for river_keeper). */
  let riverCheck = 0;
  function checkRiver(dt: number): void {
    if (state.beach !== "delta" || state.mode === "visit" || state.mode === "challenge") return;
    if (state.phase !== "build" && !(state.mode === "free" && state.phase === "idle")) return;
    riverCheck -= dt;
    if (riverCheck > 0) return;
    riverCheck = RIVER_LITRES_EVERY;
    const litres = Math.round(sim.measure().moat / TOY_LITRE);
    if (litres > (state.profile.stats.riverMoat ?? 0)) {
      P().progress.max("riverMoat", litres);
      P().progress.check();
    }
  }

  function update(dt: number): void {
    if (state.paused || state.screen !== "play") return;
    checkRiver(dt);
    if (freeTide) {
      freeTide.t += dt;
      freeTide.sent = driveSea(freeTide.script, freeTide.t, freeTide.sent);
      if (freeTide.t > freeTide.script.surge + freeTide.script.ebb) { freeTide = null; idleSea(); ctx.store.changed(); }
    }
    if (!run || !state.tide) return;
    if (state.phase === "build") {
      // No clock while the first castle is being learnt.
      if (!(run.guided && P().first.active)) state.tide.clock = Math.max(0, state.tide.clock - dt);
      if (run.mode === "challenge") { run.evalTimer -= dt; if (run.evalTimer <= 0) { run.evalTimer = 0.5; evaluate(); } }
      if (state.tide.clock <= 0) clockOut();
      ctx.store.changed();
    } else if (state.phase === "surge" || state.phase === "ebb") {
      updateSurge(dt);
    }
  }

  /** The clock ran out: the sea comes anyway (the flag is planted for the player if they forgot). */
  function clockOut(): void {
    if (!run || !state.tide) return;
    if (run.mode !== "challenge" && P().book.flag() === null) {
      const m = sim.measure();
      const id = sim.addThing({ kind: "flag", variant: 0, x: m.tallestX, z: Math.min(m.tallestZ, 0.5), rot: 0, scale: 1 });
      P().book.mark(id, "player");
      P().book.recount();
      P().crab.say("crab.note.autoFlag");
    }
    state.tide.clock = 0;
    P().tools.cancel();
    run.bellLeft = 0;
    run.bellSeconds = 0;
    bus.emit("game:bell", {});
    startSurge();
  }

  // ---- Free build's invited tide -----------------------------------------------------------

  function inviteTide(strength: number): void {
    if (state.mode !== "free") return;
    const f = { height: Math.max(0, Math.min(1, strength)) * 0.85, chop: 0.1 + strength * 0.6, waves: Math.round(2 + strength * 8), special: null };
    freeTide = { script: tideScript(f, state.beach, (ctx.random() * 2 ** 31) | 0), t: 0, sent: 0 };
    sim.setSea({ swell: freeTide.script.swell, period: freeTide.script.period });
    bus.emit("game:bell", {});
    ctx.store.changed();
  }

  // ---- Bus ---------------------------------------------------------------------------------

  bus.on("sim:thing", (e) => {
    const owner = P().book.owner(e.id);
    if (owner === undefined) return;
    if (e.kind === "flag" && owner === "player" && run && state.tide && run.mode !== "challenge") {
      if ((state.phase === "surge" || state.phase === "ebb") && (e.what === "fell" || e.what === "floated" || e.what === "lost")) {
        flagFell();
      } else if (state.phase === "build" && (e.what === "fell" || e.what === "lost")) {
        // The player dug it out: it goes back in the pocket.
        if (e.what === "fell") sim.removeThing(e.id);
        P().book.forget(e.id);
        P().book.recount();
        P().crab.say("crab.note.flagBack");
      }
    }
    if (e.what === "lost" || e.what === "crumbled") {
      if (owner === "player") P().book.lost(e.id, e.kind);
      else if (owner !== "wild") P().book.forget(e.id);
      P().book.recount();
    }
  });

  // Finds during a run count towards its shells on the end card.
  bus.on("game:found", (e) => {
    if (run && state.phase !== "over") run.shells += e.shells;
  });

  const self: Round = {
    startTide, startFirst, startDaily, startChallenge, ringBell, retry, leave, update,
    nextTide() {
      if (!run || state.phase !== "result" || !state.tide) return;
      beginBuild(state.tide.number + 1);
    },
    endRun() {
      if (!run) return;
      if (run.mode === "challenge") {
        if (state.phase !== "over") finishChallenge();
        return;
      }
      if (state.phase === "over") return;
      finishRun(true);
    },
    refreshAllowance,
    refreshTools,
    inviteTide,
    freeTideRunning: () => freeTide !== null,
    daily(now = Date.now()) {
      const date = utcDate(now);
      const plan = dailyPlan(date);
      const day = dayNumber(date);
      const stats = state.profile.stats;
      return { date, beach: plan.beach, forecast: plan.forecasts[0], best: stats.dailyBestDay === day ? stats.dailyBest ?? 0 : null };
    },
    script: () => run?.script ?? freeTide?.script ?? null,
    freshBeach,
  };
  return self;
}
