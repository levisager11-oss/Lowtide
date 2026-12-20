// Free build: any owned beach, any time of day, endless sand if wanted, no sea unless invited.
// Six save slots with small pictures, and an autosave so closing the tab loses nothing.
import type { BeachId } from "../core/catalog";
import type { SlotInfo } from "../core/contracts";
import { blobToDataUrl, CodedError, decodeCastle, encodeCastle, type Castle } from "./castle";
import type { Ctx } from "./ctx";
import { readKey, writeKey } from "./save";
import { AUTOSAVE_EVERY, AUTOSAVE_LATEST, AUTOSAVE_QUIET, BURY, ENDLESS_LITRES, SLOT_MAX, SLOT_PICTURE } from "./tables";

export const SLOTS = 6;
export const AUTOSAVE_KEY = "lowtide.free.v1";
export const slotKey = (n: number) => `lowtide.slot.${n}`;

interface SlotData { v: 1; name: string; beach: BeachId; at: number; picture: string; castle: string; }

export interface FreeBuild {
  start(beach: BeachId, slot?: number): void;
  /** Free build from a castle (a remix, or a slot). */
  startFrom(castle: Castle, opts: { remixOf: string | null; slot: number | null }): void;
  setTimeOfDay(t: number | null): void;
  setEndless(on: boolean): void;
  clear(): void;
  saveSlot(n: number, name: string): Promise<void>;
  deleteSlot(n: number): void;
  slots(): SlotInfo[];
  /** The castle on the beach now as a Castle. */
  current(name: string): Castle;
  /** Write the autosave now if the beach changed. */
  autosave(force?: boolean): void;
  update(dt: number): void;
}

function readSlot(n: number): SlotData | null {
  const text = readKey(slotKey(n));
  if (!text) return null;
  try {
    const d = JSON.parse(text) as Partial<SlotData>;
    if (!d || typeof d.castle !== "string" || typeof d.beach !== "string") return null;
    return {
      v: 1, name: typeof d.name === "string" ? d.name.slice(0, 40) : "", beach: d.beach as BeachId,
      at: typeof d.at === "number" ? d.at : 0, picture: typeof d.picture === "string" ? d.picture : "", castle: d.castle,
    };
  } catch { return null; }
}

export function createFree(ctx: Ctx): FreeBuild {
  const { sim, bus, state, renderer } = ctx;
  const P = () => ctx.parts;
  let dirty = false;
  let since = 0;
  // Writing the autosave takes a moment, so the timed one waits until the player rests:
  // no finger or mouse button down (tools and camera alike) and nothing moved for a second.
  let calm = 0;
  let tool = false;
  const held = new Set<number>();

  const active = () => state.mode === "free" && state.screen === "play";

  function endlessBucket(): void {
    state.bucket = { litres: ENDLESS_LITRES, capacity: ENDLESS_LITRES, moist: 0.55, endless: true };
  }

  function enter(beach: BeachId, opts: { slot: number | null; remixOf: string | null; timeOfDay: number | null }): void {
    P().round.leave();
    state.screen = "play";
    state.mode = "free";
    state.phase = "idle";
    state.paused = false;
    state.summary = null;
    state.challenge = null;
    state.tide = null;
    state.visit = null;
    P().round.freshBeach(beach);
    state.free = { timeOfDay: opts.timeOfDay, endlessSand: true, slot: opts.slot, remixOf: opts.remixOf };
    renderer.setTimeOfDay(opts.timeOfDay);
    renderer.setCameraMode("play");
    renderer.focus(0, -0.6);
    endlessBucket();
  }

  function afterLoad(): void {
    sim.clearHistory();
    P().book.sync(false);
    P().round.refreshAllowance(true);
    bus.emit("game:phase", { phase: "idle", tide: 0 });
    bus.emit("game:screen", { screen: "play", mode: "free", beach: state.beach });
    P().progress.event("free_build");
    if (state.beach === "coral" || state.beach === "delta") { P().progress.event("new_beach"); P().crab.tip("crab.tip.beach." + state.beach); }
    ctx.store.changed();
  }

  /** Load a castle into a fresh beach; false if its bytes can't be read. */
  function load(c: Castle): boolean {
    try { sim.load(c.data); return true; } catch (err) {
      console.warn("[game] castle could not be loaded", err);
      sim.reset(c.beach);
      return false;
    }
  }

  const self: FreeBuild = {
    start(beach, slot) {
      if (slot !== undefined) {
        const d = readSlot(slot);
        if (d) {
          try {
            const c = decodeCastle(d.castle);
            self.startFrom(c, { remixOf: null, slot });
            return;
          } catch { /* a broken slot: start fresh */ }
        }
      }
      if (!P().progress.owns("beach:" + beach)) beach = "dunes";
      // Continue where the player left off on this beach.
      const auto = readKey(AUTOSAVE_KEY);
      if (slot === undefined && auto) {
        try {
          const a = JSON.parse(auto) as { castle?: string; remixOf?: string | null; slot?: number | null };
          const c = decodeCastle(String(a.castle));
          if (c.beach === beach) {
            enter(beach, { slot: typeof a.slot === "number" ? a.slot : null, remixOf: typeof a.remixOf === "string" ? a.remixOf : null, timeOfDay: c.timeOfDay });
            load(c);
            afterLoad();
            return;
          }
        } catch { /* garbage: start fresh */ }
      }
      enter(beach, { slot: slot ?? null, remixOf: null, timeOfDay: null });
      afterLoad();
      P().treasures.bury(BURY.free);
      dirty = true;
    },
    startFrom(c, opts) {
      enter(c.beach, { slot: opts.slot, remixOf: opts.remixOf, timeOfDay: c.timeOfDay });
      load(c);
      afterLoad();
      dirty = true;
      self.autosave(true);
    },
    setTimeOfDay(t) {
      if (!state.free) return;
      state.free.timeOfDay = t === null ? null : Math.max(0, Math.min(1, t));
      renderer.setTimeOfDay(state.free.timeOfDay);
      dirty = true;
      ctx.store.changed();
    },
    setEndless(on) {
      if (!state.free) return;
      state.free.endlessSand = on;
      if (on) endlessBucket();
      else {
        const cap = P().progress.bucketLevel();
        state.bucket = { litres: cap / 2, capacity: cap, moist: 0.55, endless: false };
      }
      P().tools.refreshCursor();
      ctx.store.changed();
    },
    clear() {
      if (!active() || !state.free) return;
      const keep = { ...state.free };
      P().round.freshBeach(state.beach);
      state.free = { ...keep, slot: null, remixOf: null };
      renderer.setTimeOfDay(keep.timeOfDay);
      if (keep.endlessSand) endlessBucket();
      afterLoad();
      P().treasures.bury(BURY.free);
      dirty = true;
      self.autosave(true);
    },
    async saveSlot(n, name) {
      if (!active() || n < 1 || n > SLOTS) throw new CodedError("error");
      const clean = name.trim().slice(0, 40) || "Castle " + n;
      const castle = encodeCastle(self.current(clean), SLOT_MAX);
      let picture = "";
      try {
        const blob = await renderer.capture(SLOT_PICTURE.w, SLOT_PICTURE.h, "image/jpeg", SLOT_PICTURE.quality, true);
        picture = await blobToDataUrl(blob);
        if (picture.length > 40_000) picture = "";
      } catch { picture = ""; }
      const data: SlotData = { v: 1, name: clean, beach: state.beach, at: Date.now(), picture, castle };
      if (!writeKey(slotKey(n), JSON.stringify(data))) throw new CodedError("too_big");
      if (state.free) state.free.slot = n;
      ctx.store.changed();
    },
    deleteSlot(n) {
      writeKey(slotKey(n), null);
      if (state.free?.slot === n) state.free.slot = null;
      ctx.store.changed();
    },
    slots() {
      const out: SlotInfo[] = [];
      for (let n = 1; n <= SLOTS; n++) {
        const d = readSlot(n);
        out.push(d ? { n, name: d.name, beach: d.beach, at: d.at, picture: d.picture } : { n, name: null, beach: null, at: 0, picture: "" });
      }
      return out;
    },
    current(name) {
      return { beach: state.beach, timeOfDay: state.free?.timeOfDay ?? null, name, data: sim.save() };
    },
    autosave(force = false) {
      if (!active() || !state.free || (!dirty && !force)) return;
      dirty = false;
      since = 0;
      try {
        const castle = encodeCastle(self.current(""), SLOT_MAX);
        writeKey(AUTOSAVE_KEY, JSON.stringify({ v: 1, castle, remixOf: state.free.remixOf, slot: state.free.slot }));
      } catch { /* too big for the autosave: the slots still work */ }
    },
    update(dt) {
      if (!active()) return;
      since += dt;
      if (P().round.freeTideRunning()) dirty = true;
      const busy = tool || held.size > 0;
      calm = busy ? 0 : calm + dt;
      if (dirty && since >= AUTOSAVE_EVERY && (calm >= AUTOSAVE_QUIET || since >= AUTOSAVE_LATEST)) self.autosave();
    },
  };

  const touch = () => { if (active()) dirty = true; };
  bus.on("game:strokeEnd", touch);
  bus.on("game:stamp", touch);
  bus.on("game:place", touch);
  bus.on("game:take", touch);
  const stir = () => { calm = 0; };
  bus.on("input:down", () => { tool = true; stir(); });
  bus.on("input:move", stir);
  bus.on("input:up", () => { tool = false; stir(); });
  const w = globalThis as { addEventListener?: (n: string, f: (e: unknown) => void, o?: unknown) => void };
  const id = (e: unknown) => (e as { pointerId?: number })?.pointerId ?? 0;
  try {
    w.addEventListener?.("pagehide", () => self.autosave());
    // The camera is moved by fingers, the mouse, the wheel and keys; none of that reaches the bus.
    const opts = { capture: true, passive: true };
    w.addEventListener?.("pointerdown", (e) => { held.add(id(e)); stir(); }, opts);
    w.addEventListener?.("pointermove", () => { if (held.size) stir(); }, opts);
    for (const n of ["pointerup", "pointercancel"]) w.addEventListener?.(n, (e) => { held.delete(id(e)); stir(); }, opts);
    w.addEventListener?.("blur", () => held.clear());
    w.addEventListener?.("wheel", stir, opts);
    w.addEventListener?.("keydown", stir, opts);
  } catch { /* no window */ }
  return self;
}
