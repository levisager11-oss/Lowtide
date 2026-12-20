// The guided first castle: one tap from the title puts a new player on the dunes with a goal they
// can see. Seven small steps, each with a circle on the sand saying where and the tool already in
// hand: scoop wet sand by the water, pour a heap up the beach, pat it, press a bucket tower on it,
// dig a moat round it, plant the flag, ring the bell. No clock while they learn; the first tide is
// a gentle one that fills the moat and leaves the castle standing. Then the run goes on as always.
import { CELL, HALF, N, NZ, clamp } from "../core/constants";
import type { BrushKind, ToolId } from "../core/catalog";
import type { GuideState } from "../core/contracts";
import type { Ctx } from "./ctx";
import type { TokiEvent } from "./progress";
import { TOY_LITRE } from "./tables";

/** The steps, their tools and the Toki stats moment each one sends when done. */
export const FIRST_STEPS: { id: string; tool: ToolId; event: TokiEvent }[] = [
  { id: "scoop", tool: "scoop", event: "guide_scoop" },
  { id: "pour", tool: "pour", event: "guide_pour" },
  { id: "pat", tool: "pat", event: "guide_pat" },
  { id: "tower", tool: "mold", event: "first_castle" },
  { id: "moat", tool: "scoop", event: "guide_moat" },
  { id: "flag", tool: "place", event: "guide_flag" },
  { id: "bell", tool: "place", event: "guide_bell" },
];

/** Where things happen (world metres): the wet sand to scoop, and the castle's spot on the
 *  berm's seaward edge, where the first tide's waves reach its moat but not its tower. */
export const FIRST = {
  scoop: { x: 0.6, z: 3.5, r: 0.75 },
  castle: { x: 0, z: 0.9, r: 0.55 },
  /** Litres to scoop, and to pour; seconds to pat. */
  scoopLitres: 6,
  pourLitres: 6,
  patSeconds: 1,
  /** The moat: a ring from just outside the tower out this far, dug this much (m³), in this many of its 12 sectors. */
  moatGap: 0.1,
  moatWidth: 0.36,
  moatVolume: 0.045,
  moatSectors: 9,
  /** A gentle first tide. */
  forecast: { height: 0, chop: 0.1, waves: 3, special: null },
} as const;

/** Profile.seen marks: the first castle is done (or was skipped by an older keeper). */
export const FIRST_DONE = "first.done";

export interface First {
  /** Begin the guide (the round has just started the guided tide). */
  start(): void;
  /** Leave it (to the title, another mode). */
  stop(): void;
  readonly active: boolean;
  /** Should the title offer the first castle? */
  wanted(): boolean;
  brush(kind: BrushKind, taken: number, placed: number, dt: number): void;
  stamped(x: number, z: number, radius: number): void;
  flagPlanted(x: number, z: number): void;
  bell(): void;
  /** The guided tide ended (survived or not). */
  tideDone(survived: boolean): void;
  update(dt: number): void;
}

export function createFirst(ctx: Ctx): First {
  const { sim, state } = ctx;
  const P = () => ctx.parts;
  let on = false;
  let step = 0;
  let amount = 0;
  let castle: { x: number; z: number; r: number } = { ...FIRST.castle };
  let moatEvery = 0;

  const seen = (k: string) => state.profile.seen.includes(k);
  const mark = (k: string) => { if (!seen(k)) state.profile.seen.push(k); };

  function guide(): GuideState {
    return state.guide ?? (state.guide = { step: 0, steps: FIRST_STEPS.map((s) => ({ key: "first." + s.id, done: false, progress: 0 })), target: null, tool: null });
  }

  /** Height to lay a circle at: the sand at its middle, or for a ring the lowest sand along it. */
  function yOf(x: number, z: number, r: number, r0?: number): number {
    if (r0 === undefined) return sim.groundAt(x, z);
    const m = (r + r0) / 2;
    let y = Infinity;
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; y = Math.min(y, sim.groundAt(x + Math.cos(a) * m, z + Math.sin(a) * m)); }
    return y;
  }

  function target(): GuideState["target"] {
    const id = FIRST_STEPS[step]?.id;
    const at = (x: number, z: number, r: number, r0?: number) => ({ x, y: yOf(x, z, r, r0), z, r, r0 });
    switch (id) {
      case "scoop": return at(FIRST.scoop.x, FIRST.scoop.z, FIRST.scoop.r);
      case "pour": case "pat": case "tower": return at(castle.x, castle.z, castle.r);
      case "moat": return at(castle.x, castle.z, castle.r + FIRST.moatGap + FIRST.moatWidth, castle.r + FIRST.moatGap);
      case "flag": return { x: castle.x, y: sim.groundAt(castle.x, castle.z), z: castle.z, r: 0.22 };
      default: return null;
    }
  }

  function enterStep(): void {
    const g = guide();
    g.step = step;
    amount = 0;
    const s = FIRST_STEPS[step];
    g.target = s ? target() : null;
    g.tool = s ? s.tool : null;
    if (s) {
      // The tool for the step is put in hand.
      if (s.id === "tower" && state.molds.includes("bucket")) state.mold = "bucket";
      if (state.tools.includes(s.tool)) state.tool = s.tool;
      if (s.id === "flag" && state.stock.flag !== undefined) { state.thing = "flag"; state.thingVariant = 0; }
      P().tools.refreshCursor();
    }
    ctx.store.changed();
  }

  function progress(p: number): void {
    const g = guide();
    const cur = g.steps[step];
    if (!cur) return;
    cur.progress = clamp(p, 0, 1);
    if (cur.progress >= 1) done();
    else ctx.store.changed();
  }

  function done(): void {
    const g = guide();
    const s = FIRST_STEPS[step];
    if (!s) return;
    g.steps[step].done = true;
    g.steps[step].progress = 1;
    P().progress.event(s.event);
    ctx.bus.emit("ui:sound", { kind: "star" });
    ctx.buzz(20);
    step++;
    enterStep();
  }

  /** Sand dug out of the moat's ring (m³), and in how many of its 12 sectors enough of it. */
  function moat(): { volume: number; sectors: number } {
    const f = sim.fields;
    const r0 = castle.r + FIRST.moatGap, r1 = r0 + FIRST.moatWidth;
    const i0 = clamp(Math.floor((castle.x - r1 + HALF) / CELL), 0, N - 1), i1 = clamp(Math.ceil((castle.x + r1 + HALF) / CELL), 0, N - 1);
    const j0 = clamp(Math.floor((castle.z - r1 + HALF) / CELL), 0, NZ - 1), j1 = clamp(Math.ceil((castle.z + r1 + HALF) / CELL), 0, NZ - 1);
    const per = new Float32Array(12);
    let volume = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = (i + 0.5) * CELL - HALF - castle.x, z = (j + 0.5) * CELL - HALF - castle.z;
      const d = Math.hypot(x, z);
      if (d < r0 || d > r1) continue;
      const k = j * N + i;
      const dug = f.base[k] - f.ground[k];
      if (dug <= 0) continue;
      const v = dug * CELL * CELL;
      volume += v;
      per[Math.floor(((Math.atan2(z, x) + Math.PI) / (2 * Math.PI)) * 12) % 12] += v;
    }
    let sectors = 0;
    for (const v of per) if (v >= FIRST.moatVolume / 20) sectors++;
    return { volume, sectors };
  }

  const self: First = {
    get active() { return on; },
    wanted() {
      const p = state.profile;
      return !seen(FIRST_DONE) && (p.stats.tidesTotal ?? 0) === 0;
    },
    start() {
      on = true;
      step = 0;
      castle = { ...FIRST.castle };
      state.guide = null;
      guide();
      enterStep();
      renderFocus();
      P().progress.event("guide_start");
    },
    stop() {
      if (!on && !state.guide) return;
      on = false;
      state.guide = null;
      ctx.store.changed();
    },
    brush(kind, taken, placed, dt) {
      if (!on) return;
      const id = FIRST_STEPS[step]?.id;
      if (id === "scoop" && kind === "scoop") { amount += taken / TOY_LITRE; progress(amount / FIRST.scoopLitres); }
      else if (id === "pour" && kind === "pour") { amount += placed / TOY_LITRE; progress(amount / FIRST.pourLitres); }
      else if (id === "pat" && kind === "pat") { amount += dt; progress(amount / FIRST.patSeconds); }
      else if (id === "moat" && (kind === "scoop" || kind === "trench" || kind === "carve")) moatEvery = 0;
    },
    stamped(x, z, radius) {
      if (!on || FIRST_STEPS[step]?.id !== "tower") return;
      // The castle is where the tower went up: the moat goes round it.
      castle = { x, z, r: Math.max(0.3, radius) };
      done();
    },
    flagPlanted() {
      if (!on || FIRST_STEPS[step]?.id !== "flag") return;
      done();
    },
    bell() {
      if (!on || FIRST_STEPS[step]?.id !== "bell") return;
      done();
      // The guide's board stays up through the tide with every step ticked.
      const g = guide();
      g.target = null; g.tool = null;
      ctx.store.changed();
    },
    tideDone(survived) {
      if (!on) return;
      on = false;
      state.guide = null;
      // The old step-by-step notes are not needed any more.
      for (const k of ["crab.tut.scoop", "crab.tut.pour", "crab.tut.pat", "crab.tut.mold", "crab.tut.flag", "crab.tut.bell", "crab.tut.done"]) mark(k);
      if (survived) mark(FIRST_DONE);
      ctx.profileChanged();
    },
    update(dt) {
      if (!on || state.phase !== "build") return;
      const id = FIRST_STEPS[step]?.id;
      if (id === "moat") {
        moatEvery -= dt;
        if (moatEvery <= 0) {
          moatEvery = 0.4;
          const m = moat();
          const p = 0.5 * Math.min(1, m.volume / FIRST.moatVolume) + 0.5 * Math.min(1, m.sectors / FIRST.moatSectors);
          progress(m.volume >= FIRST.moatVolume && m.sectors >= FIRST.moatSectors ? 1 : Math.min(0.99, p));
        }
      }
      // Keep the circle on the sand as the sand changes under it.
      const g = state.guide;
      if (g?.target) {
        const y = yOf(g.target.x, g.target.z, g.target.r, g.target.r0);
        if (Math.abs(y - g.target.y) > 0.01) { g.target.y = y; ctx.store.changed(); }
      }
    },
  };

  function renderFocus(): void {
    // Both the wet sand and the castle's spot in view.
    try { ctx.renderer.focus(0.2, 2.0); } catch { /* renderer not ready */ }
  }

  return self;
}
