// Every panel the hut can drop over the beach, by name.
import type { Ctx, Panel, PanelName } from "./ctx";
import { createBeaches } from "./beaches";
import { createChallenges } from "./challenges";
import { createGallery } from "./gallery";
import { createShare } from "./share";
import { createShop } from "./shop";
import { createLost } from "./lost";
import { createLogbook } from "./logbook";
import { createSettings } from "./settings";
import { createConfirm, createPause } from "./pause";
import { createFree } from "./free";

export const PANELS: Partial<Record<PanelName, (ctx: Ctx, arg?: unknown) => Panel>> = {
  beaches: (ctx, arg) => createBeaches(ctx, arg === "free" ? "free" : "tide"),
  challenges: createChallenges, gallery: createGallery, share: createShare, shop: createShop,
  lost: createLost, logbook: createLogbook, settings: createSettings, pause: createPause, confirm: createConfirm, free: createFree,
};
