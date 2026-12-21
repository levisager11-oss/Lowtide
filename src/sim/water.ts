// Water: the shallow-water equations, and what moving water does to the sand.
//
// The water runs on its own grid of 8 cm cells, two sand cells a side (WM × WMZ, see WATER_CELL),
// which costs a quarter of solving it on the sand grid. It still sees the sand cell by cell:
//   - a water cell holds a volume of water; its surface height comes from the four sand heights
//     under it, so a little water fills its low corners first (a trench one sand cell wide holds
//     water even when the rest of its water cell is high ground);
//   - a face between water cells carries water only above the sand on both sides of the face, for
//     each of its two sand rows separately (a wall one sand cell thick blocks the flow, a trench
//     one sand cell wide carries it). This is the "hydrostatic reconstruction": still water stays
//     exactly still over any ground.
// Each step:
//   1. velocities on the faces (a staggered grid): carried along by the flow (upwind), pushed by
//      the slope of the water surface, slowed by friction. Water may run up a dry slope as far as
//      its speed carries it. Each cell's outflow is then scaled so no cell can give more water
//      than it has.
//   2. volumes change by the fluxes (velocity × the depth the face carries). Carried sand (silt)
//      and foam travel with the same fluxes.
//   3. the sand grid's fields (water, vx, vz, foam, silt) are drawn from the water cells: the
//      surface is interpolated smoothly between water cells that are joined, and the depth is
//      that surface over each sand cell, so the waterline follows the sand at 4 cm. On the way,
//      per sand cell: fast water lifts soaked sand, slow water lets it settle, standing water
//      soaks the sand, and water at the foot of a steep face wears it (see "undercut" in sand.ts).
// The seaward edge is an open boundary that lets waves in and lets reflected water out
// (a Flather condition); the sides behave like the beach going on, open to the sea where the
// beach outside is below the sea level. The solver only visits rows and columns near water,
// and rests completely once the water is still.
// The seaward edge of the simulated water is not always the plot's: the plot reaches 2.56 m out
// under the sea, and while nobody has moved the sand out there the water stays still over it and
// isn't simulated at all; the waves come in at the low-tide line as they did before the plot
// reached into the sea. Once players move sand out there, the edge moves out beyond it (edgeStep).
import { CELL, N, NZ, cellX, cellZ } from "../core/constants";
import { WM, WMZ, type World } from "./world";
import {
  ERODE_LOOSE, ERODE_PACK_RESIST, ERODE_RATE, ERODE_SPEED, FACE_MIN, FACE_PACK_LOSS, FACE_SOAK, FILM_FRICTION, FOAM_BREAK, FOAM_FRONT, FOAM_LIFE, FOAM_LIFE_DRY,
  FRICTION, GRAVITY, H_CAP, H_DRY, H_SOAK, PACK_FLOW_LOSS, PACK_SOAK_LOSS, SETTLE_SPEED, SILT_MAX, SILT_VISIBLE,
  SIM_DT, SOAK_RATE, U_MAX, UNDERCUT_FLOW, UNDERCUT_PACK, UNDERCUT_SOAK, WATER_CELL,
} from "./params";

const C = WATER_CELL;
const MP = WM + 1;
/** Height given to sand cells under a heavy thing: no water reaches it. */
const BLOCK = 1000;
/** Side inflow: fraction of the shallow-water speed used to fill up to sea level, and its cap (m/s). */
const SIDE_RELAX = 0.5;
const SIDE_MAX = 0.8;
/** The delta's river at the left side: how hard it fills up to its level, and its fastest inflow (m/s). */
const RIVER_RELAX = 2;
const RIVER_MAX = 0.7;
/** How much less the river's own bed erodes than ordinary sand. */
const RIVER_ARMOUR = 0.06;
const UC2 = ERODE_SPEED * ERODE_SPEED;
/**
 * Speed limit by depth: a ripple rides on the flow at speed + sqrt(g × depth), and that sum has to
 * stay under a cell per step for the solver to stay stable. So deep water may flow less fast than
 * thin sheets; FAST_LIMIT is that sum (m/s). Only fast deep flows (a sudden tide jump, a big surge
 * at the sea edge) ever reach it.
 */
const FAST_LIMIT = (0.8 * C) / SIM_DT;
/** The last water rows before the sea behave like open water going on: sideways sloshing there dies out (per second). */
const SPONGE_ROWS = 5;
const SPONGE_DAMP = 1.5;
/**
 * The plot's landward edge is closed, but the beach goes on rising behind it. Water running
 * landward over the last rows loses its speed there (up to BACK_DAMP per second at the edge), as
 * it would running out up the beach, instead of slamming into the edge and piling up along it.
 */
const BACK_ROWS = 9;
const BACK_DAMP = 16;
/** All moving water loses this share of its speed per second (waves and sloshing die out, and still water can rest). */
const DAMPING = 0.12;
/** Below this speed no depth needs limiting. */
const SAFE_SPEED = FAST_LIMIT - Math.sqrt(GRAVITY * H_CAP);
/** Water surfaces of neighbouring water cells closer than this (m) are drawn as one even where no water passes between them. */
const JOIN = 0.01;

/** Fastest speed water of depth d may have. */
function speedLimit(d: number): number {
  const c = Math.sqrt(GRAVITY * (d < H_CAP ? d : H_CAP));
  const lim = FAST_LIMIT - c;
  return lim < U_MAX ? lim : U_MAX;
}

/** A slope steeper than this between neighbours (m per cell) is worth re-checking for sliding after erosion. */
const STEEP_STEP = Math.tan((18 * Math.PI) / 180) * CELL;

// Row buffers carrying the fluxes through the faces below the previous row (see updatePass).
const downFlux = new Float32Array(WM);
const downSed = new Float32Array(WM);
const downFoam = new Float32Array(WM);

/**
 * One step of the water. The surface heights (eta) the velocities are worked out from were found
 * at the end of the last step's volume update, so sand that moved since (a brush, a slide) shows
 * in the water one step later.
 */
export function waterStep(W: World, dt: number): void {
  if (W.waterDirty) rebuildRanges(W);
  velocityPass(W, dt);
  updatePass(W, dt);
  drawPass(W, dt);
  nextRanges(W);
}

// ---- Water surface from volume ------------------------------------------------------------------

/**
 * The surface height of water of volume hv (per water-cell area) over four sand heights: it fills
 * the lowest sand cell first, then the two lowest, and so on. With no water: the lowest sand.
 */
function surfaceOf(hv: number, a: number, b: number, c: number, d: number): number {
  const mean = 0.25 * (a + b + c + d);
  let hi = a > b ? a : b;
  if (c > hi) hi = c;
  if (d > hi) hi = d;
  const full = mean + hv;
  if (full >= hi) return full;
  // Sort the four (a small sorting network).
  let t: number;
  if (a > b) { t = a; a = b; b = t; }
  if (c > d) { t = c; c = d; d = t; }
  if (a > c) { t = a; a = c; c = t; }
  if (b > d) { t = b; b = d; d = t; }
  if (b > c) { t = b; b = c; c = t; }
  const v = 4 * hv;
  let e = a + v;
  if (e <= b) return e;
  e = 0.5 * (v + a + b);
  if (e <= c) return e;
  return (v + a + b + c) / 3;
}

/** Surface height of water cell K (at sand cell k, its first corner) holding hv. */
function cellSurface(W: World, K: number, k: number, hv: number): number {
  const g = W.ground;
  if (W.csolid[K] === 0) return surfaceOf(hv, g[k], g[k + 1], g[k + N], g[k + N + 1]);
  const s = W.solid;
  return surfaceOf(hv, s[k] ? BLOCK : g[k], s[k + 1] ? BLOCK : g[k + 1], s[k + N] ? BLOCK : g[k + N], s[k + N + 1] ? BLOCK : g[k + N + 1]);
}

/** Surface heights of the water cells the solver visits. */
function surfaces(W: World): void {
  const hv = W.hv, eta = W.eta;
  for (let J = 0; J < WMZ; J++) {
    const lo = W.rowLo[J], hi = W.rowHi[J];
    if (lo > hi) continue;
    const rowK = J * WM, rowF = 2 * J * N;
    for (let I = lo; I <= hi; I++) eta[rowK + I] = cellSurface(W, rowK + I, rowF + 2 * I, hv[rowK + I]);
  }
}

// ---- 1. Velocities and outflow limits ---------------------------------------------------------

function velocityPass(W: World, dt: number): void {
  const u = W.u, w = W.w, u2 = W.u2, w2 = W.w2, du = W.du, dw = W.dw;
  const hv = W.hv, eta = W.eta, g = W.ground, solid = W.solid, cs = W.csolid;
  const rowLo = W.rowLo, rowHi = W.rowHi;
  const adv = dt / C, gdx = (GRAVITY * dt) / C, inv2g = 1 / (2 * GRAVITY);
  const level = W.level;

  // The open sea at the seaward edge (Flather): the wave comes in, anything above it goes out.
  const edge = W.edgeEta, seaG = W.seaGround;
  const JE = W.edgeRow;
  const depthCap = JE > WM - 1 ? H_CAP : Infinity;
  const last = JE * WM;
  const lastF = (2 * JE + 1) * N;
  for (let I = 0; I < WM; I++) {
    const f = (JE + 1) * WM + I;
    const c = last + I;
    const hc = hv[c], ec = eta[c];
    const etaE = 0.5 * (edge[2 * I] + edge[2 * I + 1]);
    const sg = 0.5 * (seaG[2 * I] + seaG[2 * I + 1]);
    const hOut = level + etaE - sg;
    if ((hOut <= H_DRY && hc <= H_DRY) || cs[c] === 4) { w2[f] = 0; dw[f] = 0; continue; }
    // Out in the sea part the edge is deep: there it counts no deeper than the solver lets water
    // act, so a wave going out leaves without reflecting. (At the low-tide line it works exactly
    // as it always did, so the waves there run up the beach as players know them.)
    const depth = level - sg > 0.05 ? (level - sg < depthCap ? level - sg : depthCap) : 0.05;
    let wn = Math.sqrt(GRAVITY / depth) * (ec - level - 2 * etaE);
    // Outflow carries the water above the sand at the edge.
    const s1 = g[lastF + 2 * I], s2 = g[lastF + 2 * I + 1];
    const dOut = hc > H_DRY ? 0.5 * ((ec > s1 ? ec - s1 : 0) + (ec > s2 ? ec - s2 : 0)) : 0;
    if (wn > 0 && dOut <= H_DRY) wn = 0;
    if (wn < 0 && (hOut <= H_DRY || (s1 < s2 ? s1 : s2) > level + etaE + wn * wn * inv2g)) wn = 0;
    let d = wn > 0 ? dOut : hOut;
    if (d > H_CAP) d = H_CAP;
    const lim = speedLimit(d);
    w2[f] = wn > lim ? lim : wn < -lim ? -lim : wn;
    dw[f] = wn === 0 ? 0 : d;
  }

  for (let J = 0; J <= JE; J++) {
    const lo = rowLo[J], hi = rowHi[J];
    if (lo <= hi) {
      const rowK = J * WM, rowU = J * MP;
      const r0 = 2 * J * N, r1 = r0 + N;
      const damp = 1 + dt * DAMPING;
      const sponge = J > JE - SPONGE_ROWS ? damp + dt * SPONGE_DAMP * (J - (JE - SPONGE_ROWS)) / SPONGE_ROWS : damp;
      // Faces between columns.
      for (let I = lo; I <= hi + 1; I++) {
        const f = rowU + I;
        if (I === 0 || I === WM) { u2[f] = sideFace(W, J, I === 0); continue; }
        const L = rowK + I - 1, R = L + 1;
        const hL = hv[L], hR = hv[R];
        if ((hL <= H_DRY && hR <= H_DRY) || cs[L] === 4 || cs[R] === 4) { u2[f] = 0; du[f] = 0; continue; }
        // The sand on both sides of the face, per sand row.
        const a = 2 * I - 1;
        let s1 = g[r0 + a] > g[r0 + a + 1] ? g[r0 + a] : g[r0 + a + 1];
        let s2 = g[r1 + a] > g[r1 + a + 1] ? g[r1 + a] : g[r1 + a + 1];
        if (cs[L] !== 0 || cs[R] !== 0) {
          if (solid[r0 + a] || solid[r0 + a + 1]) s1 = BLOCK;
          if (solid[r1 + a] || solid[r1 + a + 1]) s2 = BLOCK;
        }
        const sill = s1 < s2 ? s1 : s2;
        const eL = eta[L], eR = eta[R];
        const uo = u[f];
        // Water below the sill on both sides can only pass with enough speed to climb it.
        // (How fast it comes: this face's speed, or the speed through the wet cell's far face if faster.)
        if ((hL <= H_DRY || eL <= sill) && (hR <= H_DRY || eR <= sill)) {
          const vl = hL > H_DRY ? (uo > u[f - 1] ? uo : u[f - 1]) : 0;
          const vr = hR > H_DRY ? (uo < u[f + 1] ? uo : u[f + 1]) : 0;
          const okL = vl > 0 && eL + vl * vl * inv2g > sill;
          const okR = vr < 0 && eR + vr * vr * inv2g > sill;
          if (!okL && !okR) {
            if (vl > 0.6) splash(W, L, vl, hL); else if (vr < -0.6) splash(W, R, vr, hR);
            u2[f] = 0; du[f] = 0; continue;
          }
        }
        const wb = 0.25 * (w[rowK + I - 1] + w[rowK + I] + w[rowK + WM + I - 1] + w[rowK + WM + I]);
        const ddx = uo > 0 ? uo - u[f - 1] : u[f + 1] - uo;
        const ddz = wb > 0 ? (J > 0 ? uo - u[f - MP] : 0) : (J < JE ? u[f + MP] - uo : 0);
        const cfl = ((uo < 0 ? -uo : uo) + (wb < 0 ? -wb : wb)) * adv;
        const ka = cfl > 0.9 ? (0.9 / cfl) * adv : adv;
        let un = uo - ka * (uo * ddx + wb * ddz) - gdx * (eR - eL);
        const pos = un > 0;
        const hu = pos ? hL : hR;
        if (hu <= H_DRY) { u2[f] = 0; du[f] = 0; continue; }
        const e = pos ? eL : eR;
        let d = 0.5 * ((e > s1 ? e - s1 : 0) + (e > s2 ? e - s2 : 0));
        if (d <= H_DRY) {
          // Running up over the sill on its speed alone.
          const top = e + un * un * inv2g - sill;
          if (top <= H_DRY) { u2[f] = 0; du[f] = 0; continue; }
          d = 0.5 * (top < hu ? top : hu);
          if (d <= H_DRY) { u2[f] = 0; du[f] = 0; continue; }
        }
        if (d > H_CAP) d = H_CAP;
        const id = 1 / d;
        un /= sponge + dt * id * (FRICTION * (pos ? un : -un) + FILM_FRICTION * id);
        if (un > SAFE_SPEED || un < -SAFE_SPEED) { const lim = speedLimit(d); un = un > lim ? lim : un < -lim ? -lim : un; }
        u2[f] = un;
        du[f] = d;
      }
      // Faces between this row and the one above (towards land). Row 0's upper face is the closed landward edge.
      if (J > 0) {
        const rU = r0 - N; // the sand row just above the face
        for (let I = lo; I <= hi; I++) {
          const f = rowK + I;
          const U = f - WM;
          const hU = hv[U], hD = hv[f];
          if ((hU <= H_DRY && hD <= H_DRY) || cs[U] === 4 || cs[f] === 4) { w2[f] = 0; dw[f] = 0; continue; }
          const a = 2 * I;
          let s1 = g[rU + a] > g[r0 + a] ? g[rU + a] : g[r0 + a];
          let s2 = g[rU + a + 1] > g[r0 + a + 1] ? g[rU + a + 1] : g[r0 + a + 1];
          if (cs[U] !== 0 || cs[f] !== 0) {
            if (solid[rU + a] || solid[r0 + a]) s1 = BLOCK;
            if (solid[rU + a + 1] || solid[r0 + a + 1]) s2 = BLOCK;
          }
          const sill = s1 < s2 ? s1 : s2;
          const eU = eta[U], eD = eta[f];
          const wo = w[f];
          if ((hU <= H_DRY || eU <= sill) && (hD <= H_DRY || eD <= sill)) {
            const vu = hU > H_DRY ? (wo > w[f - WM] ? wo : w[f - WM]) : 0;
            const vd = hD > H_DRY ? (wo < w[f + WM] ? wo : w[f + WM]) : 0;
            const okU = vu > 0 && eU + vu * vu * inv2g > sill;
            const okD = vd < 0 && eD + vd * vd * inv2g > sill;
            if (!okU && !okD) {
              if (vu > 0.6) splash(W, U, vu, hU); else if (vd < -0.6) splash(W, f, vd, hD);
              w2[f] = 0; dw[f] = 0; continue;
            }
          }
          const ru = rowU - MP + I;
          const ub = 0.25 * (u[ru] + u[ru + 1] + u[ru + MP] + u[ru + MP + 1]);
          const ddz = wo > 0 ? wo - w[f - WM] : w[f + WM] - wo;
          const ddx = ub > 0 ? (I > 0 ? wo - w[f - 1] : 0) : (I < WM - 1 ? w[f + 1] - wo : 0);
          const cfl = ((wo < 0 ? -wo : wo) + (ub < 0 ? -ub : ub)) * adv;
          const ka = cfl > 0.9 ? (0.9 / cfl) * adv : adv;
          let wn = wo - ka * (wo * ddz + ub * ddx) - gdx * (eD - eU);
          const pos = wn > 0;
          const hu = pos ? hU : hD;
          if (hu <= H_DRY) { w2[f] = 0; dw[f] = 0; continue; }
          const e = pos ? eU : eD;
          let d = 0.5 * ((e > s1 ? e - s1 : 0) + (e > s2 ? e - s2 : 0));
          if (d <= H_DRY) {
            const top = e + wn * wn * inv2g - sill;
            if (top <= H_DRY) { w2[f] = 0; dw[f] = 0; continue; }
            d = 0.5 * (top < hu ? top : hu);
            if (d <= H_DRY) { w2[f] = 0; dw[f] = 0; continue; }
          }
          if (d > H_CAP) d = H_CAP;
          const id = 1 / d;
          const back = !pos && J <= BACK_ROWS ? dt * BACK_DAMP * (BACK_ROWS + 1 - J) / BACK_ROWS : 0;
          wn /= damp + back + dt * id * (FRICTION * (pos ? wn : -wn) + FILM_FRICTION * id);
          if (wn > SAFE_SPEED || wn < -SAFE_SPEED) { const lim = speedLimit(d); wn = wn > lim ? lim : wn < -lim ? -lim : wn; }
          w2[f] = wn;
          dw[f] = d;
        }
      }
    }
    // Row J-1 now has all four faces: limit its outflow.
    if (J > 0) scaleRow(W, J - 1, dt);
  }
  scaleRow(W, JE, dt);
  W.u = u2; W.u2 = u;
  W.w = w2; W.w2 = w;
}

/** Scale each cell's outflow so it can't give more water than it has; note silt and foam concentrations. */
function scaleRow(W: World, J: number, dt: number): void {
  const lo = W.rowLo[J], hi = W.rowHi[J];
  if (lo > hi) return;
  const u = W.u2, w = W.w2, du = W.du, dw = W.dw, hv = W.hv, sed = W.sed, foam = W.cfoam;
  const s = W.outScale, conc = W.conc, foamC = W.foamC;
  const k = dt / C;
  const rowK = J * WM, rowU = J * MP;
  for (let I = lo; I <= hi; I++) {
    const c = rowK + I;
    const hc = hv[c];
    foamC[c] = foam[c];
    if (hc <= H_DRY) { s[c] = 1; conc[c] = 0; continue; }
    const fl = rowU + I, fr = fl + 1, fd = c + WM;
    const vl = u[fl], vr = u[fr], vu = w[c], vd = w[fd];
    const out = ((vr > 0 ? vr * du[fr] : 0) - (vl < 0 ? vl * du[fl] : 0) + (vd > 0 ? vd * dw[fd] : 0) - (vu < 0 ? vu * dw[c] : 0)) * k;
    s[c] = out > hc ? hc / out : 1;
    conc[c] = sed[c] / hc;
  }
}

/** Mean of the untouched beach under the two sand cells at the plot's side in water row J. */
function sideBase(W: World, J: number, left: boolean): number {
  const k = 2 * J * N + (left ? 0 : N - 1);
  return 0.5 * (W.base[k] + W.base[k + N]);
}

/** The water level just outside the plot's left side: the sea, or the delta's river where it runs in higher. */
function sideLevel(W: World, J: number): number {
  const r = W.riverL[J];
  return r > W.level ? r : W.level;
}

/**
 * A face at the plot's side. Where the beach outside lies below the sea level, the sea outside
 * pushes water in until the water inside stands at sea level (a direct relaxation without
 * momentum of its own, so it can never overshoot). Water never leaves through the sides: it goes
 * out through the sea edge, as it would on the beach outside.
 */
function sideFace(W: World, J: number, left: boolean): number {
  const K = J * WM + (left ? 0 : WM - 1);
  const lvl = left ? sideLevel(W, J) : W.level;
  const depthOut = lvl - sideBase(W, J, left);
  if (depthOut <= 0.002 || W.csolid[K] === 4) return 0;
  const lack = lvl - W.eta[K];
  if (lack <= 0) return 0;
  const depth = depthOut < H_CAP ? depthOut : H_CAP;
  // The river runs in with its own current; the sea only fills up to its level.
  const river = left && W.riverL[J] > W.level;
  let un = (river ? RIVER_RELAX : SIDE_RELAX) * Math.sqrt(GRAVITY / depth) * lack;
  // Where the sea outside is shallow it can only creep in.
  const cap = river ? RIVER_MAX : depthOut < 0.1 ? SIDE_MAX * depthOut * 10 : SIDE_MAX;
  if (un > cap) un = cap;
  return left ? un : -un;
}

/** Fast water stopped by a face: a splash candidate (the strongest is announced, rate-limited). */
function splash(W: World, K: number, speed: number, depth: number): void {
  const p = Math.min(1, speed * speed * 0.25 * Math.min(1, depth / 0.04 + 0.2));
  if (p > W.splashPower) {
    W.splashPower = p;
    W.splashX = cellX(2 * (K % WM) + 0.5);
    W.splashZ = cellZ(2 * ((K / WM) | 0) + 0.5);
  }
}

// ---- 2. Volumes, silt, foam ---------------------------------------------------------------------
//
// Fluxes are worked out on the way: each cell computes the flux through its right and lower
// faces from the old volumes (the cells to the right and below aren't updated yet), and takes
// the left and upper ones from the cell before it and from the row before (carried in buffers).

/** How fast carried sand spreads between neighbouring water cells in fast water (m²/s over the cell size), the share of that in still water, and the depth both cells need (m). */
const SILT_MIX = 0.03 / C, SILT_MIX_STILL = 0.15, MIX_DEPTH = 0.02;

function updatePass(W: World, dt: number): void {
  const u = W.u, w = W.w, du = W.du, dw = W.dw;
  const hv = W.hv, sed = W.sed, foam = W.cfoam, conc = W.conc, foamC = W.foamC, s = W.outScale;
  const cvx = W.cvx, cvz = W.cvz, g = W.ground, solid = W.solid, cs = W.csolid, eta = W.eta;
  const k = dt / C;
  const level = W.level, table = W.table;
  const foamKeep = 1 - dt / FOAM_LIFE, foamKeepDry = 1 - dt / FOAM_LIFE_DRY;
  const H = W.history;
  const recEdits = H.rec === 2;
  let maxSp2 = 0;
  const wetLo = W.wetLo, wetHi = W.wetHi;
  let prevRow = -2;
  const JE = W.edgeRow;
  for (let J = 0; J <= JE; J++) {
    wetLo[J] = WM; wetHi[J] = -1;
    const lo = W.rowLo[J], hi = W.rowHi[J];
    if (lo > hi) continue;
    // The buffers hold the previous row's lower-face fluxes only where it was worked on.
    if (prevRow !== J - 1) { downFlux.fill(0); downSed.fill(0); downFoam.fill(0); }
    else {
      const plo = W.rowLo[J - 1], phi = W.rowHi[J - 1];
      if (plo > 0) { downFlux.fill(0, 0, plo); downSed.fill(0, 0, plo); downFoam.fill(0, 0, plo); }
      if (phi < WM - 1) { downFlux.fill(0, phi + 1); downSed.fill(0, phi + 1); downFoam.fill(0, phi + 1); }
    }
    prevRow = J;
    const rowK = J * WM, rowU = J * MP, rowF = 2 * J * N;
    const lastRow = J === JE;
    // Flux through the left face of the first cell.
    let FL: number, SL: number, OL: number;
    {
      const v = u[rowU + lo];
      if (v === 0) { FL = 0; SL = 0; OL = 0; }
      else if (lo === 0) {
        const d = sideLevel(W, J) - sideBase(W, J, true);
        FL = v * (d > H_CAP ? H_CAP : d > 0 ? d : 0); SL = 0; OL = 0;
      } else {
        const up = v > 0 ? rowK + lo - 1 : rowK + lo;
        FL = v * du[rowU + lo] * s[up]; SL = FL * conc[up]; OL = FL * foamC[up];
      }
    }
    let wl = WM, wh = -1;
    for (let I = lo; I <= hi; I++) {
      const c = rowK + I;
      const h0 = hv[c];
      // Right face.
      let FR = 0, SR = 0, OR = 0;
      {
        const v = u[rowU + I + 1];
        if (v !== 0) {
          if (I === WM - 1) {
            const d = level - sideBase(W, J, false);
            FR = v * (d > H_CAP ? H_CAP : d > 0 ? d : 0);
          } else {
            const up = v > 0 ? c : c + 1;
            FR = v * du[rowU + I + 1] * s[up]; SR = FR * conc[up]; OR = FR * foamC[up];
          }
        }
      }
      // Lower face (towards the sea).
      let FD = 0, SD = 0, OD = 0;
      {
        const v = w[c + WM];
        if (v !== 0) {
          if (lastRow) {
            FD = v * dw[c + WM];
            if (v > 0) { FD *= s[c]; SD = FD * conc[c]; OD = FD * foamC[c]; W.sandOut += SD * k * 4; }
          } else {
            const up = v > 0 ? c : c + WM;
            FD = v * dw[c + WM] * s[up]; SD = FD * conc[up]; OD = FD * foamC[up];
          }
        }
      }
      // Water stirs as it moves: the sand it carries also spreads into the water beside it (more
      // the faster it runs), so a cloud of silt has soft edges instead of the outline of what was
      // washed away. Only between two cells of standing depth that are both worked on this step.
      if (h0 > MIX_DEPTH) {
        const sp = Math.abs(cvx[c]) + Math.abs(cvz[c]);
        const mix = SILT_MIX * (SILT_MIX_STILL + (sp < 1 ? sp : 1));
        if (I < hi) {
          const hr = hv[c + 1];
          if (hr > MIX_DEPTH) SR += mix * (h0 < hr ? h0 : hr) * (conc[c] - conc[c + 1]);
        }
        if (lastRow) {
          // (out of the last row it mixes into the clear open sea, and is gone)
          const out = mix * h0 * conc[c];
          SD += out; W.sandOut += out * k * 4;
        } else if (I >= W.rowLo[J + 1] && I <= W.rowHi[J + 1]) {
          const hd = hv[c + WM];
          if (hd > MIX_DEPTH) SD += mix * (h0 < hd ? h0 : hd) * (conc[c] - conc[c + WM]);
        }
      }
      const FU = downFlux[I], SU = downSed[I], OU = downFoam[I];
      downFlux[I] = FD; downSed[I] = SD; downFoam[I] = OD;
      const fl = FL, sl = SL, ol = OL;
      FL = FR; SL = SR; OL = OR;
      if (h0 === 0 && fl === 0 && FR === 0 && FU === 0 && FD === 0) {
        if (foam[c] > 0) { const fo = foam[c] * foamKeepDry; foam[c] = fo > 1e-3 ? fo : 0; }
        eta[c] = cellSurface(W, c, rowF + 2 * I, 0);
        continue;
      }
      let hn = h0 + k * (fl - FR + FU - FD);
      if (!(hn > 1e-7)) hn = 0;
      let sn = sed[c] + k * (sl - SR + SU - SD);
      if (!(sn > 0)) sn = 0;
      const foamMass = foamC[c] * h0 + k * (ol - OR + OU - OD);

      // Water can only hold so much sand (more arrives where the flow piles it up against
      // something): the rest drops out at once.
      if (hn > H_DRY && sn > SED_HOLD * hn) {
        dropOut(W, c, rowF + 2 * I, sn - SED_HOLD * hn, recEdits);
        sn = SED_HOLD * hn;
      }
      if (hn > H_DRY) {
        if (I < wl) wl = I;
        wh = I;
        const vx = 0.5 * (u[rowU + I] + u[rowU + I + 1]);
        const vz = 0.5 * (w[c] + w[c + WM]);
        cvx[c] = vx; cvz[c] = vz;
        const sp2 = vx * vx + vz * vz;
        if (sp2 > maxSp2) maxSp2 = sp2;
        let fo = foamMass > 0 ? foamMass / hn : 0;
        // Foam where the water rises fast (wave fronts) and where it runs fast and shallow (breaking).
        if (sp2 > 0.16) {
          const rise = (hn - h0) / dt;
          if (rise > 0.08) fo += FOAM_FRONT * rise * dt;
          // (thin sheets are always "fast for their depth": they only froth as much as they are deep)
          const fr2 = sp2 / (GRAVITY * hn);
          if (fr2 > 1) fo += FOAM_BREAK * (Math.sqrt(fr2) - 1) * dt * (hn < 0.03 ? hn / 0.03 : 1);
        }
        fo *= foamKeep;
        foam[c] = fo > 1 ? 1 : fo;
      } else {
        // The water left (or is a film too thin to move): its sand stays behind, spread over the cell.
        if (sn > 0) { dropOut(W, c, rowF + 2 * I, sn, recEdits); sn = 0; }
        if (hn > 0) {
          if (hn < H_SOAK && hn - h0 < 1e-7 && hn - h0 > -1e-7 && eta[c] >= table) hn = 0;
          else { if (I < wl) wl = I; wh = I; }
        }
        cvx[c] = 0; cvz[c] = 0;
        const fo = (h0 > 0 ? foamC[c] : foam[c]) * foamKeepDry;
        foam[c] = fo > 1e-3 ? fo : 0;
      }
      hv[c] = hn;
      sed[c] = sn;
      eta[c] = cellSurface(W, c, rowF + 2 * I, hn);
    }
    wetLo[J] = wl; wetHi[J] = wh;
  }
  W.maxSpeed = Math.sqrt(maxSp2);
}

// ---- 3. The sand grid's water, and what the water does to the sand ------------------------------

/** Steps the sand work is spread over: each step works on one in WORK_EVERY water rows, for that many steps' time. */
const WORK_EVERY = 4;
let workPhase = 0;

/**
 * Draws water, vx, vz, foam and silt on the sand grid from the water cells, for the rows the solver
 * visits (and once more for rows it stops visiting, to clear them), and lets the water work on
 * each wet sand cell: erosion and settling, soaking, loosening, undercutting faces. That work is
 * done for one in WORK_EVERY water rows each step, over that many steps' time.
 *
 * Within a water cell the surface leans the way it slopes between the water cells that join it
 * (across an open face, or level with it), so it runs on smoothly from cell to cell instead of in
 * 8 cm terraces, and the depth on each sand cell is that surface over the sand.
 */
function drawPass(W: World, dt: number): void {
  const hv = W.hv, eta = W.eta, sed = W.sed, cfoam = W.cfoam, u = W.u, w = W.w, du = W.du, dw = W.dw;
  const h = W.water, foamF = W.foam, vxF = W.vx, vzF = W.vz, siltF = W.silt;
  const g = W.ground, cs = W.csolid, solid = W.solid;
  workPhase = (workPhase + 1) % WORK_EVERY;
  const workDt = dt * WORK_EVERY;
  const JE = W.edgeRow;
  for (let J = 0; J < WMZ; J++) {
    const lo = W.rowLo[J], hi = W.rowHi[J];
    const dlo = W.drawnLo[J], dhi = W.drawnHi[J];
    W.drawnLo[J] = lo; W.drawnHi[J] = hi;
    // Clear what was drawn last time and isn't visited now.
    if (dlo <= dhi) {
      for (let I = dlo; I <= dhi; I++) {
        if (lo <= hi && I >= lo && I <= hi) continue;
        clearCell(W, J, I);
      }
    }
    if (lo > hi) continue;
    const rowK = J * WM, rowU = J * MP;
    const work = (J % WORK_EVERY) === workPhase;
    for (let I = lo; I <= hi; I++) {
      const K = rowK + I;
      const k0 = 2 * (J * N + I);
      const hK = hv[K];
      const fo0 = cfoam[K];
      if (hK <= H_DRY) {
        if (h[k0] !== 0 || h[k0 + 1] !== 0 || h[k0 + N] !== 0 || h[k0 + N + 1] !== 0 || foamF[k0] !== fo0) clearCell(W, J, I);
        continue;
      }
      const e0 = eta[K];
      let sx = 0, sz = 0, n = 0;
      // x: a central difference where both sides join, one-sided where one does.
      let a = false, b = false;
      if (I > 0) { n = K - 1; a = hv[n] > H_DRY && (du[rowU + I] > 0 || Math.abs(eta[n] - e0) < JOIN); }
      if (I < WM - 1) { n = K + 1; b = hv[n] > H_DRY && (du[rowU + I + 1] > 0 || Math.abs(eta[n] - e0) < JOIN); }
      if (a && b) sx = 0.125 * (eta[K + 1] - eta[K - 1]); else if (a) sx = 0.25 * (e0 - eta[K - 1]); else if (b) sx = 0.25 * (eta[K + 1] - e0);
      a = false; b = false;
      if (J > 0) { n = K - WM; a = hv[n] > H_DRY && (dw[K] > 0 || Math.abs(eta[n] - e0) < JOIN); }
      if (J < JE) { n = K + WM; b = hv[n] > H_DRY && (dw[K + WM] > 0 || Math.abs(eta[n] - e0) < JOIN); }
      if (a && b) sz = 0.125 * (eta[K + WM] - eta[K - WM]); else if (a) sz = 0.25 * (e0 - eta[K - WM]); else if (b) sz = 0.25 * (eta[K + WM] - e0);
      // Foam: the same, without asking whether the water joins (foam just spreads).
      const fx = I > 0 && I < WM - 1 ? 0.125 * (cfoam[K + 1] - cfoam[K - 1]) : 0;
      const fz = J > 0 && J < JE ? 0.125 * (cfoam[K + WM] - cfoam[K - WM]) : 0;
      const uL = u[rowU + I], uR = u[rowU + I + 1], wU = w[K], wD = w[K + WM];
      const vx0 = 0.75 * uL + 0.25 * uR, vx1 = 0.25 * uL + 0.75 * uR;
      const vz0 = 0.75 * wU + 0.25 * wD, vz1 = 0.25 * wU + 0.75 * wD;
      const st = (sed[K] / hK) * SILT_VISIBLE;
      const silt = st > 1 ? 1 : st;
      const blocked = cs[K] !== 0;
      // The four sand cells.
      for (let q = 0; q < 4; q++) {
        const ox = q & 1, oz = q >> 1;
        const c = k0 + ox + (oz ? N : 0);
        const ex = ox ? sx : -sx, ez = oz ? sz : -sz;
        const hn = e0 + ex + ez - g[c];
        // Foam lies on the water and on sand just above it, never up a wall or on a tower's top.
        const f = (fo0 + (ox ? fx : -fx) + (oz ? fz : -fz)) * (hn > -FOAM_REACH ? (hn > 0 ? 1 : 1 + hn / FOAM_REACH) : 0);
        foamF[c] = f > 0 ? (f < 1 ? f : 1) : 0;
        if (!(hn > H_DRY) || (blocked && solid[c] !== 0)) {
          if (h[c] !== 0) { h[c] = 0; vxF[c] = 0; vzF[c] = 0; siltF[c] = 0; }
          continue;
        }
        h[c] = hn;
        const vx = ox ? vx1 : vx0, vz = oz ? vz1 : vz0;
        vxF[c] = vx; vzF[c] = vz;
        siltF[c] = silt;
        if (work) sandWork(W, c, K, hn, hK, vx * vx + vz * vz, workDt);
      }
    }
  }
}

/** Foam is drawn on dry sand up to this height (m) over the water's surface (or the lowest sand where it ran off). */
const FOAM_REACH = 0.03;

/** Most sand water carries, as a fraction of its depth (far above what erosion lifts: a safety net). */
const SED_HOLD = 0.3;

/** Sand carried in water cell c (amount per water-cell area) settles at once, spread over its open sand cells (k0 the first). */
function dropOut(W: World, c: number, k0: number, amount: number, rec: boolean): void {
  const cs = W.csolid[c], g = W.ground;
  // (Under a heavy thing all over, it goes under the thing.)
  const add = (amount * 4) / (cs === 4 ? 4 : 4 - cs);
  for (let q = 0; q < 4; q++) {
    const kk = k0 + (q & 1) + (q >> 1) * N;
    if (cs !== 0 && cs !== 4 && W.solid[kk]) continue;
    if (rec) W.history.touch(kk, 2);
    g[kk] += add;
    W.markDirtyCell(kk);
  }
}

/** What water of depth hn and speed² sp2 does in one step of dt to sand cell c under water cell K. */
function sandWork(W: World, c: number, K: number, hn: number, hK: number, sp2: number, dt: number): void {
  const g = W.ground, moist = W.moist, pack = W.pack, sed = W.sed;
  const m = moist[c];
  if (m < 0.999) { const s = SOAK_RATE * dt; moist[c] = m + (1 - m) * (s < 1 ? s : 1); }
  if (W.solid[c] !== 0) return;
  const p = pack[c];
  const gc = g[c];
  const bp = W.bp;
  // Lift sand where the flow is fast, let it settle where it slows.
  let lift = 0;
  const sk = sed[K];
  if (sp2 > UC2 && sk < SILT_MAX * hK) {
    // Baked clay (the delta) holds against the water better still than packed sand.
    const resist = bp.bake ? ERODE_PACK_RESIST + (0.94 - ERODE_PACK_RESIST) * bp.bake : ERODE_PACK_RESIST;
    lift = ERODE_RATE * bp.erode * dt * (sp2 - UC2) * (p < 0.08 && gc > W.base[c] + 0.01 ? ERODE_LOOSE : 1 - resist * p) * W.fade[c];
    if (hn < 0.01) lift *= hn * 100;
    // The delta's river bed is hard clay and gravel: the river runs over it without cutting a
    // canyon (sand put into it washes away as anywhere).
    if (W.riverBed[c] && gc < W.base[c] + 0.005) lift *= RIVER_ARMOUR;
    const avail = gc - W.bed[c];
    if (lift > avail) lift = avail > 0 ? avail : 0;
  }
  let drop = 0;
  if (sk > 0) { drop = sk * SETTLE_SPEED * bp.settle * dt * (hK > 0.005 ? 1 / hK : 200); if (drop > sk * 4) drop = sk * 4; }
  const net = drop - lift;
  if (net !== 0) {
    if (W.history.rec === 2) W.history.touch(c, 2);
    const ng = gc + net;
    g[c] = ng;
    const ns = sk - net * 0.25;
    sed[K] = ns > 0 ? ns : 0;
    if (net > 2e-5 || net < -2e-5) {
      W.markDirtyCell(c);
      const i = c & (N - 1), j = c >> 8;
      if (i > 0 && i < N - 1 && j > 0 && j < NZ - 1) {
        const d1 = ng - g[c - 1], d2 = ng - g[c + 1], d3 = ng - g[c - N], d4 = ng - g[c + N];
        if (d1 > STEEP_STEP || d2 > STEEP_STEP || d3 > STEEP_STEP || d4 > STEEP_STEP ||
          -d1 > STEEP_STEP || -d2 > STEEP_STEP || -d3 > STEEP_STEP || -d4 > STEEP_STEP) W.activate(c);
      }
    }
  }
  // Water loosens packed sand: slowly by soaking, quickly where it flows.
  if (p > 0) { const np = p - (PACK_SOAK_LOSS + PACK_FLOW_LOSS * sp2) * dt * (bp.bake ? 1 - 0.5 * bp.bake : 1); pack[c] = np > 0 ? np : 0; }

  // Water at the foot of a steep face wears it: standing water soaks it, flowing water scours it.
  if (hn > 0.004) {
    const i = c & (N - 1), j = c >> 8;
    if (i > 0 && i < N - 1 && j > 0 && j < NZ - 1) {
      const gg = g[c];
      const lim = gg + FACE_MIN;
      if (g[c - 1] > lim || g[c + 1] > lim || g[c - N] > lim || g[c + N] > lim) {
        const dmg = dt * bp.undercut * (UNDERCUT_SOAK + UNDERCUT_FLOW * sp2);
        const fs = dt * FACE_SOAK * (1 + sp2), fp = dt * FACE_PACK_LOSS * bp.undercut * sp2;
        const undercut = W.undercut;
        if (g[c - 1] > lim) undercutNb(W, c - 1, gg, hn, dmg, undercut, fs, fp);
        if (g[c + 1] > lim) undercutNb(W, c + 1, gg, hn, dmg, undercut, fs, fp);
        if (g[c - N] > lim) undercutNb(W, c - N, gg, hn, dmg, undercut, fs, fp);
        if (g[c + N] > lim) undercutNb(W, c + N, gg, hn, dmg, undercut, fs, fp);
      }
    }
  }
}

/** A water cell no longer visited: nothing of the water stays drawn on its sand cells. */
function clearCell(W: World, J: number, I: number): void {
  const k0 = 2 * J * N + 2 * I;
  const fo = W.cfoam[J * WM + I];
  const g = W.ground;
  const low = Math.min(g[k0], g[k0 + 1], g[k0 + N], g[k0 + N + 1]);
  for (let q = 0; q < 4; q++) {
    const k = k0 + (q & 1) + (q >> 1) * N;
    // (The foam stays on the lowest sand, where the water was, not up a wall in the same cell.)
    const up = g[k] - low;
    W.water[k] = 0; W.vx[k] = 0; W.vz[k] = 0; W.silt[k] = 0; W.foam[k] = up < FOAM_REACH ? fo * (1 - up / FOAM_REACH) : 0;
  }
}

function undercutNb(W: World, nb: number, gc: number, hn: number, dmg: number, undercut: Float32Array, soakK: number, packK: number): void {
  if (W.solid[nb] === 1 || W.fade[nb] === 0) return;
  const step = W.ground[nb] - gc;
  const wet = step < hn ? step : hn;
  const before = undercut[nb];
  const pk = W.pack[nb];
  const after = before + (dmg * wet) / (1 + UNDERCUT_PACK * pk);
  undercut[nb] = after;
  if (after >= 1 && before < 1 && W.collapseCount < W.collapseQueue.length) W.collapseQueue[W.collapseCount++] = nb;
  // The wetted part of the face soaks and loosens, so the whole lump weakens and starts to sag.
  const frac = wet / step;
  const m = W.moist[nb];
  if (m < 0.97) W.moist[nb] = m + (1 - m) * soakK * frac;
  if (pk > 0) { const np = pk - packK * frac; W.pack[nb] = np > 0 ? np : 0; }
}

// ---- Where the solver works -------------------------------------------------------------------

/** Find the wet water cells from scratch (after something outside the solver changed the water). */
export function rebuildRanges(W: World): void {
  const hv = W.hv;
  for (let J = 0; J < WMZ; J++) {
    let lo = WM, hi = -1;
    const row = J * WM;
    for (let I = 0; I < WM; I++) if (hv[row + I] > 0) { if (I < lo) lo = I; hi = I; }
    W.wetLo[J] = lo; W.wetHi[J] = hi;
  }
  W.waterDirty = false;
  nextRanges(W);
  surfaces(W);
}

/**
 * The rows and columns to visit next step: the wet cells of each row and its neighbours, plus
 * two cells (water moves less than a cell per step). Faces that drop out are zeroed, so they
 * hold no stale velocity when the water comes back.
 */
export function nextRanges(W: World): void {
  const wetLo = W.wetLo, wetHi = W.wetHi;
  const u = W.u, u2 = W.u2, w = W.w, w2 = W.w2, du = W.du, dw = W.dw;
  const JE = W.edgeRow;
  for (let J = 0; J < WMZ; J++) {
    let lo = wetLo[J], hi = wetHi[J];
    if (J > 0) { if (wetLo[J - 1] < lo) lo = wetLo[J - 1]; if (wetHi[J - 1] > hi) hi = wetHi[J - 1]; }
    if (J < JE) { if (wetLo[J + 1] < lo) lo = wetLo[J + 1]; if (wetHi[J + 1] > hi) hi = wetHi[J + 1]; }
    // The edge row is the open sea: always visited. Beyond it nothing is.
    if (J === JE) { lo = 0; hi = WM - 1; } else if (J > JE) { lo = WM; hi = -1; }
    // Where the delta's river runs in at the side, its first cells are always visited.
    else if (W.riverL[J] > W.level) { lo = 0; if (hi < 0) hi = 0; }
    if (hi >= lo) { lo = lo - 2 < 0 ? 0 : lo - 2; hi = hi + 2 > WM - 1 ? WM - 1 : hi + 2; } else { lo = WM; hi = -1; }
    const oLo = W.rowLo[J], oHi = W.rowHi[J];
    if (oLo <= oHi) {
      for (let I = oLo; I <= oHi + 1; I++) {
        if (hi >= lo && I >= lo && I <= hi + 1) { I = hi + 1; continue; }
        const f = J * MP + I;
        u[f] = 0; u2[f] = 0; du[f] = 0;
      }
      for (let I = oLo; I <= oHi; I++) {
        if (hi >= lo && I >= lo && I <= hi) { I = hi; continue; }
        const f = J * WM + I;
        w[f] = 0; w2[f] = 0; dw[f] = 0;
      }
    }
    W.rowLo[J] = lo; W.rowHi[J] = hi;
  }
}

/** Stop all motion (the water has come to rest). */
export function freezeWater(W: World): void {
  W.u.fill(0); W.u2.fill(0); W.w.fill(0); W.w2.fill(0);
  W.cvx.fill(0); W.cvz.fill(0);
  // A resting river keeps its flow field, so the water drawn over its bed still reads as running.
  if (!W.river) { W.vx.fill(0); W.vz.fill(0); }
}

/** Count the heavy things' sand cells under each water cell (after the solid mask changed). */
export function rebuildWaterSolid(W: World): void {
  const s = W.solid, cs = W.csolid;
  for (let J = 0; J < WMZ; J++) {
    for (let I = 0; I < WM; I++) {
      const k = 2 * J * N + 2 * I;
      cs[J * WM + I] = s[k] + s[k + 1] + s[k + N] + s[k + N + 1];
    }
  }
}

// ---- The seaward edge of the simulated water ----------------------------------------------------

/** Sand moved further than this (m) from the untouched sea bed brings the simulated water out to it. */
const EDGE_TOUCH = 0.01;
/** Water rows the simulated water reaches beyond the outermost such sand. */
const EDGE_MARGIN = 6;
/** Steps between looks at the sea part for moved sand. */
const EDGE_SCAN = 15;
/** Seconds the edge waits for a wave coming in at it to pass before it moves out anyway. */
const EDGE_WAIT = 3;

/** The edge row the sand under the sea part asks for: beyond the outermost sand players moved there. */
export function wantedEdge(W: World): number {
  const g = W.ground, base = W.base, solid = W.solid;
  for (let j = NZ - 1; j >= N; j--) {
    const row = j * N;
    for (let i = 0; i < N; i++) {
      const d = g[row + i] - base[row + i];
      if (d > EDGE_TOUCH || d < -EDGE_TOUCH || solid[row + i]) return Math.min(WMZ - 1, (j >> 1) + EDGE_MARGIN);
    }
  }
  return WM - 1;
}

/**
 * Every step: now and then look whether players moved sand out under the sea beyond the edge of
 * the simulated water, and if so move the edge out (between waves, so none is cut in half); keep
 * the still water beyond the edge at the sea level over whatever sand is there.
 */
export function edgeStep(W: World, dt: number): void {
  if (--W.edgeScan <= 0) {
    W.edgeScan = EDGE_SCAN;
    const want = wantedEdge(W);
    if (want > W.edgeRow) {
      W.edgeWait += dt * EDGE_SCAN;
      if (W.pulses.length === 0 || W.edgeWait >= EDGE_WAIT) W.setEdgeRow(want);
    } else W.edgeWait = 0;
    stillBeyond(W);
  } else if (!(Math.abs(W.level - W.stripLevel) <= STRIP_STEP)) stillBeyond(W);
}

/** While the tide moves, the still water beyond the edge follows it in steps of this much (m). */
const STRIP_STEP = 0.003;

/** Still water at the sea level beyond the edge of the simulated water (over every sand cell there). */
export function stillBeyond(W: World): void {
  const lvl = W.level;
  if (W.edgeRow >= WMZ - 1) { W.stripLevel = lvl; return; }
  W.stripLevel = lvl;
  const g = W.ground, s = W.solid, h = W.water;
  for (let J = W.edgeRow + 1; J < WMZ; J++) {
    for (let I = 0; I < WM; I++) {
      const K = J * WM + I, k0 = 2 * J * N + 2 * I;
      let sum = 0;
      for (let q = 0; q < 4; q++) {
        const k = k0 + (q & 1) + (q >> 1) * N;
        const d = s[k] ? 0 : lvl - g[k];
        const v = d > 0 ? d : 0;
        h[k] = v; sum += v;
        W.vx[k] = 0; W.vz[k] = 0; W.foam[k] = 0; W.silt[k] = 0;
      }
      W.hv[K] = 0.25 * sum;
      W.sed[K] = 0; W.cfoam[K] = 0; W.cvx[K] = 0; W.cvz[K] = 0;
      W.eta[K] = cellSurface(W, K, k0, W.hv[K]);
    }
  }
}
