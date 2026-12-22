// The pixels of the hut's materials (textures.ts puts them on the page): wood grain, peeling paint
// (the mask and the shadow at its edges), sun-faded brush strokes, chalkboard dust, chalk grain,
// cork, paper and canvas weave. Pure arithmetic with no DOM, so it can run in a worker
// (texworker.ts) while the main thread builds the beach.

/** One picture's pixels (RGBA rows, top first). */
export interface TexPixels { name: string; w: number; h: number; data: Uint8ClampedArray; }

function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Value noise that tiles with period (px, py) lattice cells. */
function vnoise(x: number, y: number, px: number, py: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const m = (a: number, p: number) => ((a % p) + p) % p;
  const x0 = m(xi, px), x1 = m(xi + 1, px), y0 = m(yi, py), y1 = m(yi + 1, py);
  const a = hash(x0, y0, seed), b = hash(x1, y0, seed), c = hash(x0, y1, seed), d = hash(x1, y1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function fbm(x: number, y: number, px: number, py: number, seed: number, oct = 4): number {
  let sum = 0, amp = 0.5, norm = 0;
  for (let o = 0; o < oct; o++) {
    sum += amp * vnoise(x, y, px, py, seed + o * 17);
    norm += amp; amp *= 0.5; x *= 2; y *= 2; px *= 2; py *= 2;
  }
  return sum / norm;
}

const ss = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Pixels painted one by one: `px` writes the RGBA of (u, v) at d[i..i+3]. */
function paint(w: number, h: number, px: (u: number, v: number, d: Uint8ClampedArray, i: number) => void): [number, number, Uint8ClampedArray] {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) px(x / w, y / h, d, i);
  return [w, h, d];
}
const put = (d: Uint8ClampedArray, i: number, r: number, g: number, b: number, a: number) => { d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = a; };

/** Dark streaks of wood grain over any plank colour. Tiles; wide along x. */
function grain() {
  return paint(512, 128, (u, v, d, i) => {
    const warp = fbm(u * 3, v * 2, 3, 2, 11);
    const rings = v * 9 + warp * 3.2 + vnoise(u * 2, v * 1, 2, 1, 5) * 0.8;
    const line = Math.pow(0.5 + 0.5 * Math.sin(rings * Math.PI * 2), 10);
    const fiber = vnoise(u * 8, v * 110, 8, 110, 3);
    const fine = vnoise(u * 32, v * 128, 32, 128, 9);
    const a = Math.min(1, line * 0.62 + Math.pow(fiber, 3) * 0.34 + fine * 0.1);
    put(d, i, 52, 30, 14, a * 200);
  });
}

const PEEL = 384;
/** Where paint is still there (high) and where it flaked off (low), elongated along the grain: one value per pixel. */
function peelField(seed: number, upright = false): Float64Array {
  const f = new Float64Array(PEEL * PEEL);
  for (let y = 0, k = 0; y < PEEL; y++) for (let x = 0; x < PEEL; x++, k++) {
    const u = upright ? y / PEEL : x / PEEL, v = upright ? x / PEEL : y / PEEL;
    // (On a wall the paint comes off in long narrow strips along its boards.)
    f[k] = upright
      ? fbm(u * 3, v * 17, 3, 17, seed) * 0.76 + vnoise(u * 22, v * 64, 22, 64, seed + 3) * 0.24
      : fbm(u * 5, v * 11, 5, 11, seed) * 0.72 + vnoise(u * 28, v * 44, 28, 44, seed + 3) * 0.28;
  }
  return f;
}
/** Paint that is still there (opaque) and chips where it flaked off (clear). */
function peelMask(t: number, f: Float64Array) {
  return paint(PEEL, PEEL, (_u, _v, d, i) => put(d, i, 0, 0, 0, 255 * (1 - ss(t - 0.006, t + 0.006, f[i >> 2]))));
}
/** The thin shadow and raw-wood edge where paint lifted (lies under the paint, shows in the chips). */
function peelRim(t: number, f: Float64Array) {
  return paint(PEEL, PEEL, (_u, _v, d, i) => {
    const fv = f[i >> 2];
    const band = ss(t - 0.004, t + 0.002, fv) * (1 - ss(t + 0.012, t + 0.04, fv));
    const inner = ss(t + 0.03, t + 0.09, fv);
    if (band > inner * 0.3) put(d, i, 38, 20, 8, band * 150);
    else put(d, i, 255, 236, 205, inner * 40);
  });
}

/** Sun-bleached blotches and brush streaks on paint: white where it faded, dark where the brush dragged. */
function fade() {
  return paint(384, 384, (u, v, d, i) => {
    const bleach = ss(0.42, 0.78, fbm(u * 3, v * 3, 3, 3, 21)) * 0.4;
    const brush = vnoise(u * 3, v * 64, 3, 64, 23) - 0.5;
    const light = bleach + Math.max(0, brush) * 0.16;
    const dark = Math.max(0, -brush) * 0.18;
    if (light >= dark) put(d, i, 255, 250, 240, light * 255); else put(d, i, 30, 16, 8, dark * 255);
  });
}

/** Old chalk dust on a slate (textures.ts adds the eraser swirls and ghosts of writing). */
function chalkDustField() {
  return paint(512, 512, (u, v, d, i) => {
    const f = fbm(u * 4, v * 4, 4, 4, 31);
    const speck = hash(Math.floor(u * 512), Math.floor(v * 512), 7) > 0.985 ? 0.12 : 0;
    put(d, i, 240, 240, 232, (ss(0.35, 0.85, f) * 0.09 + speck) * 255);
  });
}

/** Grainy alpha for chalk strokes (used as a mask on chalk text). */
function chalkDust() {
  return paint(128, 128, (u, v, d, i) => {
    const n = vnoise(u * 64, v * 64, 64, 64, 51) * 0.6 + vnoise(u * 16, v * 32, 16, 32, 53) * 0.4;
    const drop = hash(Math.floor(u * 128), Math.floor(v * 128), 55) > 0.9 ? 0.25 : 1;
    put(d, i, 0, 0, 0, Math.min(1, 0.35 + n * 0.85) * drop * 255);
  });
}

function cork() {
  return paint(256, 256, (u, v, d, i) => {
    const clump = fbm(u * 12, v * 12, 12, 12, 61, 3);
    const g = hash(Math.floor(u * 256), Math.floor(v * 256), 63);
    const g2 = hash(Math.floor(u * 128), Math.floor(v * 128), 64);
    let t = clump * 0.55 + g * 0.3 + g2 * 0.15;
    if (g > 0.97) t = 1.15;
    if (g < 0.04) t = -0.2;
    put(d, i, 112 + t * 92, 74 + t * 70, 40 + t * 46, 255);
  });
}

function paper() {
  return paint(256, 256, (u, v, d, i) => {
    const f = fbm(u * 6, v * 6, 6, 6, 71, 3);
    const fib = Math.pow(vnoise(u * 40, v * 6, 40, 6, 73), 6);
    const dark = (1 - f) * 0.07 + fib * 0.08;
    put(d, i, 110, 80, 40, dark * 255);
  });
}

/** Woven cotton canvas, for awnings and the share window. */
function weave() {
  return paint(64, 64, (u, v, d, i) => {
    const x = u * 64, y = v * 64;
    const warp = Math.sin(x * Math.PI) * 0.5 + 0.5, weft = Math.sin(y * Math.PI) * 0.5 + 0.5;
    const over = (Math.floor(x) + Math.floor(y)) % 2 ? warp : weft;
    const n = hash(Math.floor(x), Math.floor(y), 81) * 0.3;
    put(d, i, 70, 50, 30, (0.2 - over * 0.16 + n * 0.12) * 255);
  });
}

/** The pictures in the order they are made, each one step. Masks of one field share it. */
export function texJobs(): [string, () => [number, number, Uint8ClampedArray]][] {
  let f91: Float64Array | null = null, f93: Float64Array | null = null, f95: Float64Array | null = null, f97: Float64Array | null = null;
  const p91 = () => (f91 ??= peelField(91)), p93 = () => (f93 ??= peelField(93));
  const p95 = () => (f95 ??= peelField(95)), p97 = () => (f97 ??= peelField(97, true));
  return [
    ["--tex-grain", grain],
    ["--tex-peel", () => peelMask(0.64, p91())],
    ["--tex-peel-rim", () => peelRim(0.64, p91())],
    ["--tex-peel-ink", () => peelMask(0.715, p95())],
    ["--tex-peel-letters", () => peelMask(0.765, p95())],
    ["--tex-peel-heavy", () => peelMask(0.585, p93())],
    ["--tex-peel-heavy-rim", () => peelRim(0.585, p93())],
    ["--tex-peel-v", () => peelMask(0.655, p97())],
    ["--tex-peel-v-rim", () => peelRim(0.655, p97())],
    ["--tex-fade", fade],
    ["--tex-chalk", chalkDustField],
    ["--tex-chalkdust", chalkDust],
    ["--tex-cork", cork],
    ["--tex-paper", paper],
    ["--tex-weave", weave],
  ];
}

/** What chalkStrokes draws with: a canvas's 2D context (on the page or offscreen). */
type Ctx2D = Pick<CanvasRenderingContext2D, "filter" | "strokeStyle" | "lineWidth" | "beginPath" | "arc" | "stroke" | "moveTo" | "lineTo">;

/** Eraser swirls and ghosts of writing over the slate's chalk dust (--tex-chalk). */
export function chalkStrokes(ctx: Ctx2D): void {
  let s = 41;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  ctx.filter = "blur(9px)";
  for (let i = 0; i < 7; i++) {
    ctx.strokeStyle = `rgba(245,245,235,${0.035 + rnd() * 0.04})`;
    ctx.lineWidth = 30 + rnd() * 40;
    ctx.beginPath();
    const cx = rnd() * 512, cy = rnd() * 512, r = 60 + rnd() * 120, a0 = rnd() * 6;
    ctx.arc(cx, cy, r, a0, a0 + 1.5 + rnd() * 2);
    ctx.stroke();
  }
  ctx.filter = "blur(1.4px)";
  for (let i = 0; i < 14; i++) {
    ctx.strokeStyle = `rgba(245,245,235,${0.04 + rnd() * 0.04})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    let x = rnd() * 512, y = rnd() * 512;
    ctx.moveTo(x, y);
    for (let k = 0; k < 8; k++) { x += 6 + rnd() * 10; y += (rnd() - 0.5) * 14; ctx.lineTo(x, y); }
    ctx.stroke();
  }
}

/** Every picture's pixels at once. */
export function paintTextures(): TexPixels[] {
  return texJobs().map(([name, make]) => { const [w, h, data] = make(); return { name, w, h, data }; });
}
