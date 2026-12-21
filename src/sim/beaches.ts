// How the five beaches differ in their sand and their sea (DESIGN section 7).
import type { BeachId } from "../core/catalog";

export interface BeachParams {
  /** Added to every angle of repose (degrees): fine sand holds less steeply, coarse and volcanic more. */
  angleAdd: number;
  /** Added to the damp and packed angles only (degrees). */
  dampAdd: number;
  /** Multiplies how much sand flowing water lifts (fine sand lifts easily, coarse less). */
  erode: number;
  /** Multiplies how fast waves undercut faces. */
  undercut: number;
  /** Multiplies how fast carried sand settles (coarse grains drop quickly). */
  settle: number;
  /** Multiplies how fast sand dries. */
  dry: number;
  /** Wave height per unit power, relative to the standard. */
  waveHeight: number;
  /** How long a wave takes to pass the plot's edge (s). Long waves push water far up the beach. */
  waveDuration: number;
  /** Speed of an incoming wave front far out (m/s), before the bonus for big waves. */
  waveSpeed: number;
  /** Multiplies the background swell's waves. */
  swell: number;
  /**
   * Clay that the sun bakes hard (the delta): packed clay dries below the usual moisture floor
   * (times this floor) and, as it dries, packs harder still and keeps its steep sides when dry.
   * 0: ordinary sand.
   */
  bake?: number;
  /** Multiplies the moisture floor of packed sand (1: the usual floor). */
  floor?: number;
  /** A river runs in through the plot's left side (see riverAt in core/beachProfile.ts). */
  river?: boolean;
}

export const BEACH_PARAMS: Record<BeachId, BeachParams> = {
  // The start: medium everything.
  dunes: { angleAdd: 0, dampAdd: 0, erode: 1, undercut: 1, settle: 1, dry: 1, waveHeight: 1, waveDuration: 2.7, waveSpeed: 4, swell: 1 },
  // Fine white sand that holds less steeply and lifts easily; long, gentle waves.
  lagoon: { angleAdd: -2, dampAdd: -5, erode: 1.2, undercut: 0.95, settle: 0.7, dry: 1.15, waveHeight: 0.8, waveDuration: 4.4, waveSpeed: 3, swell: 0.9 },
  // Coarse dark sand that holds well and drops fast; short, hard, fast waves.
  nordic: { angleAdd: 2, dampAdd: 2, erode: 0.8, undercut: 1.15, settle: 1.5, dry: 0.8, waveHeight: 1.18, waveDuration: 1.9, waveSpeed: 5.5, swell: 1.1 },
  // Calm night water: smaller waves and a quiet swell.
  moonlit: { angleAdd: 0, dampAdd: 0, erode: 0.9, undercut: 0.9, settle: 1, dry: 0.7, waveHeight: 0.85, waveDuration: 3.2, waveSpeed: 3.4, swell: 0.6 },
  // Black volcanic sand: holds the steepest walls.
  volcanic: { angleAdd: 3, dampAdd: 3, erode: 0.9, undercut: 0.9, settle: 1.3, dry: 1.2, waveHeight: 1, waveDuration: 2.5, waveSpeed: 4.2, swell: 1 },
  // Fine pink coral sand: soft and quick to wash, but the gentlest sea of all: low, long, slow waves.
  coral: { angleAdd: -1, dampAdd: -3, erode: 1.15, undercut: 0.85, settle: 0.8, dry: 1.1, waveHeight: 0.72, waveDuration: 4.8, waveSpeed: 2.8, swell: 0.7 },
  // Red clay: sticky when damp, baked hard by the sun, slow to settle out of the water (muddy).
  delta: { angleAdd: 1, dampAdd: 2, erode: 0.75, undercut: 0.85, settle: 0.75, dry: 1.7, waveHeight: 0.95, waveDuration: 2.6, waveSpeed: 4, swell: 0.85, bake: 1, floor: 0.4, river: true },
};
