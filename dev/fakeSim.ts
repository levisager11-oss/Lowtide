// A stand-in simulation for developing the renderer's look: a static beach with a hand-built
// castle (keep, round towers, walls, a drip spire, a moat with water, a channel, a dry pile,
// a packed sea wall), wet zones, and scripted sea: a level, fronts that roll in and land as
// surges running up the plot and back, with foam.
import { beachProfile } from "../src/core/beachProfile";
import { CELL, HALF, LOW_TIDE, N, TOY, WAVE_RUNUP, cellX, cellZ, clamp, smoothstep } from "../src/core/constants";
import type { BeachId, MoldId } from "../src/core/catalog";
import type { BrushOp, BrushResult, DirtyRect, Metrics, SeaDrive, SeaState, Sim, SimFields, StampOp, StampResult, Thing, ThingSpec, WaveFront } from "../src/core/contracts";

export interface FakeSim extends Sim {
  /** Set the scripted time (s) directly, e.g. for repeatable screenshots. */
  setTime(t: number): void;
  /** Seconds between automatic waves (0: none). */
  wavePeriod: number;
  /** Strength of the next waves. */
  wavePower: number;
  /** Mark the whole plot changed (after editing fields by hand). */
  touchAll(): void;
  /** Raise (+) or dig (-) the ground at a point (dev brush). */
  poke(x: number, z: number, r: number, dh: number): void;
}

export function createFakeSim(beach0: BeachId = "dunes"): FakeSim {
  const NN = N * N;
  const f: SimFields = {
    base: new Float32Array(NN), bed: new Float32Array(NN), ground: new Float32Array(NN), moist: new Float32Array(NN),
    pack: new Float32Array(NN), water: new Float32Array(NN), vx: new Float32Array(NN), vz: new Float32Array(NN),
    foam: new Float32Array(NN), silt: new Float32Array(NN),
  };
  const moatLevel = new Float32Array(NN).fill(-99);
  const baseMoist = new Float32Array(NN);
  let beach = beach0;
  let time = 0;
  let level = LOW_TIDE, target = LOW_TIDE, rate = 0.01;
  let swell = 0.3;
  const fronts: WaveFront[] = [];
  let surgeT0 = -100, surgePower = 0;
  let nextWave = 3;
  let dirty: DirtyRect | null = null;
  const markDirty = (i0: number, j0: number, i1: number, j1: number) => {
    i0 = clamp(i0, 0, N - 1); j0 = clamp(j0, 0, N - 1); i1 = clamp(i1, 0, N - 1); j1 = clamp(j1, 0, N - 1);
    if (!dirty) dirty = { i0, j0, i1, j1 };
    else dirty = { i0: Math.min(dirty.i0, i0), j0: Math.min(dirty.j0, j0), i1: Math.max(dirty.i1, i1), j1: Math.max(dirty.j1, j1) };
  };

  // ---- Shapes (heights above the base at a point, and how they're made).
  interface Shape { h: (x: number, z: number) => number; moist: number; pack: number; }
  const crenel = (along: number, top: number, step = 0.15) => (Math.sin(along * Math.PI * 2 / step) > 0 ? top : top - 0.06);
  const box = (x: number, z: number, cx: number, cz: number, hx: number, hz: number) => Math.max(Math.abs(x - cx) - hx, Math.abs(z - cz) - hz);
  // The castle is drawn at life size and scaled by TOY (a 5.4 m castle, towers 1.6 m tall).
  const CX = 0, CZ = -1.0 / TOY;

  function castle(wx0: number, wz0: number): { h: number; moist: number; pack: number } | null {
    const x = wx0 / TOY, z = wz0 / TOY;
    let h = 0, moist = 0, pack = 0;
    const put = (v: number, m: number, p: number) => { if (v * TOY > h) { h = v * TOY; moist = m; pack = p; } };
    // Keep: square, flat top with a rim of merlons.
    const kd = box(x, z, CX, CZ, 0.5, 0.5);
    if (kd < 0.008) {
      const soft = smoothstep(0.008, -0.004, kd);
      const rim = kd > -0.07 ? crenel((x - CX) + (z - CZ), 0.62) : 0.54;
      put(rim * soft, 0.55, 0.85);
      // Door dent on the seaward face.
      if (Math.abs(x - CX) < 0.09 && z > CZ + 0.42 && h < 0.3) { /* */ }
    }
    // Spire on the keep (drip castle style).
    const sr = Math.hypot(x - CX, z - CZ);
    if (sr < 0.28) {
      const cone = 0.54 + (0.28 - sr) * 1.9 + Math.sin(Math.atan2(z - CZ, x - CX) * 7 + sr * 40) * 0.012 * (sr / 0.28);
      put(cone, 0.75, 0.6);
    }
    // Round towers at the corners.
    for (const [tx, tz] of [[-1.05, -1.05], [1.05, -1.05], [-1.05, 1.05], [1.05, 1.05]]) {
      const r = Math.hypot(x - CX - tx, z - CZ - tz);
      if (r < 0.31) {
        const soft = smoothstep(0.31, 0.295, r);
        const ang = Math.atan2(z - CZ - tz, x - CX - tx);
        const top = r > 0.22 ? (Math.sin(ang * 8) > 0 ? 0.82 : 0.74) : 0.72;
        put(top * soft, 0.55, 0.85);
      }
    }
    // Walls between the towers, with a walkway and merlons on the outside.
    const wx = Math.abs(x - CX), wz = Math.abs(z - CZ);
    if ((wx < 1.05 && Math.abs(wz - 1.05) < 0.09) || (wz < 1.05 && Math.abs(wx - 1.05) < 0.09)) {
      const along = Math.abs(wz - 1.05) < 0.09 ? x : z;
      const outer = (Math.abs(wz - 1.05) < 0.09 ? wz : wx) > 1.08;
      put(outer ? crenel(along, 0.46) : 0.4, 0.6, 0.8);
    }
    return h > 0 ? { h, moist, pack } : null;
  }

  const MZ = CZ * TOY, MR = 3.6;
  function moatDepth(x: number, z: number): number {
    // A rounded-square ring around the castle.
    const rr = Math.pow(Math.pow(Math.abs(x - CX), 4) + Math.pow(Math.abs(z - MZ), 4), 0.25);
    const ring = Math.abs(rr - MR);
    let dep = ring < 0.36 ? 0.24 * smoothstep(0.36, 0.2, ring) : 0;
    // A channel from the moat towards the sea.
    if (Math.abs(x - 1.2) < 0.2 && z > MZ + MR - 0.1 && z < 4.6) dep = Math.max(dep, 0.16 * smoothstep(0.2, 0.08, Math.abs(x - 1.2)));
    return dep;
  }

  function build(): void {
    let i: number, j: number;
    for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
      const k = j * N + i, x = cellX(i), z = cellZ(j);
      const b = beachProfile(beach, x, z);
      f.base[k] = b;
      f.bed[k] = b - 0.45;
      let g = b, m = 0, p = 0;
      // Moisture of the untouched beach: soaked low down, damp above, dry on the berm.
      const above = b - LOW_TIDE;
      m = 1 - smoothstep(0.02, 0.5, above);
      m = Math.max(m, 0.35 * (1 - smoothstep(0.4, 0.75, above)));
      const c = castle(x, z);
      if (c) { g = b + c.h; m = Math.max(m, c.moist); p = c.pack; }
      const md = moatDepth(x, z);
      if (md > 0) { g = b - md; m = 0.95; p = 0.3; moatLevel[k] = b - 0.06; }
      // Spoil heaped on the moat's outer bank.
      const rr = Math.pow(Math.pow(Math.abs(x - CX), 4) + Math.pow(Math.abs(z - MZ), 4), 0.25);
      if (md === 0 && rr > MR + 0.36 && rr < MR + 0.9) { g += 0.08 * Math.sin((rr - MR - 0.36) / 0.54 * Math.PI); m = Math.max(m, 0.45); }
      // A dry pile of poured sand, cone-shaped (dry sand slumps to ~33 degrees).
      const pr = Math.hypot(x + 4.0, z + 4.1);
      if (pr < 0.75) { g = Math.max(g, b + (0.75 - pr) * 0.62); m = 0.04; p = 0; }
      // A packed, damp sea wall near the water's edge.
      const sw = Math.abs(z - 3.5 - Math.sin(x * 0.7) * 0.15);
      if (Math.abs(x + 2.0) < 2.2 && sw < 0.3) { g = Math.max(g, b + 0.22 * smoothstep(0.3, 0.14, sw)); m = Math.max(m, 0.62); p = 0.9; }
      // A hole dug near the water, filled from below.
      const hr = Math.hypot(x - 3.7, z - 3.1);
      if (hr < 0.7) { g = Math.min(g, b - 0.2 * smoothstep(0.7, 0.4, hr)); m = 0.97; moatLevel[k] = LOW_TIDE + 0.06; }
      // Footprints along a path from the back towards the water.
      for (let s = 0; s < 9; s++) {
        const fx = -4.4 + (s % 2 ? 0.28 : -0.28) + s * 0.06, fz = -4.7 + s * 0.8;
        const e = Math.hypot((x - fx) / 0.11, (z - fz) / 0.26);
        if (e < 1) { g -= 0.03 * (1 - e * e); p = Math.max(p, 0.5); }
      }
      f.ground[k] = g; f.moist[k] = m; f.pack[k] = p;
      baseMoist[k] = m;
    }
    // Edits fade at the plot's edge so the plot joins the beach.
    for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
      const k = j * N + i;
      const e = Math.min(i, j, N - 1 - i, N - 1 - j);
      if (e < 8) {
        const t = e / 8;
        f.ground[k] = f.base[k] + (f.ground[k] - f.base[k]) * t;
        if (moatLevel[k] > -99 && t < 1) moatLevel[k] = -99;
      }
    }
    markDirty(0, 0, N - 1, N - 1);
  }

  // ---- The scripted sea.
  function surgeShape(t: number): number {
    if (t < 0) return 0;
    if (t < 1.6) return Math.sin((t / 1.6) * Math.PI / 2);
    return Math.exp(-(t - 1.6) * 0.45);
  }

  function stepWater(dt: number): void {
    const ts = time - surgeT0;
    const sh = surgeShape(ts);
    const sh2 = surgeShape(ts + dt * 4);
    const rising = sh2 > sh;
    const runLevel = level + surgePower * 0.34 * sh;
    // The incoming crest moving up the plot during the first moments.
    const zc = HALF - ts * 3.2;
    const crestA = ts < 2.2 && ts > 0 ? surgePower * 0.09 * (1 - ts / 2.2) : 0;
    for (let j = 0; j < N; j++) {
      const z = cellZ(j);
      // Swash: the level along z, slightly sloping so water runs back down.
      const lz = runLevel - (HALF - z) * 0.004 * sh;
      const crest = crestA * Math.exp(-(((z - zc) / 0.5) ** 2));
      for (let i = 0; i < N; i++) {
        const k = j * N + i, g = f.ground[k];
        const x = cellX(i);
        const wob = Math.sin(x * 1.3 + time * 0.8) * 0.004 + Math.sin(x * 3.1 - time * 1.7) * 0.002;
        let surf = Math.max(level + wob, lz + wob) + crest;
        let d = surf - g;
        let vz = 0, vx = 0;
        let foam = f.foam[k] * Math.exp(-dt * 0.7);
        if (d > 0 && z > -HALF + 0.5) {
          vz = rising ? -1.4 * surgePower : 0.8 * surgePower * sh;
          vx = Math.sin(x * 0.9 + z) * 0.08;
          if (rising && d < 0.03) foam = Math.max(foam, 0.95 * surgePower);
          if (crest > 0.01) foam = Math.max(foam, clamp(crest * 8, 0, 1));
          if (d < 0.05 && !rising && sh > 0.1) foam = Math.max(foam, 0.35 * sh);
        } else d = 0;
        // Standing water in the moat and the hole.
        if (moatLevel[k] > -99) {
          const md = moatLevel[k] + wob * 0.3 - g;
          if (md > d) { d = md; vx = Math.sin(time * 0.5 + z * 2) * 0.05; vz = Math.cos(time * 0.4 + x * 2) * 0.05; }
        }
        f.water[k] = Math.max(0, d);
        f.vx[k] = vx; f.vz[k] = vz;
        f.foam[k] = d > 0 || foam > 0.02 ? foam : 0;
        f.silt[k] = d > 0 ? clamp(Math.abs(vz) * 0.25 * (1 - smoothstep(0, 0.2, d)) + f.silt[k] * 0.98, 0, 0.6) : 0;
      }
    }
    // Sand the water reaches gets wet.
    let wetChanged = false;
    for (let k = 0; k < NN; k++) {
      if (f.water[k] > 0.002 && f.moist[k] < 0.97) { f.moist[k] = Math.min(0.98, f.moist[k] + dt * 2); wetChanged = true; }
    }
    if (wetChanged) markDirty(0, Math.floor(N * 0.3), N - 1, N - 1);
  }

  const sea: SeaState = { level, target, swell, fronts };
  const things: Thing[] = [];
  const sim: FakeSim = {
    fields: f,
    get sea() { sea.level = level; sea.target = target; sea.swell = swell; return sea; },
    things,
    get beach() { return beach; },
    get time() { return time; },
    get waterActive() { return true; },
    wavePeriod: 9,
    wavePower: 0.8,
    reset(b) { beach = b; fronts.length = 0; surgeT0 = -100; build(); },
    step(dt) {
      time += dt;
      if (Math.abs(target - level) > 1e-4) level += Math.sign(target - level) * Math.min(Math.abs(target - level), rate * dt);
      if (sim.wavePeriod > 0 && time > nextWave) { nextWave = time + sim.wavePeriod; sim.sendWave(sim.wavePower); }
      for (let i = fronts.length - 1; i >= 0; i--) {
        fronts[i].z -= fronts[i].speed * dt;
        if (fronts[i].z <= HALF) { surgeT0 = time; surgePower = fronts[i].power; fronts.splice(i, 1); }
      }
      stepWater(dt);
    },
    settle() { /* */ },
    setSea(d: SeaDrive) { if (d.level !== undefined) target = d.level; if (d.rate !== undefined) rate = d.rate; if (d.swell !== undefined) swell = d.swell; },
    sendWave(power) { fronts.push({ z: HALF + WAVE_RUNUP, power, speed: 3.5 }); },
    brush(_op: BrushOp): BrushResult { return { taken: 0, takenMoist: 0, placed: 0 }; },
    moldInfo(_m: MoldId, s: number) { return { radius: 0.3 * TOY * s, height: 0.4 * TOY * s, volume: 0.02 * TOY ** 3 * s }; },
    stamp(_op: StampOp): StampResult { return { ok: true, used: 0 }; },
    beginStroke() { }, endStroke() { }, undo() { return false; }, redo() { return false; },
    canUndo: false, canRedo: false, clearHistory() { },
    addThing(sp: ThingSpec) {
      const id = things.length + 1;
      things.push({ id, kind: sp.kind, variant: sp.variant ?? 0, x: sp.x, y: sim.groundAt(sp.x, sp.z), z: sp.z, rot: sp.rot ?? 0, scale: sp.scale ?? 1, tilt: 0, tiltDir: 0, state: "ok", integrity: 1 });
      return id;
    },
    removeThing(id) { const i = things.findIndex((t) => t.id === id); if (i >= 0) things.splice(i, 1); },
    moveThing() { }, unbury() { }, thing(id) { return things.find((t) => t.id === id); },
    groundAt(x, z) {
      const ci = (x + HALF) / CELL - 0.5, cj = (z + HALF) / CELL - 0.5;
      if (ci < 0 || cj < 0 || ci > N - 1 || cj > N - 1) return beachProfile(beach, x, z);
      const i0 = Math.floor(ci), j0 = Math.floor(cj), i1 = Math.min(N - 1, i0 + 1), j1 = Math.min(N - 1, j0 + 1);
      const fx = ci - i0, fz = cj - j0, g = f.ground;
      const a = g[j0 * N + i0], b = g[j0 * N + i1], c = g[j1 * N + i0], d = g[j1 * N + i1];
      return (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
    },
    waterAt(x, z) {
      const i = Math.floor((x + HALF) / CELL), j = Math.floor((z + HALF) / CELL);
      if (i < 0 || j < 0 || i >= N || j >= N) return Math.max(0, level - beachProfile(beach, x, z));
      return f.water[j * N + i];
    },
    raycast(ox, oy, oz, dx, dy, dz) {
      let t = 0, prev = 0;
      const above = (tt: number) => oy + dy * tt - sim.groundAt(ox + dx * tt, oz + dz * tt);
      if (above(0) < 0) return null;
      for (let s = 0; s < 1200 && t < 120; s++) {
        prev = t;
        t += Math.max(0.01, Math.min(0.5, above(t) * 0.5));
        if (above(t) < 0) {
          let a = prev, b = t;
          for (let k = 0; k < 24; k++) { const m = (a + b) / 2; if (above(m) < 0) b = m; else a = m; }
          const x = ox + dx * b, z = oz + dz * b;
          return { x, y: sim.groundAt(x, z), z };
        }
      }
      return null;
    },
    measure(): Metrics { return { built: 0, dug: 0, tallest: 0, tallestX: 0, tallestZ: 0, moat: 0, flooded: 0 }; },
    measureAround() { return { built: 0, tallest: 0, water: 0 }; },
    takeDirty() { const d = dirty; dirty = null; return d; },
    save() { return new Uint8Array(0); },
    load() { /* */ },
    setTime(t) {
      // Re-run the scripted sea up to time t so a screenshot shows the same moment every time.
      fronts.length = 0; surgeT0 = -100; nextWave = 3; time = 0;
      f.foam.fill(0); f.silt.fill(0);
      f.moist.set(baseMoist);
      const dt = 1 / 30;
      while (time < t - 1e-6) sim.step(Math.min(dt, t - time));
      markDirty(0, 0, N - 1, N - 1);
    },
    touchAll() { markDirty(0, 0, N - 1, N - 1); },
    poke(x, z, r, dh) {
      const i0 = Math.floor((x - r + HALF) / CELL), i1 = Math.ceil((x + r + HALF) / CELL);
      const j0 = Math.floor((z - r + HALF) / CELL), j1 = Math.ceil((z + r + HALF) / CELL);
      for (let j = Math.max(8, j0); j <= Math.min(N - 9, j1); j++) for (let i = Math.max(8, i0); i <= Math.min(N - 9, i1); i++) {
        const d = Math.hypot(cellX(i) - x, cellZ(j) - z) / r;
        if (d >= 1) continue;
        const k = j * N + i;
        f.ground[k] += dh * (1 - d * d) * (1 - d * d);
        f.moist[k] = Math.max(f.moist[k], dh > 0 ? 0.5 : f.moist[k]);
      }
      markDirty(i0, j0, i1, j1);
    },
  };
  build();
  return sim;
}
