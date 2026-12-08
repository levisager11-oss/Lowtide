// The picks: six showcase castles that come with the game, as recipes that build each one on a
// fresh beach with brushes, molds and things. Their pictures are picks/<id>.jpg.
// The plot is x −5.1..5.1 (along the shore), z −5.1 (land) .. 5.1 (sea); the dry berm is z < 0.5.
import type { BeachId, ThingKind } from "../core/catalog";
import type { Builder } from "./builder";

export interface Pick {
  id: string;
  beach: BeachId;
  /** 0..1 or null for the beach's own light. */
  timeOfDay: number | null;
  build(b: Builder): void;
}

const TAU = Math.PI * 2;

/**
 * Sizes are laid out for toy-scale molds (a bucket tower about 0.64 m across). `u` is the bucket's
 * real size compared with that, so a recipe keeps its proportions if the molds are retuned.
 */
const unit = (b: Builder): number => b.sim.moldInfo("bucket", 1).radius / 0.32;

/** A tower: a square plinth, a bucket on it, and (optionally) a spire or a dome on top. */
function tower(b: Builder, x: number, z: number, s = 1, top: "spire" | "dome" | null = null): void {
  b.mold("square", x, z, 1.05 * s);
  b.mold("bucket", x, z, 0.82 * s);
  if (top) b.mold(top, x, z, (top === "spire" ? 0.62 : 0.6) * s);
}

/** A curtain wall from a to c: a packed bank, then wall blocks along it for battlements. */
function wall(b: Builder, a: [number, number], c: [number, number], u: number, gap = 0): void {
  const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
  const dx = (c[0] - a[0]) / len, dz = (c[1] - a[1]) / len;
  // Leave room for the towers at both ends (and a gate gap in the middle when asked).
  const end = 0.34 * u;
  const pa: [number, number] = [a[0] + dx * end, a[1] + dz * end], pc: [number, number] = [c[0] - dx * end, c[1] - dz * end];
  b.path("wall", [a, c], 0.15 * u, 4);
  b.path("pat", [a, c], 0.17 * u, 1);
  const runs: [[number, number], [number, number]][] = [];
  if (gap > 0) {
    const mid = len / 2, h = gap / 2;
    runs.push([pa, [a[0] + dx * (mid - h), a[1] + dz * (mid - h)]], [[a[0] + dx * (mid + h), a[1] + dz * (mid + h)], pc]);
  } else runs.push([pa, pc]);
  for (const [p, q] of runs) {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const n = Math.max(1, Math.round(l / (0.9 * u)));
    const step = l / n;
    // Blocks centred along the run, each as long as its share.
    const ex = (q[0] - p[0]) / l, ez = (q[1] - p[1]) / l;
    const sc = Math.min(1.25, Math.max(0.6, step / (0.96 * u)));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) * step;
      b.mold("wallblock", p[0] + ex * t, p[1] + ez * t, sc, -Math.atan2(ez, ex));
    }
  }
}

export const PICKS: Pick[] = [
  {
    // A classic keep: four corner towers joined by battlemented walls, a tall keep, a moat all
    // round and a causeway to the gate on the land side, with torches, flowers and a little wood.
    id: "classic_keep", beach: "dunes", timeOfDay: 0.78,
    build(b) {
      const u = unit(b);
      const cx = 0, cz = -2.05;
      const hx = 1.2 * u, hz = 0.95 * u;
      // The moat, and a raised, packed courtyard inside it.
      b.path("trench", b.ring(cx, cz, hx + 1.0 * u, hz + 0.95 * u, 64), 0.2 * u, 3);
      b.dab("pour", cx, cz, 1.55 * u, 1.6);
      b.dab("pat", cx, cz, 1.6 * u, 1.0);
      const c: [number, number][] = [[cx - hx, cz - hz], [cx + hx, cz - hz], [cx + hx, cz + hz], [cx - hx, cz + hz]];
      // The front wall faces the land (and the camera) and has the gate.
      wall(b, c[0], c[1], u, 0.7 * u);
      wall(b, c[1], c[2], u);
      wall(b, c[2], c[3], u);
      wall(b, c[3], c[0], u);
      for (let k = 0; k < 4; k++) tower(b, c[k][0], c[k][1], 1, k >= 2 ? "spire" : null);
      // Gate towers either side of the gate.
      for (const s of [-1, 1]) tower(b, cx + s * 0.5 * u, cz - hz, 0.72);
      b.mold("door", cx, cz - hz - 0.05 * u, 1.3, Math.PI);
      // The keep: a big block, a square tower on it and a spire on top.
      b.mold("keep", cx, cz + 0.1 * u, 1.05);
      b.mold("square", cx, cz + 0.1 * u, 0.82);
      b.mold("spire", cx, cz + 0.1 * u, 0.72);
      b.mold("window", cx - 0.3 * u, cz - 0.42 * u, 0.9, Math.PI);
      b.mold("window", cx + 0.3 * u, cz - 0.42 * u, 0.9, Math.PI);
      // A causeway over the moat to the gate.
      const cw: [number, number][] = [[cx, cz - hz - 0.2 * u], [cx, cz - hz - 1.35 * u]];
      b.path("pour", cw, 0.24 * u, 3);
      b.path("smooth", cw, 0.26 * u, 2);
      b.path("pat", cw, 0.26 * u, 2);
      b.thing("flag", cx, cz + 0.1 * u, 0);
      b.thing("pinwheel", c[2][0], c[2][1], 0);
      b.thing("pinwheel", c[3][0], c[3][1], 1);
      // Torches at the gate and the end of the causeway.
      for (const s of [-1, 1]) {
        b.thing("torch", cx + s * 0.42 * u, cz - hz - 0.45 * u, 1);
        b.thing("torch", cx + s * 0.42 * u, cz - hz - 1.5 * u, 1);
      }
      // A pebble path down to the causeway.
      for (let k = 0; k < 5; k++) b.thing("pebbles", cx + Math.sin(k * 1.7) * 0.15, cz - hz - 1.85 * u - k * 0.4, k % 4, k);
      // Flowers round the outside of the moat (not across the causeway).
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * TAU + 0.12;
        if (Math.abs(a - Math.PI * 1.5) < 0.32) continue;
        b.thing((["thrift", "daisies", "poppies", "sea_lavender"] as ThingKind[])[k % 4], cx + Math.cos(a) * (hx + 1.55 * u), cz + Math.sin(a) * (hz + 1.45 * u), k % 3, a);
      }
      b.thing("little_pine", cx - 3.5, cz - 0.6, 0, 0.7);
      b.thing("little_pine", cx - 3.9, cz + 0.6, 2, 2.1);
      b.thing("shrub", cx + 3.4, cz - 0.9, 0, 1.1);
      b.thing("shrub", cx + 3.8, cz + 0.2, 1, 0.3);
      b.thing("marram", cx - 3.2, cz - 1.9, 0, 0.4);
      b.thing("marram", cx + 3.3, cz - 2.0, 1, 2.2);
      b.thing("marram", cx + 3.6, cz + 1.6, 2, 1.2);
      b.thing("fence", cx - 1.6, cz - hz - 2.1 * u, 0, 0);
      b.thing("fence", cx + 1.6, cz - hz - 2.1 * u, 0, 0);
    },
  },
  {
    // A drip castle on white lagoon sand: a ring of towers dripped into spires round a tall middle,
    // ringed by a drawn line, shells, a sea garden and a parasol.
    id: "spire_garden", beach: "lagoon", timeOfDay: 0.35,
    build(b) {
      const u = unit(b);
      const cx = 0.2, cz = -2.0;
      b.dab("pour", cx, cz, 2.3 * u, 2.2);
      b.dab("water", cx, cz, 2.3 * u, 0.6);
      b.dab("pat", cx, cz, 2.3 * u, 0.8);
      // The middle: a keep with a tall spire.
      b.mold("keep", cx, cz, 1.1);
      b.mold("bucket", cx, cz, 0.95);
      b.mold("spire", cx, cz, 1.0);
      // An inner ring of six towers and an outer ring of eight smaller ones, each with a spire.
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU + 0.26;
        const x = cx + Math.cos(a) * 1.25 * u, z = cz + Math.sin(a) * 1.1 * u;
        b.mold("bucket", x, z, 0.95);
        b.mold("spire", x, z, 0.8);
      }
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU;
        const x = cx + Math.cos(a) * 2.15 * u, z = cz + Math.sin(a) * 1.85 * u;
        b.mold("bucket", x, z, 0.7);
        b.mold("spire", x, z, 0.62);
      }
      // Drips: a golden-angle spray of little spires between them, taller near the middle.
      for (let k = 3; k < 34; k++) {
        const a = k * 2.39996, r = 0.3 * Math.sqrt(k) * u;
        b.dab("drip", cx + Math.cos(a) * r, cz + Math.sin(a) * r * 0.88, 0.08 * u, 3 - k * 0.06);
      }
      b.path("finger", b.ring(cx, cz, 2.7 * u, 2.4 * u, 64), 0.035, 1);
      for (let k = 0; k < 22; k++) {
        const a = (k / 22) * TAU;
        b.thing(k % 3 === 0 ? "cowrie" : "shell_small", cx + Math.cos(a) * 2.95 * u, cz + Math.sin(a) * 2.6 * u, k % 4, a);
      }
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU + 0.2;
        b.thing(k % 2 ? "thrift" : "sea_lavender", cx + Math.cos(a) * 3.4 * u, cz + Math.sin(a) * 2.75 * u, k % 2 ? 0 : 2, a);
      }
      b.thing("flag", cx, cz, 4);
      b.thing("parasol", cx - 4.1, cz - 1.9, 2);
      b.thing("beach_ball", cx - 3.9, cz + 0.6, 1, 0.3);
      b.thing("seaweed", cx + 3.9, cz - 0.4, 2, 2.1);
      b.thing("coral_branch", cx + 3.1, cz + 2.0, 0);
      b.thing("coral_dome", cx + 3.7, cz + 1.5, 1, 0.4);
      b.thing("coral_fan", cx - 3.2, cz + 2.1, 0, 0.2);
      b.thing("shrub", cx + 4.0, cz - 2.0, 1, 0.6);
    },
  },
  {
    // A walled harbour town: a sea wall with towers and a gate, houses behind it, a keep on the
    // hill, and a harbour basin open to the sea with boats, kelp and coral.
    id: "harbour_town", beach: "dunes", timeOfDay: 0.62,
    build(b) {
      const u = unit(b);
      const wz = -0.7;
      const ends = [-3.7, -0.6, 0.6, 3.7];
      b.dab("pour", 0, -2.2, 1.4 * u, 1.2);
      b.dab("pat", 0, -2.2, 1.4 * u, 0.6);
      wall(b, [ends[0], wz], [ends[1], wz], u);
      wall(b, [ends[2], wz], [ends[3], wz], u);
      for (const x of ends) tower(b, x, wz, 0.95, Math.abs(x) > 1 ? "dome" : null);
      // Houses on two terraces behind the wall.
      for (let k = 0; k < 6; k++) {
        const x = -2.75 + k * 1.1, z = -1.75 - (k % 2) * 0.35;
        if (Math.abs(x) < 0.7) continue;
        b.mold(k % 3 === 1 ? "dome" : "square", x, z, 0.9 + (k % 3) * 0.1);
        if (k % 3 !== 1) b.mold("window", x, z + 0.32 * u, 0.8);
      }
      // The keep on its hill, and stairs up from the gate.
      b.mold("keep", 0, -2.55, 1.0);
      b.mold("square", 0, -2.55, 0.8);
      b.mold("spire", 0, -2.55, 0.7);
      b.mold("stairs", 0, -1.5, 1.1, Math.PI / 2);
      // The basin in front of the gate, open to the sea.
      b.path("trench", [[0, wz + 0.4], [0, 1.4], [0, 3.6]], 0.3 * u, 3);
      b.path("level", b.ring(0, 0.8, 1.0, 0.55, 28), 0.26 * u, 2, 1, -0.05);
      b.thing("paper_boat", -0.3, 0.8, 0, 0.4);
      b.thing("paper_boat", 0.35, 1.05, 1, 2.2);
      for (const x of [-2.9, -1.5, 1.5, 2.9]) b.thing("lantern", x, wz + 0.45, 0);
      b.thing("flag", 0, -2.55, 9);
      b.thing("plank", 1.6, 0.6, 0, 0.3);
      b.thing("kelp", -0.5, 1.2, 1, 0.3);
      b.thing("kelp", 0.55, 0.6, 0, 1.9);
      b.thing("coral_fan", 0.2, 1.45, 1, 0.1);
      b.thing("coral_dome", -0.6, 0.45, 0, 0);
      b.thing("torch", -0.55, wz + 0.45, 2);
      b.thing("torch", 0.55, wz + 0.45, 2);
      b.thing("fence", -2.6, 0.35, 0, 0.05);
      b.thing("fence", 2.6, 0.35, 1, -0.05);
      b.thing("beach_ball", 3.4, 0.9, 0, 0);
      for (let k = 0; k < 7; k++) b.thing(k % 2 ? "poppies" : "shrub", -3.3 + k * 1.1, -3.2 + (k % 2) * 0.2, k % 3, k);
    },
  },
  {
    // A pyramid field on black volcanic sand: great pyramids, a causeway lit with torches, a
    // guardian turtle and raked sand.
    id: "pyramid_field", beach: "volcanic", timeOfDay: 0.9,
    build(b) {
      const u = unit(b);
      const spots: [number, number, number][] = [[-1.9, -2.7, 1.6], [0.5, -3.2, 1.6], [2.7, -2.4, 1.35], [-0.6, -1.4, 1.2], [1.6, -1.1, 1.0], [-3.1, -1.2, 1.0]];
      for (const [x, z, s] of spots) b.mold("pyramid", x * u, z, s, 0.35);
      b.path("level", [[-3.6, 0.3], [3.6, 0.3]], 0.3 * u, 2, 1, 0.22);
      b.path("pat", [[-3.6, 0.3], [3.6, 0.3]], 0.3 * u, 2);
      b.path("rake", [[-3.8, -4.0], [3.8, -4.0]], 0.5 * u, 1);
      b.path("rake", [[-3.8, 1.0], [3.8, 1.0]], 0.5 * u, 1);
      b.mold("turtle", 0, 0.25, 1.25, Math.PI);
            for (const [x, z] of [[-3.7, -2.4], [3.6, -3.6], [-0.4, -4.2]] as [number, number][]) b.thing("rock", x, z, 0, x);
      b.thing("obsidian", -1.3, 0.1, 0);
      b.thing("lava_bead", 1.3, 0.15, 0);
      b.thing("flag", -1.9 * u, -2.7, 3);
      for (const x of [-3.0, -1.0, 1.0, 3.0]) b.thing("torch", x, 0.0, 2, 0);
      for (const [x, z] of [[-3.3, -3.4], [3.3, -1.4], [-0.6, -4.0], [2.0, -4.1], [-3.8, -0.2]] as [number, number][]) b.thing("marram", x, z, 1, x * 3);
    },
  },
  {
    // A moonlit fort: a round wall with four towers, a keep, a moat, and lanterns all round.
    id: "lantern_fort", beach: "moonlit", timeOfDay: null,
    build(b) {
      const u = unit(b);
      const cx = 0, cz = -2.0, r = 1.4 * u;
      b.dab("pour", cx, cz, r, 1.2);
      b.dab("pat", cx, cz, r, 0.8);
      b.path("trench", b.ring(cx, cz, r + 0.75 * u, r + 0.7 * u, 64), 0.2 * u, 3);
      b.path("wall", b.ring(cx, cz, r, r, 56), 0.15 * u, 4);
      b.path("pat", b.ring(cx, cz, r, r, 56), 0.17 * u, 1);
      // Battlements round the wall, between the towers.
      for (let k = 0; k < 12; k++) {
        if (k % 3 === 0) continue;
        const a = TAU * (k / 12) + Math.PI / 4;
        b.mold("wallblock", cx + Math.cos(a) * r, cz + Math.sin(a) * r, 0.72, -a - Math.PI / 2);
      }
      for (let k = 0; k < 4; k++) {
        const a = TAU * (k / 4) + Math.PI / 4;
        tower(b, cx + Math.cos(a) * r, cz + Math.sin(a) * r, 1.0, "spire");
      }
      b.mold("keep", cx, cz, 1.0);
      b.mold("dome", cx, cz, 0.85);
      b.mold("door", cx, cz - r, 1.2, Math.PI);
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * TAU;
        if (Math.abs(a - Math.PI * 1.5) < 0.2) continue;
        b.thing("lantern", cx + Math.cos(a) * (r + 1.2 * u), cz + Math.sin(a) * (r + 1.15 * u), k % 3);
      }
      b.thing("flag", cx, cz, 5);
      b.thing("moon_snail", cx + 2.6, cz + 1.9, 0);
      b.thing("seaglass_blue", cx - 2.5, cz + 2.0, 0);
      b.thing("torch", cx - 0.45 * u, cz - r - 0.5 * u, 0);
      b.thing("torch", cx + 0.45 * u, cz - r - 0.5 * u, 0);
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * TAU + 0.2;
        b.thing(k % 2 ? "sea_lavender" : "marram", cx + Math.cos(a) * (r + 1.75 * u), cz + Math.sin(a) * (r + 1.6 * u), 2, a);
      }
      b.thing("little_pine", cx - 3.6, cz - 1.2, 2, 0.4);
      b.thing("little_pine", cx + 3.7, cz - 0.9, 1, 2.6);
    },
  },
  {
    // A lagoon sculpture garden: a great turtle in raked sand with stars, fish and shells round it.
    id: "turtle_garden", beach: "lagoon", timeOfDay: 0.5,
    build(b) {
      const u = unit(b);
      const cz = -2.0;
      b.path("smooth", [[-3.8, cz], [3.8, cz]], 0.9 * u, 2);
      for (let k = 0; k < 10; k++) b.path("rake", [[-3.8, -4.1 + k * 0.42], [3.8, -4.1 + k * 0.42]], 0.24 * u, 1);
      // The turtle on a low, packed plinth, so it stands proud of the raked sand.
      b.dab("pour", 0, cz, 1.1 * u, 1.2);
      b.dab("pat", 0, cz, 1.2 * u, 1.2);
      b.dab("smooth", 0, cz, 1.2 * u, 0.6);
      b.mold("turtle", 0, cz, 1.6, 0.2);
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU - Math.PI / 2;
        b.mold("star", Math.cos(a) * 2.5 * u, cz + Math.sin(a) * 1.65 * u, 1.1, a);
      }
      b.mold("fish", -3.3, -0.6, 1.2, 0.4);
      b.mold("fish", 3.2, -3.4, 1.1, 3.5);
      b.mold("shell", 3.1, -0.7, 1.2, -0.3);
      b.mold("shell", -3.0, -3.5, 1.1, 2.4);
      b.path("finger", b.ring(0, cz, 1.6 * u, 1.2 * u, 48), 0.035, 1);
      b.thing("sand_dollar", 1.2, -0.4, 0);
      b.thing("conch", -1.4, -0.5, 0, 1.2);
      b.thing("starfish", 1.9, -3.4, 0, 0.7);
      b.thing("parasol", -4.0, -4.0, 4);
      b.thing("driftwood", 3.6, -4.1, 0, 0.5);
      b.thing("shrub", -3.7, -2.6, 2, 0);
      b.thing("shrub", 3.8, -1.6, 2, 0);
      for (let k = 0; k < 9; k++) b.thing((["daisies", "poppies", "thrift"] as ThingKind[])[k % 3], -2.4 + k * 0.6, 0.25, k % 3, k);
      b.thing("beach_ball", 2.9, 0.4, 3, 0);
    },
  },
];

export const pickById = (id: string): Pick | undefined => PICKS.find((p) => p.id === id);
