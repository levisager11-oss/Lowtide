// Progress: the items a player can have and what they cost, the milestones that give tools,
// shells, stats, and the toki achievements and events that go with them.
import { BEACHES, BRUSHES, CRAB_SHELLS, FLAGS, MOLDS, THINGS, TREASURES, type ThingDef, type ThingKind } from "../core/catalog";
import type { Item, ItemCategory, MilestoneInfo, Profile } from "../core/contracts";
import type { Ctx } from "./ctx";
import { STARTER_ITEMS } from "./state";
import { BUCKET_CAPACITY } from "./tables";

// ---- Items ---------------------------------------------------------------------------------

export interface ItemDef {
  id: string;
  /** Shells in the shop; null: only from a milestone or a challenge. */
  price: number | null;
  /** A milestone that must be done before the shop sells it (or that gives it), or an item that must be owned first. */
  needs: string | null;
}

const it = (id: string, price: number | null, needs: string | null = null): ItemDef => ({ id, price, needs });

/** The shop. Prices: small things early, beaches as the big long-term purchases. */
export const ITEM_DEFS: ItemDef[] = [
  // Tools: the starters, then one per milestone (DESIGN section 8 order).
  it("tool:scoop", null), it("tool:pour", null), it("tool:pat", null), it("tool:mold", null), it("tool:place", null), it("tool:hand", null),
  it("tool:smooth", null, "first_mold"), it("tool:trench", null, "first_tide"), it("tool:water", null, "digger"),
  it("tool:wall", null, "three_tides"), it("tool:carve", null, "tall_30"), it("tool:level", null, "moat_keeper"),
  it("tool:drip", null, "early_bird"), it("tool:rake", null, "tides_10"), it("tool:finger", null, "star_pupil"),
  it("tool:sieve", null, "first_find"),
  // Molds.
  it("mold:bucket", null), it("mold:square", null, "mold_maker"), it("mold:keep", null, "stars_20"), it("mold:turtle", null, "all_bottles"),
  it("mold:wallblock", 60), it("mold:door", 40), it("mold:window", 40), it("mold:star", 70), it("mold:shell", 70),
  it("mold:spire", 80), it("mold:dome", 90, "first_tide"), it("mold:fish", 90, "first_find"),
  it("mold:stairs", 100, "three_tides"), it("mold:pyramid", 120, "three_tides"),
  it("mold:brick", 50, "beach:delta"), it("mold:conch", null, "coral_tide"), it("mold:mesa", null, "delta_tide"),
  // Decorations.
  it("thing:pebbles", 25), it("thing:shell_small", 25), it("thing:seaweed", 30), it("thing:rock", 60),
  it("thing:driftwood", 60, "first_tide"), it("thing:plank", 70, "first_tide"), it("thing:lantern", 90),
  it("thing:parasol", 120, "three_tides"), it("thing:paper_boat", null, "first_bottle"), it("thing:pinwheel", null, "daily_first"),
  it("thing:arch", null, "five_tides"), it("thing:bridge", null, "tall_60"),
  // The garden: three come with the first milestones, the rest from the shop (and the torch from
  // the moonlit lantern walk).
  it("thing:marram", null, "first_mold"), it("thing:daisies", null, "first_flag"), it("thing:thrift", null, "first_tide"),
  it("thing:poppies", 35), it("thing:fence", 45), it("thing:shrub", 55), it("thing:sea_lavender", 45, "first_tide"),
  it("thing:kelp", 50, "first_tide"), it("thing:coral_dome", 70, "first_find"), it("thing:coral_fan", 85, "first_find"),
  it("thing:beach_ball", 60, "first_tide"), it("thing:little_pine", 110, "three_tides"), it("thing:torch", 140, "three_tides"),
  // Coral Cove's and the Desert Delta's things: free to use on their own beach (see round.ts), to own for everywhere else.
  it("thing:coral_bits", null, "coral_tide"), it("thing:urchin", 50, "beach:coral"),
  it("thing:reeds", null, "river_keeper"), it("thing:cactus", 70, "beach:delta"), it("thing:clay_pot", null, "delta_tide"),
  // Flags.
  it("flag:red", null), it("flag:stripes", null, "first_flag"), it("flag:checker", 50), it("flag:wave", 60), it("flag:crab", 80),
  it("flag:skull", 150, "three_tides"), it("flag:sun", null, "score_1000"), it("flag:star", null, "legend"),
  it("flag:rainbow", null, "sharer"), it("flag:lifeguard", null, "eight_tides"),
  // Beaches.
  it("beach:dunes", null), it("beach:lagoon", 400, "first_tide"), it("beach:nordic", 700, "three_tides"),
  it("beach:moonlit", 1000, "three_tides"), it("beach:volcanic", 1500, "five_tides"),
  it("beach:coral", 550, "first_tide"), it("beach:delta", 1250, "three_tides"),
  // Crab shells.
  it("crabshell:spiral", null), it("crabshell:striped", null, "first_find"), it("crabshell:tin_can", 100),
  it("crabshell:pearly", null, "collector"), it("crabshell:teacup", null, "daily_7"), it("crabshell:crown", null, "stars_all"),
  // Upgrades.
  it("upgrade:bucket2", 120, "first_tide"), it("upgrade:bucket3", 350, "upgrade:bucket2"), it("upgrade:bucket4", 800, "upgrade:bucket3"),
  it("upgrade:spade", 200, "digger"), it("upgrade:mallet", 250, "three_tides"),
];

export const UPGRADES = ["bucket2", "bucket3", "bucket4", "spade", "mallet"] as const;
export const DECORATIONS = ITEM_DEFS.filter((d) => d.id.startsWith("thing:")).map((d) => d.id.slice(6) as ThingKind);

const DEF_BY_ID = new Map(ITEM_DEFS.map((d) => [d.id, d]));
export const itemDef = (id: string): ItemDef | undefined => DEF_BY_ID.get(id);

// ---- Milestones ----------------------------------------------------------------------------

export interface MilestoneDef {
  id: string;
  /** The stat it counts (see statValue). */
  stat: string;
  target: number;
  gives: string[];
  shells: number;
  /** Emoji for Toki's achievement list. */
  icon: string;
}

const ms = (id: string, stat: string, target: number, gives: string[], shells: number, icon: string): MilestoneDef =>
  ({ id, stat, target, gives, shells, icon });

/** Every milestone is also a Toki achievement (same id). At most 30. */
export const MILESTONES: MilestoneDef[] = [
  ms("first_mold", "stamps", 1, ["tool:smooth", "thing:marram"], 10, "🏰"),
  ms("first_flag", "flags", 1, ["flag:stripes", "thing:daisies"], 10, "🚩"),
  ms("first_tide", "tidesTotal", 1, ["tool:trench", "thing:thrift"], 20, "🌊"),
  ms("digger", "dug", 250, ["tool:water"], 20, "⛏️"),
  ms("three_tides", "bestTides", 3, ["tool:wall"], 30, "🧱"),
  ms("mold_maker", "stamps", 30, ["mold:square"], 30, "🪣"),
  ms("tall_30", "tallest", 30, ["tool:carve"], 30, "📏"),
  ms("moat_keeper", "moatBest", 40, ["tool:level"], 40, "💧"),
  ms("first_find", "treasuresTotal", 1, ["crabshell:striped", "tool:sieve"], 15, "🐚"),
  ms("early_bird", "earlyBells", 3, ["tool:drip"], 40, "🔔"),
  ms("tides_10", "tidesTotal", 10, ["tool:rake"], 40, "🌀"),
  ms("star_pupil", "stars", 6, ["tool:finger"], 40, "⭐"),
  ms("five_tides", "bestTides", 5, ["thing:arch"], 60, "🌉"),
  ms("tall_60", "tallest", 60, ["thing:bridge"], 60, "🗼"),
  ms("first_bottle", "bottles", 1, ["thing:paper_boat"], 20, "🍾"),
  ms("collector", "treasureKinds", 10, ["crabshell:pearly"], 80, "🧭"),
  ms("score_1000", "bestScore", 1000, ["flag:sun"], 50, "☀️"),
  ms("eight_tides", "bestTides", 8, ["flag:lifeguard"], 100, "🛟"),
  ms("daily_first", "dailyDays", 1, ["thing:pinwheel"], 30, "📅"),
  ms("daily_7", "dailyDays", 7, ["crabshell:teacup"], 100, "☕"),
  ms("stars_20", "stars", 20, ["mold:keep"], 80, "🏯"),
  ms("stars_all", "stars", 45, ["crabshell:crown"], 200, "👑"),
  ms("sharer", "shared", 1, ["flag:rainbow"], 30, "🌈"),
  ms("legend", "legendary", 1, ["flag:star"], 100, "✨"),
  ms("all_bottles", "bottles", 10, ["mold:turtle"], 150, "📜"),
  ms("twelve_tides", "bestTides", 12, [], 300, "🏆"),
  ms("explorer", "beachesOwned", 7, [], 200, "🗺️"),
  // 2.0: the two new beaches.
  ms("coral_tide", "tides.coral", 1, ["mold:conch", "thing:coral_bits"], 40, "🪸"),
  ms("delta_tide", "tides.delta", 1, ["mold:mesa", "thing:clay_pot"], 50, "🏜️"),
  ms("river_keeper", "riverMoat", 25, ["thing:reeds"], 120, "🏞️"),
];

/** The numbers milestones count: kept ones from profile.stats, the rest worked out. */
export function statValue(p: Profile, stat: string): number {
  switch (stat) {
    case "bestTides": return p.best.tides;
    case "bestScore": return p.best.score;
    case "tallest": return p.best.tallest;
    case "bottles": return p.bottles.length;
    case "treasureKinds": return Object.values(p.treasures).filter((n) => (n ?? 0) > 0).length;
    case "treasuresTotal": return Object.values(p.treasures).reduce<number>((a, n) => a + (n ?? 0), 0);
    case "legendary": return TREASURES.filter((k) => (THINGS[k] as ThingDef).treasure!.rarity === "legendary" && (p.treasures[k] ?? 0) > 0).length;
    case "stars": return Object.values(p.stars).reduce((a, n) => a + n, 0);
    case "beachesOwned": return BEACHES.filter((b) => p.owned.includes("beach:" + b)).length;
    default: return p.stats[stat] ?? 0;
  }
}

// ---- Toki events: the moments counted on Toki's stats page (at most about 20 names) ----------

export const TOKI_EVENTS = [
  // The guided first castle, step by step (first_castle: the first tower pressed).
  "guide_start", "guide_scoop", "guide_pour", "guide_pat", "first_castle", "guide_moat", "guide_flag", "guide_bell",
  // How far runs get, and the other modes.
  "tide_1", "tide_3", "tide_5", "run_over", "daily_played", "challenge_done", "free_build",
  // Sharing.
  "shared", "visited", "remixed",
  // Finds and the beaches.
  "treasure_found", "beach_bought", "new_beach",
] as const;
export type TokiEvent = (typeof TOKI_EVENTS)[number];

// ---- The progress system -------------------------------------------------------------------

export interface Progress {
  owns(id: string): boolean;
  items(): Item[];
  milestones(): MilestoneInfo[];
  buy(id: string): boolean;
  /** Give items (no shells taken); emits game:unlock. */
  give(ids: string[], milestone: string | null): void;
  shells(delta: number): void;
  /** Add to a counted stat. */
  add(stat: string, delta?: number): void;
  /** Raise a stat to at least this value. */
  max(stat: string, value: number): void;
  /** Look at every milestone and give what is due. */
  check(): void;
  event(name: TokiEvent): void;
  /** Bucket capacity (litres) from the upgrades owned. */
  bucketLevel(): number;
}

export function createProgress(ctx: Ctx): Progress {
  const p = () => ctx.state.profile;
  const owns = (id: string) => p().owned.includes(id);
  const needsMet = (needs: string | null): boolean => {
    if (!needs) return true;
    if (needs.includes(":")) return owns(needs);
    return p().milestonesDone.includes(needs);
  };

  const self: Progress = {
    owns,
    items() {
      return ITEM_DEFS.map((d) => {
        const [category, ref] = d.id.split(":") as [ItemCategory, string];
        const owned = owns(d.id);
        return {
          id: d.id, category, ref, price: d.price,
          milestone: d.needs && !d.needs.includes(":") ? d.needs : null,
          owned,
          forSale: !owned && d.price !== null && needsMet(d.needs),
        };
      });
    },
    milestones() {
      const prof = p();
      return MILESTONES.map((m) => ({
        id: m.id,
        progress: Math.min(m.target, statValue(prof, m.stat)),
        target: m.target,
        done: prof.milestonesDone.includes(m.id),
        gives: m.gives,
        shells: m.shells,
      }));
    },
    buy(id) {
      const d = DEF_BY_ID.get(id);
      const prof = p();
      if (!d || d.price === null || owns(id) || !needsMet(d.needs) || prof.shells < d.price) return false;
      prof.shells -= d.price;
      ctx.bus.emit("game:shells", { delta: -d.price, total: prof.shells });
      self.give([id], null);
      if (id.startsWith("beach:")) self.event("beach_bought");
      self.check();
      return true;
    },
    give(ids, milestone) {
      const prof = p();
      const fresh = ids.filter((id) => DEF_BY_ID.has(id) && !prof.owned.includes(id));
      if (fresh.length) prof.owned.push(...fresh);
      if (fresh.length || milestone) ctx.bus.emit("game:unlock", { items: fresh, milestone });
      // New tools, molds or decorations show up on the rack at once.
      const st = ctx.state;
      if (fresh.length && st.screen === "play" && st.mode && st.mode !== "challenge" && st.mode !== "visit") ctx.parts.round.refreshAllowance(false);
      if (fresh.some((id) => id.startsWith("upgrade:bucket")) && st.mode !== "challenge") {
        const b = ctx.state.bucket;
        if (!b.endless) b.capacity = Math.max(b.capacity, self.bucketLevel());
      }
      ctx.profileChanged();
    },
    shells(delta) {
      if (!delta) return;
      const prof = p();
      prof.shells = Math.max(0, Math.round(prof.shells + delta));
      ctx.bus.emit("game:shells", { delta, total: prof.shells });
      ctx.profileChanged();
    },
    add(stat, delta = 1) {
      const s = p().stats;
      s[stat] = (s[stat] ?? 0) + delta;
      ctx.profileChanged();
    },
    max(stat, value) {
      const s = p().stats;
      if ((s[stat] ?? 0) < value) { s[stat] = value; ctx.profileChanged(); }
    },
    check() {
      const prof = p();
      for (const m of MILESTONES) {
        const v = statValue(prof, m.stat);
        prof.milestones[m.id] = Math.min(m.target, v);
        if (v < m.target || prof.milestonesDone.includes(m.id)) continue;
        prof.milestonesDone.push(m.id);
        ctx.toki.achievement(m.id);
        self.give(m.gives, m.id);
        if (m.shells) self.shells(m.shells);
      }
      ctx.profileChanged();
    },
    event(name) { ctx.toki.event(name); },
    bucketLevel() {
      const lvl = owns("upgrade:bucket4") ? 3 : owns("upgrade:bucket3") ? 2 : owns("upgrade:bucket2") ? 1 : 0;
      return BUCKET_CAPACITY[lvl];
    },
  };
  return self;
}

/** Every item id the catalogue knows, for tests. */
export function allItemIds(): string[] {
  return [
    ...BRUSHES.map((b) => "tool:" + b), "tool:mold", "tool:place", "tool:hand",
    ...MOLDS.map((m) => "mold:" + m), ...FLAGS.map((f) => "flag:" + f), ...BEACHES.map((b) => "beach:" + b),
    ...CRAB_SHELLS.map((c) => "crabshell:" + c),
  ];
}

export { STARTER_ITEMS };
