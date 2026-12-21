// The twelve brushes. Each application covers op.dt seconds, so the feel doesn't depend on frame
// rate. Effects fade out towards the plot's edge, never dig below the hard floor or build above
// MAX_HEIGHT, and sand is only ever moved between the beach and the bucket: what a brush takes is
// reported as `taken`, what it puts down as `placed`, and the beach's volume changes by exactly
// placed - taken.
import { CELL, CELL_AREA, MAX_HEIGHT, N, NZ, cellX, cellZ, clamp, colOf, rowOf, smoothstep } from "../core/constants";
import type { BrushOp, BrushResult } from "../core/contracts";
import type { World } from "./world";
import { CAPILLARY_HEIGHT, SLIDE_LAYER } from "./params";

// ---- Feel: rates at strength 1 ------------------------------------------------------------
// Toy scale (TOY = 2): pour, drip, rake and finger work at twice life size, so a poured heap
// rises as fast under a brush twice as wide and grooves span whole 4 cm cells.

/** Scoop: metres dug per second at the brush centre. */
const SCOOP_RATE = 0.45;
/** Pour: sand poured per second (m³), and how spread the heap is (fraction of the radius) for dry and wet sand. */
const POUR_RATE = 0.028;
const POUR_SPREAD_DRY = 0.38;
const POUR_SPREAD_WET = 0.34;
/** Pat: how fast it packs (per second) and how much it flattens (diffusion per second). */
const PAT_PACK = 3.5;
const PAT_FLATTEN = 3;
/** Patting raises the moisture of damp sand (from PAT_WET_FROM) by up to this per full application, to PAT_WET_TO. */
const PAT_WET = 0.1;
const PAT_WET_FROM = 0.4;
const PAT_WET_TO = 0.74;
/** Smooth: diffusion per second. */
const SMOOTH_RATE = 9;
/** Carve: metres cut per second. */
const CARVE_RATE = 0.45;
/** Level: fraction of the way to the target height per second. */
const LEVEL_RATE = 5;
/** Trench: metres dug per second along the line. */
const TRENCH_RATE = 0.42;
/** Wall: metres per second it rises towards its height. */
const WALL_RATE = 1.8;
/** Watering can: moisture per second, and water left behind (m per second). */
const WATER_WET = 3;
const WATER_LEAVE = 0.006;
/** Drip: drops per second (at strength 0 and the extra at 1), and a drop's peak height (m). */
const DRIP_DROPS = 6;
const DRIP_DROPS_MORE = 10;
const DRIP_PEAK = 0.03;
/** Rake: metres per second the tines cut, how deep the grooves get (m). */
const RAKE_RATE = 0.25;
const RAKE_DEPTH = 0.02;
/** Finger: metres per second, groove depth (m). */
const FINGER_RATE = 0.35;
const FINGER_DEPTH = 0.05;
/** Sieve: how fast it evens the surface out (gentler than smooth) and loosens what it sifts (per second). */
const SIEVE_RATE = 3.5;
const SIEVE_LOOSEN = 1.2;

const EMPTY: BrushResult = { taken: 0, takenMoist: 0, placed: 0 };

interface Rect { i0: number; j0: number; i1: number; j1: number; }
function rectAround(x: number, z: number, r: number): Rect {
  return {
    i0: Math.max(1, Math.floor(colOf(x - r) - 0.5)),
    j0: Math.max(1, Math.floor(rowOf(z - r) - 0.5)),
    i1: Math.min(N - 2, Math.ceil(colOf(x + r) - 0.5)),
    j1: Math.min(NZ - 2, Math.ceil(rowOf(z + r) - 0.5)),
  };
}

/** A smooth bowl-shaped weight: 1 at the centre, 0 at q = 1. */
const soft = (q: number) => (q >= 1 ? 0 : (1 - q * q) * (1 - q * q));
/** A crisp weight: full strength to 3/4 of the radius, then a quick fall. */
const hard = (q: number) => (q >= 1 ? 0 : q <= 0.72 ? 1 : smoothstep(1, 0.72, q));

/** Moisture of the sand just below the surface at height g: damper deeper down and near the water table. */
function subMoist(W: World, k: number, g: number): number {
  const cap = 1 - Math.max(0, g - W.table - 0.02) / CAPILLARY_HEIGHT;
  const depth = clamp((W.base[k] - g + 0.02) / 0.25, 0, 1);
  return clamp(Math.max(cap, 0.08 + 0.42 * depth, W.moist[k]), 0, 1);
}

/** Scratch space for brushes that first work out all changes, then apply them. */
const scratch = new Float32Array(160 * 160);

export function applyBrush(W: World, op: BrushOp): BrushResult {
  if (!op || !Number.isFinite(op.x) || !Number.isFinite(op.z)) return { ...EMPTY };
  const radius = clamp(Number.isFinite(op.radius) ? op.radius : 0.1, 0.01, 1.5);
  const strength = clamp(Number.isFinite(op.strength) ? op.strength : 0, 0, 1);
  const dt = clamp(Number.isFinite(op.dt) ? op.dt : 0, 0, 0.1);
  if (strength <= 0 || dt <= 0) return { ...EMPTY };
  let dirX = Number.isFinite(op.dirX) ? op.dirX : 0, dirZ = Number.isFinite(op.dirZ) ? op.dirZ : 0;
  const dl = Math.hypot(dirX, dirZ);
  if (dl > 1e-6) { dirX /= dl; dirZ /= dl; } else { dirX = 0; dirZ = 0; }
  const carried = op.carried === Infinity ? Infinity : Math.max(0, Number.isFinite(op.carried) ? op.carried : 0);
  const carriedMoist = clamp(Number.isFinite(op.carriedMoist) ? op.carriedMoist : 0.5, 0, 1);
  const b: Ctx = { W, x: op.x, z: op.z, r: Math.max(radius, CELL * 0.75), s: strength, dt, dx: dirX, dz: dirZ, carried, cm: carriedMoist, levelY: op.levelY };
  W.sinceEdit = 0;
  let res: BrushResult;
  switch (op.kind) {
    case "scoop": res = dig(b, SCOOP_RATE, soft, false); break;
    case "carve": res = dig(b, CARVE_RATE, hard, true); break;
    case "pour": res = pour(b); break;
    case "pat": res = pat(b); break;
    case "smooth": res = smooth(b); break;
    case "level": res = level(b); break;
    case "trench": res = trench(b); break;
    case "wall": res = wall(b); break;
    case "water": res = watering(b); break;
    case "drip": res = drip(b); break;
    case "rake": res = rake(b); break;
    case "finger": res = finger(b); break;
    case "sieve": res = sieve(b); break;
    default: res = { ...EMPTY };
  }
  if (!(res.taken >= 0)) res.taken = 0;
  if (!(res.placed >= 0)) res.placed = 0;
  if (!(res.takenMoist >= 0 && res.takenMoist <= 1)) res.takenMoist = res.taken > 0 ? 0.3 : 0;
  return res;
}

interface Ctx {
  W: World; x: number; z: number; r: number; s: number; dt: number; dx: number; dz: number;
  carried: number; cm: number; levelY?: number;
}

/** Common start: remember the area for undo. */
function begin(b: Ctx, rc: Rect): void {
  b.W.history.touchRect(rc.i0, rc.j0, rc.i1, rc.j1);
}

/** Common end: let the area slide, tell the renderer, wake the water if it is there. */
function finish(b: Ctx, rc: Rect): void {
  const W = b.W;
  W.activateRect(rc.i0, rc.j0, rc.i1, rc.j1);
  W.markDirty(rc.i0 - 1, rc.j0 - 1, rc.i1 + 1, rc.j1 + 1);
  for (let j = rc.j0; j <= rc.j1; j++) {
    for (let i = rc.i0; i <= rc.i1; i++) {
      if (W.water[j * N + i] > 0) { W.wakeWater(); return; }
    }
  }
}

/** Raise cell k by up to `add` metres (never above MAX_HEIGHT); returns what was added. Loose sand of moisture m. */
function raise(W: World, k: number, add: number, m: number, packTo: number): number {
  if (add <= 0) return 0;
  const g = W.ground[k];
  const ng = Math.fround(Math.min(MAX_HEIGHT, g + add));
  const d = ng - g;
  if (d <= 0) return 0;
  W.ground[k] = ng;
  const f = d >= SLIDE_LAYER ? 1 : d / SLIDE_LAYER;
  W.moist[k] += (m - W.moist[k]) * f;
  W.pack[k] += (packTo - W.pack[k]) * f;
  return d;
}

/** Lower cell k by up to `take` metres (never below the floor); returns what was removed. */
function lower(W: World, k: number, take: number): number {
  if (take <= 0) return 0;
  const g = W.ground[k];
  const ng = Math.fround(Math.max(W.bed[k], g - take));
  const d = g - ng;
  if (d <= 0) return 0;
  W.ground[k] = ng;
  return d;
}

// ---- Scoop and carve: dig into the bucket ---------------------------------------------------

function dig(b: Ctx, rate: number, shape: (q: number) => number, keepPack: boolean): BrushResult {
  const W = b.W;
  const rc = rectAround(b.x, b.z, b.r);
  begin(b, rc);
  const depth = rate * b.s * b.dt;
  let vol = 0, mAcc = 0;
  for (let j = rc.j0; j <= rc.j1; j++) {
    for (let i = rc.i0; i <= rc.i1; i++) {
      const k = j * N + i;
      if (W.solid[k]) continue;
      const q = Math.hypot(cellX(i) - b.x, cellZ(j) - b.z) / b.r;
      const wgt = shape(q) * W.fade[k];
      if (wgt <= 0) continue;
      const m0 = W.moist[k];
      const d = lower(W, k, depth * wgt);
      if (d <= 0) continue;
      const sub = subMoist(W, k, W.ground[k]);
      vol += d;
      mAcc += d * 0.5 * (m0 + sub);
      // The sand underneath shows: damper the deeper you go.
      W.moist[k] += (sub - m0) * Math.min(1, d / 0.01);
      if (!keepPack) W.pack[k] += (0.25 - W.pack[k]) * Math.min(1, d / 0.01);
    }
  }
  finish(b, rc);
  return { taken: vol * CELL_AREA, takenMoist: vol > 0 ? mAcc / vol : 0, placed: 0 };
}

// ---- Pour: a heap under the cursor ---------------------------------------------------------

function pour(b: Ctx): BrushResult {
  const W = b.W;
  let vol = Math.min(b.carried, POUR_RATE * b.s * b.dt);
  if (!(vol > 0)) return { ...EMPTY };
  const wet = b.cm > 0.35;
  // Wet sand comes out in lumps that land a little here and there; dry sand runs into one cone.
  const jit = wet ? 0.6 : 0.06;
  const a = W.random() * Math.PI * 2, rr = Math.sqrt(W.random()) * jit * b.r;
  const cx = b.x + Math.cos(a) * rr, cz = b.z + Math.sin(a) * rr;
  const sigma = Math.max(CELL * (wet ? 0.6 : 0.8), b.r * (wet ? POUR_SPREAD_WET : POUR_SPREAD_DRY));
  const reach = Math.min(b.r, sigma * 2.6);
  const rc = rectAround(cx, cz, reach);
  begin(b, rc);
  const placedH = spread(W, rc, cx, cz, reach, (d) => Math.exp((-d * d) / (2 * sigma * sigma)), vol / CELL_AREA, b.cm, 0);
  finish(b, rc);
  return { taken: 0, takenMoist: 0, placed: placedH * CELL_AREA };
}

/** Put `heightSum` metres (summed over cells) down in a rectangle by a weight of distance. Returns what fitted. */
function spread(W: World, rc: Rect, cx: number, cz: number, reach: number, weight: (d: number) => number, heightSum: number, m: number, packTo: number): number {
  let sum = 0;
  let n = 0;
  for (let j = rc.j0; j <= rc.j1; j++) {
    for (let i = rc.i0; i <= rc.i1; i++, n++) {
      const k = j * N + i;
      const d = Math.hypot(cellX(i) - cx, cellZ(j) - cz);
      const wgt = d > reach || W.solid[k] ? 0 : weight(d) * W.fade[k];
      scratch[n] = wgt;
      sum += wgt;
    }
  }
  if (sum <= 0) return 0;
  let placed = 0;
  n = 0;
  for (let j = rc.j0; j <= rc.j1; j++) {
    for (let i = rc.i0; i <= rc.i1; i++, n++) {
      if (scratch[n] > 0) placed += raise(W, j * N + i, (heightSum * scratch[n]) / sum, m, packTo);
    }
  }
  return placed;
}

// ---- Pat and smooth: packing and gentle flattening -----------------------------------------

/** Volume-conserving smoothing: sand flows across each face in proportion to the height difference. */
function diffuse(W: World, rc: Rect, b: Ctx, k: number, shape: (q: number) => number): void {
  const w = rc.i1 - rc.i0 + 1, hgt = rc.j1 - rc.j0 + 1;
  if (w * hgt > scratch.length / 2) return;
  const wgt = scratch.subarray(0, w * hgt);
  const delta = scratch.subarray(w * hgt, 2 * w * hgt);
  for (let j = 0; j < hgt; j++) {
    for (let i = 0; i < w; i++) {
      const c = (rc.j0 + j) * N + rc.i0 + i;
      const q = Math.hypot(cellX(rc.i0 + i) - b.x, cellZ(rc.j0 + j) - b.z) / b.r;
      wgt[j * w + i] = W.solid[c] ? 0 : shape(q) * W.fade[c];
      delta[j * w + i] = 0;
    }
  }
  const g = W.ground;
  for (let j = 0; j < hgt; j++) {
    for (let i = 0; i < w; i++) {
      const n = j * w + i, c = (rc.j0 + j) * N + rc.i0 + i;
      if (i + 1 < w) {
        const f = k * Math.min(wgt[n], wgt[n + 1]) * (g[c] - g[c + 1]);
        delta[n] -= f; delta[n + 1] += f;
      }
      if (j + 1 < hgt) {
        const f = k * Math.min(wgt[n], wgt[n + w]) * (g[c] - g[c + N]);
        delta[n] -= f; delta[n + w] += f;
      }
    }
  }
  for (let j = 0; j < hgt; j++) {
    for (let i = 0; i < w; i++) {
      const d = delta[j * w + i];
      if (d !== 0) g[(rc.j0 + j) * N + rc.i0 + i] += d;
    }
  }
}

function pat(b: Ctx): BrushResult {
  const W = b.W;
  const rc = rectAround(b.x, b.z, b.r);
  begin(b, rc);
  diffuse(W, rc, b, Math.min(0.22, PAT_FLATTEN * b.s * b.dt), soft);
  const k0 = Math.min(1, PAT_PACK * b.s * b.dt);
  for (let j = rc.j0; j <= rc.j1; j++) {
    for (let i = rc.i0; i <= rc.i1; i++) {
      const k = j * N + i;
      const q = Math.hypot(cellX(i) - b.x, cellZ(j) - b.z) / b.r;
      const wgt = Math.min(1, soft(q) * 1.6) * W.fade[k];
      if (wgt <= 0) continue;
      // Damp sand packs hard; dry sand hardly packs at all.
      const m = W.moist[k];
      const most = 0.35 + 0.65 * clamp((m - 0.08) / 0.25, 0, 1);
      if (W.pack[k] < most) W.pack[k] += (most - W.pack[k]) * Math.min(1, k0 * wgt);
      // Patting damp sand squeezes water up to its surface (it darkens, then dries back). Only
      // between PAT_WET_FROM and PAT_WET_TO, where moisture doesn't change how steep sand stands.
      if (m >= PAT_WET_FROM && m < PAT_WET_TO) W.moist[k] = Math.min(PAT_WET_TO, m + PAT_WET * Math.min(1, k0 * wgt));
    }
  }
  finish(b, rc);
  return { ...EMPTY };
}

function smooth(b: Ctx): BrushResult {
  const W = b.W;
  const rc = rectAround(b.x, b.z, b.r);
  begin(b, rc);
  const k = SMOOTH_RATE * b.s * b.dt;
  const passes = Math.min(4, Math.ceil(k / 0.24));
  for (let p = 0; p < passes; p++) diffuse(W, rc, b, Math.min(0.24, k / passes), soft);
  finish(b, rc);
  return { ...EMPTY };
}

/**
 * The sieve: the top layer is sifted and falls back fine and loose. It evens out the surface
 * gently (a soft smoothing), loosens what it sifts, and dries it a little; the game brings small
 * finds buried under it up to the top.
 */
function sieve(b: Ctx): BrushResult {
  const W = b.W;
  const rc = rectAround(b.x, b.z, b.r);
  begin(b, rc);
  const k = SIEVE_RATE * b.s * b.dt;
  const passes = Math.min(3, Math.ceil(k / 0.24));
  for (let p = 0; p < passes; p++) diffuse(W, rc, b, Math.min(0.24, k / passes), soft);
  const loosen = Math.min(1, SIEVE_LOOSEN * b.s * b.dt);
  for (let j = rc.j0; j <= rc.j1; j++) {
    for (let i = rc.i0; i <= rc.i1; i++) {
      const c = j * N + i;
      const q = Math.hypot(cellX(i) - b.x, cellZ(j) - b.z) / b.r;
      const wgt = soft(q) * W.fade[c];
      if (wgt <= 0 || W.water[c] > 0.002) continue;
      W.pack[c] -= W.pack[c] * loosen * wgt;
      if (W.moist[c] > 0.2) W.moist[c] -= (W.moist[c] - 0.2) * loosen * 0.5 * wgt;
    }
  }
  finish(b, rc);
  return { ...EMPTY };
}

// ---- Level: drag to a height ---------------------------------------------------------------

function level(b: Ctx): BrushResult {
  const W = b.W;
  const rc = rectAround(b.x, b.z, b.r);
  const ci = clamp(Math.floor(colOf(b.x)), 0, N - 1), cj = clamp(Math.floor(rowOf(b.z)), 0, NZ - 1);
  const Y = b.levelY !== undefined && Number.isFinite(b.levelY) ? clamp(b.levelY, -2, MAX_HEIGHT) : W.ground[cj * N + ci];
  begin(b, rc);
  const k0 = Math.min(1, LEVEL_RATE * b.s * b.dt);
  const flat = (q: number) => (q >= 1 ? 0 : q <= 0.65 ? 1 : smoothstep(1, 0.65, q));
  let taken = 0, mAcc = 0, need = 0;
  let n = 0;
  for (let j = rc.j0; j <= rc.j1; j++) {
    for (let i = rc.i0; i <= rc.i1; i++, n++) {
      const k = j * N + i;
      scratch[n] = 0;
      if (W.solid[k]) continue;
      const q = Math.hypot(cellX(i) - b.x, cellZ(j) - b.z) / b.r;
      const wgt = flat(q) * W.fade[k];
      if (wgt <= 0) continue;
      const d = (Y - W.ground[k]) * k0 * wgt;
      if (d < 0) {
        const m0 = W.moist[k];
        const got = lower(W, k, -d);
        taken += got;
        mAcc += got * m0;
        W.pack[k] += (0.45 - W.pack[k]) * Math.min(1, got / 0.01) * (W.pack[k] < 0.45 ? 1 : 0);
      } else if (d > 0) {
        scratch[n] = d;
        need += d;
      }
    }
  }
  // Fill the low places from the bucket (and from what was just scraped off).
  let placed = 0;
  if (need > 0) {
    const have = b.carried === Infinity ? Infinity : b.carried / CELL_AREA + taken;
    const f = Math.min(1, have / need);
    n = 0;
    for (let j = rc.j0; j <= rc.j1; j++) {
      for (let i = rc.i0; i <= rc.i1; i++, n++) {
        if (scratch[n] > 0) placed += raise(W, j * N + i, scratch[n] * f, taken > 0 ? mAcc / taken : b.cm, 0.4);
      }
    }
  }
  finish(b, rc);
  // Scraped sand fills holes first; only the rest goes to (or comes from) the bucket.
  const net = placed - taken;
  if (net >= 0) return { taken: 0, takenMoist: 0, placed: net * CELL_AREA };
  return { taken: -net * CELL_AREA, takenMoist: taken > 0 ? mAcc / taken : 0, placed: 0 };
}

// ---- Trench: a channel along the stroke, spoil to both sides --------------------------------

/** Distance along and across the stroke for a cell (radial when standing still). */
function frame(b: Ctx, i: number, j: number): { along: number; across: number } {
  const px = cellX(i) - b.x, pz = cellZ(j) - b.z;
  if (b.dx === 0 && b.dz === 0) return { along: 0, across: Math.hypot(px, pz) };
  return { along: px * b.dx + pz * b.dz, across: Math.abs(-px * b.dz + pz * b.dx) };
}

function trench(b: Ctx): BrushResult {
  const W = b.W;
  const half = Math.max(0.45 * b.r, 0.62 * CELL);
  const spoilIn = Math.max(0.68 * b.r, half + 0.9 * CELL);
  const spoilOut = Math.max(1.15 * b.r, spoilIn + 1.6 * CELL);
  const alongMax = Math.max(0.5 * b.r, 0.75 * CELL);
  const rc = rectAround(b.x, b.z, spoilOut + CELL);
  begin(b, rc);
  const depth = TRENCH_RATE * b.s * b.dt;
  let dug = 0, mAcc = 0;
  const digW = rc.i1 - rc.i0 + 1;
  for (let j = rc.j0; j <= rc.j1; j++) {
    for (let i = rc.i0; i <= rc.i1; i++) {
      const n = (j - rc.j0) * digW + (i - rc.i0);
      scratch[n] = 0;
      const k = j * N + i;
      if (W.solid[k]) continue;
      const { along, across } = frame(b, i, j);
      if (Math.abs(along) > alongMax) continue;
      const ends = smoothstep(alongMax, alongMax * 0.5, Math.abs(along));
      if (across < half) {
        const q = across / half;
        const got = lower(W, k, depth * (1 - q * q * 0.6) * ends * W.fade[k]);
        if (got > 0) {
          const sub = subMoist(W, k, W.ground[k]);
          dug += got;
          mAcc += got * sub;
          W.moist[k] = Math.max(W.moist[k], sub);
          scratch[n] = -got;
        }
      } else if (across >= spoilIn && across <= spoilOut) {
        scratch[n] = Math.sin((Math.PI * (across - spoilIn)) / (spoilOut - spoilIn)) * ends * W.fade[k];
      }
    }
  }
  // Throw the spoil up on both banks.
  let sum = 0;
  for (let n = 0; n < digW * (rc.j1 - rc.j0 + 1); n++) if (scratch[n] > 0) sum += scratch[n];
  let left = dug;
  if (dug > 0 && sum > 0) {
    const m = mAcc / dug;
    for (let j = rc.j0; j <= rc.j1; j++) {
      for (let i = rc.i0; i <= rc.i1; i++) {
        const n = (j - rc.j0) * digW + (i - rc.i0);
        if (scratch[n] > 0) left -= raise(W, j * N + i, (dug * scratch[n]) / sum, m, 0.12);
      }
    }
  }
  // Whatever didn't fit goes back where it came from.
  if (left > 1e-9) {
    for (let j = rc.j0; j <= rc.j1 && left > 1e-9; j++) {
      for (let i = rc.i0; i <= rc.i1 && left > 1e-9; i++) {
        const n = (j - rc.j0) * digW + (i - rc.i0);
        if (scratch[n] < 0) left -= raise(W, j * N + i, Math.min(left, -scratch[n]), W.moist[j * N + i], W.pack[j * N + i]);
      }
    }
  }
  finish(b, rc);
  return { ...EMPTY };
}

// ---- Wall: an even packed ridge along the stroke ---------------------------------------------

function wall(b: Ctx): BrushResult {
  const W = b.W;
  const half = Math.max(0.48 * b.r, 0.8 * CELL);
  const alongMax = Math.max(0.55 * b.r, CELL);
  const height = b.r * (0.6 + 0.8 * b.s) + 0.03;
  // The height of the ground beside the wall, as the reference to build up from.
  const rc = rectAround(b.x, b.z, half + 3.2 * CELL);
  let ref = 0, refN = 0;
  for (let j = rc.j0; j <= rc.j1; j++) {
    for (let i = rc.i0; i <= rc.i1; i++) {
      const { along, across } = frame(b, i, j);
      if (Math.abs(along) > alongMax * 0.6) continue;
      if (across >= half + CELL && across <= half + 3.2 * CELL) { ref += W.ground[j * N + i]; refN++; }
    }
  }
  if (refN === 0) return { ...EMPTY };
  ref /= refN;
  begin(b, rc);
  const rise = WALL_RATE * b.dt;
  let need = 0, n = 0;
  for (let j = rc.j0; j <= rc.j1; j++) {
    for (let i = rc.i0; i <= rc.i1; i++, n++) {
      scratch[n] = 0;
      const k = j * N + i;
      if (W.solid[k]) continue;
      const { along, across } = frame(b, i, j);
      if (across >= half || Math.abs(along) > alongMax) continue;
      const prof = smoothstep(half, half * 0.5, across) * smoothstep(alongMax, alongMax * 0.55, Math.abs(along)) * W.fade[k];
      const target = Math.min(MAX_HEIGHT, ref + height * prof);
      const add = Math.min(rise * prof, target - W.ground[k]);
      if (add > 0) { scratch[n] = add; need += add; }
    }
  }
  let placed = 0;
  if (need > 0) {
    const f = b.carried === Infinity ? 1 : Math.min(1, b.carried / CELL_AREA / need);
    n = 0;
    for (let j = rc.j0; j <= rc.j1; j++) {
      for (let i = rc.i0; i <= rc.i1; i++, n++) {
        if (scratch[n] <= 0) continue;
        const k = j * N + i;
        const got = raise(W, k, scratch[n] * f, Math.max(b.cm, 0.55), 0.88);
        placed += got;
        // A wall is pressed as it's drawn: damp and packed right through.
        if (got > 0) { W.pack[k] = Math.max(W.pack[k], 0.85); W.moist[k] = clamp(Math.max(W.moist[k], 0.5), 0, 0.8); }
      }
    }
  }
  finish(b, rc);
  return { taken: 0, takenMoist: 0, placed: placed * CELL_AREA };
}

// ---- Watering can ---------------------------------------------------------------------------

function watering(b: Ctx): BrushResult {
  const W = b.W;
  const rc = rectAround(b.x, b.z, b.r);
  const wet = WATER_WET * b.s * b.dt;
  const leave = WATER_LEAVE * b.s * b.dt;
  for (let j = rc.j0; j <= rc.j1; j++) {
    for (let i = rc.i0; i <= rc.i1; i++) {
      const k = j * N + i;
      if (W.solid[k]) continue;
      const q = Math.hypot(cellX(i) - b.x, cellZ(j) - b.z) / b.r;
      const wgt = soft(q) * 1.4;
      if (wgt <= 0) continue;
      W.moist[k] += (1 - W.moist[k]) * Math.min(1, wet * wgt);
      if (W.moist[k] > 0.85) W.addWater(k, leave * wgt);
    }
  }
  W.markDirty(rc.i0, rc.j0, rc.i1, rc.j1);
  W.activateRect(rc.i0, rc.j0, rc.i1, rc.j1);
  W.wakeWater();
  return { ...EMPTY };
}

// ---- Drip: blobs of wet sand stacking into spires --------------------------------------------

function drip(b: Ctx): BrushResult {
  const W = b.W;
  W.dripAcc += b.dt * (DRIP_DROPS + DRIP_DROPS_MORE * b.s);
  const rb = Math.max(1.35 * CELL, 0.55 * b.r);
  // Volume of a drop: a peaked blob of DRIP_PEAK height and radius rb.
  const dropVol = 0.3 * Math.PI * rb * rb * DRIP_PEAK;
  let carried = b.carried, placed = 0;
  const rcAll = rectAround(b.x, b.z, b.r + rb);
  begin(b, rcAll);
  while (W.dripAcc >= 1) {
    W.dripAcc -= 1;
    if (carried < dropVol * 0.5) { W.dripAcc = 0; break; }
    const vol = Math.min(carried, dropVol);
    // Drops land around the hand, mostly near the middle.
    const gx = gauss(W) * 0.32 * b.r, gz = gauss(W) * 0.32 * b.r;
    const cx = b.x + gx, cz = b.z + gz;
    const rc = rectAround(cx, cz, rb);
    const got = spread(W, rc, cx, cz, rb, (d) => Math.pow(Math.max(0, 1 - d / rb), 1.7), vol / CELL_AREA, 0.74, 0.55) * CELL_AREA;
    placed += got;
    if (carried !== Infinity) carried -= got;
  }
  finish(b, rcAll);
  return { taken: 0, takenMoist: 0, placed };
}

function gauss(W: World): number {
  const u = Math.max(1e-9, W.random()), v = W.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// ---- Rake: parallel lines along the stroke ---------------------------------------------------

function rake(b: Ctx): BrushResult {
  if (b.dx === 0 && b.dz === 0) return { ...EMPTY };
  const W = b.W;
  const rc = rectAround(b.x, b.z, b.r);
  const spacing = Math.max(2.4 * CELL, 0.22 * b.r);
  // The surface the tines are cut into: the average under the rake.
  let mean = 0, cnt = 0;
  for (let j = rc.j0; j <= rc.j1; j++) for (let i = rc.i0; i <= rc.i1; i++) {
    if (Math.hypot(cellX(i) - b.x, cellZ(j) - b.z) < b.r) { mean += W.ground[j * N + i]; cnt++; }
  }
  if (cnt === 0) return { ...EMPTY };
  mean /= cnt;
  begin(b, rc);
  const cut = RAKE_RATE * b.s * b.dt;
  let dug = 0, ridgeSum = 0, n = 0;
  for (let j = rc.j0; j <= rc.j1; j++) {
    for (let i = rc.i0; i <= rc.i1; i++, n++) {
      scratch[n] = 0;
      const k = j * N + i;
      if (W.solid[k]) continue;
      const px = cellX(i) - b.x, pz = cellZ(j) - b.z;
      const env = soft(Math.hypot(px, pz) / b.r) * W.fade[k];
      if (env <= 0) continue;
      const across = -px * b.dz + pz * b.dx;
      const c = Math.cos((2 * Math.PI * across) / spacing);
      if (c > 0.2) {
        const wg = (c - 0.2) / 0.8;
        const floor = mean - RAKE_DEPTH * wg;
        const got = lower(W, k, Math.min(cut * wg * env * 2, W.ground[k] - floor));
        dug += got;
      } else if (c < -0.2) {
        scratch[n] = ((-c - 0.2) / 0.8) * env;
        ridgeSum += scratch[n];
      }
    }
  }
  if (dug > 0) {
    if (ridgeSum > 0) {
      n = 0;
      let left = dug;
      for (let j = rc.j0; j <= rc.j1; j++) {
        for (let i = rc.i0; i <= rc.i1; i++, n++) {
          if (scratch[n] > 0) { const k = j * N + i; left -= raise(W, k, (dug * scratch[n]) / ridgeSum, W.moist[k], W.pack[k]); }
        }
      }
      if (left > 1e-9) W.ground[Math.floor(rowOf(b.z)) * N + Math.floor(colOf(b.x))] += left;
    } else {
      W.ground[Math.floor(rowOf(b.z)) * N + Math.floor(colOf(b.x))] += dug;
    }
  }
  finish(b, rc);
  return { ...EMPTY };
}

// ---- Finger: a thin clean groove -------------------------------------------------------------

function finger(b: Ctx): BrushResult {
  const W = b.W;
  const half = clamp(b.r * 0.6, 0.6 * CELL, 0.09);
  const lipOut = half + 1.7 * CELL;
  const alongMax = Math.max(b.r, 0.75 * CELL);
  const rc = rectAround(b.x, b.z, lipOut + alongMax);
  // The groove is cut to a depth below the surface around it.
  let ref = 0, refN = 0;
  for (let j = rc.j0; j <= rc.j1; j++) for (let i = rc.i0; i <= rc.i1; i++) {
    const { along, across } = frame(b, i, j);
    if (Math.abs(along) <= alongMax && across >= half && across <= lipOut) { ref += W.ground[j * N + i]; refN++; }
  }
  if (refN === 0) return { ...EMPTY };
  ref /= refN;
  begin(b, rc);
  const cut = FINGER_RATE * b.s * b.dt;
  let dug = 0, lipSum = 0, n = 0;
  for (let j = rc.j0; j <= rc.j1; j++) {
    for (let i = rc.i0; i <= rc.i1; i++, n++) {
      scratch[n] = 0;
      const k = j * N + i;
      if (W.solid[k]) continue;
      const { along, across } = frame(b, i, j);
      if (Math.abs(along) > alongMax) continue;
      const fade = W.fade[k];
      if (across < half) {
        const floor = ref - FINGER_DEPTH * b.s;
        dug += lower(W, k, Math.min(cut * fade, W.ground[k] - floor));
        W.pack[k] = Math.max(W.pack[k], 0.5);
      } else if (across <= lipOut) {
        scratch[n] = Math.sin((Math.PI * (across - half)) / (lipOut - half)) * fade;
        lipSum += scratch[n];
      }
    }
  }
  if (dug > 0) {
    let left = dug;
    if (lipSum > 0) {
      n = 0;
      for (let j = rc.j0; j <= rc.j1; j++) {
        for (let i = rc.i0; i <= rc.i1; i++, n++) {
          if (scratch[n] > 0) { const k = j * N + i; left -= raise(W, k, (dug * scratch[n]) / lipSum, W.moist[k], W.pack[k]); }
        }
      }
    }
    if (left > 1e-9) W.ground[Math.floor(rowOf(b.z)) * N + Math.floor(colOf(b.x))] += left;
  }
  finish(b, rc);
  return { ...EMPTY };
}
