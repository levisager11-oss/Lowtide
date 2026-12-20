// Tools and strokes: the pointer events from the renderer become brush strokes (every frame
// while a finger is down, also while it holds still), mold stamps, things put down, picked up
// and moved, and treasures collected. Each gesture is one undo step. Also keeps the bucket and
// the cursor right.
import { BRUSHES, THINGS, type BrushKind, type ThingDef, type ThingKind, type ToolId } from "../core/catalog";
import { CELL, EDGE_FADE, HALF, N, NZ, TOY, Z_MAX, Z_MIN, clamp, lerp } from "../core/constants";
import type { CursorSpec, Events } from "../core/contracts";
import type { Ctx } from "./ctx";
import { BRUSH_FEEL, ENDLESS_LITRES, MALLET_STRENGTH, SPADE_RADIUS, STILL_AFTER, STROKE_FULL_RATE, WATER_THINGS, TOY_LITRE } from "./tables";

export interface Tools {
  update(dt: number): void;
  /** Work out the cursor again (tool, size, bucket or position changed). */
  refreshCursor(): void;
  /** End whatever gesture is going on (a mode change, a panel opened). */
  cancel(): void;
  /** Can tools be used right now? "phase": not in this part of the round. */
  usable(): "ok" | "phase" | "none";
  radius(kind?: BrushKind): number;
  /** After sim.undo()/redo(): put the bucket back as it was before/after that stroke. */
  undoBucket(): void;
  redoBucket(): void;
  /** Forget the bucket's history (the sim's history was cleared). */
  clearHistory(): void;
  /** Molds pressed this round: where, which, and how tall they stood (for challenge goals). */
  stamps: { mold: string; x: number; z: number; radius: number; height: number }[];
}

const isBrush = (tool: ToolId): tool is BrushKind => (BRUSHES as readonly string[]).includes(tool);
/** Brushes that take sand off the beach into the bucket. */
const TAKES: BrushKind[] = ["scoop", "carve"];
/** Brushes that put the bucket's sand down. */
const GIVES: BrushKind[] = ["pour", "wall", "drip"];
/** How close to the plot's edge molds and things may go (m). */
const EDGE = EDGE_FADE * CELL + 0.05;

export function createTools(ctx: Ctx): Tools {
  const { sim, bus, state } = ctx;
  const P = () => ctx.parts;

  /** The finger (or mouse) while it is down. */
  const ptr = {
    down: false, x: 0, y: 0, z: 0, dirX: 0, dirZ: 0, speed: 0,
    /** Seconds since it last moved. */
    still: 0,
    /** Ground height where the stroke began (for "level"). */
    levelY: 0,
    /** A sim stroke is open (opened lazily, at the first change, so empty gestures leave no undo step). */
    stroke: false,
    /** What the finger is doing. */
    gesture: "none" as "none" | "brush" | "drag",
    /** A thing being moved with the hand. */
    drag: null as number | null,
    /** Down on a treasure: wait for the tap, don't dig. */
    onFind: false,
    denied: false,
    /** Sand moved this stroke (m³), for notes. */
    moved: 0,
  };
  /** Where the pointer was last seen over the sand (hover or drag), for the cursor. */
  const at = { x: 0, z: 0, known: false };
  let lastCursor = "";
  /** Where a mold was just pressed or a thing just put down: the ghost stays away from it until
   *  the pointer leaves, so it never sits over the new tower (red, if the bucket ran low) as if
   *  the press had failed. */
  let justDone: { x: number; z: number; r: number; tool: ToolId; anchored: boolean } | null = null;

  const bucket = () => state.bucket;
  const carriedM3 = () => (bucket().endless ? Infinity : bucket().litres * TOY_LITRE);

  const deny = (why: Events["game:denied"]["why"]) => bus.emit("game:denied", { why });

  function usable(): "ok" | "phase" | "none" {
    if (state.screen !== "play" || state.paused || !state.mode || state.mode === "visit") return "none";
    const ph = state.phase;
    if (state.mode === "free") return ph === "idle" ? "ok" : "none";
    return ph === "build" || ph === "surge" || ph === "ebb" ? "ok" : "phase";
  }

  function radius(kind: BrushKind = (isBrush(state.tool) ? state.tool : "scoop")): number {
    const f = BRUSH_FEEL[kind];
    let rMax = f.rMax;
    if (kind === "scoop" && P().progress.owns("upgrade:spade")) rMax *= SPADE_RADIUS;
    return lerp(f.rMin, rMax, clamp(state.brushSize, 0, 1));
  }

  function strengthOf(kind: BrushKind): number {
    let s = BRUSH_FEEL[kind].strength;
    if (kind === "pat" && P().progress.owns("upgrade:mallet")) s = Math.min(1, s * MALLET_STRENGTH);
    return s;
  }

  const nearEdge = (x: number, z: number, r: number) =>
    Math.abs(x) > HALF - EDGE - r || z < Z_MIN + EDGE + r || z > Z_MAX - EDGE - r;

  // ---- Bucket ------------------------------------------------------------------------------

  function addToBucket(m3: number, moist: number): void {
    const b = bucket();
    if (b.endless || m3 <= 0) return;
    const l = m3 / TOY_LITRE;
    const total = b.litres + l;
    b.moist = total > 0 ? (b.litres * b.moist + l * moist) / total : b.moist;
    b.litres = Math.min(b.capacity, total);
    ctx.store.changed();
  }

  function takeFromBucket(m3: number): void {
    const b = bucket();
    if (b.endless || m3 === 0) return;
    if (m3 < 0) { addToBucket(-m3, b.moist); return; }
    b.litres = Math.max(0, b.litres - m3 / TOY_LITRE);
    ctx.store.changed();
  }

  // ---- Strokes -----------------------------------------------------------------------------

  // The bucket's litres follow undo and redo: one entry per stroke the sim keeps.
  const undoLitres: number[] = [];
  const redoLitres: number[] = [];
  let strokeLitres = 0;

  function beginStroke(): void {
    if (ptr.stroke) return;
    sim.beginStroke();
    ptr.stroke = true;
    strokeLitres = bucket().litres;
  }

  function endStroke(): void {
    if (!ptr.stroke) return;
    sim.endStroke();
    ptr.stroke = false;
    if (sim.canUndo) {
      undoLitres.push(bucket().endless ? 0 : bucket().litres - strokeLitres);
      redoLitres.length = 0;
    }
    ctx.state.canUndo = sim.canUndo;
    ctx.state.canRedo = sim.canRedo;
    ctx.store.changed();
  }

  /** One frame of the brush under the finger. */
  function brushFrame(kind: BrushKind, dt: number): void {
    const still = ptr.still > STILL_AFTER;
    const feel = BRUSH_FEEL[kind];
    const r = radius(kind);
    const strength = strengthOf(kind) * (still ? feel.still : 1);
    const b = bucket();
    const emit = (amount: number, moist: number) =>
      bus.emit("game:stroke", { kind, x: ptr.x, y: ptr.y, z: ptr.z, radius: r, amount, moist, speed: still ? 0 : ptr.speed });

    if (strength <= 0) { emit(0, b.moist); return; }
    if (kind === "scoop" && !b.endless && b.litres >= b.capacity - 0.01) {
      if (!ptr.denied) { ptr.denied = true; deny("sand"); P().crab.tip("crab.tip.bucketFull"); }
      emit(0, b.moist);
      return;
    }
    if (GIVES.includes(kind) && !b.endless && b.litres <= 0.01) {
      if (!ptr.denied) { ptr.denied = true; deny("sand"); P().crab.tip("crab.tip.bucketEmpty"); }
      emit(0, b.moist);
      return;
    }
    beginStroke();
    const res = sim.brush({
      kind, x: ptr.x, z: ptr.z, radius: r, strength, dt,
      dirX: still ? 0 : ptr.dirX, dirZ: still ? 0 : ptr.dirZ,
      carried: carriedM3(), carriedMoist: b.moist,
      levelY: kind === "level" ? ptr.levelY : undefined,
    });
    const taken = Math.max(0, res.taken || 0), placed = Math.max(0, res.placed || 0);
    if (taken > 0) addToBucket(taken, res.takenMoist);
    if (placed > 0) takeFromBucket(placed);
    if (taken > 0) P().progress.add("dug", taken / TOY_LITRE);
    ptr.moved += taken + placed;
    const area = Math.PI * r * r;
    const vol = taken + placed;
    const amount = vol > 0 ? clamp(vol / (area * STROKE_FULL_RATE * Math.max(dt, 1e-3)), 0.05, 1) : (TAKES.includes(kind) || GIVES.includes(kind) ? 0 : strength * 0.6);
    const i = Math.floor((ptr.x + HALF) / CELL), j = Math.floor((ptr.z + HALF) / CELL);
    const cellMoist = i >= 0 && j >= 0 && i < N && j < NZ ? sim.fields.moist[j * N + i] ?? b.moist : b.moist;
    emit(amount, kind === "scoop" || kind === "carve" ? (taken > 0 ? res.takenMoist : cellMoist) : GIVES.includes(kind) ? b.moist : cellMoist);
    if (kind === "sieve") P().treasures.sift(ptr.x, ptr.z, r, dt);
    P().first.brush(kind, taken, placed, dt);
    // Patting moves no sand: the crab counts the seconds of it instead.
    P().crab.did(kind, kind === "pat" ? dt : ptr.moved);
    // Patting is felt in the hand: a small knock a few times a second while it packs sand.
    if (kind === "pat" && amount > 0.05) {
      patBeat += dt * 3.2;
      if (patBeat >= 1) { patBeat -= 1; ctx.buzz(6); }
    }
  }
  let patBeat = 0.9;

  // ---- Taps: molds, things, the hand -------------------------------------------------------

  function stamp(x: number, y: number, z: number): void {
    const mold = state.mold;
    if (!state.molds.includes(mold)) { deny("locked"); return; }
    const info = sim.moldInfo(mold, state.moldScale);
    const open = !ptr.stroke;
    if (open) beginStroke();
    const res = sim.stamp({ mold, x, z, rot: state.rot, scale: state.moldScale, carried: carriedM3() });
    if (res.ok) takeFromBucket(res.used);
    if (open) endStroke();
    bus.emit("game:stamp", { mold, x, y, z, radius: info.radius, ok: res.ok });
    if (!res.ok) { deny(res.reason ?? "sand"); if (res.reason === "sand") P().crab.tip("crab.tip.bucketEmpty"); return; }
    ctx.buzz(18);
    if (mold !== "door" && mold !== "window") {
      tools.stamps.push({ mold, x, z, radius: info.radius, height: info.height });
      P().progress.add("stamps");
      if ((state.profile.stats.stamps ?? 0) === 1) P().progress.event("first_castle");
      P().progress.check();
    }
    P().crab.did("mold");
    if (mold !== "door" && mold !== "window") P().first.stamped(x, z, info.radius);
    justDone = { x, z, r: info.radius, tool: "mold", anchored: false };
    refreshCursor();
  }

  function place(x: number, y: number, z: number): void {
    const kind = state.thing;
    const def = THINGS[kind] as ThingDef;
    if (kind === "flag" && state.tide && state.phase !== "build" && state.mode !== "free") { deny("phase"); return; }
    if ((state.stock[kind] ?? 0) <= 0) { deny("stock"); return; }
    if (nearEdge(x, z, def.radius)) { deny("edge"); return; }
    if (def.cls !== "float" && !WATER_THINGS.includes(kind) && sim.waterAt(x, z) > 0.04 * TOY) { deny("water"); return; }
    const open = !ptr.stroke;
    if (open) beginStroke();
    const variant = kind === "flag" ? flagVariant() : state.thingVariant;
    const id = sim.addThing({ kind, variant, x, z, rot: state.rot, scale: 1 });
    if (open) endStroke();
    P().book.mark(id, "player");
    P().book.recount();
    bus.emit("game:place", { kind, id, x, y, z });
    ctx.buzz(kind === "flag" ? 22 : 12);
    if (kind === "flag") {
      P().progress.add("flags");
      P().progress.check();
      P().crab.did("flag");
      P().first.flagPlanted(x, z);
    }
    justDone = { x, z, r: def.radius, tool: "place", anchored: false };
    refreshCursor();
  }

  function flagVariant(): number {
    const flags = ["red", "stripes", "checker", "sun", "wave", "star", "crab", "skull", "rainbow", "lifeguard"];
    return Math.max(0, flags.indexOf(state.profile.flag));
  }

  /** The hand takes a thing back into stock. */
  function take(id: number): void {
    const t = sim.thing(id);
    if (!t) return;
    const owner = P().book.owner(id);
    if (owner !== "player") { deny("locked"); return; }
    if (t.kind === "flag" && state.tide && state.phase !== "build" && state.mode !== "free") { deny("phase"); return; }
    const open = !ptr.stroke;
    if (open) beginStroke();
    sim.removeThing(id);
    if (open) endStroke();
    P().book.forget(id);
    P().book.recount();
    bus.emit("game:take", { kind: t.kind, x: t.x, y: t.y, z: t.z });
    ctx.buzz(8);
  }

  // ---- Pointer events ----------------------------------------------------------------------

  bus.on("input:down", (e) => {
    at.x = e.x; at.z = e.z; at.known = true;
    const u = usable();
    if (u === "none") return;
    ptr.down = true;
    ptr.x = e.x; ptr.y = e.y; ptr.z = e.z;
    ptr.dirX = 0; ptr.dirZ = 0; ptr.speed = 0; ptr.still = 0;
    ptr.denied = false; ptr.moved = 0; ptr.drag = null; ptr.gesture = "none";
    ptr.onFind = e.thing !== null && P().treasures.collectible(e.thing);
    if (ptr.onFind) return;
    if (u === "phase") { deny("phase"); return; }
    if (state.tool === "hand" && e.thing !== null && P().book.owner(e.thing) === "player") {
      const t = sim.thing(e.thing);
      if (t && t.kind === "flag" && state.tide && state.phase !== "build" && state.mode !== "free") { deny("phase"); return; }
      ptr.gesture = "drag";
      ptr.drag = e.thing;
      return;
    }
    if (isBrush(state.tool)) {
      if (!state.tools.includes(state.tool)) { deny("locked"); return; }
      ptr.levelY = sim.groundAt(e.x, e.z);
      ptr.gesture = "brush";
    }
  });

  bus.on("input:move", (e) => {
    at.x = e.x; at.z = e.z; at.known = true;
    if (!ptr.down) return;
    ptr.x = e.x; ptr.y = e.y; ptr.z = e.z;
    const len = Math.hypot(e.dirX, e.dirZ);
    if (len > 1e-6) { ptr.dirX = e.dirX / len; ptr.dirZ = e.dirZ / len; }
    ptr.speed = e.speed;
    ptr.still = 0;
    if (ptr.drag !== null) {
      const t = sim.thing(ptr.drag);
      if (!t) { ptr.drag = null; return; }
      const r = (THINGS[t.kind] as ThingDef).radius;
      if (!nearEdge(e.x, e.z, r)) { beginStroke(); sim.moveThing(ptr.drag, e.x, e.z, state.rot); }
    }
    refreshCursor();
  });

  bus.on("input:up", () => {
    if (!ptr.down) return;
    ptr.down = false;
    const wasBrush = ptr.gesture === "brush";
    ptr.drag = null;
    ptr.gesture = "none";
    endStroke();
    if (wasBrush) bus.emit("game:strokeEnd", {});
    if (ptr.moved > 0) P().progress.check();
  });

  bus.on("input:tap", (e) => {
    at.x = e.x; at.z = e.z; at.known = true;
    // Treasures and bottles: any tool picks them up.
    if (e.thing !== null && P().treasures.collectible(e.thing)) {
      if (usable() !== "none") P().treasures.collect(e.thing);
      return;
    }
    const u = usable();
    if (u === "none") return;
    if (u === "phase") { deny("phase"); return; }
    switch (state.tool) {
      case "mold": stamp(e.x, e.y, e.z); break;
      case "place": place(e.x, e.y, e.z); break;
      case "hand": if (e.thing !== null) take(e.thing); break;
      default: break;
    }
  });

  bus.on("input:hover", (e) => {
    if (e) { at.x = e.x; at.z = e.z; at.known = true; } else at.known = false;
    // The first look after a press lands on top of what was just made (a tower moves the point the
    // pointer meets towards the camera): from there on, the pointer has to move to bring the ghost back.
    if (e && justDone && !justDone.anchored && Math.hypot(e.x - justDone.x, e.z - justDone.z) < justDone.r * 3 + 0.2) {
      justDone.x = e.x; justDone.z = e.z; justDone.anchored = true;
    }
    refreshCursor();
  });

  // ---- Cursor ------------------------------------------------------------------------------

  function refreshCursor(): void {
    const u = usable();
    if (justDone && (justDone.tool !== state.tool || !at.known || Math.hypot(at.x - justDone.x, at.z - justDone.z) > Math.max(0.12, justDone.r * 0.9))) justDone = null;
    let c: CursorSpec;
    if (u === "none" || justDone) c = { kind: "none" };
    else if (isBrush(state.tool)) c = { kind: "brush", radius: radius(state.tool), ok: u === "ok" && state.tools.includes(state.tool) };
    else if (state.tool === "mold") {
      const info = safeMoldInfo();
      let ok = u === "ok" && state.molds.includes(state.mold);
      if (ok && info && !bucket().endless && info.volume > carriedM3() && state.mold !== "door" && state.mold !== "window") ok = false;
      if (ok && at.known && info && (nearEdge(at.x, at.z, info.radius) || sim.waterAt(at.x, at.z) > 0.03 * TOY)) ok = false;
      c = { kind: "mold", mold: state.mold, rot: state.rot, scale: state.moldScale, ok };
    } else if (state.tool === "place") {
      const kind: ThingKind = state.thing;
      let ok = u === "ok" && (state.stock[kind] ?? 0) > 0;
      if (kind === "flag" && state.tide && state.phase !== "build" && state.mode !== "free") ok = false;
      if (ok && at.known && nearEdge(at.x, at.z, (THINGS[kind] as ThingDef).radius)) ok = false;
      c = { kind: "thing", thing: kind, variant: kind === "flag" ? flagVariant() : state.thingVariant, rot: state.rot, scale: 1, ok };
    } else c = { kind: "none" };
    const key = JSON.stringify(c);
    if (key === lastCursor) return;
    lastCursor = key;
    ctx.renderer.setCursor(c);
  }

  function safeMoldInfo() {
    try { return sim.moldInfo(state.mold, state.moldScale); } catch { return null; }
  }

  const tools: Tools = {
    stamps: [],
    undoBucket() {
      const d = undoLitres.pop();
      if (d === undefined || bucket().endless) return;
      bucket().litres = clamp(bucket().litres - d, 0, bucket().capacity);
      redoLitres.push(d);
    },
    redoBucket() {
      const d = redoLitres.pop();
      if (d === undefined || bucket().endless) return;
      bucket().litres = clamp(bucket().litres + d, 0, bucket().capacity);
      undoLitres.push(d);
    },
    clearHistory() { undoLitres.length = 0; redoLitres.length = 0; },
    usable,
    radius,
    refreshCursor,
    update(dt) {
      if (!ptr.down) return;
      ptr.still += dt;
      if (ptr.gesture !== "brush" || ptr.onFind) return;
      if (!isBrush(state.tool) || usable() !== "ok") return;
      brushFrame(state.tool, dt);
    },
    cancel() {
      const wasBrush = ptr.gesture === "brush";
      ptr.down = false;
      ptr.drag = null;
      ptr.gesture = "none";
      endStroke();
      if (wasBrush) bus.emit("game:strokeEnd", {});
      lastCursor = "";
      refreshCursor();
    },
  };
  return tools;
}

export { ENDLESS_LITRES };
