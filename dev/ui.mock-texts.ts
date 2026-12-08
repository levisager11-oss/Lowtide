// Stand-in texts for the keys the game module owns, so the harness never shows a raw key.
import { addTexts } from "../src/core/i18n";
import { BOTTLES, CRAB_SHELLS, FLAGS, MOLDS, THING_KINDS, TOOLS, type ThingKind } from "../src/core/catalog";

const en: Record<string, string> = {};
const de: Record<string, string> = {};
const both = (k: string, e: string, d?: string) => { en[k] = e; de[k] = d ?? e; };

const cap = (s: string) => s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

const toolNames: Record<string, [string, string, string]> = {
  scoop: ["Scoop", "Schaufel", "Dig sand into your bucket."],
  pour: ["Pour", "Schütten", "Pour sand out. Dry sand makes cones, wet sand lumps."],
  pat: ["Pat", "Klopfen", "Pack the sand so it holds steeper."],
  smooth: ["Smooth", "Glätten", "Smooth out the bumps."],
  carve: ["Carve", "Schnitzen", "A small sharp blade for crisp edges."],
  level: ["Level", "Ebnen", "Drag an area flat."],
  trench: ["Trench", "Graben", "Dig a narrow deep channel."],
  wall: ["Wall", "Mauer", "Draw a packed wall from your bucket."],
  water: ["Watering can", "Giesskanne", "Wet the sand."],
  drip: ["Drip", "Tropfen", "Dribble wet sand into spires."],
  rake: ["Rake", "Rechen", "Comb parallel lines."],
  finger: ["Finger", "Finger", "Draw a thin groove."],
  mold: ["Molds", "Formen", "Press a shape."],
  place: ["Place", "Setzen", "Put something down."],
  hand: ["Hand", "Hand", "Pick things up and move them."],
};
for (const id of TOOLS) { const [e, d, desc] = toolNames[id]; both(`tool.${id}.name`, e, d); both(`tool.${id}.desc`, desc); }

const moldDe: Record<string, string> = { bucket: "Eimer", square: "Viereck", spire: "Spitze", wallblock: "Mauerstück", keep: "Bergfried", dome: "Kuppel", pyramid: "Pyramide", stairs: "Treppe", star: "Stern", shell: "Muschel", fish: "Fisch", turtle: "Schildkröte", door: "Tür", window: "Fenster" };
for (const m of MOLDS) both(`mold.${m}.name`, cap(m === "wallblock" ? "wall piece" : m), moldDe[m]);

const descs: Partial<Record<ThingKind, string>> = {
  scallop: "A fan of ribs, still pink at the edge.",
  golden_whistle: "Somebody's whistle. Still works, louder than it should.",
  pearl: "Small and perfect. The lagoon keeps its secrets well.",
  amber: "Old sunshine, caught in resin.",
  moon_pearl: "Glows a little when nobody is watching.",
  ember_crown: "Warm to the touch, years later.",
  compass: "Points north, mostly.",
};
const thingDe: Partial<Record<ThingKind, string>> = { flag: "Fahne", rock: "Stein", lantern: "Laterne", parasol: "Sonnenschirm", paper_boat: "Papierschiff", driftwood: "Treibholz", seaweed: "Seetang", pebbles: "Kiesel", shell_small: "Muschelchen", pinwheel: "Windrad", chest: "Truhe", bottle: "Flaschenpost", arch: "Bogen", bridge: "Brücke", plank: "Brett", starfish: "Seestern" };
for (const k of THING_KINDS) {
  both(`thing.${k}.name`, cap(k === "shell_small" ? "little shell" : k), thingDe[k]);
  both(`thing.${k}.desc`, descs[k] ?? "Washed up at low tide. The hut keeps it on the shelf.");
}

const flagNames: Record<string, string> = { red: "Plain red", stripes: "Stripes", checker: "Checker", sun: "Sun", wave: "Wave", star: "Star", crab: "Crab", skull: "Jolly Roger", rainbow: "Rainbow", lifeguard: "Lifeguard" };
for (const f of FLAGS) both(`flag.${f}.name`, flagNames[f]);
for (const c of CRAB_SHELLS) both(`crabshell.${c}.name`, cap(c === "tin_can" ? "tin can" : c));

both("beach.dunes.name", "The Dunes", "Die Dünen");
both("beach.dunes.desc", "Golden sand, long shadows. Where every lifeguard starts.", "Goldener Sand, lange Schatten. Hier fängt jeder an.");
both("beach.lagoon.name", "The Lagoon", "Die Lagune");
both("beach.lagoon.desc", "White sand, warm shallow water, long lazy waves.", "Weisser Sand, warmes Wasser, lange träge Wellen.");
both("beach.nordic.name", "Grey Point", "Graue Spitze");
both("beach.nordic.desc", "Coarse sand that holds. A cold sea that hits hard.", "Grober Sand, der hält. Ein kaltes Meer, das hart zuschlägt.");
both("beach.moonlit.name", "Moon Bay", "Mondbucht");
both("beach.moonlit.desc", "Night, silver light, and the water glows where it moves.", "Nacht, Silberlicht, und das Wasser leuchtet, wo es sich bewegt.");
both("beach.volcanic.name", "Ash Shore", "Aschestrand");
both("beach.volcanic.desc", "Black glittering sand. The sea comes in twice.", "Schwarzer Glitzersand. Das Meer kommt zweimal.");

both("upgrade.bucket2.name", "Big bucket", "Grosser Eimer");
both("upgrade.bucket2.desc", "Holds 40 litres.");
both("upgrade.bucket3.name", "Huge bucket", "Riesiger Eimer");
both("upgrade.bucket3.desc", "Holds 80 litres.");

const ms: [string, string, string][] = [
  ["first_tide", "First tide", "Survive one tide."],
  ["tall", "Reaching up", "Build something 40 cm tall."],
  ["moat", "Moat keeper", "Hold 30 litres of water in a moat."],
  ["treasure5", "Beachcomber", "Find 5 treasures."],
  ["bell", "Early bird", "Ring the bell early 3 times."],
  ["tides10", "Old hand", "Survive 10 tides in all."],
  ["walls", "Wall builder", "Build 20 metres of wall."],
  ["drip", "Drip artist", "Make 50 drip spires."],
];
for (const [id, n, d] of ms) { both(`milestone.${id}.name`, n); both(`milestone.${id}.desc`, d); }

const ch: [string, string][] = [
  ["dry_chest", "Keep the chest dry"], ["tall60", "Sixty up"], ["moat", "Fill the moat"], ["bridge", "Over the channel"],
  ["storm", "Three towers, one storm"], ["little", "Little sand"], ["drip", "Drip city"], ["wall", "The long wall"],
  ["lagoon", "Lagoon lazy"], ["night", "Night shift"], ["nordic", "Cold water"], ["twice", "Twice over"],
  ["keep", "Hold the keep"], ["stairs", "Stairway"], ["last", "The last lifeguard"],
];
for (const [id, n] of ch) { both(`challenge.${id}.name`, n); both(`challenge.${id}.desc`, "A short round with its own rules. Make it through, earn the stars."); }

both("goal.dry", "Keep the chest dry", "Halte die Truhe trocken");
both("goal.tall", "Build {cm} cm tall", "Baue {cm} cm hoch");
both("goal.sand", "Use at most {l} litres", "Brauche höchstens {l} Liter");
both("goal.stand", "Keep it standing", "Halte es stehend");

both("score.standing", "Still standing", "Steht noch");
both("score.tall", "Tallest: {cm} cm", "Am höchsten: {cm} cm");
both("score.flag", "Flag dry", "Fahne trocken");
both("score.things", "Things kept: {n}", "Sachen behalten: {n}");
both("score.bell", "Rang early", "Früh geläutet");
both("score.moat", "Moat held", "Graben gehalten");

both("forecast.special.rogue", "A rogue wave is out there", "Eine Monsterwelle ist unterwegs");
both("forecast.special.long", "A long tide", "Eine lange Flut");
both("forecast.special.double", "It comes in twice", "Sie kommt zweimal");
both("forecast.special.storm", "Storm on the way", "Ein Sturm zieht auf");

both("crab.flag", "Plant your flag on the castle, then ring the bell.", "Steck deine Fahne auf die Burg, dann läute die Glocke.");
both("crab.wet", "Wet sand holds. Dig closer to the water.", "Nasser Sand hält. Grab näher am Wasser.");
both("crab.glint", "Something glints near the rock...", "Da glitzert was beim Stein...");

for (let n = 0; n < BOTTLES; n++) {
  both(`bottle.${n}.title`, `Note ${n + 1}`, `Zettel ${n + 1}`);
  both(`bottle.${n}.text`, n === 0
    ? "Summer of '94. Gulls took my sandwich again. The sea took the big castle at four. Built it again by six. — R."
    : "If you find this, the hut key is under the third plank. Don't tell the gulls. — R.");
}

for (const code of ["login", "off", "too_big", "limit", "name", "busy", "error", "gone", "not_in_toki"]) {
  both(`gallery.error.${code}`, {
    login: "You need to log in on Toki first.", off: "Sharing works inside Toki.", too_big: "That castle is too big to share.",
    limit: "You've shared a lot today. Try again tomorrow.", name: "That name won't do. Try another.", busy: "Toki is busy. Try again in a moment.",
    error: "Something went wrong.", gone: "That castle is gone.", not_in_toki: "Only inside Toki.",
  }[code]!);
}

for (const r of ["common", "uncommon", "rare", "legendary"]) both(`rarity.${r}`, cap(r), { common: "Häufig", uncommon: "Selten", rare: "Rar", legendary: "Legendär" }[r]);

addTexts(en, de);
