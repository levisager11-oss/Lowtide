# Lowtide

A 3D sandcastle game for the browser, made for [Toki](https://playtoki.app). Build at low tide, then the sea comes in.

- `docs/DESIGN.md`: what the game is and how its parts behave.
- `src/core`: the shared ids, constants and the interfaces between the modules.
- `src/sim` (sand, water, sea), `src/render` (picture, camera, pointer), `src/game` (modes, progress, Toki), `src/ui` (the lifeguard hut), `src/audio` (sound made live).

## What's in it

- **Your first castle**: a guided first low tide for new keepers, one tap from the title (`src/game/first.ts`; its slate and the circle on the sand in `src/ui/hud.ts`).
- **Rising tides** on seven beaches: the dunes, the lagoon, the nordic shore, moonlit bay, the volcanic beach, and since 2.0 **Coral Cove** (pink sand, the gentlest sea) and the **Desert Delta** (clay the sun bakes hard, a river across the beach: `riverAt` in `src/core/beachProfile.ts`, the inflow in `src/sim/water.ts`, its water outside the plot in `src/render/river.ts`).
- **Challenges**, the **tide of the day**, **free build** with six slots, the **gallery** (Toki creations: share, browse, visit, remix, report, take down).
- 56 treasures and 10 bottles, the sieve that brings buried finds up, molds from the bucket to the spiral tower, mesa and clay brick.

## Toki

`toki.json` lists the achievements (one per milestone in `src/game/progress.ts`, 30 of 30 used) and the lists: the main list (best run), `tides`, `tallest`, `daily` (a day list), and since 2.0 `coral` and `delta` (best run on each new beach).

Stats moments (`toki.event`, `TOKI_EVENTS` in `src/game/progress.ts`), each counted once per player and day:

| Name | When |
|---|---|
| `guide_start` | The first castle was started from the title. |
| `guide_scoop`, `guide_pour`, `guide_pat` | Its first three steps done: wet sand scooped, a heap poured, the heap patted. |
| `first_castle` | The first tower pressed (in the first castle or anywhere). |
| `guide_moat`, `guide_flag`, `guide_bell` | The moat dug round it, the flag planted, the bell rung. |
| `tide_1`, `tide_3`, `tide_5` | A tide survived with that number in a run. |
| `run_over` | A run ended. |
| `daily_played` | The tide of the day was started (once a day). |
| `challenge_done` | A challenge finished with at least one star. |
| `free_build` | Free build was opened. |
| `shared`, `visited`, `remixed` | A castle was shared; someone's castle was visited; one was remixed. |
| `treasure_found` | A treasure was picked up. |
| `new_beach` | A run, a free build or the tide of the day started on Coral Cove or the Desert Delta. |

## Pictures

`dev/pictures.mjs` takes the cover, Toki's screenshots and the pictures of the hut's own castles from the running game. The castle on the cover is `dev/cover-castle.ts`. Run it again when the look changes (the beaches' postcards are `public/cards`, 720x405).

```bash
npx vite --port 5240
```

```bash
node dev/pictures.mjs http://127.0.0.1:5240/ public
```

## Recording mode

`?record=1&scene=<0-4>&seed=<number>` is for [toki-clips](https://github.com/levisager11-oss/toki-clips), which films the daily promo videos: one scene plays by itself with no interface, the same way for the same seed (`src/record.ts`). Players never load that code.

```bash
npm install
```

```bash
npm run dev
```

```bash
npm test
```
