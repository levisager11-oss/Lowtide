// The hut's textures are painted in a worker since 2.0.2 (ui/texpaint.ts), with the paint masks
// that share a field computing it once. They must stay the very pictures 2.0 painted on the main
// thread: these are the checksums of 2.0's pixels. (3.0 repainted the walls' paint, --tex-peel-v and
// its rim, on purpose: it comes off in long narrow strips along the boards, and less of it.)
import { describe, expect, test } from "vitest";
import { paintTextures } from "../../src/ui/texpaint";

const SUMS: Record<string, string> = {
  "--tex-grain": "63efec96", "--tex-peel": "6f041a4c", "--tex-peel-rim": "24295947", "--tex-peel-ink": "b3c42e3",
  "--tex-peel-letters": "ef995a4f", "--tex-peel-heavy": "2b75bdf4", "--tex-peel-heavy-rim": "33352df7", "--tex-peel-v": "32a0e8",
  "--tex-peel-v-rim": "c6b24d3b", "--tex-fade": "fc2fb67e", "--tex-chalk": "b26da8", "--tex-chalkdust": "3266985",
  "--tex-cork": "e36d772b", "--tex-paper": "3b10fc73", "--tex-weave": "489b2b30",
};

function sum(d: Uint8ClampedArray): string {
  let h = 2166136261;
  for (let k = 0; k < d.length; k++) { h ^= d[k]; h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}

describe("the hut's textures", () => {
  test("are the same pixels as ever, every one of them", () => {
    const got = paintTextures();
    expect(got.map((t) => t.name)).toEqual(Object.keys(SUMS));
    for (const t of got) {
      expect(t.data.length).toBe(t.w * t.h * 4);
      expect([t.name, sum(t.data)]).toEqual([t.name, SUMS[t.name]]);
    }
  });
});
