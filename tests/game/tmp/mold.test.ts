import { it } from "vitest";
import { getMoldShape } from "../../../src/sim";
import { MOLDS } from "../../../src/core/catalog";
import { MAX_HEIGHT } from "../../../src/core/constants";
it("m", () => { console.log("MAX", MAX_HEIGHT); for (const m of MOLDS) { const s = getMoldShape(m); let mx = 0; for (const h of s.heights) mx = Math.max(mx, h); console.log(m, s.size.toFixed(2), (s.volume*1000).toFixed(1)+"l", mx.toFixed(2)); } });
