// A phone sends a tap's click after the finger is lifted, at the same spot. A tap on the beach can bring
// up a piece of the hut right there as it lifts (a find's card, or the whole hut when the tap ends photo
// mode); that click must not press what just came up. Fed from the window in ui/index.ts.

export function tapGuard(ms = 500) {
  let beach = false, upT = -Infinity;
  return {
    /** A press began; `onBeach`: a finger or pen, not on a piece of the hut (mouse presses pass false). */
    down(onBeach: boolean): void { beach = onBeach; upT = -Infinity; },
    /** A press ended, at the event's time. */
    up(t: number): void { if (beach) upT = t; beach = false; },
    /** A click at time t, on a piece of the hut or not: true for the beach tap's own click (once). */
    drop(t: number, onHut: boolean): boolean {
      const own = onHut && t - upT < ms;
      upT = -Infinity;
      return own;
    },
  };
}
