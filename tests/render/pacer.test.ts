import { describe, expect, it } from "vitest";
import { createPacer, SCALES } from "../../src/render/pacer";

/**
 * Runs the pacer on a pretend device for `seconds`: `work(scale)` is the time drawing a frame
 * takes at a resolution scale, and the screen shows frames in whole refreshes of `hz`.
 */
function run(work: (scale: number) => number, seconds: number, hz = 60, pacer = createPacer()) {
  let t = 0, changes = 0, lowest = 0;
  const seen: number[] = [];
  while (t < seconds) {
    const frame = Math.max(1, Math.ceil(work(pacer.scale) * hz - 1e-6)) / hz;
    if (pacer.tick(frame)) { changes++; seen.push(pacer.at); }
    lowest = Math.max(lowest, pacer.at);
    t += frame;
  }
  return { pacer, changes, lowest, seen };
}
/** A device whose frame time goes with the number of pixels: `ms` at the full resolution. */
const fill = (ms: number, fixed = 2) => (scale: number) => (fixed + (ms - fixed) * scale * scale) / 1000;

describe("the resolution follows the device", () => {
  it("leaves a fast device at the full resolution", () => {
    const r = run(fill(9), 120);
    expect(r.pacer.at).toBe(0);
    expect(r.changes).toBe(0);
  });

  it("lowers the resolution until a slow device is smooth, and stays there", () => {
    // 30 ms at full resolution: 33 fps. At 0.72 it is under 16.7 ms: 60 fps.
    const r = run(fill(30), 60);
    expect(SCALES[r.pacer.at]).toBeLessThanOrEqual(0.72);
    expect(r.pacer.avg).toBeLessThan(1 / 55);
    // It tries the next step up now and then, finds it slow and comes back: rarely.
    const later = run(fill(30), 600, 60, r.pacer);
    expect(later.pacer.avg).toBeLessThan(1 / 50);
    expect(later.changes).toBeLessThanOrEqual(12);
  });

  it("sees a gain that one step hides behind the screen's refresh", () => {
    // 30 ms and 21 ms are both shown as 33 ms on a 60 Hz screen: the second step shows the gain.
    const r = run(fill(30), 14);
    expect(r.seen.slice(0, 2)).toEqual([1, 2]);
    expect(r.pacer.at).toBe(2);
  });

  it("gives the resolution back when a slow spell is over", () => {
    let heavy = true;
    const p = createPacer();
    run((s) => fill(heavy ? 30 : 9)(s), 30, 60, p);
    expect(p.at).toBeGreaterThan(0);
    heavy = false;
    run((s) => fill(heavy ? 30 : 9)(s), 120, 60, p);
    expect(p.at).toBe(0);
  });

  it("does not blur the picture where drawing is not what is slow", () => {
    // A screen that shows 30 frames a second (a phone saving power), or a slow processor.
    for (const work of [() => 0.008, () => 0.03]) {
      const r = run(work, 600, 30);
      expect(r.pacer.at).toBe(0);
      expect(r.pacer.spent).toBe(true);
      // Mostly at the full resolution: a few short trials in ten minutes.
      expect(r.changes).toBeLessThanOrEqual(16);
    }
  });

  it("stops at the floor it is given", () => {
    // A step may start from any scale above the floor (the caller clamps what it draws to it).
    const p = createPacer((at) => SCALES[at] > 0.8);
    run(fill(200), 60, 60, p);
    expect(p.at).toBe(2);
    expect(p.spent).toBe(true);
  });

  it("starts again from the full resolution and waits before judging", () => {
    const p = createPacer();
    run(fill(60), 30, 60, p);
    expect(p.at).toBeGreaterThan(1);
    p.restart(4);
    expect(p.at).toBe(0);
    let t = 0;
    while (t < 3.5) { expect(p.tick(1 / 20)).toBe(false); t += 1 / 20; }
  });
});
