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
  // Never let the far seabed rise back above the water.
  return t > 1 ? Math.min(y, LOW_TIDE - 0.06) : y;
}
