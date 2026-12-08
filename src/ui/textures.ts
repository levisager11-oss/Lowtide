// The hut's materials, painted once at start into small tiling pictures (no image files):
// wood grain, peeling paint (the mask and the shadow at its edges), sun-faded brush strokes,
// chalkboard smudges, chalk dust, cork and paper. They become CSS custom properties --tex-*.

type Px = (u: number, v: number) => [number, number, number, number];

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

function paint(w: number, h: number, px: Px): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b, a] = px(x / w, y / h);
    const i = (y * w + x) * 4;
    d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = a;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

const url = (c: HTMLCanvasElement) => `url(${c.toDataURL("image/png")})`;

/** Dark streaks of wood grain over any plank colour. Tiles; wide along x. */
function grain(): HTMLCanvasElement {
  return paint(512, 128, (u, v) => {
    const warp = fbm(u * 3, v * 2, 3, 2, 11);
    const rings = v * 9 + warp * 3.2 + vnoise(u * 2, v * 1, 2, 1, 5) * 0.8;
    const line = Math.pow(0.5 + 0.5 * Math.sin(rings * Math.PI * 2), 10);
    const fiber = vnoise(u * 8, v * 110, 8, 110, 3);
    const fine = vnoise(u * 32, v * 128, 32, 128, 9);
    const a = Math.min(1, line * 0.62 + Math.pow(fiber, 3) * 0.34 + fine * 0.1);
    return [52, 30, 14, a * 200];
  });
}

/** Paint that is still there (opaque) and chips where it flaked off (clear), elongated along the grain. */
function peelField(u: number, v: number, seed: number): number {
  return fbm(u * 5, v * 11, 5, 11, seed) * 0.72 + vnoise(u * 28, v * 44, 28, 44, seed + 3) * 0.28;
}
function peelMask(t: number, seed: number, upright = false): HTMLCanvasElement {
  return paint(384, 384, (u, v) => {
    const f = upright ? peelField(v, u, seed) : peelField(u, v, seed);
    return [0, 0, 0, 255 * (1 - ss(t - 0.006, t + 0.006, f))];
  });
}
/** The thin shadow and raw-wood edge where paint lifted (lies under the paint, shows in the chips). */
function peelRim(t: number, seed: number, upright = false): HTMLCanvasElement {
  return paint(384, 384, (u, v) => {
    const f = upright ? peelField(v, u, seed) : peelField(u, v, seed);
    const band = ss(t - 0.004, t + 0.002, f) * (1 - ss(t + 0.012, t + 0.04, f));
    const inner = ss(t + 0.03, t + 0.09, f);
    if (band > inner * 0.3) return [38, 20, 8, band * 150];
    return [255, 236, 205, inner * 40];
  });
}

/** Sun-bleached blotches and brush streaks on paint: white where it faded, dark where the brush dragged. */
function fade(): HTMLCanvasElement {
  return paint(384, 384, (u, v) => {
    const bleach = ss(0.42, 0.78, fbm(u * 3, v * 3, 3, 3, 21)) * 0.4;
    const brush = vnoise(u * 3, v * 64, 3, 64, 23) - 0.5;
    const light = bleach + Math.max(0, brush) * 0.16;
    const dark = Math.max(0, -brush) * 0.18;
    return light >= dark ? [255, 250, 240, light * 255] : [30, 16, 8, dark * 255];
  });
}

/** Old chalk dust, eraser swirls and ghosts of writing on a slate. */
function chalkSmudge(): HTMLCanvasElement {
  const c = paint(512, 512, (u, v) => {
    const f = fbm(u * 4, v * 4, 4, 4, 31);
    const speck = hash(Math.floor(u * 512), Math.floor(v * 512), 7) > 0.985 ? 0.12 : 0;
    return [240, 240, 232, (ss(0.35, 0.85, f) * 0.09 + speck) * 255];
  });
  const ctx = c.getContext("2d")!;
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
  return c;
}

/** Grainy alpha for chalk strokes (used as a mask on chalk text). */
function chalkDust(): HTMLCanvasElement {
  return paint(128, 128, (u, v) => {
    const n = vnoise(u * 64, v * 64, 64, 64, 51) * 0.6 + vnoise(u * 16, v * 32, 16, 32, 53) * 0.4;
    const drop = hash(Math.floor(u * 128), Math.floor(v * 128), 55) > 0.9 ? 0.25 : 1;
    return [0, 0, 0, Math.min(1, 0.35 + n * 0.85) * drop * 255];
  });
}

function cork(): HTMLCanvasElement {
  return paint(256, 256, (u, v) => {
    const clump = fbm(u * 12, v * 12, 12, 12, 61, 3);
    const g = hash(Math.floor(u * 256), Math.floor(v * 256), 63);
    const g2 = hash(Math.floor(u * 128), Math.floor(v * 128), 64);
    let t = clump * 0.55 + g * 0.3 + g2 * 0.15;
    if (g > 0.97) t = 1.15;
    if (g < 0.04) t = -0.2;
    const r = 112 + t * 92, gg = 74 + t * 70, b = 40 + t * 46;
    return [r, gg, b, 255];
  });
}

function paper(): HTMLCanvasElement {
  return paint(256, 256, (u, v) => {
    const f = fbm(u * 6, v * 6, 6, 6, 71, 3);
    const fib = Math.pow(vnoise(u * 40, v * 6, 40, 6, 73), 6);
    const dark = (1 - f) * 0.07 + fib * 0.08;
    return [110, 80, 40, dark * 255];
  });
}

/** Woven cotton canvas, for awnings and the share window. */
function weave(): HTMLCanvasElement {
  return paint(64, 64, (u, v) => {
    const x = u * 64, y = v * 64;
    const warp = Math.sin(x * Math.PI) * 0.5 + 0.5, weft = Math.sin(y * Math.PI) * 0.5 + 0.5;
    const over = (Math.floor(x) + Math.floor(y)) % 2 ? warp : weft;
    const n = hash(Math.floor(x), Math.floor(y), 81) * 0.3;
    return [70, 50, 30, (0.2 - over * 0.16 + n * 0.12) * 255];
  });
}

let done = false;

/** Paint every texture once and publish it as --tex-* on the page. */
export function installTextures(): void {
  if (done) return;
  done = true;
  const vars: Record<string, string> = {
    "--tex-grain": url(grain()),
    "--tex-peel": url(peelMask(0.64, 91)),
    "--tex-peel-rim": url(peelRim(0.64, 91)),
    "--tex-peel-ink": url(peelMask(0.715, 95)),
    "--tex-peel-letters": url(peelMask(0.765, 95)),
    "--tex-peel-heavy": url(peelMask(0.585, 93)),
    "--tex-peel-heavy-rim": url(peelRim(0.585, 93)),
    "--tex-peel-v": url(peelMask(0.61, 97, true)),
    "--tex-peel-v-rim": url(peelRim(0.61, 97, true)),
    "--tex-fade": url(fade()),
    "--tex-chalk": url(chalkSmudge()),
    "--tex-chalkdust": url(chalkDust()),
    "--tex-cork": url(cork()),
    "--tex-paper": url(paper()),
    "--tex-weave": url(weave()),
  };
  const style = document.createElement("style");
  style.dataset.lowtide = "textures";
  style.textContent = ":root{" + Object.entries(vars).map(([k, v]) => `${k}:${v};`).join("") + "}";
  document.head.appendChild(style);
}
