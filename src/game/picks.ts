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

export const PICKS: Pick[] = [
  {
    // A classic keep with four corner towers, curtain walls, a moat and a drawbridge gap.
    id: "classic_keep", beach: "dunes", timeOfDay: 0.78,
    build(b) {
      const cx = 0, cz = -1.7;
      b.path("trench", b.ring(cx, cz, 1.55, 1.45, 48), 0.14, 3);
      b.dab("pour", cx, cz, 0.9, 1.2);
      b.dab("pat", cx, cz, 0.9, 0.8);
      const corners: [number, number][] = [[-0.75, -0.7], [0.75, -0.7], [-0.75, 0.7], [0.75, 0.7]];
      const pts = corners.map(([x, z]) => [cx + x, cz + z] as [number, number]);
      b.path("wall", [pts[0], pts[1], pts[3], pts[2], pts[0]], 0.12, 3);
      for (const [x, z] of pts) { b.mold("square", x, z, 1.1); b.mold("bucket", x, z, 0.8); }
      b.mold("keep", cx, cz, 1.3);
      b.mold("square", cx, cz, 0.9);
      b.mold("spire", cx, cz, 0.8);
      b.mold("door", cx, cz + 0.72, 1, 0);
      b.mold("window", cx - 0.25, cz + 0.42, 0.8);
      b.mold("window", cx + 0.25, cz + 0.42, 0.8);
      b.path("smooth", [[cx, cz + 0.9], [cx, cz + 1.9]], 0.18, 2);
      b.path("pat", [[cx, cz + 0.9], [cx, cz + 1.9]], 0.18, 2);
      b.thing("flag", cx, cz, 0);
      for (let k = 0; k < 4; k++) b.thing("pinwheel", pts[k][0], pts[k][1], k);
      for (let k = 0; k < 9; k++) b.thing("pebbles", cx - 0.5 + k * 0.12, cz + 2.1 + Math.sin(k) * 0.05, k % 4);
      // The garden: torches at the gate, flowers along the moat, grass and a pine behind.
      b.thing("torch", cx - 0.3, cz + 1.05, 1);
      b.thing("torch", cx + 0.3, cz + 1.05, 1);
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * TAU + 0.3;
        if (Math.abs(a - Math.PI / 2) < 0.4) continue;
        b.thing(k % 3 === 0 ? "thrift" : "daisies", cx + Math.cos(a) * 1.85, cz + Math.sin(a) * 1.78, k % 3, a);
      }
      b.thing("marram", cx - 2.2, cz - 0.9, 0, 0.4);
      b.thing("marram", cx + 2.3, cz - 1.2, 0, 2.2);
      b.thing("little_pine", cx - 2.0, cz - 1.9, 0, 0.7);
      b.thing("shrub", cx + 2.1, cz - 2.0, 1, 1.1);
    },
  },
  {
    // A garden of drip-castle spires on white lagoon sand, ringed with shells and seaweed.
    id: "spire_garden", beach: "lagoon", timeOfDay: 0.35,
    build(b) {
      const cx = 0.2, cz = -1.5;
      b.dab("pour", cx, cz, 1, 1.4);
      b.dab("water", cx, cz, 1, 0.6);
      b.dab("pat", cx, cz, 1, 0.6);
      // Spires on a golden-angle spiral, tallest in the middle.
      for (let k = 0; k < 19; k++) {
        const a = k * 2.39996, r = 0.16 * Math.sqrt(k) * 1.6;
        const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        b.dab("drip", x, z, 0.05, 2.4 - k * 0.09);
      }
      b.path("finger", b.ring(cx, cz, 1.25, 1.25, 40), 0.02, 1);
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * TAU;
        b.thing(k % 2 ? "shell_small" : "cowrie", cx + Math.cos(a) * 1.45, cz + Math.sin(a) * 1.45, k % 4, a);
      }
      b.thing("seaweed", cx - 1.7, cz + 0.4, 1, 0.6);
      b.thing("seaweed", cx + 1.8, cz - 0.3, 2, 2.1);
      b.thing("coral_branch", cx + 1.1, cz + 1.2, 0);
      b.thing("parasol", cx - 2.2, cz - 1.1, 2);
      b.thing("beach_ball", cx - 1.7, cz - 0.6, 1, 0.3);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU + 0.5;
        b.thing(k % 2 ? "thrift" : "sea_lavender", cx + Math.cos(a) * 2.0, cz + Math.sin(a) * 1.9, k % 2 ? 0 : 2, a);
      }
      b.thing("coral_dome", cx + 1.6, cz + 1.6, 1, 0.4);
      b.thing("coral_fan", cx - 1.3, cz + 1.7, 0, 0.2);
    },
  },
  {
    // A long walled harbour town: a sea wall with a gate, houses with domes, a harbour basin with boats.
    id: "harbour_town", beach: "dunes", timeOfDay: 0.62,
    build(b) {
      const wz = -0.35;
      b.path("wall", [[-3.6, wz], [-0.35, wz]], 0.14, 4);
      b.path("wall", [[0.35, wz], [3.6, wz]], 0.14, 4);
      b.row("wallblock", [-3.4, wz], [-0.55, wz], 6);
      b.row("wallblock", [0.55, wz], [3.4, wz], 6);
      for (const x of [-3.7, -0.45, 0.45, 3.7]) { b.mold("square", x, wz, 1.15); b.mold("bucket", x, wz, 0.75); }
      // Houses on terraces behind the wall.
      for (let k = 0; k < 7; k++) {
        const x = -3 + k, z = -1.35 + (k % 2) * 0.25;
        b.mold(k % 3 === 1 ? "dome" : "square", x, z, 0.85 + (k % 3) * 0.12);
        if (k % 3 !== 1) b.mold("window", x, z + 0.2, 0.6);
      }
      b.mold("keep", 0, -2.4, 1.1);
      b.mold("spire", 0, -2.4, 0.9);
      b.mold("stairs", 0, -1.55, 1, Math.PI / 2);
      // The basin in front of the gate, open to the sea.
      b.path("trench", [[0, wz + 0.3], [0, 1.3], [0, 3.2]], 0.22, 3);
      b.path("level", b.ring(0, 0.9, 0.7, 0.45, 24), 0.2, 2, 1, -0.05);
      b.thing("paper_boat", -0.2, 0.85, 0, 0.4);
      b.thing("paper_boat", 0.25, 1.05, 1, 2.2);
      for (const x of [-2.6, -1.4, 1.4, 2.6]) b.thing("lantern", x, wz - 0.2, 0);
      b.thing("flag", 0, -2.4, 9);
      b.thing("plank", 1.2, 0.6, 0, 0.3);
      // A sea garden in the basin, a fence along the beach and gardens behind the houses.
      b.thing("kelp", -0.35, 1.25, 1, 0.3);
      b.thing("kelp", 0.4, 0.7, 0, 1.9);
      b.thing("coral_fan", 0.1, 1.4, 1, 0.1);
      b.thing("coral_dome", -0.45, 0.55, 0, 0);
      b.thing("torch", -0.45, wz + 0.25, 2);
      b.thing("torch", 0.45, wz + 0.25, 2);
      b.thing("fence", -2.2, 0.45, 0, 0.05);
      b.thing("fence", 2.2, 0.45, 1, -0.05);
      b.thing("beach_ball", 2.9, 1.0, 0, 0);
      for (let k = 0; k < 6; k++) b.thing(k % 2 ? "poppies" : "shrub", -2.6 + k * 1.05, -1.95, k % 3, k);
    },
  },
  {
    // A pyramid field on black volcanic sand, with a causeway and a guardian turtle.
    id: "pyramid_field", beach: "volcanic", timeOfDay: 0.9,
    build(b) {
      const spots: [number, number, number][] = [[-1.6, -2.2, 1.5], [0.3, -2.6, 1.2], [1.9, -1.9, 1.0], [-0.6, -1.0, 0.9], [1.1, -0.8, 0.75], [-2.4, -0.7, 0.7]];
      for (const [x, z, s] of spots) b.mold("pyramid", x, z, s, 0.35);
      b.path("level", [[-3.2, 0.3], [3.2, 0.3]], 0.25, 2, 1, 0.22);
      b.path("pat", [[-3.2, 0.3], [3.2, 0.3]], 0.25, 2);
      b.path("rake", [[-3.2, -3.4], [3.2, -3.4]], 0.4, 1);
      b.path("rake", [[-3.2, 0.9], [3.2, 0.9]], 0.4, 1);
      b.mold("turtle", 0, 0.3, 1.2, Math.PI);
      b.mold("stairs", 0.3, -1.85, 0.9, 0);
      for (const [x, z] of [[-3, -1.6], [2.9, -3], [-0.2, -3.6]] as [number, number][]) b.thing("rock", x, z, 0, x);
      b.thing("obsidian", -1.0, 0.1, 0);
      b.thing("lava_bead", 1.0, 0.15, 0);
      b.thing("flag", -1.6, -2.2, 3);
      // Torches down the causeway and dry grass round the pyramids.
      for (const x of [-2.4, -0.8, 0.8, 2.4]) b.thing("torch", x, 0.05, 2, 0);
      for (const [x, z] of [[-2.6, -2.6], [2.6, -1.2], [-0.4, -3.3], [1.6, -3.4]] as [number, number][]) b.thing("marram", x, z, 1, x * 3);
    },
  },
  {
    // A moonlit fort: round walls, four towers, a keep, and lanterns all round the moat.
    id: "lantern_fort", beach: "moonlit", timeOfDay: null,
    build(b) {
      const cx = 0, cz = -1.6, r = 1.15;
      b.path("trench", b.ring(cx, cz, r + 0.45, r + 0.4, 56), 0.13, 3);
      b.path("wall", b.ring(cx, cz, r, r, 48), 0.12, 4);
      b.path("pat", b.ring(cx, cz, r, r, 48), 0.14, 1);
      for (let k = 0; k < 4; k++) {
        const a = TAU * (k / 4) + Math.PI / 4;
        const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        b.mold("bucket", x, z, 1.15);
        b.mold("bucket", x, z, 0.85);
        b.mold("spire", x, z, 0.6);
      }
      b.mold("keep", cx, cz, 1.0);
      b.mold("dome", cx, cz, 0.7);
      b.mold("door", cx, cz + r, 1);
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * TAU;
        b.thing("lantern", cx + Math.cos(a) * (r + 0.85), cz + Math.sin(a) * (r + 0.8), k % 3);
      }
      b.thing("flag", cx, cz, 5);
      b.thing("moon_snail", cx + 1.9, cz + 1.5, 0);
      b.thing("seaglass_blue", cx - 1.8, cz + 1.6, 0);
      b.thing("torch", cx - 0.32, cz + r + 0.25, 0);
      b.thing("torch", cx + 0.32, cz + r + 0.25, 0);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU + 0.2;
        b.thing(k % 2 ? "sea_lavender" : "marram", cx + Math.cos(a) * (r + 1.25), cz + Math.sin(a) * (r + 1.2), k % 2 ? 2 : 2, a);
      }
      b.thing("little_pine", cx - 2.4, cz - 1.2, 2, 0.4);
      b.thing("little_pine", cx + 2.5, cz - 0.9, 1, 2.6);
    },
  },
  {
    // A lagoon sculpture garden: a great turtle, stars and fish in raked sand.
    id: "turtle_garden", beach: "lagoon", timeOfDay: 0.5,
    build(b) {
      b.path("smooth", [[-3.4, -1.6], [3.4, -1.6]], 0.6, 2);
      for (let k = 0; k < 9; k++) b.path("rake", [[-3.4, -3.2 + k * 0.38], [3.4, -3.2 + k * 0.38]], 0.2, 1);
      b.mold("turtle", 0, -1.6, 1.6, 0.2);
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU - Math.PI / 2;
        b.mold("star", Math.cos(a) * 2.1, -1.6 + Math.sin(a) * 1.3, 0.9, a);
      }
      b.mold("fish", -2.9, -0.4, 1.0, 0.4);
      b.mold("fish", 2.8, -2.8, 0.9, 3.5);
      b.mold("shell", 2.6, -0.5, 1.1, -0.3);
      b.mold("shell", -2.6, -2.9, 0.9, 2.4);
      b.path("finger", b.ring(0, -1.6, 1.05, 0.8, 36), 0.02, 1);
      b.thing("sand_dollar", 0.9, -0.5, 0);
      b.thing("conch", -1.1, -0.6, 0, 1.2);
      b.thing("starfish", 1.6, -2.8, 0, 0.7);
      b.thing("parasol", -3.6, -3.6, 4);
      b.thing("driftwood", 3.4, -3.7, 0, 0.5);
      b.thing("shrub", -3.2, -2.4, 2, 0);
      b.thing("shrub", 3.3, -1.0, 2, 0);
      for (let k = 0; k < 7; k++) b.thing((["daisies", "poppies", "thrift"] as ThingKind[])[k % 3], -1.5 + k * 0.5, 0.15, k % 3, k);
      b.thing("beach_ball", 2.2, 0.2, 3, 0);
    },
  },
];

export const pickById = (id: string): Pick | undefined => PICKS.find((p) => p.id === id);
