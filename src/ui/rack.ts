// The tool rack: tools hanging on pegs along a plank; the pickers for molds and things;
// and the little controls (brush size, mold size, rotation) for the tool in hand.
import { BRUSHES, FLAGS, TOOLS, type BrushKind, type MoldId, type ThingKind, type ToolId } from "../core/catalog";
import type { GameState } from "../core/contracts";
import { t } from "../core/i18n";
import { clear, h, setText, toggle, replay } from "./dom";
import { icon } from "./icons";
import { paddle, peel, ropeSlider } from "./kit";
import { moldImg, thingImg } from "./icon-img";
import { usingKeyboard, type Ctx } from "./ctx";

const isBrush = (tool: ToolId): tool is BrushKind => (BRUSHES as readonly string[]).includes(tool);

export function createRack(ctx: Ctx) {
  const { game, renderer } = ctx;
  const act = game.act;

  // ---------- The rack ----------
  const scroll = h("div.rack__scroll");
  const slip = h("div.rack__slip.paper", { "aria-hidden": "true" });
  const rack = h("div.rack.planks.board.pe", { role: "toolbar", "aria-label": t("ui.rack"), "aria-orientation": "vertical" },
    h("span.rack__rail.wood.wood--dark"), scroll);
  const pegs = new Map<ToolId, HTMLButtonElement>();
  let toolsKey = "";
  let slipTimer = 0;

  const buildPegs = (s: GameState) => {
    clear(scroll);
    pegs.clear();
    const usable = TOOLS.filter((tool) => s.tools.includes(tool));
    usable.forEach((tool, i) => {
      const keyHint = i < 9 ? String(i + 1) : i === 9 ? "0" : "";
      const b = h<HTMLButtonElement>("button.peg", {
        type: "button", "aria-pressed": "false",
        "aria-label": t(`tool.${tool}.name`), title: t(`tool.${tool}.name`),
        onclick: () => {
          if (game.state.tool === tool) {
            if (tool === "mold") togglePicker("mold");
            else if (tool === "place") togglePicker("thing");
            return;
          }
          ctx.sound("tap"); ctx.haptic(8);
          act.setTool(tool);
          showSlip(tool);
        },
      },
      h("span.peg__knob"),
      h("span.peg__string"),
      peel(h("span.peg__tag.painted.light.p-white", h("span.paint-ink", icon(tool))), "peg" + tool),
      keyHint ? h("span.key.peg__key", keyHint) : null);
      pegs.set(tool, b);
      scroll.appendChild(b);
    });
    // Tools still to earn hang as empty pegs (not in challenges, where the round chooses the tools).
    if (s.mode !== "challenge" && s.mode !== "visit") {
      const missing = TOOLS.filter((tool) => !s.tools.includes(tool)).length;
      for (let i = 0; i < Math.min(2, missing); i++) {
        scroll.appendChild(h("span.peg.peg--empty", { "aria-hidden": "true", title: t("ui.rack.more") }, h("span.peg__knob")));
      }
    }
  };

  const showSlip = (tool: ToolId) => {
    const peg = pegs.get(tool);
    if (!peg) return;
    setText(slip, t(`tool.${tool}.name`));
    const r = peg.getBoundingClientRect(), rr = rack.getBoundingClientRect();
    slip.style.top = `${r.top - rr.top + r.height / 2}px`;
    replay(slip, "is-showing");
    clearTimeout(slipTimer);
    slipTimer = window.setTimeout(() => slip.classList.remove("is-showing"), 1400);
  };

  // ---------- Options for the tool in hand ----------
  const brush = ropeSlider({
    label: t("ui.brush.size"), min: 0, max: 1, step: 0.05, value: game.state.brushSize,
    onInput: (v) => act.setBrushSize(v), fill: "var(--sun)",
    valueText: (v) => t("ui.brush.size.v", { n: Math.round(v * 100) }),
  });
  const brushOpt = h("div.opt.opt--brush",
    h("span.opt__dot.opt__dot--s", { "aria-hidden": "true" }), brush.el, h("span.opt__dot.opt__dot--l", { "aria-hidden": "true" }),
    h("span.key.opt__key", "[ ]"));

  const moldPick = h<HTMLButtonElement>("button.opt__pick.painted.board.p-sun", { type: "button", onclick: () => togglePicker("mold"), "aria-haspopup": "true" });
  const thingPick = h<HTMLButtonElement>("button.opt__pick.painted.board.p-sun", { type: "button", onclick: () => togglePicker("thing"), "aria-haspopup": "true" });
  peel(moldPick, "moldpick"); peel(thingPick, "thingpick");
  const scale = ropeSlider({
    label: t("ui.mold.size"), min: 0.6, max: 1.6, step: 0.05, value: game.state.moldScale,
    onInput: (v) => act.setMoldScale(v), fill: "var(--sun)",
    valueText: (v) => `${Math.round(v * 100)}%`,
  });
  const rotDial = icon("rotate", "opt__rot-icon");
  const rotate = paddle("", { icon: "rotate", aria: t("ui.rotate"), paint: "white", onClick: () => { ctx.sound("tap"); act.rotate(Math.PI / 8); }, hint: "R", cls: "opt__rotate" });
  void rotDial;
  const moldOpt = h("div.opt.opt--mold", moldPick, h("div.opt__scale", scale.el), rotate);
  const rotate2 = paddle("", { icon: "rotate", aria: t("ui.rotate"), paint: "white", onClick: () => { ctx.sound("tap"); act.rotate(Math.PI / 8); }, hint: "R", cls: "opt__rotate" });
  const stockTag = h("span.opt__stock");
  const thingOpt = h("div.opt.opt--thing", thingPick, stockTag, rotate2);
  const options = h("div.options.pe", brushOpt, moldOpt, thingOpt);

  // ---------- Pickers ----------
  const tray = h("div.tray.planks.board.pe", { role: "dialog", "aria-label": "" });
  const trayGrid = h("div.tray__grid");
  const trayTitle = h("div.tray__title.chalk");
  tray.append(trayTitle, trayGrid);
  let picker: "mold" | "thing" | null = null;
  let pickerKey = "";

  const ownedFlags = (): number[] => {
    const owned = game.items().filter((i) => i.category === "flag" && i.owned).map((i) => FLAGS.indexOf(i.ref as never)).filter((n) => n >= 0);
    return owned.length ? owned : [FLAGS.indexOf(game.state.profile.flag)];
  };

  const fillPicker = (s: GameState) => {
    clear(trayGrid);
    if (picker === "mold") {
      tray.setAttribute("aria-label", t("ui.pick.mold"));
      setText(trayTitle, t("ui.pick.mold"));
      for (const m of s.molds) {
        const on = s.mold === m;
        trayGrid.appendChild(h("button.slot-pick", {
          type: "button", "aria-pressed": String(on), "aria-label": t(`mold.${m}.name`),
          onclick: () => { ctx.sound("tap"); act.setMold(m as MoldId); closePicker(); },
        }, moldImg(renderer, m, "", "slot-pick__img"), h("span.slot-pick__name", t(`mold.${m}.name`))));
      }
    } else if (picker === "thing") {
      tray.setAttribute("aria-label", t("ui.pick.thing"));
      setText(trayTitle, t("ui.pick.thing"));
      const kinds = Object.keys(s.stock) as ThingKind[];
      for (const kind of kinds) {
        const left = s.stock[kind] ?? 0;
        const variants = kind === "flag" ? ownedFlags() : [0];
        for (const v of variants) {
          const on = s.thing === kind && (kind !== "flag" || s.thingVariant === v);
          const name = kind === "flag" ? t(`flag.${FLAGS[v]}.name`) : t(`thing.${kind}.name`);
          trayGrid.appendChild(h("button.slot-pick", {
            type: "button", "aria-pressed": String(on), disabled: left <= 0,
            "aria-label": `${name}, ${left === Infinity ? t("ui.stock.endless") : t("ui.stock.left", { n: left })}`,
            onclick: () => { ctx.sound("tap"); act.setThing(kind, v); closePicker(); },
          },
          thingImg(renderer, kind, v, "", "slot-pick__img"),
          h("span.slot-pick__name", name),
          h("span.slot-pick__count", left === Infinity ? "∞" : `×${left}`)));
        }
      }
      if (!kinds.length) trayGrid.appendChild(h("p.tray__empty.chalk", t("ui.stock.none")));
    }
  };

  const togglePicker = (which: "mold" | "thing") => {
    if (picker === which) { closePicker(); return; }
    picker = which;
    ctx.sound("open");
    fillPicker(game.state);
    pickerKey = pickKey(game.state);
    tray.classList.add("is-open");
    replay(tray, "swing-in-small");
    if (usingKeyboard()) requestAnimationFrame(() => trayGrid.querySelector<HTMLElement>("[aria-pressed=true], button")?.focus({ preventScroll: true }));
  };
  const closePicker = () => {
    if (!picker) return;
    picker = null;
    tray.classList.remove("is-open");
  };
  const pickKey = (s: GameState) => picker + "|" + s.mold + "|" + s.thing + s.thingVariant + "|" + JSON.stringify(s.stock) + s.molds.join();
  ctx.bus.on("input:down", () => closePicker());

  // ---------- Update ----------
  let lastTool: ToolId | null = null;
  let pickMold = "", pickThing = "";
  const el = h("div.rack-wrap", rack, slip);

  return {
    rack: el,
    options,
    tray,
    get pickerOpen() { return picker !== null; },
    closePicker,
    showSlip,
    update(s: GameState) {
      const key = s.tools.join() + "|" + s.mode;
      if (key !== toolsKey) { toolsKey = key; buildPegs(s); lastTool = null; }
      if (s.tool !== lastTool) {
        for (const [tool, b] of pegs) { const on = tool === s.tool; b.setAttribute("aria-pressed", String(on)); toggle(b, "is-active", on); }
        const active = pegs.get(s.tool);
        if (active) active.scrollIntoView({ block: "nearest", behavior: "smooth" });
        if (lastTool !== null) closePicker();
        lastTool = s.tool;
      }
      const which = isBrush(s.tool) ? "brush" : s.tool === "mold" ? "mold" : s.tool === "place" ? "thing" : "none";
      options.dataset.opt = which;
      brush.set(s.brushSize);
      scale.set(s.moldScale);
      if (pickMold !== s.mold) {
        pickMold = s.mold;
        clear(moldPick);
        moldPick.append(moldImg(renderer, s.mold, "", "opt__img"), h("span.opt__pick-name.paint-ink", t(`mold.${s.mold}.name`)));
        moldPick.setAttribute("aria-label", t("ui.pick.mold.current", { name: t(`mold.${s.mold}.name`) }));
      }
      const tk = s.thing + ":" + s.thingVariant;
      if (pickThing !== tk) {
        pickThing = tk;
        clear(thingPick);
        const name = s.thing === "flag" ? t(`flag.${FLAGS[s.thingVariant] ?? "red"}.name`) : t(`thing.${s.thing}.name`);
        thingPick.append(thingImg(renderer, s.thing, s.thingVariant, "", "opt__img"), h("span.opt__pick-name.paint-ink", name));
        thingPick.setAttribute("aria-label", t("ui.pick.thing.current", { name }));
      }
      const left = s.stock[s.thing] ?? 0;
      setText(stockTag, left === Infinity ? "∞" : `×${left}`);
      toggle(stockTag, "is-out", left <= 0);
      for (const r of [rotate, rotate2]) r.querySelector<SVGElement>(".icon")!.style.transform = `rotate(${(s.rot * 180) / Math.PI}deg)`;
      if (picker && pickKey(s) !== pickerKey) { pickerKey = pickKey(s); fillPicker(s); }
    },
  };
}
