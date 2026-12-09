// Feedback over everything: toasts as small signs that swing in on a string, the treasure card,
// the short chalk word when something is denied, shells that float up, and the photo-mode hint.
import type { GameState } from "../core/contracts";
import type { ThingKind } from "../core/catalog";
import { t } from "../core/i18n";
import { h, num, replay } from "./dom";
import { icon, type IconName } from "./icons";
import { paddle, shells } from "./kit";
import { thingImg } from "./icon-img";
import { itemName } from "./challenges";
import { itemArt } from "./shop";
import type { Ctx } from "./ctx";

type Tone = "red" | "foam" | "sun" | "teal" | "white";

export function createFeedback(ctx: Ctx) {
  const { bus, game, renderer } = ctx;
  const toasts = h("div.toasts", { role: "status", "aria-live": "polite" });
  const cardSlot = h("div.found-slot");
  const words = h("div.denied-layer", { "aria-live": "assertive" });
  const floats = h("div.floats", { "aria-hidden": "true" });
  const hint = h("div.photo-hint.chalk.chalk--brush", t("ui.photo.hint"));
  const el = h("div.feedback", floats, words, toasts, cardSlot, hint);

  // ---- Toasts: at most three signs at once; each swings in, hangs a moment, goes up again ----
  // While the share window is open they wait (it hangs where they would): its own stamp says the
  // castle is shared, and the signs for what that earned come down once it is closed.
  type ToastOpts = { icon?: string; tone?: Tone; img?: Promise<string> | Element };
  const waiting: { text: string; opts: ToastOpts }[] = [];
  let nextWaiting = 0;
  const toast = (text: string, opts: ToastOpts = {}) => {
    if (ctx.isOpen("share")) { waiting.push({ text, opts }); return; }
    show(text, opts);
  };
  const show = (text: string, opts: ToastOpts) => {
    const art = opts.img instanceof Element ? opts.img
      : opts.img ? (() => { const i = h<HTMLImageElement>("img.toast__img", { alt: "" }); opts.img!.then((u) => (i.src = u)).catch(() => i.remove()); return i; })()
      : opts.icon ? icon(opts.icon as IconName, "toast__icon") : null;
    const sign = h(`div.toast.painted.light.board.p-${opts.tone ?? "white"}`,
      h("span.toast__string"), art, h("span.paint-ink.toast__text", text));
    toasts.appendChild(sign);
    while (toasts.children.length > 3) toasts.firstElementChild!.remove();
    ctx.sound("sign");
    setTimeout(() => { sign.classList.add("is-leaving"); setTimeout(() => sign.remove(), 450); }, 2800);
  };

  // ---- Shells floating up from a screen point ----
  const floatShells = (delta: number, x: number, y: number) => {
    if (!delta) return;
    const f = h(`div.float${delta < 0 ? ".is-minus" : ""}`, { style: { left: `${x}px`, top: `${y}px` } }, shells(`${delta > 0 ? "+" : ""}${num(delta)}`));
    floats.appendChild(f);
    setTimeout(() => f.remove(), 1500);
  };

  // ---- Litres: what a gesture put into the bucket or took out, floated up where the finger left
  // the sand, so the beach and the bucket in the corner read as one thing ----
  let gestureLitres: number | null = null;
  let upAt = { x: 0, y: 0 };
  window.addEventListener("pointerup", (e) => { upAt = { x: e.clientX, y: e.clientY }; }, { capture: true, passive: true });
  bus.on("input:down", () => {
    const b = game.state.bucket;
    gestureLitres = b.endless ? null : b.litres;
  });
  bus.on("input:up", () => {
    const from = gestureLitres;
    gestureLitres = null;
    if (from === null) return;
    // A tap's mold or thing comes just after the finger is up: look once it has landed.
    setTimeout(() => {
      const b = game.state.bucket;
      if (b.endless) return;
      const d = Math.round(b.litres - from);
      if (Math.abs(d) < 1) return;
      const r = ctx.root.getBoundingClientRect();
      const x = Math.min(Math.max(upAt.x - r.left, 40), r.width - 40);
      const y = Math.max(upAt.y - r.top - 34, 40);
      const f = h(`div.float.float--litres${d < 0 ? ".is-minus" : ""}`, { style: { left: `${x}px`, top: `${y}px` } }, `${d > 0 ? "+" : "−"}${Math.abs(d)} L`);
      floats.appendChild(f);
      setTimeout(() => f.remove(), 1500);
    }, 0);
  });

  // ---- The treasure card ----
  let cardTimer = 0;
  const hideCard = () => {
    const c = cardSlot.firstElementChild;
    if (!c) return;
    clearTimeout(cardTimer);
    c.classList.add("is-leaving");
    setTimeout(() => c.remove(), 420);
  };
  const showFound = (e: { kind: ThingKind; variant: number; first: boolean; shells: number }) => {
    cardSlot.replaceChildren();
    clearTimeout(cardTimer);
    const bottle = e.kind === "bottle";
    const info = bottle ? null : game.treasures().find((x) => x.kind === e.kind);
    const card = h("div.found.paper.pe", { role: "dialog", "aria-label": bottle ? t("ui.found.bottle") : t(`thing.${e.kind}.name`) },
      e.first ? h("span.found__ribbon", t("ui.found.new")) : null,
      h("div.found__pic", thingImg(renderer, e.kind, e.variant, "", "found__img", 128)),
      h("div.found__text",
        h("span.found__kicker", bottle ? t("ui.found.bottle") : t("ui.found.found")),
        h("h3.found__name", bottle ? t(`bottle.${e.variant}.title`) : t(`thing.${e.kind}.name`)),
        info ? h(`span.rarity.rarity--${info.rarity}`, t(`rarity.${info.rarity}`)) : null,
        e.shells ? h("span.found__shells", shells(`+${num(e.shells)}`)) : null),
      h("div.found__actions",
        bottle ? paddle(t("ui.found.read"), { paint: "teal", size: "small", icon: "bottle", onClick: () => { hideCard(); ctx.open("lost", { bottle: e.variant }); } }) : null,
        paddle(t("ui.found.ok"), { paint: "bone-teal", size: "small", onClick: hideCard })));
    cardSlot.appendChild(card);
    ctx.sound(e.first ? "star" : "sign");
    ctx.haptic(e.first ? 40 : 15);
    cardTimer = window.setTimeout(hideCard, bottle ? 9000 : 4200);
  };

  // ---- Denied: a short chalk word where the finger was, and a shake ----
  let lastPointer = { x: innerWidth / 2, y: innerHeight / 2 };
  window.addEventListener("pointerdown", (e) => { lastPointer = { x: e.clientX, y: e.clientY }; }, { capture: true, passive: true });
  let lastDenied = 0;
  bus.on("game:denied", ({ why }) => {
    const now = performance.now();
    if (now - lastDenied < 450) return;
    lastDenied = now;
    ctx.sound("deny");
    ctx.haptic(25);
    const r = ctx.root.getBoundingClientRect();
    const x = Math.min(Math.max(lastPointer.x - r.left, 70), r.width - 70);
    const y = Math.max(lastPointer.y - r.top - 50, 60);
    // "sand" also stops the scoop when the bucket is full: say that, not "not enough".
    const b = game.state.bucket;
    const word = why === "sand" && !b.endless && b.litres >= b.capacity - 0.5 ? "full" : why;
    const w = h("div.denied.chalk.chalk--brush", { style: { left: `${x}px`, top: `${y}px` } }, t(`ui.denied.${word}`));
    words.replaceChildren(w);
    setTimeout(() => w.remove(), 1300);
    const piece = why === "stock" ? ctx.root.querySelector(".options") : null;
    if (piece) replay(piece as HTMLElement, "is-shaking");
  });

  // ---- Unlocks, milestones and shells ----
  bus.on("game:unlock", ({ items, milestone }) => {
    if (milestone) toast(t("ui.toast.milestone", { name: t(`milestone.${milestone}.name`) }), { icon: "book", tone: "sun" });
    items.forEach((id, i) => setTimeout(() => {
      const [category, ref] = id.split(":");
      toast(t("ui.toast.unlock", { name: itemName(id) }), { img: itemArt(ctx, { category: category as never, ref }), tone: "foam" });
    }, (i + (milestone ? 1 : 0)) * 500));
  });
  let foundAt = 0;
  bus.on("game:found", (e) => {
    foundAt = performance.now();
    showFound(e);
    if (e.shells) {
      const p = renderer.project(e.x, e.y, e.z);
      const r = ctx.root.getBoundingClientRect();
      if (p.visible) floatShells(e.shells, p.x - r.left, p.y - r.top);
    }
  });
  bus.on("game:shells", ({ delta }) => {
    if (delta <= 0 || performance.now() - foundAt < 600) return;
    const s = game.state;
    // The result and end boards count shells themselves.
    if (s.phase === "result" || s.phase === "over") return;
    toast(t("ui.toast.shells", { n: num(delta) }), { icon: "shell", tone: "sun" });
  });

  // ---- Photo mode: a tap (not a drag) brings the hut back ----
  let down: { x: number; y: number; t: number } | null = null;
  window.addEventListener("pointerdown", (e) => { if (ctx.root.classList.contains("is-photo")) down = { x: e.clientX, y: e.clientY, t: performance.now() }; }, true);
  window.addEventListener("pointerup", (e) => {
    if (!down || !ctx.root.classList.contains("is-photo")) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const quick = performance.now() - down.t < 350;
    down = null;
    if (moved < 8 && quick) ctx.photo(false);
  }, true);
  const photoHint = () => replay(hint, "is-on");

  return {
    el,
    toast,
    floatShells,
    photoHint,
    update(_s: GameState) {},
    frame(_dt: number) {
      if (!waiting.length || ctx.isOpen("share")) return;
      const now = performance.now();
      if (now < nextWaiting) return;
      nextWaiting = now + 500;
      const w = waiting.shift()!;
      show(w.text, w.opts);
    },
    /** For the dev harness. */
    showFound,
  };
}
