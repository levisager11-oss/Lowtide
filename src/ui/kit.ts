// Builders for the hut's pieces. Every screen is made from these, so the whole interface is one hand.
import { h, seeded, svg, type Child } from "./dom";
import { icon, type IconName } from "./icons";
import type { ToolId } from "../core/catalog";

export type Paint = "red" | "white" | "foam" | "teal" | "sun" | "buoy" | "bone-teal";

/** Give a painted piece its own patch of peel, so no two signs chip the same way. */
export function peel<E extends HTMLElement>(el: E, key: string): E {
  const r = seeded(key), r2 = seeded(key + "~");
  el.style.setProperty("--peel-x", `${Math.round(r * 380)}px`);
  el.style.setProperty("--peel-y", `${Math.round(r2 * 380)}px`);
  return el;
}

/** A painted board with stencil lettering. */
export function sign(text: Child, opts: { paint?: Paint; cls?: string; heavy?: boolean; key?: string; tag?: string } = {}): HTMLElement {
  const el = h(`${opts.tag ?? "div"}.painted.board.sign.p-${opts.paint ?? "red"}${opts.heavy ? ".heavy" : ""}${opts.cls ? "." + opts.cls.split(" ").join(".") : ""}`,
    h("span.sign__text.paint-ink", text));
  return peel(el, opts.key ?? String(text));
}

/**
 * Hang a piece from rope. "v": two ropes meet at a brass hook above. "up": two ropes run straight up
 * (off the top of the screen or to a beam). "one": a single string to a nail.
 */
export function hang(el: HTMLElement, opts: { ropes?: "v" | "up" | "one"; length?: number; cls?: string; eyes?: [number, number] } = {}): HTMLElement {
  const kind = opts.ropes ?? "v";
  const len = opts.length ?? 40;
  const [a, b] = opts.eyes ?? [14, 86];
  let paths = "";
  if (kind === "v") paths = `M50 0 L${a} ${len}M50 0 L${b} ${len}`;
  else if (kind === "up") paths = `M${a} 0 L${a} ${len}M${b} 0 L${b} ${len}`;
  else paths = `M50 0 L50 ${len}`;
  const ropes = svg(`<svg class="hang__ropes" viewBox="0 0 100 ${len}" preserveAspectRatio="none" style="height:${len}px">
    <path class="r1" d="${paths}" vector-effect="non-scaling-stroke"/>
    <path class="r2" d="${paths}" vector-effect="non-scaling-stroke"/>
    <path class="r3" d="${paths}" vector-effect="non-scaling-stroke"/>
  </svg>`);
  const wrap = h(`div.hang.hang--${kind}${opts.cls ? "." + opts.cls.split(" ").join(".") : ""}`, { style: { "margin-top": `${len}px` } }, ropes, el);
  if (kind !== "one") {
    wrap.append(h("span.eye", { style: { left: `calc(${a}% - 6px)` } }), h("span.eye", { style: { left: `calc(${b}% - 6px)` } }));
  } else {
    wrap.append(h("span.eye", { style: { left: "calc(50% - 6px)" } }));
  }
  if (kind === "v") wrap.append(h("span.hook", { style: { top: `${-len - 10}px` } }));
  return wrap;
}

export interface PaddleOpts {
  paint?: Paint;
  icon?: IconName | ToolId;
  size?: "small" | "big";
  aria?: string;
  key?: string;
  hint?: string;
  cls?: string;
  onClick?: (ev: MouseEvent) => void;
  disabled?: boolean;
}

/** A wooden paddle button with painted face. It presses in. */
export function paddle(label: Child, opts: PaddleOpts = {}): HTMLButtonElement {
  const cls = ["painted", "light", "board", "paddle", `p-${opts.paint ?? "white"}`];
  if (opts.size) cls.push(`paddle--${opts.size}`);
  if (!label && opts.icon) cls.push("paddle--icon");
  if (opts.cls) cls.push(...opts.cls.split(" "));
  const b = h<HTMLButtonElement>("button." + cls.join("."), {
    type: "button",
    "aria-label": opts.aria,
    onclick: opts.onClick,
    disabled: opts.disabled,
  },
  opts.icon ? h("span.paint-ink.paddle__icon", icon(opts.icon)) : null,
  label ? h("span.paint-ink.paddle__label", label) : null,
  opts.hint ? h("span.key", opts.hint) : null);
  return peel(b, opts.key ?? String(label ?? opts.icon));
}

/** A round wooden knob with a painted icon (undo, redo, pause). */
export function knob(name: IconName, aria: string, onClick: () => void, opts: { paint?: Paint; hint?: string } = {}): HTMLButtonElement {
  const b = h<HTMLButtonElement>(`button.painted.light.board.knob.p-${opts.paint ?? "white"}`, { type: "button", "aria-label": aria, title: aria, onclick: onClick },
    h("span.paint-ink", icon(name)),
    opts.hint ? h("span.key.knob__key", opts.hint) : null);
  return peel(b, "knob" + name);
}

/** A chalkboard in a wooden frame. */
export function chalkboard(children: Child, cls = ""): { el: HTMLElement; slate: HTMLElement } {
  const slate = h("div.chalkboard__slate", children);
  const el = h(`div.chalkboard.wood.board${cls ? "." + cls.split(" ").join(".") : ""}`, slate);
  return { el, slate };
}

/** A line of chalk that writes itself (delay in seconds). */
export function chalkLine(text: Child, opts: { cls?: string; delay?: number; write?: number; tag?: string } = {}): HTMLElement {
  return h(`${opts.tag ?? "div"}.chalk.chalk-write${opts.cls ? "." + opts.cls.split(" ").join(".") : ""}`,
    { style: { "--delay": `${opts.delay ?? 0}s`, "--write": `${opts.write ?? 0.55}s` } }, text);
}

/** A wooden lever switch (role="switch"). */
export function lever(on: boolean, label: string, onChange: (on: boolean) => void, words: [string, string]): { el: HTMLButtonElement; set(on: boolean): void } {
  const knobEl = h("span.lever__knob.brass");
  const el = h<HTMLButtonElement>("button.lever", { type: "button", role: "switch", "aria-checked": String(on), "aria-label": label },
    h("span.lever__word.lever__word--on", words[0]), h("span.lever__word.lever__word--off", words[1]), knobEl);
  el.addEventListener("click", () => {
    const next = el.getAttribute("aria-checked") !== "true";
    el.setAttribute("aria-checked", String(next));
    onChange(next);
  });
  return { el, set: (v) => el.setAttribute("aria-checked", String(v)) };
}

/** A rope slider with a wooden bead; a real range input underneath. */
export function ropeSlider(opts: { label: string; min: number; max: number; step: number; value: number; onInput: (v: number) => void; onChange?: (v: number) => void; fill?: string; valueText?: (v: number) => string }): { el: HTMLElement; set(v: number): void; input: HTMLInputElement } {
  const input = h<HTMLInputElement>("input", { type: "range", min: opts.min, max: opts.max, step: opts.step, "aria-label": opts.label });
  input.value = String(opts.value);
  const bead = h("span.rope-slider__bead");
  const fill = h("span.rope-slider__fill", { style: opts.fill ? { "--fill": opts.fill } : undefined });
  const el = h("div.rope-slider.pe", h("span.rope-slider__rope.rope.rope--h"), fill, input, bead);
  const place = (v: number) => {
    const t = (v - opts.min) / (opts.max - opts.min || 1);
    bead.style.left = `calc(12px + (100% - 24px) * ${t})`;
    fill.style.width = `calc((100% - 24px) * ${t})`;
    if (opts.valueText) input.setAttribute("aria-valuetext", opts.valueText(v));
  };
  place(opts.value);
  input.addEventListener("input", () => { const v = Number(input.value); place(v); opts.onInput(v); });
  input.addEventListener("change", () => opts.onChange?.(Number(input.value)));
  return { el, input, set: (v) => { if (document.activeElement !== input) { input.value = String(v); place(v); } } };
}

/** A paper price tag on a string. */
export function tag(children: Child, variant: "" | "red" | "sun" | "foam" = ""): HTMLElement {
  return h(`span.tag${variant ? ".tag--" + variant : ""}`, children);
}

/** An ink stamp. */
export function stamp(text: string, opts: { rot?: number; color?: string; animate?: boolean; cls?: string } = {}): HTMLElement {
  const el = h(`span.stamp${opts.animate ? ".stamp-in" : ""}${opts.cls ? "." + opts.cls : ""}`, text);
  if (opts.rot !== undefined) el.style.setProperty("--stamp-rot", `${opts.rot}deg`);
  if (opts.color) el.style.setProperty("--stamp", opts.color);
  return el;
}

/** Shell amount: a little scallop and the number. */
export function shells(n: number | string, cls = ""): HTMLElement {
  return h(`span.shells${cls ? "." + cls : ""}`, icon("shell", "shells__icon"), h("span.shells__n", String(n)));
}

/** A row of three stars burnt into wood. */
export { burntStar } from "./icons";
