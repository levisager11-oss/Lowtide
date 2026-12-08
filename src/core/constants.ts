// The beach plot: one square grid of sand that everything in Lowtide happens on.
// World space is metres, y up, +z towards the sea, +x along the shore.
// Cell (i, j) is column i (x) and row j (z); arrays are row-major: index = j * N + i.

/** Cells per side of the plot. */
export const N = 256;
/** Side of one cell in metres. */
export const CELL = 0.04;
/** Side of the plot in metres. */
export const SIZE = N * CELL;
export const HALF = SIZE / 2;
/** Area of one cell (m²): sand volume of a cell is its height times this. */
export const CELL_AREA = CELL * CELL;
/** One litre in m³. Sand amounts shown to players are litres. */
export const LITRE = 0.001;

/** Highest the sand surface may ever be (m). */
export const MAX_HEIGHT = 1.8;
/** How far below the untouched beach the hard floor lies (m): nobody digs deeper. */
export const DIG_DEPTH = 0.45;
/** Edits fade to nothing over this many cells at the plot's edge, so the plot joins the beach around it. */
export const EDGE_FADE = 8;
/** Sea level at low tide (m). The untouched beach reaches this near the plot's seaward edge. */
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
