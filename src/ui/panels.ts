// Every panel the hut can open, by name.
import type { Ctx, Panel, PanelName } from "./ctx";
import { createBeaches } from "./beaches";
import { createChallenges } from "./challenges";

export const PANELS: Partial<Record<PanelName, (ctx: Ctx, arg?: unknown) => Panel>> = {
  beaches: createBeaches,
  challenges: createChallenges,
};
