// Small stand-ins for the simulation, the renderer, localStorage and Toki, so the game's logic
// can be tested in node. The fake sim is crude on purpose: sand is a few numbers, the sea is a
// level, and stakes fall when the water reaches them.
import { createBus, type Bus } from "../../src/core/bus";
import { beachProfile } from "../../src/core/beachProfile";
import type { BeachId, MoldId } from "../../src/core/catalog";
import { THINGS, type ThingDef } from "../../src/core/catalog";
import { cellX, cellZ, LOW_TIDE, N } from "../../src/core/constants";
import type {
  BrushOp, BrushResult, CursorSpec, GameRenderer, LocalMetrics, Metrics, SeaDrive, SeaState, Sim, SimFields, StampOp, StampResult, Thing, ThingSpec,
} from "../../src/core/contracts";

export class MemoryStorage {
  data = new Map<string, string>();
  get length() { return this.data.size; }
  key(i: number) { return [...this.data.keys()][i] ?? null; }
  getItem(k: string) { return this.data.has(k) ? this.data.get(k)! : null; }
  setItem(k: string, v: string) { this.data.set(k, String(v)); }
  removeItem(k: string) { this.data.delete(k); }
  clear() { this.data.clear(); }
}

export function installStorage(): MemoryStorage {
  const s = new MemoryStorage();
  (globalThis as unknown as { localStorage: unknown }).localStorage = s;
  return s;
}

export interface FakeSim extends Sim {
  /** Override what measure() reports (merged over the tracked numbers). */
  metrics: Partial<Metrics>;
  /** Built volume and tallest point tracked from brushes and stamps. */
  built: number;
  tallest: number;
  waves: number[];
  seaCalls: SeaDrive[];
  /** Water never reaches things (a castle that holds). */
  shelter: boolean;
  stamps: { x: number; z: number; height: number }[];
  emitThing(id: number, what: "fell" | "floated" | "stranded" | "crumbled" | "unearthed" | "buried" | "lost"): void;
}

export function createFakeSim(bus: Bus): FakeSim {
  const size = N * N;
  const fields: SimFields = {
    base: new Float32Array(size), bed: new Float32Array(size), ground: new Float32Array(size), moist: new Float32Array(size),
    pack: new Float32Array(size), water: new Float32Array(size), vx: new Float32Array(size), vz: new Float32Array(size),
    foam: new Float32Array(size), silt: new Float32Array(size),
  };
  const sea: SeaState & { rate: number } = { level: LOW_TIDE, target: LOW_TIDE, swell: 0.2, fronts: [], rate: 0.02 };
  let things: Thing[] = [];
  let nextId = 1;
  let beach: BeachId = "dunes";
  let time = 0;
  let undo: { built: number; tallest: number; things: Thing[] }[] = [];
  let redo: typeof undo = [];
  let open: { built: number; tallest: number; things: Thing[] } | null = null;

  const snapshot = () => ({ built: sim.built, tallest: sim.tallest, things: things.map((t) => ({ ...t })) });

  function fill(b: BeachId) {
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const h = beachProfile(b, cellX(i), cellZ(j));
      fields.base[j * N + i] = h;
      fields.ground[j * N + i] = h;
      fields.bed[j * N + i] = h - 0.45;
      fields.moist[j * N + i] = cellZ(j) > 1 ? 0.7 : 0.2;
    }
  }

  const sim: FakeSim = {
    fields, sea, metrics: {}, built: 0, tallest: 0, waves: [], seaCalls: [], shelter: false, stamps: [],
    get things() { return things; },
    get beach() { return beach; },
    get time() { return time; },
    get waterActive() { return sea.level > LOW_TIDE + 0.01; },
    get canUndo() { return undo.length > 0; },
    get canRedo() { return redo.length > 0; },
    reset(b) {
      beach = b; things = []; sim.built = 0; sim.tallest = 0; sim.stamps = []; undo = []; redo = [];
      sea.level = LOW_TIDE; sea.target = LOW_TIDE; fill(b);
    },
    step(dt) {
      time += dt;
      const d = sea.target - sea.level;
      const move = Math.sign(d) * Math.min(Math.abs(d), sea.rate * dt);
      sea.level += move;
      // Water reaches things: stakes fall, light things float, unless sheltered.
      if (sim.shelter) return;
      for (const t of things) {
        if (t.state !== "ok") continue;
        const depth = sea.level - beachProfile(beach, t.x, t.z);
        const cls = (THINGS[t.kind] as ThingDef).cls;
        if (depth > 0.05 && cls === "stake") { t.state = "fallen"; t.tilt = 1; bus.emit("sim:thing", { id: t.id, kind: t.kind, what: "fell", x: t.x, z: t.z }); }
      }
    },
    settle() { /* nothing to settle */ },
    setSea(drive) {
      sim.seaCalls.push(drive);
      if (drive.level !== undefined) sea.target = drive.level;
      if (drive.rate !== undefined) sea.rate = drive.rate;
      if (drive.swell !== undefined) sea.swell = drive.swell;
    },
    sendWave(power) { sim.waves.push(power); bus.emit("sim:wave", { power }); },
    brush(op: BrushOp): BrushResult {
      const area = Math.PI * op.radius * op.radius;
      if (op.kind === "scoop" || op.kind === "carve") {
        const taken = area * 0.02 * op.strength * op.dt * 10;
        return { taken, takenMoist: 0.6, placed: 0 };
      }
      if (op.kind === "pour" || op.kind === "wall" || op.kind === "drip") {
        const placed = Math.min(op.carried, area * 0.02 * op.strength * op.dt * 10);
        sim.built += placed;
        sim.tallest = Math.max(sim.tallest, Math.min(0.9, sim.tallest + placed * 2));
        return { taken: 0, takenMoist: 0, placed };
      }
      return { taken: 0, takenMoist: 0, placed: 0 };
    },
    moldInfo(_mold: MoldId, scale: number) { return { radius: 0.12 * scale, height: 0.2 * scale, volume: 0.004 * scale ** 3 }; },
    stamp(op: StampOp): StampResult {
      const info = sim.moldInfo(op.mold, op.scale);
      if (op.mold === "door" || op.mold === "window") return { ok: true, used: -0.0005 };
      if (op.carried < info.volume) return { ok: false, used: 0, reason: "sand" };
      if (Math.abs(op.x) > 4.8 || Math.abs(op.z) > 4.8) return { ok: false, used: 0, reason: "edge" };
      sim.built += info.volume;
      const under = sim.stamps.filter((s) => Math.hypot(s.x - op.x, s.z - op.z) < info.radius).reduce((a, s) => Math.max(a, s.height), 0);
      const height = under + info.height;
      sim.stamps.push({ x: op.x, z: op.z, height });
      sim.tallest = Math.max(sim.tallest, height);
      return { ok: true, used: info.volume };
    },
    beginStroke() { open = snapshot(); },
    endStroke() { if (open) { undo.push(open); redo = []; open = null; } },
    undo() {
      const s = undo.pop();
      if (!s) return false;
      redo.push(snapshot());
      sim.built = s.built; sim.tallest = s.tallest; things = s.things;
      return true;
    },
    redo() {
      const s = redo.pop();
      if (!s) return false;
      undo.push(snapshot());
      sim.built = s.built; sim.tallest = s.tallest; things = s.things;
      return true;
    },
    clearHistory() { undo = []; redo = []; },
    addThing(spec: ThingSpec) {
      const t: Thing = {
        id: nextId++, kind: spec.kind, variant: spec.variant ?? 0, x: spec.x, y: beachProfile(beach, spec.x, spec.z), z: spec.z,
        rot: spec.rot ?? 0, scale: spec.scale ?? 1, tilt: 0, tiltDir: 0, state: spec.buried ? "buried" : "ok", integrity: 1,
      };
      things.push(t);
      return t.id;
    },
    removeThing(id) { things = things.filter((t) => t.id !== id); },
    unbury(id) { const t = things.find((o) => o.id === id); if (t && t.state === "buried") t.state = "ok"; },
    moveThing(id, x, z, rot) { const t = things.find((o) => o.id === id); if (t) { t.x = x; t.z = z; if (rot !== undefined) t.rot = rot; } },
    thing(id) { return things.find((t) => t.id === id); },
    groundAt(x, z) { return beachProfile(beach, x, z); },
    waterAt(x, z) { return sim.shelter ? 0 : Math.max(0, sea.level - beachProfile(beach, x, z)); },
    raycast() { return null; },
    measure(): Metrics {
      return { built: sim.built, dug: 0, tallest: sim.tallest, tallestX: 0, tallestZ: -1, moat: 0, flooded: 0, ...sim.metrics };
    },
    measureAround(x, z, r): LocalMetrics {
      const tall = sim.stamps.filter((s) => Math.hypot(s.x - x, s.z - z) <= r + 0.05).reduce((a, s) => Math.max(a, s.height), 0);
      return { built: 0, tallest: tall, water: sim.waterAt(x, z) };
    },
    takeDirty() { return null; },
    save() {
      const json = JSON.stringify({ beach, built: sim.built, tallest: sim.tallest, things, pad: "sand".repeat(200) });
      return new TextEncoder().encode(json);
    },
    load(data) {
      const o = JSON.parse(new TextDecoder().decode(data));
      if (!o || !Array.isArray(o.things)) throw new Error("bad bytes");
      beach = o.beach; sim.built = o.built; sim.tallest = o.tallest; things = o.things;
      nextId = Math.max(nextId, ...things.map((t) => t.id + 1));
    },
    emitThing(id, what) {
      const t = things.find((o) => o.id === id);
      if (!t) return;
      if (what === "fell") t.state = "fallen";
      if (what === "floated") t.state = "floating";
      if (what === "lost") t.state = "gone";
      if (what === "unearthed") t.state = "ok";
      bus.emit("sim:thing", { id, kind: t.kind, what, x: t.x, z: t.z });
      if (what === "lost") things = things.filter((o) => o.id !== id);
    },
  };
  sim.reset("dunes");
  return sim;
}

export interface FakeRenderer extends GameRenderer {
  calls: string[];
  cursor: CursorSpec | null;
  camera: string;
}

export function createFakeRenderer(): FakeRenderer {
  const r: FakeRenderer = {
    calls: [], cursor: null, camera: "",
    setBeach(b) { r.calls.push("beach:" + b); },
    setTimeOfDay(t) { r.calls.push("tod:" + t); },
    setCameraMode(m) { r.camera = m; r.calls.push("camera:" + m); },
    focus() { r.calls.push("focus"); },
    setCursor(c) { r.cursor = c; },
    shake() { /* */ },
    async capture(w, h, type = "image/jpeg") { return new Blob([new Uint8Array(w * h / 64)], { type }); },
    setCrab() { /* */ },
    setQuality() { /* */ },
  };
  return r;
}

/** A fake window.toki that records what it was told. */
export function installToki(opts: { creations?: boolean } = {}) {
  const log = { scores: [] as [number, string | undefined][], achievements: [] as string[], events: [] as string[], shared: [] as unknown[] };
  const store: { id: string; name: string; data: string; picture: string; remixOf: string | null }[] = [];
  const toki: Record<string, unknown> = {
    score: (n: number, b?: string) => log.scores.push([n, b]),
    achievement: (id: string) => log.achievements.push(id),
    event: (name: string) => log.events.push(name),
  };
  if (opts.creations) {
    let n = 0;
    Object.assign(toki, {
      shareState: "ready",
      onShare: (fn: (s: string) => void) => fn("ready"),
      onCreation: () => { /* */ },
      share: async (o: { name: string; data: string; picture: string; remixOf: string | null }) => {
        if (o.data.length > 100_000) throw Object.assign(new Error("big"), { code: "too_big" });
        const id = "c" + ++n;
        store.push({ id, ...o });
        log.shared.push(o);
        return { id };
      },
      creations: async () => ({ items: store.map((s) => ({ id: s.id, name: s.name, by: "me", picture: s.picture, remixOf: s.remixOf, at: "2026-12-08T10:00:00Z", mine: true })), next: null }),
      creation: async (id: string) => {
        const s = store.find((o) => o.id === id);
        if (!s) throw Object.assign(new Error("gone"), { code: "gone" });
        return { id: s.id, name: s.name, by: "me", picture: s.picture, remixOf: s.remixOf, at: "", mine: true, data: s.data };
      },
      unshare: async () => true,
      report: async () => true,
    });
  }
  (globalThis as unknown as { toki: unknown }).toki = toki;
  return { log, store, remove: () => { delete (globalThis as unknown as { toki?: unknown }).toki; } };
}

export function setup() {
  const storage = installStorage();
  const bus = createBus();
  const sim = createFakeSim(bus);
  const renderer = createFakeRenderer();
  return { storage, bus, sim, renderer };
}

/** Run the game for a number of seconds in frames. */
export function run(game: { update(dt: number): void }, seconds: number, dt = 1 / 30): void {
  const n = Math.ceil(seconds / dt);
  for (let i = 0; i < n; i++) game.update(dt);
}
