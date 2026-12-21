// How often a picture is drawn (main.ts). Play draws every frame of the screen; on a phone or
// tablet at most about 60 a second (a 120 Hz phone would only spend its battery twice as fast),
// while computers follow their screen. On the title, and while the beach lies still with nobody
// touching it, nothing happens that needs more than 30 pictures a second, behind the pause board
// 20: phones stay cool and batteries full. The battery saver holds everything to 30 at most. The
// game itself still runs every frame.
//
// The screen's refresh rate is learnt from the frames that drew nothing (their pace is the
// screen's, not the drawing's): the middle of the last few, so one late frame and the quick one
// after it count for nothing.

/** Follow the screen: draw every frame. */
export const EVERY_FRAME = Infinity;

/** What decides the pace of the pictures. */
export interface PaceState {
  paused: boolean;
  title: boolean;
  /** Building with the water at rest and nobody touching the game for a while. */
  still: boolean;
  /** The battery saver (settings). */
  saver: boolean;
  /** A phone or tablet (a coarse pointer): play is held to about 60 a second. */
  phone: boolean;
}

/** Pictures a second to aim for: 20, 30, 60 or EVERY_FRAME. */
export function pictureRate(s: PaceState): number {
  if (s.paused) return 20;
  if (s.title || s.still || s.saver) return 30;
  return s.phone ? 60 : EVERY_FRAME;
}

export interface Cadence {
  /** The screen's refresh rate as learnt so far (Hz). */
  readonly hz: number;
  /**
   * One frame of the screen, `ms` after the one before, aiming for `fps` pictures a second
   * (pictureRate). True if this frame should draw a picture.
   */
  tick(ms: number, fps: number): boolean;
}

export function createCadence(): Cadence {
  const gaps: number[] = [];
  let hz = 60, held = 99, skipped = false;
  return {
    get hz() { return hz; },
    tick(ms, fps) {
      if (skipped && ms > 3.5 && ms < 40) {
        gaps.push(ms);
        if (gaps.length > 15) gaps.shift();
        if (gaps.length >= 5) hz = 1000 / [...gaps].sort((a, b) => a - b)[gaps.length >> 1];
      }
      // (At 60 a second, every other frame only on a screen clearly faster than 100 Hz.)
      const every = fps === EVERY_FRAME ? 1 : fps >= 60 ? (hz > 105 ? Math.round(hz / 60) : 1) : Math.max(1, Math.round(hz / fps - 0.15));
      skipped = ++held < every;
      if (!skipped) held = 0;
      return !skipped;
    },
  };
}
