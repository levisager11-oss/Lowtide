// The sea: its level (the tide), the water table under the beach, waves rolling in from far out,
// and the background swell. A wave is a front outside the plot until it reaches the seaward edge;
// from then on it is a pulse of water height at the edge that the water solver lets in.
import { LOW_TIDE, N, WAVE_RUNUP, Z_MAX, clamp } from "../core/constants";
import { noise2 } from "../core/noise";
import type { SeaDrive } from "../core/contracts";
import type { Pulse, World } from "./world";
import { SWELL_POWER, TABLE_LAG_DOWN, TABLE_LAG_UP, WAVE_HEIGHT, WAVE_RISE, WAVE_SKEW, WAVE_UNEVEN } from "./params";

/** Highest and lowest still-water level the sea accepts (m). */
const LEVEL_MIN = LOW_TIDE - 0.08;
const LEVEL_MAX = 1.2;

export function setSea(W: World, d: SeaDrive): void {
  if (d.level !== undefined && Number.isFinite(d.level)) W.target = clamp(d.level, LEVEL_MIN, LEVEL_MAX);
  if (d.rate !== undefined && Number.isFinite(d.rate)) W.rate = clamp(d.rate, 0, 1);
  if (d.swell !== undefined && Number.isFinite(d.swell)) {
    const was = W.swell;
    W.swell = clamp(d.swell, 0, 1);
    if (was <= 0 && W.swell > 0) W.nextSwell = Math.min(W.nextSwell, W.period * 0.5);
  }
  if (d.period !== undefined && Number.isFinite(d.period)) W.period = clamp(d.period, 1.5, 60);
  if (W.target !== W.level) W.wakeWater();
}

export function sendWave(W: World, power: number): void {
  if (!Number.isFinite(power)) return;
  const p = clamp(power, 0, 1.5);
  if (p <= 0) return;
  W.fronts.push({ z: Z_MAX + WAVE_RUNUP, power: p, speed: W.bp.waveSpeed + 0.9 * p });
}

/** Advance the sea by dt: tide, water table, fronts, swell, and the wave height along the edge. */
export function seaStep(W: World, dt: number): void {
  // The tide.
  if (W.level !== W.target) {
    const d = W.target - W.level;
    const s = W.rate * dt;
    W.level = Math.abs(d) <= s ? W.target : W.level + Math.sign(d) * s;
    W.waterAwake = true;
  }
  // The water table follows, slowly (faster when rising: the sea pushes into the sand).
  const dl = W.level - W.table;
  W.table += dl * Math.min(1, dt / (dl > 0 ? TABLE_LAG_UP : TABLE_LAG_DOWN));

  // Background swell: small waves now and then.
  if (W.swell > 0) {
    W.nextSwell -= dt;
    if (W.nextSwell <= 0) {
      const r = W.random;
      sendWave(W, W.swell * SWELL_POWER * W.bp.swell * (0.6 + 0.8 * r()));
      W.nextSwell = W.period * (0.75 + 0.5 * r());
    }
  }

  // Fronts roll in; at the edge they become pulses.
  for (let f = W.fronts.length - 1; f >= 0; f--) {
    const fr = W.fronts[f];
    fr.z -= fr.speed * dt;
    if (fr.z <= Z_MAX) {
      W.fronts.splice(f, 1);
      W.pulses.push({
        t0: W.time,
        height: fr.power * WAVE_HEIGHT * W.bp.waveHeight,
        duration: W.bp.waveDuration * (0.85 + 0.25 * Math.min(fr.power, 1.5)),
        power: fr.power,
        seed: (W.random() * 1000) | 0,
      });
      W.emit("sim:wave", { power: fr.power });
      W.wakeWater();
    }
  }

  // The wave height along the edge: each pulse a quick rise and a long fall, arriving a little
  // unevenly along the shore so the run-up comes in tongues rather than a ruled line.
  const edge = W.edgeEta;
  edge.fill(0);
  for (let p = W.pulses.length - 1; p >= 0; p--) {
    const pu = W.pulses[p];
    const age = W.time - pu.t0;
    if (age > pu.duration * (1 + WAVE_SKEW) + 0.1) { W.pulses.splice(p, 1); shapes.delete(pu); continue; }
    const sh = shapeOf(pu);
    const inv = 1 / pu.duration;
    for (let i = 0; i < N; i++) {
      const s = (age - sh.delay[i]) * inv;
      if (s <= 0 || s >= 1) continue;
      edge[i] += sh.gain[i] * pulseShape(s);
    }
  }
}

/** Per pulse, along the edge: when it arrives (s after t0) and how high it is there (m). */
interface PulseShape { delay: Float32Array; gain: Float32Array }
const shapes = new WeakMap<Pulse, PulseShape>();

/**
 * How a pulse arrives along the shore, worked out once per pulse. Broad swings (a few metres)
 * and shorter ones (under a metre) together, so a wave comes in a little crooked, breaks earlier
 * here than there, and runs up in tongues and scallops. Both average out over the shore, so the
 * wave as a whole brings as much water as an even one.
 */
function shapeOf(pu: Pulse): PulseShape {
  let sh = shapes.get(pu);
  if (sh) return sh;
  sh = { delay: new Float32Array(N), gain: new Float32Array(N) };
  const a = pu.seed * 0.37, b = pu.seed * 0.53;
  for (let i = 0; i < N; i++) {
    const d = 0.7 * noise2(i * 0.018, a, 91) + 0.3 * noise2(i * 0.075, a, 93);
    sh.delay[i] = WAVE_SKEW * pu.duration * d;
    const u = 0.85 * (noise2(i * 0.03, b, 17) * 2 - 1) + 0.85 * (noise2(i * 0.085, b, 19) * 2 - 1);
    sh.gain[i] = pu.height * (1 + WAVE_UNEVEN * u);
  }
  shapes.set(pu, sh);
  return sh;
}

/** 0..1..0: a quick rise over the first WAVE_RISE of the time, then a long smooth fall. */
function pulseShape(s: number): number {
  if (s < WAVE_RISE) {
    const t = Math.sin((s / WAVE_RISE) * Math.PI * 0.5);
    return t * t;
  }
  const t = Math.cos(((s - WAVE_RISE) / (1 - WAVE_RISE)) * Math.PI * 0.5);
  return t * t;
}
