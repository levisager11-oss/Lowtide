// Progress in localStorage: one small versioned JSON text, tolerant of missing fields and of
// garbage, written a moment after changes and at once when the page goes away.
import { BEACHES, BOTTLES, CRAB_SHELLS, FLAGS, THINGS, type CrabShellId, type FlagId, type ThingKind } from "../core/catalog";
import type { Profile, Settings } from "../core/contracts";
import { defaultProfile, defaultSettings, STARTER_ITEMS } from "./state";
import { SAVE_DEBOUNCE } from "./tables";
import { MILESTONES } from "./progress";
import { CHALLENGES } from "./challenges";

export const SAVE_KEY = "lowtide.save.v1";
const VERSION = 1;

/** localStorage, or null where there is none (or it throws). */
export function storage(): Storage | null {
  try {
    const ls = (globalThis as { localStorage?: Storage }).localStorage;
    if (!ls) return null;
    ls.getItem("__lt");
    return ls;
  } catch { return null; }
}

export function readKey(key: string): string | null {
  try { return storage()?.getItem(key) ?? null; } catch { return null; }
}

export function writeKey(key: string, value: string | null): boolean {
  const ls = storage();
  if (!ls) return false;
  try {
    if (value === null) ls.removeItem(key);
    else ls.setItem(key, value);
    return true;
  } catch { return false; }
}

const num = (v: unknown, def: number, lo = -Infinity, hi = Infinity): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def;
const bool = (v: unknown, def: boolean): boolean => (typeof v === "boolean" ? v : def);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === "string").slice(0, 500) : []);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const numMap = (v: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const [k, x] of Object.entries(obj(v))) if (typeof x === "number" && Number.isFinite(x)) out[k] = x;
  return out;
};

function parseSettings(v: unknown): Settings {
  const s = obj(v), d = defaultSettings();
  return {
    lang: s.lang === "en" || s.lang === "de" ? s.lang : null,
    quality: s.quality === "low" || s.quality === "medium" || s.quality === "high" || s.quality === "auto" ? s.quality : d.quality,
    sound: num(s.sound, d.sound, 0, 1),
    music: num(s.music, d.music, 0, 1),
    crab: bool(s.crab, d.crab),
    haptics: bool(s.haptics, d.haptics),
    leftHanded: bool(s.leftHanded, d.leftHanded),
    saver: bool(s.saver, d.saver),
  };
}

/** A profile from anything (a parsed save, garbage, null): every field checked, defaults for the rest. */
export function parseProfile(raw: unknown): Profile {
  const p = obj(raw), d = defaultProfile();
  const owned = Array.from(new Set([...STARTER_ITEMS, ...strs(p.owned)]));
  const treasures: Partial<Record<ThingKind, number>> = {};
  for (const [k, n] of Object.entries(numMap(p.treasures))) if (k in THINGS && n > 0) treasures[k as ThingKind] = Math.floor(n);
  const best = obj(p.best);
  const flag = FLAGS.includes(p.flag as FlagId) && owned.includes("flag:" + p.flag) ? (p.flag as FlagId) : d.flag;
  const crabShell = CRAB_SHELLS.includes(p.crabShell as CrabShellId) && owned.includes("crabshell:" + p.crabShell) ? (p.crabShell as CrabShellId) : d.crabShell;
  const milestonesDone = Array.from(new Set(strs(p.milestonesDone)));
  const stars = Object.fromEntries(Object.entries(numMap(p.stars)).map(([k, v]) => [k, Math.max(0, Math.min(3, Math.floor(v)))]));
  catchUp(owned, milestonesDone, stars);
  return {
    shells: Math.floor(num(p.shells, 0, 0, 1e7)),
    owned,
    milestones: numMap(p.milestones),
    milestonesDone,
    stars,
    treasures,
    bottles: Array.from(new Set((Array.isArray(p.bottles) ? p.bottles : []).filter((n): n is number => Number.isInteger(n) && n >= 0 && n < BOTTLES))).sort((a, b) => a - b),
    best: { score: num(best.score, 0, 0), tides: num(best.tides, 0, 0), tallest: num(best.tallest, 0, 0) },
    flag,
    crabShell,
    settings: parseSettings(p.settings),
    stats: numMap(p.stats),
    seen: Array.from(new Set(strs(p.seen))),
  };
}

/**
 * Rewards added in an update: whoever already finished a milestone or starred a challenge gets
 * what it gives now (the garden plants of the first milestones, the torch of the lantern walk).
 */
function catchUp(owned: string[], done: string[], stars: Record<string, number>): void {
  const add = (ids: string[]) => { for (const id of ids) if (!owned.includes(id)) owned.push(id); };
  for (const m of MILESTONES) if (done.includes(m.id)) add(m.gives);
  for (const c of CHALLENGES) if ((stars[c.id] ?? 0) > 0) add(c.gives);
}

export function loadProfile(): Profile {
  const text = readKey(SAVE_KEY);
  if (!text) return defaultProfile();
  try {
    const data = JSON.parse(text) as { v?: number; profile?: unknown };
    return parseProfile(data && typeof data === "object" ? data.profile : null);
  } catch {
    return defaultProfile();
  }
}

export function serializeProfile(p: Profile): string {
  return JSON.stringify({ v: VERSION, profile: p });
}

export interface Saver {
  /** Write soon (debounced). */
  soon(): void;
  /** Write now if anything is waiting. */
  flush(): void;
  dispose(): void;
}

/** Writes the profile a moment after changes, and at once when the page is hidden or closed. */
export function createSaver(get: () => Profile): Saver {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let waiting = false;
  const write = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!waiting) return;
    waiting = false;
    writeKey(SAVE_KEY, serializeProfile(get()));
  };
  const onHide = () => write();
  const w = globalThis as { addEventListener?: (n: string, f: () => void) => void; removeEventListener?: (n: string, f: () => void) => void };
  try { w.addEventListener?.("pagehide", onHide); } catch { /* no window */ }
  return {
    soon() {
      waiting = true;
      if (timer) clearTimeout(timer);
      timer = setTimeout(write, SAVE_DEBOUNCE);
    },
    flush: write,
    dispose() { write(); try { w.removeEventListener?.("pagehide", onHide); } catch { /* no window */ } },
  };
}

export const ALL_BEACHES = BEACHES;
