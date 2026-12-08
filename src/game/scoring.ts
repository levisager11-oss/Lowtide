// The chalkboard: what a tide scores, line by line. Pure, so it can be tested and tuned.
import { LITRE } from "../core/constants";
import type { Metrics, ScoreLine } from "../core/contracts";
import { SCORE } from "./tables";

export interface TideFacts {
  tide: number;
  /** Measured when the bell rang (or the clock ran out). */
  before: Metrics;
  /** Measured when the sea had gone out again. */
  after: Metrics;
  flagStanding: boolean;
  flagDry: boolean;
  /** Decorations put down that are still where they were. */
  thingsKept: number;
  /** 0..1 of the clock that was left when the bell rang. */
  bellLeft: number;
  /** Seconds that were left (for the line's text). */
  bellSeconds: number;
}

export interface TideScore {
  lines: ScoreLine[];
  points: number;
  shells: number;
  /** 0..1 of the castle the sea took. */
  lost: number;
  /** Tallest point after the tide (cm). */
  tallestCm: number;
}

export const multiplierOf = (tide: number): number => 1 + SCORE.tideMult * Math.max(0, tide - 1);

export function scoreTide(f: TideFacts): TideScore {
  const lines: ScoreLine[] = [];
  const litres = Math.max(0, f.after.built / LITRE);
  const tallestCm = Math.max(0, Math.round(f.after.tallest * 100));
  const lost = f.before.built > 1e-6 ? Math.min(1, Math.max(0, 1 - f.after.built / f.before.built)) : 0;

  if (!f.flagStanding) {
    lines.push({ key: "score.flagFell", points: 0 });
    return { lines, points: 0, shells: 0, lost, tallestCm };
  }

  const standing = Math.min(SCORE.standingMax, Math.round(litres * SCORE.perLitre));
  lines.push({ key: "score.standing", vars: { litres: Math.round(litres) }, points: standing });
  lines.push({ key: "score.tallest", vars: { cm: tallestCm }, points: tallestCm * SCORE.perCm });
  if (f.flagDry) lines.push({ key: "score.flagDry", points: SCORE.flagDry });
  if (f.thingsKept > 0) lines.push({ key: "score.things", vars: { n: f.thingsKept }, points: f.thingsKept * SCORE.perThing });
  const moatL = Math.max(0, f.after.moat / LITRE);
  const moat = Math.min(SCORE.moatMax, Math.round(moatL * SCORE.perMoatLitre));
  if (moat > 0) lines.push({ key: "score.moat", vars: { litres: Math.round(moatL) }, points: moat });
  const bell = Math.round(SCORE.bellMax * Math.max(0, Math.min(1, f.bellLeft)));
  if (bell > 0) lines.push({ key: "score.bell", vars: { seconds: Math.round(f.bellSeconds) }, points: bell });

  const sum = lines.reduce((a, l) => a + l.points, 0);
  const mult = multiplierOf(f.tide);
  const extra = Math.round(sum * (mult - 1));
  if (extra > 0) lines.push({ key: "score.multiplier", vars: { x: mult.toFixed(2).replace(/\.?0+$/, ""), tide: f.tide }, points: extra });
  const points = sum + extra;
  let shells = SCORE.shellBase + Math.floor(points / SCORE.shellPer);
  if (f.tide % 5 === 0) shells += SCORE.shellMilestone;
  return { lines, points, shells, lost, tallestCm };
}
