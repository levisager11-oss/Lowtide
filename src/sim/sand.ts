// Sand: sliding to the angle of repose, moisture, groundwater, and faces giving way.
//
// Sliding ("slumping") works on a list of cells that may be too steep. Each step, every listed
// cell compares itself with its 8 neighbours; where the drop to a neighbour is steeper than its
// angle of repose allows, it sheds part of the excess to the lower neighbours, in proportion to
// how much each one is too low. Sand is only moved, never made or lost. Cells that moved, and
// their neighbours, go on the list for the next step; cells that are fine drop off. A quiet
// beach has an empty list and costs nothing.
import { CELL, MAX_HEIGHT, N, NZ, cellX, cellZ, clamp } from "../core/constants";
import { NN, REPOSE_MQ, WM, WNN, type World } from "./world";
import {
  BAKE_BELOW, BAKE_FROM, BAKE_RATE,
  CAPILLARY_HEIGHT, COLLAPSE_MIN, DRAIN_MOIST_RATE, DRAIN_RATE, DRAIN_TO, DRY_RATE, PACK_FLOOR_START, PACK_MOIST_FLOOR,
  SEEP_RATE, SIM_DT, SLIDE_LAYER, UNDERCUT_CHAIN, UNDERCUT_HEAL, UNDERCUT_INWARD, UNDERCUT_PACK, UNDERCUT_SEEP, FACE_MIN, WICK_HEIGHT, WICK_RATE,
} from "./params";

const DIAG = CELL * Math.SQRT2;
/** Rows the soil pass visits per step: the whole plot every NZ / SOIL_ROWS steps. */
const SOIL_ROWS = 16;
/** Above this many listed cells, a step only works through this many (the rest wait). */
const SLUMP_BUDGET = 24000;
/** How a fallen lump spreads: at the foot, one further out, to either side, two further out. */
const LUMP_SHARES = [0.3, 0.24, 0.12, 0.12, 0.22];
/** Share of a fallen lump that breaks up into silt at once when it falls into water this deep (m) or deeper. */
const LUMP_BREAK = 0.8;
const LUMP_BREAK_DEPTH = 0.04;
/** A face soaked from below (no water at its foot) keeps this share of its height when it gives way. */
const DRY_FALL_KEEP = 0.4;
/** Loose sand dries out to this moisture; packed sand from PACK_FLOOR_START on keeps from this up to PACK_MOIST_FLOOR. */
export const MOIST_FLOOR_LOOSE = 0.02;
export const MOIST_FLOOR_PACK_START = 0.12;

/** The moisture sand of a packing dries down to in the sun (packed sand holds its water). */
export function moistFloor(p: number): number {
  return p > PACK_FLOOR_START ? MOIST_FLOOR_PACK_START + (PACK_MOIST_FLOOR - MOIST_FLOOR_PACK_START) * (p - PACK_FLOOR_START) / (1 - PACK_FLOOR_START) : MOIST_FLOOR_LOOSE;
}

/** One round of sliding for every cell on the list. */
export function slumpStep(W: World): void {
  const n = W.slumpCount;
  if (n === 0) return;
  const cur = W.slumpNext;
  W.slumpNext = W.slumpList;
  W.slumpList = cur;
  W.slumpCount = 0;
  const flag = W.slumpFlag;
  const count = n > SLUMP_BUDGET ? SLUMP_BUDGET : n;
  for (let k = 0; k < count; k++) flag[cur[k]] = 0;
  for (let k = 0; k < count; k++) relax(W, cur[k]);
  // Cells beyond the budget stay listed for the next step.
  for (let k = count; k < n; k++) {
    const c = cur[k];
    flag[c] = 1;
    W.slumpNext[W.slumpCount++] = c;
  }
}

function relax(W: World, c: number): void {
  const fade = W.fade, solid = W.solid, g = W.ground;
  if (fade[c] === 0 || solid[c]) return;
  const gc = g[c];
  const avail = gc - W.bed[c];
  if (!(avail > 1e-7)) return;
  const T = W.tanRepose(c);
  const tS = T * CELL, tD = T * DIAG;
  // Excess drop to each neighbour beyond what the angle allows (0 if none, or if it can't take sand).
  const nW = c - 1, nE = c + 1, nN = c - N, nS = c + N, nNW = c - N - 1, nNE = c - N + 1, nSW = c + N - 1, nSE = c + N + 1;
  let eW = fade[nW] > 0 && !solid[nW] ? gc - g[nW] - tS : 0;
  let eE = fade[nE] > 0 && !solid[nE] ? gc - g[nE] - tS : 0;
  let eN = fade[nN] > 0 && !solid[nN] ? gc - g[nN] - tS : 0;
  let eS = fade[nS] > 0 && !solid[nS] ? gc - g[nS] - tS : 0;
  let eNW = fade[nNW] > 0 && !solid[nNW] ? gc - g[nNW] - tD : 0;
  let eNE = fade[nNE] > 0 && !solid[nNE] ? gc - g[nNE] - tD : 0;
  let eSW = fade[nSW] > 0 && !solid[nSW] ? gc - g[nSW] - tD : 0;
  let eSE = fade[nSE] > 0 && !solid[nSE] ? gc - g[nSE] - tD : 0;
  if (eW < 0) eW = 0; if (eE < 0) eE = 0; if (eN < 0) eN = 0; if (eS < 0) eS = 0;
  if (eNW < 0) eNW = 0; if (eNE < 0) eNE = 0; if (eSW < 0) eSW = 0; if (eSE < 0) eSE = 0;
  let max = eW;
  if (eE > max) max = eE; if (eN > max) max = eN; if (eS > max) max = eS;
  if (eNW > max) max = eNW; if (eNE > max) max = eNE; if (eSW > max) max = eSW; if (eSE > max) max = eSE;
  if (max <= 2e-5) return;
  const sum = eW + eE + eN + eS + eNW + eNE + eSW + eSE;
  const mq = (clamp(W.moist[c], 0, 1) * (REPOSE_MQ - 1) + 0.5) | 0;
  let move = W.rateTable[mq] * max * 0.5;
  if (move > avail) move = avail;
  const H = W.history;
  if (H.rec) H.touch(c, 1);
  const f = move / sum;
  const mc = W.moist[c];
  if (eW > 0) give(W, nW, eW * f, mc);
  if (eE > 0) give(W, nE, eE * f, mc);
  if (eN > 0) give(W, nN, eN * f, mc);
  if (eS > 0) give(W, nS, eS * f, mc);
  if (eNW > 0) give(W, nNW, eNW * f, mc);
  if (eNE > 0) give(W, nNE, eNE * f, mc);
  if (eSW > 0) give(W, nSW, eSW * f, mc);
  if (eSE > 0) give(W, nSE, eSE * f, mc);
  g[c] = gc - move;
  // This cell and everything around it may now be unstable.
  W.activate(c);
  W.activate(nW); W.activate(nE); W.activate(nN); W.activate(nS);
  W.activate(nNW); W.activate(nNE); W.activate(nSW); W.activate(nSE);
  const i = c & (N - 1), j = c >> 8;
  W.markDirty(i - 1, j - 1, i + 1, j + 1);
  if (W.water[c] > 0) W.waterAwake = true;
}

/** Sand sliding onto cell k: a loose layer with the moisture of where it came from. */
function give(W: World, k: number, amt: number, moist: number): void {
  const H = W.history;
  if (H.rec) H.touch(k, 1);
  W.ground[k] += amt;
  const f = amt >= SLIDE_LAYER ? 1 : amt / SLIDE_LAYER;
  W.moist[k] += (moist - W.moist[k]) * f;
  W.pack[k] -= W.pack[k] * f;
}

/**
 * Moisture, groundwater and drying, a band of rows per step (the whole plot every 0.16 s).
 * - Sand under water soaks; sand near the water table or beside standing water draws moisture up.
 * - Otherwise it dries slowly towards a floor: packed sand stays damp, loose sand dries out.
 * - Holes below the water table fill with seeping groundwater; water standing above it drains away.
 * - A cell whose moisture or packing changed enough to change its angle goes on the slide list.
 */
export function soilPass(W: World): void {
  const dt = SIM_DT * (NZ / SOIL_ROWS);
  const { ground, moist, pack, water, solid, undercut, foam } = W;
  const table = W.table;
  const dryRate = DRY_RATE * W.bp.dry * dt;
  // Clay (the delta): packed clay dries further and is baked harder as it does.
  const floorK = W.bp.floor ?? 1;
  const bake = (W.bp.bake ?? 0) * BAKE_RATE * dt;
  const seaRow = 2 * W.edgeRow + 2;
  let waterChanged = false;
  for (let r = 0; r < SOIL_ROWS; r++) {
    const j = W.soilRow;
    W.soilRow = (j + 1) % NZ;
    const row = j * N;
    for (let i = 0; i < N; i++) {
      const k = row + i;
      if (solid[k]) continue;
      const g = ground[k];
      let h = water[k];
      let m = moist[k];
      if (h > 0.002) {
        // Under water: soaked (the water solver soaks it too; this keeps it there while the water rests).
        m += (1 - m) * Math.min(1, dt * 2);
      } else {
        // Capillary moisture from the water table, and wicking from water standing beside it.
        let target = 1 - Math.max(0, g - table - 0.02) / CAPILLARY_HEIGHT;
        if (i > 0) { const hn = water[k - 1]; if (hn > 0.002) target = Math.max(target, 1 - Math.max(0, g - ground[k - 1] - hn - 0.02) / WICK_HEIGHT); }
        if (i < N - 1) { const hn = water[k + 1]; if (hn > 0.002) target = Math.max(target, 1 - Math.max(0, g - ground[k + 1] - hn - 0.02) / WICK_HEIGHT); }
        if (j > 0) { const hn = water[k - N]; if (hn > 0.002) target = Math.max(target, 1 - Math.max(0, g - ground[k - N] - hn - 0.02) / WICK_HEIGHT); }
        if (j < NZ - 1) { const hn = water[k + N]; if (hn > 0.002) target = Math.max(target, 1 - Math.max(0, g - ground[k + N] - hn - 0.02) / WICK_HEIGHT); }
        if (target > 1) target = 1;
        if (m < target) {
          m += (target - m) * Math.min(1, dt * WICK_RATE);
        } else {
          const floor = Math.max(target, moistFloor(pack[k]) * floorK);
          if (m > DRAIN_TO && m > floor) m = Math.max(floor, DRAIN_TO, m - DRAIN_MOIST_RATE * dt);
          else if (m > floor) m = Math.max(floor, m - dryRate);
        }
        if (bake > 0 && m < BAKE_BELOW) {
          const p = pack[k];
          if (p > BAKE_FROM && p < 1) pack[k] = p + bake > 1 ? 1 : p + bake;
        }
        // A face standing in soaked sand is weakened from below (the wet foot seeps into it); otherwise it heals.
        let seep = 0;
        if (i > 0 && i < N - 1 && j > 0 && j < NZ - 1) {
          const lim = g - FACE_MIN;
          if (moist[k - 1] > 0.97 && ground[k - 1] < lim) seep++;
          if (moist[k + 1] > 0.97 && ground[k + 1] < lim) seep++;
          if (moist[k - N] > 0.97 && ground[k - N] < lim) seep++;
          if (moist[k + N] > 0.97 && ground[k + N] < lim) seep++;
        }
        if (seep > 0 && W.fade[k] > 0) {
          const before = undercut[k];
          const after = before + (UNDERCUT_SEEP * W.bp.undercut * (seep > 1 ? 1.5 : 1) * dt) / (1 + UNDERCUT_PACK * pack[k]);
          undercut[k] = after;
          if (after >= 1 && before < 1 && W.collapseCount < W.collapseQueue.length) W.collapseQueue[W.collapseCount++] = k;
        } else if (undercut[k] > 0) undercut[k] = Math.max(0, undercut[k] - UNDERCUT_HEAL * dt);
        if (foam[k] > 0 && h <= 0) foam[k] *= 0.5;
      }
      moist[k] = m;

      // Groundwater seeps into holes below the water table... (beyond the edge of the simulated
      // water is the open sea: it stays at the sea level, see stillBeyond in water.ts)
      const eta = g + h;
      if (j >= seaRow) { /* the open sea */ }
      else if (g < table - 0.004 && eta < table && W.fade[k] > 0) {
        const add = Math.min(table - eta, SEEP_RATE * dt * clamp((table - g) / 0.05, 0.2, 1));
        // A dry cell getting water: the solver has to start visiting it.
        if (h <= 0 && add > 0) waterChanged = true;
        h += add;
      } else if (h > 0 && eta > table + 0.001 && !W.riverBed[k]) {
        // ...and water standing above it soaks away (slower through packed or soaked sand).
        let rate = DRAIN_RATE * (1 - 0.6 * pack[k]) * dt;
        if (m > 0.95) rate *= 0.6;
        const floorH = g < table ? table - g : 0;
        h = Math.max(floorH, h - rate);
      }
      if (h < 1e-5) h = 0;
      if (h !== water[k]) W.addWater(k, h - water[k]);

      const key = W.reposeIndex(k);
      if (key !== W.reposeKey[k]) {
        W.reposeKey[k] = key;
        if (W.fade[k] > 0 && i > 0 && i < N - 1 && j > 0 && j < NZ - 1) W.activate(k);
      }
      const seen = (m * 31.99) | 0;
      if (seen !== W.moistSeen[k]) {
        W.moistSeen[k] = seen;
        W.markDirtyCell(k);
      }
    }
  }
  if (waterChanged) W.waterDirty = true;
}

/**
 * Faces whose foot the water has worn through give way: everything above the waterline falls
 * at once as a lump of soaked loose sand onto the wet side, where the water can take it.
 * Neighbours along the same face are weakened too, so faces fail in lumps rather than grains.
 */
/** Scratch list of where a lump's sand lands (no allocation per collapse). */
const LUMP_TARGETS = new Int32Array(5);

export function processCollapses(W: World): void {
  if (W.collapseCount === 0) return;
  const { ground, water, undercut, fade, solid, moist, pack } = W;
  const H = W.history;
  const queue = W.collapseQueue;
  // Collapses can set off more collapses (a lump goes together), so the list may grow as we go.
  for (let q = 0; q < W.collapseCount; q++) {
    const c = W.collapseQueue[q];
    if (undercut[c] < 1) continue;
    undercut[c] = 0;
    const i = c & (N - 1), j = c >> 8;
    if (i < 2 || j < 2 || i > N - 3 || j > NZ - 3 || solid[c]) continue;
    // The wet neighbour the face leans over: the one with the most water at its foot.
    let best = -1, bestDepth = 0, dir = 0;
    for (let d = 0; d < 4; d++) {
      const nb = d === 0 ? c - 1 : d === 1 ? c + 1 : d === 2 ? c - N : c + N;
      const dep = water[nb];
      if (dep > bestDepth && ground[nb] < ground[c]) { bestDepth = dep; best = nb; dir = d; }
    }
    // No water right now (it was soaked from below): lean over the lowest soaked neighbour instead.
    let dryFall = false;
    if (best < 0) {
      let low = ground[c] - FACE_MIN;
      for (let d = 0; d < 4; d++) {
        const nb = d === 0 ? c - 1 : d === 1 ? c + 1 : d === 2 ? c - N : c + N;
        if (ground[nb] < low && moist[nb] > 0.95) { low = ground[nb]; best = nb; dir = d; }
      }
      dryFall = true;
    }
    if (best < 0) continue;
    const gn = ground[best];
    // With water at the foot, everything above the waterline goes; soaked from below, the lower part stays.
    const waterline = dryFall ? gn + DRY_FALL_KEEP * (ground[c] - gn) : gn + water[best];
    const tgt = Math.max(W.bed[c], gn + 0.015, Math.min(ground[c], waterline));
    const drop = ground[c] - tgt;
    if (drop < 0.01) continue;
    // Where the lump lands: mostly at the foot, some further out and to the sides.
    const step = dir === 0 ? -1 : dir === 1 ? 1 : dir === 2 ? -N : N;
    const side = dir < 2 ? N : 1;
    const far = best + step, far2 = best + 2 * step;
    LUMP_TARGETS[0] = best; LUMP_TARGETS[1] = far; LUMP_TARGETS[2] = best + side; LUMP_TARGETS[3] = best - side; LUMP_TARGETS[4] = far2;
    if (H.rec) H.touch(c, 2);
    ground[c] = tgt;
    moist[c] = 1;
    pack[c] *= 0.6;
    // Part of the lump breaks up in the water and is carried off as silt; the rest lands in a heap.
    const deep = water[best];
    const broken = drop * (deep > LUMP_BREAK_DEPTH ? LUMP_BREAK : (LUMP_BREAK * deep) / LUMP_BREAK_DEPTH);
    W.sed[((best >> 9) * WM) + ((best & (N - 1)) >> 1)] += broken * 0.25;
    const heap = drop - broken;
    let left = heap;
    for (let t = 0; t < 5; t++) {
      const k = LUMP_TARGETS[t];
      const ti = k & (N - 1), tj = k >> 8;
      if (ti < 1 || tj < 1 || ti > N - 2 || tj > NZ - 2 || solid[k] || fade[k] === 0) continue;
      const amt = heap * LUMP_SHARES[t];
      if (H.rec) H.touch(k, 2);
      ground[k] += amt;
      moist[k] = 1;
      pack[k] = 0;
      left -= amt;
    }
    if (left > 0) ground[best] += left;
    // Lumps go together: the cells beside it along the face are weakened, and the sand behind
    // it now stands wet and unsupported over the hole.
    // Cells already weakened go with it at once, so the face fails in chunks a hand wide.
    const lim = tgt + FACE_MIN;
    const behind = c - step;
    for (let t = 0; t < 3; t++) {
      const nb = t === 0 ? c + side : t === 1 ? c - side : behind;
      if (ground[nb] <= lim) continue;
      const before = undercut[nb];
      const after = before + (t < 2 ? UNDERCUT_CHAIN : UNDERCUT_INWARD);
      undercut[nb] = after;
      if (after >= 1 && before < 1 && W.collapseCount < queue.length) queue[W.collapseCount++] = nb;
    }
    for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) W.activate(c + dj * N + di);
    W.markDirty(i - 3, j - 3, i + 3, j + 3);
    W.wakeWater();
    W.collapses.push(cellX(i), cellZ(j), drop * CELL * CELL);
    // Thin spikes and fins left standing round the hole topple.
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      const ti = i + di, tj = j + dj;
      if (ti < 2 || tj < 2 || ti > N - 3 || tj > NZ - 3) continue;
      const v = topple(W, tj * N + ti);
      if (v > 0) W.collapses.push(cellX(ti), cellZ(tj), v * CELL * CELL);
    }
  }
  W.collapseCount = 0;
}

/** A remnant this much higher (m) than three of its four neighbours, or than both sides of a thin fin (twice this), topples. */
const SPIKE_H = 0.08;

/**
 * A slender remnant (a one-cell spike, or a fin one cell thick) left by a collapse can't stand
 * on its own: it falls onto its lower neighbours. Returns the height that fell (m).
 */
function topple(W: World, k: number): number {
  const g = W.ground, gk = g[k];
  if (W.solid[k] || W.fade[k] === 0) return 0;
  const a = g[k - 1], b = g[k + 1], c = g[k - N], d = g[k + N];
  const lim = gk - SPIKE_H, lim2 = gk - 2 * SPIKE_H;
  const low = (a < lim ? 1 : 0) + (b < lim ? 1 : 0) + (c < lim ? 1 : 0) + (d < lim ? 1 : 0);
  const fin = (a < lim2 && b < lim2) || (c < lim2 && d < lim2);
  if (low < 3 && !fin) return 0;
  // It falls to a little above the average of its neighbours; the rest goes to the lower ones.
  const tgt = Math.max(W.bed[k], (a + b + c + d) * 0.25 + 0.02);
  if (tgt >= gk - 0.01) return 0;
  const drop = gk - tgt;
  let wsum = 0;
  const wa = W.solid[k - 1] ? 0 : Math.max(0, tgt - a), wb = W.solid[k + 1] ? 0 : Math.max(0, tgt - b);
  const wc = W.solid[k - N] ? 0 : Math.max(0, tgt - c), wd = W.solid[k + N] ? 0 : Math.max(0, tgt - d);
  wsum = wa + wb + wc + wd;
  if (wsum <= 0) return 0;
  const H = W.history;
  if (H.rec) { H.touch(k, 2); H.touch(k - 1, 2); H.touch(k + 1, 2); H.touch(k - N, 2); H.touch(k + N, 2); }
  g[k] = tgt;
  const f = drop / wsum;
  g[k - 1] += wa * f; g[k + 1] += wb * f; g[k - N] += wc * f; g[k + N] += wd * f;
  W.pack[k] *= 0.5;
  for (const nb of [k - 1, k + 1, k - N, k + N]) { W.pack[nb] *= 0.5; if (W.moist[nb] < W.moist[k]) W.moist[nb] = W.moist[k]; }
  W.undercut[k] = 0;
  return drop;
}

/** Gather this step's collapses into lumps (nearby ones together) and announce the big ones. */
export function flushCollapses(W: World): void {
  const list = W.collapses;
  if (list.length === 0) return;
  let sent = 0;
  for (let a = 0; a < list.length && sent < 6; a += 3) {
    let vol = list[a + 2];
    if (vol <= 0) continue;
    let sx = list[a] * vol, sz = list[a + 1] * vol;
    for (let b = a + 3; b < list.length; b += 3) {
      const vb = list[b + 2];
      if (vb <= 0) continue;
      const dx = list[b] - list[a], dz = list[b + 1] - list[a + 1];
      if (dx * dx + dz * dz < 0.09) { sx += list[b] * vb; sz += list[b + 1] * vb; vol += vb; list[b + 2] = 0; }
    }
    if (vol >= COLLAPSE_MIN) {
      W.emit("sim:collapse", { x: sx / vol, z: sz / vol, volume: vol });
      sent++;
    }
  }
  list.length = 0;
}

/** Make sure no field holds NaN or an impossible value (after loading, or as a safety net). */
export function repairFields(W: World): number {
  let fixed = 0;
  const { ground, bed, moist, pack, water, sed, hv, base } = W;
  for (let k = 0; k < WNN; k++) {
    if (!(hv[k] >= 0 && hv[k] < 5)) { hv[k] = 0; fixed++; }
    if (!(sed[k] >= 0 && sed[k] < 5)) { sed[k] = 0; fixed++; }
  }
  for (let k = 0; k < NN; k++) {
    let g = ground[k];
    if (!(g >= bed[k])) { g = Number.isFinite(g) ? bed[k] : base[k]; fixed++; }
    if (g > MAX_HEIGHT) { g = MAX_HEIGHT; fixed++; }
    ground[k] = g;
    if (!(moist[k] >= 0 && moist[k] <= 1)) { moist[k] = Number.isFinite(moist[k]) ? clamp(moist[k], 0, 1) : 0.3; fixed++; }
    if (!(pack[k] >= 0 && pack[k] <= 1)) { pack[k] = Number.isFinite(pack[k]) ? clamp(pack[k], 0, 1) : 0; fixed++; }
    if (!(water[k] >= 0 && water[k] < 5)) { water[k] = 0; fixed++; }
  }
  return fixed;
}

