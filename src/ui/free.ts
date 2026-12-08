// The beach board for free build: a sideboard (a bottom sheet on phones) with the time of day as a
// sun on its arc, endless sand, a tide to let in, clearing the beach, six save slots with
// pictures, photo mode and share.
import { t } from "../core/i18n";
import type { SlotInfo } from "../core/contracts";
import { clear, h } from "./dom";
import { icon } from "./icons";
import { lever, paddle, peel, ropeSlider } from "./kit";
import { usingKeyboard, type Ctx, type Panel } from "./ctx";

/** The sun's arc: a range input laid over a painted sky. */
function sunArc(value: number, onInput: (v: number) => void) {
  const input = h<HTMLInputElement>("input.sunarc__input", { type: "range", min: 0, max: 1, step: 0.01, "aria-label": t("ui.free.time") });
  input.value = String(value);
  const sun = h("span.sunarc__sun", icon("sun"));
  const el = h("div.sunarc",
    h("span.sunarc__sky"),
    h("span.sunarc__path"),
    h("span.sunarc__sea"),
    sun, input,
    h("span.sunarc__end.sunarc__end--l", icon("moon")), h("span.sunarc__end.sunarc__end--r", icon("moon")));
  const place = (v: number) => {
    // 0 and 1 are night at the edges, 0.5 is noon at the top.
    const a = Math.PI * (1 - v);
    sun.style.left = `${50 + Math.cos(a) * 42}%`;
    sun.style.top = `${88 - Math.sin(a) * 74}%`;
    el.style.setProperty("--day", String(Math.sin(Math.PI * v)));
    input.setAttribute("aria-valuetext", t("ui.free.time.v", { n: Math.round(v * 100) }));
  };
  place(value);
  input.addEventListener("input", () => { const v = Number(input.value); place(v); onInput(v); });
  return { el, input, set: (v: number) => { if (document.activeElement !== input) { input.value = String(v); place(v); } } };
}

export function createFree(ctx: Ctx): Panel {
  const { game } = ctx;
  const f0 = game.state.free ?? { timeOfDay: null, endlessSand: false, slot: null, remixOf: null };
  const words: [string, string] = [t("ui.settings.on"), t("ui.settings.off")];

  const arc = sunArc(f0.timeOfDay ?? 0.5, (v) => { game.act.setTimeOfDay(v); own.set(false); arcBox.classList.remove("is-own"); });
  const own = lever(f0.timeOfDay === null, t("ui.free.time.own"), (on) => {
    ctx.sound("tap");
    arcBox.classList.toggle("is-own", on);
    game.act.setTimeOfDay(on ? null : Number(arc.input.value));
  }, words);
  const arcBox = h(`div.fb__arc${f0.timeOfDay === null ? ".is-own" : ""}`, arc.el);
  const endless = lever(f0.endlessSand, t("ui.free.endless"), (on) => { ctx.sound("tap"); game.act.setEndlessSand(on); }, words);

  let strength = 0.5;
  const tideSlider = ropeSlider({ label: t("ui.free.tide.strength"), min: 0, max: 1, step: 0.05, value: strength, onInput: (v) => (strength = v), fill: "var(--foam)",
    valueText: (v) => (v < 0.34 ? t("ui.free.tide.gentle") : v > 0.66 ? t("ui.free.tide.wild") : `${Math.round(v * 100)}%`) });
  const tideBtn = paddle(t("ui.free.tide"), { paint: "foam", icon: "wave", onClick: () => { ctx.sound("tap"); game.act.inviteTide(strength); ctx.close(); } });

  const clearBtn = paddle(t("ui.free.clear"), {
    paint: "white", size: "small", icon: "trash",
    onClick: () => ctx.open("confirm", { title: t("ui.free.clear.q"), text: t("ui.free.clear.t"), yes: t("ui.free.clear.yes"), danger: true, onYes: () => game.act.clearBeach() }),
  });

  // ---- Save slots ----
  const slotsEl = h("div.fslots");
  let naming: number | null = null;
  const slotCard = (s: SlotInfo) => {
    const current = game.state.free?.slot === s.n;
    const empty = s.name === null;
    const pic = h("span.fslot__pic", s.picture ? h("img", { src: s.picture, alt: "", draggable: "false" }) : h("span.fslot__empty", icon(empty ? "plus" : "frame")));
    const label = h("span.fslot__name", empty ? t("ui.free.slot.empty") : s.name!);
    const actions = h("div.fslot__actions");
    if (naming === s.n) {
      const input = h<HTMLInputElement>("input.fslot__input", { type: "text", maxlength: "24", value: s.name ?? "", "aria-label": t("ui.free.slot.name"), placeholder: t("ui.free.slot.name"), enterkeyhint: "done" });
      const save = async () => {
        const name = input.value.trim() || t("ui.free.slot.n", { n: s.n + 1 });
        naming = null;
        try { await game.act.saveSlot(s.n, name); ctx.sound("buy"); ctx.toast(t("ui.free.slot.saved", { n: s.n + 1 }), { icon: "save" }); }
        catch { ctx.sound("deny"); }
        renderSlots();
      };
      input.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); void save(); } if (e.key === "Escape") { naming = null; renderSlots(); } });
      actions.append(input, paddle("", { icon: "check", paint: "teal", aria: t("ui.free.slot.save"), onClick: () => void save() }));
      requestAnimationFrame(() => input.focus());
    } else {
      actions.append(paddle(empty ? t("ui.free.slot.save") : t("ui.free.slot.over"), { size: "small", paint: "sun", icon: "save", onClick: () => { naming = s.n; renderSlots(); } }));
      if (!empty && !current && s.beach) actions.append(paddle(t("ui.free.slot.load"), { size: "small", paint: "foam", icon: "play", onClick: () => { ctx.closeAll(); game.act.startFree(s.beach!, s.n); } }));
      if (!empty) actions.append(paddle("", {
        icon: "trash", paint: "white", aria: `${t("ui.free.slot.delete")}: ${s.name}`,
        onClick: () => ctx.open("confirm", { title: t("ui.free.slot.delete.q"), text: t("ui.free.slot.delete.t"), yes: t("ui.free.slot.delete"), danger: true, onYes: () => { game.act.deleteSlot(s.n); renderSlots(); } }),
      }));
    }
    return h(`div.fslot${current ? ".is-current" : ""}${empty ? ".is-empty" : ""}`, { role: "group", "aria-label": t("ui.free.slot.n", { n: s.n + 1 }) },
      h("span.fslot__no", String(s.n + 1)),
      pic, label,
      current ? h("span.fslot__here", t("ui.free.slot.current")) : null,
      actions);
  };
  const renderSlots = () => { clear(slotsEl); game.slots().forEach((s) => slotsEl.appendChild(slotCard(s))); };
  renderSlots();

  const section = (title: string, ...kids: (Node | null)[]) => h("section.fb__sec", h("h3.fb__h.chalk", title), ...kids);
  const head = h("header.fb__head",
    peel(h("h2.fb__title.painted.light.board.p-sun", { id: "lt-free-t" }, h("span.paint-ink", t("ui.free.title"))), "fb-title"),
    paddle("", { icon: "close", paint: "bone-teal", aria: t("ui.close"), onClick: () => ctx.close(), hint: "Esc" }));
  const board = h("div.sideboard.fb.chalkboard.pe", { role: "dialog", "aria-labelledby": "lt-free-t" },
    h("div.chalkboard__slate.fb__slate",
      head,
      h("div.fb__scroll",
        section(t("ui.free.time"), arcBox, h("div.fb__row", h("span.fb__label.chalk", t("ui.free.time.own")), own.el)),
        h("div.fb__row", h("span.fb__label.chalk.fb__label--big", t("ui.free.endless")), endless.el),
        section(t("ui.free.tide"),
          h("div.fb__strength", h("span.chalk.fb__small", t("ui.free.tide.gentle")), tideSlider.el, h("span.chalk.fb__small", t("ui.free.tide.wild"))),
          tideBtn),
        section(t("ui.free.slots"), slotsEl),
        h("div.fb__row.fb__row--end",
          paddle(t("ui.free.photo"), { size: "small", paint: "white", icon: "camera", hint: "P", onClick: () => ctx.photo(true) }),
          paddle(t("ui.free.share"), { size: "small", paint: "red", icon: "share", onClick: () => ctx.open("share") }),
          clearBtn))));
  const el = h("div.sideboard-wrap", board);
  if (!usingKeyboard()) board.tabIndex = -1;

  let lastSlot = f0.slot;
  return {
    el, covers: false,
    update(s) {
      if (!s.free) return;
      if (s.free.timeOfDay !== null) arc.set(s.free.timeOfDay);
      own.set(s.free.timeOfDay === null);
      arcBox.classList.toggle("is-own", s.free.timeOfDay === null);
      endless.set(s.free.endlessSand);
      if (s.free.slot !== lastSlot) { lastSlot = s.free.slot; if (naming === null) renderSlots(); }
    },
  };
}

