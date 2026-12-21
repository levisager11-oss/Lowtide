// Settings: a slate wall with chalk labels, painted toggles, rope sliders and wooden levers.
// Resetting progress asks twice.
import type { Settings } from "../core/contracts";
import { t } from "../core/i18n";
import { h } from "./dom";
import { icon, type IconName } from "./icons";
import { lever, paddle, ropeSlider } from "./kit";
import { wall } from "./wall";
import type { Ctx, Panel } from "./ctx";

export function createSettings(ctx: Ctx): Panel {
  const { game } = ctx;
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => game.act.setSetting(k, v);
  const s0 = game.state.profile.settings;

  const row = (label: string, ic: IconName, control: HTMLElement, id?: string, hint?: string) =>
    h("div.srow", h("span.srow__label.chalk", { id }, icon(ic, "srow__icon"), label), h("div.srow__control", control),
      hint ? h("p.srow__hint", hint) : null);

  // A row of painted choice boards; one is pressed in.
  const choice = <V extends string | null>(id: string, options: [V, string][], value: V, onPick: (v: V) => void) => {
    const btns = options.map(([v, label]) => h<HTMLButtonElement>("button.choice.painted.light.board.p-white", {
      type: "button", role: "radio", "aria-checked": String(v === value),
      onclick: () => { ctx.sound("tap"); sync(v); onPick(v); },
    }, h("span.paint-ink", label)));
    const sync = (v: V) => btns.forEach((b, i) => b.setAttribute("aria-checked", String(options[i][0] === v)));
    const el = h("div.choices", { role: "radiogroup", "aria-labelledby": id }, btns);
    return { el, sync };
  };

  const lang = choice<Settings["lang"]>("set-lang", [[null, t("ui.settings.lang.auto")], ["en", t("ui.settings.lang.en")], ["de", t("ui.settings.lang.de")]], s0.lang, (v) => set("lang", v));
  const quality = choice<Settings["quality"]>("set-q", [["auto", t("ui.settings.q.auto")], ["low", t("ui.settings.q.low")], ["medium", t("ui.settings.q.medium")], ["high", t("ui.settings.q.high")]], s0.quality, (v) => set("quality", v));
  const pct = (v: number) => t("ui.settings.vol", { n: Math.round(v * 100) });
  const sound = ropeSlider({ label: t("ui.settings.sound"), min: 0, max: 1, step: 0.05, value: s0.sound, onInput: (v) => set("sound", v), onChange: () => ctx.sound("tap"), valueText: pct });
  const music = ropeSlider({ label: t("ui.settings.music"), min: 0, max: 1, step: 0.05, value: s0.music, onInput: (v) => set("music", v), valueText: pct });
  const words: [string, string] = [t("ui.settings.on"), t("ui.settings.off")];
  const crab = lever(s0.crab, t("ui.settings.crab"), (v) => { ctx.sound("tap"); set("crab", v); }, words);
  const haptics = lever(s0.haptics, t("ui.settings.haptics"), (v) => { set("haptics", v); ctx.haptic(20); ctx.sound("tap"); }, words);
  const left = lever(s0.leftHanded, t("ui.settings.left"), (v) => { ctx.sound("tap"); set("leftHanded", v); }, words);
  const saver = lever(s0.saver, t("ui.settings.saver"), (v) => { ctx.sound("tap"); set("saver", v); }, words);

  const reset = paddle(t("ui.settings.reset"), {
    paint: "red", size: "small", icon: "trash",
    onClick: () => ctx.open("confirm", {
      title: t("ui.settings.reset.q1"), text: t("ui.settings.reset.t1"), yes: t("ui.settings.reset.yes1"), danger: true,
      onYes: () => ctx.open("confirm", {
        title: t("ui.settings.reset.q2"), text: t("ui.settings.reset.t2"), yes: t("ui.settings.reset.yes2"), danger: true,
        onYes: () => { game.act.resetProgress(); ctx.closeAll(); ctx.toast(t("ui.settings.reset.done"), { icon: "hut" }); },
      }),
    }),
  });

  // While the battery saver is on the picture stays at its lowest: the choice waits, a little faded.
  const qualityRow = row(t("ui.settings.quality"), "eye", quality.el, "set-q");
  qualityRow.classList.toggle("is-held", s0.saver);

  const w = wall({
    title: t("ui.settings.title"), paint: "white", wall: "slate", onBack: () => ctx.close(), cls: "settings",
    body: h("div.sboard.chalkboard",
      h("div.chalkboard__slate.sboard__slate",
        row(t("ui.settings.lang"), "globe", lang.el, "set-lang"),
        qualityRow,
        row(t("ui.settings.saver"), "battery", saver.el, undefined, t("ui.settings.saver.hint")),
        row(t("ui.settings.sound"), "speaker", sound.el),
        row(t("ui.settings.music"), "music", music.el),
        row(t("ui.settings.crab"), "crab", crab.el),
        "vibrate" in navigator ? row(t("ui.settings.haptics"), "phone", haptics.el) : null,
        row(t("ui.settings.left"), "arrow", left.el),
        h("div.srow.srow--reset", reset))),
  });

  return {
    el: w.el, covers: true,
    update(s) {
      const v = s.profile.settings;
      quality.sync(v.quality); sound.set(v.sound); music.set(v.music);
      crab.set(v.crab); haptics.set(v.haptics); left.set(v.leftHanded); saver.set(v.saver);
      qualityRow.classList.toggle("is-held", v.saver);
    },
  };
}
