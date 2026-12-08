// A tiny DOM helper: h("div.sign.sign--red", { onclick }, children) and friends.

export type Child = Node | string | number | null | undefined | false | Child[];
type Attrs = Record<string, unknown>;

function append(el: Node, child: Child): void {
  if (child === null || child === undefined || child === false) return;
  if (Array.isArray(child)) { for (const c of child) append(el, c); return; }
  el.appendChild(typeof child === "object" ? child : document.createTextNode(String(child)));
}

/** Make an element. tag is "name.class.class"; attrs may hold on* handlers, style (string or object, custom properties allowed), and any attribute. */
export function h<E extends HTMLElement = HTMLElement>(tag: string, attrs?: Attrs | Child, ...children: Child[]): E {
  const [name, ...classes] = tag.split(".");
  const el = document.createElement(name || "div") as E;
  if (classes.length) el.className = classes.join(" ");
  if (attrs && (typeof attrs !== "object" || attrs instanceof Node || Array.isArray(attrs))) {
    children.unshift(attrs as Child);
  } else if (attrs) {
    setAttrs(el, attrs as Attrs);
  }
  append(el, children);
  return el;
}

export function setAttrs(el: Element, attrs: Attrs): void {
  for (const key in attrs) {
    const v = attrs[key];
    if (v === undefined || v === null || v === false) continue;
    if (key.startsWith("on") && typeof v === "function") {
      el.addEventListener(key.slice(2), v as EventListener);
    } else if (key === "style" && typeof v === "object") {
      const st = (el as HTMLElement).style;
      for (const k in v as Record<string, string | number>) st.setProperty(k, String((v as Record<string, string | number>)[k]));
    } else if (key === "class") {
      el.classList.add(...String(v).split(/\s+/).filter(Boolean));
    } else if (v === true) {
      el.setAttribute(key, "");
    } else {
      el.setAttribute(key, String(v));
    }
  }
}

/** An inline SVG from markup. */
export function svg(markup: string, cls?: string): SVGSVGElement {
  const tpl = document.createElement("template");
  tpl.innerHTML = markup.trim();
  const el = tpl.content.firstElementChild as SVGSVGElement;
  if (cls) el.classList.add(...cls.split(" "));
  el.setAttribute("aria-hidden", "true");
  el.setAttribute("focusable", "false");
  return el;
}

export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

/** Set text only when it changed (cheap to call every tick). */
export function setText(el: Element, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

/** Set a CSS custom property or style only when it changed. */
export function setVar(el: HTMLElement, name: string, value: string): void {
  if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
}

export function toggle(el: Element, cls: string, on: boolean): void {
  if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on);
}

/** Restart a CSS animation class. */
export function replay(el: HTMLElement, cls: string): void {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

/** A stable pseudo-random number 0..1 from a string (for tilts and peel offsets that don't change per render). */
export function seeded(key: string): number {
  let x = 2166136261;
  for (let i = 0; i < key.length; i++) { x ^= key.charCodeAt(i); x = Math.imul(x, 16777619); }
  x ^= x >>> 13; x = Math.imul(x, 0x5bd1e995); x ^= x >>> 15;
  return (x >>> 0) / 4294967296;
}

export const reducedMotion = (): boolean =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Format a number the hut's way: 1 240 with a thin space. */
export function num(n: number): string {
  const s = String(Math.round(n));
  return s.length > 4 ? s.replace(/\B(?=(\d{3})+(?!\d))/g, " ") : s;
}
