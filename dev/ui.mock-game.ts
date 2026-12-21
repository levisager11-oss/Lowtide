// A believable stand-in for src/game, for building the interface: modes, the tide cycle, the shop,
// treasures, a gallery with fake pages. Not the real rules; just enough to see every state.
import type { Bus } from "../src/core/bus";
import type {
  Actions, BeachInfo, BottleInfo, ChallengeInfo, Creation, DailyInfo, Forecast, Game, GalleryList, GalleryPage,
  GameState, Item, MilestoneInfo, Profile, Settings, SlotInfo, TideResult, TreasureInfo,
} from "../src/core/contracts";
import {
  BEACHES, BOTTLES, CRAB_SHELLS, FLAGS, MOLDS, TOOLS, TREASURES, THINGS,
  type BeachId, type MoldId, type ThingKind, type ToolId,
} from "../src/core/catalog";
import { detectLang, setLang } from "../src/core/i18n";

type MockOpts = { gallery?: "ready" | "login" | "off"; fallAt?: number; shells?: number; fresh?: boolean };

const err = (code: string) => Object.assign(new Error(code), { code });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A little painted picture of a castle on a beach, for slots and the gallery. */
export function fakePicture(seed: number, beach: BeachId = "dunes", w = 320, h = 220): string {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  const pal: Record<BeachId, [string, string, string, string]> = {
    dunes: ["#f7c98a", "#e9a86a", "#3f8f99", "#e3c08a"],
    lagoon: ["#bfe8ef", "#8fd3e0", "#41b6b9", "#f3ecd9"],
    nordic: ["#b6bdc0", "#8d979b", "#3d5560", "#7d7468"],
    moonlit: ["#1c2a4a", "#2c3e66", "#1b3d58", "#8f93a8"],
    volcanic: ["#d6684a", "#8a3a3a", "#2b3940", "#2b2726"],
    coral: ["#bfe4f0", "#f6dbe0", "#26c0bc", "#f6d2c8"],
    delta: ["#e8d8b4", "#f4c890", "#2a8a8a", "#e09a66"],
  };
  const [s1, s2, sea, sand] = pal[beach];
  let sky = g.createLinearGradient(0, 0, 0, h * 0.45);
  sky.addColorStop(0, s2); sky.addColorStop(1, s1);
  g.fillStyle = sky; g.fillRect(0, 0, w, h * 0.45);
  g.fillStyle = sea; g.fillRect(0, h * 0.4, w, h * 0.15);
  g.fillStyle = sand; g.fillRect(0, h * 0.52, w, h);
  let r = seed * 9301 + 49297;
  const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  g.fillStyle = "rgba(0,0,0,.18)";
  g.fillRect(0, h * 0.52, w, 3);
  const base = h * 0.82;
  const cx = w * (0.4 + rnd() * 0.2);
  g.fillStyle = beach === "volcanic" ? "#4a403c" : beach === "moonlit" ? "#a7a6b4" : "#d4a86a";
  const towers = 2 + Math.floor(rnd() * 3);
  g.fillRect(cx - 70, base - 30, 140, 30);
  for (let i = 0; i < towers; i++) {
    const tx = cx - 70 + (140 / (towers - 1 || 1)) * i - 14;
    const th = 40 + rnd() * 50;
    g.fillRect(tx, base - th, 28, th);
    for (let k = 0; k < 3; k++) g.fillRect(tx + k * 10, base - th - 7, 7, 8);
  }
  g.fillStyle = "rgba(0,0,0,.2)"; g.fillRect(cx - 70, base - 4, 160, 6);
  g.strokeStyle = "#5a3d26"; g.lineWidth = 2;
  g.beginPath(); g.moveTo(cx, base - 90); g.lineTo(cx, base - 140); g.stroke();
  g.fillStyle = ["#c8442f", "#1f5d66", "#f6c445", "#f28c28"][seed % 4];
  g.beginPath(); g.moveTo(cx, base - 140); g.lineTo(cx + 26, base - 132); g.lineTo(cx, base - 122); g.fill();
  return c.toDataURL("image/jpeg", 0.82);
}

export function createMockGame(bus: Bus, opts: MockOpts = {}): Game {
  const listeners = new Set<() => void>();
  let dirty = false;
  const changed = () => { dirty = true; };

  const settings: Settings = { lang: null, quality: "auto", sound: 0.8, music: 0.5, crab: true, haptics: true, leftHanded: false, saver: false };
  const profile: Profile = {
    shells: opts.shells ?? 1240,
    owned: [
      "tool:scoop", "tool:pour", "tool:pat", "tool:mold", "tool:place", "tool:hand", "tool:smooth", "tool:trench", "tool:water", "tool:wall", "tool:carve",
      "mold:bucket", "mold:square", "mold:spire", "mold:wallblock", "mold:door",
      "flag:red", "flag:stripes", "flag:lifeguard", "crabshell:spiral", "crabshell:teacup",
      "beach:dunes", "beach:lagoon", "thing:lantern", "thing:pebbles", "thing:paper_boat",
    ],
    milestones: { first_tide: 1, tall: 40, moat: 12, treasure5: 3, bell: 1, tides10: 4, walls: 7, drip: 0 },
    milestonesDone: ["first_tide", "tall"],
    stars: { dry_chest: 3, tall60: 2, moat: 1, bridge: 0 },
    treasures: { scallop: 3, seaglass_green: 1, starfish: 1, compass: 1, cowrie: 2, pearl: 1, mussel: 1 },
    bottles: [0, 2, 3],
    best: { score: 1840, tides: 4, tallest: 52 },
    flag: "lifeguard",
    crabShell: "teacup",
    settings,
    stats: {},
    seen: [],
  };
  if (opts.fresh) {
    profile.owned = profile.owned.filter((o) => ["tool:scoop", "tool:pour", "tool:pat", "tool:mold", "tool:place", "mold:bucket", "flag:red", "beach:dunes", "crabshell:spiral"].includes(o));
    profile.treasures = {}; profile.bottles = []; profile.stars = {}; profile.best = { score: 0, tides: 0, tallest: 0 };
  }

  const toolsOwned = (): ToolId[] => TOOLS.filter((t) => profile.owned.includes(`tool:${t}`));
  const moldsOwned = (): MoldId[] => MOLDS.filter((m) => profile.owned.includes(`mold:${m}`));

  const state: GameState = {
    screen: "title", mode: null, phase: "idle", paused: false, beach: "dunes",
    tool: "scoop", mold: "bucket", thing: "flag", thingVariant: FLAGS.indexOf(profile.flag),
    brushSize: 0.4, moldScale: 1, rot: 0,
    bucket: { litres: 0, capacity: 20, moist: 0.3, endless: false },
    stock: {}, tools: toolsOwned(), molds: moldsOwned(),
    tide: null, challenge: null, free: null, visit: null, summary: null,
    canUndo: false, canRedo: false, gallery: opts.gallery ?? "ready", note: null, guide: null, profile,
  };

  let surgeT = 0;
  let runBeach: BeachId = "dunes";
  let runShells = 0;
  let inviteStrength = 0;

  const forecastFor = (n: number): Forecast => ({
    height: Math.min(1, 0.2 + n * 0.16), chop: Math.min(1, 0.15 + n * 0.13), waves: 2 + n,
    special: n >= 4 ? (["rogue", "storm", "double", "long"] as const)[n % 4] : null,
  });

  const stockFor = (): GameState["stock"] => ({ flag: 1, lantern: 2, pebbles: 6, paper_boat: 1, scallop: 3, pearl: 1, rock: Infinity });

  const startRound = (mode: GameState["mode"], beach: BeachId) => {
    runBeach = beach;
    runShells = 0;
    Object.assign(state, {
      screen: "play", mode, phase: mode === "free" || mode === "visit" ? "idle" : "build", paused: false, beach,
      tool: "scoop", tools: toolsOwned(), molds: moldsOwned(), stock: stockFor(),
      bucket: { litres: 0, capacity: profile.owned.includes("upgrade:bucket2") ? 40 : 20, moist: 0.3, endless: false },
      tide: null, challenge: null, free: null, visit: null, summary: null, canUndo: false, canRedo: false, note: null,
    } satisfies Partial<GameState>);
    if (mode === "tide" || mode === "daily" || mode === "challenge") {
      state.tide = { number: 1, clock: 300, clockTotal: 300, forecast: forecastFor(1), progress: 0, score: 0, flagPlaced: false, last: null };
      state.note = { key: "crab.flag" };
    }
    bus.emit("game:screen", { screen: "play", mode, beach });
    bus.emit("game:phase", { phase: state.phase, tide: 1 });
    changed();
  };

  const finishTide = () => {
    const tide = state.tide!;
    const n = tide.number;
    const survived = n !== (opts.fallAt ?? 3);
    const lines: TideResult["lines"] = [
      { key: "score.standing", points: 220 + n * 40 },
      { key: "score.tall", vars: { cm: 38 + n * 4 }, points: 160 + n * 20 },
      { key: "score.flag", points: survived ? 150 : 0 },
      { key: "score.things", vars: { n: 3 }, points: 60 },
      { key: "score.bell", points: tide.clock > 0 ? 90 : 0 },
    ];
    const points = lines.reduce((a, l) => a + l.points, 0);
    const shells = Math.round(points / 12);
    runShells += shells;
    profile.shells += shells;
    const res: TideResult = { tide: n, lines, points, total: tide.score + points, shells, survived, lost: survived ? 0.3 : 0.85 };
    tide.score = res.total;
    tide.last = res;
    state.phase = "result";
    bus.emit("game:result", res);
    bus.emit("game:phase", { phase: "result", tide: n });
    changed();
  };

  const act: Actions = {
    startFirst() { act.startTide("dunes"); },
    toTitle() {
      Object.assign(state, { screen: "title", mode: null, phase: "idle", tide: null, challenge: null, free: null, visit: null, summary: null, paused: false, note: null });
      bus.emit("game:screen", { screen: "title", mode: null, beach: state.beach });
      changed();
    },
    startTide(beach) { startRound("tide", beach); },
    startDaily() { startRound("daily", game.daily().beach); },
    startChallenge(id) {
      startRound("challenge", "dunes");
      state.challenge = {
        id, stars: 1,
        goals: [
          { key: "goal.dry", progress: 1, done: true, afterTide: true },
          { key: "goal.tall", vars: { cm: 60 }, progress: 0.55, done: false, afterTide: false },
          { key: "goal.sand", vars: { l: 40 }, progress: 0.3, done: false, afterTide: false },
        ],
        nextStar: { key: "goal.tall", vars: { cm: 60 } },
      };
      state.note = null;
      changed();
    },
    startFree(beach, slot) {
      startRound("free", beach);
      state.free = { timeOfDay: null, endlessSand: false, slot: slot ?? null, remixOf: null };
      changed();
    },
    retry() {
      if (state.mode === "challenge" && state.challenge) act.startChallenge(state.challenge.id);
      else if (state.mode === "daily") act.startDaily();
      else startRound("tide", runBeach);
    },
    ringBell() {
      if (!state.tide || state.phase !== "build") return;
      if (!state.tide.flagPlaced) { bus.emit("game:denied", { why: "phase" }); return; }
      bus.emit("game:bell", {});
      state.phase = "surge"; surgeT = 0; state.tide.progress = 0;
      bus.emit("game:phase", { phase: "surge", tide: state.tide.number });
      changed();
    },
    nextTide() {
      const tide = state.tide!;
      tide.number++;
      tide.clockTotal = Math.max(150, 300 - tide.number * 20);
      tide.clock = tide.clockTotal;
      tide.forecast = forecastFor(tide.number);
      tide.progress = 0;
      state.phase = "build";
      bus.emit("game:phase", { phase: "build", tide: tide.number });
      changed();
    },
    endRun() {
      const tide = state.tide;
      const best = (tide?.score ?? 0) > profile.best.score;
      state.summary = {
        mode: state.mode ?? "tide", beach: runBeach, tides: Math.max(0, (tide?.number ?? 1) - (tide?.last?.survived === false ? 1 : 0)),
        score: tide?.score ?? 0, shells: runShells, tallest: 54, best, stars: state.challenge?.stars ?? 0,
      };
      if (best) profile.best.score = tide!.score;
      if (state.mode === "challenge" && state.challenge) {
        state.summary.stars = 2;
        profile.stars[state.challenge.id] = Math.max(profile.stars[state.challenge.id] ?? 0, 2);
      }
      state.phase = "over";
      bus.emit("game:over", state.summary);
      bus.emit("game:phase", { phase: "over", tide: tide?.number ?? 0 });
      changed();
    },
    pause(on) { state.paused = on; changed(); },
    setTool(tool) { state.tool = tool; changed(); },
    setMold(mold) { state.mold = mold; changed(); },
    setThing(kind, variant) { state.thing = kind; state.thingVariant = variant ?? 0; changed(); },
    setBrushSize(size) { state.brushSize = Math.max(0, Math.min(1, size)); changed(); },
    setMoldScale(scale) { state.moldScale = Math.max(0.6, Math.min(1.6, scale)); changed(); },
    rotate(by) { state.rot = (state.rot + by) % (Math.PI * 2); changed(); },
    undo() { state.canUndo = false; state.canRedo = true; changed(); },
    redo() { state.canRedo = false; state.canUndo = true; changed(); },
    buy(id) {
      const it = game.items().find((i) => i.id === id);
      if (!it || it.owned || !it.forSale || it.price === null || it.price > profile.shells) { bus.emit("game:denied", { why: "locked" }); return false; }
      profile.shells -= it.price;
      profile.owned.push(id);
      bus.emit("game:shells", { delta: -it.price, total: profile.shells });
      bus.emit("game:unlock", { items: [id], milestone: null });
      changed();
      return true;
    },
    setFlag(flag) { profile.flag = flag; state.thingVariant = FLAGS.indexOf(flag); changed(); },
    setCrabShell(shell) { profile.crabShell = shell; changed(); },
    setSetting(key, value) {
      (settings as unknown as Record<string, unknown>)[key] = value;
      if (key === "lang") setLang((value as Settings["lang"]) ?? detectLang());
      bus.emit("game:settings", { ...settings });
      changed();
    },
    dismissNote() { state.note = null; changed(); },
    resetProgress() { profile.shells = 0; profile.owned = ["tool:scoop", "tool:pour", "tool:pat", "tool:mold", "tool:place", "mold:bucket", "flag:red", "beach:dunes", "crabshell:spiral"]; profile.treasures = {}; profile.bottles = []; changed(); },
    setTimeOfDay(tod) { if (state.free) state.free.timeOfDay = tod; changed(); },
    setEndlessSand(on) { if (state.free) state.free.endlessSand = on; state.bucket.endless = on; changed(); },
    inviteTide(strength) { inviteStrength = strength; state.phase = "surge"; surgeT = 0; state.tide = state.tide ?? { number: 0, clock: 0, clockTotal: 1, forecast: forecastFor(1), progress: 0, score: 0, flagPlaced: true, last: null }; changed(); },
    clearBeach() { state.canUndo = false; changed(); },
    async saveSlot(n, name) { await wait(300); slots[n] = { n, name, beach: state.beach, at: Date.now(), picture: fakePicture(n + 20, state.beach, 160, 110) }; changed(); },
    deleteSlot(n) { slots[n] = { n, name: null, beach: null, at: 0, picture: "" }; changed(); },
    async listCreations(list, cursor) { return listPage(list, cursor ?? null); },
    async visit(c) {
      await wait(400);
      startRound("visit", c.beach ?? "dunes");
      state.visit = c;
      changed();
    },
    async remix() {
      const c = state.visit;
      act.startFree(c?.beach ?? "dunes");
      if (state.free) state.free.remixOf = c?.id ?? null;
      changed();
    },
    async share(name) {
      await wait(700);
      if (state.gallery === "login") throw err("login");
      if (state.gallery === "off") throw err("off");
      if (!name.trim() || name.length > 40) throw err("name");
      if (name.toLowerCase().includes("busy")) throw err("busy");
      return { id: "c" + Date.now(), name, by: "You", picture: fakePicture(5, state.beach), remixOf: state.free?.remixOf ?? null, at: new Date().toISOString(), mine: true, beach: state.beach };
    },
    async unshare() { await wait(300); },
    async report() { await wait(300); },
  };

  const slots: SlotInfo[] = Array.from({ length: 6 }, (_, n) => ({ n, name: null, beach: null, at: 0, picture: "" }));
  slots[0] = { n: 0, name: "Big Keep", beach: "dunes", at: Date.now() - 86400000, picture: fakePicture(1, "dunes", 160, 110) };
  slots[2] = { n: 2, name: "Moonlit spires", beach: "moonlit", at: Date.now() - 3 * 86400000, picture: fakePicture(7, "moonlit", 160, 110) };

  const names = ["Gull Fortress", "Wet Feet Manor", "Tide Snubber", "Castle Bob", "Drip Cathedral", "Moat & Mighty", "Three Towers", "The Last Keep", "Shell Palace", "Sandy Acres", "Crab HQ", "Seventh Wave", "Low Battlements", "Stair to Sea"];
  const makers = ["mira", "Jonas K.", "tidecat", "Ola", "beachbum_7", "Lu", "Henrik", "sandy", "Nora", "Pip"];
  const listPage = async (list: GalleryList, cursor: string | null): Promise<GalleryPage> => {
    await wait(list === "picks" ? 250 : 700);
    if ((list === "friends" || list === "mine") && state.gallery !== "ready") throw err(state.gallery === "off" ? "off" : "login");
    if (list === "mine" && opts.gallery === "ready" && location.search.includes("empty")) return { items: [], next: null };
    if (location.search.includes("galerr") && list === "new") throw err("busy");
    const page = cursor ? Number(cursor) : 0;
    const per = list === "picks" ? 6 : 8;
    const pages = list === "picks" ? 1 : list === "mine" ? 1 : 3;
    const items: Creation[] = Array.from({ length: list === "mine" ? 3 : per }, (_, i) => {
      const k = page * per + i + (list === "friends" ? 40 : list === "picks" ? 80 : 0);
      const beach = BEACHES[k % 5];
      return {
        id: `${list}-${k}`, name: names[k % names.length], by: list === "mine" ? "You" : list === "picks" ? "The hut" : makers[k % makers.length],
        picture: fakePicture(k, beach), remixOf: k % 4 === 1 ? `new-${k - 1}` : null, at: new Date(Date.now() - k * 3600e3).toISOString(),
        mine: list === "mine", beach,
      };
    });
    return { items, next: page + 1 < pages ? String(page + 1) : null };
  };

  const MILESTONES: [string, number, string[], number][] = [
    ["first_tide", 1, ["tool:smooth"], 50], ["tall", 40, ["tool:trench", "mold:square"], 80], ["moat", 30, ["tool:water"], 80],
    ["treasure5", 5, ["tool:wall", "thing:arch"], 100], ["bell", 3, ["tool:carve"], 60], ["tides10", 10, ["tool:level", "mold:keep"], 150],
    ["walls", 20, ["tool:drip"], 120], ["drip", 50, ["tool:rake", "tool:finger", "thing:bridge"], 200],
  ];
  const milestoneOf = (id: string) => MILESTONES.find((m) => m[2].includes(id))?.[0] ?? null;

  const price = (cat: string, ref: string): number | null => {
    if (cat === "tool") return null;
    if (cat === "beach") return ({ dunes: null, lagoon: 400, nordic: 700, moonlit: 900, volcanic: 1400 } as Record<string, number | null>)[ref];
    if (cat === "mold") return ref === "keep" ? null : 60 + (MOLDS.indexOf(ref as MoldId) * 23) % 160;
    if (cat === "flag") return ref === "red" ? null : 80 + (FLAGS.indexOf(ref as never) * 37) % 220;
    if (cat === "crabshell") return ref === "spiral" ? null : 150 + CRAB_SHELLS.indexOf(ref as never) * 90;
    if (cat === "upgrade") return ref === "bucket2" ? 600 : 1800;
    return 30 + (ref.length * 17) % 120;
  };
  const decorations: ThingKind[] = ["lantern", "pinwheel", "parasol", "paper_boat", "pebbles", "shell_small", "seaweed", "driftwood", "rock", "plank", "arch", "bridge"];

  const game: Game = {
    state,
    act,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    update(dt) {
      if (state.screen === "play" && !state.paused && state.tide) {
        const tide = state.tide;
        if (state.phase === "build") {
          tide.clock = Math.max(0, tide.clock - dt);
          changed();
          if (tide.clock <= 0) { tide.flagPlaced = true; act.ringBell(); }
        } else if (state.phase === "surge" || state.phase === "ebb") {
          surgeT += dt;
          tide.progress = Math.min(1, surgeT / 14);
          if (state.phase === "surge" && tide.progress > 0.6) { state.phase = "ebb"; bus.emit("game:phase", { phase: "ebb", tide: tide.number }); }
          if (tide.progress >= 1) {
            if (state.mode === "free") { state.phase = "idle"; void inviteStrength; }
            else finishTide();
          }
          changed();
        }
      }
      if (dirty) { dirty = false; for (const fn of [...listeners]) fn(); }
    },
    items() {
      const out: Item[] = [];
      const add = (category: Item["category"], ref: string) => {
        const id = `${category}:${ref}`;
        const p = price(category, ref);
        const ms = milestoneOf(id);
        const owned = profile.owned.includes(id) || (category === "beach" && ref === "dunes") || (category === "mold" && ref === "bucket") || (category === "flag" && ref === "red") || (category === "crabshell" && ref === "spiral");
        const msDone = !ms || profile.milestonesDone.includes(ms);
        out.push({ id, category, ref, price: p, milestone: ms ?? (category === "flag" && ref === "skull" ? "treasure5" : null), owned, forSale: p !== null && msDone && !(category === "flag" && ref === "skull" && !profile.milestonesDone.includes("treasure5")) });
      };
      TOOLS.forEach((t) => add("tool", t));
      MOLDS.forEach((m) => add("mold", m));
      decorations.forEach((k) => add("thing", k));
      FLAGS.forEach((f) => add("flag", f));
      CRAB_SHELLS.forEach((c) => add("crabshell", c));
      ["bucket2", "bucket3"].forEach((u) => add("upgrade", u));
      BEACHES.forEach((b) => add("beach", b));
      return out;
    },
    milestones(): MilestoneInfo[] {
      return MILESTONES.map(([id, target, gives, shells]) => ({ id, target, gives, shells, progress: Math.min(target, profile.milestones[id] ?? 0), done: profile.milestonesDone.includes(id) }));
    },
    challenges(): ChallengeInfo[] {
      const ids = ["dry_chest", "tall60", "moat", "bridge", "storm", "little", "drip", "wall", "lagoon", "night", "nordic", "twice", "keep", "stairs", "last"];
      return ids.map((id, i) => ({
        id, number: i + 1, beach: BEACHES[Math.floor(i / 3)], stars: profile.stars[id] ?? 0,
        open: i === 0 || (profile.stars[ids[i - 1]] ?? 0) > 0, gives: i === 0 ? ["tool:smooth"] : i === 3 ? ["thing:bridge"] : i === 5 ? ["mold:star"] : [],
      }));
    },
    beaches(): BeachInfo[] {
      return BEACHES.map((id, i) => {
        const p = price("beach", id);
        const ts = TREASURES.filter((k) => (THINGS[k] as { treasure?: { beach: string } }).treasure?.beach === id);
        return {
          id, owned: id === "dunes" || profile.owned.includes(`beach:${id}`), price: p,
          found: ts.filter((k) => (profile.treasures[k] ?? 0) > 0).length, treasures: ts.length, best: [1840, 960, 0, 0, 0][i],
        };
      });
    },
    treasures(): TreasureInfo[] {
      return TREASURES.map((kind) => {
        const tr = (THINGS[kind] as { treasure: { beach: BeachId; rarity: TreasureInfo["rarity"] } }).treasure;
        return { kind, beach: tr.beach, rarity: tr.rarity, found: profile.treasures[kind] ?? 0 };
      });
    },
    bottles(): BottleInfo[] { return Array.from({ length: BOTTLES }, (_, n) => ({ n, found: profile.bottles.includes(n) })); },
    slots() { return slots.map((s) => ({ ...s })); },
    daily(): DailyInfo { return { date: "2026-12-08", beach: "lagoon", forecast: forecastFor(2), best: 1120 }; },
  };

  // Pretend taps on the beach do things, so the HUD can be driven in the harness.
  let taps = 0;
  bus.on("input:tap", (p) => {
    if (state.screen !== "play" || state.paused) return;
    taps++;
    const b = state.bucket;
    const tool = state.tool;
    if (tool === "scoop" || tool === "trench" || tool === "carve") {
      if (!b.endless && b.litres >= b.capacity) { bus.emit("game:denied", { why: "sand" }); return; }
      b.litres = Math.min(b.capacity, b.litres + 3.5); b.moist = Math.min(1, b.moist + 0.08);
      state.canUndo = true;
      if (taps % 4 === 0) {
        const kind: ThingKind = (["scallop", "starfish", "golden_whistle", "pearl"] as ThingKind[])[taps % 4 === 0 ? (taps / 4) % 4 : 0];
        const first = !(profile.treasures[kind]);
        profile.treasures[kind] = (profile.treasures[kind] ?? 0) + 1;
        const shells = first ? 40 : 10;
        profile.shells += shells;
        bus.emit("game:found", { kind, variant: 0, x: p.x, y: p.y, z: p.z, first, shells });
        bus.emit("game:shells", { delta: shells, total: profile.shells });
      }
    } else if (tool === "pour" || tool === "wall" || tool === "drip" || tool === "mold") {
      const need = tool === "mold" ? 6 : 2;
      if (!b.endless && b.litres < need) { bus.emit("game:denied", { why: "sand" }); return; }
      if (!b.endless) b.litres -= need;
      state.canUndo = true;
    } else if (tool === "place") {
      const left = state.stock[state.thing] ?? 0;
      if (left <= 0) { bus.emit("game:denied", { why: "stock" }); return; }
      state.stock[state.thing] = left - 1;
      if (state.thing === "flag" && state.tide) { state.tide.flagPlaced = true; state.note = null; }
      bus.emit("game:place", { kind: state.thing, id: taps, x: p.x, y: p.y, z: p.z });
      state.canUndo = true;
    }
    changed();
  });

  return game;
}
