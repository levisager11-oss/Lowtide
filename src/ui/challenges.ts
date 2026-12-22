// The challenge board: numbered wooden tags on nails with stars burnt in. Locked ones hang on a
// chain. Tap a tag and it flips to show what it is about, and a Start paddle.
import type { ChallengeInfo } from "../core/contracts";
import { t, hasText } from "../core/i18n";
import { h, seeded } from "./dom";
import { burntStar, icon } from "./icons";
import { paddle } from "./kit";
import { wall } from "./wall";
import type { Ctx, Panel } from "./ctx";

export function itemName(id: string): string {
  const [cat, ref] = id.split(":");
  if (cat === "thing") return t(`thing.${ref}.name`);
  const key = `${cat}.${ref}.name`;
  return hasText(key) ? t(key) : ref;
}

export function createChallenges(ctx: Ctx): Panel {
  const { game } = ctx;
  const list = game.challenges();
  const grid = h("div.ctags", { role: "list" });
  let flipped: HTMLElement | null = null;

  const flip = (el: HTMLElement | null) => {
    if (flipped && flipped !== el) {
      flipped.classList.remove("is-flipped");
      flipped.querySelector(".ctag__front")?.removeAttribute("inert");
      flipped.querySelector(".ctag__back")?.setAttribute("inert", "");
    }
    flipped = el;
    if (el) {
      // The back is wider than the tag: at the wall's sides it moves inwards.
      const g = grid.getBoundingClientRect(), r = el.getBoundingClientRect(), cx = r.left + r.width / 2, half = 96;
      el.style.setProperty("--shift", `${Math.round(Math.max(g.left - 6 - (cx - half), Math.min(0, g.right + 6 - (cx + half))))}px`);
      el.classList.add("is-flipped");
      el.querySelector(".ctag__front")?.setAttribute("inert", "");
      el.querySelector(".ctag__back")?.removeAttribute("inert");
      requestAnimationFrame(() => el.querySelector<HTMLElement>(".ctag__back button")?.focus({ preventScroll: true }));
    }
  };

  const tagEl = (c: ChallengeInfo) => {
    const name = t(`challenge.${c.id}.name`);
    const stars = h("span.ctag__stars", { "aria-label": t("ui.challenges.stars", { n: c.stars }) });
    for (let i = 0; i < 3; i++) stars.appendChild(burntStar(i < c.stars));
    const prev = list.find((p) => p.number === c.number - 1);
    const front = h<HTMLButtonElement>("button.ctag__front", {
      type: "button",
      "aria-label": `${c.number}. ${name}. ${c.open ? t("ui.challenges.stars", { n: c.stars }) : t("ui.challenges.locked", { n: prev?.number ?? 1 })}`,
      onclick: () => {
        if (!c.open) { ctx.sound("deny"); item.classList.remove("is-rattled"); void item.offsetWidth; item.classList.add("is-rattled"); return; }
        ctx.sound("tab");
        flip(item);
      },
    },
    h("span.ctag__hole"),
    h("span.ctag__num", String(c.number)),
    h("span.ctag__name", name),
    stars);
    const gives = c.gives.length ? h("div.ctag__gives", h("span", t("ui.challenges.gives")), h("span.ctag__givelist", c.gives.map(itemName).join(", "))) : null;
    const back = h("div.ctag__back", { inert: "" },
      h("span.ctag__hole"),
      h("span.ctag__bname", `${c.number}. ${name}`),
      h("p.ctag__desc", t(`challenge.${c.id}.desc`)),
      gives,
      h("div.ctag__actions",
        h("button.ctag__turn", { type: "button", "aria-label": t("ui.challenges.turn"), onclick: () => { ctx.sound("tab"); flip(null); } }, icon("back")),
        paddle(t("ui.challenges.start"), { paint: "red", size: "small", onClick: () => { ctx.sound("tap"); ctx.closeAll(); game.act.startChallenge(c.id); } })));
    const item = h(`div.ctag${c.open ? "" : ".is-locked"}`, { role: "listitem", style: { "--tilt": `${(seeded(c.id) - 0.5) * 7}deg`, "--i": String(c.number) } },
      h("span.ctag__nail.nail"),
      h("span.ctag__string"),
      h("div.ctag__inner", front, back),
      c.open ? null : h("span.ctag__chain", { "aria-hidden": "true" }),
      c.open ? null : h("span.ctag__lock", { "aria-hidden": "true" }, icon("lock")));
    return item;
  };

  for (const c of list) grid.appendChild(tagEl(c));
  const total = list.reduce((a, c) => a + c.stars, 0);
  const w = wall({
    title: t("ui.challenges.title"), paint: "foam", wall: "sun", onBack: () => ctx.close(),
    extra: h("span.tag.tag--foam", burntStar(true, "tag__star"), `${total}/${list.length * 3}`),
    body: [h("p.wall__lead", t("ui.challenges.lead")), grid],
    cls: "challenges",
  });
  return { el: w.el, covers: true, back() { if (flipped) { flip(null); return true; } return false; } };
}
