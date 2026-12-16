# Lowtide

A 3D sandcastle game for the browser, made for [Toki](https://playtoki.app). Build at low tide, then the sea comes in.

- `docs/DESIGN.md`: what the game is and how its parts behave.
- `src/core`: the shared ids, constants and the interfaces between the modules.
- `src/sim` (sand, water, sea), `src/render` (picture, camera, pointer), `src/game` (modes, progress, Toki), `src/ui` (the lifeguard hut), `src/audio` (sound made live).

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
