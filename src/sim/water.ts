// Water: the shallow-water equations on the sand grid, and what moving water does to the sand.
//
// Depth lives in the cells, velocity on the faces between them (a staggered grid). Each step:
//   1. velocities: carried along by the flow (upwind), pushed by the slope of the water surface,
//      slowed by friction. Water may run up a dry slope as far as its speed carries it.
//      Each cell's outflow is then scaled so no cell can give more water than it has.
//   2. volume fluxes = velocity × upwind depth; depths change by what flows in and out.
//      Carried sand (silt) and foam travel with the same fluxes.
//      Where it flows fast, water lifts soaked sand; where it slows, the sand settles again.
//      Water at the foot of a steep face wears it (see "undercut" in sand.ts).
// The seaward edge is an open boundary that lets waves in and lets reflected water out
// (a Flather condition); the sides behave like the beach going on, open to the sea where the
// beach outside is below the sea level. The solver only visits rows and columns near water,
// and rests completely once the water is still.
import { CELL, N, cellX, cellZ } from "../core/constants";
import type { World } from "./world";
import {
  ERODE_PACK_RESIST, ERODE_RATE, ERODE_SPEED, FACE_MIN, FACE_PACK_LOSS, FACE_SOAK, FILM_FRICTION, FOAM_BREAK, FOAM_FRONT, FOAM_LIFE, FOAM_LIFE_DRY,
  FRICTION, GRAVITY, H_CAP, H_DRY, H_SOAK, PACK_FLOW_LOSS, PACK_SOAK_LOSS, SETTLE_SPEED, SILT_MAX, SILT_VISIBLE,
  SIM_DT, SOAK_RATE, U_MAX, UNDERCUT_FLOW, UNDERCUT_PACK, UNDERCUT_SOAK,
} from "./params";

const NP = N + 1;
/** Side inflow: fraction of the shallow-water speed used to fill up to sea level, and its cap (m/s). */
const SIDE_RELAX = 0.5;
const SIDE_MAX = 0.8;
const UC2 = ERODE_SPEED * ERODE_SPEED;
/**
 * Speed limit by depth: a ripple rides on the flow at speed + sqrt(g × depth), and that sum has to
 * stay under a cell per step for the solver to stay stable. So deep water may flow less fast than
 * thin sheets; FAST_LIMIT is that sum (m/s). Only fast deep flows (a sudden tide jump, a big surge
 * at the sea edge) ever reach it.
 */
const FAST_LIMIT = (0.8 * CELL) / SIM_DT;
/** The last rows before the sea behave like open water going on: sideways sloshing there dies out (per second). */
const SPONGE_ROWS = 10;
const SPONGE_DAMP = 1.5;
/** All moving water loses this share of its speed per second (waves and sloshing die out, and still water can rest). */
const DAMPING = 0.12;

/** Below this speed no depth needs limiting. */
const SAFE_SPEED = FAST_LIMIT - Math.sqrt(GRAVITY * H_CAP);

/** Fastest speed water of upwind depth hu may have. */
function speedLimit(hu: number): number {
  const c = Math.sqrt(GRAVITY * (hu < H_CAP ? hu : H_CAP));
  const lim = FAST_LIMIT - c;
  return lim < U_MAX ? lim : U_MAX;
}

/** Depth a face carries for water of depth hu (deep water carries as if H_CAP deep). */
function fluxDepth(hu: number, _v: number): number {
  return hu < H_CAP ? hu : H_CAP;
}
/** A slope steeper than this between neighbours (m per cell) is worth re-checking for sliding after erosion. */
const STEEP_STEP = Math.tan((18 * Math.PI) / 180) * CELL;

// Row buffers carrying the fluxes through the faces below the previous row (see updatePass).
const downFlux = new Float32Array(N);
const downSed = new Float32Array(N);
const downFoam = new Float32Array(N);

export function waterStep(W: World, dt: number): void {
  if (W.waterDirty) rebuildRanges(W);
  velocityPass(W, dt);
  updatePass(W, dt);
  nextRanges(W);
}

// ---- 1. Velocities and outflow limits ---------------------------------------------------------

function velocityPass(W: World, dt: number): void {
  const u = W.u, w = W.w, u2 = W.u2, w2 = W.w2;
  const h = W.water, g = W.ground, solid = W.solid, ih = W.invH;
  const rowLo = W.rowLo, rowHi = W.rowHi;
  const adv = dt / CELL, gdx = (GRAVITY * dt) / CELL, inv2g = 1 / (2 * GRAVITY);
  const level = W.level;

  // The open sea at the seaward edge (Flather): the wave comes in, anything above it goes out.
  const edge = W.edgeEta, seaG = W.seaGround;
  const last = (N - 1) * N;
  for (let i = 0; i < N; i++) {
    const f = N * N + i;
    const c = last + i;
    const hc = h[c], ec = g[c] + hc;
    const eta = edge[i];
    const hOut = level + eta - seaG[i];
    if ((hOut <= H_DRY && hc <= H_DRY) || solid[c] === 1) { w2[f] = 0; continue; }
    const depth = level - seaG[i] > 0.05 ? level - seaG[i] : 0.05;
    let wn = Math.sqrt(GRAVITY / depth) * (ec - level - 2 * eta);
    if (wn > 0 && hc <= H_DRY) wn = 0;
    if (wn < 0 && (hOut <= H_DRY || g[c] > level + eta + wn * wn * inv2g)) wn = 0;
    const lim = speedLimit(wn > 0 ? hc : hOut);
    w2[f] = wn > lim ? lim : wn < -lim ? -lim : wn;
  }

  for (let j = 0; j < N; j++) {
    const lo = rowLo[j], hi = rowHi[j];
    if (lo <= hi) {
      const rowC = j * N, rowU = j * NP;
      // 1 / depth for this row (the friction below needs it twice per cell).
      for (let i = lo; i <= hi; i++) { const hc = h[rowC + i]; ih[rowC + i] = hc > H_DRY ? 1 / hc : 0; }
      const damp = 1 + dt * DAMPING;
      const sponge = j >= N - SPONGE_ROWS ? damp + dt * SPONGE_DAMP * (j - (N - SPONGE_ROWS) + 1) / SPONGE_ROWS : damp;
      // Faces between columns.
      for (let i = lo; i <= hi + 1; i++) {
        const f = rowU + i;
        if (i === 0 || i === N) { u2[f] = sideFace(W, j, i === 0, u[f], dt); continue; }
        const L = rowC + i - 1, R = L + 1;
        const hL = h[L], hR = h[R];
        if ((hL <= H_DRY && hR <= H_DRY) || solid[L] === 1 || solid[R] === 1) { u2[f] = 0; continue; }
        const eL = g[L] + hL, eR = g[R] + hR;
        const uo = u[f];
        // A dry neighbour higher than the water can only be reached with enough speed to climb it.
        // (How fast it comes: this face's speed, or the speed through the wet cell's far face if faster.)
        if (hL <= H_DRY) {
          const v = uo < u[f + 1] ? uo : u[f + 1];
          if (g[L] > eR + (v < 0 ? v * v * inv2g : 0)) { if (v < -0.6) splash(W, R, v, hR); u2[f] = 0; continue; }
        }
        if (hR <= H_DRY) {
          const v = uo > u[f - 1] ? uo : u[f - 1];
          if (g[R] > eL + (v > 0 ? v * v * inv2g : 0)) { if (v > 0.6) splash(W, L, v, hL); u2[f] = 0; continue; }
        }
        const wb = 0.25 * (w[rowC + i - 1] + w[rowC + i] + w[rowC + N + i - 1] + w[rowC + N + i]);
        const ddx = uo > 0 ? uo - u[f - 1] : u[f + 1] - uo;
        const ddz = wb > 0 ? (j > 0 ? uo - u[f - NP] : 0) : (j < N - 1 ? u[f + NP] - uo : 0);
        const cfl = ((uo < 0 ? -uo : uo) + (wb < 0 ? -wb : wb)) * adv;
        const ka = cfl > 0.9 ? (0.9 / cfl) * adv : adv;
        let un = uo - ka * (uo * ddx + wb * ddz) - gdx * (eR - eL);
        const hu = un > 0 ? hL : hR;
        if (hu <= H_DRY) { u2[f] = 0; continue; }
        const iu = ih[un > 0 ? L : R];
        un /= sponge + dt * iu * (FRICTION * (un < 0 ? -un : un) + FILM_FRICTION * iu);
        if (un > SAFE_SPEED || un < -SAFE_SPEED) { const lim = speedLimit(hu); un = un > lim ? lim : un < -lim ? -lim : un; }
        u2[f] = un;
      }
      // Faces between this row and the one above (towards land). Row 0's upper face is the closed landward edge.
      if (j > 0) {
        for (let i = lo; i <= hi; i++) {
          const f = rowC + i;
          const U = f - N;
          const hU = h[U], hD = h[f];
          if ((hU <= H_DRY && hD <= H_DRY) || solid[U] === 1 || solid[f] === 1) { w2[f] = 0; continue; }
          const eU = g[U] + hU, eD = g[f] + hD;
          const wo = w[f];
          if (hU <= H_DRY) {
            const v = wo < w[f + N] ? wo : w[f + N];
            if (g[U] > eD + (v < 0 ? v * v * inv2g : 0)) { if (v < -0.6) splash(W, f, v, hD); w2[f] = 0; continue; }
          }
          if (hD <= H_DRY) {
            const v = wo > w[f - N] ? wo : w[f - N];
            if (g[f] > eU + (v > 0 ? v * v * inv2g : 0)) { if (v > 0.6) splash(W, U, v, hU); w2[f] = 0; continue; }
          }
          const ru = rowU - NP + i;
          const ub = 0.25 * (u[ru] + u[ru + 1] + u[ru + NP] + u[ru + NP + 1]);
          const ddz = wo > 0 ? wo - w[f - N] : w[f + N] - wo;
          const ddx = ub > 0 ? (i > 0 ? wo - w[f - 1] : 0) : (i < N - 1 ? w[f + 1] - wo : 0);
          const cfl = ((wo < 0 ? -wo : wo) + (ub < 0 ? -ub : ub)) * adv;
          const ka = cfl > 0.9 ? (0.9 / cfl) * adv : adv;
          let wn = wo - ka * (wo * ddz + ub * ddx) - gdx * (eD - eU);
          const hu = wn > 0 ? hU : hD;
          if (hu <= H_DRY) { w2[f] = 0; continue; }
          const iu = ih[wn > 0 ? U : f];
          wn /= damp + dt * iu * (FRICTION * (wn < 0 ? -wn : wn) + FILM_FRICTION * iu);
          if (wn > SAFE_SPEED || wn < -SAFE_SPEED) { const lim = speedLimit(hu); wn = wn > lim ? lim : wn < -lim ? -lim : wn; }
          w2[f] = wn;
        }
      }
    }
    // Row j-1 now has all four faces: limit its outflow.
    if (j > 0) scaleRow(W, j - 1, dt);
  }
  scaleRow(W, N - 1, dt);
  W.u = u2; W.u2 = u;
  W.w = w2; W.w2 = w;
}

/** Scale each cell's outflow so it can't give more water than it has; note silt and foam concentrations. */
function scaleRow(W: World, j: number, dt: number): void {
  const lo = W.rowLo[j], hi = W.rowHi[j];
  if (lo > hi) return;
  const u = W.u2, w = W.w2, h = W.water, sed = W.sed, foam = W.foam;
  const s = W.outScale, conc = W.conc, foamC = W.foamC;
  const k = dt / CELL;
  const rowC = j * N, rowU = j * NP;
  for (let i = lo; i <= hi; i++) {
    const c = rowC + i;
    const hc = h[c];
    foamC[c] = foam[c];
    if (hc <= H_DRY) { s[c] = 1; conc[c] = 0; continue; }
    const fl = u[rowU + i], fr = u[rowU + i + 1], fu = w[c], fd = w[c + N];
    const out = ((fr > 0 ? fr : 0) - (fl < 0 ? fl : 0) + (fd > 0 ? fd : 0) - (fu < 0 ? fu : 0)) * fluxDepth(hc, 0) * k;
    s[c] = out > hc ? hc / out : 1;
    conc[c] = sed[c] * W.invH[c];
  }
}

/**
 * A face at the plot's side. Where the beach outside lies below the sea level, the sea outside
 * pushes water in until the water inside stands at sea level (a direct relaxation without
 * momentum of its own, so it can never overshoot). Water never leaves through the sides: it goes
 * out through the sea edge, as it would on the beach outside.
 */
function sideFace(W: World, j: number, left: boolean, _uo: number, _dt: number): number {
  const c = j * N + (left ? 0 : N - 1);
  const depthOut = W.level - W.base[c];
  if (depthOut <= 0.002 || W.solid[c]) return 0;
  const lack = W.level - (W.ground[c] + W.water[c]);
  if (lack <= 0) return 0;
  const depth = depthOut < H_CAP ? depthOut : H_CAP;
  let un = SIDE_RELAX * Math.sqrt(GRAVITY / depth) * lack;
  // Where the sea outside is shallow it can only creep in.
  const cap = depthOut < 0.1 ? SIDE_MAX * depthOut * 10 : SIDE_MAX;
  if (un > cap) un = cap;
  return left ? un : -un;
}

/** Fast water stopped by a face: a splash candidate (the strongest is announced, rate-limited). */
function splash(W: World, c: number, speed: number, depth: number): void {
  const p = Math.min(1, speed * speed * 0.25 * Math.min(1, depth / 0.04 + 0.2));
  if (p > W.splashPower) {
    W.splashPower = p;
    W.splashX = cellX(c & (N - 1));
    W.splashZ = cellZ(c >> 8);
  }
}

// ---- 2. Depths, silt, foam, erosion ------------------------------------------------------------
//
// Fluxes are worked out on the way: each cell computes the flux through its right and lower
// faces from the old depths (the cells to the right and below aren't updated yet), and takes
// the left and upper ones from the cell before it and from the row before (carried in buffers).

function updatePass(W: World, dt: number): void {
  const u = W.u, w = W.w;
  const h = W.water, g = W.ground, bed = W.bed, sed = W.sed, foam = W.foam, conc = W.conc, foamC = W.foamC, s = W.outScale;
  const vx = W.vx, vz = W.vz, silt = W.silt, moist = W.moist, pack = W.pack, fade = W.fade, solid = W.solid;
  const undercut = W.undercut, base = W.base;
  const k = dt / CELL;
  const bp = W.bp;
  const level = W.level, table = W.table;
  const erodeK = ERODE_RATE * bp.erode * dt;
  const settleK = SETTLE_SPEED * bp.settle * dt;
  const soak = Math.min(1, SOAK_RATE * dt);
  const packLoss = PACK_SOAK_LOSS * dt, packFlow = PACK_FLOW_LOSS * dt;
  const foamKeep = 1 - dt / FOAM_LIFE, foamKeepDry = 1 - dt / FOAM_LIFE_DRY;
  const cutSoak = dt * bp.undercut * UNDERCUT_SOAK, cutFlow = dt * bp.undercut * UNDERCUT_FLOW;
  const faceSoak = dt * FACE_SOAK, facePack = dt * FACE_PACK_LOSS * bp.undercut;
  const H = W.history;
  const recEdits = H.rec === 2;
  let maxSp2 = 0;
  const wetLo = W.wetLo, wetHi = W.wetHi;
  const edge = W.edgeEta, seaG = W.seaGround;
  let prevRow = -2;
  for (let j = 0; j < N; j++) {
    wetLo[j] = N; wetHi[j] = -1;
    const lo = W.rowLo[j], hi = W.rowHi[j];
    if (lo > hi) continue;
    // The buffers hold the previous row's lower-face fluxes only where it was worked on.
    if (prevRow !== j - 1) { downFlux.fill(0); downSed.fill(0); downFoam.fill(0); }
    else {
      const plo = W.rowLo[j - 1], phi = W.rowHi[j - 1];
      if (plo > 0) { downFlux.fill(0, 0, plo); downSed.fill(0, 0, plo); downFoam.fill(0, 0, plo); }
      if (phi < N - 1) { downFlux.fill(0, phi + 1); downSed.fill(0, phi + 1); downFoam.fill(0, phi + 1); }
    }
    prevRow = j;
    const rowC = j * N, rowU = j * NP;
    const lastRow = j === N - 1;
    // Flux through the left face of the first cell.
    let FL: number, SL: number, OL: number;
    {
      const v = u[rowU + lo];
      if (v === 0) { FL = 0; SL = 0; OL = 0; }
      else if (lo === 0) {
        const d = level - base[rowC];
        FL = v * fluxDepth(d > 0 ? d : 0, v); SL = 0; OL = 0;
      } else {
        const up = v > 0 ? rowC + lo - 1 : rowC + lo;
        const hu = h[up];
        FL = v * fluxDepth(hu, v) * s[up]; SL = FL * conc[up]; OL = FL * foamC[up];
      }
    }
    let wl = N, wh = -1;
    for (let i = lo; i <= hi; i++) {
      const c = rowC + i;
      const h0 = h[c];
      // Right face.
      let FR = 0, SR = 0, OR = 0;
      {
        const v = u[rowU + i + 1];
        if (v !== 0) {
          if (i === N - 1) {
            const d = level - base[c];
            FR = v * fluxDepth(d > 0 ? d : 0, v);
          } else {
            const up = v > 0 ? c : c + 1;
            const hu = h[up];
            FR = v * fluxDepth(hu, v) * s[up]; SR = FR * conc[up]; OR = FR * foamC[up];
          }
        }
      }
      // Lower face (towards the sea).
      let FD = 0, SD = 0, OD = 0;
      {
        const v = w[c + N];
        if (v !== 0) {
          if (lastRow) {
            if (v < 0) { const d = level + edge[i] - seaG[i]; FD = v * fluxDepth(d > 0 ? d : 0, v); }
            else { FD = v * fluxDepth(h0, v) * s[c]; SD = FD * conc[c]; OD = FD * foamC[c]; W.sandOut += SD * k; }
          } else {
            const up = v > 0 ? c : c + N;
            const hu = h[up];
            FD = v * fluxDepth(hu, v) * s[up]; SD = FD * conc[up]; OD = FD * foamC[up];
          }
        }
      }
      const FU = downFlux[i], SU = downSed[i], OU = downFoam[i];
      downFlux[i] = FD; downSed[i] = SD; downFoam[i] = OD;
      const fl = FL, sl = SL, ol = OL;
      FL = FR; SL = SR; OL = OR;
      if (h0 === 0 && fl === 0 && FR === 0 && FU === 0 && FD === 0) {
        if (foam[c] > 0) { const fo = foam[c] * foamKeepDry; foam[c] = fo > 1e-3 ? fo : 0; }
        continue;
      }
      let hn = h0 + k * (fl - FR + FU - FD);
      if (!(hn > 1e-7)) hn = 0;
      let sn = sed[c] + k * (sl - SR + SU - SD);
      if (!(sn > 0)) sn = 0;
      const foamMass = foamC[c] * h0 + k * (ol - OR + OU - OD);

      if (hn > H_DRY) {
        if (i < wl) wl = i;
        wh = i;
        const cvx = 0.5 * (u[rowU + i] + u[rowU + i + 1]);
        const cvz = 0.5 * (w[c] + w[c + N]);
        vx[c] = cvx; vz[c] = cvz;
        const sp2 = cvx * cvx + cvz * cvz;
        if (sp2 > maxSp2) maxSp2 = sp2;
        if (moist[c] < 0.999) moist[c] += (1 - moist[c]) * soak;
        const inv = 1 / hn;
        let fo = foamMass > 0 ? foamMass * inv : 0;

        if (solid[c] === 0) {
          const p = pack[c];
          // Lift sand where the flow is fast, let it settle where it slows.
          let lift = 0;
          if (sp2 > UC2 && sn < SILT_MAX * hn) {
            lift = erodeK * (sp2 - UC2) * (1 - ERODE_PACK_RESIST * p) * fade[c];
            if (hn < 0.01) lift *= hn * 100;
            const avail = g[c] - bed[c];
            if (lift > avail) lift = avail > 0 ? avail : 0;
          }
          let drop = 0;
          if (sn > 0) { drop = sn * settleK * (hn > 0.005 ? inv : 200); if (drop > sn) drop = sn; }
          const net = drop - lift;
          if (net !== 0) {
            if (recEdits) H.touch(c, 2);
            const ng = g[c] + net;
            g[c] = ng;
            sn += lift - drop;
            if (net > 2e-5 || net < -2e-5) {
              W.markDirtyCell(c);
              if (i > 0 && i < N - 1 && j > 0 && j < N - 1) {
                const d1 = ng - g[c - 1], d2 = ng - g[c + 1], d3 = ng - g[c - N], d4 = ng - g[c + N];
                if (d1 > STEEP_STEP || d2 > STEEP_STEP || d3 > STEEP_STEP || d4 > STEEP_STEP ||
                  -d1 > STEEP_STEP || -d2 > STEEP_STEP || -d3 > STEEP_STEP || -d4 > STEEP_STEP) W.activate(c);
              }
            }
          }
          // Water loosens packed sand: slowly by soaking, quickly where it flows.
          if (p > 0) { const np = p - packLoss - packFlow * sp2; pack[c] = np > 0 ? np : 0; }

          // Water at the foot of a steep face wears it: standing water soaks it, flowing water scours it.
          if (hn > 0.004 && i > 0 && i < N - 1 && j > 0 && j < N - 1) {
            const gc = g[c];
            const lim = gc + FACE_MIN;
            const dmg = cutSoak + cutFlow * sp2;
            const fs = faceSoak * (1 + sp2), fp = facePack * sp2;
            if (g[c - 1] > lim) undercutNb(W, c - 1, gc, hn, dmg, undercut, fs, fp);
            if (g[c + 1] > lim) undercutNb(W, c + 1, gc, hn, dmg, undercut, fs, fp);
            if (g[c - N] > lim) undercutNb(W, c - N, gc, hn, dmg, undercut, fs, fp);
            if (g[c + N] > lim) undercutNb(W, c + N, gc, hn, dmg, undercut, fs, fp);
          }
        }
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
        if (sn > 0) { const cs = sn * inv * SILT_VISIBLE; silt[c] = cs > 1 ? 1 : cs; } else silt[c] = 0;
      } else {
        // The water left (or is a film too thin to move): its sand stays behind.
        if (sn > 0) {
          if (recEdits) H.touch(c, 2);
          g[c] += sn;
          sn = 0;
          W.markDirtyCell(c);
        }
        if (hn > 0) {
          if (hn < H_SOAK && hn - h0 < 1e-7 && hn - h0 > -1e-7 && g[c] >= table) hn = 0;
          else { if (i < wl) wl = i; wh = i; }
        }
        vx[c] = 0; vz[c] = 0; silt[c] = 0;
        const fo = (h0 > 0 ? foamC[c] : foam[c]) * foamKeepDry;
        foam[c] = fo > 1e-3 ? fo : 0;
      }
      h[c] = hn;
      sed[c] = sn;
    }
    wetLo[j] = wl; wetHi[j] = wh;
  }
  W.maxSpeed = Math.sqrt(maxSp2);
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

/** Find the wet cells from scratch (after something outside the solver changed the water). */
export function rebuildRanges(W: World): void {
  const h = W.water;
  for (let j = 0; j < N; j++) {
    let lo = N, hi = -1;
    const row = j * N;
    for (let i = 0; i < N; i++) if (h[row + i] > 0) { if (i < lo) lo = i; hi = i; }
    W.wetLo[j] = lo; W.wetHi[j] = hi;
  }
  W.waterDirty = false;
  nextRanges(W);
}

/**
 * The rows and columns to visit next step: the wet cells of each row and its neighbours, plus
 * two cells (water moves less than a cell per step). Faces that drop out are zeroed, so they
 * hold no stale velocity when the water comes back.
 */
export function nextRanges(W: World): void {
  const wetLo = W.wetLo, wetHi = W.wetHi;
  const u = W.u, u2 = W.u2, w = W.w, w2 = W.w2;
  for (let j = 0; j < N; j++) {
    let lo = wetLo[j], hi = wetHi[j];
    if (j > 0) { if (wetLo[j - 1] < lo) lo = wetLo[j - 1]; if (wetHi[j - 1] > hi) hi = wetHi[j - 1]; }
    if (j < N - 1) { if (wetLo[j + 1] < lo) lo = wetLo[j + 1]; if (wetHi[j + 1] > hi) hi = wetHi[j + 1]; }
    if (j >= N - 2) { lo = 0; hi = N - 1; }
    if (hi >= lo) { lo = lo - 2 < 0 ? 0 : lo - 2; hi = hi + 2 > N - 1 ? N - 1 : hi + 2; } else { lo = N; hi = -1; }
    const oLo = W.rowLo[j], oHi = W.rowHi[j];
    if (oLo <= oHi) {
      for (let i = oLo; i <= oHi + 1; i++) {
        if (hi >= lo && i >= lo && i <= hi + 1) { i = hi + 1; continue; }
        const f = j * NP + i;
        u[f] = 0; u2[f] = 0;
      }
      for (let i = oLo; i <= oHi; i++) {
        if (hi >= lo && i >= lo && i <= hi) { i = hi; continue; }
        const f = j * N + i;
        w[f] = 0; w2[f] = 0;
      }
    }
    W.rowLo[j] = lo; W.rowHi[j] = hi;
  }
}

/** Stop all motion (the water has come to rest). */
export function freezeWater(W: World): void {
  W.u.fill(0); W.u2.fill(0); W.w.fill(0); W.w2.fill(0);
  W.vx.fill(0); W.vz.fill(0);
}
