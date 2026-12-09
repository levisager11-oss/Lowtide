// The hermit crab: its model (with six shells to wear) and its little brain.
//
// It wanders the dry sand at walking pace, avoids steep slopes, the plot's edge and the things
// standing about, runs uphill from water, comes to look at new towers and things, scratches now
// and then where treasure is buried, hides in its shell when startled, dances when the game
// cheers, and walks where the game asks. It never stands still for long.
import * as THREE from "three";
import type { RenderCtx, Thing } from "../../core/contracts";
import { type CrabShellId, type ThingKind, thingDef } from "../../core/catalog";
import { HALF, colOf, rowOf, N, NZ, clamp } from "../../core/constants";
import {
  Builder, canvasTex, cone, curve, cyl, fitTo, jitter, lathe, material, mix, noise3, paint, rgb, sat, shade,
  shellSurface, speckle, sphere, sstep, texMat, tf, torus, tube, warp,
} from "./kit";

// ---------------------------------------------------------------------------------------------
// Shells
// ---------------------------------------------------------------------------------------------

/** Shell length (m). The crab is a big, friendly hermit crab, easy to spot from the camera. */
const SHELL = 0.14;

/** A spiral shell with a colour function; mouth faces forward (+z) and down, spire back and up. */
function spiralShell(color: (t: number, phi: number, th: number) => number[], bump?: (t: number, phi: number, th: number) => number, fin: "gloss" | "pearl" | "glaze" | "satin" = "gloss"): THREE.Group {
  const b = new Builder();
  const turns = 4.2;
  const g = shellSurface({ turns, growth: 2.6, coil: 0.8, drop: 1.25, squash: 1.05, seg: 100, ring: 16, bump });
  paint(g, (x, y, z, nx, ny, nz, i) => {
    const uv = g.attributes.uv;
    return color(uv.getY(i), uv.getX(i) * Math.PI * 2, uv.getY(i) * turns * Math.PI * 2);
  });
  // Carried like a real one: the spire points back and a little up, the mouth is at the front
  // and opens downwards, where the crab comes out.
  tf(g, [0, 0, 0], [-1.3, Math.PI, 0]);
  tf(g, [0, 0, 0], [0, 0, 0.25]);
  fitTo(g, SHELL);
  b.add(g, fin);
  return b.done("shell");
}

function makeShell(id: CrabShellId): THREE.Group {
  switch (id) {
    case "spiral": {
      // Warm caramel with cream zigzag flames running across each whorl, a dark seam where the
      // whorls meet, and a rosy mouth. Satin, so the pattern is not lost in a white sheen.
      const cream = rgb(0xfbe6c4), caramel = rgb(0xc9682a), brown = rgb(0x6e3216), rose = rgb(0xff9f86);
      return spiralShell((t, phi, th) => {
        const zig = Math.sin(th * 5 + Math.sin(phi * 3) * 1.1);
        let c = mix(caramel, cream, sstep(0.25, 0.45, zig));
        c = mix(c, brown, sstep(0.75, 0.95, Math.cos(phi)) * 0.8);
        c = mix(c, rose, sstep(0.93, 1, t) * 0.85);
        return shade(c, 0.94 + 0.08 * Math.sin(t * 140));
      }, undefined, "satin");
    }
    case "striped": {
      const white = rgb(0xf6efe4), red = rgb(0xc8442f), navy = rgb(0x2a3558);
      return spiralShell((t, phi, th) => {
        const s = Math.sin(phi * 3 + th * 0.0);
        return s > 0.35 ? red : s < -0.6 ? navy : white;
      });
    }
    case "pearly":
      return spiralShell((t, phi, th) => mix(mix(rgb(0xf7efe6), rgb(0xe6d2e6), sat(Math.sin(phi * 2) * 0.5 + 0.5)), rgb(0xd2e2ee), sat(Math.sin(th * 1.5) * 0.5) * 0.6), undefined, "pearl");
    case "crown": {
      // A royal shell: gold whorls with a darker band at each seam, and a ruby on every crown point.
      const gold = rgb(0xf4bd2e), deepGold = rgb(0xa8600e), ruby = rgb(0xc4103a);
      const knob = (phi: number, th: number) => Math.pow(Math.max(0, Math.sin(th * 4)), 6) * Math.pow(Math.max(0, Math.sin(phi + 0.7)), 4);
      return spiralShell(
        (t, phi, th) => {
          let c = mix(gold, deepGold, sstep(0.55, 0.95, Math.cos(phi)) * 0.85);
          c = shade(c, 0.9 + 0.12 * Math.sin(th * 4));
          return mix(c, ruby, sstep(0.06, 0.2, knob(phi, th)));
        },
        (t, phi, th) => 1 + 0.6 * knob(phi, th),
        "glaze",
      );
    }
    case "teacup": {
      // A porcelain teacup on its side, with a blue rim and a sprig of flowers, and its handle on top.
      const b = new Builder();
      const cup = lathe([[0.0001, 0], [0.025, 0], [0.028, 0.004], [0.035, 0.03], [0.045, 0.06], [0.047, 0.062], [0.043, 0.06], [0.033, 0.03], [0.022, 0.006], [0.0001, 0.006]], 30);
      const white = rgb(0xf8f5ee), blue = rgb(0x2d5ea8), gold = rgb(0xe0b04a);
      paint(cup, (x, y, z) => {
        if (y > 0.056) return gold;
        if (y > 0.045 && y < 0.052) return blue;
        const a = Math.atan2(z, x);
        if (y > 0.02 && y < 0.04 && Math.abs(Math.sin(a * 4)) > 0.85 && Math.sin(y * 600) > 0) return blue;
        return white;
      });
      b.add(cup, "glaze");
      b.add(tf(torus(0.014, 0.0035, 6, 16, Math.PI * 1.2), [0.036, 0.035, 0], [0, 0, -1.2]), "glaze", 0xf8f5ee);
      const g = b.done("shell");
      // Opening forward and a little down, the handle on top.
      g.rotation.set(Math.PI / 2 + 0.2, Math.PI / 2, 0, "XYZ");
      return seat(g, 0.13);
    }
    case "tin_can": {
      const b = new Builder();
      const tex = canvasTex("tincan", 256, 128, (c, w, h) => {
        c.fillStyle = "#c8442f"; c.fillRect(0, 0, w, h);
        c.fillStyle = "#f6c445"; c.fillRect(0, h * 0.3, w, h * 0.4);
        c.fillStyle = "#1f5d66"; c.font = "bold 34px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText("SARDINES", w / 2, h / 2);
        c.fillStyle = "#f4ede0"; c.fillRect(0, h * 0.26, w, 3); c.fillRect(0, h * 0.72, w, 3);
        speckle(c, w, h, 0.25, 8);
        // Sun-faded and scratched.
        c.fillStyle = "rgba(255,255,255,0.15)"; c.fillRect(w * 0.6, 0, w * 0.4, h);
      });
      const label = new THREE.CylinderGeometry(0.036, 0.036, 0.062, 28, 1, true);
      b.add(label, texMat("tincan", { map: tex, roughness: 0.5, metalness: 0.2, side: THREE.DoubleSide }));
      b.add(tf(torus(0.036, 0.0025, 5, 28), [0, 0.032, 0], [Math.PI / 2, 0, 0]), "metal", 0xc9ccd0);
      b.add(tf(torus(0.036, 0.0025, 5, 28), [0, -0.032, 0], [Math.PI / 2, 0, 0]), "metal", 0xc9ccd0);
      b.add(tf(cyl(0.035, 0.035, 0.002, 28), [0, -0.031, 0]), "metal", 0xb8bcc2);
      const g = b.done("shell");
      g.rotation.set(Math.PI / 2 + 0.15, 0, 0);
      return seat(g, 0.12);
    }
  }
}

/** Wrap a shell so it sits on y = 0, centred, and is `size` long. */
function seat(o: THREE.Object3D, size: number): THREE.Group {
  const wrap = new THREE.Group();
  wrap.add(o);
  o.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(o);
  const sz = box.getSize(new THREE.Vector3());
  const k = size / Math.max(sz.x, sz.y, sz.z);
  o.scale.multiplyScalar(k);
  o.updateMatrixWorld(true);
  box.setFromObject(o);
  o.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
  return wrap;
}

// ---------------------------------------------------------------------------------------------
// The crab's body
// ---------------------------------------------------------------------------------------------

interface CrabRig {
  root: THREE.Group;
  /** Everything but the shell; shrinks into the shell when hiding. */
  soft: THREE.Group;
  body: THREE.Group;
  shellMount: THREE.Group;
  legs: { pivot: THREE.Group; side: number; k: number }[];
  claws: { arm: THREE.Group; finger: THREE.Group; side: number }[];
  eyes: THREE.Group[];
  antennae: THREE.Group[];
}

const orange = 0xd9582b, deep = 0xa33a1d, pale = 0xf0a56a;

function crabMat(): THREE.Material {
  return material("crab:skin", () => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 });
    return m;
  });
}

/** A leg segment from a to b, thick to thin, painted with a pale joint. */
function segment(a: [number, number, number], b: [number, number, number], r0: number, r1: number): THREE.BufferGeometry {
  const mid: [number, number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.002, (a[2] + b[2]) / 2];
  const g = tube(curve([a, mid, b]), 6, 6, (t) => r0 + (r1 - r0) * t);
  const c0 = rgb(orange), c1 = rgb(pale), c2 = rgb(deep);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  return paint(g, (x, y, z, nx, ny) => {
    const d = Math.hypot(x - a[0], y - a[1], z - a[2]) / len;
    let c = mix(c0, c2, sat(-ny) * 0.5);
    c = mix(c, c1, sstep(0.85, 1, d) * 0.7);
    // Little dark dots, like on a real one.
    if (noise3(x * 700, y * 700, z * 700) > 0.78) c = shade(c, 0.6);
    return c;
  });
}

function buildRig(): CrabRig {
  const root = new THREE.Group();
  root.name = "crab";
  const body = new THREE.Group();
  body.name = "body";
  root.add(body);
  const soft = new THREE.Group();
  soft.name = "soft";
  body.add(soft);
  const shellMount = new THREE.Group();
  shellMount.name = "shellMount";
  shellMount.position.set(0, 0.004, -0.038);
  body.add(shellMount);
  const skin = crabMat();

  // The front of the body (what sticks out of the shell): a rounded head plate.
  const head = sphere(1, 18, 12);
  warp(head, (v) => { v.x *= 0.022; v.y *= 0.014; v.z *= 0.02; });
  jitter(head, 0.0012, 120, 3);
  paint(head, (x, y, z) => {
    let c = mix(rgb(orange), rgb(pale), sat(y / 0.014) * 0.5);
    if (noise3(x * 600, y * 600, z * 600) > 0.75) c = shade(c, 0.7);
    return c;
  });
  const headMesh = new THREE.Mesh(tf(head, [0, 0.026, 0.018]), skin);
  headMesh.castShadow = true;
  soft.add(headMesh);

  // Eye stalks, with big black shiny eyes and a highlight: most of its charm.
  const eyes: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const e = new THREE.Group();
    e.position.set(s * 0.007, 0.034, 0.03);
    const stalk = new THREE.Mesh(paint(cyl(0.0028, 0.0034, 0.022, 8), () => rgb(pale)), skin);
    stalk.position.y = 0.011;
    // A cartoon eye: a white ball with a big glossy pupil looking forward and a catchlight.
    // The "lid" group squashes to blink.
    const lid = new THREE.Group();
    lid.name = "lid";
    lid.position.y = 0.025;
    const white = new THREE.Mesh(sphere(0.0072, 14, 10), material("crab:eyewhite", () => new THREE.MeshStandardMaterial({ color: 0xfffdf6, roughness: 0.25 })));
    const pupil = new THREE.Mesh(tf(sphere(0.0048, 12, 8), [0, 0.0006, 0.0036], [0, 0, 0], [1, 1.1, 0.7]), material("crab:eye", () => new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.08, metalness: 0.1 })));
    const glint = new THREE.Mesh(sphere(0.0015, 6, 4), material("crab:eyeglint", () => new THREE.MeshBasicMaterial({ color: 0xffffff })));
    glint.position.set(s * 0.0016, 0.0026, 0.0068);
    lid.add(white, pupil, glint);
    const ball = white;
    e.add(stalk, lid);
    e.rotation.z = -s * 0.25;
    stalk.castShadow = ball.castShadow = true;
    soft.add(e);
    eyes.push(e);
  }
  // Long feelers.
  const antennae: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const a = new THREE.Group();
    a.position.set(s * 0.004, 0.03, 0.035);
    const m = new THREE.Mesh(paint(tube(curve([[0, 0, 0], [s * 0.01, 0.012, 0.02], [s * 0.02, 0.02, 0.05]]), 10, 3, (t) => 0.0012 * (1 - t * 0.7)), () => rgb(0xe0804a)), skin);
    a.add(m);
    soft.add(a);
    antennae.push(a);
  }

  // Claws: the left one big, the right one small, like a real hermit crab.
  const claws: CrabRig["claws"] = [];
  for (const s of [-1, 1]) {
    const big = s < 0 ? 1.35 : 0.9;
    const arm = new THREE.Group();
    arm.position.set(s * 0.016, 0.02, 0.03);
    arm.add(new THREE.Mesh(segment([0, 0, 0], [s * 0.012, -0.002, 0.016], 0.0045 * big, 0.0055 * big), skin));
    const palm = sphere(1, 14, 10);
    warp(palm, (v) => { v.x *= 0.008 * big; v.y *= 0.007 * big; v.z *= 0.013 * big; });
    paint(palm, (x, y, z) => {
      let c = mix(rgb(orange), rgb(pale), sat(y / 0.006) * 0.6);
      if (noise3(x * 500, y * 500, z * 500) > 0.68) c = mix(c, rgb(0xf6d3a0), 0.7); // bumpy
      return c;
    });
    const palmM = new THREE.Mesh(tf(palm, [s * 0.013, -0.002, 0.026]), skin);
    const fixed = new THREE.Mesh(paint(tf(cone(0.0045 * big, 0.016 * big, 8), [s * 0.012, -0.004, 0.044 * (0.9 + big * 0.1)], [Math.PI / 2, 0, 0]), () => rgb(deep)), skin);
    const finger = new THREE.Group();
    finger.position.set(s * 0.013, 0.002, 0.034);
    finger.add(new THREE.Mesh(paint(tf(cone(0.0035 * big, 0.016 * big, 8), [0, 0.002, 0.008 * big], [Math.PI / 2 - 0.15, 0, 0]), () => rgb(0x6e2412)), skin));
    arm.add(palmM, fixed, finger);
    arm.traverse((o) => { o.castShadow = true; });
    soft.add(arm);
    claws.push({ arm, finger, side: s });
  }

  // Three walking legs per side, each with two segments.
  const legs: CrabRig["legs"] = [];
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.014, 0.02, 0.018 - k * 0.011);
    const out = 0.02 + k * 0.002, fwd = 0.014 - k * 0.011;
    const knee: [number, number, number] = [s * out, 0.013, fwd];
    const foot: [number, number, number] = [s * (out + 0.011), -0.019, fwd + (0.01 - k * 0.007)];
    pivot.add(new THREE.Mesh(segment([0, 0, 0], knee, 0.0048, 0.0038), skin));
    pivot.add(new THREE.Mesh(segment(knee, foot, 0.0038, 0.0014), skin));
    pivot.traverse((o) => { o.castShadow = true; });
    soft.add(pivot);
    legs.push({ pivot, side: s, k });
  }
  return { root, soft, body, shellMount, legs, claws, eyes, antennae };
}

/** A still crab wearing a shell (for icons of the crab shells, and the dev harness). */
export function crabModel(shell: CrabShellId): THREE.Group {
  const rig = buildRig();
  const s = makeShell(shell);
  s.traverse((o) => { o.castShadow = true; });
  rig.shellMount.add(s);
  return rig.root;
}

// ---------------------------------------------------------------------------------------------
// The brain
// ---------------------------------------------------------------------------------------------

type Mode = "wander" | "pause" | "inspect" | "scratch" | "hide" | "dance" | "goto" | "flee";

export interface Crab {
  readonly group: THREE.Group;
  set(on: boolean, shell: CrabShellId): void;
  position(): { x: number; y: number; z: number } | null;
  update(dt: number): void;
  dispose(): void;
}

/** The crab at toy scale: big enough to read from the play camera, not a monster. */
const CS = 1.6;
const WALK = 0.13 * CS, RUN = 0.34 * CS;
// (It keeps to the plot's beach part: the rows beyond lie under the sea.)
const EDGE = HALF - 0.45;

export function createCrab(ctx: RenderCtx): Crab {
  const rig = buildRig();
  const group = new THREE.Group();
  group.name = "hermitCrab";
  rig.root.scale.setScalar(CS);
  group.add(rig.root);
  group.visible = false;

  let on = false;
  let shellId: CrabShellId | null = null;
  let shellObj: THREE.Object3D | null = null;
  const shells = new Map<CrabShellId, THREE.Group>();

  // Where it is and what it does.
  let x = 0, z = -HALF * 0.45, y = 0, heading = 0;
  let mode: Mode = "pause";
  let modeT = 0, modeDur = 1;
  let tx = 0, tz = 0, lookX = 0, lookZ = 0, arriveDist = 0.05 * CS;
  let speed = 0, gait = 0;
  let hide = 0; // 0 out .. 1 fully in the shell
  let nextScratch = 20 + Math.random() * 20;
  let afterArrive: Mode = "pause";
  let stuck = 0;
  // Idle animation timers.
  let eyeT = 0, eyeTarget = [0, 0, 0, 0], snipT = 1, snip = 0;
  let blinkT = 2, blink = 0, wink = -1;
  let pitch = 0, roll = 0;
  const rnd = Math.random;

  const sim = () => ctx.sim;
  const ground = (px: number, pz: number) => sim().groundAt(px, pz);
  const water = (px: number, pz: number) => sim().waterAt(px, pz);
  const moistAt = (px: number, pz: number) => {
    const i = Math.floor(colOf(px)), j = Math.floor(rowOf(pz));
    if (i < 0 || j < 0 || i >= N || j >= NZ) return 0;
    return sim().fields.moist[j * N + i];
  };
  const inBounds = (px: number, pz: number) => Math.abs(px) < EDGE && Math.abs(pz) < EDGE;
  const slope = (px: number, pz: number) => {
    const e = 0.04 * CS;
    return Math.hypot(ground(px + e, pz) - ground(px - e, pz), ground(px, pz + e) - ground(px, pz - e)) / (2 * e);
  };
  const wetNear = (px: number, pz: number, r: number) => {
    if (water(px, pz) > 0.002) return true;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      if (water(px + Math.cos(a) * r, pz + Math.sin(a) * r) > 0.004) return true;
    }
    return false;
  };
  /** Things that are in the way (anything tall standing on the sand). */
  const blocked = (px: number, pz: number) => {
    for (const t of sim().things) {
      if (t.state === "buried" || t.state === "gone") continue;
      const d = thingDef(t.kind);
      if (d.cls === "light" || d.cls === "float") continue;
      const r = d.radius * t.scale + 0.05 * CS;
      if ((px - t.x) ** 2 + (pz - t.z) ** 2 < r * r) return true;
    }
    return false;
  };
  const good = (px: number, pz: number) =>
    inBounds(px, pz) && !wetNear(px, pz, 0.25 * CS) && slope(px, pz) < 0.85 && !blocked(px, pz)
    && moistAt(px, pz) < 0.6 && ground(px, pz) > sim().sea.level + 0.06;

  function setMode(m: Mode, dur = 1) {
    mode = m; modeT = 0; modeDur = dur; stuck = 0;
  }
  function walkTo(px: number, pz: number, then: Mode, dist = 0.05 * CS) {
    tx = px; tz = pz; afterArrive = then; arriveDist = dist;
    setMode("goto", 30);
  }
  function pickWander() {
    for (let k = 0; k < 14; k++) {
      const a = rnd() * Math.PI * 2, d = 0.4 + rnd() * 1.8;
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (good(px, pz)) { walkTo(px, pz, "pause"); return; }
    }
    // Nowhere nice: head inland.
    walkTo(clamp(x * 0.8, -EDGE, EDGE), clamp(z - 0.6, -EDGE, EDGE), "pause");
  }
  /** Walk up to something and look at it from its edge. */
  function inspect(px: number, pz: number, radius: number) {
    if (mode === "hide" || mode === "flee" || !on) return;
    const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz) || 1;
    if (d > 4.5) return; // too far to notice
    const r = radius + 0.1 * CS;
    let sx = px + (dx / d) * r, sz = pz + (dz / d) * r;
    if (!inBounds(sx, sz)) { sx = clamp(sx, -EDGE, EDGE); sz = clamp(sz, -EDGE, EDGE); }
    lookX = px; lookZ = pz;
    walkTo(sx, sz, "inspect", 0.06 * CS);
  }
  function scratchAt(px: number, pz: number) {
    lookX = px; lookZ = pz + 0.001;
    walkTo(px + 0.06 * CS, pz - 0.05 * CS, "scratch", 0.05 * CS);
  }
  function buriedTreasure(): Thing | null {
    let best: Thing | null = null, bd = Infinity;
    for (const t of sim().things) {
      if (t.state !== "buried") continue;
      if (!thingDef(t.kind).treasure && t.kind !== "bottle") continue;
      if (!inBounds(t.x, t.z) || water(t.x, t.z) > 0.001) continue;
      const d = (t.x - x) ** 2 + (t.z - z) ** 2;
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  }
  function startle(px?: number, pz?: number) {
    if (!on) return;
    if (px !== undefined && pz !== undefined) { lookX = px; lookZ = pz; }
    setMode("hide", 2.5 + rnd() * 2);
  }

  const offs = [
    ctx.bus.on("game:stamp", (e) => { if (e.ok && rnd() < 0.9) inspect(e.x, e.z, e.radius); }),
    ctx.bus.on("game:place", (e) => { if (rnd() < 0.85) inspect(e.x, e.z, thingDef(e.kind as ThingKind).radius); }),
    ctx.bus.on("sim:collapse", (e) => {
      const d = Math.hypot(e.x - x, e.z - z);
      if ((e.volume > 0.003 && d < 1.6) || (e.volume > 0.02 && d < 3.5)) startle(e.x, e.z);
    }),
    ctx.bus.on("game:crab", (e) => {
      if (!on) return;
      if (e.mood === "scared") return startle(e.x, e.z);
      if (e.mood === "cheer") { setMode("dance", 2.8); return; }
      if (e.mood === "dig") {
        const t = e.x !== undefined && e.z !== undefined ? { x: e.x, z: e.z } : buriedTreasure();
        if (t) scratchAt(t.x, t.z);
        return;
      }
      if (e.mood === "curious" && e.x !== undefined && e.z !== undefined) { inspect(e.x, e.z, 0.1); return; }
      if (e.x !== undefined && e.z !== undefined) walkTo(clamp(e.x, -EDGE, EDGE), clamp(e.z, -EDGE, EDGE), "pause", 0.06 * CS);
    }),
  ];

  function wearShell(id: CrabShellId) {
    if (shellId === id) return;
    shellId = id;
    if (shellObj) rig.shellMount.remove(shellObj);
    let s = shells.get(id);
    if (!s) { s = makeShell(id); s.traverse((o) => { o.castShadow = true; }); shells.set(id, s); }
    shellObj = s;
    rig.shellMount.add(s);
  }

  function placeStart() {
    for (let k = 0; k < 40; k++) {
      const px = (rnd() - 0.5) * 2 * EDGE * 0.8, pz = -EDGE * (0.2 + rnd() * 0.7);
      if (good(px, pz)) { x = px; z = pz; break; }
    }
    y = ground(x, z);
    heading = rnd() * Math.PI * 2;
    setMode("pause", 0.8);
  }

  function steerTo(px: number, pz: number, dt: number, sp: number): number {
    const dx = px - x, dz = pz - z, d = Math.hypot(dx, dz);
    const want = Math.atan2(dx, dz);
    let dh = want - heading;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    heading += clamp(dh, -5 * dt, 5 * dt);
    // Slow down while turning hard, like a crab that first turns, then goes.
    const go = Math.max(0, Math.cos(dh)) * sp;
    const step = Math.min(go * dt, d);
    const nx = x + Math.sin(heading) * step, nz = z + Math.cos(heading) * step;
    const climb = Math.abs(ground(nx, nz) - ground(x, z)) / Math.max(step, 1e-4);
    if (step > 0 && (climb > 1.4 || !inBounds(nx, nz) || (mode !== "flee" && blocked(nx, nz)))) {
      stuck += dt;
      return d;
    }
    x = nx; z = nz;
    speed = step / Math.max(dt, 1e-4);
    return d - step;
  }

  function think(dt: number) {
    modeT += dt;
    speed = 0;
    // Water comes first: run uphill.
    if (mode !== "hide" && mode !== "flee" && wetNear(x, z, 0.35 * CS)) {
      let bx = x, bz = z - 1, best = -Infinity;
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const px = clamp(x + Math.sin(a) * 1.3, -EDGE, EDGE), pz = clamp(z + Math.cos(a) * 1.3, -EDGE, EDGE);
        const score = ground(px, pz) - 3 * water(px, pz) - 0.15 * pz - (slope(px, pz) > 1 ? 1 : 0);
        if (score > best) { best = score; bx = px; bz = pz; }
      }
      tx = bx; tz = bz;
      setMode("flee", 6);
    }
    switch (mode) {
      case "pause":
        if (modeT > modeDur) {
          nextScratch -= modeDur;
          const t = nextScratch < 0 ? buriedTreasure() : null;
          if (t) { nextScratch = 25 + rnd() * 25; scratchAt(t.x, t.z); } else pickWander();
        }
        break;
      case "goto":
      case "wander": {
        const left = steerTo(tx, tz, dt, WALK);
        if (left < arriveDist) {
          const next = afterArrive;
          if (next === "inspect") setMode("inspect", 2.4 + rnd() * 1.4);
          else if (next === "scratch") setMode("scratch", 3 + rnd() * 1.5);
          else setMode("pause", 0.4 + rnd() * 1.6);
        } else if (stuck > 0.8 || modeT > modeDur) {
          pickWander();
        }
        break;
      }
      case "flee": {
        const left = steerTo(tx, tz, dt, RUN);
        if (left < 0.08 * CS || modeT > modeDur || stuck > 0.6) {
          if (wetNear(x, z, 0.35 * CS) && modeT < 12) { modeT = Math.min(modeT, modeDur - 1); stuck = 0; heading += Math.PI * 0.5; }
          else setMode("pause", 0.5);
        }
        break;
      }
      case "inspect":
      case "scratch": {
        // Face the thing.
        const want = Math.atan2(lookX - x, lookZ - z);
        let dh = want - heading;
        while (dh > Math.PI) dh -= Math.PI * 2;
        while (dh < -Math.PI) dh += Math.PI * 2;
        heading += clamp(dh, -4 * dt, 4 * dt);
        if (modeT > modeDur) pickWander();
        break;
      }
      case "hide":
        if (modeT > modeDur) setMode("pause", 0.6);
        break;
      case "dance":
        heading += dt * (modeT < 1.4 ? 2.4 : -2.4);
        if (modeT > modeDur) setMode("pause", 0.5);
        break;
    }
  }

  function animate(dt: number) {
    const t = ctx.env.time;
    // Hiding: everything soft pulls into the shell.
    const wantHide = mode === "hide" ? (modeT < modeDur - 0.8 ? 1 : 0.35) : 0;
    hide += (wantHide - hide) * Math.min(1, dt * (wantHide > hide ? 14 : 3));
    const out = 1 - hide;
    rig.soft.scale.setScalar(0.25 + 0.75 * out);
    rig.soft.position.set(0, -0.008 * hide, -0.03 * hide);

    // Walking: an alternating tripod gait, legs swing and lift.
    gait += dt * (speed * 70 + (mode === "dance" ? 8 : 0));
    for (const L of rig.legs) {
      const ph = gait + ((L.k + (L.side > 0 ? 1 : 0)) % 2) * Math.PI;
      const moving = Math.min(1, speed * 12 + (mode === "dance" ? 1 : 0));
      L.pivot.rotation.y = Math.sin(ph) * 0.4 * moving * L.side + (L.k - 1) * 0.25 * L.side;
      L.pivot.rotation.z = Math.max(0, Math.cos(ph)) * 0.35 * moving * L.side + (mode === "scratch" && L.k === 0 ? Math.sin(t * 18) * 0.3 * L.side : 0);
    }
    // Body: a little bob when walking, a breath when still, a tilt to the slope.
    const bob = speed > 0.01 ? Math.abs(Math.sin(gait)) * 0.003 : Math.sin(t * 2.2) * 0.0008;
    rig.body.position.y = bob + (mode === "dance" ? Math.abs(Math.sin(t * 9)) * 0.012 : 0) - 0.004 * hide;
    rig.body.rotation.z = mode === "dance" ? Math.sin(t * 9) * 0.22 : mode === "hide" && modeT < 0.4 ? Math.sin(t * 60) * 0.06 : 0;
    rig.body.rotation.x = mode === "scratch" ? 0.18 + Math.sin(t * 14) * 0.04 : 0;

    // Eyes look about now and then; up and forward when inspecting.
    eyeT -= dt;
    if (eyeT < 0) {
      eyeT = 0.6 + rnd() * 1.8;
      eyeTarget = [(rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.6];
    }
    // Blinks now and then (both eyes, sometimes one: a wink when it cheers); stalks stretch up
    // when it looks at something or gets a fright, and droop a little while it rests.
    blinkT -= dt;
    if (blinkT < 0) { blinkT = 2 + rnd() * 3.5; blink = 1; wink = mode === "dance" || rnd() < 0.12 ? (rnd() < 0.5 ? 0 : 1) : -1; }
    blink = Math.max(0, blink - dt * 7);
    const stretch = mode === "inspect" ? 1.22 : mode === "flee" || (mode === "hide" && modeT < 0.3) ? 1.3 : mode === "pause" ? 0.95 : 1.05;
    rig.eyes.forEach((e, i) => {
      const lid = e.getObjectByName("lid");
      if (lid) lid.scale.y = 1 - (wink === -1 || wink === i ? Math.sin(blink * Math.PI) * 0.88 : 0);
      e.scale.y += (stretch - e.scale.y) * Math.min(1, dt * 8);
      const s = i === 0 ? -1 : 1;
      const tx2 = (mode === "inspect" ? -0.35 : 0) + eyeTarget[i * 2];
      const tz2 = -s * 0.25 + eyeTarget[i * 2 + 1] * 0.5 + (mode === "dance" ? Math.sin(t * 12 + i) * 0.3 : 0);
      e.rotation.x += (tx2 - e.rotation.x) * Math.min(1, dt * 10);
      e.rotation.z += (tz2 - e.rotation.z) * Math.min(1, dt * 10);
    });
    rig.antennae.forEach((a, i) => {
      a.rotation.y = Math.sin(t * 3.1 + i * 1.7) * 0.35;
      a.rotation.x = Math.sin(t * 2.3 + i) * 0.2 - (mode === "inspect" ? 0.3 : 0);
    });
    // Claws: snip now and then, wave when dancing, dig when scratching, tap when inspecting.
    snipT -= dt;
    if (snipT < 0) { snipT = 1.5 + rnd() * 3; snip = 1; }
    snip = Math.max(0, snip - dt * 4);
    rig.claws.forEach((c, i) => {
      let rx = 0.1, ry = 0;
      if (mode === "dance") { rx = -1.1 + Math.sin(t * 9 + i * Math.PI) * 0.4; ry = c.side * 0.3; }
      else if (mode === "scratch") rx = 0.4 + Math.sin(t * 16 + i * Math.PI) * 0.5;
      else if (mode === "inspect") rx = -0.25 + (i === 0 ? Math.max(0, Math.sin(t * 5)) * 0.35 : 0);
      c.arm.rotation.x += (rx - c.arm.rotation.x) * Math.min(1, dt * 12);
      c.arm.rotation.y += (ry - c.arm.rotation.y) * Math.min(1, dt * 12);
      const open = mode === "dance" ? Math.max(0, Math.sin(t * 14 + i)) * 0.5 : Math.sin(snip * Math.PI) * 0.5;
      c.finger.rotation.x = -open;
    });
  }

  return {
    group,
    set(o, shell) {
      wearShell(shell);
      if (o && !on) placeStart();
      on = o;
      group.visible = o;
    },
    position() {
      if (!on) return null;
      return { x, y: y + 0.04, z };
    },
    update(dt) {
      if (!on) return;
      dt = Math.min(dt, 0.1);
      think(dt);
      animate(dt);
      // Follow the ground, tilted to the slope.
      const g = ground(x, z);
      y += (g - y) * Math.min(1, dt * 12);
      const e = 0.05;
      const fx = Math.sin(heading), fz = Math.cos(heading);
      const wantPitch = Math.atan2(ground(x - fx * e, z - fz * e) - ground(x + fx * e, z + fz * e), 2 * e);
      const wantRoll = Math.atan2(ground(x + fz * e, z - fx * e) - ground(x - fz * e, z + fx * e), 2 * e);
      pitch += (wantPitch - pitch) * Math.min(1, dt * 8);
      roll += (wantRoll - roll) * Math.min(1, dt * 8);
      rig.root.position.set(x, y + 0.002 * CS, z);
      rig.root.rotation.set(pitch, heading, roll, "YXZ");
    },
    dispose() {
      for (const off of offs) off();
    },
  };
}
