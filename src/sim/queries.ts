// Questions about the beach: heights at a point, where a ray meets the sand, what has been built.
import { CELL, CELL_AREA, CELLS, HALF, MAX_HEIGHT, N, NZ, Z_MAX, Z_MIN, cellX, cellZ, colOf, rowOf } from "../core/constants";
import { beachProfile } from "../core/beachProfile";
import type { LocalMetrics, Metrics } from "../core/contracts";
import type { World } from "./world";

/** Bilinear sample of a cell field at world (x, z), clamped to the plot. */
export function sampleField(W: World, f: Float32Array, x: number, z: number): number {
  let fx = colOf(x) - 0.5, fz = rowOf(z) - 0.5;
  if (!(fx >= 0)) fx = 0; else if (fx > N - 1) fx = N - 1;
  if (!(fz >= 0)) fz = 0; else if (fz > NZ - 1) fz = NZ - 1;
  let i = Math.floor(fx), j = Math.floor(fz);
  if (i > N - 2) i = N - 2;
  if (j > NZ - 2) j = NZ - 2;
  const tx = fx - i, tz = fz - j;
  const k = j * N + i;
  const a = f[k], b = f[k + 1], c = f[k + N], d = f[k + N + 1];
  return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
}

/** Sand height at world (x, z); the untouched beach outside the plot. */
export function groundAtW(W: World, x: number, z: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
  if (x < -HALF || x > HALF || z < Z_MIN || z > Z_MAX) return beachProfile(W.beach, x, z);
  return sampleField(W, W.ground, x, z);
}

export function waterAtW(W: World, x: number, z: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
  if (x < -HALF || x > HALF || z < Z_MIN || z > Z_MAX) {
    // Beside the beach part of the plot the sand is above the sea; beyond it, the sea.
    if (z <= HALF) return 0;
    return Math.max(0, W.level - beachProfile(W.beach, x, z));
  }
  return sampleField(W, W.water, x, z);
}

/**
 * Where a ray first meets the sand. Marches in half-cell steps through the plot (and on over the
 * beach around it), then narrows the crossing down by bisection.
 */
export function raycastW(W: World, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): { x: number; y: number; z: number } | null {
  if (![ox, oy, oz, dx, dy, dz].every(Number.isFinite)) return null;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-9) return null;
  dx /= len; dy /= len; dz /= len;
  const ground = (x: number, z: number) => groundAtW(W, x, z);
  // Inside the sand already: no hit.
  if (oy < ground(ox, oz)) return null;
  // Start where the ray comes below the highest the sand can be, if it starts above.
  let t = 0;
  const top = MAX_HEIGHT + 2.5; // the dunes behind the plot can be higher than the plot's limit
  if (oy > top) {
    if (dy >= 0) return null;
    t = (oy - top) / -dy;
  }
  const maxT = t + 120;
  let prevT = t, prevD = oy + dy * t - ground(ox + dx * t, oz + dz * t);
  if (prevD < 0) return null;
  while (t < maxT) {
    const x = ox + dx * t, z = oz + dz * t, y = oy + dy * t;
    if (y < -5 && dy <= 0) return null;
    const inside = Math.abs(x) <= HALF + 0.5 && z >= Z_MIN - 0.5 && z <= Z_MAX + 0.5;
    // Small steps over the plot; outside, bigger ones while far above the sand.
    const step = inside ? CELL * 0.5 : Math.max(0.05, Math.min(0.5, prevD * 0.5));
    t += step;
    const nx = ox + dx * t, nz = oz + dz * t, ny = oy + dy * t;
    const d = ny - ground(nx, nz);
    if (d <= 0) {
      let a = prevT, b = t;
      for (let it = 0; it < 18; it++) {
        const m = (a + b) * 0.5;
        const dm = oy + dy * m - ground(ox + dx * m, oz + dz * m);
        if (dm > 0) a = m; else b = m;
      }
      const hx = ox + dx * b, hz = oz + dz * b;
      return { x: hx, y: ground(hx, hz), z: hz };
    }
    prevT = t;
    prevD = d;
  }
  return null;
}

/** Changes to the beach thinner than this (m) don't count as built or dug in measure(). */
const MEASURE_MIN = 0.01;

export function measureW(W: World): Metrics {
  const { ground, base, water } = W;
  let built = 0, dug = 0, tallest = 0, ti = N >> 1, tj = N >> 1, moat = 0, wet = 0;
  const lvl = W.level;
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      const d = ground[k] - base[k];
      // A film of silt the waves left, or sand smoothed a few millimetres, is not building or digging.
      if (d > MEASURE_MIN) {
        built += d;
        if (d > tallest) { tallest = d; ti = i; tj = j; }
      } else if (d < -MEASURE_MIN) dug -= d;
      const h = water[k];
      if (h > 0.003) {
        wet++;
        // Water in a dug hole where the untouched beach would be dry: a moat or a pond.
        if (d < -0.02 && base[k] > lvl + 0.01) moat += Math.min(h, -d);
      }
    }
  }
  return {
    built: built * CELL_AREA, dug: dug * CELL_AREA,
    tallest, tallestX: cellX(ti), tallestZ: cellZ(tj),
    moat: moat * CELL_AREA, flooded: wet / CELLS,
  };
}

export function measureAroundW(W: World, x: number, z: number, radius: number): LocalMetrics {
  const out: LocalMetrics = { built: 0, tallest: 0, water: 0 };
  if (!Number.isFinite(x) || !Number.isFinite(z) || !(radius > 0)) return out;
  const ci = colOf(x), cj = rowOf(z), rc = radius / CELL;
  const i0 = Math.max(0, Math.floor(ci - rc)), i1 = Math.min(N - 1, Math.ceil(ci + rc));
  const j0 = Math.max(0, Math.floor(cj - rc)), j1 = Math.min(NZ - 1, Math.ceil(cj + rc));
  const r2 = radius * radius;
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const px = cellX(i) - x, pz = cellZ(j) - z;
      if (px * px + pz * pz > r2) continue;
      const k = j * N + i;
      const d = W.ground[k] - W.base[k];
      if (d > 0) { out.built += d * CELL_AREA; if (d > out.tallest) out.tallest = d; }
      if (W.water[k] > out.water) out.water = W.water[k];
    }
  }
  return out;
}
