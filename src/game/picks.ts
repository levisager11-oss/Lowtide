// The picks: eight showcase castles that come with the game, as recipes that build each one on a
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

/**
 * A tower: a square tower at full size (so its edges land on the sand's grid), a bucket standing
 * inside its battlements, and (optionally) a spire or a dome on top.
 */
function tower(b: Builder, x: number, z: number, s = 1, top: "spire" | "dome" | null = null): void {
  b.mold("square", x, z, s);
  b.mold("bucket", x, z, 0.8 * s);
  if (top) b.mold(top, x, z, (top === "spire" ? 0.7 : 0.62) * s);
}

/**
 * A curtain wall from a to c (the centres of the towers at its ends): wall blocks end to end, at
 * full size whenever the run is close to a whole number of them (0.88 m each).
 */
function wall(b: Builder, a: [number, number], c: [number, number], u: number, gap = 0): void {
  const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
  const dx = (c[0] - a[0]) / len, dz = (c[1] - a[1]) / len;
  // Leave room for the towers at both ends (and a gate gap in the middle when asked).
  const end = 0.34 * u;
  const pa: [number, number] = [a[0] + dx * end, a[1] + dz * end], pc: [number, number] = [c[0] - dx * end, c[1] - dz * end];
  const runs: [[number, number], [number, number]][] = [];
  if (gap > 0) {
    const mid = len / 2, h = gap / 2;
    runs.push([pa, [a[0] + dx * (mid - h), a[1] + dz * (mid - h)]], [[a[0] + dx * (mid + h), a[1] + dz * (mid + h)], pc]);
  } else runs.push([pa, pc]);
  for (const [p, q] of runs) {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const n = Math.max(1, Math.round(l / (0.88 * u)));
    const step = l / n;
    const ex = (q[0] - p[0]) / l, ez = (q[1] - p[1]) / l;
    let sc = step / (0.88 * u);
    sc = Math.abs(sc - 1) < 0.06 ? 1 : Math.min(1.25, Math.max(0.6, sc));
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
      const cx = 0, cz = -2;
      const hx = 1.2 * u, hz = 1.2 * u;
      // The moat round a square court.
      b.path("trench", b.ring(cx, cz, hx + 1.0 * u, hz + 1.0 * u, 64), 0.2 * u, 3);
      const c: [number, number][] = [[cx - hx, cz - hz], [cx + hx, cz - hz], [cx + hx, cz + hz], [cx - hx, cz + hz]];
      // Three battlemented walls; the land side (facing the camera) has the gate instead.
      wall(b, c[1], c[2], u);
      wall(b, c[2], c[3], u);
      wall(b, c[3], c[0], u);
      for (let k = 0; k < 4; k++) tower(b, c[k][0], c[k][1], 1, k >= 2 ? "spire" : null);
      // Two round gate towers fill the front between the corners and leave the gateway open.
      for (const sd of [-1, 1]) b.mold("bucket", cx + sd * 0.56 * u, cz - hz, 1);
      // The keep: the four-turret hall, a round tower in its court and a spire on top.
      b.mold("keep", cx, cz + 0.16 * u, 1);
      b.mold("bucket", cx, cz + 0.16 * u, 0.8);
      b.mold("spire", cx, cz + 0.16 * u, 0.7);
      // A causeway over the moat to the gate.
      const cw: [number, number][] = [[cx, cz - hz - 0.2 * u], [cx, cz - hz - 1.35 * u]];
      b.path("pour", cw, 0.24 * u, 3);
      b.path("smooth", cw, 0.26 * u, 2);
      b.path("pat", cw, 0.26 * u, 2);
      b.thing("flag", cx, cz + 0.16 * u, 0);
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
      // The middle: a keep with a round tower in its court and a tall spire.
      b.mold("keep", cx, cz, 1);
      b.mold("bucket", cx, cz, 0.8);
      b.mold("spire", cx, cz, 0.8);
      // Four square towers on the compass points and four round ones between them, each with a
      // spire, and an outer ring of eight small round ones.
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * TAU;
        tower(b, cx + Math.cos(a) * 1.36 * u, cz + Math.sin(a) * 1.36 * u, 1, "spire");
        const d = a + TAU / 8;
        const x = cx + Math.cos(d) * 1.5 * u, z = cz + Math.sin(d) * 1.5 * u;
        b.mold("bucket", x, z, 1);
        b.mold("spire", x, z, 0.8);
      }
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU + TAU / 16;
        const x = cx + Math.cos(a) * 2.3 * u, z = cz + Math.sin(a) * 2.05 * u;
        b.mold("bucket", x, z, 0.7);
        b.mold("spire", x, z, 0.6);
      }
      // Drips: a golden-angle spray of little spires between them, taller near the middle.
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * TAU, r = (k % 2 ? 2.75 : 1.95) * u;
        b.dab("drip", cx + Math.cos(a) * r, cz + Math.sin(a) * r * 0.9, 0.08 * u, k % 2 ? 1.4 : 2);
      }
      b.path("finger", b.ring(cx, cz, 3.05 * u, 2.75 * u, 64), 0.035, 1);
      for (let k = 0; k < 22; k++) {
        const a = (k / 22) * TAU;
        b.thing(k % 3 === 0 ? "cowrie" : "shell_small", cx + Math.cos(a) * 3.25 * u, cz + Math.sin(a) * 2.95 * u, k % 4, a);
      }
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU + 0.2;
        b.thing(k % 2 ? "thrift" : "sea_lavender", cx + Math.cos(a) * 3.65 * u, cz + Math.sin(a) * 3.2 * u, k % 2 ? 0 : 2, a);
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
      const cx = 0, cz = -1.9, hx = 1.64 * u, hz = 1.2 * u;
      b.path("trench", b.ring(cx, cz, hx + 1.1 * u, hz + 1.0 * u, 64), 0.2 * u, 3);
      const c: [number, number][] = [[cx - hx, cz - hz], [cx + hx, cz - hz], [cx + hx, cz + hz], [cx - hx, cz + hz]];
      // Battlemented walls all round; the land side leaves the middle block out for the gate.
      wall(b, c[1], c[2], u);
      wall(b, c[2], c[3], u);
      wall(b, c[3], c[0], u);
      for (const sd of [-1, 1]) b.mold("wallblock", cx + sd * 0.87 * u, cz - hz, 1);
      for (let k = 0; k < 4; k++) tower(b, c[k][0], c[k][1], 1, "dome");
      // A domed keep in the court.
      b.mold("keep", cx, cz + 0.1 * u, 1);
      b.mold("bucket", cx, cz + 0.1 * u, 0.8);
      b.mold("dome", cx, cz + 0.1 * u, 0.7);
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * TAU;
        if (Math.abs(a - Math.PI * 1.5) < 0.2) continue;
        b.thing("lantern", cx + Math.cos(a) * (hx + 1.75 * u), cz + Math.sin(a) * (hz + 1.6 * u), k % 3);
      }
      const r = hz;
      b.thing("flag", cx, cz + 0.1 * u, 5);
      b.thing("moon_snail", cx + 2.6, cz + 1.9, 0);
      b.thing("seaglass_blue", cx - 2.5, cz + 2.0, 0);
      b.thing("torch", cx - 0.45 * u, cz - r - 0.5 * u, 0);
      b.thing("torch", cx + 0.45 * u, cz - r - 0.5 * u, 0);
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * TAU + 0.2;
        b.thing(k % 2 ? "sea_lavender" : "marram", cx + Math.cos(a) * (hx + 2.3 * u), cz + Math.sin(a) * (hz + 1.85 * u), 2, a);
      }
      b.thing("little_pine", cx - 3.6, cz - 1.2, 2, 0.4);
      b.thing("little_pine", cx + 3.7, cz - 0.9, 1, 2.6);
    },
  },
  {
    // A lagoon sculpture garden: a great turtle on an island in a ring pond, a star at each point
    // of the compass rose round it, fish and shells on their own plinths, obelisks at the corners,
    // and flower beds, hedges and lanterns between raked sand.
    id: "turtle_garden", beach: "lagoon", timeOfDay: 0.5,
    build(b) {
      const u = unit(b);
      const cz = -2.1;
      for (let k = 0; k < 11; k++) b.path("rake", [[-4.3, -4.4 + k * 0.42], [4.3, -4.4 + k * 0.42]], 0.24 * u, 1);
      // The island: a low, packed plinth, so the turtle stands proud of the garden.
      b.dab("pour", 0, cz, 1.15 * u, 1.4);
      b.dab("pat", 0, cz, 1.25 * u, 1.2);
      b.dab("smooth", 0, cz, 1.25 * u, 0.6);
      b.mold("turtle", 0, cz, 1.6, 0.2);
      // The pond round it, and a smooth walk round the pond.
      const pond = b.ring(0, cz, 1.95 * u, 1.5 * u, 64);
      b.path("smooth", b.ring(0, cz, 2.6 * u, 2.05 * u, 64), 0.4 * u, 2);
      b.path("trench", pond, 0.2 * u, 3);
      b.path("pat", b.ring(0, cz, 2.3 * u, 1.82 * u, 64), 0.12 * u, 1);
      // Stars round the walk.
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU;
        b.mold("star", Math.cos(a) * 2.95 * u, cz + Math.sin(a) * 2.2 * u, 1.3, a);
      }
      // Fish and shells, each on its own little plinth.
      const pieces: ["fish" | "shell", number, number, number][] = [["fish", -3.6, -0.5, 0.5], ["shell", 3.6, -0.5, -0.4], ["shell", -3.6, -3.8, 2.4], ["fish", 3.6, -3.8, 3.6]];
      for (const [m, x, z, rot] of pieces) {
        b.dab("pour", x, z, 0.5 * u, 0.5);
        b.dab("pat", x, z, 0.6 * u, 0.8);
        b.mold(m, x, z, 1.5, rot);
      }
      // Obelisks at the back, urns at the front.
      for (const x of [-2.0, 2.0]) { b.mold("spire", x, -4.55, 0.8); b.mold("dome", x * 1.05, 0.15, 0.7); }
      // The way in from the sea side: a small bridge over the pond between two lanterns.
      b.thing("bridge", 0, cz + 1.72 * u, 0, Math.PI / 2, 0.7);
      b.thing("lantern", -0.5, cz + 2.3 * u, 1);
      b.thing("lantern", 0.5, cz + 2.3 * u, 1);
      b.thing("paper_boat", 1.55 * u, cz + 0.85 * u, 1, 0.9);
      b.thing("paper_boat", -1.75 * u, cz - 0.55 * u, 2, 2.6);
      // Flower beds: a bed between every two stars, and a border along the back.
      const flowers: ThingKind[] = ["daisies", "poppies", "thrift", "sea_lavender"];
      for (let k = 0; k < 6; k++) {
        const a = ((k + 0.5) / 6) * TAU;
        if (Math.sin(a) > 0.95) continue;   // the bridge lands there
        for (let n = -1; n <= 1; n++) {
          const an = a + n * 0.13, r = 1 + (n === 0 ? 0.06 : 0);
          b.thing(flowers[(k + n + 4) % 4], Math.cos(an) * 3.05 * u * r, cz + Math.sin(an) * 2.3 * u * r, (k + n + 3) % 3, k + n);
        }
      }
      for (let k = 0; k < 13; k++) {
        const x = -4.2 + k * 0.7;
        if (Math.abs(Math.abs(x) - 2.0) < 0.3) continue;
        b.thing(k % 3 === 1 ? "shrub" : flowers[k % 4], x, -4.75 + (k % 2) * 0.12, k % 3, k * 1.7);
      }
      for (let k = 0; k < 9; k++) b.thing(flowers[(k + 1) % 4], -2.4 + k * 0.6, 0.55, k % 3, k);
      // Round the edges.
      b.thing("little_pine", -4.5, -4.4, 1, 0.4);
      b.thing("little_pine", 4.5, -4.5, 0, 2.2);
      b.thing("shrub", -4.5, -2.1, 2, 0);
      b.thing("shrub", 4.5, -2.1, 2, 1);
      b.thing("fence", -4.55, -3.2, 0, Math.PI / 2);
      b.thing("fence", 4.55, -3.2, 1, Math.PI / 2);
      b.thing("fence", -4.55, -1.0, 1, Math.PI / 2);
      b.thing("fence", 4.55, -1.0, 0, Math.PI / 2);
      b.thing("pebbles", -1.1, -0.25, 0, 0.3);
      b.thing("pebbles", 1.2, -0.2, 1, 1.9);
      b.thing("sand_dollar", 1.5, 0.3, 0);
      b.thing("conch", -1.6, 0.25, 0, 1.2);
      b.thing("starfish", 2.9, -2.1 + 1.3, 0, 0.7);
      b.thing("pinwheel", -3.0, 0.2, 2, 0.4);
      b.thing("pinwheel", 3.0, 0.2, 0, 2.4);
      b.thing("parasol", -4.2, 0.3, 4);
      b.thing("beach_ball", -3.7, 0.75, 3, 0);
      b.thing("driftwood", 4.0, 0.6, 0, 0.5);
    },
  },
  {
    // A coral palace on pink sand: spiral towers on square towers at the corners, a keep crowned
    // with a taller spiral, a shell and stars in front, and coral bits, urchins and shells all round.
    id: "coral_palace", beach: "coral", timeOfDay: 0.55,
    build(b) {
      const u = unit(b);
      const cx = 0.2, cz = -2.0, hx = 1.5 * u, hz = 1.1 * u;
      b.path("trench", b.ring(cx, cz, hx + 1.0 * u, hz + 0.95 * u, 64), 0.18 * u, 2);
      const c: [number, number][] = [[cx - hx, cz - hz], [cx + hx, cz - hz], [cx + hx, cz + hz], [cx - hx, cz + hz]];
      wall(b, c[0], c[1], u);
      wall(b, c[1], c[2], u);
      wall(b, c[3], c[0], u);
      wall(b, c[2], c[3], u, 0.7 * u);
      for (const [x, z] of c) { b.mold("square", x, z, 1); b.mold("conch", x, z, 0.85); }
      b.mold("keep", cx, cz, 1);
      b.mold("bucket", cx, cz, 0.8);
      b.mold("conch", cx, cz, 0.95);
      b.thing("flag", cx, cz, 8);
      // In front: a scallop relief between two stars, on a smoothed walk.
      b.path("smooth", [[-2.6, 0.0], [2.8, 0.0]], 0.45 * u, 2);
      b.mold("shell", cx, 0.15, 1.2, Math.PI);
      b.mold("star", cx - 1.9, 0.2, 1.1, 0.3);
      b.mold("star", cx + 2.1, 0.2, 1.1, -0.2);
      // The beach's own bits, strewn round the moat.
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * TAU + 0.1;
        const x = cx + Math.cos(a) * (hx + 1.75 * u), z = cz + Math.sin(a) * (hz + 1.55 * u);
        if (z > 0.6) continue;
        b.thing(k % 3 === 0 ? "urchin" : k % 3 === 1 ? "coral_bits" : "shell_small", x, z, k % 3, a * 2);
      }
      b.thing("rose_scallop", cx - 0.9, 0.75, 0, 0.6);
      b.thing("turret_shell", cx + 1.0, 0.8, 0, 2.2);
      b.thing("abalone", cx + 3.4, -0.1, 0, 0.4);
      b.thing("coral_bits", cx - 3.4, 0.1, 0, 1.1);
      for (let k = 0; k < 9; k++) b.thing(k % 2 ? "thrift" : "daisies", -3.8 + k * 0.95, -4.7 + (k % 2) * 0.15, k % 3, k);
      b.thing("parasol", 3.9, -0.6, 4);
      b.thing("lantern", cx - 0.42 * u, cz + hz + 0.55 * u, 2);
      b.thing("lantern", cx + 0.42 * u, cz + hz + 0.55 * u, 2);
    },
  },
  {
    // A red clay fort on the delta: brick walls round a keep on a terrace, mesas behind, and a
    // channel dug from the river that fills its moat; reeds, cacti and pots.
    id: "river_fort", beach: "delta", timeOfDay: 0.4,
    build(b) {
      const u = unit(b);
      const cx = 1.3, cz = -1.6;
      // The moat, and the channel from the river into it.
      const moat = b.ring(cx, cz, 2.0 * u, 1.55 * u, 64);
      const channel: [number, number][] = [[-4.3, -0.45], [-3.3, -0.85], [-2.2, -1.2], [cx - 2.0 * u, cz]];
      b.path("trench", moat, 0.22 * u, 3);
      b.path("trench", channel, 0.2 * u, 3);
      // Deeper than the river runs, all the way, so it flows in.
      b.path("scoop", channel, 0.2 * u, 6);
      b.path("scoop", moat, 0.16 * u, 3);
      for (const [x, z] of [[-1.6, -1.45], [-1.2, -1.55], [-0.85, -1.6]] as [number, number][]) b.dab("scoop", x, z, 0.22 * u, 0.6);
      // The terrace and the keep.
      b.dab("pour", cx, cz, 1.0 * u, 1.2);
      b.dab("pat", cx, cz, 1.1 * u, 1.2);
      b.mold("mesa", cx, cz, 1.15, 0.4);
      b.mold("square", cx, cz, 0.8);
      b.mold("bucket", cx, cz, 0.68);
      b.thing("flag", cx, cz, 3);
      // Brick walls on the land side and both flanks, two courses high.
      for (const [a, c] of [[[cx - 1.5 * u, cz - 1.15 * u], [cx + 1.5 * u, cz - 1.15 * u]], [[cx - 1.5 * u, cz - 1.15 * u], [cx - 1.5 * u, cz + 0.9 * u]], [[cx + 1.5 * u, cz - 1.15 * u], [cx + 1.5 * u, cz + 0.9 * u]]] as [number, number][][]) {
        const n = Math.max(2, Math.round(Math.hypot(c[0] - a[0], c[1] - a[1]) / 0.34));
        b.row("brick", a as [number, number], c as [number, number], n, 1);
        b.row("brick", a as [number, number], c as [number, number], n, 1);
      }
      // Mesas behind, like the red rocks far off.
      b.mold("mesa", -1.6, -4.1, 1.3, 1.2);
      b.mold("mesa", 3.6, -4.0, 1.0, 2.1);
      // Reeds round the moat.
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * TAU + 0.5;
        if (Math.sin(a) > 0.7) continue;
        b.thing("reeds", cx + Math.cos(a) * 2.75 * u, cz + Math.sin(a) * 2.25 * u, k % 3, a);
      }
      for (const [x, z, v] of [[3.6, -0.4, 0], [3.2, 0.1, 1], [-0.9, 0.2, 2]] as [number, number, number][]) b.thing("clay_pot", x, z, v, x);
      for (const [x, z, v] of [[4.3, -2.2, 0], [-0.4, -3.9, 1], [4.4, -3.2, 2]] as [number, number, number][]) b.thing("cactus", x, z, v, z);
      b.thing("pot_shard", 0.3, 0.55, 0, 0.8);
      b.thing("sun_disc", 2.4, 0.6, 0, 0.2);
      b.thing("torch", cx - 0.5 * u, cz + 1.9 * u, 1);
      b.thing("torch", cx + 0.5 * u, cz + 1.9 * u, 1);
    },
  },
];

export const pickById = (id: string): Pick | undefined => PICKS.find((p) => p.id === id);
