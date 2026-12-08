// Pictures of things and molds come from the renderer (async data URLs). This puts them in an <img>
// that fills in when ready, with a soft placeholder meanwhile.
import type { Renderer } from "../core/contracts";
import type { MoldId, ThingKind } from "../core/catalog";
import { h } from "./dom";

const cache = new Map<string, Promise<string>>();

function img(key: string, make: () => Promise<string>, alt: string, cls: string): HTMLImageElement {
  let p = cache.get(key);
  if (!p) { p = make(); cache.set(key, p); p.catch(() => cache.delete(key)); }
  const el = h<HTMLImageElement>(`img.pic.is-loading${cls ? "." + cls : ""}`, { alt, draggable: "false", decoding: "async" });
  p.then((src) => { el.src = src; el.classList.remove("is-loading"); }).catch(() => el.classList.add("is-broken"));
  return el;
}

export function thingImg(r: Renderer, kind: ThingKind, variant = 0, alt = "", cls = "", size = 96): HTMLImageElement {
  return img(`t:${kind}:${variant}:${size}`, () => r.thingIcon(kind, variant, size), alt, cls);
}

export function moldImg(r: Renderer, mold: MoldId, alt = "", cls = "", size = 96): HTMLImageElement {
  return img(`m:${mold}:${size}`, () => r.moldIcon(mold, size), alt, cls);
}
