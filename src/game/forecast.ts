// The forecast for each tide, and the tide script that turns it into sea levels over time and
// waves to send. Pure functions: the same forecast and seed always give the same tide.
import { BEACHES, type BeachId } from "../core/catalog";
import { LOW_TIDE, clamp, lerp } from "../core/constants";
import type { Forecast } from "../core/contracts";
import { rng, seedOf } from "../core/noise";
import { BEACH_SEA, TIDE } from "./tables";

const SPECIALS = ["rogue", "long", "double", "storm"] as const;

/** The forecast for tide number n (1-based) on a beach; seed makes the wobble repeatable. */
export function forecastFor(n: number, beach: BeachId, seed: number): Forecast {
  const r = rng(seed ^ Math.imul(n, 0x9e3779b1));
  const k = Math.max(0, n - 1);
  const wobble = (amount: number) => (r() * 2 - 1) * amount;
  const height = clamp(TIDE.height0 + TIDE.heightStep * k + wobble(TIDE.heightJitter), 0, 1);
  let chop = clamp(TIDE.chop0 + TIDE.chopStep * k + wobble(TIDE.chopJitter), 0, 1);
  let waves = Math.round(TIDE.waves0 + TIDE.wavesStep * k + r() * 1.2);
  let special: Forecast["special"] = null;
  if (n >= TIDE.specialFrom) {
    const chance = Math.min(TIDE.specialMax, TIDE.specialChance + TIDE.specialStep * (n - TIDE.specialFrom));
    if (r() < chance) special = SPECIALS[Math.floor(r() * SPECIALS.length) % SPECIALS.length];
  }
  if (special === "storm") {
    chop = clamp(chop + TIDE.stormChop, 0, 1);
    waves = Math.round(waves * TIDE.stormWaves);
  }
  // Volcanic tides always come in two surges: say so on the chalkboard.
  if (beach === "volcanic" && special === null) special = "double";
  waves = Math.max(1, Math.round(waves * BEACH_SEA[beach].waves));
  return { height, chop, waves, special };
}

/** A gentle or rough tide from one number (free build's "let a tide in"). */
export function forecastOfStrength(strength: number): Forecast {
  const s = clamp(strength, 0, 1);
  return { height: s * 0.85, chop: 0.1 + s * 0.6, waves: Math.round(2 + s * 8), special: null };
}

export interface TideScript {
  /** Seconds the sea comes in and stays high (phase "surge"). */
  surge: number;
  /** Seconds it takes to go back out (phase "ebb"). */
  ebb: number;
  /** The highest still-water level (m). */
  peak: number;
  /** Still-water level keyframes over 0..surge+ebb. */
  levels: { t: number; level: number }[];
  /** Big waves: when (s from the start of the surge) and how strong. */
  waves: { t: number; power: number }[];
  /** Background swell during the tide. */
  swell: number;
  period: number;
}

/** Turn a forecast into what the sea will do. */
export function tideScript(f: Forecast, beach: BeachId, seed: number): TideScript {
  const r = rng(seed ^ 0x51ed27);
  const sea = BEACH_SEA[beach];
  const peak = lerp(TIDE.peakLow, TIDE.peakHigh, f.height);
  let surge = (TIDE.surgeBase + TIDE.surgePerWave * f.waves) * sea.surge;
  if (f.special === "long") surge *= TIDE.long;
  const ebb = TIDE.ebb;
  const double = f.special === "double" || beach === "volcanic";

  const levels: { t: number; level: number }[] = [{ t: 0, level: LOW_TIDE }];
  if (double) {
    // Up most of the way, back down a little, then up to the real peak.
    levels.push({ t: surge * 0.3, level: lerp(LOW_TIDE, peak, 0.85) });
    levels.push({ t: surge * 0.45, level: lerp(LOW_TIDE, peak, 0.55) });
    levels.push({ t: surge * 0.78, level: peak });
  } else {
    levels.push({ t: surge * TIDE.peakAt, level: peak });
  }
  levels.push({ t: surge * TIDE.holdUntil, level: peak });
  levels.push({ t: surge, level: lerp(LOW_TIDE, peak, 0.85) });
  levels.push({ t: surge + ebb, level: LOW_TIDE });

  // Big waves come in sets of three, each set a little bigger, biggest around high water.
  const waves: { t: number; power: number }[] = [];
  const base = TIDE.wavePower + TIDE.waveChop * f.chop;
  const count = Math.max(1, f.waves);
  const sets = Math.ceil(count / 3);
  let made = 0;
  for (let s = 0; s < sets; s++) {
    const setStart = surge * (0.12 + 0.8 * (sets === 1 ? 0.5 : s / (sets - 1)));
    for (let w = 0; w < 3 && made < count; w++, made++) {
      const t = Math.min(surge * 0.98, setStart + w * (5 + r() * 3) * sea.period);
      const rise = levelFrac(levels, t, peak);
      const power = clamp((base * (0.55 + 0.45 * rise) + TIDE.setGrowth * (w / 2)) * sea.power * (0.92 + r() * 0.16), 0.1, TIDE.waveMax);
      waves.push({ t, power });
    }
  }
  if (f.special === "rogue") {
    waves.push({ t: surge * (0.7 + r() * 0.15), power: TIDE.rogue });
  }
  // Two tired waves while the sea goes out.
  waves.push({ t: surge + ebb * 0.25, power: clamp(base * 0.5, 0.1, 0.6) });
  waves.push({ t: surge + ebb * 0.55, power: clamp(base * 0.35, 0.1, 0.5) });
  waves.sort((a, b) => a.t - b.t);

  const storm = f.special === "storm";
  return {
    surge, ebb, peak, levels, waves,
    swell: clamp(TIDE.swell + TIDE.swellChop * f.chop + (storm ? 0.3 : 0), 0, 1),
    period: TIDE.period * sea.period * (storm ? 0.6 : 1),
  };
}

/** How far up towards the peak the water is at time t (0..1). */
function levelFrac(levels: { t: number; level: number }[], t: number, peak: number): number {
  return clamp((levelAt(levels, t) - LOW_TIDE) / Math.max(0.01, peak - LOW_TIDE), 0, 1);
}

/** The still-water level at time t (smooth between keyframes). */
export function levelAt(levels: { t: number; level: number }[], t: number): number {
  if (t <= levels[0].t) return levels[0].level;
  for (let i = 1; i < levels.length; i++) {
    const a = levels[i - 1], b = levels[i];
    if (t <= b.t) {
      const u = b.t > a.t ? (t - a.t) / (b.t - a.t) : 1;
      const s = u * u * (3 - 2 * u);
      return a.level + (b.level - a.level) * s;
    }
  }
  return levels[levels.length - 1].level;
}

/** A number that sums up how hard a forecast is (for tests and the chalkboard's warning flag). */
export function difficulty(f: Forecast): number {
  return f.height * 2 + f.chop + f.waves * 0.08 + (f.special ? 0.4 : 0);
}

/** green, yellow or red for the chalkboard. */
export function warning(f: Forecast): "green" | "yellow" | "red" {
  const d = difficulty(f);
  return d < 1 ? "green" : d < 2 ? "yellow" : "red";
}

// ---- Tide of the day -----------------------------------------------------------------------

export const DAILY_TIDES = 3;
/** The daily's three tides are as hard as these tide numbers of a run. */
const DAILY_LEVELS = [2, 4, 6];

/** "2026-12-08" for a time (UTC). */
export function utcDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** The day's beach and three forecasts: the same for everyone on that UTC date. */
export function dailyPlan(date: string): { seed: number; beach: BeachId; forecasts: Forecast[] } {
  const seed = seedOf("lowtide-daily-" + date);
  const r = rng(seed);
  // Every beach can come up (the daily lends it to everyone); the dunes a little more often. The
  // beaches added in 2.0 join from NEW_BEACHES_FROM on, so no day changes its beach half way.
  const pool = dayNumber(date) >= NEW_BEACHES_FROM ? BEACHES : BEACHES.filter((b) => b !== "coral" && b !== "delta");
  const weights = pool.map((b) => (b === "dunes" ? 2 : 1));
  let pick = r() * weights.reduce((a, b) => a + b, 0);
  let beach: BeachId = "dunes";
  for (let i = 0; i < pool.length; i++) {
    pick -= weights[i];
    if (pick < 0) { beach = pool[i]; break; }
  }
  const forecasts = DAILY_LEVELS.map((lvl, i) => forecastFor(lvl, beach, seed + i * 7919));
  return { seed, beach, forecasts };
}

/** The first day (UTC) the tide of the day can fall on Coral Cove or the Desert Delta. */
export const NEW_BEACHES_FROM = 20261223;

/** A date as a number (20261208) for the stats. */
export const dayNumber = (date: string): number => Number(date.replace(/-/g, "")) || 0;

/** The chalkboard lines of a forecast (text keys and numbers), for the interface. */
export function forecastLines(f: Forecast): { key: string; vars?: Record<string, string | number> }[] {
  const band = (v: number) => Math.min(3, Math.floor(clamp(v, 0, 1) * 4));
  return [
    { key: "forecast.height." + band(f.height) },
    { key: "forecast.chop." + band(f.chop) },
    { key: "forecast.waves", vars: { n: f.waves } },
    { key: f.special ? "forecast.special." + f.special : "forecast.none" },
  ];
}
