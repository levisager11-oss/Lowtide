// The crab's chalk notes: the first-run guide in small steps, and later tips triggered by what
// happens on the beach. Each note is shown once (profile.seen) and never nags: tips are rare,
// short, and go away by themselves. Also the crab's moods.
import type { Ctx } from "./ctx";
import { TIP_SECONDS, TOY_LITRE } from "./tables";

export interface Crab {
  /** The player did something (a brush kind, "mold", "flag", "bell"); amount: sand moved this stroke
   *  (m³), or for "pat" the seconds of this frame's patting. */
  did(action: string, amount?: number): void;
  /** Show a tip once, if nothing else is on show and the last tip was a while ago. */
  tip(key: string, vars?: Record<string, string | number>): boolean;
  /** Say something now (not a once-only tip): replaces what is on show, goes away by itself. */
  say(key: string, seconds?: number, vars?: Record<string, string | number>): void;
  /** Start the guide (first tide run). */
  startGuide(): void;
  /** Stop the guide (leaving the round). */
  stopGuide(): void;
  dismiss(): void;
  update(dt: number): void;
}

/** The first-run guide: each step's note and the action that completes it. */
export const GUIDE: { key: string; action: string; amount?: number }[] = [
  { key: "crab.tut.scoop", action: "scoop", amount: 3 * TOY_LITRE },
  { key: "crab.tut.pour", action: "pour", amount: 2 * TOY_LITRE },
  { key: "crab.tut.pat", action: "pat" },
  { key: "crab.tut.mold", action: "mold" },
  { key: "crab.tut.flag", action: "flag" },
  { key: "crab.tut.bell", action: "bell" },
];
/** Tips about a castle that the sea took too easily, shown one per bad tide, in this order. */
export const LESSONS = ["crab.tip.moat", "crab.tip.pat", "crab.tip.wet", "crab.tip.back", "crab.tip.thick"];
/** At least this long between two tips (s). */
const TIP_GAP = 40;

export function createCrab(ctx: Ctx): Crab {
  const { bus, state } = ctx;
  const seen = () => state.profile.seen;
  const markSeen = (key: string) => { if (!seen().includes(key)) { seen().push(key); ctx.profileChanged(); } };
  let guide = false;
  let noteLeft = 0;      // seconds a tip has left on show (0: stays)
  let sinceTip = TIP_GAP; // seconds since the last tip
  let patTime = 0;
  let scaredThisTide = false;

  const show = (key: string, vars?: Record<string, string | number>, seconds = 0) => {
    state.note = { key, vars };
    noteLeft = seconds;
    ctx.store.changed();
  };
  const hide = () => { if (state.note) { state.note = null; ctx.store.changed(); } };

  function nextStep(): void {
    if (!guide) return;
    const step = GUIDE.find((s) => !seen().includes(s.key));
    if (!step) {
      guide = false;
      if (!seen().includes("crab.tut.done")) {
        markSeen("crab.tut.done");
        show("crab.tut.done", undefined, TIP_SECONDS);
      }
      return;
    }
    if (state.note?.key !== step.key) show(step.key);
  }

  const self: Crab = {
    did(action, amount = 0) {
      if (action === "flag" && state.note?.key === "crab.note.flagFirst") hide();
      if (!guide) return;
      if (action === "pat") {
        // Half a second of patting, whatever the frame rate.
        patTime += amount;
        if (patTime < 0.5) return;
      }
      const step = GUIDE.find((s) => s.action === action && !seen().includes(s.key));
      if (!step) return;
      if (step.amount && amount < step.amount) return;
      markSeen(step.key);
      if (state.note?.key === step.key) hide();
      nextStep();
    },
    tip(key, vars) {
      if (seen().includes(key) || guide || state.guide) return false;
      if (state.note || sinceTip < TIP_GAP) return false;
      if (state.screen !== "play") return false;
      markSeen(key);
      sinceTip = 0;
      show(key, vars, TIP_SECONDS);
      return true;
    },
    say(key, seconds = 8, vars) {
      show(key, vars, seconds);
    },
    startGuide() {
      if (seen().includes("crab.tut.done")) return;
      guide = true;
      patTime = 0;
      nextStep();
    },
    stopGuide() {
      guide = false;
      if (state.note?.key.startsWith("crab.tut.")) hide();
    },
    dismiss() {
      if (!state.note) return;
      const key = state.note.key;
      markSeen(key);
      hide();
      // A dismissed guide step counts as known; the next one comes after the next thing done.
    },
    update(dt) {
      sinceTip += dt;
      if (state.note && noteLeft > 0) {
        noteLeft -= dt;
        if (noteLeft <= 0) hide();
      }
      // The guide only speaks while there is building to do: not over the waves or the result.
      const building = state.screen === "play" && (state.phase === "build" || (state.mode === "free" && state.phase === "idle"));
      if (guide && !building) { if (state.note?.key.startsWith("crab.tut.")) hide(); }
      else if (guide && !state.note) nextStep();
    },
  };

  // Moods and tips from what happens.
  bus.on("game:phase", (e) => {
    if (e.phase === "surge") scaredThisTide = false;
  });
  bus.on("sim:wave", (e) => {
    if (state.phase !== "surge" || scaredThisTide || e.power < 0.75) return;
    scaredThisTide = true;
    bus.emit("game:crab", { mood: "scared" });
    self.tip("crab.tip.bigWave");
  });
  bus.on("game:result", (r) => {
    if (r.survived) bus.emit("game:crab", { mood: "cheer" });
    // The sea took the castle easily: one lesson, the next one not seen yet.
    if ((r.lost > 0.6 && r.tide <= 4) || (!r.survived && r.tide <= 3)) {
      const lesson = LESSONS.find((k) => !seen().includes(k));
      if (lesson) { sinceTip = TIP_GAP; state.note = null; self.tip(lesson); }
    }
  });
  bus.on("game:bell", () => self.did("bell"));

  return self;
}
