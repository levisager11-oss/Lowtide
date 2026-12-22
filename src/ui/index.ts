// Lowtide's interface: a hand-painted lifeguard hut over the beach.
// Re-renders from game.state on subscribe, only touching what changed. Panels drop down on ropes;
// while one covers the beach the canvas gets no input.
import "@fontsource/stardos-stencil/400.css";
import "@fontsource/stardos-stencil/700.css";
import "@fontsource/alfa-slab-one/400.css";
import "@fontsource/fredericka-the-great/400.css";
import "@fontsource/caveat-brush/400.css";
import "@fontsource/patrick-hand/400.css";
import "@fontsource/nunito/400.css";
import "@fontsource/nunito/700.css";
import "@fontsource/nunito/800.css";
import "./styles/tokens.css";
import "./styles/kit.css";
import "./styles/title.css";
import "./styles/panels.css";
import "./styles/hud.css";
import "./styles/tide.css";
import "./styles/feedback.css";

import type { Bus } from "../core/bus";
import type { Game, GameState, Renderer, Ui } from "../core/contracts";
import { onLang } from "../core/i18n";
import { h, clear } from "./dom";
import { installTextures } from "./textures";
import { installDefs } from "./icons";
import { addUiTexts } from "./texts";
import { focusInside, type Ctx, type Panel, type PanelName, type SoundKind } from "./ctx";
import { createTitle } from "./title";
import { createHud } from "./hud";
import { createTideBoards } from "./tideBoards";
import { createFeedback } from "./feedback";
import { PANELS } from "./panels";
import { bindKeys } from "./keys";
import { tapGuard } from "./tapguard";

export function createUi(root: HTMLElement, deps: { game: Game; bus: Bus; renderer: Renderer }): Ui {
  const { game, bus, renderer } = deps;
  addUiTexts();
  void installTextures();
  installDefs();
  root.classList.add("lt");

  const screenLayer = h("div.lt-layer.lt-screen");
  const boardLayer = h("div.lt-layer.lt-boards");
  const panelLayer = h("div.lt-layer.lt-panels");
  const fxLayer = h("div.lt-layer.lt-fx");
  root.append(screenLayer, boardLayer, panelLayer, fxLayer);

  // Our pieces swallow the pointer: nothing that lands on the hut reaches the beach.
  for (const type of ["pointerdown", "pointermove", "pointerup", "wheel", "touchstart", "touchmove", "contextmenu", "dblclick"]) {
    root.addEventListener(type, (e) => { if (e.target !== root) e.stopPropagation(); }, { passive: true });
  }

  // And the other way round: a tap on the beach that brings up a piece of the hut under the finger as it
  // lifts (a find's card, or the hut itself when the tap ends photo mode) must not press it with its click.
  const onHut = (t: EventTarget | null) => t instanceof Node && t !== root && root.contains(t);
  const guard = tapGuard();
  window.addEventListener("pointerdown", (e) => guard.down(e.pointerType !== "mouse" && !onHut(e.target)), { capture: true, passive: true });
  window.addEventListener("pointerup", (e) => guard.up(e.timeStamp), { capture: true, passive: true });
  window.addEventListener("click", (e) => { if (guard.drop(e.timeStamp, onHut(e.target))) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

  // ---- Panels: a stack (settings can open over the pause board) ----
  type Open = { name: PanelName; panel: Panel; arg: unknown; returnFocus: Element | null };
  const stack: Open[] = [];
  let photoOn = false;

  const ctx: Ctx = {
    game, bus, renderer, root,
    sound: (kind: SoundKind) => bus.emit("ui:sound", { kind }),
    haptic(ms = 12) {
      if (!game.state.profile.settings.haptics) return;
      // Browsers refuse (and complain) before the first tap.
      if ((navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive === false) return;
      try { navigator.vibrate?.(ms); } catch { /* not allowed */ }
    },
    open(name, arg) {
      const top = stack[stack.length - 1];
      if (top && top.name === name && name !== "confirm") return;
      const factory = PANELS[name];
      if (!factory) return;
      const panel = factory(ctx, arg);
      const entry: Open = { name, panel, arg, returnFocus: document.activeElement };
      if (top) top.panel.el.classList.add("is-under");
      stack.push(entry);
      panelLayer.appendChild(panel.el);
      panel.update?.(game.state);
      syncInput();
      requestAnimationFrame(() => focusInside(panel.el));
    },
    close(force = false) {
      const peek = stack[stack.length - 1];
      if (!peek) return;
      if (!force && peek.panel.back?.()) return;
      const top = stack.pop()!;
      ctx.sound("close");
      const el = top.panel.el;
      el.classList.add("is-leaving");
      const done = () => { el.remove(); top.panel.destroy?.(); };
      const board = el.querySelector(".wall, .sideboard, .tboard-hang");
      if (board && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        board.classList.add("swing-out");
        setTimeout(done, 480);
      } else done();
      const under = stack[stack.length - 1];
      if (under) under.panel.el.classList.remove("is-under");
      if (top.name === "pause" && game.state.paused) game.act.pause(false);
      syncInput();
      (top.returnFocus as HTMLElement | null)?.focus?.({ preventScroll: true });
    },
    closeAll() { while (stack.length) ctx.close(true); },
    isOpen: (name) => stack.some((e) => e.name === name),
    toast: (...a) => feedback.toast(...a),
    floatShells: (...a) => feedback.floatShells(...a),
    photo(on) {
      photoOn = on;
      root.classList.toggle("is-photo", on);
      if (on) {
        ctx.closeAll();
        renderer.setCameraMode("photo");
        feedback.photoHint();
      } else if (game.state.screen === "play") {
        renderer.setCameraMode(game.state.mode === "visit" ? "visit" : "play");
      }
      syncInput();
    },
    picks: new Set(),
  };

  // ---- Screens ----
  let title: ReturnType<typeof createTitle> | null = null;
  let hud: ReturnType<typeof createHud> | null = null;
  let screen: GameState["screen"] | null = null;
  const boards = createTideBoards(ctx);
  boardLayer.appendChild(boards.el);
  const feedback = createFeedback(ctx);
  fxLayer.appendChild(feedback.el);

  const mountScreen = (s: GameState) => {
    clear(screenLayer);
    title = null; hud = null;
    if (s.screen === "title") { title = createTitle(ctx); screenLayer.appendChild(title.el); }
    else { hud = createHud(ctx); hud.setForecastOpener(() => boards.openForecast()); screenLayer.appendChild(hud.el); }
    screen = s.screen;
  };

  let inputOn: boolean | null = null;
  function syncInput() {
    const covered = stack.some((e) => e.panel.covers !== false) || boards.covers();
    const on = !covered && game.state.screen === "play";
    if (on !== inputOn) { inputOn = on; renderer.setInput(on); }
  }

  root.addEventListener("lt-sync", () => syncInput());

  let lastPaused = false;
  const render = () => {
    const s = game.state;
    if (s.screen !== screen) {
      if (screen !== null) ctx.closeAll();
      if (photoOn) ctx.photo(false);
      mountScreen(s);
    }
    root.classList.toggle("is-left", s.profile.settings.leftHanded);
    title?.update(s);
    hud?.update(s);
    boards.update(s);
    feedback.update(s);
    // The pause board follows the game's pause.
    if (s.paused !== lastPaused) {
      lastPaused = s.paused;
      if (s.paused && !ctx.isOpen("pause")) ctx.open("pause");
      if (!s.paused) while (ctx.isOpen("pause")) ctx.close(true);
    }
    for (const e of stack) e.panel.update?.(s);
    syncInput();
  };

  // Language changes rebuild everything with the new words.
  onLang(() => {
    const open = stack.map((e) => [e.name, e.arg] as const);
    while (stack.length) { const e = stack.pop()!; e.panel.el.remove(); e.panel.destroy?.(); }
    boards.reset();
    screen = null;
    render();
    for (const [name, arg] of open) ctx.open(name, arg);
  });

  game.subscribe(render);
  render();

  const keys = bindKeys(ctx, {
    topPanel: () => stack[stack.length - 1]?.panel ?? null,
    hud: () => hud,
    boards,
    photoOn: () => photoOn,
  });
  void keys;

  const ui: Ui & { dev: unknown } = {
    update(dt) {
      feedback.frame(dt);
      hud?.frame?.(dt);
    },
    dev: {
      open: (name: PanelName, arg?: unknown) => ctx.open(name, arg),
      close: () => ctx.close(),
      photo: (on: boolean) => ctx.photo(on),
      ctx,
    },
  };
  return ui;
}
