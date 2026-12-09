// Keeps the game smooth on any device and at any quality level: when frames get slow the picture is
// drawn with fewer pixels, and with more again when there is room.
//
// Every change is a trial. A step down that did not make frames faster means the drawing is not
// what limits the device (the screen's refresh rate does, or the game's own work), so it is taken
// back and the resolution is left alone for a while. Screens show frames in whole refreshes, so one
// step can pass unseen (21 ms is shown as 33 ms, like 30 ms): a second step is tried before giving
// up. A step up that made frames slow is taken back too, and tried again only much later.

/** Steps of the picture's resolution, times the quality level's pixel ratio. */
export const SCALES = [1, 0.85, 0.72, 0.6, 0.5];
/** Frames slower than this are too slow (under 48 a second); faster than FAST leaves room. */
export const SLOW = 1 / 48, FAST = 1 / 55;

export interface Pacer {
  /** Which of SCALES is in use. */
  readonly at: number;
  readonly scale: number;
  /** The time a frame takes (s), averaged over about half a second. */
  readonly avg: number;
  /** For how long frames have been too slow (s). */
  readonly slowFor: number;
  /** A change is being tried: wait for its verdict before judging the device. */
  readonly trying: boolean;
  /** Lowering the resolution has done what it can (or would not help): the level itself is too much. */
  readonly spent: boolean;
  /** One frame took `real` seconds. True when the scale changed (the caller resizes). */
  tick(real: number): boolean;
  /** Start again from the full resolution, and judge nothing for `grace` seconds (a new level, a new scene). */
  restart(grace: number): void;
  /** Judge nothing for a while (loading, a resize). */
  pause(grace: number): void;
}

/**
 * @param canLower whether the scale at index `at` may still be lowered (the pixel ratio has a floor)
 */
export function createPacer(canLower: (at: number) => boolean = () => true): Pacer {
  let at = 0, avg = 1 / 60, slowFor = 0, fastFor = 0, grace = 4;
  let upWait = 6, downBlock = 0, blockLen = 20;
  let trial: { dir: -1 | 1; before: number; left: number; origin: number; steps: number } | null = null;
  const lower = () => at < SCALES.length - 1 && canLower(at);
  const TRIAL = 3;

  return {
    get at() { return at; },
    get scale() { return SCALES[at]; },
    get avg() { return avg; },
    get slowFor() { return slowFor; },
    get trying() { return trial !== null; },
    get spent() { return at >= 2 || downBlock > 0 || !lower(); },
    restart(g) { at = 0; trial = null; fastFor = 0; slowFor = 0; downBlock = 0; grace = g; },
    pause(g) { grace = Math.max(grace, g); },
    tick(real) {
      if (!(real > 0)) return false;
      real = Math.min(real, 0.25);
      avg += (real - avg) * (1 - Math.exp(-real / 0.5));
      if (grace > 0) { grace -= real; return false; }
      if (avg > SLOW) slowFor += real; else slowFor = Math.max(0, slowFor - real * 0.5);
      if (downBlock > 0) downBlock -= real;

      if (trial) {
        trial.left -= real;
        if (trial.left > 0) return false;
        const t = trial;
        trial = null;
        if (t.dir > 0) {
          if (avg <= SLOW) return false;
          at = t.origin; upWait = Math.min(300, upWait * 2); slowFor = 0;
          return true;
        }
        if (avg <= t.before * 0.93) { slowFor = 0; return false; }
        if (t.steps < 2 && lower()) {
          at++;
          trial = { dir: -1, before: t.before, left: TRIAL, origin: t.origin, steps: 2 };
          return true;
        }
        at = t.origin; downBlock = blockLen; blockLen = Math.min(600, blockLen * 2);
        return true;
      }

      if (avg > SLOW) {
        fastFor = 0;
        if (slowFor > 1.5 && downBlock <= 0 && lower()) {
          trial = { dir: -1, before: avg, left: TRIAL, origin: at, steps: 1 };
          at++;
          return true;
        }
      } else if (avg < FAST && at > 0) {
        fastFor += real;
        if (fastFor > upWait) {
          trial = { dir: 1, before: avg, left: TRIAL, origin: at, steps: 1 };
          at--; fastFor = 0;
          return true;
        }
      } else fastFor = 0;
      return false;
    },
  };
}
