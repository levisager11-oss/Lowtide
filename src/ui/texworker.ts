// Paints the hut's textures (texpaint.ts) off the main thread. Where the worker has canvases of its
// own it hands back finished PNG files (encoding is the slow part); otherwise the pixels.
import { chalkStrokes, paintTextures, type TexPixels } from "./texpaint";

/** A finished picture: its CSS property and its PNG. */
export interface TexFile { name: string; png: Blob; }

const scope = self as unknown as { onmessage: ((e: MessageEvent) => void) | null; postMessage(m: unknown, transfer?: Transferable[]): void };

async function files(px: TexPixels[]): Promise<TexFile[]> {
  return Promise.all(px.map(async (t) => {
    const c = new OffscreenCanvas(t.w, t.h);
    const ctx = c.getContext("2d")!;
    const img = ctx.createImageData(t.w, t.h);
    img.data.set(t.data);
    ctx.putImageData(img, 0, 0);
    if (t.name === "--tex-chalk") chalkStrokes(ctx as unknown as CanvasRenderingContext2D);
    return { name: t.name, png: await c.convertToBlob({ type: "image/png" }) };
  }));
}

scope.onmessage = async () => {
  const px = paintTextures();
  if (typeof OffscreenCanvas === "function") {
    try { scope.postMessage(await files(px)); return; } catch { /* pixels instead */ }
  }
  scope.postMessage(px, px.map((t) => t.data.buffer));
};
