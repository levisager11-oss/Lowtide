// How often a picture is drawn (render/cadence.ts): every frame in play, at most about 60 a second;
// 30 on the title; 20 behind the pause board. It learns the screen's refresh rate as it goes.
import { describe, expect, it } from "vitest";
import { createCadence, type Cadence } from "../../src/render/cadence";

/** Pictures drawn a second, over `seconds` of a screen at `hz` (with `late`: now and then a frame comes late). */
function run(c: Cadence, hz: number, fps: number, seconds: number, late = 0): number {
  let drawn = 0, t = 0, n = 0;
  while (t < seconds * 1000) {
    let ms = 1000 / hz;
    // A late frame, and the quick one after it (the next one still comes at its vsync).
    if (late && n % late === 3) ms *= 1.8;
    else if (late && n % late === 4) ms *= 0.2;
    if (c.tick(ms, fps)) drawn++;
    t += ms; n++;
  }
  return drawn / seconds;
}

describe("the pace of the pictures", () => {
  it("draws every frame in play on a 60 Hz screen, and every other one on the title", () => {
    const c = createCadence();
    expect(run(c, 60, 30, 4)).toBeCloseTo(30, 0);
    expect(run(c, 60, 60, 4)).toBeCloseTo(60, 0);
    expect(run(c, 60, 20, 4)).toBeCloseTo(20, 0);
    expect(c.hz).toBeCloseTo(60, 0);
  });

  it("learns a 120 Hz screen on the title and keeps play at 60", () => {
    const c = createCadence();
    run(c, 120, 30, 2);
    expect(c.hz).toBeCloseTo(120, 0);
    expect(run(c, 120, 30, 4)).toBeCloseTo(30, 0);
    expect(run(c, 120, 60, 4)).toBeCloseTo(60, 0);
  });

  it("leaves a 90 Hz screen drawing every frame in play", () => {
    const c = createCadence();
    run(c, 90, 30, 2);
    expect(run(c, 90, 60, 4)).toBeCloseTo(90, 0);
    expect(run(c, 90, 30, 4)).toBeCloseTo(30, 0);
  });

  it("is not fooled by late frames into thinking a 60 Hz screen is faster", () => {
    const c = createCadence();
    run(c, 60, 30, 20, 5);
    expect(c.hz).toBeLessThan(70);
    expect(run(c, 60, 60, 4)).toBeGreaterThan(55);
  });

  it("draws the very first frame at once", () => {
    expect(createCadence().tick(16, 30)).toBe(true);
  });
});
