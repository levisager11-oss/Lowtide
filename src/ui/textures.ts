// The hut's materials, painted once at start into small tiling pictures (no image files):
// wood grain, peeling paint (the mask and the shadow at its edges), sun-faded brush strokes,
// chalkboard smudges, chalk dust, cork and paper. They become CSS custom properties --tex-*.
//
// The pictures (texpaint.ts) are painted and encoded as PNG files in a worker while the main thread
// builds the beach, and become blob addresses rather than long data addresses in a style sheet.
// Where a worker has no canvas of its own it sends the pixels and they are encoded here; where
// there are no workers at all they are painted here, a picture at a time.
import { chalkStrokes, texJobs, type TexPixels } from "./texpaint";
import type { TexFile } from "./texworker";
import TexWorker from "./texworker?worker&inline";

function canvasOf(t: TexPixels): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = t.w; c.height = t.h;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(t.w, t.h);
  img.data.set(t.data);
  ctx.putImageData(img, 0, 0);
  if (t.name === "--tex-chalk") chalkStrokes(ctx);
  return c;
}

/** A picture's address: a blob (encoded off the main thread where the browser can) or, failing that, data. */
function address(c: HTMLCanvasElement): Promise<string> {
  return new Promise((resolve) => {
    const data = () => resolve(c.toDataURL("image/png"));
    if (typeof c.toBlob !== "function" || typeof URL.createObjectURL !== "function") { data(); return; }
    try { c.toBlob((b) => (b ? resolve(URL.createObjectURL(b)) : data()), "image/png"); } catch { data(); }
  });
}

const yieldTask = () => new Promise<void>((r) => { const ch = new MessageChannel(); ch.port1.onmessage = () => r(); ch.port2.postMessage(0); });

/** What the worker sends back: finished files, or the pixels to put in canvases here. */
type Painted = TexFile | TexPixels;

/** A worker that has not answered by then is not coming (a page that may not run one quietly). */
const WORKER_WAIT = 6000;

function inWorker(): Promise<Painted[]> {
  return new Promise((resolve, reject) => {
    let w: Worker;
    try { w = new TexWorker(); } catch (err) { reject(err); return; }
    const timer = setTimeout(() => fail(new Error("textures: no answer")), WORKER_WAIT);
    const fail = (err: unknown) => { clearTimeout(timer); w.terminate(); reject(err); };
    w.onmessage = (e) => {
      clearTimeout(timer);
      w.terminate();
      const got = e.data as Painted[];
      if (Array.isArray(got) && got.length === texJobs().length) resolve(got); else reject(new Error("textures: odd reply"));
    };
    w.onerror = fail;
    w.onmessageerror = fail;
    w.postMessage(0);
  });
}

async function onMainThread(): Promise<TexPixels[]> {
  const out: TexPixels[] = [];
  for (const [name, make] of texJobs()) {
    const [w, h, data] = make();
    out.push({ name, w, h, data });
    await yieldTask();
  }
  return out;
}

let painting: Promise<void> | null = null;

/**
 * Paint every texture once and publish it as --tex-* on the page. Safe to call again: the first
 * call starts the work; the promise settles once the style is in.
 */
export function installTextures(): Promise<void> {
  if (painting) return painting;
  painting = (async () => {
    let px: Painted[];
    try { px = typeof Worker === "function" ? await inWorker() : await onMainThread(); }
    catch { px = await onMainThread(); }
    const urls = await Promise.all(px.map((t) => ("png" in t ? Promise.resolve(URL.createObjectURL(t.png)) : address(canvasOf(t)))));
    const style = document.createElement("style");
    style.dataset.lowtide = "textures";
    style.textContent = ":root{" + px.map((t, i) => `${t.name}:url(${urls[i]});`).join("") + "}";
    document.head.appendChild(style);
  })();
  return painting;
}
