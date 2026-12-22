// A tap on the beach must not also press the hut piece it brings up under the finger (ui/tapguard.ts).
import { describe, expect, test } from "vitest";
import { tapGuard } from "../../src/ui/tapguard";

describe("tapGuard", () => {
  test("the click of a beach tap does not press the card or button that came up under the finger", () => {
    const g = tapGuard();
    g.down(true); g.up(1000);
    expect(g.drop(1002, true)).toBe(true);
    expect(g.drop(1010, true)).toBe(false); // only that one click
  });
  test("taps on the hut, mouse clicks and keys go through", () => {
    const g = tapGuard();
    g.down(false); g.up(100); expect(g.drop(102, true)).toBe(false);   // a tap on a button of the hut
    expect(g.drop(300, true)).toBe(false);                              // a key on a focused button
    g.down(true); g.up(400); expect(g.drop(402, false)).toBe(false);   // a beach tap that brought nothing up
    g.down(true); g.up(500); expect(g.drop(1200, true)).toBe(false);   // far too late to be that tap's click
    g.down(true); g.up(600); g.down(false); g.up(700); expect(g.drop(702, true)).toBe(false); // a new press on the hut
  });
});
