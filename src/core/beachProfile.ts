// The untouched shape of each beach, for any point in the world (also far outside the plot).
// The simulation starts from it and the renderer draws the beach around the plot with it, so
// the two always meet without a seam. Frozen: changing it would move every shared castle.
import { HALF, LOW_TIDE, smoothstep } from "./constants";
import { fbm2, noise2 } from "./noise";
import type { BeachId } from "./catalog";

interface Shape {
  /** Height of the dry berm at the plot's landward edge. */
  berm: number;
  /** Height at the plot's seaward edge (below low tide). */
  toe: number;
  /** 0..1: where along the plot (land to sea) the berm ends and the slope to the sea begins. */
  crest: number;
  /** Height of the soft bumps. */
  bumps: number;
  /** Height of the ripple marks near the water. */
  ripples: number;
  /** How quickly the dunes rise behind the plot. */
  dunes: number;
  seed: number;
}

const SHAPES: Record<BeachId, Shape> = {
  dunes: { berm: 0.3, toe: -0.52, crest: 0.56, bumps: 0.035, ripples: 0.006, dunes: 1.0, seed: 11 },
  lagoon: { berm: 0.24, toe: -0.5, crest: 0.48, bumps: 0.02, ripples: 0.008, dunes: 0.5, seed: 23 },
  nordic: { berm: 0.36, toe: -0.56, crest: 0.6, bumps: 0.05, ripples: 0.004, dunes: 0.8, seed: 37 },
  moonlit: { berm: 0.28, toe: -0.5, crest: 0.52, bumps: 0.03, ripples: 0.007, dunes: 0.7, seed: 41 },
  volcanic: { berm: 0.34, toe: -0.54, crest: 0.62, bumps: 0.045, ripples: 0.003, dunes: 1.2, seed: 53 },
  // Fine pink sand on a soft, wide beach: low bumps and long ripple fields.
  coral: { berm: 0.26, toe: -0.5, crest: 0.5, bumps: 0.02, ripples: 0.007, dunes: 0.6, seed: 67 },
  // A flat clay delta: a level plain that a river cuts through on its way to the sea (see riverAt).
  delta: { berm: 0.3, toe: -0.52, crest: 0.58, bumps: 0.018, ripples: 0.004, dunes: 0.9, seed: 79 },
};

/** Height (m) of the untouched beach at world (x, z). */
export function beachProfile(beach: BeachId, x: number, z: number): number {
  const s = SHAPES[beach];
  // 0 at the plot's landward edge, 1 at its seaward edge; continues beyond both.
  const t = (z + HALF) / (2 * HALF);
  let y: number;
  if (t <= s.crest) {
    // The berm: nearly flat, tipping gently towards the sea.
    y = s.berm - 0.05 * smoothstep(-0.2, s.crest, t);
  } else {
    // The foreshore: a smooth slope down to the toe, then on into the sea.
    const u = (t - s.crest) / (1 - s.crest);
    const crestY = s.berm - 0.05;
    y = crestY + (s.toe - crestY) * (u < 1 ? u * u * (1.5 - 0.5 * u) : 1 + (u - 1) * 1.1);
  }
  // Behind the plot the sand climbs into dunes.
  if (t < 0) {
    const back = -t;
    y += s.dunes * (0.9 * smoothstep(0.15, 1.6, back) + 0.5 * smoothstep(0.1, 0.9, back) * fbm2(x * 0.22, z * 0.22, 3, s.seed + 5));
  }
  // Soft bumps everywhere above the water, fading towards the sea.
  const dry = 1 - smoothstep(s.crest, 1, t);
  y += s.bumps * (fbm2(x * 0.55, z * 0.55, 4, s.seed) - 0.5) * 2 * (0.35 + 0.65 * dry);
  // Ripple marks where the last tide went out.
  const wet = smoothstep(s.crest - 0.05, s.crest + 0.2, t) * (1 - smoothstep(0.95, 1.25, t));
  if (wet > 0) {
    // Low and in patches, bending and of changing width: marks in the sand, never a flight of
    // steps (regular ripples as tall as the slope is steep turn the foreshore into terraces, and
    // every wave that runs back leaves a ruled line of foam on each of them).
    const wobble = noise2(x * 0.7, z * 0.4, s.seed + 9) * 9 + noise2(x * 2.3, z * 1.1, s.seed + 10) * 3;
    const patch = smoothstep(0.4, 0.7, noise2(x * 0.45, z * 0.6, s.seed + 13));
    y += s.ripples * 0.35 * wet * patch * Math.sin(z * 26 + wobble + Math.sin(x * 1.7) * 1.5);
  }
  // The delta's river cuts its valley through everything above it.
  if (beach === "delta") {
    const r = riverAt(x, z);
    if (r) y = Math.min(y, r.bed + bankRise(r.d));
  }
  // Never let the far seabed rise back above the water.
  return t > 1 ? Math.min(y, LOW_TIDE - 0.06) : y;
}

// ---- The delta's river -------------------------------------------------------------------------
//
// It comes from far inland on the left, enters the plot through its left side a little behind the
// middle, bends and runs out into the sea across the plot's left part. Its bed falls steadily all
// the way, so its water runs: the simulation lets it in at the plot's side (RIVER_DEPTH deep) and
// the renderer draws it outside the plot. Frozen like the rest: shared castles stand on it.

/** The river's centre line, from inland to the sea (x, z). */
const RIVER_PATH: [number, number][] = [
  [-90, -4.4], [-60, -4.0], [-34, -3.3], [-18, -2.4], [-9, -1.5], [-5.12, -1.0],
  [-3.7, 0.0], [-3.0, 1.5], [-2.75, 3.2], [-2.6, 5.0], [-2.45, 7.5], [-2.2, 14], [-1.8, 30],
];
/** Half width of the river's flat bed (m) and how its banks rise (m per m² away from it). */
const RIVER_BED_HALF = 0.42;
const RIVER_BANK = 0.55;
/** Depth of the river's water over its bed where it enters the plot (m). */
export const RIVER_DEPTH = 0.045;
/** Bed height where the river crosses the plot's left side, and how it falls per metre downstream / rises upstream. */
const RIVER_BED_EDGE = 0.175;
const RIVER_FALL_PLOT = 0.016;
const RIVER_RISE_LAND = 0.0006;

const bankRise = (d: number): number => (d <= RIVER_BED_HALF ? 0 : (d - RIVER_BED_HALF) * (d - RIVER_BED_HALF) * RIVER_BANK);

interface RiverSample { x: number; z: number; s: number }
let samples: RiverSample[] | null = null;
let sEdge = 0;
/** A coarse grid of (distance, along) around the river for fast lookups. */
const GRID = { x0: -70, z0: -10, x1: 4, z1: 30, step: 0.25 };
let grid: Float32Array | null = null;
let gnx = 0, gnz = 0;

function riverSamples(): RiverSample[] {
  if (samples) return samples;
  const out: RiverSample[] = [];
  const P = RIVER_PATH;
  // Catmull-Rom through the points, a sample every few centimetres.
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const n = Math.max(4, Math.ceil(len / 0.08));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({ x: f(p0[0], p1[0], p2[0], p3[0]), z: f(p0[1], p1[1], p2[1], p3[1]), s: 0 });
    }
  }
  out.push({ x: P[P.length - 1][0], z: P[P.length - 1][1], s: 0 });
  for (let i = 1; i < out.length; i++) out[i].s = out[i - 1].s + Math.hypot(out[i].x - out[i - 1].x, out[i].z - out[i - 1].z);
  // Where it crosses the plot's left side.
  for (let i = 1; i < out.length; i++) {
    if (out[i - 1].x < -HALF && out[i].x >= -HALF) {
      const f = (-HALF - out[i - 1].x) / (out[i].x - out[i - 1].x);
      sEdge = out[i - 1].s + f * (out[i].s - out[i - 1].s);
      break;
    }
  }
  samples = out;
  return out;
}

/** Index ranges of the samples between consecutive control points, for a quick first look. */
let spans: { a: number; b: number }[] | null = null;
function riverSpans(): { a: number; b: number }[] {
  if (spans) return spans;
  const S = riverSamples(), P = RIVER_PATH;
  const out: { a: number; b: number }[] = [];
  let k = 0;
  for (let i = 0; i < P.length - 1; i++) {
    const len = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
    const n = Math.max(4, Math.ceil(len / 0.08));
    out.push({ a: k, b: Math.min(S.length - 1, k + n) });
    k += n;
  }
  spans = out;
  return out;
}

/** Distance from (x, z) to the centre line and how far along it the nearest point is (null: far away). */
function nearest(x: number, z: number): { d: number; s: number } | null {
  const S = riverSamples(), P = RIVER_PATH, sp = riverSpans();
  // First the straight lines between the control points: the curve never strays far from them.
  let near = false;
  const want: boolean[] = [];
  for (let i = 0; i < P.length - 1; i++) {
    const ax = P[i][0], az = P[i][1], ex = P[i + 1][0] - ax, ez = P[i + 1][1] - az;
    const l2 = ex * ex + ez * ez;
    let f = l2 > 0 ? ((x - ax) * ex + (z - az) * ez) / l2 : 0;
    f = f < 0 ? 0 : f > 1 ? 1 : f;
    const d = Math.hypot(x - (ax + ex * f), z - (az + ez * f));
    want.push(d < 5);
    if (d < 5) near = true;
  }
  if (!near) return null;
  let best = Infinity, bs = 0;
  for (let q = 0; q < sp.length; q++) {
    if (!want[q] && !want[q - 1] && !want[q + 1]) continue;
    for (let i = sp[q].a; i < sp[q].b && i < S.length - 1; i++) {
    const a = S[i], b = S[i + 1];
    const ex = b.x - a.x, ez = b.z - a.z;
    const l2 = ex * ex + ez * ez;
    let f = l2 > 0 ? ((x - a.x) * ex + (z - a.z) * ez) / l2 : 0;
    f = f < 0 ? 0 : f > 1 ? 1 : f;
    const dx = x - (a.x + ex * f), dz = z - (a.z + ez * f);
    const d2 = dx * dx + dz * dz;
    if (d2 < best) { best = d2; bs = a.s + f * (b.s - a.s); }
    }
  }
  return { d: Math.sqrt(best), s: bs };
}

function riverGrid(): Float32Array {
  if (grid) return grid;
  riverSamples();
  gnx = Math.round((GRID.x1 - GRID.x0) / GRID.step) + 1;
  gnz = Math.round((GRID.z1 - GRID.z0) / GRID.step) + 1;
  const g = new Float32Array(gnx * gnz * 2);
  for (let j = 0; j < gnz; j++) for (let i = 0; i < gnx; i++) {
    const n = nearest(GRID.x0 + i * GRID.step, GRID.z0 + j * GRID.step);
    g[(j * gnx + i) * 2] = n ? n.d : 99;
    g[(j * gnx + i) * 2 + 1] = n ? n.s : 0;
  }
  grid = g;
  return g;
}

/** Height of the river's bed at distance s along it. */
export function riverBed(s: number): number {
  riverSamples();
  const ds = s - sEdge;
  return ds >= 0 ? RIVER_BED_EDGE - RIVER_FALL_PLOT * ds : RIVER_BED_EDGE - RIVER_RISE_LAND * ds;
}

/** Height of the river's water surface at distance s along it. */
export const riverSurface = (s: number): number => riverBed(s) + RIVER_DEPTH;

/**
 * The delta's river at a world point: distance to its centre line, how far along it, and the bed
 * height there. null well away from it (its valley is never wider than a few metres).
 */
export function riverAt(x: number, z: number): { d: number; s: number; bed: number } | null {
  if (x < GRID.x0 || x > GRID.x1 || z < GRID.z0 || z > GRID.z1) return null;
  const g = riverGrid();
  const fx = (x - GRID.x0) / GRID.step, fz = (z - GRID.z0) / GRID.step;
  const i = Math.min(gnx - 2, Math.floor(fx)), j = Math.min(gnz - 2, Math.floor(fz));
  const u = fx - i, v = fz - j;
  const at = (ii: number, jj: number, c: number) => g[(jj * gnx + ii) * 2 + c];
  const d00 = at(i, j, 0), d10 = at(i + 1, j, 0), d01 = at(i, j + 1, 0), d11 = at(i + 1, j + 1, 0);
  const dmin = Math.min(d00, d10, d01, d11);
  if (dmin > 4) return null;
  const d = (d00 * (1 - u) + d10 * u) * (1 - v) + (d01 * (1 - u) + d11 * u) * v;
  // Along-distances of neighbours can jump where two far parts of the line are equally near;
  // the river never comes back near itself, so a plain blend is fine.
  const s = (at(i, j, 1) * (1 - u) + at(i + 1, j, 1) * u) * (1 - v) + (at(i, j + 1, 1) * (1 - u) + at(i + 1, j + 1, 1) * u) * v;
  return { d, s, bed: riverBed(s) };
}

/** The river's centre line as samples (x, z, along), for the renderer. */
export function riverLine(): readonly { x: number; z: number; s: number }[] {
  return riverSamples();
}

/** Distance along the river where it crosses the plot's left side. */
export function riverEdgeS(): number {
  riverSamples();
  return sEdge;
}
