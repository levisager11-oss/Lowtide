// Desktop keys: 1–0 tools, Z / Shift+Z undo and redo, [ ] brush or mold size, R rotate, Space the
// bell, Esc pause / close / back, P photo mode. Nothing fires while typing in a field.
import type { Ctx, Panel } from "./ctx";

interface KeyDeps {
  topPanel(): Panel | null;
  hud(): { el: HTMLElement; rack: { pickerOpen: boolean; closePicker(): void } } | null;
  boards: { covers(): boolean; close?(): void };
  photoOn(): boolean;
}

export function bindKeys(ctx: Ctx, deps: KeyDeps): () => void {
  const { game } = ctx;
  const act = game.act;

  const onKey = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) {
      // Range inputs still let Esc through.
      if (!(target instanceof HTMLInputElement && target.type === "range" && e.key === "Escape")) return;
    }
    if (e.altKey || e.metaKey) return;
    const s = game.state;
    const key = e.key;

    if (key === "Escape") {
      if (deps.photoOn()) { ctx.photo(false); e.preventDefault(); return; }
      const top = deps.topPanel();
      if (top) { ctx.close(); e.preventDefault(); return; }
      const rack = deps.hud()?.rack;
      if (rack?.pickerOpen) { rack.closePicker(); ctx.sound("close"); e.preventDefault(); return; }
      if (deps.boards.covers()) { deps.boards.close?.(); e.preventDefault(); return; }
      if (s.screen === "play" && s.mode !== "visit" && s.phase !== "over") { ctx.sound("open"); act.pause(true); e.preventDefault(); }
      return;
    }

    // Everything else is for the beach only: no panel, no board in the way, playing.
    if (s.screen !== "play" || deps.topPanel() || s.paused) return;
    // The forecast is only something to read: a key for the beach puts it away and goes on.
    if (deps.boards.covers()) { deps.boards.close?.(); if (deps.boards.covers()) return; }
    if (e.repeat && key !== "[" && key !== "]") return;
    const hud = deps.hud();

    if (key === "p" || key === "P") { ctx.sound("tap"); ctx.photo(!deps.photoOn()); return; }
    if (deps.photoOn() || s.mode === "visit") return;

    if (e.ctrlKey) {
      if (key === "z" || key === "Z") { e.preventDefault(); if (e.shiftKey) act.redo(); else act.undo(); }
      if (key === "y" || key === "Y") { e.preventDefault(); act.redo(); }
      return;
    }
    if (key === "z" || key === "Z") { ctx.sound("tap"); if (e.shiftKey) act.redo(); else act.undo(); return; }
    if (/^[0-9]$/.test(key)) {
      const n = key === "0" ? 9 : Number(key) - 1;
      const pegs = hud?.el.querySelectorAll<HTMLButtonElement>(".rack button.peg:not(.is-empty)");
      pegs?.[n]?.click();
      return;
    }
    if (key === "[" || key === "]") {
      const d = key === "]" ? 1 : -1;
      if (s.tool === "mold") act.setMoldScale(Math.min(1.6, Math.max(0.6, +(s.moldScale + d * 0.1).toFixed(2))));
      else act.setBrushSize(Math.min(1, Math.max(0, +(s.brushSize + d * 0.1).toFixed(2))));
      return;
    }
    if (key === "r" || key === "R") { ctx.sound("tap"); act.rotate((e.shiftKey ? -1 : 1) * Math.PI / 8); return; }
    if (key === " ") {
      if (target?.closest("button, a, [role=switch], [role=tab]")) return;
      e.preventDefault();
      hud?.el.querySelector<HTMLButtonElement>("button.bell")?.click();
    }
  };
  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
}
