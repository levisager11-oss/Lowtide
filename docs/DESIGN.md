# Lowtide: design

Lowtide is a 3D sandcastle game for the browser, made for Toki (playtoki.app). You build with
real-feeling sand at low tide, then the sea comes in. It is its own game: no names, art, levels
or looks are taken from any other sandcastle game.

The bar: **beautiful, tactile, satisfying.** Sand that piles, slumps, holds when damp and melts
when the sea soaks it. Water that floods moats, runs round towers and pulls the beach back with
it. An interface with the personality of a hand-painted lifeguard hut. It must feel as good with
a thumb on a phone as with a mouse.

**The look**: bright, colourful and cozy, slightly stylised: clean warm sand, inviting turquoise
water with white foam, soft coloured shadows, a calm palette, and light the player can change
to set a mood. Grain, glitter, wet sheen and caustics give it touch, but clear readable forms
come before gritty realism.

**A sunny miniature**: the picture should feel like a lovingly built model beach photographed on
a perfect day. A longer lens with a soft depth-of-field blur away from where you look; a strong
warm sun with clear, soft, blue-violet shadows; smooth creamy sand with crisp molded shapes;
clear shallow water you see the seabed through, with a caustic net and a lacy foam line along
every shore; a clean blue sky with a few fluffy clouds. The land around the plot is a dune
garden (grass, flower drifts, shrubs, trees, rocks, a boardwalk and fences), the shallows hold a
reef, and after dark torches and lanterns throw warm pools of light on the sand. Players dress
their own castles with **the garden**: plants, coral, torches, fences and a beach ball
(`src/core/catalog.ts`). All objects and scenery are Lowtide's own designs.

**Tropical** (3.0): turquoise water over a living reef, pale sand, palms, thatch, hibiscus and
sea grape. Every beach goes tropical as far as it suits; the Nordic Shore and the Desert Delta keep
their own nature. Animals belong to a beach (fish shoals, a turtle, a ray, dolphins; flamingos,
herons, egrets; parrots) and never touch the game. A beach camp (parasol, deck chairs, towel,
ball, coconut) stands beside the plot; nothing tall stands at the plot's edge or between the
title's camera and the castle. How it is made:

- **Sand** (`shaders/sand.ts`, `detail.ts`): grains, wind ripples, shell bits and pebbles are
  drawn from a few textures painted on the graphics card at the start. Castle walls are lit as one
  smooth face, not cell by cell.
- **Plants** (`scenery/foliage.ts`, `props/garden.ts`): leaves and petals are cut out by the
  shader on a few curved cards, so a hibiscus or a fern has real outlines for few triangles.
- **Water** (`shaders/water.ts`, `SEA` in `shaders/common.ts`): soft lines of lace on the
  sheltered shallows and breakers that rise in places, break there first and tear into tongues.
  Both are only a picture: the waves of the simulation, and with them every result, are the same.

**Toy scale**: the plot is 10.24 m of 4 cm cells, and everything the player handles (molds,
brushes, things, the crab) and the scenery around it is `TOY = 2` times life size in those
metres (`src/core/constants.ts`). A bucket tower is about 0.64 m wide (16 cells), so battlements
stay crisp and a castle fills the plot.

## 1. The world

- One square **plot** of sand, `N = 256` cells of `CELL = 0.04 m` (10.24 m). World space is
  metres, y up, **+z towards the sea**, +x along the shore. See `src/core/constants.ts`.
- The untouched beach is `beachProfile(beach, x, z)` (`src/core/beachProfile.ts`), defined for
  the whole world. The simulation starts from it; the renderer draws the beach around the plot
  with it. Edits fade out over `EDGE_FADE` cells at the plot's edge so the two always join.
- The berm (landward half) lies around +0.25..0.35 m; the foreshore slopes to about −0.5 m at
  the seaward edge. Low tide is `LOW_TIDE = −0.42`: the sea just laps at the plot's last rows.
  High tides reach +0.1 (tide 1) up to about +0.75.
- The camera normally looks from the land towards the sea, sun low over the water.

## 2. Sand

Fields per cell (see `SimFields`): `ground`, `bed` (hard floor, `DIG_DEPTH` below the untouched
beach), `moist` 0..1, `pack` 0..1, plus `base` (the untouched surface, for scoring).

- **Angle of repose** depends on moisture. Dry sand: about 33°, it runs and makes cones. Damp
  sand (moist about 0.35..0.75): holds up to about 78°, and packed damp sand nearly vertical
  (86°). Soaked sand (moist > 0.9): about 20°, it sags and flows. Slumping conserves volume and
  only runs where something changed.
- **Moisture**: sand under or next to water soaks quickly and wicks a little way up. It dries
  slowly towards a floor that depends on packing (patted and molded sand stays workable; a
  castle must not fall apart just because the player took their time). Sand dug near the water
  is wet, sand from the berm is dry: the bucket carries the average moisture of what was dug.
- **Groundwater**: holes dug below the sea level slowly fill with seeping water. Water standing
  on sand above the water table slowly drains away.
- **Erosion**: flowing water lifts soaked sand (less if packed) into `silt`, carries it and
  drops it where the flow slows. Waves undercut steep faces until lumps give way at once
  (`sim:collapse`).

## 3. Water and the sea

- Shallow-water flow on the same grid (virtual pipes or similar: stable, cheap, floods, drains,
  runs round obstacles, fills moats). Open to the sea at the seaward edge; at the sides the
  plot behaves as if the beach went on.
- The game drives the sea with `setSea({ level, rate, swell, period })` and `sendWave(power)`.
  A sent wave first appears as a `WaveFront` far out (`WAVE_RUNUP` metres beyond the plot),
  rolls in at a few m/s and enters the plot as a surge of water and momentum (`sim:wave`).
  The renderer draws the same fronts on the far ocean, the sound hears them coming.
- `foam` appears at wave fronts and fast shallow flow, travels with the water, and fades.

## 4. Tools

Brushes (`BrushKind`), all with a radius and strength, applied every frame while held:

| Tool | What it does |
|---|---|
| scoop | Digs sand into the bucket. |
| pour | Pours the bucket's sand out; dry sand makes cones, wet sand lumps. |
| pat | Packs and gently flattens: packed sand holds steeper and resists the sea. |
| smooth | Smooths bumps. |
| carve | A small sharp blade: precise removal with a crisp edge. Sand goes to the bucket. |
| level | Drags an area to the height where the stroke began. |
| trench | Digs a narrow deep channel along the stroke and throws the spoil up on both sides. |
| wall | Draws a packed damp wall along the stroke from the bucket's sand. |
| water | A watering can: wets sand (and leaves a little water). |
| drip | Dribbles wet sand: little blobs that stack into drip-castle spires. |
| rake | Combs parallel lines along the stroke. |
| finger | A thin groove, for writing and drawing. |
| sieve | Sifts the top layer fine and loose (a gentle smoothing); buried finds under it come up after about a second of sifting (`sim.unbury`). Comes with the first find. |

Other tools: **mold** (press a shape: needs enough sand in the bucket; molded sand is damp and
packed), **place** (put down a thing), **hand** (pick things up, collect treasures).

Molds (`MoldId`): bucket (round crenellated tower), square (square tower), spire (tall cone
roof), wallblock (a length of crenellated wall), keep (big square keep), dome, pyramid, stairs,
star, shell, fish, turtle; door and window press a dent; since 2.0 conch (a spiral tower), mesa
(a flat-topped butte on a terrace) and brick (a small clay brick to lay walls course by course).

The player's sand is counted in litres. Digging fills the bucket, building empties it.
Free build can switch to endless sand.

## 5. Things

Everything that isn't sand is a **thing** (`ThingKind`, `THINGS` in `src/core/catalog.ts`) with
a simulation class: stake (flags, lanterns, pinwheels, parasols: fall when the sand under them
goes), light (shells, treasures: rolled and carried off by water, buried by sand), float (paper
boats, bottles: ride on water), heavy (rocks, the chest: never move, water flows round them),
log (driftwood, planks: block water until they float), piece (arch, bridge: molded sand on
feet, crumbles back into sand).

## 6. Modes

**Rising tides** (the main mode). Low tide: build, and plant your flag. A slow tide clock runs
(about 5 minutes, shorter later), but the sea only comes early when the player **rings the
bell**; ringing early gives a bonus. Then the surge: the level rises, waves roll in (more and
bigger each tide), and the player may keep patching while it happens. The sea goes out, the
score is counted on the chalkboard (what still stands, how tall, flag dry, things kept, bell
bonus), treasures have washed up, and the next low tide begins with a stronger forecast. The
run ends when the flag falls. From tide 4 on, tides can be special: a rogue wave, a long tide,
a double surge, a storm.

**The first castle** (2.0). A new keeper's title shows "First castle" in place of Rising tides:
one tap starts a rising-tides run on the dunes whose first low tide is guided (`src/game/first.ts`).
Seven steps, each with the tool put in hand, a chalk circle on the sand where to do it and a slate
with the step and its progress: scoop wet sand by the water, pour a heap up the beach, pat it, press
a bucket tower on it, dig a moat round it, plant the flag, ring the bell. No clock and no forecast
board while it runs; the first tide is a gentle fixed one whose waves fill the moat. Then the run
goes on like any other. Done once (`profile.seen` "first.done"), or skipped by anyone who already
survived a tide.

**Tide of the day.** One beach and three fixed tides, the same for everyone that day (UTC). Coral
Cove and the Desert Delta join the beaches it can fall on from 23 December 2026.

**Challenges.** About 15 short hand-made rounds with one to three stars: keep the chest dry
with little sand, build 60 cm tall and keep it standing, fill a moat without flooding the keep,
bridge a channel, three towers through a storm. They teach tricks and give tools.

**Free build.** No sea unless invited ("let a tide in" with a strength). Pick a beach, change
the time of day, endless sand, six save slots, photo mode, share to the gallery.

**Visit.** Look around someone's shared castle in 3D on their beach, then remix it.

## 7. Beaches

| Beach | Look | Sand and sea |
|---|---|---|
| dunes (start) | Clean golden sand, a bright warm afternoon, turquoise sea; golden hour by the time-of-day slider. | Medium everything. |
| lagoon | White sand, shallow turquoise water, palm shadows. | Fine sand that holds less steeply; long gentle waves. |
| nordic | Grey sky, coarse dark sand and pebbles, cold heavy sea, wind. | Coarse sand holds well; fast hard waves, blowing sand. |
| moonlit | Night, silver light, blue glow where the water moves, lanterns. | Calm water, long tides. |
| volcanic | Black glittering sand, steam, a red evening sky. | Holds the steepest walls; tides come in two surges. |
| coral (2.0) | Pale pink sand flecked with coral, the clearest aqua water over a pink coral garden, palms, birdsong. | Fine sand that holds a little less; the gentlest sea: low, long, slow waves. Its coral bits, shells and urchins lie about for anyone to use there. |
| delta (2.0) | Red-orange clay under a hot sky, red cliffs, date palms and reeds, cicadas, a river. | Clay: packed clay dries further and the sun bakes it harder (`bake` in `sim/beaches.ts`), so it keeps its steep sides dry and holds against water better. A river comes in through the plot's left side (`riverAt` in `core/beachProfile.ts`, `riverL` in the sim) and runs over its own hard bed into the sea: dig it a channel and it fills a moat. Its reeds, cacti and pots lie about for anyone to use there. |

## 8. Progress

- **Milestones** give tools (and some molds), so progress teaches the game: start with scoop,
  pour, pat, the bucket mold and the flag; then smooth, trench, water, wall, carve, level,
  square mold, drip, rake, finger, arch, bridge.
- **Shells** are the currency: earned from tides, treasures, challenges and the tide of the
  day; spent in the hut's shop on molds, flags, decorations, crab shells, bigger buckets and
  beaches.
- Milestones are also Toki achievements; scores go to Toki's high-score lists.
- 2.0: Coral Cove (550 shells after the first tide) and the Desert Delta (1250 after three
  tides in a run); "Pink tide" and "Red river" (a tide survived on each) give the spiral tower and
  coral bits, the mesa and clay pots; "River keeper" (12 litres of river in a moat of your own)
  gives reeds; the clay brick is sold once the delta is owned. A gift added to a milestone later
  (the sieve) is handed to keepers who earned it before, when the game starts.

## 9. Treasures

56 treasures, eight per beach (common, uncommon, rare, one legendary), and 10 messages in
bottles. **Buried**: a few lie under the sand each round; a faint glint now and then, and the
crab sometimes scratches at the spot. Dig down to them. **Washed ashore**: every tide leaves a
few behind. Tap to pick up. They fill the hut's lost-and-found shelf, give shells, and each
found treasure can be placed on castles as decoration. Bottles hold short notes from the
lifeguard who kept the hut before.

## 10. The crab

A small hermit crab lives on the beach. It wanders the dry sand, flees uphill from water,
inspects new towers, scratches where treasure is buried, cheers when a tide is survived, wears
the shell the player picked, and leaves short chalk notes as hints. It never blocks play and
can be turned off.

## 11. Gallery (Toki creations)

Shared castles are stored by Toki. The game talks to Toki through `window.toki`:

```js
// All return Promises and reject with an Error whose .code is one of
// "not_in_toki" | "login" | "off" | "too_big" | "limit" | "name" | "gone" | "busy" | "error".
toki.share({ name, data, picture, remixOf })   // -> { id }
//   name: 1..40 characters. data: the game's own text, at most 100 000 characters.
//   picture: a data URL (image/jpeg or image/webp, at most 300 KB). remixOf: an id or null.
toki.creations({ list, after, limit })         // -> { items: [Creation], next }
//   list: "new" | "friends" | "mine". after: the `next` of the page before, or null. limit: 1..24.
//   Creation: { id, name, by, picture, remixOf, at, mine }  (picture: an address; at: ISO time)
toki.creation(id)                              // -> Creation plus { data }
toki.unshare(id)                               // -> true (own creations only)
toki.report(id)                                // Toki opens its report window; -> true if reported
toki.onCreation(fn)                            // fn(id) when the game was opened to show a creation
toki.onShare(fn)                               // fn("ready" | "login" | "off"), now and on change
toki.shareState                                // the same, null until Toki said
```

Outside Toki (and in tests) the gallery works from a local stand-in, and "picks" (castles that
come with the game, built by code) are always there.

Since 2.0 sharing is out in the open: on wide screens the title hangs the three newest shared
castles (the picks when there are none), the gallery opens on the newest inside Toki, a survived
tide worth showing (the first castle, every tide from the third) has a Share paddle on its
chalkboard, free build has a share knob, and visiting says what Remix does. Share buttons show only
when Toki says sharing is ready.

## 12. Interface: the painted lifeguard hut

Everything looks hand-painted on wood by someone who has run this hut for thirty summers.

- **Materials**: planks with visible grain and gaps, paint that has peeled and faded in the
  sun, rope, brass, chalkboard, canvas, enamel signs, life rings, cork.
- **Colours**: lifeguard red `#c8442f`, sun-bleached white `#f4ede0`, seafoam `#8fcfc0`, deep
  teal `#1f5d66`, rope tan `#c9a66b`, chalkboard `#2d3b38`, buoy orange `#f28c28`, sun yellow
  `#f6c445`. Never grey-on-white, never flat material-design cards.
- **Type**: stencil lettering for titles and signs, chalk for the forecast and scores,
  a friendly hand for notes. Fonts are bundled (`@fontsource/*`), never loaded from elsewhere.
- **Pieces**: signs that hang from hooks and swing when they arrive; the tool rack (tools on
  pegs); the bucket gauge; the tide clock as a life ring with a hand; the brass bell that
  swings when rung; the chalkboard forecast with warning flags (green, yellow, red); price tags
  on string; the lost-and-found shelf; stamps and stars burnt into wood.
- **Motion**: things have weight. Signs swing and settle, buttons press in like wooden paddles,
  chalk writes itself, nothing just fades in. Respect `prefers-reduced-motion`.
- **Touch**: targets at least 44 px, the tool rack reachable with one thumb, portrait and
  landscape both first-class, safe areas respected, nothing important under the thumb zone.

- **The title** (3.0): the modes are surfboards on two bamboo poles (`src/ui/surfboard.ts` draws
  them), under a sunset sign with hibiscus and palm leaves. **Challenges** are painted boards on
  the wall; a tap turns one over, and its back is as wide and as long as its text needs and stays
  on the screen. **Postcards** in the hut are photos of the beaches (`public/cards`).

**What the hand feels** (3.0): a mold lands with a dip of the camera, things put down drop in,
squash and settle, a tower that falls or a big wave shakes the picture a little and is felt in the
hand on a phone. The shake is off with `prefers-reduced-motion`, the vibration with its setting.
None of it changes what the sand, the sea or the points do.

## 13. Sound

Everything is made live with the Web Audio API: no audio files. Surf that follows the real
waves (hiss of the run-up, thump of the break, the drag back), wind, sand under the tools
(scrape, pat, pour, the "fwump" of a mold), crumbling, splashes, the brass bell, wood and rope
for the interface, a chime for treasure, the crab's clicks, far gulls, and a soft generative
music layer per beach that can be turned off. Coral Cove adds birdsong from the trees, the Desert
Delta the babble of its river and cicadas in the heat.

## 14. Saving

Progress is one JSON text in `localStorage` (`lowtide.save.v1`); saved castles are compact
texts in their own keys. Toki copies `localStorage` by itself (at most 1 MB in all), so keep it
small: six castle slots, each well under 80 KB.

## 15. Performance

Phones matter as much as desktops. The simulation is plain typed arrays on the CPU and must
stay within a few milliseconds per frame on a mid-range phone (work only where something
changed; rest when the water is still). The renderer has three quality levels and picks one by
itself. 60 fps on a mid phone at "low", everything on at "high".

- **The start** (2.0.2, `src/main.ts`): a splash in `index.html` (the title's painted sign, drawn
  with plain shapes and the stencil word as outlines, so it needs no download) shows at once; the hut's
  textures are painted and encoded in a worker (`src/ui/texworker.ts`) and the title's fonts
  fetched while the beach is built; `renderer.warmUp()` starts compiling the first picture's
  shaders before the interface is made. The title comes when its textures and fonts are in.
- **The pace** (`src/render/cadence.ts`): every frame in play (phones and tablets at most about 60
  a second; computers follow their screen); 30 on the title and while the beach lies still (water
  at rest, nobody touching it for a few seconds); 20 behind the pause board. The game runs every
  frame. A hidden tab draws nothing (the browser stops the frames) and the sound is suspended.
- **Battery saver** (settings, off by default): at most 30 pictures a second everywhere (20 behind
  the pause board), a pixel ratio of at most 1.5 and the lowest picture level, which the automatic
  steps leave alone (the player's own choice waits until it is turned off). Drawing only: the
  simulation, the tide of the day and shared castles are the same.
- **The plot's textures** follow the simulation piece by piece: drawn heights and normals only
  round the cells whose shape changed (`src/render/plotdata.ts`), and the drawn-height passes
  only over packed sand (`src/render/display.ts`).
- **Below high quality** (3.0) the sand and the sea look into their textures as rarely as possible:
  one look where high takes several, no pebbles where none lie, no fine ripples in the open sea,
  and no anisotropy. three.js does not pass a render target's texture settings on once it is made,
  so `detail.ts` sets those itself. Judge a change by the processor time a picture takes in the
  software renderer, old against new, not by frames a second.
- The shadow pass draws casters with the picture's lights and fog, so each material is one
  shader program, not two.

## 16. Texts

English and German for every text (`src/core/i18n.ts`). German uses „…“ and "ss" instead of
"ß", standard German (no dialect), informal "du". Short, warm, a little dry: the voice of the
hut. No exclamation-mark confetti.
