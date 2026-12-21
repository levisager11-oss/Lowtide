// How often a picture is drawn (render/cadence.ts): every frame in play (on a phone at most about
// 60 a second); 30 on the title, on a still beach and with the battery saver; 20 behind the pause
// board. It learns the screen's refresh rate as it goes.
import { describe, expect, it } from "vitest";
import { createCadence, EVERY_FRAME, pictureRate, type Cadence, type PaceState } from "../../src/render/cadence";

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

  it("follows a computer's fast screen in play", () => {
    const c = createCadence();
    run(c, 144, 30, 2);
    expect(c.hz).toBeCloseTo(144, 0);
    expect(run(c, 144, EVERY_FRAME, 4)).toBeCloseTo(144, 0);
  });
});

describe("what the pictures aim for", () => {
  const at = (o: Partial<PaceState>): number => pictureRate({ paused: false, title: false, still: false, saver: false, phone: true, ...o });

  it("plays at 60 on a phone and at the screen's speed on a computer", () => {
    expect(at({})).toBe(60);
    expect(at({ phone: false })).toBe(EVERY_FRAME);
  });

  it("calms the title and a still beach to 30, and the pause board to 20", () => {
    expect(at({ title: true })).toBe(30);
    expect(at({ still: true })).toBe(30);
    expect(at({ paused: true })).toBe(20);
    expect(at({ title: true, paused: true })).toBe(20);
  });

  it("holds everything to 30 at most with the battery saver, on phones and computers", () => {
    for (const phone of [true, false]) {
      expect(at({ saver: true, phone })).toBe(30);
      expect(at({ saver: true, phone, title: true })).toBe(30);
      expect(at({ saver: true, phone, paused: true })).toBe(20);
    }
    // On a 120 Hz phone that is every fourth frame, in play as on the title.
    const c = createCadence();
    run(c, 120, at({ title: true }), 2);
    expect(run(c, 120, at({ saver: true }), 4)).toBeCloseTo(30, 0);
    expect(run(createCadence(), 60, at({ saver: true, phone: false }), 4)).toBeCloseTo(30, 0);
  });
});
