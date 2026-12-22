// The game: modes, rules, progress, saving and Toki, put together from the parts in this folder.
// No three.js and no DOM beyond localStorage, navigator, timers and window.toki.
import type { Bus } from "../core/bus";
import { BEACHES, CRAB_SHELLS, FLAGS, TREASURES, treasuresOf, BOTTLES, type ThingDef, THINGS } from "../core/catalog";
import { clamp } from "../core/constants";
import type { Actions, Game, GameRenderer, Settings, Sim } from "../core/contracts";
import { detectLang, setLang } from "../core/i18n";
import { createBook } from "./book";
import { createBuilder } from "./builder";
import { CHALLENGES } from "./challenges";
import { createCrab } from "./crab";
import { vibrate, type Ctx, type Parts } from "./ctx";
import { createFree } from "./free";
import { createGallery } from "./gallery";
import { createFirst } from "./first";
import { pickById } from "./picks";
import { createProgress, itemDef, MILESTONES } from "./progress";
import { createRound } from "./round";
import { createSaver, loadProfile } from "./save";
import { createState, createStore, defaultProfile } from "./state";
import { createTokiBridge } from "./toki";
import { createTools } from "./tools";
import { createTreasures } from "./treasures";
import "./texts";

/** The castle behind the title menu the very first time. */
const TITLE_PICK = "classic_keep";

export function createGame(deps: { sim: Sim; bus: Bus; renderer: GameRenderer }): Game {
  const { sim, bus, renderer } = deps;
  const profile = loadProfile();
  const state = createState(profile);
  const store = createStore();
  const saver = createSaver(() => state.profile);
  const toki = createTokiBridge();

  const ctx: Ctx = {
    sim, bus, renderer, state, store, saver, toki,
    parts: {} as Parts,
    profileChanged() { saver.soon(); store.changed(); },
    buzz(ms) { vibrate(ctx, ms); },
    random: Math.random,
  };
  const parts = ctx.parts;
  parts.progress = createProgress(ctx);
  parts.book = createBook(ctx);
  parts.tools = createTools(ctx);
  parts.crab = createCrab(ctx);
  parts.treasures = createTreasures(ctx);
  parts.round = createRound(ctx);
  parts.free = createFree(ctx);
  parts.gallery = createGallery(ctx);
  parts.first = createFirst(ctx);
  const { progress, book, tools, crab, treasures, round, free, gallery } = parts;

  // The sim's history is cleared at every new phase and screen: the bucket's goes with it.
  bus.on("game:phase", () => tools.clearHistory());
  bus.on("game:screen", () => tools.clearHistory());

  // Phones feel what falls and the big waves of the tide, a few times a second at most.
  let felt = 0;
  const feel = (ms: number) => { const now = Date.now(); if (state.screen !== "play" || now - felt < 260) return; felt = now; ctx.buzz(ms); };
  bus.on("sim:collapse", (e) => { if (e.volume > 0.02) feel(Math.min(28, Math.round(8 + e.volume * 120))); });
  bus.on("sim:wave", (e) => { if (state.phase !== "build" && e.power > 0.6) feel(Math.min(24, Math.round(6 + e.power * 14))); });

  const undoAllowed = () => tools.usable() === "ok" && (state.mode === "free" || state.phase === "build");

  function syncUndo(): void {
    if (state.canUndo !== sim.canUndo || state.canRedo !== sim.canRedo) {
      state.canUndo = sim.canUndo;
      state.canRedo = sim.canRedo;
      store.changed();
    }
  }

  // ---- Settings ----------------------------------------------------------------------------

  function applySettings(s: Settings): void {
    setLang(s.lang ?? detectLang());
    // (The saver first: while it is on, the level waits.)
    try { renderer.setSaver?.(s.saver); } catch { /* renderer not ready */ }
    try { renderer.setQuality(s.quality); } catch { /* renderer not ready */ }
    try { renderer.setCrab(s.crab, state.profile.crabShell); } catch { /* renderer not ready */ }
    bus.emit("game:settings", s);
  }

  // ---- The title screen --------------------------------------------------------------------

  function toTitle(): void {
    free.autosave();
    round.leave();
    tools.cancel();
    crab.stopGuide();
    parts.first.stop();
    state.screen = "title";
    state.mode = null;
    state.phase = "idle";
    state.paused = false;
    state.tide = null;
    state.challenge = null;
    state.free = null;
    state.visit = null;
    state.tools = [];
    state.molds = [];
    state.note = null;
    renderer.setCameraMode("title");
    renderer.setCursor({ kind: "none" });
    sim.setSea({ level: -0.42, rate: 0.03, swell: 0.22, period: 8 });
    bus.emit("game:phase", { phase: "idle", tide: 0 });
    bus.emit("game:screen", { screen: "title", mode: null, beach: state.beach });
    saver.flush();
    store.changed();
  }

  /** The first title: a pick on the dunes, so the background is worth looking at. */
  function titleBackdrop(): void {
    try {
      const pick = pickById(TITLE_PICK)!;
      sim.reset(pick.beach);
      state.beach = pick.beach;
      renderer.setBeach(pick.beach);
      renderer.setTimeOfDay(pick.timeOfDay);
      pick.build(createBuilder(sim));
      sim.settle(0.6);
      sim.clearHistory();
    } catch (err) {
      console.warn("[game] title beach", err);
    }
  }

  // ---- Actions -----------------------------------------------------------------------------

  const act: Actions = {
    toTitle,
    startTide: (beach) => round.startTide(beach),
    startFirst: () => round.startFirst(),
    startDaily: () => round.startDaily(),
    startChallenge: (id) => {
      const i = CHALLENGES.findIndex((c) => c.id === id);
      if (i < 0) return;
      if (i > 0 && (state.profile.stars[CHALLENGES[i - 1].id] ?? 0) < 1) { bus.emit("game:denied", { why: "locked" }); return; }
      round.startChallenge(id);
    },
    startFree: (beach, slot) => free.start(beach, slot),
    retry: () => { if (state.mode && state.mode !== "free" && state.mode !== "visit") round.retry(); },
    ringBell: () => round.ringBell(),
    nextTide: () => round.nextTide(),
    endRun: () => round.endRun(),
    pause(on) {
      if (state.paused === on) return;
      state.paused = on;
      if (on) tools.cancel();
      if (on) saver.flush();
      store.changed();
    },

    setTool(tool) {
      if (!state.tools.includes(tool)) { bus.emit("game:denied", { why: "locked" }); return; }
      tools.cancel();
      state.tool = tool;
      tools.refreshCursor();
      store.changed();
    },
    setMold(mold) {
      if (!state.molds.includes(mold)) { bus.emit("game:denied", { why: "locked" }); return; }
      state.mold = mold;
      if (state.tools.includes("mold")) state.tool = "mold";
      tools.refreshCursor();
      store.changed();
    },
    setThing(kind, variant = 0) {
      if (state.stock[kind] === undefined) { bus.emit("game:denied", { why: "locked" }); return; }
      state.thing = kind;
      state.thingVariant = Math.max(0, Math.floor(variant));
      if (state.tools.includes("place")) state.tool = "place";
      tools.refreshCursor();
      store.changed();
    },
    setBrushSize(size) { state.brushSize = clamp(size, 0, 1); tools.refreshCursor(); store.changed(); },
    setMoldScale(scale) { state.moldScale = clamp(scale, 0.6, 1.6); tools.refreshCursor(); store.changed(); },
    rotate(by) {
      const tau = Math.PI * 2;
      state.rot = (((state.rot + by) % tau) + tau) % tau;
      tools.refreshCursor();
      store.changed();
    },
    undo() {
      if (!undoAllowed()) { bus.emit("game:denied", { why: "phase" }); return; }
      tools.cancel();
      if (!sim.undo()) return;
      tools.undoBucket();
      book.sync(false);
      book.recount();
      syncUndo();
      tools.refreshCursor();
      store.changed();
    },
    redo() {
      if (!undoAllowed()) { bus.emit("game:denied", { why: "phase" }); return; }
      tools.cancel();
      if (!sim.redo()) return;
      tools.redoBucket();
      book.sync(false);
      book.recount();
      syncUndo();
      tools.refreshCursor();
      store.changed();
    },

    buy(id) {
      const ok = progress.buy(id);
      if (!ok) return false;
      store.changed();
      return true;
    },
    setFlag(flag) {
      if (!FLAGS.includes(flag) || !progress.owns("flag:" + flag)) { bus.emit("game:denied", { why: "locked" }); return; }
      state.profile.flag = flag;
      tools.refreshCursor();
      ctx.profileChanged();
    },
    setCrabShell(shell) {
      if (!CRAB_SHELLS.includes(shell) || !progress.owns("crabshell:" + shell)) { bus.emit("game:denied", { why: "locked" }); return; }
      state.profile.crabShell = shell;
      renderer.setCrab(state.profile.settings.crab, shell);
      ctx.profileChanged();
    },
    setSetting(key, value) {
      (state.profile.settings as unknown as Record<string, unknown>)[key] = value;
      applySettings(state.profile.settings);
      ctx.profileChanged();
    },
    dismissNote: () => crab.dismiss(),
    resetProgress() {
      const settings = state.profile.settings;
      const fresh = defaultProfile();
      fresh.settings = settings;
      state.profile = fresh;
      saver.soon();
      saver.flush();
      toTitle();
    },

    setTimeOfDay: (t) => free.setTimeOfDay(t),
    setEndlessSand: (on) => free.setEndless(on),
    inviteTide: (s) => round.inviteTide(s),
    clearBeach: () => free.clear(),
    saveSlot: (n, name) => free.saveSlot(n, name),
    deleteSlot: (n) => free.deleteSlot(n),

    listCreations: (list, cursor) => gallery.list(list, cursor),
    visit: (c) => gallery.visit(c),
    remix: () => gallery.remix(),
    share: (name) => gallery.share(name),
    unshare: (id) => gallery.unshare(id),
    report: (id) => gallery.report(id),
  };

  // ---- Start -------------------------------------------------------------------------------

  applySettings(state.profile.settings);
  // Achievements earned outside Toki (or before an older Toki knew them): telling it again is free.
  for (const id of state.profile.milestonesDone) toki.achievement(id);
  // Gifts added to a milestone after a player earned it (the sieve, 2.0) are theirs too.
  for (const m of MILESTONES) {
    if (!state.profile.milestonesDone.includes(m.id)) continue;
    for (const g of m.gives) if (!state.profile.owned.includes(g)) state.profile.owned.push(g);
  }
  progress.check();
  titleBackdrop();
  gallery.init();
  toTitle();

  const game: Game = {
    state,
    act,
    subscribe: (fn) => store.subscribe(fn),
    update(dt) {
      const step = Math.max(0, Math.min(0.1, dt || 0));
      if (!state.paused) {
        tools.update(step);
        round.update(step);
        treasures.update(step);
        parts.first.update(step);
        free.update(step);
        sim.step(step);
      }
      crab.update(step);
      syncUndo();
      store.flush();
    },

    items: () => progress.items(),
    milestones: () => progress.milestones(),
    challenges: () => CHALLENGES.map((c, i) => ({
      id: c.id, number: i + 1, beach: c.beach,
      stars: state.profile.stars[c.id] ?? 0,
      open: i === 0 || (state.profile.stars[CHALLENGES[i - 1].id] ?? 0) >= 1,
      gives: c.gives,
    })),
    beaches: () => BEACHES.map((b) => ({
      id: b,
      owned: progress.owns("beach:" + b),
      price: itemDef("beach:" + b)?.price ?? null,
      found: treasuresOf(b).filter((k) => (state.profile.treasures[k] ?? 0) > 0).length,
      treasures: treasuresOf(b).length,
      best: state.profile.stats["best." + b] ?? 0,
    })),
    treasures: () => TREASURES.map((kind) => {
      const tr = (THINGS[kind] as ThingDef).treasure!;
      return { kind, beach: tr.beach, rarity: tr.rarity, found: state.profile.treasures[kind] ?? 0 };
    }),
    bottles: () => Array.from({ length: BOTTLES }, (_, n) => ({ n, found: state.profile.bottles.includes(n) })),
    slots: () => free.slots(),
    daily: () => round.daily(),
  };
  return game;
}
