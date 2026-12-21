// The hut's shop: shelves by category, every item with a price tag on a string. Owned ones are
// stamped, too expensive ones dimmed with what is missing, logbook ones say which page.
// Buying is one tap and a stamp. The flag to fly and the crab's shell are picked here too.
import { itemDef } from "../game/progress";
import { CRAB_SHELLS, FLAGS, TOOLS, type BeachId, type CrabShellId, type FlagId, type MoldId, type ThingKind, type ToolId } from "../core/catalog";
import type { Item, ItemCategory } from "../core/contracts";
import { t } from "../core/i18n";
import { clear, h, num, seeded } from "./dom";
import { icon } from "./icons";
import { shells, stamp } from "./kit";
import { beachArt, bucketArt, crabShellArt } from "./art";
import { moldImg, thingImg } from "./icon-img";
import { itemName } from "./challenges";
import { wall } from "./wall";
import type { Ctx, Panel } from "./ctx";

const ORDER: ItemCategory[] = ["mold", "flag", "thing", "crabshell", "upgrade", "beach", "tool"];

export function itemArt(ctx: Ctx, it: Pick<Item, "category" | "ref">): Element {
  const r = ctx.renderer;
  switch (it.category) {
    case "mold": return moldImg(r, it.ref as MoldId, "", "item__img");
    case "thing": return thingImg(r, it.ref as ThingKind, 0, "", "item__img");
    case "flag": return thingImg(r, "flag", Math.max(0, FLAGS.indexOf(it.ref as FlagId)), "", "item__img");
    case "beach": return beachArt(it.ref as BeachId, "item__img item__img--beach");
    case "crabshell": return crabShellArt(it.ref as CrabShellId, "item__img");
    case "upgrade": return bucketArt(Number(it.ref.replace(/\D/g, "")) || 1, "item__img");
    case "tool": return icon(it.ref as ToolId, "item__img item__img--tool");
  }
}

export function createShop(ctx: Ctx): Panel {
  const { game } = ctx;
  const shelves = h("div.shelves");
  const counter = shells(num(game.state.profile.shells), "wall__shells");
  const w = wall({
    title: t("ui.shop.title"), paint: "white", wall: "red", onBack: () => ctx.close(),
    extra: h("span.tag.tag--sun", counter),
    body: [h("p.wall__lead", t("ui.shop.lead")), shelves], cls: "shop",
  });
  let justBought: string | null = null;
  let lastShells = game.state.profile.shells, lastOwned = game.state.profile.owned.length;

  const card = (it: Item) => {
    const name = itemName(it.id);
    const s = game.state;
    const short = it.price !== null ? it.price - s.profile.shells : 0;
    const selectable = it.owned && (it.category === "flag" || it.category === "crabshell");
    const active = (it.category === "flag" && s.profile.flag === it.ref) || (it.category === "crabshell" && s.profile.crabShell === it.ref);
    let label: Element;
    let state: string;
    let aria: string;
    if (it.owned) {
      state = "owned";
      label = selectable
        ? h(`span.item__use${active ? ".is-on" : ""}`, active ? icon("check") : null, t(it.category === "flag" ? (active ? "ui.shop.flying" : "ui.shop.fly") : (active ? "ui.shop.wearing" : "ui.shop.wear")))
        : h("span.item__owned", t("ui.shop.yours"));
      aria = t("ui.shop.owned.aria", { name });
    } else if (!it.forSale || it.price === null) {
      state = "gated";
      // Sold once something else is owned (a beach, the bucket before): say what.
      const needs = itemDef(it.id)?.needs ?? null;
      const why = it.milestone ? t("ui.shop.milestone", { name: t(`milestone.${it.milestone}.name`) })
        : needs && needs.includes(":") && it.price !== null ? t("ui.shop.after", { name: t(`${needs.replace(":", ".")}.name`) })
        : t("ui.shop.gift");
      label = h("span.item__gate", icon("book"), why);
      aria = t("ui.shop.locked.aria", { name, why });
    } else if (short > 0) {
      state = "poor";
      label = h("span.item__short", t("ui.shop.short", { n: num(short) }));
      aria = t("ui.shop.locked.aria", { name, why: t("ui.shop.short", { n: num(short) }) });
    } else {
      state = "buy";
      label = h("span.item__buy");
      aria = t("ui.shop.buy.aria", { name, n: it.price });
    }
    const price = it.price !== null && !it.owned ? h("span.item__tag", shells(num(it.price))) : null;
    const el = h<HTMLButtonElement>(`button.item.item--${state}${active ? ".is-active" : ""}`, {
      type: "button", "aria-label": aria,
      "aria-disabled": state === "buy" || selectable ? "false" : "true",
      style: { "--tilt": `${(seeded(it.id) - 0.5) * 6}deg` },
      onclick: () => {
        if (selectable) {
          if (active) return;
          ctx.sound("tap");
          if (it.category === "flag") game.act.setFlag(it.ref as FlagId); else game.act.setCrabShell(it.ref as CrabShellId);
          render();
          return;
        }
        if (state !== "buy") { ctx.sound("deny"); el.classList.remove("is-denied"); void el.offsetWidth; el.classList.add("is-denied"); return; }
        if (game.act.buy(it.id)) {
          ctx.sound("buy"); ctx.haptic(30);
          justBought = it.id;
          render();
          justBought = null;
          lastShells = game.state.profile.shells; lastOwned = game.state.profile.owned.length;
        } else { ctx.sound("deny"); el.classList.add("is-denied"); }
      },
    },
    h("span.item__stand", itemArt(ctx, it)),
    h("span.item__name", name),
    price ? h("span.item__string") : null,
    price,
    label,
    it.owned && !selectable ? stamp(t("ui.shop.yours"), { animate: justBought === it.id, cls: "item__stamp", rot: -14 + seeded(it.id) * 10 }) : null,
    it.owned && selectable && justBought === it.id ? stamp(t("ui.shop.yours"), { animate: true, cls: "item__stamp", rot: -12 }) : null);
    return el;
  };

  const render = () => {
    const scroll = w.body.scrollTop;
    clear(shelves);
    const items = game.items();
    for (const cat of ORDER) {
      let list = items.filter((i) => i.category === cat);
      if (cat === "tool") list = list.filter((i) => i.price !== null);
      if (cat === "flag") list.sort((a, b) => FLAGS.indexOf(a.ref as FlagId) - FLAGS.indexOf(b.ref as FlagId));
      if (cat === "crabshell") list.sort((a, b) => CRAB_SHELLS.indexOf(a.ref as CrabShellId) - CRAB_SHELLS.indexOf(b.ref as CrabShellId));
      if (cat === "tool") list.sort((a, b) => TOOLS.indexOf(a.ref as ToolId) - TOOLS.indexOf(b.ref as ToolId));
      if (!list.length) continue;
      const owned = list.filter((i) => i.owned).length;
      shelves.appendChild(h("section.shelf", { "aria-label": t(`ui.shop.cat.${cat}`) },
        h("h3.shelf__sign.painted.light.board.p-teal", h("span.paint-ink", t(`ui.shop.cat.${cat}`)), h("span.shelf__count", `${owned}/${list.length}`)),
        h("div.shelf__row", list.map(card)),
        h("span.shelf__plank.wood"),
        h("span.shelf__bracket.shelf__bracket--l"), h("span.shelf__bracket.shelf__bracket--r")));
    }
    counter.querySelector(".shells__n")!.textContent = num(game.state.profile.shells);
    w.body.scrollTop = scroll;
  };
  render();

  return {
    el: w.el, covers: true,
    update(s) {
      if (s.profile.shells !== lastShells || s.profile.owned.length !== lastOwned) {
        lastShells = s.profile.shells; lastOwned = s.profile.owned.length;
        render();
      }
    },
  };
}
