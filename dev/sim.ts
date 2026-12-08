// A bench for the simulation: a top-down shaded view of sand, moisture, water and foam, a
// cross-section under the mouse, every brush, molds, things, waves and the tide.
// Run: npx vite --port 5183 --strictPort, then open http://127.0.0.1:5183/dev/sim.html
import { createBus } from "../src/core/bus";
import { BEACHES, BRUSHES, MOLDS, THING_KINDS, THINGS, type BeachId, type BrushKind, type MoldId, type ThingKind } from "../src/core/catalog";
import { CELL, HALF, LOW_TIDE, N, cellX, cellZ } from "../src/core/constants";
import { createSim } from "../src/sim";

const bus = createBus();
const sim = createSim(bus);
const F = sim.fields;
/** The internal state, for the undercut view. */
const world = (sim as unknown as { __world: { undercut: Float32Array } }).__world;

const top = document.getElementById("top") as HTMLCanvasElement;
const side = document.getElementById("side") as HTMLCanvasElement;
const ctx = top.getContext("2d")!;
const sctx = side.getContext("2d")!;
const off = document.createElement("canvas");
off.width = N; off.height = N;
const octx = off.getContext("2d")!;
const img = octx.createImageData(N, N);
const SCALE = top.width / N;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const range = (id: string) => {
  const el = $<HTMLInputElement>(id);
  const out = document.getElementById(id + "V");
  const show = () => { if (out) out.textContent = Number(el.value).toFixed(2); };
  el.addEventListener("input", show); show();
  return () => Number(el.value);
};
const radius = range("radius"), strength = range("strength"), cmoist = range("cmoist");
const mscale = range("mscale"), mrot = range("mrot"), wpow = range("wpow"), swell = range("swell");

type Tool = BrushKind | "mold" | "place" | "hand";
let tool: Tool = "pour";
const toolsEl = $("tools");
for (const t of [...BRUSHES, "mold", "place", "hand"] as Tool[]) {
  const b = document.createElement("button");
  b.textContent = t;
  b.onclick = () => { tool = t; for (const x of toolsEl.children) x.classList.toggle("on", x === b); };
  if (t === tool) b.classList.add("on");
  toolsEl.appendChild(b);
}
const moldSel = $<HTMLSelectElement>("mold");
for (const m of MOLDS) moldSel.add(new Option(m, m));
const thingSel = $<HTMLSelectElement>("thing");
for (const k of THING_KINDS) thingSel.add(new Option(`${k} (${THINGS[k].cls})`, k));
thingSel.value = "flag";
const beachSel = $<HTMLSelectElement>("beach");
for (const b of BEACHES) beachSel.add(new Option(b, b));
beachSel.onchange = () => { sim.reset(beachSel.value as BeachId); sim.setSea({ swell: swell() }); };
$<HTMLInputElement>("swell").addEventListener("input", () => sim.setSea({ swell: swell(), period: 7 }));

// ---- Event log ----
const logLines: string[] = [];
function log(s: string) { logLines.unshift(`${sim.time.toFixed(1).padStart(6)} ${s}`); logLines.length = Math.min(logLines.length, 10); $("log").textContent = logLines.join("\n"); }
const counts: Record<string, number> = {};
bus.on("sim:wave", (e) => { counts.wave = (counts.wave ?? 0) + 1; log(`wave ${e.power.toFixed(2)}`); });
bus.on("sim:collapse", (e) => { counts.collapse = (counts.collapse ?? 0) + 1; log(`collapse ${(e.volume * 1000).toFixed(2)} L at ${e.x.toFixed(2)},${e.z.toFixed(2)}`); });
bus.on("sim:splash", (e) => { counts.splash = (counts.splash ?? 0) + 1; if (e.power > 0.3) log(`splash ${e.power.toFixed(2)}`); });
bus.on("sim:thing", (e) => { counts.thing = (counts.thing ?? 0) + 1; log(`thing ${e.kind} #${e.id} ${e.what}`); });

// ---- Input ----
let mouse: { x: number; z: number } | null = null;
let down = false, last = { x: 0, z: 0 }, dir = { x: 0, z: 0 }, levelY = 0;
let held: number | null = null;
/** The part of the plot on screen (world x, z of its top-left corner and its side, m). Right-click zooms. */
const view = { x0: -HALF, z0: -HALF, size: 2 * HALF };
/** World to canvas pixels. */
const sx = (x: number) => ((x - view.x0) / view.size) * top.width;
const sz = (z: number) => ((z - view.z0) / view.size) * top.height;
const sl = (len: number) => (len / view.size) * top.width;
function zoom(cx: number, cz: number, size: number) {
  size = Math.min(2 * HALF, Math.max(0.5, size));
  view.size = size;
  view.x0 = Math.min(HALF - size, Math.max(-HALF, cx - size / 2));
  view.z0 = Math.min(HALF - size, Math.max(-HALF, cz - size / 2));
}
const toWorld = (ev: MouseEvent) => {
  const r = top.getBoundingClientRect();
  return { x: view.x0 + ((ev.clientX - r.left) / r.width) * view.size, z: view.z0 + ((ev.clientY - r.top) / r.height) * view.size };
};
top.addEventListener("contextmenu", (ev) => {
  ev.preventDefault();
  const p = toWorld(ev);
  zoom(p.x, p.z, view.size < 2 * HALF ? 2 * HALF : HALF / 2);
});
top.addEventListener("mousemove", (ev) => { mouse = toWorld(ev); });
top.addEventListener("mouseleave", () => { mouse = null; });
top.addEventListener("mousedown", (ev) => {
  const p = toWorld(ev);
  mouse = p; down = true; last = p; dir = { x: 0, z: 0 };
  levelY = sim.groundAt(p.x, p.z);
  sim.beginStroke();
  if (tool === "mold") {
    const r = sim.stamp({ mold: moldSel.value as MoldId, x: p.x, z: p.z, rot: mrot(), scale: mscale(), carried: Infinity });
    log(`stamp ${moldSel.value}: ${r.ok ? `${(r.used * 1000).toFixed(1)} L` : r.reason}`);
  } else if (tool === "place") {
    const id = sim.addThing({ kind: thingSel.value as ThingKind, x: p.x, z: p.z, rot: mrot() });
    log(`placed ${thingSel.value} #${id}`);
  } else if (tool === "hand") {
    let best: number | null = null, bd = 0.25;
    for (const t of sim.things) { const d = Math.hypot(t.x - p.x, t.z - p.z); if (d < bd) { bd = d; best = t.id; } }
    held = best;
  }
});
window.addEventListener("mouseup", () => { if (down) sim.endStroke(); down = false; held = null; });
window.addEventListener("keydown", (ev) => {
  if (ev.key === "w") sim.sendWave(wpow());
  if (ev.key === "z") sim.undo();
  if (ev.key === "y") sim.redo();
  if (ev.key === " ") { paused = !paused; ev.preventDefault(); }
});

let paused = false;
let saved: Uint8Array | null = null;
$("wave").onclick = () => sim.sendWave(wpow());
$("set").onclick = () => { for (let k = 0; k < 5; k++) setTimeout(() => sim.sendWave(wpow() * (0.8 + 0.1 * k)), k * 4500); };
$("tidein").onclick = () => sim.setSea({ level: 0.1, rate: 0.02 });
$("tideout").onclick = () => sim.setSea({ level: LOW_TIDE, rate: 0.03 });
$("undo").onclick = () => sim.undo();
$("redo").onclick = () => sim.redo();
$("save").onclick = () => { saved = sim.save(); log(`saved ${(saved.length / 1024).toFixed(1)} KB`); };
$("load").onclick = () => { if (saved) { sim.load(saved); log("loaded"); } };
$("reset").onclick = () => sim.reset(beachSel.value as BeachId);
$("pause").onclick = () => { paused = !paused; };
$("castle").onclick = () => demoCastle(0, 0.6);
const modeSel = $<HTMLSelectElement>("mode");

/** A small castle to test the sea on: a keep, towers, a wall and a moat in front. */
function demoCastle(cx: number, cz: number, withWall = true) {
  const brush = (kind: BrushKind, x: number, z: number, r: number, dx = 0, dz = 0, s = 1) =>
    sim.brush({ kind, x, z, radius: r, strength: s, dt: 1 / 30, dirX: dx, dirZ: dz, carried: Infinity, carriedMoist: 0.6 });
  sim.beginStroke();
  // Toy scale: the keep is about 1 m across, the bucket towers 0.62 m.
  sim.stamp({ mold: "keep", x: cx, z: cz, rot: 0, scale: 1, carried: Infinity });
  sim.stamp({ mold: "square", x: cx, z: cz, rot: 0, scale: 1, carried: Infinity });
  sim.stamp({ mold: "spire", x: cx, z: cz, rot: 0, scale: 1, carried: Infinity });
  for (const [dx, dz] of [[-0.95, 0.55], [0.95, 0.55]]) sim.stamp({ mold: "bucket", x: cx + dx, z: cz + dz, rot: 0, scale: 1, carried: Infinity });
  sim.stamp({ mold: "wallblock", x: cx, z: cz + 0.75, rot: 0, scale: 1, carried: Infinity });
  if (withWall) for (let x = -1.4; x <= 1.4; x += 0.04) brush("wall", cx + x, cz + 1.35, 0.2, 1, 0);
  for (let x = -1.5; x <= 1.5; x += 0.04) brush("trench", cx + x, cz + 1.75, 0.2, 1, 0);
  sim.endStroke();
}

// ---- Drawing ----
const lightX = -0.62, lightY = 0.55, lightZ = -0.56; // low sun from the land side, to the left
const shadowSlope = Math.tan(0.5); // ~29° sun elevation for cast shadows (along -x .. +x)
const shadow = new Float32Array(N * N);

function draw() {
  const g = F.ground, m = F.moist, p = F.pack, h = F.water, fo = F.foam, si = F.silt, b = F.base;
  // Cast shadows: sweep each row from the sun's side.
  for (let j = 0; j < N; j++) {
    let horizon = -10;
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      horizon -= shadowSlope * CELL;
      const gg = g[k];
      shadow[k] = gg < horizon - 0.004 ? 1 : 0;
      if (gg > horizon) horizon = gg;
    }
  }
  const d = img.data;
  const mode = modeSel.value;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      const gx = (g[i < N - 1 ? k + 1 : k] - g[i > 0 ? k - 1 : k]) / (2 * CELL);
      const gz = (g[j < N - 1 ? k + N : k] - g[j > 0 ? k - N : k]) / (2 * CELL);
      const inv = 1 / Math.hypot(gx, 1, gz);
      let lam = (-gx * lightX + lightY - gz * lightZ) * inv;
      lam = Math.max(0, lam) * (shadow[k] ? 0.45 : 1);
      const shade = 0.35 + 0.85 * lam;
      let r: number, gr: number, bl: number;
      if (mode === "sand") {
        const mm = Math.pow(m[k], 0.8);
        r = 238 - 95 * mm; gr = 214 - 92 * mm; bl = 168 - 82 * mm;
        const pk = p[k] * 0.25;
        r -= 18 * pk; gr -= 6 * pk; bl += 8 * pk;
      } else if (mode === "moisture") { r = 255 * (1 - m[k]); gr = 200; bl = 255 * m[k]; }
      else if (mode === "packing") { r = 255 * p[k]; gr = 120; bl = 255 * (1 - p[k]); }
      else { const u = Math.min(1, world.undercut[k]); r = 200 + 55 * u; gr = 200 * (1 - u); bl = 120; }
      r *= shade; gr *= shade; bl *= shade;
      // Built sand above the beach is outlined faintly so heights read.
      const dh = g[k] - b[k];
      if (dh < -0.02) { r *= 0.93; gr *= 0.95; }
      const w = h[k];
      if (w > 0.0005) {
        const a = 1 - Math.exp(-w * 16);
        const deep = Math.min(1, w / 0.35);
        let wr = 95 - 65 * deep, wg = 175 - 85 * deep, wb = 180 - 60 * deep;
        const s = si[k];
        wr += (150 - wr) * s * 0.6; wg += (128 - wg) * s * 0.6; wb += (90 - wb) * s * 0.6;
        // Light the water surface by its slope, so waves and fronts show.
        const ex = ((g[i < N - 1 ? k + 1 : k] + h[i < N - 1 ? k + 1 : k]) - (g[i > 0 ? k - 1 : k] + h[i > 0 ? k - 1 : k])) / (2 * CELL);
        const ez = ((g[j < N - 1 ? k + N : k] + h[j < N - 1 ? k + N : k]) - (g[j > 0 ? k - N : k] + h[j > 0 ? k - N : k])) / (2 * CELL);
        const wl = 1 + 2.2 * (-ex * lightX - ez * lightZ);
        wr *= wl; wg *= wl; wb *= wl;
        r += (wr - r) * a; gr += (wg - gr) * a; bl += (wb - bl) * a;
      }
      const f = Math.min(1, fo[k] * 1.3);
      if (f > 0) { r += (250 - r) * f; gr += (250 - gr) * f; bl += (245 - bl) * f; }
      const o = k * 4;
      d[o] = r; d[o + 1] = gr; d[o + 2] = bl; d[o + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = false;
  const c0 = (view.x0 + HALF) / CELL, r0 = (view.z0 + HALF) / CELL, cs = view.size / CELL;
  ctx.drawImage(off, c0, r0, cs, cs, 0, 0, top.width, top.height);
  // Things.
  for (const t of sim.things) {
    const px = sx(t.x), pz = sz(t.z);
    const def = THINGS[t.kind];
    const col = { stake: "#c8442f", light: "#f6c445", float: "#8fcfc0", heavy: "#555", log: "#8a5a2b", piece: "#d9b98a" }[def.cls];
    ctx.globalAlpha = t.state === "buried" ? 0.3 : 1;
    ctx.fillStyle = col;
    ctx.strokeStyle = t.state === "floating" ? "#fff" : t.state === "fallen" ? "#f00" : "#000";
    ctx.beginPath();
    ctx.arc(px, pz, Math.max(3, sl(def.radius * t.scale)), 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // Fronts on the way (as ticks along the bottom edge).
  ctx.fillStyle = "#fff";
  for (const fr of sim.sea.fronts) ctx.fillRect(0, top.height - 3 - (fr.z - HALF) * 3, 18, 2);
  // Cursor.
  if (mouse) {
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.beginPath();
    const r = tool === "mold" ? sim.moldInfo(moldSel.value as MoldId, mscale()).radius : radius();
    ctx.arc(sx(mouse.x), sz(mouse.z), sl(r), 0, Math.PI * 2);
    ctx.stroke();
  }
  drawSide();
}

let sideRow = N / 2;
function drawSide() {
  if (mouse) sideRow = Math.max(0, Math.min(N - 1, Math.floor((mouse.z + HALF) / CELL)));
  const W = side.width, H = side.height;
  sctx.fillStyle = "#1a2224"; sctx.fillRect(0, 0, W, H);
  const row = sideRow * N;
  const i0 = Math.max(0, Math.floor((view.x0 + HALF) / CELL)), i1 = Math.min(N - 1, Math.ceil((view.x0 + view.size + HALF) / CELL));
  let lo = Infinity, hi = -Infinity;
  for (let i = i0; i <= i1; i++) { lo = Math.min(lo, F.ground[row + i], F.base[row + i]); hi = Math.max(hi, F.ground[row + i] + F.water[row + i]); }
  // True proportions (1:1) when it fits.
  const pxPerM = Math.min(W / view.size, (H - 34) / Math.max(0.3, hi - lo + 0.05));
  const Y = (y: number) => H - 8 - (y - lo + 0.02) * pxPerM;
  const cw = sl(CELL);
  sctx.fillStyle = "#cdb37f";
  for (let i = i0; i <= i1; i++) {
    const y = Y(F.ground[row + i]);
    sctx.fillRect(sx(cellX(i) - CELL / 2), y, cw + 0.5, H - y);
  }
  sctx.fillStyle = "rgba(60,140,170,0.75)";
  for (let i = i0; i <= i1; i++) {
    const h = F.water[row + i];
    if (h > 0.0005) { const yg = Y(F.ground[row + i]); const yw = Y(F.ground[row + i] + h); sctx.fillRect(sx(cellX(i) - CELL / 2), yw, cw + 0.5, yg - yw); }
  }
  sctx.strokeStyle = "rgba(255,255,255,0.35)";
  sctx.beginPath();
  for (let i = i0; i <= i1; i++) { const y = Y(F.base[row + i]); if (i === i0) sctx.moveTo(sx(cellX(i)), y); else sctx.lineTo(sx(cellX(i)), y); }
  sctx.stroke();
  sctx.fillStyle = "#cfe"; sctx.fillText(`row ${sideRow} (z ${cellZ(sideRow).toFixed(2)})  sea ${sim.sea.level.toFixed(2)}`, 6, 14);
  // A second strip: the cross-shore profile through the mouse column, on the right side.
  if (mouse) {
    const col = Math.max(0, Math.min(N - 1, Math.floor((mouse.x + HALF) / CELL)));
    sctx.fillText(`col ${col} (x ${cellX(col).toFixed(2)})  ground ${sim.groundAt(mouse.x, mouse.z).toFixed(3)}  water ${sim.waterAt(mouse.x, mouse.z).toFixed(3)}`, 6, 28);
  }
}

// ---- Loop ----
let lastT = performance.now(), stepMs = 0, stepMax = 0, frames = 0;
function frame(now: number) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  if (down && mouse) {
    const mx = mouse.x - last.x, mz = mouse.z - last.z, ml = Math.hypot(mx, mz);
    if (ml > 0.003) { dir = { x: mx / ml, z: mz / ml }; last = { ...mouse }; } else if (ml < 1e-6) dir = { x: dir.x * 0.8, z: dir.z * 0.8 };
    if (tool === "hand" && held !== null) sim.moveThing(held, mouse.x, mouse.z);
    else if ((BRUSHES as readonly string[]).includes(tool)) {
      const dl = Math.hypot(dir.x, dir.z);
      sim.brush({ kind: tool as BrushKind, x: mouse.x, z: mouse.z, radius: radius(), strength: strength(), dt, dirX: dl > 0.5 ? dir.x / dl : 0, dirZ: dl > 0.5 ? dir.z / dl : 0, carried: Infinity, carriedMoist: cmoist(), levelY });
    }
  }
  if (!paused) {
    const t0 = performance.now();
    sim.step($<HTMLInputElement>("slow").checked ? dt * 0.25 : dt);
    const t = performance.now() - t0;
    stepMs = stepMs * 0.95 + t * 0.05;
    stepMax = Math.max(stepMax * 0.995, t);
  }
  sim.takeDirty();
  draw();
  if (++frames % 10 === 0) {
    const m = sim.measure();
    $("stats").textContent =
      `step ${stepMs.toFixed(2)} ms (max ${stepMax.toFixed(1)})  water ${sim.waterActive ? "awake" : "resting"}\n` +
      `time ${sim.time.toFixed(1)} s  sea ${sim.sea.level.toFixed(3)} -> ${sim.sea.target.toFixed(2)}  fronts ${sim.sea.fronts.length}\n` +
      `built ${(m.built * 1000).toFixed(1)} L  dug ${(m.dug * 1000).toFixed(1)} L  moat ${(m.moat * 1000).toFixed(1)} L\n` +
      `tallest ${(m.tallest * 100).toFixed(1)} cm  flooded ${(m.flooded * 100).toFixed(0)}%  things ${sim.things.length}\n` +
      `events ${JSON.stringify(counts)}`;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// For scripted looks (Playwright) and the console.
(window as unknown as Record<string, unknown>).dbg = {
  sim, bus, demoCastle, draw, zoom,
  setTool: (t: Tool) => { tool = t; },
  pause: (p: boolean) => { paused = p; },
  /** Run the sim for some seconds as fast as possible (in 1/60 steps). */
  run: (seconds: number) => { for (let s = 0; s < Math.round(seconds * 60); s++) sim.step(1 / 60); draw(); },
  setMode: (m: string) => { modeSel.value = m; },
  look: (row: number) => { mouse = null; sideRow = row; },
};
