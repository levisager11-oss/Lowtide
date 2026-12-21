// The ground as it is drawn. Pressing a mold holds every face under what damp packed sand can
// stand (sim/molds.ts): a cell at the foot of a face taller than that stays a step lower, as a
// ring one cell wide round a big tower or under the outer row of its merlons. The sea and the
// sliding sand need that ring; drawn, it would show as a pleated skirt, because a ring of whole
// cells is one cell wide along the grid and two across it. So the picture puts those cells back
// to the height of the sand behind them: the tower is drawn as the mold pressed it.
import { CELLS, N, NZ } from "../core/constants";

/** A packed cell this far (m) above the sand in front of it is the foot ring of a pressed face. */
const RING_LO = 0.44, RING_HI = 0.49;
/** The second ring of a face over 0.8 m stands this far above the first (pressing allows 0.295 m). */
const RING2_LO = 0.22, RING2_HI = 0.28;
/** Neighbours: the four straight ones, then the four diagonal ones (as cell steps along i and j). */
const NB_DI = [1, -1, 0, 0, 1, -1, 1, -1], NB_DJ = [0, 0, 1, -1, 1, 1, -1, -1];

/**
 * The drawn height of cell (i, j): the ground, or for a foot-ring cell the height of the sand
 * behind it (`behind`: the heights to look that up in, the ground itself on the first pass).
 * Straight neighbours decide before diagonal ones, and of several the lowest wins, so the cells
 * beside a merlon stay where they are (they would grow ears).
 * `put`: null for the first ring; for the second ring the heights with the first ring put back
 * (a cell counts when the ring cell in front of it was).
 */
function lifted(g: Float32Array, behind: Float32Array, pack: Float32Array, i: number, j: number, put: Float32Array | null): number {
  const k = j * N + i, v = g[k];
  if (pack[k] < 0.5 || i < 1 || j < 1 || i > N - 2 || j > NZ - 2) return v;
  const lo = put ? RING2_LO : RING_LO, hi = put ? RING2_HI : RING_HI;
  // (Plain loops over the neighbour tables: this runs for every packed cell, several times a frame.)
  for (let n0 = 0; n0 < 8; n0 += 4) {
    let to = put ? -Infinity : Infinity, w = 0;
    for (let n = n0; n < n0 + 4; n++) {
      const di = NB_DI[n], dj = NB_DJ[n];
      const o = dj * N + di;
      const drop = v - g[k - o];
      if (drop <= lo || (put && put[k - o] < g[k - o] + 0.05)) continue;
      let b = pack[k + o] >= 0.5 ? behind[k + o] : v;
      // Across a corner the sand behind is three cells: the lowest of them counts.
      if (di !== 0 && dj !== 0) b = Math.min(b, behind[k + di], behind[k + dj * N]);
      // (The second ring has first-ring cells beside it as well as in front: the highest counts.)
      if (put ? b > to : b < to) to = b;
      const wd = drop >= hi ? 1 : (drop - lo) / (hi - lo);
      if (wd > w) w = wd;
    }
    if (w > 0) return to > v ? v + (to - v) * w : v;
  }
  return v;
}

const bufA = new Float32Array(CELLS), bufB = new Float32Array(CELLS);

/** How far (cells) a change in the ground reaches in the drawn heights. */
export const DRAWN_REACH = 5;

/**
 * Fill `out` with the drawn heights of the cells in the rectangle (inclusive). A cell's drawn
 * height depends on the ground up to DRAWN_REACH cells away: pass the changed cells grown by that.
 */
export function drawnHeights(g: Float32Array, pack: Float32Array, out: Float32Array, i0: number, j0: number, i1: number, j1: number): void {
  // Only a packed cell can be drawn anywhere but where it lies (lifted() leaves every other one as
  // it is, on every pass): copy the ground, and run the passes over the packed cells' box alone.
  // (The sea wetting and shifting the beach changes a wide band of loose sand every frame.)
  let pi0 = N, pi1 = -1, pj0 = NZ, pj1 = -1;
  for (let j = j0; j <= j1; j++) {
    const row = j * N;
    out.set(g.subarray(row + i0, row + i1 + 1), row + i0);
    for (let i = i0; i <= i1; i++) {
      if (pack[row + i] >= 0.5) {
        if (i < pi0) pi0 = i;
        if (i > pi1) pi1 = i;
        if (j < pj0) pj0 = j;
        pj1 = j;
      }
    }
  }
  if (pi1 >= 0) packedHeights(g, pack, out, pi0, pj0, pi1, pj1);
}

/** The passes of drawnHeights over a rectangle (inclusive). */
function packedHeights(g: Float32Array, pack: Float32Array, out: Float32Array, i0: number, j0: number, i1: number, j1: number): void {
  // One pass: every cell of the rectangle grown by n, from `src` (the heights behind) into `dst`.
  const pass = (n: number, src: Float32Array, dst: Float32Array, second: boolean): void => {
    const a0 = Math.max(0, i0 - n), b0 = Math.max(0, j0 - n), a1 = Math.min(N - 1, i1 + n), b1 = Math.min(NZ - 1, j1 + n);
    for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) {
      const k = j * N + i;
      const h = lifted(g, src, pack, i, j, second ? src : null);
      dst[k] = src === g ? h : Math.max(src[k], h);
    }
  };
  // The first ring: the cells whose "behind" is the body itself, then, where the ring is two cells
  // wide (across the grid), the outer ones, whose "behind" is the inner ring cell just put back.
  pass(4, g, bufA, false);
  pass(3, bufA, bufB, false);
  // The second ring of a very tall face, and the first ring again up to it.
  pass(2, bufB, bufA, true);
  pass(1, bufA, bufB, false);
  pass(0, bufB, out, false);
}
