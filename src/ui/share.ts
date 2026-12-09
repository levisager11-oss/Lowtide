// The share window: a canvas sheet on a wooden frame with the picture, a name, a plain note that it
// will be public on Toki and can be reported, and Share. Errors are explained, login most of all.
import { t } from "../core/i18n";
import { h, setText } from "./dom";
import { icon } from "./icons";
import { hang, paddle, stamp } from "./kit";
import type { Ctx, Panel } from "./ctx";

export function createShare(ctx: Ctx): Panel {
  const { game, renderer } = ctx;
  const pic = h<HTMLImageElement>("img.share__img", { alt: "", draggable: "false" });
  let url = "";
  renderer.capture(640, 400, "image/jpeg", 0.85, true).then((b) => { url = URL.createObjectURL(b); pic.src = url; }).catch(() => pic.classList.add("is-broken"));

  const input = h<HTMLInputElement>("input.share__input", { type: "text", maxlength: "40", autocomplete: "off", spellcheck: "false", placeholder: t("ui.share.placeholder"), id: "lt-share-name", enterkeyhint: "send" });
  const count = h("span.share__count", t("ui.share.count", { n: 0 }));
  const msg = h("div.share__msg", { role: "alert" });
  const go = paddle(t("ui.share.go"), { paint: "red", size: "big", icon: "share", onClick: () => void submit() });
  const cancel = paddle(t("ui.cancel"), { paint: "bone-teal", size: "small", onClick: () => ctx.close() });
  const actions = h("div.share__actions", cancel, go);
  input.addEventListener("input", () => { setText(count, t("ui.share.count", { n: input.value.length })); msg.replaceChildren(); go.disabled = false; });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); void submit(); } e.stopPropagation(); });

  const showMsg = (text: string, kind: "err" | "info" = "err") => {
    msg.replaceChildren(h(`p.share__note.share__note--${kind}`, kind === "err" ? icon("report") : null, h("span", text)));
  };

  let busy = false;
  const submit = async () => {
    if (busy) return;
    const name = input.value.trim();
    if (name.length < 1) { showMsg(t("ui.share.empty")); ctx.sound("deny"); input.focus(); return; }
    busy = true; go.disabled = true;
    setText(go.querySelector(".paddle__label")!, t("ui.share.busy"));
    try {
      await game.act.share(name.slice(0, 40));
      ctx.sound("buy");
      sheet.classList.add("is-done");
      actions.replaceChildren(
        paddle(t("ui.share.see"), { paint: "sun", icon: "frame", onClick: () => { ctx.closeAll(); ctx.open("gallery", "mine"); } }),
        paddle(t("ui.close"), { paint: "bone-teal", size: "small", onClick: () => ctx.close() }));
      form.replaceChildren(h("p.share__done", t("ui.share.done")));
      sheet.appendChild(stamp(t("ui.share.go"), { animate: true, cls: "share__stamp", rot: -12 }));
    } catch (e) {
      const code = (e as { code?: string }).code ?? "error";
      ctx.sound("deny");
      if (code === "login") showMsg(t("ui.share.login.how"), "info");
      else if (code === "off") showMsg(`${t("gallery.error.off")} ${t("ui.share.off.how")}`, "info");
      else showMsg(t(`gallery.error.${code}`));
      go.disabled = false;
      setText(go.querySelector(".paddle__label")!, t("ui.share.go"));
    } finally { busy = false; }
  };

  const form = h("div.share__form",
    h("label.share__label", { for: "lt-share-name" }, t("ui.share.name")),
    h("div.share__field", input, count),
    h("p.share__public", icon("eye"), h("span", t("ui.share.note"))),
    msg);
  const sheet = h("div.share.canvas-cloth.board.pe", { role: "dialog", "aria-label": t("ui.share.title") },
    h("h2.share__title", t("ui.share.title")),
    h("div.share__frame.wood", pic),
    form, actions);
  const gs = game.state.gallery;
  if (gs !== "ready") showMsg(gs === "login" ? t("ui.share.login.how") : `${t("gallery.error.off")} ${t("ui.share.off.how")}`, "info");
  const el = h("div.tboard-wrap.share-wrap", hang(sheet, { ropes: "up", length: 400, eyes: [16, 84], cls: "swing-in tboard-hang" }));
  return { el, covers: true, destroy() { if (url) URL.revokeObjectURL(url); } };
}
