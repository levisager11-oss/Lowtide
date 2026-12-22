// Dressing a beach: where every plant, stone, tree, post and bird goes. Deterministic from the
// beach's seed. Produces geometry for world.ts to wrap in meshes.
import * as THREE from "three";
import { HALF, LOW_TIDE, Z_MAX, Z_MID, HALF_Z } from "../../core/constants";
import { beachProfile, riverLine } from "../../core/beachProfile";
import type { BeachId } from "../../core/catalog";
import { fbm2, hash2, rng } from "../../core/noise";
import { C, Geo, mix, mul, V3, vary, type RGB } from "./geo";
import { Instances } from "./kit";
import { DRESSINGS, type Dressing, type PlantKind, type SeaKind, type Species } from "./beaches";
import * as P from "./plants";
import { banana, birch, bush, palm, pine } from "./trees";
import { basalt, boulder } from "./rocks";
import { setWoodDetail, boardwalk, driftwood, groynes, jetty, lamp, lobsterPots, perch, ropeFence, rowingBoat, signpost } from "./wood";
import { duneRidge, farTrees, headland, islet, lighthouse, seaStack, thicket, volcano } from "./far";
import { LOOKS } from "../looks";
import { LIFE } from "./life";
import { beachBall, coconut, deckChair, parasol, towel } from "./camp";

export interface KitOut { name: string; base: THREE.BufferGeometry; inst: Instances; sea: boolean; }
export interface LampOut { at: THREE.Vector3; color: THREE.Color; radius: number; phase: number; }

export interface Dressed {
  kits: KitOut[];
  /** Static scenery near the plot (casts shadows on it), and further away. */
  near: THREE.BufferGeometry;
  far: THREE.BufferGeometry;
  glow: THREE.BufferGeometry;
  lava: THREE.BufferGeometry | null;
  blobs: number[];
  lamps: LampOut[];
  life: Instances;
  /** Lighthouse lamp (for its glow sprite and beam) */
  beacon: THREE.Vector3 | null;
  crater: THREE.Vector3 | null;
}

interface Hole { x: number; z: number; r: number; }
interface Seg { a: THREE.Vector2; b: THREE.Vector2; w: number; }

export interface DressCtx {
  hut: { x: number; z: number; yaw: number; rampFoot: THREE.Vector2; box: THREE.Box3 };
}

const distSeg = (x: number, z: number, s: Seg): number => {
  const ab = s.b.clone().sub(s.a), ap = new THREE.Vector2(x - s.a.x, z - s.a.y);
  const t = Math.max(0, Math.min(1, ap.dot(ab) / ab.lengthSq()));
  return Math.hypot(x - (s.a.x + ab.x * t), z - (s.a.y + ab.y * t));
};

/** The colours of the parasol and the chairs: canopy, its other stripe, the second chair. */
const CREAM = C(0xf8f0e0);
const CAMP: Record<BeachId, [RGB, RGB, RGB]> = {
  dunes: [C(0xf05a3c), CREAM, C(0x1fa0a8)], lagoon: [C(0x18a8b0), CREAM, C(0xffa02a)], nordic: [C(0x2a5a86), CREAM, C(0xc8442f)],
  moonlit: [C(0x4a5ac8), CREAM, C(0xf6c445)], volcanic: [C(0xffb02a), CREAM, C(0xd8402a)], coral: [C(0xf2608a), CREAM, C(0x28b0a8)], delta: [C(0xf6b030), CREAM, C(0x1f7a8a)],
};

/** The animals of each beach (tints; reef fish wear black bands over theirs). */
const F = LIFE.reeffish, S = LIFE.fish;
const FLAMINGO = C(0xff8a9a), EGRET = C(0xf4f4f0), HERON = C(0x9aa8b8);
const WILD: Record<BeachId, { fish: [number, RGB[]][]; wader: RGB | null; turtle: boolean; ray: boolean; dolphins: number; parrots: number }> = {
  dunes: { fish: [[S, [C(0x2a7af0), C(0xffa828)]], [F, [C(0xffd428), C(0xffffff)]]], wader: FLAMINGO, turtle: true, ray: false, dolphins: 3, parrots: 2 },
  lagoon: { fish: [[F, [C(0xffd428), C(0xffffff), C(0xff8a2a)]], [S, [C(0x2a6af8), C(0xffb82a), C(0x2ad0c0)]]], wader: FLAMINGO, turtle: true, ray: true, dolphins: 2, parrots: 3 },
  nordic: { fish: [[S, [C(0x9ab0bc), C(0xc8a060)]]], wader: HERON, turtle: false, ray: false, dolphins: 0, parrots: 0 },
  moonlit: { fish: [[S, [C(0x9ac8ff), C(0xc8d8ff)]], [F, [C(0xdce8ff)]]], wader: EGRET, turtle: true, ray: true, dolphins: 3, parrots: 0 },
  volcanic: { fish: [[F, [C(0xff6a2a), C(0xffc82a)]], [S, [C(0xff4a3a), C(0xffa02a)]]], wader: null, turtle: true, ray: true, dolphins: 0, parrots: 3 },
  coral: { fish: [[F, [C(0xffd428), C(0xff8ab0), C(0xffffff)]], [S, [C(0x4a7af8), C(0xff9a4a), C(0xb06af0)]]], wader: FLAMINGO, turtle: true, ray: true, dolphins: 2, parrots: 2 },
  delta: { fish: [[S, [C(0xff9a3a), C(0xd8c090)]]], wader: EGRET, turtle: false, ray: false, dolphins: 0, parrots: 0 },
};

export function dressBeach(beach: BeachId, q: number, cx: DressCtx): Dressed {
  setWoodDetail(q);
  const D: Dressing = DRESSINGS[beach];
  const r = rng(D.seed);
  const G = (x: number, z: number) => beachProfile(beach, x, z);
  const holes: Hole[] = [];
  const segs: Seg[] = [];
  const blobs: number[] = [];
  // Soft contact shadows, only where the renderer's shadow maps don't reach: everywhere on low,
  // beyond its wide cascade (about x -23..21, z -21..12) on medium and high.
  const blob = (x: number, z: number, rad: number, k = 0.55, sq = 1) => {
    if (q > 0 && x > -HALF - 17 && x < HALF + 15 && z > -HALF - 15 && z < Z_MAX + 3) return;
    blobs.push(x, G(x, z) + 0.012, z, rad, k, sq);
  };
  const free = (x: number, z: number, pad = 0) => {
    for (const h of holes) if (Math.hypot(x - h.x, z - h.z) < h.r + pad) return false;
    for (const s of segs) if (distSeg(x, z, s) < s.w + pad) return false;
    return true;
  };
  // The delta's river: nothing grows or stands in its valley.
  if (beach === "delta") {
    let last: THREE.Vector2 | null = null;
    for (const p of riverLine()) {
      if (p.x > -HALF + 0.2 || p.x < -72) continue;
      const v = new THREE.Vector2(p.x, p.z);
      if (last && v.distanceTo(last) < 1) continue;
      if (last) segs.push({ a: last, b: v, w: 1.35 });
      last = v;
    }
  }
  // The plot reaches from z = -HALF out under the sea to Z_MAX: nothing fixed stands on it.
  const plotDist = (x: number, z: number) => Math.hypot(Math.max(0, Math.abs(x) - HALF), Math.max(0, Math.abs(z - Z_MID) - HALF_Z));
  const inPlot = (x: number, z: number, m: number) => Math.abs(x) < HALF + m && Math.abs(z - Z_MID) < HALF_Z + m;

  const near = new Geo(), far = new Geo(), glow = new Geo();
  let lava: Geo | null = null;
  const embers = beach === "volcanic";
  /** A glowing crack in the ground: a jagged seam of embers running out from (x, z). */
  const crack = (x: number, z: number, a: number, len: number, w: number) => {
    if (!embers) return;
    let px = x, pz = z, dir = a;
    const n = 6;
    for (let i = 0; i < n; i++) {
      dir += (r() - 0.5) * 1.1;
      const qx = px + Math.cos(dir) * len / n, qz = pz + Math.sin(dir) * len / n;
      if (inPlot(qx, qz, 0.4)) return;
      const w0 = w * (1 - i / n), w1 = w * (1 - (i + 1) / n) + 0.004;
      const sx = -Math.sin(dir), sz = Math.cos(dir);
      const y0 = G(px, pz) + 0.04, y1 = G(qx, qz) + 0.04;
      const hot: RGB = [0.5, 0.13, 0.02], warm: RGB = [0.3, 0.045, 0.01];
      glow.tris([px - sx * w0, y0, pz - sz * w0, qx - sx * w1, y1, qz - sz * w1, qx + sx * w1, y1, qz + sz * w1,
        px - sx * w0, y0, pz - sz * w0, qx + sx * w1, y1, qz + sz * w1, px + sx * w0, y0, pz + sz * w0],
      [warm, warm, warm, warm, warm, warm].map((c, k) => (k % 3 === 0 ? hot : c)), [0, 0, 0, 1], [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]);
      px = qx; pz = qz;
    }
  };
  const lamps: LampOut[] = [];
  const life = new Instances();
  const WARM = new THREE.Color(1.0, 0.62, 0.28), LANTERN = new THREE.Color(1.0, 0.75, 0.42);
  const addLamp = (at: THREE.Vector3, kind: "torch" | "lantern", radius = 4) => {
    lamps.push({ at, color: (kind === "torch" ? WARM : LANTERN).clone().multiplyScalar(kind === "torch" ? 2.4 : 1.9), radius, phase: r() * 10 });
  };
  const nearOrFar = (x: number, z: number) => (Math.hypot(x, z) < HALF + 9 ? near : far);
  /** Build something with `fn`, then grow it by `k` about `at` (toy scale). */
  const grow = (gs: Geo[], at: THREE.Vector3, k: number, fn: () => void) => {
    const marks = gs.map((g) => g.vertices);
    fn();
    gs.forEach((g, i) => g.scaleFrom(marks[i], at, k));
  };
  /** A torch or lantern at toy scale (about the size of the ones players place); returns the flame. */
  const lampAt = (foot: THREE.Vector3, kind: "torch" | "lantern", h = 0.78) => {
    let at = foot;
    grow([near, glow], foot, 1.4, () => { at = lamp(near, glow, foot, kind, h); });
    return foot.clone().add(at.clone().sub(foot).multiplyScalar(1.4));
  };

  // ---- The hut area and the boardwalk down to the plot's back corner.
  const hb = cx.hut.box;
  holes.push({ x: cx.hut.x, z: cx.hut.z, r: Math.hypot(hb.max.x - hb.min.x, hb.max.z - hb.min.z) * 0.5 + 0.3 });
  const foot = cx.hut.rampFoot;
  segs.push({ a: new THREE.Vector2(cx.hut.x, cx.hut.z), b: foot.clone(), w: 1.2 });
  const walk = [new THREE.Vector2(hb.min.x - 2.6, hb.min.z - 6), new THREE.Vector2(hb.min.x - 1.6, hb.min.z - 1.5), new THREE.Vector2(foot.x - 1.2, foot.y - 1.6), new THREE.Vector2(foot.x + 0.2, foot.y + 0.9), new THREE.Vector2(-HALF - 0.9, -HALF + 1.7)];
  boardwalk(near, walk, 1.6, G, r);
  for (let i = 0; i < walk.length - 1; i++) segs.push({ a: walk[i], b: walk[i + 1], w: 1.0 });
  // torches along the walk
  const lampKind = D.lamp;
  for (const [i, t, sd] of [[1, 0.35, 1], [2, 0.6, -1], [3, 0.95, 1]] as const) {
    const a = walk[i], b = walk[i + 1];
    const p = a.clone().lerp(b, t);
    const d = b.clone().sub(a).normalize();
    const x = p.x + d.y * sd * 1.15, z = p.y - d.x * sd * 1.15;
    const at = lampAt(V3(x, G(x, z) - 0.03, z), lampKind);
    addLamp(at, lampKind, 3.2);
    blob(x, z, 0.3);
  }
  // signpost where the walk meets the beach
  const sp = V3(-HALF - 2.1, 0, -HALF + 0.1); sp.y = G(sp.x, sp.z) - 0.03;
  grow([near], sp, 1.45, () => signpost(near, sp, 0.6, r));
  holes.push({ x: sp.x, z: sp.z, r: 0.6 });
  blob(sp.x, sp.z, 0.45);

  // ---- Rope fence along the dune foot behind the plot.
  const fence = [new THREE.Vector2(-HALF + 0.5, -HALF - 5.0), new THREE.Vector2(3, -HALF - 5.8), new THREE.Vector2(HALF + 3.6, -HALF - 4.8), new THREE.Vector2(HALF + 7.5, -HALF - 2.8)];
  ropeFence(near, fence, G, r);
  for (let i = 0; i < fence.length - 1; i++) segs.push({ a: fence[i], b: fence[i + 1], w: 0.35 });

  // ---- Boat, pots, driftwood on the +x side of the plot.
  const bx = HALF + 5.4, bz = -1.0;
  const boatAt = V3(bx, G(bx, bz), bz);
  grow([near], boatAt, 1.6, () => rowingBoat(near, boatAt, 0.35, D.boat.hull, D.boat.stripe, r, D.boat.upturned));
  holes.push({ x: bx, z: bz, r: 2.5 });
  blob(bx, bz, 2.2, 0.6, 1.8);
  const lx = HALF + 6.6, lz = -5.4;
  const potsAt = V3(lx, G(lx, lz), lz);
  grow([near], potsAt, 1.7, () => lobsterPots(near, potsAt, -0.4, r));
  holes.push({ x: lx + 0.5, z: lz, r: 1.7 });
  blob(lx + 0.5, lz, 1.5, 0.5);
  const dwx = -HALF - 2.8, dwz = 1.0;
  const dwAt = V3(dwx, G(dwx, dwz) - 0.02, dwz);
  grow([near], dwAt, 1.6, () => driftwood(near, dwAt, 0.5, 1.8, r));
  holes.push({ x: dwx, z: dwz, r: 1.5 });
  blob(dwx, dwz, 1.45, 0.4, 0.35);

  // ---- Somebody's place on the beach, left of the plot: parasol, deck chairs, towel, ball.
  {
    const [a, b, c] = CAMP[beach], px = -HALF - 6.4, pz = -1.7, s = 1.45;
    const on = (x: number, z: number, y = 0) => V3(x, G(x, z) + y, z);
    parasol(near, on(px, pz), s, 0.7, a, b, q);
    deckChair(near, on(px + 1.15, pz + 1.05), s, 0.35, b, a, q);
    deckChair(near, on(px - 0.75, pz + 1.45), s, 0.02, c, b, q);
    towel(near, px + 0.2, pz + 3.9, s, 0.55, G, a, b, q);
    beachBall(near, on(px - 1.9, pz + 3.0), 0.3, [a, c, C(0xf6c445)], q);
    coconut(near, on(px + 0.35, pz + 0.75, -0.01), s * 1.25, q);
    holes.push({ x: px + 0.2, z: pz + 1.3, r: 2.5 }, { x: px + 0.4, z: pz + 3.8, r: 1.7 }, { x: px - 1.9, z: pz + 3.0, r: 0.5 });
    blob(px + 0.2, pz + 0.6, 1.9, 0.5); blob(px - 1.9, pz + 3.0, 0.4, 0.5);
  }

  // ---- Groynes or a jetty into the sea on the +x side; a perch on the other.
  const gullSpots: THREE.Vector3[] = [];
  if (D.groynes) {
    const a = new THREE.Vector2(HALF + 8.2, -1.5), b = new THREE.Vector2(HALF + 10, HALF + 15);
    const tops = groynes(near, a, b, G, r);
    segs.push({ a, b, w: 0.6 });
    tops.forEach((t, i) => { if (i % 5 === 2) gullSpots.push(t); });
  }
  if (D.jetty) {
    const a = new THREE.Vector2(HALF + 7.2, -2.5), b = new THREE.Vector2(HALF + 8.8, HALF + 10.5);
    const deck = 0.95;
    const spots = jetty(near, a, b, deck, G, r);
    segs.push({ a, b, w: 1.6 });
    const end = V3(b.x - 0.8, deck + 0.04, b.y - 0.3);
    addLamp(lampAt(end, "lantern", 0.95), "lantern", 3.6);
    const mid = a.clone().lerp(b, 0.45);
    addLamp(lampAt(V3(mid.x + 0.85, deck + 0.04, mid.y), "lantern", 0.9), "lantern", 3.4);
    gullSpots.push(spots[spots.length - 1], spots[2]);
  }
  if (D.perch) {
    const px = -HALF - 6, pz = HALF + 5.5;
    const pAt = V3(px, G(px, pz), pz);
    let pt = pAt;
    grow([near], pAt, 1.5, () => { pt = perch(near, px, pz, G); });
    gullSpots.push(pAt.clone().add(pt.clone().sub(pAt).multiplyScalar(1.5)));
  }

  // ---- Rocks: groups at the sides, on the beach and in the shallows; pebbles around them.
  const pebbles = new Instances();
  const rockGroups: [number, number, number][] = [
    [-HALF - 4.6, -1.2, 1.1], [-HALF - 3.4, 3.8, 0.8], [HALF + 2.6, 4.0, 0.9], [-HALF - 7.5, 7.5, 1.4], [HALF + 11, 6.5, 1.6],
    [-HALF - 10, -4, 1.2], [HALF + 10, -6, 1.0], [-3.5, HALF + 7.5, 0.7], [4.5, HALF + 9.5, 0.9], [-HALF - 14, 2, 2.0], [HALF + 15, 1, 1.8],
  ];
  if (beach === "volcanic") rockGroups.push([-HALF - 1.4, -2.2, 0.55], [HALF + 1.8, -3.6, 0.6], [-2.6, -HALF - 2.1, 0.5], [3.4, -HALF - 2.9, 0.55]);
  rockGroups.forEach(([x, z, s0], gi) => {
    const s = s0 * 1.5;
    if (!free(x, z, s * 0.5)) return;
    const g = Math.hypot(x, z) < HALF + 9 ? near : far;
    const y = G(x, z);
    boulder(g, V3(x, y, z), s, D.seed + gi * 7, D.rock, { tall: 0.4 + hash2(gi, 1, D.seed) * 0.3, detail: [3, 5, 7][q] });
    holes.push({ x, z, r: s * 0.6 });
    if (y > LOW_TIDE - 0.1) blob(x, z, s * 0.85, 0.6);
    // volcanic rocks still smoulder: seams of embers running out from their feet
    if (embers && y > LOW_TIDE + 0.15) for (let k = 0; k < 3; k++) { const a = r() * 6.28; crack(x + Math.cos(a) * s * 0.75, z + Math.sin(a) * s * 0.75, a, s * (0.9 + r() * 0.9), 0.035 + s * 0.02); }
    const k = 2 + Math.floor(r() * 3);
    for (let i = 0; i < k; i++) {
      const a = r() * 6.28, d = s * (0.55 + r() * 0.4);
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (inPlot(px, pz, 0.5)) continue;
      const ss = s * (0.25 + r() * 0.3);
      boulder(g, V3(px, G(px, pz), pz), ss, D.seed + gi * 7 + i + 100, D.rock, { tall: 0.35 + r() * 0.25, detail: [1, 3, 4][q] });
      if (G(px, pz) > LOW_TIDE) blob(px, pz, ss * 0.8, 0.5);
    }
    for (let i = 0; i < 14; i++) {
      const a = r() * 6.28, d = s * (0.5 + r() * 1.3);
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (inPlot(px, pz, 0.3)) continue;
      const sc = (0.06 + r() * 0.12) * 1.8;
      pebbles.push(px, G(px, pz) - sc * 0.15, pz, r() * 6.28, sc, sc, 0, Math.floor(r() * 2), vary(D.pebble[Math.floor(r() * D.pebble.length)], r(), 0.1));
    }
    if (s > 1 && gi < 6 && D.gulls > 0 && gi % 2 === 0) gullSpots.push(V3(x, y + s * 0.6, z));
  });
  // and a few more seams of embers in the dark sand round the plot
  if (embers) for (let i = 0; i < 14; i++) {
    const x = (r() < 0.5 ? -1 : 1) * (HALF + 1.2 + r() * 7), z = -HALF - 4 + r() * 6.5;
    if (free(x, z, 0.4)) crack(x, z, r() * 6.28, 1.2 + r() * 1.6, 0.05 + r() * 0.03);
  }
  if (D.basalt) {
    for (const [x, z, s0] of [[HALF + 4.5, HALF + 3.2, 1.6], [-HALF - 3.5, HALF + 5, 2.0], [1.5, HALF + 9.5, 1.4], [HALF + 9.5, HALF + 8, 2.2]] as const) {
      const s = s0 * 1.4;
      basalt(nearOrFar(x, z), V3(x, G(x, z), z), s, Math.round(x * 13 + z), D.rock, 1.0 + s * 0.3);
    }
  }

  // ---- Trees and big bushes.
  for (const t of D.trees) {
    for (const [x0, z0, h0] of t.spots) {
      // tall trees stand beyond the camera's widest orbit (it must never fly through a crown or
      // have a trunk fill the screen): zoomed right out and looking low over the beach it is about
      // 34 m from a focus up to 6.7 m off the plot's centre
      let x = x0, z = z0;
      const tall = t.kind === "pine" || t.kind === "birch" || t.kind === "rowan";
      const rd = Math.hypot(x, z - 0.4);
      const ring = 42;
      if (tall && rd > 11 && rd < ring) { x *= ring / rd; z = 0.4 + (z - 0.4) * ring / rd; }
      // and nothing big where the title's camera sits: low over the land side, looking back across
      // the castle from the right (yaw 0.55..1.3 around the castle)
      const ty = Math.atan2(x, -(z + 0.8)), tl = Math.hypot(x, z + 0.8);
      if (ty > 0.4 && ty < 1.45 && tl > 4 && tl < 45) continue;
      // trees grow a little (toy scale), bushes more; none in the hut's way
      const h = h0 * (t.kind === "bush" ? 1.5 : t.kind === "banana" ? 1.4 : 1.2);
      const pad = t.kind === "bush" ? h * 0.9 : 1.2;
      if (x > hb.min.x - pad - 1 && x < hb.max.x + pad + 1 && z > hb.min.z - pad - 1 && z < hb.max.z + pad + 3) continue;
      if (!free(x, z, t.kind === "bush" ? h * 0.6 : 0.4)) continue;
      const g = nearOrFar(x, z);
      const at = V3(x, G(x, z), z);
      const lean = new THREE.Vector2(-x * 0.012 + (r() - 0.5) * 0.15, 0.12 + (r() - 0.5) * 0.1);
      // (Each tree has its own stream of chance, so the picture level changes how finely it is
      // drawn, never where the next one stands.)
      const tr = rng(D.seed + Math.round(x0 * 31 + z0 * 17)), away = Math.hypot(x, z) > 24, tq = away ? Math.min(q, 1) : q;
      if (t.kind === "pine") pine(g, at, h, lean, tr, t.leaf, tq);
      else if (t.kind === "palm") palm(g, at, h, new THREE.Vector2(lean.x * 2.4, 0.2 + tr() * 0.12), tr, t.leaf, q, away);
      else if (t.kind === "birch") birch(g, at, h, tr, t.leaf, undefined, tq);
      else if (t.kind === "rowan") birch(g, at, h, tr, t.leaf, t.flowers, tq);
      else if (t.kind === "bush") bush(g, at, h, tr, t.leaf, t.flowers, Math.round(h * (t.bloom === "bougain" ? 46 : t.bloom === "hibiscus" ? 15 : 24)), tq, t.bloom);
      else if (t.kind === "banana") banana(g, at, h, tr, t.leaf, tq);
      const foot = t.kind === "bush" ? h * 0.9 : t.kind === "banana" ? h * 0.35 : h * 0.12;
      holes.push({ x, z, r: foot });
      blob(x, z, t.kind === "bush" ? h * 1.1 : t.kind === "banana" ? h * 0.45 : h * 0.3, 0.55);
    }
  }

  // ---- Plants: grass in clumps, flowers in drifts. Density highest at the plot's land side
  // edges and on the dunes, thinning to bare sand towards the water.
  // Placed at one density; lower qualities keep a share of every kind (see build() below).
  const qk = 0.85;
  const keep = [0.31, 0.55, 1][q];
  const grass = new Instances();
  const species = D.species;
  const flowerInst = species.map(() => new Instances());
  const landW = (x: number, z: number): number => {
    const h = G(x, z);
    const dry = THREE.MathUtils.smoothstep(h, 0.08, 0.24);
    if (dry <= 0) return 0;
    const d = plotDist(x, z);
    // the land side, and round the plot's sides as far as the sand stays dry
    const landSide = THREE.MathUtils.smoothstep(-z, -2.5, 1.5);
    const edge = Math.exp(-d / 4.5) * landSide * 1.5;
    // a border hugging the plot's sides and back corners, so the garden frames the play view
    const border = Math.exp(-d / 1.7) * 1.3 * THREE.MathUtils.smoothstep(z, 2.4, 0.6);
    const drift = THREE.MathUtils.smoothstep(fbm2(x * 0.2, z * 0.2, 3, D.seed), 0.3, 0.55);
    const dunes = THREE.MathUtils.smoothstep(d, 4, 9) * (1 - THREE.MathUtils.smoothstep(Math.hypot(x, z * 1.2), 18, 30)) * 0.3;
    return dry * (edge * (0.35 + 0.65 * drift) + border * (0.55 + 0.45 * drift) + dunes * drift);
  };
  // Nothing tall right at the plot's edge (it would hide the castle): low cushions and creepers
  // there, taller drifts further out.
  const maxH = (x: number, z: number) => 0.4 + plotDist(x, z) * 0.75;
  const totalW = species.reduce((s, x) => s + x.weight, 0);
  const tallOf = (k: PlantKind) => (k === "spike" || k === "reed" || k === "bird" || k === "ginger" ? 1 : k === "cushion" || k === "creeper" ? 0.4 : k === "daisy" || k === "rosette" || k === "bromeliad" ? 0.5 : 0.85);
  const BIG: PlantKind[] = ["shrub", "berryshrub", "hibiscus", "bougain", "frangipani", "seagrape", "broadleaf", "monstera", "fern", "reed", "bird", "ginger"];
  const cell = 0.9;
  const PS = 1.45;   // toy scale of the garden
  for (let gx = -30; gx < 30; gx += cell) for (let gz = -34; gz < 4; gz += cell) {
    const x = gx + r() * cell, z = gz + r() * cell;
    const rr = r(), pick = r();
    if (inPlot(x, z, 0.3)) continue;
    const w = landW(x, z);
    if (w <= 0.02 || !free(x, z, 0.15)) continue;
    if (rr > w * 1.9 * qk) continue;
    // Each seed grows a drift of one kind: grass further out, flowers close in.
    const d = plotDist(x, z);
    const grassShare = 0.28 + 0.55 * THREE.MathUtils.smoothstep(d, 2, 8);
    if (pick < grassShare * D.grass.density * 0.85 / (D.grass.density * grassShare + D.bloom * (1 - grassShare))) {
      const n = 3 + Math.floor(r() * 5);
      for (let k = 0; k < n; k++) {
        const px = x + (r() - 0.5) * 1.25, pz = z + (r() - 0.5) * 1.25;
        if (inPlot(px, pz, 0.3) || !free(px, pz, 0.1)) continue;
        const h = Math.min(maxH(px, pz), D.grass.height * (0.65 + r() * 0.55));
        grass.push(px, G(px, pz) - 0.03, pz, r() * 6.28, h * 1.25, h, r() * 6.28, 0, vary([1, 1, 1], r(), 0.12));
      }
      continue;
    }
    let best = -1, bestV = -1;
    for (let i = 0; i < species.length; i++) {
      const v = fbm2(x * 0.3 + i * 17.3, z * 0.3 - i * 9.1, 2, D.seed + i * 31) * (0.6 + species[i].weight / totalW * 2) + r() * 0.3;
      if (v > bestV) { bestV = v; best = i; }
    }
    const s = species[best];
    const big = BIG.includes(s.kind);
    const n = big ? 1 + Math.floor(r() * 2) : 3 + Math.floor(r() * 4);
    const tc0 = Math.floor(r() * s.tints.length);
    for (let k = 0; k < n; k++) {
      const px = x + (r() - 0.5) * (big ? 0.85 : 1.2), pz = z + (r() - 0.5) * (big ? 0.85 : 1.2);
      if (inPlot(px, pz, 0.35) || !free(px, pz, 0.15)) continue;
      let scale = (s.size[0] + (s.size[1] - s.size[0]) * r()) * PS;
      scale = Math.min(scale, maxH(px, pz) / tallOf(s.kind));
      if (scale < s.size[0] * PS * 0.45) continue;
      // mostly one colour per drift, now and then another
      const tc = s.tints[r() < 0.75 ? tc0 : Math.floor(r() * s.tints.length)];
      flowerInst[best].push(px, G(px, pz) - 0.02, pz, r() * 6.28, scale, scale, r() * 6.28, 0, vary(tc, r(), 0.08));
      if (big) blob(px, pz, scale * 0.55, 0.4);
    }
  }

  // ---- The reef and seabed in front of and beside the plot.
  const reef = D.reef;
  const reefInst = reef.map(() => new Instances());
  const litter = new Instances();
  const reefW = reef.reduce((s, x) => s + x.weight, 0);
  const rc = 0.62;
  const SS = 1.55;   // toy scale of the reef
  for (let gx = -24; gx < 24; gx += rc) for (let gz = 1; gz < HALF + 17; gz += rc) {
    const x = gx + r() * rc, z = gz + r() * rc;
    const rr = r(), pick = r(), sz = r(), yaw = r() * 6.28, tint = r(), ph = r() * 6.28;
    if (inPlot(x, z, 0.7)) continue;
    const bed = G(x, z);
    const depth = LOW_TIDE - bed;
    if (depth < 0.03 || depth > 2.7 || !free(x, z, 0.1)) continue;
    const patch = THREE.MathUtils.smoothstep(fbm2(x * 0.2, z * 0.2, 3, D.seed + 50), 0.4, 0.62);
    const nearK = 1 - THREE.MathUtils.smoothstep(Math.hypot(x * 0.8, z - Z_MAX), 5, 16);
    const dens = (0.25 + 0.75 * patch) * (0.2 + 0.8 * nearK) * D.reefDensity * qk;
    if (rr < dens * 0.7) {
      let best = -1, bestV = -1;
      for (let i = 0; i < reef.length; i++) {
        const sp = reef[i];
        if (depth < sp.depth[0] || depth > sp.depth[1]) continue;
        const v = fbm2(x * 0.4 + i * 13.7, z * 0.4 - i * 5.3, 2, D.seed + 70 + i) * (0.6 + sp.weight / reefW * 2) + pick * 0.3;
        if (v > bestV) { bestV = v; best = i; }
      }
      if (best < 0) continue;
      const sp = reef[best];
      const scale = (sp.size[0] + (sp.size[1] - sp.size[0]) * sz) * SS * (sp.kind === "grass" || sp.kind === "weed" || sp.kind === "kelp" ? 1 : 1.1);
      const tc = sp.tints[Math.floor(tint * sp.tints.length)];
      // Most stay under water (at low tide); now and then a head or a branch breaks the surface.
      const unitH = sp.kind === "kelp" ? 1.4 : sp.kind === "grass" || sp.kind === "weed" ? 0.9 : sp.kind === "pen" ? 0.6 : sp.kind === "head" || sp.kind === "leaf" || sp.kind === "anemone" ? 0.38 : sp.kind === "tube" || sp.kind === "table" ? 0.62 : sp.kind === "fan" ? 0.95 : 0.6;
      const cap = r() < 0.05 && sp.kind !== "table" && sp.kind !== "fan" ? depth + 0.2 : depth * 0.8;
      const sh = Math.min(scale, cap / unitH);
      if (sh < scale * 0.3) continue;
      reefInst[best].push(x, bed - 0.03, z, yaw, scale, sh, ph, 0, vary(tc, r(), 0.1));
      if (sp.kind === "grass" || sp.kind === "weed") {
        for (let k = 0; k < 3; k++) {
          const px = x + (r() - 0.5) * 0.9, pz = z + (r() - 0.5) * 0.9;
          if (inPlot(px, pz, 0.7)) continue;
          reefInst[best].push(px, G(px, pz) - 0.03, pz, r() * 6.28, scale * (0.7 + r() * 0.4), sh * (0.6 + r() * 0.5), r() * 6.28, 0, vary(tc, r(), 0.1));
        }
      }
    } else if (rr < dens * 0.5 + 0.035 * qk) {
      // urchins, starfish, shells, mossy stones
      const kind = Math.floor(pick * 4);
      const sc = (kind === 3 ? 0.15 + sz * 0.25 : 0.8 + sz * 0.6) * 1.6;
      const col = kind === 0 ? D.seabed.urchin : kind === 1 ? D.seabed.star : kind === 2 ? D.seabed.shell : D.pebble;
      litter.push(x, bed - 0.01, z, yaw, sc, sc, ph, kind, vary(col[Math.floor(tint * col.length)], r(), 0.1));
    }
  }
  // A loose row of stones round the part of the plot that lies under the sea, just outside it, the
  // way the garden frames its dry part: where one may build out there reads through the water
  // without a drawn line. Irregular (gaps, sizes, a little in and out), on every quality level.
  const border = new Instances();
  {
    const c = D.pebble;
    const stone = (x: number, z: number) => {
      const bed = G(x, z);
      if (LOW_TIDE - bed < 0.03 || !free(x, z, 0.05)) return;
      const sc = (0.13 + r() * 0.17) * 1.6;
      border.push(x, bed - 0.012, z, r() * 6.28, sc, sc, 0, 0, vary(c[Math.floor(r() * c.length)], r(), 0.12));
    };
    const off = () => 0.3 + r() * 0.22;
    for (const side of [-1, 1]) for (let z = HALF - 1.2; z < Z_MAX; z += 0.34 + r() * 0.2) if (r() < 0.78) stone(side * (HALF + off()), z);
    for (let x = -HALF - 0.4; x < HALF + 0.4; x += 0.34 + r() * 0.2) if (r() < 0.78) stone(x, Z_MAX + off());
  }
  // a few shells on the wet sand beside the plot
  for (let i = 0; i < 26 * qk; i++) {
    const x = (r() < 0.5 ? -1 : 1) * (HALF + 0.6 + r() * 8), z = -1 + r() * 7;
    const c = D.seabed.shell;
    if (!free(x, z)) continue;
    litter.push(x, G(x, z) - 0.005, z, r() * 6.28, (0.7 + r() * 0.5) * 1.6, 1.1, 0, 2, vary(c[Math.floor(r() * c.length)], r(), 0.1));
  }

  // ---- The far distance.
  const trees: THREE.Vector3[] = [];
  const sgn = beach === "volcanic" ? 1 : -1;
  headland(far, new THREE.Vector2(sgn * 1300, 260), new THREE.Vector2(sgn * 330, 700), 360, beach === "nordic" ? 95 : 70, D.seed * 13, D.far, trees, [50, 100, 150][q], [18, 28, 36][q]);
  if (q > 0) headland(far, new THREE.Vector2(-sgn * 1600, 900), new THREE.Vector2(-sgn * 520, 1500), 500, 40, D.seed * 7 + 1, D.far, trees, [50, 70, 100][q], [18, 22, 28][q]);
  if (q > 0) farTrees(far, trees.slice(0, q === 2 ? 220 : 120), D.far, 14, D.seed);
  // The dunes behind the beach, with a wood along them.
  const wood: THREE.Vector3[] = [], face: THREE.Vector3[] = [];
  duneRidge(far, G, C(LOOKS[beach].sandDry), D.far, D.seed % 97, wood, q === 0 ? 70 : 120, q === 0 ? 6 : 9, face);
  farTrees(far, wood.filter((_w, i) => hash2(i, 3, D.seed) < [0.13, 0.25, 0.6][q]), D.far, D.far.treeKind === "palm" ? 8.5 : 7.5, D.seed + 1, q === 2 ? 2 : 1);
  // Undergrowth between their feet, down to where the beach begins.
  const under: THREE.Vector3[] = [], us = rng(D.seed + 77);
  for (let i = 0; i < [48, 100, 160][q]; i++) {
    // two of three on the side that faces the beach, in drifts, some down at its foot
    const from = i % 3 ? face : wood, w = from[Math.floor(us() * from.length)];
    if (!w) break;
    if (from === face && fbm2(w.x * 0.05, w.z * 0.05, 2, D.seed + 5) < 0.42) continue;
    under.push(V3(w.x + (us() - 0.5) * 2, w.y + 0.05, w.z + (from === face ? 0 : 1 + us() * 2)));
  }
  const blooms = D.trees.filter((t) => t.flowers).map((t) => t.flowers!);
  thicket(far, under, D.far.treeKind === "palm" ? [D.far.trees, D.far.top, mix(D.far.trees, C(0x8ac03a), 0.35)] : [D.far.top, D.far.trees], D.far.treeKind === "palm" ? blooms : [], q, D.seed);
  const stacks: [number, number, number, number][] = [[-58, 78, 13, 5.6], [-68, 90, 7, 4.2], [-46, 124, 17, 7.5], [-54, 116, 6, 3.4], [66, 140, 19, 8.6], [82, 150, 9, 5.4], [54, 152, 5, 3]];
  const holds: THREE.Vector3[] = [];
  for (const [x, z, h, rad] of stacks) seaStack(far, x * (beach === "lagoon" ? 1.6 : 1), z, h, rad, Math.round(x + z), D.far, q as 0 | 1 | 2, holds);
  if (q > 0) {
    const green = D.far.treeKind === "palm" ? [D.far.trees, D.far.top, mix(D.far.trees, C(0x8ac03a), 0.35)] : [D.far.top];
    thicket(far, holds.filter((_h, i) => i % 3 !== 2), green, [], q - 1, D.seed + 9);
    farTrees(far, holds.filter((h, i) => i % 5 === 2 && h.y > 5), D.far, 4.2, D.seed + 4, 1);
  }
  let beacon: THREE.Vector3 | null = null, crater: THREE.Vector3 | null = null;
  if (beach === "nordic" || beach === "moonlit") {
    const tipX = sgn * 330 - sgn * 25, tipZ = 690;
    beacon = lighthouse(far, glow, tipX, beach === "nordic" ? 40 : 30, tipZ);
  }
  if (D.islet) {
    const spots = islet(far, 260, 520, 40, 6, C(0xf0e6cf), C(0x3f9a40), 9);
    for (let k = 0; k < spots.length; k++) palm(far, spots[k], 9 + (k % 3) * 2, new THREE.Vector2(0.15 * Math.sin(k), 0.1), rng(k + 5), undefined, 0);
  } else if (q > 0) {
    islet(far, -210, 620, 26, 9, mul(D.far.cliff, 0.9), D.far.top, 13);
  }
  if (beach === "volcanic") {
    lava = new Geo();
    volcano(far, lava, -620, 1250, 320, 900);
    crater = V3(-620, 318, 1250);
  }

  // ---- Small life.
  {
    // In the sea: shoals over the reef, something bigger further out; waders where it meets the sand.
    const W = WILD[beach], w = rng(D.seed + 501);
    const shoals = [2, 5, 7][q], each = [7, 11, 16][q];
    for (let i = 0; i < shoals; i++) {
      const side = i % 2 ? 1 : -1, x = side * (1.5 + w() * 9), z = Z_MAX + 2.2 + w() * 5.5, R = 1.6 + w() * 2.4;
      let bed = -9;
      for (let k = 0; k < 12; k++) { const a = k * 0.5236; bed = Math.max(bed, G(x + Math.cos(a) * (R + 0.6), z + Math.sin(a) * (R * 0.35 + 0.6))); }
      const [kind, tints] = W.fish[i % W.fish.length], tint = tints[Math.floor(w() * tints.length)];
      const n = Math.round(each * (kind === LIFE.fish ? 1.3 : 0.75));
      for (let k = 0; k < n; k++) life.push(x, bed, z, 0, (kind === LIFE.fish ? 1.25 : 1.5) * (0.8 + w() * 0.45), R, (k + w() * 0.7) * 6.283 / n, kind, vary(tint, w(), 0.12));
    }
    if (q > 0 && W.turtle) life.push(-7.5, Math.max(G(-11, Z_MAX + 7), G(-4, Z_MAX + 6)), Z_MAX + 8.5, 0, 1.5, 3.6, 1, LIFE.turtle, [1, 1, 1]);
    if (q > 0 && W.ray) life.push(8, Math.max(G(12, Z_MAX + 8), G(4, Z_MAX + 7)), Z_MAX + 10, 0, 1.7, 4.4, 3, LIFE.ray, [1, 1, 1]);
    if (q > 0) for (let i = 0; i < W.dolphins; i++) life.push(-14 + i * 2.1, LOW_TIDE, 46 + i * 1.7, 1.5 + i * 0.08, 1.5 - i * 0.15, 0, 0.3 - i * 0.022, LIFE.dolphin, [1, 1, 1]);
    if (W.wader) for (let i = 0; i < [2, 4, 5][q]; i++) {
      const side = i % 2 ? 1 : -1, x = side * (HALF + 3.2 + Math.floor(i / 2) * 1.5 + w() * 0.8);
      // where the sand meets the low tide here, and how far the water runs up per metre of tide
      let z0 = Z_MAX + 8, z1 = 0;
      for (let z = Z_MAX + 8; z > 0; z -= 0.1) { const y = G(x, z); if (y < LOW_TIDE) z0 = z; if (y < LOW_TIDE + 0.5) z1 = z; }
      if (!free(x, z0, 0.3)) continue;
      life.push(x, LOW_TIDE, z0, w() * 6.28, 1.35 * (0.85 + w() * 0.25), Math.min(12, (z0 - z1) / 0.5), w() * 6.28, LIFE.wader, vary(W.wader, w(), 0.08));
    }
    if (q > 0) for (let i = 0; i < W.parrots; i++) life.push(-6, 10.5 + i * 0.6, -26, 0, 1.6, 15 + i * 0.8, 2 + i * 0.12, LIFE.parrot, i % 3 === 2 ? [0.25, 0.75, 1.1] : [1, 1, 1]);
  }
  if (q > 0) {
    for (const s of gullSpots.slice(0, D.gulls)) life.push(s.x, s.y, s.z, r() * 6.28, 1.6, 0, r() * 6.28, LIFE.gull, [1, 1, 1]);
    for (let i = 0; i < Math.min(D.gulls, 4); i++) life.push((r() - 0.5) * 70, 12 + r() * 8, 50 + r() * 35, 0, 1.4, 8 + r() * 8, r() * 6.28, LIFE.glider, [1, 1, 1]);
    life.push(-34, LOW_TIDE + 0.05, 95, 0.6, 2.2, 0, 1, LIFE.boat, [1, 1, 1]);
    for (const [x, z] of [[11, 26], [-16, 34], [30, 48]]) life.push(x, LOW_TIDE, z, 0, 1, 0, x, LIFE.buoy, [1, 1, 1]);
    const bf = D.butterflies;
    for (let i = 0; i < (bf.length ? 8 * qk : 0); i++) {
      const x = (r() < 0.5 ? -1 : 1) * (HALF + 1 + r() * 5), z = -HALF - 1 + r() * 6 - 3;
      life.push(x, G(x, z), z, 0, 1.8, 1.4 + r() * 1.6, r() * 6.28, LIFE.butterfly, bf[Math.floor(r() * bf.length)]);
    }
    for (let i = 0; i < D.fireflies * qk * 0.6; i++) {
      const a = r() * 6.28, d = HALF + 1 + r() * 10;
      const x = Math.cos(a) * d * 1.2, z = -Math.abs(Math.sin(a)) * d + 1;
      life.push(x, G(x, z), z, 0, 1.4, 0.8 + r() * 1.8, r() * 6.28, LIFE.firefly, mix([1, 0.95, 0.5], [0.7, 1, 0.6], r()));
    }
  }

  // ---- Kits (one base geometry per kind of plant, two shape variants each).
  const kits: KitOut[] = [];
  const build = (name: string, inst: Instances, sea: boolean, make: (g: Geo, rr: () => number, v: number) => void, variants = 2, thin = true) => {
    if (keep < 1 && thin) inst.thin((i) => hash2(i, 7, D.seed + name.length) < keep);
    if (!inst.count) return;
    const g = new Geo();
    const rr = rng(D.seed + name.length * 97);
    for (let v = 0; v < variants; v++) { g.variant = v; make(g, rr, v); }
    if (variants === 1) for (let i = 0; i < inst.count; i++) inst.shape[i * 4 + 3] = 0;
    kits.push({ name, base: g.build(), inst, sea });
  };
  build("grass", grass, false, (g, rr) => P.grassTuft(g, rr, D.grass.base, D.grass.tip, [6, 9, 12][q], undefined, q === 2 ? 3 : 2), 1);
  species.forEach((s, i) => build(`plant-${s.kind}-${i}`, flowerInst[i], false, (g, rr) => plantShape(s, g, rr, q), 1));
  reef.forEach((s, i) => build(`reef-${s.kind}-${i}`, reefInst[i], true, (g, rr) => seaShape(s.kind, g, rr, s.leaf ?? C(0x5a9a4a), q), 1));
  build("pebbles", pebbles, false, (g, rr, v) => P.pebble(g, rr, v === 1 ? D.mossyPebbles : undefined, q));
  build("plot-border", border, true, (g, rr) => P.pebble(g, rr, C(0x5a8a3a), q), 1, false);
  build("seabed", litter, true, (g, rr, v) => (v === 0 ? P.urchin(g, rr) : v === 1 ? P.starfish(g, rr, q) : v === 2 ? P.shell(g, rr, q) : P.pebble(g, rr, C(0x5a8a3a), q)), 4);

  return {
    kits, near: near.build(), far: far.build(), glow: glow.build(), lava: lava ? lava.build() : null,
    blobs, lamps, life, beacon, crater,
  };
}

function plantShape(s: Species, g: Geo, r: () => number, q: number): void {
  const leaf = s.leaf, few = [3, 5, 7][q];
  switch (s.kind) {
    case "cushion": return P.cushion(g, r, leaf, [7, 11, 15][q], q);
    case "spike": return P.spikes(g, r, leaf, 3, q);
    case "daisy": return P.daisies(g, r, leaf, [4, 4, 7][q], q);
    case "creeper": return P.creeper(g, r, leaf, [3, 4, 7][q], q);
    case "rosette": return P.rosette(g, r, leaf, q);
    case "bromeliad": return P.rosette(g, r, leaf, q, 0.62, true);
    case "shrub": return P.shrub(g, r, leaf, q, "dots", few * 3);
    case "berryshrub": return P.shrub(g, r, leaf, q, "berries", few);
    case "hibiscus": return P.shrub(g, r, leaf, q, "hibiscus", few + 1, { len: 0.16, width: 0.056 });
    case "bougain": return P.shrub(g, r, leaf, q, "bougain", few * 3, { len: 0.12, width: 0.044 });
    case "frangipani": return P.shrub(g, r, leaf, q, "frangipani", few + 3, { len: 0.24, width: 0.05 });
    case "seagrape": return P.seaGrape(g, r, leaf, q);
    case "fern": return P.fern(g, r, leaf, q);
    case "reed": return P.reeds(g, r, leaf, [1, 1, 1], 7, q);
    case "broadleaf": return P.broadleaf(g, r, leaf, q);
    case "monstera": return P.monstera(g, r, leaf, q);
    case "bird": return P.birdOfParadise(g, r, leaf, q);
    case "ginger": return P.ginger(g, r, leaf, q);
  }
}

function seaShape(kind: SeaKind, g: Geo, r: () => number, leaf: RGB, q: number): void {
  switch (kind) {
    case "branch": return P.branchCoral(g, r, q);
    case "table": return P.tableCoral(g, r, q);
    case "head": return P.headCoral(g, r, q);
    case "leaf": return P.leafCoral(g, r, q);
    case "tube": return P.tubeCoral(g, r, q);
    case "fan": return P.seaFan(g, r, q);
    case "kelp": return P.kelp(g, r, leaf, q);
    case "anemone": return P.anemone(g, r, q);
    case "pen": return P.seaPen(g, r, q);
    case "weed": return P.seaGrass(g, r, [0.6, 0.6, 0.6], [1.15, 1.1, 1.1], [7, 9, 13][q], q === 0 ? 3 : 4);
    case "grass": return P.seaGrass(g, r, mul(leaf, 0.6), mix(leaf, [0.9, 1, 0.5], 0.3), [5, 7, 10][q], q === 0 ? 3 : 4);
  }
}
