// The lifeguard hut on stilts at the back of the beach: the game's emblem. Crisp painted boards
// (each plank its own shade), red lower walls and cream upper walls with mint trim, a red roof
// with cream barge boards, a propped-up shutter over a window that glows warm at night, a porch
// with a railing, a ramp with cleats and a rope rail, a life ring, a rescue tube, potted plants,
// a surfboard, a chalkboard, bunting and the red-and-yellow flag.
// All of it is a handful of draw calls: one merged vertex-coloured mesh, the window glow, the
// sign and chalkboard (a small painted texture) and the flag.
import * as THREE from "three";
import { rng } from "../core/noise";
import type { BeachId } from "../core/catalog";
import type { Shared } from "./uniforms";
import type { GlowLight } from "./lights";
import type { SceneryMaterials } from "./scenery/materials";
import { C, curve, Geo, M, mix, mul, tube, V3, type RGB } from "./scenery/geo";
import { signFragment, signVertex } from "./shaders/lit";

const RING_RED = C(0xc8442f), RING_WHITE = C(0xf4ede0), ROPE = C(0xc9a66b), YELLOW = C(0xf6c445), ORANGE = C(0xf28c28);
const WOOD = C(0xa88460), WOOD_D = C(0x7a5c44), TERRA = C(0xc8714a);

/** How big the hut is against the plot (it was modelled at life size; Lowtide is a toy-scale miniature). */
export const HUT_SCALE = 1.7;

/** Each beach paints its hut its own way and leans something different against it. */
interface HutStyle {
  wall: RGB; upper: RGB; trim: RGB; roof: RGB; bench: RGB;
  flag: [RGB, RGB];
  lean: "surf" | "oars" | "paddle";
  board: [RGB, RGB];
  pots: [RGB | null, RGB | null, RGB | null, RGB | null];
}
const STYLES: Record<BeachId, HutStyle> = {
  dunes: { wall: C(0xc8442f), upper: C(0xf4ede0), trim: C(0x8fcfc0), roof: C(0xc8442f), bench: C(0x1f5d66), flag: [C(0xd8342a), C(0xf6c445)], lean: "surf", board: [C(0xf6c445), C(0xc8442f)], pots: [C(0xf28cb4), C(0xf6c445), null, C(0xe8453a)] },
  lagoon: { wall: C(0x1f9a9a), upper: C(0xfaf4e6), trim: C(0xf6c445), roof: C(0xf28c28), bench: C(0xff7a62), flag: [C(0xd8342a), C(0xf6c445)], lean: "surf", board: [C(0x5ad0d8), C(0xff7a62)], pots: [C(0xff5a80), C(0xf28c28), C(0xd060c0), C(0xe8453a)] },
  nordic: { wall: C(0x8e2a22), upper: C(0x8e2a22), trim: C(0xf4f0e8), roof: C(0x3a4450), bench: C(0x2a5a7a), flag: [C(0x2a5aa0), C(0xf4f0e8)], lean: "oars", board: [C(0xf4f0e8), C(0x2a5aa0)], pots: [C(0xb05ab0), null, C(0xf8f4ee), C(0xe8402a)] },
  moonlit: { wall: C(0x2e3f72), upper: C(0xdcdcf2), trim: C(0xa8c0e8), roof: C(0x34356a), bench: C(0xdcdcf2), flag: [C(0x3a4a9a), C(0xdcdcf2)], lean: "surf", board: [C(0xc8d0f0), C(0x3a4a9a)], pots: [C(0xf8f8ff), C(0xd8d0ff), null, C(0xffd8f0)] },
  volcanic: { wall: C(0x3a3034), upper: C(0xe8c890), trim: C(0xf28c28), roof: C(0x8a3a2a), bench: C(0xd86a3a), flag: [C(0xff6a30), C(0xf4ede0)], lean: "paddle", board: [C(0xd86a3a), C(0x1a1418)], pots: [C(0xff6a40), C(0xffb040), null, C(0xff8a30)] },
  coral: { wall: C(0xf28cb4), upper: C(0xfaf4ee), trim: C(0x3ab8b0), roof: C(0x1f8a8a), bench: C(0xf6c445), flag: [C(0xff6a8a), C(0xfaf4ee)], lean: "surf", board: [C(0xff8ab0), C(0x3ab8b0)], pots: [C(0xff7a62), C(0xf6c445), C(0xd060c0), null] },
  delta: { wall: C(0xd8b080), upper: C(0xf4ede0), trim: C(0x1f7a8a), roof: C(0xa8482a), bench: C(0x1f5d66), flag: [C(0x1f7a8a), C(0xf6c445)], lean: "oars", board: [C(0xf6c445), C(0xa8482a)], pots: [C(0xc8642a), null, C(0xe8a040), C(0x8aa040)] },
};

function signCanvas(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 256;
  const x = c.getContext("2d")!;
  // top half: LIFEGUARD sign
  x.fillStyle = "#f4ede0"; x.fillRect(0, 0, 512, 128);
  x.strokeStyle = "#c8442f"; x.lineWidth = 10; x.strokeRect(8, 8, 496, 112);
  x.fillStyle = "#c8442f";
  x.font = "bold 74px 'Stardos Stencil', 'Alfa Slab One', Impact, sans-serif";
  x.textAlign = "center"; x.textBaseline = "middle";
  x.fillText("LIFEGUARD", 256, 68);
  const r = rng(3);
  for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(244,237,224,${r() * 0.5})`; x.fillRect(r() * 512, r() * 128, 2 + r() * 10, 1 + r() * 3); }
  // bottom half: the chalkboard
  x.fillStyle = "#2d3b38"; x.fillRect(0, 128, 512, 128);
  x.strokeStyle = "rgba(240,240,230,0.85)"; x.fillStyle = "rgba(240,240,230,0.85)";
  x.font = "40px 'Caveat Brush', 'Patrick Hand', cursive";
  x.textAlign = "left";
  x.fillText("TIDE", 40, 172);
  x.lineWidth = 4;
  x.beginPath(); x.moveTo(40, 220);
  for (let i = 0; i <= 30; i++) x.lineTo(40 + i * 12, 220 - Math.sin(i * 0.5) * 18);
  x.stroke();
  x.fillStyle = "#3f9a52"; x.fillRect(400, 150, 70, 40);
  x.strokeStyle = "#7a5a3a"; x.lineWidth = 16; x.strokeRect(0, 128, 512, 128);
  return c;
}

export interface Hut {
  group: THREE.Group;
  /** World-space box round the solid hut (deck, cabin and roof): its shadow on the sand, and the
   *  core of what the camera stays out of. Tight: the hut stands square to the beach. */
  box: THREE.Box3;
  /** Where the ramp meets the sand (hut space). */
  rampFoot: THREE.Vector3;
  /** The porch lamp and the window light. */
  lights: GlowLight[];
  setQuality(q: number): void;
  /** Paint the hut for a beach (rebuilds its geometry). */
  setBeach(beach: BeachId): void;
  update(t: number, windX: number, windZ: number, dark?: number): void;
  dispose(): void;
}

export function createHut(u: Shared, mats: SceneryMaterials): Hut {
  const group = new THREE.Group();
  group.name = "lifeguard-hut";
  // ---- Measurements (hut space, before HUT_SCALE).
  const DECK = 1.55;
  const CW = 1.8, CD = 1.3, CH = 1.5, cz = -0.32;
  const y0 = DECK + 0.05, lowH = 0.62, upH = CH - lowH;
  const ly = y0 + lowH / 2, uy = y0 + lowH + upH / 2;
  const RW = 2.5, RD = 1.05, rise = 0.46, ry = y0 + CH;
  const RL = 2.9, rAng = Math.atan2(DECK, RL * 0.92);
  const rampFoot = V3(-0.88, 0, 1.28 + Math.cos(rAng) * RL);
  const sign: { m: THREE.Matrix4; v0: number; v1: number; w: number; h: number }[] = [
    { m: M(0, y0 + CH + 0.34, cz + CD / 2 + 0.07), v0: 0.5, v1: 1, w: 1.1, h: 0.26 },
    { m: M(1.3, 0.34, 1.18, -0.18, -0.35, 0), v0: 0, v1: 0.5, w: 0.62, h: 0.46 },
  ];

  function build(st: HutStyle): { g: Geo; glow: Geo } {
  const r = rng(77);
  const g = new Geo(), glow = new Geo();
  const RED = st.wall, CREAM = st.upper, MINT = st.trim, ROOF = st.roof, TEAL = st.bench;

  const shade = (c: RGB, k = 0.06): RGB => mul(c, 1 - k + r() * k * 2);
  /** A painted box: top a little lighter, underside darker. */
  const box = (w: number, h: number, d: number, c: RGB, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, ao = 1) => {
    g.add(new THREE.BoxGeometry(w, h, d), {
      m: M(x, y, z, rx, ry, rz), flat: true,
      color: (_lp, _wp, n) => (n.y > 0.6 ? mix(c, [1, 0.97, 0.9], 0.1) : n.y < -0.6 ? mul(c, 0.7) : c),
      mat: [0, 0, 0, ao],
    });
  };
  /** A wall of vertical boards, w wide, h high, in the xy plane at z (normal +z or -z). */
  const boards = (w: number, h: number, x: number, y: number, z: number, ry: number, c: RGB, bw = 0.12) => {
    const n = Math.max(1, Math.round(w / bw));
    const bwi = w / n;
    for (let i = 0; i < n; i++) {
      const ox = -w / 2 + bwi * (i + 0.5);
      const m = M(x, y, z, 0, ry, 0).multiply(M(ox, 0, (i % 2) * 0.006));
      g.add(new THREE.BoxGeometry(bwi - 0.008, h, 0.03), {
        m, flat: true,
        color: (lp, _wp, nn) => { const cc = shade(c, 0.05); return nn.y > 0.6 ? mix(cc, [1, 1, 1], 0.1) : mix(mul(cc, 0.92), cc, (lp.y / h) + 0.5); },
        mat: (lp) => [0, 0, 0, 0.75 + 0.25 * ((lp.y / h) + 0.5)],
      });
    }
  };

  // ---- Stilts, braces, sand mounds at their feet.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.14, DECK + 0.9, 0.14, shade(WOOD_D), sx * 1.0, (DECK - 0.9) / 2, sz * 0.92, 0, 0, 0, 0.8);
  for (const sx of [-1, 1]) {
    box(0.06, 2.0, 0.09, WOOD, sx * 1.0, DECK * 0.5, 0, 0.82, 0, 0, 0.8);
    box(0.06, 2.0, 0.09, WOOD, sx * 1.0, DECK * 0.5, 0, -0.82, 0, 0, 0.8);
  }
  for (const sz of [-1, 1]) box(2.1, 0.08, 0.06, WOOD, 0, DECK * 0.45, sz * 0.92, 0, 0, 0, 0.8);

  // ---- Deck of planks, porch edge trim in mint.
  for (let i = 0; i < 16; i++) box(2.5, 0.07, 0.14, shade(WOOD, 0.1), 0, DECK, -1.0 + i * 0.148);
  box(2.56, 0.12, 0.06, MINT, 0, DECK - 0.03, 1.3);
  box(0.06, 0.12, 2.4, MINT, 1.28, DECK - 0.03, 0.12);
  box(0.06, 0.12, 2.4, MINT, -1.28, DECK - 0.03, 0.12);

  // ---- Cabin: red lower boards, cream upper boards, mint corner posts and window frames.
  boards(CW, lowH, 0, ly, cz + CD / 2, 0, RED);
  boards(CW, lowH, 0, ly, cz - CD / 2, Math.PI, RED);
  boards(CD, lowH, CW / 2, ly, cz, Math.PI / 2, RED);
  boards(CD, lowH, -CW / 2, ly, cz, -Math.PI / 2, RED);
  boards(CW, upH, 0, uy, cz - CD / 2, Math.PI, CREAM);
  boards(CD, upH, -CW / 2, uy, cz, -Math.PI / 2, CREAM);
  // right side: cream with a round porthole window
  boards(CD, upH, CW / 2, uy, cz, Math.PI / 2, CREAM);
  g.add(new THREE.TorusGeometry(0.15, 0.035, 6, 16), { m: M(CW / 2 + 0.03, uy, cz, 0, Math.PI / 2, 0), color: MINT, mat: [0, 0, 0, 1] });
  glow.add(new THREE.CircleGeometry(0.15, 12), { m: M(CW / 2 + 0.025, uy, cz, 0, Math.PI / 2, 0), color: [1, 0.72, 0.38], mat: [0, 0, 0, 1] });
  // front: two cream panels beside the window, header above
  boards(0.32, upH, -CW / 2 + 0.16, uy, cz + CD / 2, 0, CREAM);
  boards(0.32, upH, CW / 2 - 0.16, uy, cz + CD / 2, 0, CREAM);
  box(CW - 0.64, 0.14, 0.04, CREAM, 0, y0 + CH - 0.07, cz + CD / 2);
  // the window: glowing inside at night (a back panel), mullions and a mint frame
  glow.add(new THREE.PlaneGeometry(CW - 0.66, upH - 0.16), { m: M(0, uy - 0.05, cz + CD / 2 - 0.25), color: [1, 0.7, 0.36], mat: [0, 0, 0, 1] });
  box(CW - 0.6, 0.06, 0.18, MINT, 0, y0 + lowH + 0.03, cz + CD / 2 + 0.03);
  for (const s of [-1, 0, 1]) box(0.05, upH - 0.12, 0.06, MINT, s * (CW / 2 - 0.33), uy - 0.05, cz + CD / 2 + 0.01);
  box(CW - 0.6, 0.05, 0.06, MINT, 0, y0 + CH - 0.15, cz + CD / 2 + 0.01);
  // the shutter, propped open on two sticks: red with a cream frame
  const shz = cz + CD / 2 + 0.3;
  const SH = st.wall === st.upper ? st.trim : st.upper;
  g.add(new THREE.BoxGeometry(CW - 0.5, 0.05, 0.66), { m: M(0, y0 + CH + 0.06, shz, -0.34, 0, 0), flat: true, color: (lp) => (Math.abs(lp.x) > (CW - 0.5) / 2 - 0.05 || Math.abs(lp.z) > 0.28 ? SH : (Math.floor((lp.x + 1) * 9) % 2 ? ROOF : mul(ROOF, 0.92))), mat: [0, 0, 0, 1] });
  for (const s of [-1, 1]) box(0.03, 0.56, 0.03, WOOD_D, s * 0.52, y0 + CH - 0.2, cz + CD / 2 + 0.43, 0.5, 0, 0);
  // corner posts
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.09, CH + 0.02, 0.09, MINT, sx * CW / 2, y0 + CH / 2, cz + sz * CD / 2);
  // the door on the left side (mint, with a cream cross brace)
  box(0.04, 1.2, 0.55, MINT, -CW / 2 - 0.02, y0 + 0.62, cz + 0.1);
  box(0.05, 0.06, 0.5, CREAM, -CW / 2 - 0.035, y0 + 0.62, cz + 0.1, 0.9, 0, 0);
  box(0.06, 0.05, 0.05, YELLOW, -CW / 2 - 0.05, y0 + 0.6, cz + 0.32);

  // ---- Roof: red planks with cream barge boards and ridge.
  const slope = Math.atan2(rise, RD), slab = Math.hypot(RD, rise) + 0.14;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const t = (i + 0.5) / 9;
      const zz = cz + s * (RD / 2 - 0.02), yy = ry + rise / 2 + 0.03;
      const m = M(0, yy, zz, -s * slope, 0, 0).multiply(M(-RW / 2 + t * RW, 0, 0));
      g.add(new THREE.BoxGeometry(RW / 9 - 0.01, 0.05 + (i % 2) * 0.012, slab), { m, flat: true, color: (_lp, _wp, n) => (n.y > 0.3 ? shade(mix(ROOF, [1, 0.8, 0.7], 0.08), 0.06) : mul(ROOF, 0.6)), mat: [0, 0, 0, 1] });
    }
    // barge boards along the gable ends
    for (const e of [-1, 1]) {
      const m = M(e * (RW / 2 + 0.02), ry + rise / 2 + 0.02, cz + s * (RD / 2 - 0.02), -s * slope, 0, 0);
      g.add(new THREE.BoxGeometry(0.05, 0.1, slab + 0.02), { m, flat: true, color: CREAM, mat: [0, 0, 0, 1] });
    }
  }
  box(RW + 0.06, 0.08, 0.1, CREAM, 0, ry + rise + 0.07, cz);
  // gable ends: cream triangles with a red sunburst slit
  for (const s of [-1, 1]) {
    const sh = new THREE.Shape();
    sh.moveTo(-CD / 2 - 0.02, 0); sh.lineTo(CD / 2 + 0.02, 0); sh.lineTo(0, rise); sh.closePath();
    g.add(new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: false }), { m: M(s * (CW / 2) - 0.02, ry, cz, 0, Math.PI / 2, 0), color: (lp) => (Math.abs(lp.x) < 0.04 && lp.y > 0.1 && lp.y < 0.34 ? ROOF : (st.wall === st.upper ? st.trim : CREAM)), mat: [0, 0, 0, 0.95] });
  }

  // ---- Railing round the porch: cream posts, mint top rail.
  const rail = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(x1 - x0, z1 - z0);
    box(0.06, 0.05, len + 0.04, MINT, (x0 + x1) / 2, DECK + 0.64, (z0 + z1) / 2, 0, ang, 0);
    box(0.04, 0.035, len, CREAM, (x0 + x1) / 2, DECK + 0.32, (z0 + z1) / 2, 0, ang, 0);
    const n = Math.max(1, Math.round(len / 0.22));
    for (let i = 0; i <= n; i++) { const t = i / n; box(0.035, 0.6, 0.035, CREAM, x0 + (x1 - x0) * t, DECK + 0.33, z0 + (z1 - z0) * t); }
  };
  rail(-1.22, 0.4, -1.22, 1.27);
  rail(1.22, 0.4, 1.22, 1.27);
  rail(-0.52, 1.27, 1.22, 1.27);

  // ---- Ramp down to the sand, with cleats and a rope rail.
  const rampM = M(-0.88, DECK, 1.28, rAng, 0, 0);
  for (let i = 0; i < 18; i++) g.add(new THREE.BoxGeometry(0.62, 0.05, RL / 18 - 0.012), { m: rampM.clone().multiply(M(0, 0, (i + 0.5) * RL / 18)), flat: true, color: shade(WOOD, 0.1), mat: [0, 0, 0, 1] });
  for (let i = 1; i < 9; i++) g.add(new THREE.BoxGeometry(0.58, 0.035, 0.04), { m: rampM.clone().multiply(M(0, 0.045, (i / 9) * RL)), color: WOOD_D, mat: [0, 0, 0, 1] });
  for (const sx of [-0.58, -1.18]) {
    box(0.06, 0.9, 0.06, WOOD_D, sx, 0.3, rampFoot.z - 0.05, 0, 0, 0, 0.8);
    const top = V3(sx, DECK + 0.62, 1.27), mid = V3(sx, DECK * 0.5 + 0.55, (1.27 + rampFoot.z) / 2), end = V3(sx, 0.72, rampFoot.z - 0.05);
    g.add(tube(curve(top, mid, end, 8), new Array(9).fill(0.02), 5, false), { color: ROPE, mat: [0, 0, 0, 1] });
  }

  // ---- Life ring on the side wall, rescue tube on the rail.
  for (let q = 0; q < 8; q++) {
    g.add(new THREE.TorusGeometry(0.21, 0.065, 8, 4, Math.PI / 4), { m: M(CW / 2 + 0.1, y0 + 0.36, cz + 0.08, 0, Math.PI / 2, 0).multiply(M(0, 0, 0, 0, 0, (q * Math.PI) / 4)), color: q % 2 ? RING_WHITE : RING_RED, mat: [0, 0, 0, 1] });
  }
  g.add(new THREE.TorusGeometry(0.28, 0.012, 4, 24), { m: M(CW / 2 + 0.11, y0 + 0.36, cz + 0.08, 0, Math.PI / 2, 0), color: ROPE, mat: [0, 0, 0, 1] });
  g.add(tube([V3(1.25, DECK + 0.62, 0.55), V3(1.27, DECK + 0.3, 0.6), V3(1.27, DECK + 0.05, 0.75)], [0.06, 0.065, 0.06], 7, true), { color: ORANGE, mat: [0, 0, 0, 1] });

  // ---- Chalkboard leaning on a stilt, a teal bench and potted plants on the porch.
  box(0.68, 0.52, 0.025, C(0x7a5a3a), 1.3, 0.34, 1.165, -0.18, -0.35, 0);
  box(0.92, 0.05, 0.3, TEAL, 0.45, DECK + 0.3, 0.72);
  for (const s of [-1, 1]) box(0.05, 0.25, 0.26, TEAL, 0.45 + s * 0.38, DECK + 0.17, 0.72);
  const pot = (x: number, y: number, z: number, s: number, flower: RGB | null) => {
    g.add(new THREE.CylinderGeometry(0.11 * s, 0.08 * s, 0.18 * s, 8, 1), { m: M(x, y + 0.09 * s, z), color: (lp) => (lp.y > 0.06 * s ? mul(TERRA, 1.1) : TERRA), mat: [0, 0, 0, 1] });
    const leaf = C(0x4f8a3a);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * 6.28 + r();
      g.add(new THREE.IcosahedronGeometry(0.09 * s, 0), { m: M(x + Math.cos(a) * 0.05 * s, y + 0.24 * s + r() * 0.05 * s, z + Math.sin(a) * 0.05 * s), flat: true, color: (_lp, _wp, n) => mix(mul(leaf, 0.55), mix(leaf, [0.8, 1, 0.5], 0.2), n.y * 0.5 + 0.5), mat: [0.3, 0.4, 0, 1] });
    }
    if (flower) for (let k = 0; k < 5; k++) {
      const a = r() * 6.28;
      g.add(new THREE.OctahedronGeometry(0.035 * s, 0), { m: M(x + Math.cos(a) * 0.08 * s, y + 0.3 * s + r() * 0.06 * s, z + Math.sin(a) * 0.08 * s), color: flower, mat: [0.3, 0.6, 0, 1], flat: true });
    }
  };
  pot(-0.9, DECK + 0.04, 0.95, 1.2, st.pots[0]);
  pot(0.95, DECK + 0.04, 1.05, 1.0, st.pots[1]);
  pot(1.0, DECK + 0.04, 0.5, 0.9, st.pots[2]);
  pot(-1.35, 0, 2.6, 1.3, st.pots[3]);

  // ---- Something leaning on the front-right stilt: a surfboard, a pair of oars or a paddle.
  if (st.lean === "surf") {
    const sb = new THREE.SphereGeometry(1, 16, 8);
    const [a, b] = st.board;
    g.add(sb, {
      m: M(1.18, 0.95, 1.12, 0.12, -0.25, -0.15).multiply(M(0, 0, 0, 0, 0, 0, 0.24, 1.05, 0.035)),
      color: (lp) => (Math.abs(lp.x) < 0.12 ? b : lp.y > 0.82 ? b : a), mat: [0, 0, 0, 1],
    });
  } else {
    const pair = st.lean === "oars" ? [-0.14, 0.14] : [0];
    for (const o of pair) {
      const foot = V3(1.32 + o, 0.02, 1.25), top = V3(1.08 + o * 0.6, 2.0, 1.02);
      g.add(tube([foot, top], [0.028, 0.028], 6, true), { color: WOOD, mat: [0, 0, 0, 1] });
      const bl = st.lean === "oars" ? 0.5 : 0.42;
      g.add(new THREE.SphereGeometry(1, 10, 6), {
        m: M(foot.x + (top.x - foot.x) * 0.08, foot.y + bl * 0.55, foot.z + (top.z - foot.z) * 0.08, 0.12, -0.3 + o, -0.1).multiply(M(0, 0, 0, 0, 0, 0, 0.11, bl * 0.55, 0.025)),
        color: (lp) => (lp.y < -0.55 ? st.board[1] : st.board[0]), mat: [0, 0, 0, 1],
      });
    }
  }

  // ---- Flagpole on the roof, bunting from the roof corner to a post.
  box(0.035, 1.25, 0.035, CREAM, CW / 2 - 0.15, ry + rise + 0.55, cz);
  g.add(new THREE.SphereGeometry(0.035, 6, 4), { m: M(CW / 2 - 0.15, ry + rise + 1.19, cz), color: YELLOW, mat: [0, 0, 0, 1] });
  {
    const a = V3(-RW / 2, ry + 0.02, cz + RD / 2 + 0.05), b = V3(-2.6, 1.9, 2.4);
    box(0.06, 2.4, 0.06, CREAM, b.x, 0.85, b.z);
    const mid = a.clone().lerp(b, 0.5); mid.y -= 0.35;
    const line = curve(a, mid, b, 14);
    g.add(tube(line, line.map(() => 0.006), 3, false), { color: ROPE, mat: [0, 0, 0, 1] });
    const cols = [RED, CREAM, MINT, YELLOW, ORANGE, TEAL];
    for (let i = 1; i < line.length - 1; i++) {
      const p = line[i], c = cols[i % cols.length];
      const d = line[i + 1].clone().sub(line[i - 1]).normalize().multiplyScalar(0.07);
      g.tris([p.x - d.x, p.y, p.z - d.z, p.x + d.x, p.y, p.z + d.z, p.x, p.y - 0.15, p.z], [c, c, mul(c, 0.9)], [0.4, 0.5, 0, 1]);
    }
  }

  // ---- A lamp over the door.
  box(0.04, 0.04, 0.24, WOOD_D, -CW / 2 - 0.12, y0 + 1.42, cz + 0.1, 0, Math.PI / 2, 0);
  glow.add(new THREE.SphereGeometry(0.06, 8, 6), { m: M(-CW / 2 - 0.24, y0 + 1.33, cz + 0.1), color: [1, 0.8, 0.45], mat: [0, 0, 0, 1] });
  g.add(new THREE.ConeGeometry(0.09, 0.08, 8, 1, true), { m: M(-CW / 2 - 0.24, y0 + 1.41, cz + 0.1), color: TEAL, mat: [0, 0, 0, 1] });
  return { g, glow };
  }

  let style = STYLES.dunes;
  const first = build(style);
  const mesh = new THREE.Mesh(first.g.build(), mats.land);
  mesh.name = "hut";
  const glowMesh = new THREE.Mesh(first.glow.build(), mats.glow);
  glowMesh.name = "hut-glow";
  group.add(mesh, glowMesh);

  // The sign and chalkboard: one small painted texture.
  const tex = new THREE.CanvasTexture(signCanvas());
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const signMat = new THREE.ShaderMaterial({ vertexShader: signVertex, fragmentShader: signFragment, uniforms: { ...u, uMap: { value: tex } } });
  {
    const pos: number[] = [], uv: number[] = [], nor: number[] = [];
    const v = new THREE.Vector3();
    for (const s of sign) {
      const corners = [[-0.5, -0.5, 0, s.v0], [0.5, -0.5, 1, s.v0], [0.5, 0.5, 1, s.v1], [-0.5, 0.5, 0, s.v1]];
      const n = V3(0, 0, 1).transformDirection(s.m);
      for (const k of [0, 1, 2, 0, 2, 3]) {
        const [x, y, uu, vv] = corners[k];
        v.set(x * s.w, y * s.h, 0.02).applyMatrix4(s.m);
        pos.push(v.x, v.y, v.z); uv.push(uu, vv); nor.push(n.x, n.y, n.z);
      }
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    sg.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    sg.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    const sm = new THREE.Mesh(sg, signMat);
    sm.name = "hut-sign";
    group.add(sm);
  }

  // The flag: red over yellow, flapping (CPU, a few dozen vertices).
  const flagGeo = new THREE.PlaneGeometry(0.62, 0.38, 12, 4);
  const fc: number[] = [], fm: number[] = [];
  const fp = flagGeo.attributes.position;
  for (let i = 0; i < fp.count; i++) { const c = fp.getY(i) > 0 ? style.flag[0] : style.flag[1]; fc.push(...c); fm.push(0, 0.5, 0, 1); }
  flagGeo.setAttribute("color", new THREE.Float32BufferAttribute(fc, 3));
  flagGeo.setAttribute("aMat", new THREE.Float32BufferAttribute(fm, 4));
  const flag = new THREE.Mesh(flagGeo, mats.land);
  flag.name = "hut-flag";
  flag.position.set(CW / 2 - 0.15, ry + rise + 0.96, cz);
  group.add(flag);
  group.scale.setScalar(HUT_SCALE);
  const flagBase = (flagGeo.attributes.position.array as Float32Array).slice();
  for (const m of [mesh, glowMesh, flag]) { m.castShadow = true; }

  const lights: GlowLight[] = [
    { x: 0, y: 0, z: 0, color: new THREE.Color(1, 0.72, 0.4).multiplyScalar(1.8), radius: 3.2, power: 0 },
    { x: 0, y: 0, z: 0, color: new THREE.Color(1, 0.66, 0.34).multiplyScalar(1.6), radius: 3.4, power: 0 },
  ];
  const lampLocal = [V3(-CW / 2 - 0.24, y0 + 1.3, cz + 0.1), V3(0, y0 + lowH + 0.3, cz + CD / 2 + 0.3)];

  const boxW = new THREE.Box3();
  const tmp = new THREE.Vector3();
  return {
    group, rampFoot, lights,
    get box() {
      group.updateMatrixWorld(true);
      // the solid part: deck, cabin and roof, edge to edge (the stilts below cast their own
      // shadows through the shadow map; the renderer adds the ramp and flag for the camera)
      const local = new THREE.Box3(new THREE.Vector3(-1.32, DECK - 0.08, -1.08), new THREE.Vector3(1.32, ry + rise + 0.12, 1.34));
      return boxW.copy(local).applyMatrix4(group.matrixWorld);
    },
    setQuality() { /* the hut is cheap at every quality */ },
    setBeach(beach) {
      const st = STYLES[beach];
      if (st === style) return;
      style = st;
      const b = build(st);
      mesh.geometry.dispose(); mesh.geometry = b.g.build();
      glowMesh.geometry.dispose(); glowMesh.geometry = b.glow.build();
      const col = flagGeo.attributes.color;
      for (let i = 0; i < col.count; i++) { const c = flagBase[i * 3 + 1] > 0 ? st.flag[0] : st.flag[1]; col.setXYZ(i, c[0], c[1], c[2]); }
      col.needsUpdate = true;
    },
    update(t, wx, wz, dark = 0) {
      const ws = Math.hypot(wx, wz);
      const p = flagGeo.attributes.position.array as Float32Array;
      for (let i = 0; i < p.length; i += 3) {
        const x0 = flagBase[i] + 0.31;
        p[i] = x0;
        p[i + 2] = Math.sin(x0 * 9 - t * (5 + ws)) * 0.05 * x0 * (0.6 + ws * 0.15);
        p[i + 1] = flagBase[i + 1] - x0 * x0 * Math.max(0, 0.25 - ws * 0.04);
      }
      flagGeo.attributes.position.needsUpdate = true;
      flagGeo.computeVertexNormals();
      flag.rotation.y = Math.atan2(-wz, wx) * 0.9 - group.rotation.y;
      group.updateMatrixWorld();
      lights.forEach((l, i) => {
        tmp.copy(lampLocal[i]).applyMatrix4(group.matrixWorld);
        l.x = tmp.x; l.y = tmp.y; l.z = tmp.z;
        l.power = 0.9 + 0.1 * Math.sin(t * 7 + i * 3); // the renderer scales by darkness
      });
    },
    dispose() {
      mesh.geometry.dispose(); glowMesh.geometry.dispose(); flagGeo.dispose();
      signMat.dispose(); tex.dispose();
      (group.children.find((c) => c.name === "hut-sign") as THREE.Mesh | undefined)?.geometry.dispose();
    },
  };
}
