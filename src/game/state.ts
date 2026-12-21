// The game's state object (mutated in place) and the little store that tells the interface
// about changes at most once per frame.
import type { GameState, Profile, Settings } from "../core/contracts";
import { BUCKET_CAPACITY } from "./tables";

/** What every new player starts with. */
export const STARTER_ITEMS = [
  "tool:scoop", "tool:pour", "tool:pat", "tool:mold", "tool:place", "tool:hand",
  "mold:bucket", "flag:red", "beach:dunes", "crabshell:spiral",
];

export function defaultSettings(): Settings {
  return { lang: null, quality: "auto", sound: 0.8, music: 0.5, crab: true, haptics: true, leftHanded: false, saver: false };
}

export function defaultProfile(): Profile {
  return {
    shells: 0,
    owned: [...STARTER_ITEMS],
    milestones: {},
    milestonesDone: [],
    stars: {},
    treasures: {},
    bottles: [],
    best: { score: 0, tides: 0, tallest: 0 },
    flag: "red",
    crabShell: "spiral",
    settings: defaultSettings(),
    stats: {},
    seen: [],
  };
}

export function createState(profile: Profile): GameState {
  return {
    screen: "title",
    mode: null,
    phase: "idle",
    paused: false,
    beach: "dunes",
    tool: "scoop",
    mold: "bucket",
    thing: "flag",
    thingVariant: 0,
    brushSize: 0.45,
    moldScale: 1,
    rot: 0,
    bucket: { litres: 0, capacity: BUCKET_CAPACITY[0], moist: 0.5, endless: false },
    stock: {},
    tools: [],
    molds: [],
    tide: null,
    challenge: null,
    free: null,
    visit: null,
    summary: null,
    canUndo: false,
    canRedo: false,
    gallery: "off",
    note: null,
    guide: null,
    profile,
  };
}

export interface Store {
  /** Something changed: subscribers hear about it at the end of this frame. */
  changed(): void;
  subscribe(fn: () => void): () => void;
  /** Called once per frame: notifies if anything changed. */
  flush(): void;
}

export function createStore(): Store {
  const subs = new Set<() => void>();
  let dirty = false;
  return {
    changed() { dirty = true; },
    subscribe(fn) { subs.add(fn); return () => { subs.delete(fn); }; },
    flush() {
      if (!dirty) return;
      dirty = false;
      for (const fn of [...subs]) {
        try { fn(); } catch (err) { console.error("[game] subscriber", err); }
      }
    },
  };
}
