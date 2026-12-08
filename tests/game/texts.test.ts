import { describe, expect, it } from "vitest";
import { BEACHES, BOTTLES, BRUSHES, CRAB_SHELLS, FLAGS, MOLDS, THING_KINDS, TOOLS, TREASURES } from "../../src/core/catalog";
import { missingTexts } from "../../src/core/i18n";
import { CHALLENGES, goalText } from "../../src/game/challenges";
import { GUIDE, LESSONS } from "../../src/game/crab";
import { PICKS } from "../../src/game/picks";
import { MILESTONES, UPGRADES } from "../../src/game/progress";
import { de, en } from "../../src/game/texts";

const need = (keys: string[]) => {
  const missing = keys.filter((k) => !(k in en) || !(k in de));
  expect(missing).toEqual([]);
};

describe("texts", () => {
  it("exist in both languages for every key", () => {
    expect(Object.keys(en).filter((k) => !(k in de))).toEqual([]);
    expect(Object.keys(de).filter((k) => !(k in en))).toEqual([]);
    expect(missingTexts().filter((k) => k.includes("tool.") || k.includes("thing."))).toEqual([]);
  });

  it("cover every id in the catalog", () => {
    need([...TOOLS.flatMap((t) => [`tool.${t}.name`, `tool.${t}.desc`])]);
    need(MOLDS.map((m) => `mold.${m}.name`));
    need(THING_KINDS.flatMap((k) => [`thing.${k}.name`, `thing.${k}.desc`]));
    need(FLAGS.map((f) => `flag.${f}.name`));
    need(BEACHES.flatMap((b) => [`beach.${b}.name`, `beach.${b}.desc`]));
    need(CRAB_SHELLS.map((c) => `crabshell.${c}.name`));
    need(UPGRADES.flatMap((u) => [`upgrade.${u}.name`, `upgrade.${u}.desc`]));
    need(MILESTONES.flatMap((m) => [`milestone.${m.id}.name`, `milestone.${m.id}.desc`]));
    need(CHALLENGES.flatMap((c) => [`challenge.${c.id}.name`, `challenge.${c.id}.desc`]));
    need(CHALLENGES.flatMap((c) => c.goals.map((g) => goalText(g).key)));
    need(Array.from({ length: BOTTLES }, (_, n) => [`bottle.${n}.title`, `bottle.${n}.text`]).flat());
    need(["login", "off", "too_big", "limit", "name", "busy", "error", "gone", "not_in_toki"].map((c) => `gallery.error.${c}`));
    need(["common", "uncommon", "rare", "legendary"].map((r) => `rarity.${r}`));
    need(PICKS.map((p) => `pick.${p.id}.name`));
    need([...GUIDE.map((g) => g.key), ...LESSONS, "crab.tut.done"]);
    need(["rogue", "long", "double", "storm"].flatMap((s) => [`forecast.special.${s}`, `crab.tip.special.${s}`]));
    expect(TREASURES.length).toBe(40);
    expect(BRUSHES.length).toBe(12);
  });

  it("follow the house style", () => {
    for (const [k, v] of Object.entries(de)) {
      expect(v, k).not.toMatch(/ß/);
      expect(v, k).not.toMatch(/"/);
      expect(v, k).not.toMatch(/!/);
    }
    for (const [k, v] of Object.entries(en)) expect(v, k).not.toMatch(/!/);
    // Toki's limits for achievements: names up to 40, descriptions up to 120.
    for (const m of MILESTONES) for (const t of [en, de]) {
      expect(t[`milestone.${m.id}.name`].length).toBeLessThanOrEqual(40);
      expect(t[`milestone.${m.id}.desc`].length).toBeLessThanOrEqual(120);
    }
  });
});
