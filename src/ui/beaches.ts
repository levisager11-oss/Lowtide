// The beach picker: seven painted postcards. Locked beaches show their price and can be bought here.
import type { BeachInfo } from "../core/contracts";
import { t } from "../core/i18n";
import { clear, h, num, seeded } from "./dom";
import { icon } from "./icons";
import { paddle, shells, stamp, tag } from "./kit";
import { beachArt } from "./art";
import { wall } from "./wall";
import type { Ctx, Panel } from "./ctx";

export function createBeaches(ctx: Ctx, arg: unknown): Panel {
  const mode = arg === "free" ? "free" : "tide";
  const { game } = ctx;
  const row = h("div.postcards", { role: "list" });
  const counter = shells(num(game.state.profile.shells), "wall__shells");
  const w = wall({
    title: t(mode === "free" ? "ui.beaches.free" : "ui.beaches.tide"),
    paint: mode === "free" ? "white" : "red",
    wall: "teal",
    onBack: () => ctx.close(),
    extra: h("span.tag.tag--sun", counter),
    body: [h("p.wall__lead", t(mode === "free" ? "ui.beaches.lead.free" : "ui.beaches.lead.tide")), row],
    cls: "beaches",
  });

  const card = (b: BeachInfo, i: number) => {
    const name = t(`beach.${b.id}.name`);
    const tilt = (seeded(b.id) - 0.5) * 4;
    const pic = h("div.postcard__pic", beachArt(b.id),
      h("span.postcard__greet", t("ui.beaches.greet")),
      h("span.postcard__name", name),
      h("span.postcard__stamp", icon("shell")));
    const stats = h("div.postcard__stats",
      h("span.postcard__stat", icon("star"), b.best > 0 ? t("ui.beaches.best", { n: num(b.best) }) : t("ui.beaches.nobest")),
      h("span.postcard__stat", icon("box"), t("ui.beaches.found", { n: b.found, of: b.treasures })));
    let action: HTMLElement;
    if (b.owned) {
      action = paddle(t(mode === "free" ? "ui.beaches.build" : "ui.beaches.play"), {
        paint: mode === "free" ? "sun" : "red", icon: "arrow", key: "go" + b.id,
        onClick: () => {
          ctx.sound("tap");
          ctx.closeAll();
          if (mode === "free") game.act.startFree(b.id); else game.act.startTide(b.id);
        },
      });
    } else {
      const price = b.price ?? 0;
      const short = price - game.state.profile.shells;
      const buy = paddle(t("ui.beaches.buy"), {
        paint: "white", icon: "shell", key: "buy" + b.id, disabled: b.price === null || short > 0,
        onClick: () => {
          if (game.act.buy(`beach:${b.id}`)) { ctx.sound("buy"); ctx.haptic(25); render(b.id); }
          else ctx.sound("deny");
        },
      });
      action = h("div.postcard__buy",
        tag(shells(num(price)), "sun"),
        buy,
        short > 0 ? h("span.postcard__short", t("ui.shop.short", { n: num(short) })) : null);
    }
    return h(`article.postcard${b.owned ? "" : ".is-locked"}`, { role: "listitem", style: { "--tilt": `${tilt}deg`, "--i": String(i) }, "aria-label": name },
      pic,
      h("div.postcard__back.paper",
        h("p.postcard__desc", t(`beach.${b.id}.desc`)),
        stats,
        action),
      b.owned ? null : h("span.postcard__rope", { "aria-hidden": "true" }),
      b.owned ? null : h("span.postcard__lock", icon("lock")));
  };

  const render = (justBought?: string) => {
    clear(row);
    game.beaches().forEach((b, i) => {
      const c = card(b, i);
      if (b.id === justBought) c.append(stamp(t("ui.shop.yours"), { animate: true, cls: "postcard__bought", rot: -10 }));
      row.appendChild(c);
    });
    counter.querySelector(".shells__n")!.textContent = num(game.state.profile.shells);
  };
  render();
  return { el: w.el, covers: true };
}
