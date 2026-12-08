// A section of the hut's wall that drops down over the beach on two ropes: the frame of every panel.
import { h, type Child } from "./dom";
import { paddle, peel, type Paint } from "./kit";
import { t } from "../core/i18n";

let uid = 0;

export interface WallOpts {
  title: string;
  /** Colour the boards were painted, long ago. */
  wall?: "foam" | "red" | "teal" | "bone" | "sun" | "slate";
  /** Colour of the title sign. */
  paint?: Paint;
  onBack: () => void;
  body: Child;
  /** Something for the right of the head (a shells tag). */
  extra?: Child;
  cls?: string;
  backLabel?: string;
}

const WALL: Record<NonNullable<WallOpts["wall"]>, string> = {
  foam: "var(--foam)", red: "#b9563f", teal: "#2f6f76", bone: "var(--bone-dark)", sun: "#e7bd56", slate: "#53625c",
};

export function wall(opts: WallOpts): { el: HTMLElement; body: HTMLElement } {
  const id = `lt-wall-${++uid}`;
  const body = h("div.wall__body", opts.body);
  const titleSign = peel(h(`h2.wall__title.painted.board.p-${opts.paint ?? "white"}`, { id },
    h("span.paint-ink", opts.title),
    h("span.nail.nail--brass", { style: { left: "7px", top: "calc(50% - 4px)" } }),
    h("span.nail.nail--brass", { style: { right: "7px", top: "calc(50% - 4px)" } })), opts.title);
  const back = paddle(opts.backLabel ?? t("ui.back"), { icon: "back", paint: "bone-teal", size: "small", onClick: opts.onBack, cls: "wall__back", hint: "Esc" });
  const board = peel(h("div.wall.boards.pe", { style: { "--paint": WALL[opts.wall ?? "foam"] } },
    h("span.wall__rope.wall__rope--l.rope"), h("span.wall__rope.wall__rope--r.rope"),
    h("span.wall__beam.wood"),
    h("header.wall__head", back, titleSign, h("div.wall__extra", opts.extra)),
    body), opts.title + "wall");
  const el = h(`section.wall-wrap${opts.cls ? "." + opts.cls.split(" ").join(".") : ""}`, { role: "dialog", "aria-modal": "true", "aria-labelledby": id }, board);
  return { el, body };
}
