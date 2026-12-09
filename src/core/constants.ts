// The beach plot: one grid of sand that everything in Lowtide happens on.
// World space is metres, y up, +z towards the sea, +x along the shore.
// Cell (i, j) is column i (x) and row j (z); arrays are row-major: index = j * N + i.
// The plot is N columns wide and NZ rows long: x runs from -HALF to HALF, z from Z_MIN (= -HALF,
// the landward edge) to Z_MAX (the seaward edge). Its landward N rows are the beach down to the
// low-tide line; the SEA_ROWS beyond reach out under the water, so one can build into the sea.

/** Columns of the plot (along the shore). */
export const N = 256;
/** Rows the plot reaches out beyond the low-tide line, under the water. */
export const SEA_ROWS = 64;
/** Rows of the plot (from the land out into the sea). */
export const NZ = N + SEA_ROWS;
/** Cells of the plot: the length of every per-cell array. */
export const CELLS = N * NZ;
/** Side of one cell in metres. */
export const CELL = 0.04;
/** Width of the plot along the shore in metres (and the length of its beach part). */
export const SIZE = N * CELL;
/** Half the plot's width: x runs from -HALF to HALF. The beach part's seaward end is z = HALF. */
export const HALF = SIZE / 2;
/** Length of the plot from land to sea in metres. */
export const LENGTH = NZ * CELL;
/** The plot's landward edge (z). */
export const Z_MIN = -HALF;
/** The plot's seaward edge (z). */
export const Z_MAX = Z_MIN + LENGTH;
/** The middle of the plot along z, and half its length. */
export const Z_MID = (Z_MIN + Z_MAX) / 2;
export const HALF_Z = LENGTH / 2;
/** Area of one cell (m²): sand volume of a cell is its height times this. */
export const CELL_AREA = CELL * CELL;
/** One litre in m³. Sand amounts shown to players are litres. */
export const LITRE = 0.001;

/** Highest the sand surface may ever be (m). */
export const MAX_HEIGHT = 2.6;
/** How far below the untouched beach the hard floor lies (m): nobody digs deeper. */
export const DIG_DEPTH = 0.9;
/** Edits fade to nothing over this many cells at the plot's edge, so the plot joins the beach around it. */
export const EDGE_FADE = 8;
/** Sea level at low tide (m). The untouched beach reaches this near z = HALF, the end of the plot's beach part. */
export const LOW_TIDE = -0.42;
/** How far beyond the plot's seaward edge incoming waves become visible (m). */
export const WAVE_RUNUP = 14;

export const idx = (i: number, j: number): number => j * N + i;
/** World x of the centre of column i. */
export const cellX = (i: number): number => (i + 0.5) * CELL - HALF;
/** World z of the centre of row j. */
export const cellZ = (j: number): number => (j + 0.5) * CELL - HALF;
/** Column (fractional) of world x; floor() it for the cell. */
export const colOf = (x: number): number => (x + HALF) / CELL;
/** Row (fractional) of world z. */
export const rowOf = (z: number): number => (z + HALF) / CELL;
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * Toy scale. Lowtide is a miniature: everything the player handles (molds, brushes, things, the
 * crab) and the scenery around the plot is TOY times life size measured in the plot's metres, so
 * a bucket tower spans enough cells of sand to keep crisp battlements and a castle fills the
 * plot. Sizes in the catalog and the mold shapes already include it; models built at life size
 * are scaled by it.
 */
export const TOY = 2;
