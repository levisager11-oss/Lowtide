// The beaches differ: lagoon sand holds least steeply, volcanic the steepest; nordic waves are
// fast and hard, lagoon waves long and gentle, moonlit calm.
import { describe, expect, it } from "vitest";
import { BEACHES } from "../../src/core/catalog";
import { BEACH_PARAMS } from "../../src/sim/beaches";
import { cellAt, rig, run } from "./helpers";

/** The angle (degrees) wet packed sand holds on a beach (damp sand stands near-vertical everywhere), at a cell with no random variation. */
function dampPackedAngle(beach: (typeof BEACHES)[number], moist = 0.85, pack = 1): number {
  const r = rig(beach);
  const k = cellAt(0, -3);
  r.W.moist[k] = moist; r.W.pack[k] = pack; r.W.jitter[k] = 1;
  return (Math.atan(r.W.tanRepose(k)) * 180) / Math.PI;
}

describe("beaches", { timeout: 120_000 }, () => {
  it("lagoon sand holds less steeply, nordic better, volcanic the steepest", () => {
    const a = Object.fromEntries(BEACHES.map((b) => [b, dampPackedAngle(b)]));
    expect(a.lagoon).toBeLessThan(a.dunes);
    expect(a.nordic).toBeGreaterThan(a.dunes);
    expect(a.volcanic).toBeGreaterThan(a.nordic);
    expect(a.volcanic).toBeLessThan(90);
    const dry = Object.fromEntries(BEACHES.map((b) => [b, dampPackedAngle(b, 0, 0)]));
    expect(dry.dunes).toBeGreaterThan(30);
    expect(dry.dunes).toBeLessThan(36);
  });

  it("nordic waves arrive fastest and hardest, lagoon waves are long, moonlit is calm", () => {
    const p = BEACH_PARAMS;
    expect(p.nordic.waveSpeed).toBeGreaterThan(p.dunes.waveSpeed);
    expect(p.nordic.waveHeight).toBeGreaterThan(p.dunes.waveHeight);
    expect(p.lagoon.waveDuration).toBeGreaterThan(p.dunes.waveDuration);
    expect(p.lagoon.waveHeight).toBeLessThan(p.dunes.waveHeight);
    expect(p.moonlit.swell).toBeLessThan(p.dunes.swell);
    // And it shows on the sand: a nordic wave reaches the shore sooner than a lagoon wave.
    const arrival = (beach: (typeof BEACHES)[number]) => {
      const r = rig(beach);
      run(r.sim, 1);
      let z = 0;
      for (let t = -5; t < 5; t += 0.01) if (r.sim.groundAt(0, t) < r.sim.sea.level + 0.03) { z = t; break; }
      r.sim.sendWave(1);
      for (let s = 0; s < 60 * 15; s++) { r.sim.step(1 / 60); if (r.sim.waterAt(0, z) > 0.005) return s / 60; }
      return Infinity;
    };
    expect(arrival("nordic")).toBeLessThan(arrival("lagoon"));
  });
});
