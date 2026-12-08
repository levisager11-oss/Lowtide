// Lost and found: a shelf per beach with its eight treasures (dark silhouettes with "?" until
// found), rarity marked, a label on a slip of paper when tapped; and a row of ten bottles whose
// notes open on a slip.
import { BEACHES } from "../core/catalog";
import type { TreasureInfo } from "../core/contracts";
import { t } from "../core/i18n";
import { h, seeded } from "./dom";
import { icon } from "./icons";
import { paddle } from "./kit";
import { thingImg } from "./icon-img";
import { wall } from "./wall";
import { usingKeyboard, type Ctx, type Panel } from "./ctx";

export function createLost(ctx: Ctx, arg: unknown): Panel {
  const { game, renderer } = ctx;
  const treasures = game.treasures();
  const bottles = game.bottles();
  const slip = h("div.slip-wrap", { "aria-live": "polite" });
  let opener: HTMLElement | null = null;

  const closeSlip = () => {
    if (!slip.firstChild) return false;
    slip.replaceChildren();
    ctx.sound("close");
    opener?.focus({ preventScroll: true });
    return true;
  };
  const openSlip = (content: HTMLElement, from: HTMLElement) => {
    opener = from;
    ctx.sound("open");
    const card = h("div.slip.paper", { role: "dialog", "aria-modal": "false", tabindex: "-1" }, content,
      paddle(t("ui.lost.put"), { paint: "bone-teal", size: "small", onClick: () => closeSlip(), cls: "slip__close" }));
    slip.replaceChildren(h("div.slip-back", { onclick: () => closeSlip() }), card);
    requestAnimationFrame(() => (usingKeyboard() ? card.querySelector<HTMLElement>("button") : card)?.focus({ preventScroll: true }));
  };

  const treasureSlip = (tr: TreasureInfo, from: HTMLElement) => {
    const known = tr.found > 0;
    openSlip(h("div.slip__body",
      h("div.slip__pic", known ? thingImg(renderer, tr.kind, 0, "", "slip__img", 160) : h("span.slip__q", "?")),
      h("div.slip__text",
        h("span.rarity.rarity--" + tr.rarity, t(`rarity.${tr.rarity}`)),
        h("h3.slip__title", known ? t(`thing.${tr.kind}.name`) : t("ui.lost.unknown")),
        h("p.slip__desc", known ? t(`thing.${tr.kind}.desc`) : t("ui.lost.unknown.text")),
        known ? h("p.slip__count", t("ui.lost.times", { n: tr.found })) : null)), from);
  };

  const bottleSlip = (n: number, from: HTMLElement | null) => {
    openSlip(h("div.slip__body.slip__body--note",
      h("h3.slip__title.slip__title--note", t(`bottle.${n}.title`)),
      h("p.slip__note", t(`bottle.${n}.text`))), from ?? slip);
  };

  const shelf = (beach: (typeof BEACHES)[number]) => {
    const list = treasures.filter((x) => x.beach === beach);
    const found = list.filter((x) => x.found > 0).length;
    return h("section.lshelf", { "aria-label": t(`beach.${beach}.name`) },
      h("div.lshelf__head",
        h("h3.lshelf__name.painted.light.board.p-white", h("span.paint-ink", t(`beach.${beach}.name`))),
        h("span.lshelf__count.tag", t("ui.lost.found", { n: found, of: list.length }))),
      h("div.lshelf__row", list.map((tr) => {
        const known = tr.found > 0;
        const b = h<HTMLButtonElement>(`button.treasure${known ? "" : ".is-unknown"}`, {
          type: "button", style: { "--tilt": `${(seeded(tr.kind) - 0.5) * 10}deg` },
          "aria-label": known ? `${t(`thing.${tr.kind}.name`)}, ${t(`rarity.${tr.rarity}`)}` : `${t("ui.lost.unknown")}, ${t(`rarity.${tr.rarity}`)}`,
          onclick: () => treasureSlip(tr, b),
        },
        thingImg(renderer, tr.kind, 0, "", "treasure__img"),
        known ? null : h("span.treasure__q", "?"),
        h(`span.treasure__gem.rarity-dot--${tr.rarity}`, { title: t(`rarity.${tr.rarity}`) }),
        tr.found > 1 ? h("span.treasure__n", `×${tr.found}`) : null);
        return b;
      })),
      h("span.shelf__plank.wood"));
  };

  const bottleRow = h("section.bottles", { "aria-label": t("ui.lost.bottles") },
    h("h3.bottles__title.chalk", t("ui.lost.bottles")),
    h("div.bottles__row", bottles.map((b) => {
      const btn = h<HTMLButtonElement>(`button.bottle${b.found ? "" : ".is-unknown"}`, {
        type: "button", disabled: !b.found, style: { "--tilt": `${(seeded("b" + b.n) - 0.5) * 16}deg` },
        "aria-label": b.found ? t("ui.lost.bottle.open", { n: b.n + 1 }) : t("ui.lost.bottle.unfound"),
        onclick: () => bottleSlip(b.n, btn),
      }, icon("bottle", "bottle__glass"), b.found ? h("span.bottle__paper") : null);
      return btn;
    })),
    h("span.shelf__plank.wood"));

  const w = wall({
    title: t("ui.lost.title"), paint: "foam", wall: "bone", onBack: () => ctx.close(),
    body: [h("p.wall__lead", t("ui.lost.lead")), ...BEACHES.map(shelf), bottleRow, slip], cls: "lost",
  });
  if (arg && typeof arg === "object" && "bottle" in arg) bottleSlip((arg as { bottle: number }).bottle, null);
  return { el: w.el, covers: true, back: () => closeSlip() };
}
