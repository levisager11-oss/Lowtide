// The logbook: milestones as pages, progress painted like the marks on a tide gauge, what each
// page gives, and a DONE stamp on the finished ones.
import type { MilestoneInfo } from "../core/contracts";
import { t } from "../core/i18n";
import { h, num, seeded } from "./dom";
import { shells, stamp } from "./kit";
import { itemArt } from "./shop";
import { itemName } from "./challenges";
import { wall } from "./wall";
import type { Ctx, Panel } from "./ctx";

export function createLogbook(ctx: Ctx): Panel {
  const { game } = ctx;
  const list = game.milestones();
  const page = (m: MilestoneInfo, i: number) => {
    const p = Math.max(0, Math.min(1, m.target ? m.progress / m.target : 0));
    const gauge = h("div.gauge", {
      role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(m.target), "aria-valuenow": String(m.progress),
      "aria-valuetext": t("ui.logbook.progress", { n: num(m.progress), of: num(m.target) }), style: { "--p": String(m.done ? 1 : p) },
    },
    h("span.gauge__staff"),
    h("span.gauge__water"),
    h("span.gauge__mark"));
    const gives = h("div.page__gives",
      h("span.page__gives-label", t("ui.logbook.gives")),
      ...m.gives.map((id) => {
        const [category, ref] = id.split(":");
        return h("span.chip", { title: itemName(id) }, itemArt(ctx, { category: category as never, ref }), h("span.chip__name", itemName(id)));
      }),
      m.shells ? h("span.chip.chip--shells", shells(`+${m.shells}`)) : null);
    return h(`article.page.paper${m.done ? ".is-done" : ""}`, { style: { "--tilt": `${(seeded(m.id) - 0.5) * 3}deg`, "--i": String(i) } },
      h("span.page__no", t("ui.logbook.page", { n: i + 1 })),
      h("h3.page__name", t(`milestone.${m.id}.name`)),
      h("p.page__desc", t(`milestone.${m.id}.desc`)),
      h("div.page__progress", gauge, h("span.page__count", t("ui.logbook.progress", { n: num(m.progress), of: num(m.target) }))),
      gives,
      m.done ? stamp(t("ui.logbook.done"), { cls: "page__stamp", rot: -10 - seeded(m.id) * 10 }) : null);
  };
  const done = list.filter((m) => m.done).length;
  const w = wall({
    title: t("ui.logbook.title"), paint: "teal", wall: "slate", onBack: () => ctx.close(),
    extra: h("span.tag.tag--foam", `${done}/${list.length}`),
    body: [h("p.wall__lead", t("ui.logbook.lead")), h("div.pages", list.map(page))], cls: "logbook",
  });
  return { el: w.el, covers: true };
}
