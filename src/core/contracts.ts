// The interfaces between Lowtide's modules. Each module (src/sim, src/render, src/render/props,
// src/render/fx, src/game, src/ui, src/audio) implements its part and only knows the others
// through this file, the event bus and src/core. src/main.ts puts them together.
//
// Units: metres, seconds, radians. Sand amounts between modules are m³ unless a name says litres.
import type * as THREE from "three";
import type { Bus } from "./bus";
import type { BeachId, BrushKind, CrabShellId, FlagId, MoldId, ThingKind, ToolId } from "./catalog";
import type { Lang } from "./i18n";

// =============================================================================================
// Simulation (src/sim): sand, water, the sea, and the things lying on the beach. No DOM, no three.
// =============================================================================================

/**
 * Live views of the simulation's grids (length CELLS = N columns × NZ rows, row-major: index j * N + i,
 * never reallocated). Rows 0..N-1 are the beach part, rows N..NZ-1 reach out under the sea.
 * Read-only for everyone but the sim.
 */
export interface SimFields {
  /** The untouched beach surface this plot started from (m). */
  base: Float32Array;
  /** The hard floor nobody digs through (m). */
  bed: Float32Array;
  /** Sand surface height (m): what the eye sees when there is no water. */
  ground: Float32Array;
  /** 0 bone dry .. about 0.5 damp (holds steep shapes) .. 1 soaked (flows). */
  moist: Float32Array;
  /** 0 loose .. 1 patted hard. */
  pack: Float32Array;
  /** Water depth above the ground (m). */
  water: Float32Array;
  /** Water velocity (m/s). */
  vx: Float32Array;
  vz: Float32Array;
  /** 0..1 foam on the water (and briefly on sand the water just left). */
  foam: Float32Array;
  /** 0..1 sand carried in the water (murky water). */
  silt: Float32Array;
}

/**
 * A wave on its way in. It travels towards -z from Z_MAX + WAVE_RUNUP; once it reaches
 * SeaState.edge (the seaward edge of the simulated water) the simulation's water takes over and
 * carries it onto the beach, which it reaches (z = HALF, the low-tide line) SeaState.toBeach
 * seconds later.
 */
export interface WaveFront {
  /** World z of the crest. */
  z: number;
  /** 0..1.5: how big. */
  power: number;
  /** Speed towards the shore (m/s, positive). */
  speed: number;
}

export interface SeaState {
  /** Still-water level right now (m). */
  level: number;
  /** The level it is moving to. */
  target: number;
  /** 0..1 background wave energy. */
  swell: number;
  /** Waves still outside the plot, for the far ocean and the sound of what is coming. */
  fronts: readonly WaveFront[];
  /**
   * World z where the simulated water ends and the open sea begins: HALF (the low-tide line)
   * until players move sand out under the sea, then further out, at most Z_MAX. Beyond it the
   * water fields hold still water at the sea level (the waves there are the fronts: draw them as
   * open sea up to here). It only ever moves out, between waves, until the beach is reset or loaded.
   */
  readonly edge?: number;
  /**
   * Seconds a wave takes from `edge` to the beach (z = HALF) at the sea level now (0 while the
   * edge is at HALF). A front that lands at the edge runs up the beach beside the plot this much later.
   * (edge and toBeach are always there from the sim; optional only so stand-ins in tests and dev
   * pages need not have them.)
   */
  readonly toBeach?: number;
}

/** What the game asks of the sea. Fields left out stay as they are. */
export interface SeaDrive {
  /** Still-water level to move to (m). LOW_TIDE is the resting level. */
  level?: number;
  /** How fast the level moves (m/s). */
  rate?: number;
  /** 0..1 background wave energy: small waves that arrive by themselves. */
  swell?: number;
  /** Seconds between those small waves. */
  period?: number;
}

/** One application of a brush. Called every frame while the player's finger is down. */
export interface BrushOp {
  kind: BrushKind;
  /** World position of the brush centre. */
  x: number;
  z: number;
  /** Brush radius (m). */
  radius: number;
  /** 0..1 how hard (the tool's own strength times the player's setting). */
  strength: number;
  /** Seconds this application covers; effects scale with it, so frame rate doesn't matter. */
  dt: number;
  /** Direction the stroke is moving in (unit vector, or 0, 0 while still). Trench, wall, rake and finger follow it. */
  dirX: number;
  dirZ: number;
  /** For brushes that add sand (pour, wall, drip): how much the player carries (m³) and how moist it is. Infinity for endless sand. */
  carried: number;
  carriedMoist: number;
  /** For "level": the height to level to (the ground height where the stroke began). */
  levelY?: number;
}

export interface BrushResult {
  /** Sand taken off the beach into the player's bucket (m³) and its average moisture. */
  taken: number;
  takenMoist: number;
  /** Sand put down from the bucket (m³). */
  placed: number;
}

export interface StampOp {
  mold: MoldId;
  x: number;
  z: number;
  /** Rotation around y. */
  rot: number;
  /** 0.6 .. 1.6 size. */
  scale: number;
  /** Sand available (m³); Infinity for endless sand. */
  carried: number;
}

export interface StampResult {
  ok: boolean;
  /** Sand used (m³); for "door" and "window", sand pushed out (negative means given back). */
  used: number;
  /** Why not: too little sand, too close to the plot's edge, under water. */
  reason?: "sand" | "edge" | "water";
}

/** A mold's shape for previews and icons: heights over a square, 0 outside the shape. */
export interface MoldShape {
  mold: MoldId;
  /** Side of the square (m) at scale 1. */
  size: number;
  /** Samples per side. */
  res: number;
  /** res*res heights (m) at scale 1; negative for molds that press a dent. */
  heights: Float32Array;
  /** Sand it takes at scale 1 (m³). */
  volume: number;
}

export type ThingState =
  | "ok"        // where it was put, or lying on the sand
  | "buried"    // under the sand, invisible (treasures waiting to be found)
  | "floating"  // carried by the water
  | "fallen"    // a stake or piece that came down (pieces: crumbling away)
  | "gone";     // washed out of the plot or crumbled completely; removed at the end of the step

export interface Thing {
  readonly id: number;
  readonly kind: ThingKind;
  /** Flag design, bottle note, colour variation. */
  readonly variant: number;
  x: number;
  y: number;
  z: number;
  /** Rotation around y. */
  rot: number;
  scale: number;
  /** 0 upright .. 1 flat on the ground, with the direction it leans. */
  tilt: number;
  tiltDir: number;
  state: ThingState;
  /** Pieces: 1 whole .. 0 crumbled. Others: 1. */
  integrity: number;
}

export interface ThingSpec {
  kind: ThingKind;
  variant?: number;
  x: number;
  z: number;
  rot?: number;
  scale?: number;
  /** Bury it this deep under the surface (m): it stays hidden until dug or washed out. */
  buried?: number;
}

export interface Metrics {
  /** Sand standing above the untouched beach (m³). */
  built: number;
  /** Sand missing below the untouched beach (m³). */
  dug: number;
  /** Highest point above the untouched beach under it (m), and where. */
  tallest: number;
  tallestX: number;
  tallestZ: number;
  /** Water standing in holes dug below the untouched beach, away from the sea (m³): moats and ponds. */
  moat: number;
  /** 0..1 of the plot under water right now. */
  flooded: number;
}

export interface LocalMetrics {
  /** Sand above the untouched beach within the circle (m³). */
  built: number;
  /** Highest point above the untouched beach within the circle (m). */
  tallest: number;
  /** Deepest water within the circle (m). */
  water: number;
}

export interface DirtyRect { i0: number; j0: number; i1: number; j1: number; }

export interface Sim {
  readonly fields: SimFields;
  readonly sea: SeaState;
  readonly things: readonly Thing[];
  readonly beach: BeachId;
  /** Seconds simulated since reset(). */
  readonly time: number;
  /** True while there is water moving on the plot (the renderer and the sound can rest otherwise). */
  readonly waterActive: boolean;

  /** A fresh, untouched beach at low tide. Clears things and history. */
  reset(beach: BeachId): void;
  /** Advance by dt real seconds (the sim uses its own fixed steps inside and never falls behind by more than a few). */
  step(dt: number): void;
  /** Run the sand and water forward quickly without events (after loading, or to let a preset settle). */
  settle(seconds: number): void;

  setSea(drive: SeaDrive): void;
  /** Send one wave now: it appears far out (a WaveFront) and rolls in. power 0..1.5. */
  sendWave(power: number): void;

  brush(op: BrushOp): BrushResult;
  /** A mold's footprint radius, height and sand need (m³) at a scale. */
  moldInfo(mold: MoldId, scale: number): { radius: number; height: number; volume: number };
  stamp(op: StampOp): StampResult;

  /** Everything between beginStroke and endStroke (brushes, stamps, things added or removed) is one undo step. */
  beginStroke(): void;
  endStroke(): void;
  undo(): boolean;
  redo(): boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  clearHistory(): void;

  addThing(spec: ThingSpec): number;
  removeThing(id: number): void;
  /** Bring a buried thing up to just under the surface, where it shows at the next step (the sieve). */
  unbury(id: number): void;
  moveThing(id: number, x: number, z: number, rot?: number): void;
  thing(id: number): Thing | undefined;

  /** Sand surface height at a world point (bilinear; the untouched beach outside the plot). */
  groundAt(x: number, z: number): number;
  /** Water depth at a world point. */
  waterAt(x: number, z: number): number;
  /** Where a ray first meets the sand (not the water), or null. */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): { x: number; y: number; z: number } | null;

  measure(): Metrics;
  measureAround(x: number, z: number, radius: number): LocalMetrics;

  /** The cells whose ground, moist or pack changed since the last call (null if none). Water fields change every step while waterActive. */
  takeDirty(): DirtyRect | null;

  /** The whole beach (sand and things) as compact bytes, and back. load() throws on bytes it can't read. */
  save(): Uint8Array;
  load(data: Uint8Array): void;
}

// =============================================================================================
// Renderer (src/render): the picture, the camera, and the pointer.
// =============================================================================================

export type Quality = "low" | "medium" | "high";

/** What follows the pointer over the sand. */
export interface CursorSpec {
  kind: "none" | "brush" | "mold" | "thing";
  /** Brush radius (m). */
  radius?: number;
  mold?: MoldId;
  thing?: ThingKind;
  variant?: number;
  rot?: number;
  scale?: number;
  /** False tints it red: can't be used here right now. */
  ok?: boolean;
}

/**
 * title: a slow drift around the beach behind the menu. play: the player's camera.
 * visit: looking at someone's castle (orbit only, no tools). photo: play without the cursor, free framing.
 */
export type CameraMode = "title" | "play" | "visit" | "photo";

/** Light and weather right now, kept up to date by the renderer for props and effects to read. */
export interface RenderEnv {
  /** Unit vector towards the sun (or moon). */
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  /** Light from the sky. */
  skyColor: THREE.Color;
  fogColor: THREE.Color;
  /** Colour of dry and of wet sand on this beach (linear), for things made of sand. */
  sandDry: THREE.Color;
  sandWet: THREE.Color;
  /** 0 day .. 1 night. */
  night: number;
  /** Wind direction and strength (m/s) in x and z. */
  windX: number;
  windZ: number;
  /** Seconds, for animation. */
  time: number;
  quality: Quality;
}

export interface RenderCtx {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  gl: THREE.WebGLRenderer;
  sim: Sim;
  bus: Bus;
  env: RenderEnv;
}

/** src/render/props: the models of every thing on the beach, and the hermit crab. */
export interface PropSystem {
  /** Everything it draws; the renderer adds it to the scene. */
  readonly group: THREE.Group;
  /** Follow sim.things (make, move, tilt, remove models), animate flags, lanterns, the crab. */
  update(dt: number): void;
  /** A new model of a thing, standing at the origin, y up, real size (for icons and anything else). */
  build(kind: ThingKind, variant: number): THREE.Object3D;
  /** A see-through model that shows where a thing would go; the caller moves it. */
  ghost(kind: ThingKind, variant: number): THREE.Object3D;
  /** The id of the thing a ray hits first (a generous hit area: fingers are big), or null. */
  pick(ray: THREE.Ray): number | null;
  setCrab(on: boolean, shell: CrabShellId): void;
  /** Where the crab is, for notes that point at it (null while hidden). */
  crabPosition(): { x: number; y: number; z: number } | null;
  dispose(): void;
}

/** src/render/fx: sand spray, pouring sand, dust, splashes, crumbling, sparkles. Listens to the bus by itself. */
export interface FxSystem {
  readonly group: THREE.Group;
  update(dt: number): void;
  dispose(): void;
}

export interface Renderer {
  readonly quality: Quality;
  setQuality(q: Quality | "auto"): void;
  /** Switch sand, sky, light and sea to a beach's look. */
  setBeach(beach: BeachId): void;
  /** 0 early morning .. 0.5 midday .. 1 last light; null for the beach's own light. */
  setTimeOfDay(t: number | null): void;
  setCameraMode(mode: CameraMode): void;
  /** Move the camera's centre of attention (smoothly). */
  focus(x: number, z: number, distance?: number): void;
  setCursor(cursor: CursorSpec): void;
  /** While false, the pointer does nothing on the canvas (a panel is open). */
  setInput(on: boolean): void;
  /** A short camera shake, 0..1. */
  shake(amount: number): void;
  /** Where a world point is on the screen (CSS pixels), for labels that float over things. */
  project(x: number, y: number, z: number): { x: number; y: number; visible: boolean };
  /**
   * Draw one frame. `idle`: frames are held back on purpose (see main.ts): their pace says nothing about the device.
   * `fps`: how many pictures a second the caller aims for (60 unless said): the pace is judged against it.
   */
  frame(dt: number, idle?: boolean, fps?: number): void;
  /**
   * Start compiling the shaders the first picture needs, so the GPU works on them while the page
   * gets ready. Resolves once they are ready (at once where the device can't tell).
   */
  warmUp?(): Promise<void>;
  resize(): void;
  /** A picture of the beach as it looks now, without cursor or interface. With frame, the camera looks at what is
   *  built and comes close enough for it to fill the picture (unless the player is already closer). */
  capture(width: number, height: number, type?: "image/jpeg" | "image/webp", quality?: number, frame?: boolean): Promise<Blob>;
  /** Small pictures of a thing or a mold for the interface (data URLs, cached). */
  thingIcon(kind: ThingKind, variant?: number, size?: number): Promise<string>;
  moldIcon(mold: MoldId, size?: number): Promise<string>;
  setCrab(on: boolean, shell: CrabShellId): void;
  /** Battery saver (Settings.saver): the lowest level and a pixel ratio of at most 1.5 while on; `setQuality` is kept for later. */
  setSaver?(on: boolean): void;
  dispose(): void;
}

// =============================================================================================
// Game (src/game): modes, rules, progress, saving, Toki. No DOM beyond storage, no three.
// =============================================================================================

export type Mode = "tide" | "daily" | "challenge" | "free" | "visit";
/**
 * build: low tide, the player builds. surge: the sea comes in. ebb: it goes out again.
 * result: the tide's score is on show. over: the run has ended. idle: no round (title, free build, visiting).
 */
export type Phase = "idle" | "build" | "surge" | "ebb" | "result" | "over";

export interface Forecast {
  /** 0..1 how high the water will come. */
  height: number;
  /** 0..1 how rough. */
  chop: number;
  /** How many big waves. */
  waves: number;
  /** Something unusual about this tide. */
  special: null | "rogue" | "long" | "double" | "storm";
}

export interface ScoreLine {
  /** Text key ("score.<what>"). */
  key: string;
  vars?: Record<string, string | number>;
  points: number;
}

export interface TideResult {
  tide: number;
  lines: ScoreLine[];
  points: number;
  /** The run's score after this tide. */
  total: number;
  shells: number;
  /** False: the flag fell, the run is over. */
  survived: boolean;
  /** 0..1 of the castle the sea took. */
  lost: number;
  /** The guided first castle's tide. */
  first?: boolean;
}

export interface RunSummary {
  mode: Mode;
  beach: BeachId;
  /** Tides survived. */
  tides: number;
  score: number;
  shells: number;
  /** Tallest point that ever survived a tide (cm). */
  tallest: number;
  /** A new personal best. */
  best: boolean;
  /** Stars (challenges only). */
  stars: number;
}

export interface TideState {
  number: number;
  /** Seconds left before the sea comes by itself, and what the clock started at. */
  clock: number;
  clockTotal: number;
  forecast: Forecast;
  /** 0..1 through the surge and ebb. */
  progress: number;
  /** The run's score so far. */
  score: number;
  flagPlaced: boolean;
  last: TideResult | null;
}

export interface GoalState {
  /** Text key ("goal.<kind>") and its numbers. */
  key: string;
  vars?: Record<string, string | number>;
  /** 0..1. */
  progress: number;
  done: boolean;
  /** Goals that only count once the tide has been (shown as "after the tide"). */
  afterTide: boolean;
}

export interface ChallengeState {
  id: string;
  goals: GoalState[];
  /** Stars earned this attempt so far. */
  stars: number;
  /** Text key of what the next star needs, or null. */
  nextStar: { key: string; vars?: Record<string, string | number> } | null;
}

export interface Settings {
  /** null: follow the browser. */
  lang: Lang | null;
  quality: Quality | "auto";
  /** 0..1. */
  sound: number;
  music: number;
  crab: boolean;
  /** Short vibrations on phones. */
  haptics: boolean;
  /** Tool rack on the left side. */
  leftHanded: boolean;
  /**
   * Battery saver: at most 30 pictures a second, a pixel ratio of at most 1.5 and the lowest
   * picture level, which the automatic steps leave alone. Drawing only: the game is the same.
   */
  saver: boolean;
}

/** Everything that is saved about the player. */
export interface Profile {
  shells: number;
  /** Item ids the player has (see Item.id). */
  owned: string[];
  /** Milestone id to progress (count towards its target). */
  milestones: Record<string, number>;
  /** Milestones whose reward was given. */
  milestonesDone: string[];
  /** Challenge id to best stars. */
  stars: Record<string, number>;
  /** Treasure kind to how many were found. */
  treasures: Partial<Record<ThingKind, number>>;
  /** Numbers of the bottle messages found. */
  bottles: number[];
  best: { score: number; tides: number; tallest: number };
  flag: FlagId;
  crabShell: CrabShellId;
  settings: Settings;
  /** Totals for milestones and the stats card. */
  stats: Record<string, number>;
  /** Hints already shown. */
  seen: string[];
}

export type ItemCategory = "tool" | "mold" | "thing" | "flag" | "beach" | "crabshell" | "upgrade";

/**
 * Something the player can have. id is "<category>:<ref>", e.g. "tool:trench", "mold:star",
 * "thing:lantern", "flag:skull", "beach:lagoon", "crabshell:crown", "upgrade:bucket2".
 * Names and descriptions are texts: "<category>.<ref>.name" and "<category>.<ref>.desc"
 * (e.g. "tool.trench.name"); treasures use "thing.<kind>.name" / ".desc" too.
 */
export interface Item {
  id: string;
  category: ItemCategory;
  ref: string;
  /** Shells it costs in the shop; null when it can't be bought (it comes with a milestone). */
  price: number | null;
  /** The milestone that gives it, or that must be done before the shop sells it; null for none. */
  milestone: string | null;
  owned: boolean;
  /** Can be bought right now (for sale, milestone done, enough shells is NOT part of this). */
  forSale: boolean;
}

/** Texts: "milestone.<id>.name" and "milestone.<id>.desc". */
export interface MilestoneInfo {
  id: string;
  progress: number;
  target: number;
  done: boolean;
  /** Item ids and shells it gives. */
  gives: string[];
  shells: number;
}

/** Texts: "challenge.<id>.name" and "challenge.<id>.desc". */
export interface ChallengeInfo {
  id: string;
  /** 1-based place in the list. */
  number: number;
  beach: BeachId;
  /** Best stars so far (0..3). */
  stars: number;
  /** Playable: the one before it has at least one star. */
  open: boolean;
  /** Item ids given for the first star. */
  gives: string[];
}

/** Texts: "beach.<id>.name" and "beach.<id>.desc". */
export interface BeachInfo {
  id: BeachId;
  owned: boolean;
  price: number | null;
  /** Treasures found here and how many there are. */
  found: number;
  treasures: number;
  best: number;
}

export interface TreasureInfo {
  kind: ThingKind;
  beach: BeachId;
  rarity: "common" | "uncommon" | "rare" | "legendary";
  /** How many the player has found (0: still a silhouette on the shelf). */
  found: number;
}

/** Text: "bottle.<n>.text"; title "bottle.<n>.title". */
export interface BottleInfo { n: number; found: boolean; }

export interface SlotInfo {
  n: number;
  /** null: empty. */
  name: string | null;
  beach: BeachId | null;
  /** When it was saved (ms). */
  at: number;
  /** A small picture (data URL) or "". */
  picture: string;
}

export interface DailyInfo {
  /** "2026-12-08" (UTC). */
  date: string;
  beach: BeachId;
  forecast: Forecast;
  /** The player's best today, or null. */
  best: number | null;
}

/** A castle someone shared. */
export interface Creation {
  id: string;
  name: string;
  /** Who made it (their Toki name). */
  by: string;
  /** Address of its picture. */
  picture: string;
  /** The creation it was remixed from, or null. */
  remixOf: string | null;
  /** ISO time. */
  at: string;
  mine: boolean;
  beach?: BeachId;
}

/** new: newest first. friends: by the player's Toki friends. mine: the player's own. picks: the castles that come with the game. */
export type GalleryList = "new" | "friends" | "mine" | "picks";
export interface GalleryPage { items: Creation[]; next: string | null; }
/** ready: can share. login: must log in on Toki first. off: not inside Toki (browsing the picks still works). */
export type GalleryState = "ready" | "login" | "off";
/** Why sharing failed; the interface shows "gallery.error.<code>". */
export type GalleryError = "login" | "off" | "too_big" | "limit" | "name" | "busy" | "error";

/** The guided first castle (see src/game/first.ts): its steps, and where on the beach the current one is done. */
export interface GuideState {
  /** Index of the current step (steps.length once all are done). */
  step: number;
  /** Text key ("first.<step>") per step. */
  steps: { key: string; done: boolean; progress: number }[];
  /** Where to do it: a circle on the sand (y: the sand's height there), or a ring between r0 and r. */
  target: { x: number; y: number; z: number; r: number; r0?: number } | null;
  /** The tool it asks for (its peg is hinted), or null. */
  tool: ToolId | null;
}

export interface GameState {
  screen: "title" | "play";
  mode: Mode | null;
  phase: Phase;
  paused: boolean;
  beach: BeachId;

  tool: ToolId;
  mold: MoldId;
  thing: ThingKind;
  thingVariant: number;
  /** 0..1 brush size setting. */
  brushSize: number;
  /** 0.6..1.6. */
  moldScale: number;
  /** Rotation for molds and things. */
  rot: number;

  /** The player's sand, in litres. */
  bucket: { litres: number; capacity: number; moist: number; endless: boolean };
  /** How many of each thing can still be put down right now (missing: none). */
  stock: Partial<Record<ThingKind, number>>;
  /** The tools and molds usable in this round (a challenge may allow only some). */
  tools: ToolId[];
  molds: MoldId[];

  tide: TideState | null;
  challenge: ChallengeState | null;
  /** Free build only. */
  free: { timeOfDay: number | null; endlessSand: boolean; slot: number | null; remixOf: string | null } | null;
  /** While looking at someone's castle. */
  visit: Creation | null;
  /** After a run: what to show on the end card. */
  summary: RunSummary | null;

  canUndo: boolean;
  canRedo: boolean;
  gallery: GalleryState;
  /** What the crab wants to say (text key), or null. */
  note: { key: string; vars?: Record<string, string | number> } | null;
  /** The guided first castle while it runs, or null. */
  guide: GuideState | null;
  profile: Profile;
}

export interface Actions {
  toTitle(): void;
  /** The guided first castle: one tap from the title onto the dunes, step by step to the first tide. */
  startFirst(): void;
  startTide(beach: BeachId): void;
  startDaily(): void;
  startChallenge(id: string): void;
  /** slot: continue a saved castle. */
  startFree(beach: BeachId, slot?: number): void;
  /** Start the same round again. */
  retry(): void;
  /** Bring the sea in now. */
  ringBell(): void;
  /** After a result: on to the next low tide. */
  nextTide(): void;
  /** End the run now and see the summary. */
  endRun(): void;
  pause(on: boolean): void;

  setTool(tool: ToolId): void;
  setMold(mold: MoldId): void;
  setThing(kind: ThingKind, variant?: number): void;
  setBrushSize(size: number): void;
  setMoldScale(scale: number): void;
  rotate(by: number): void;
  undo(): void;
  redo(): void;

  /** False when it can't be bought (too few shells, not for sale). */
  buy(itemId: string): boolean;
  setFlag(flag: FlagId): void;
  setCrabShell(shell: CrabShellId): void;
  setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void;
  dismissNote(): void;
  resetProgress(): void;

  // Free build.
  setTimeOfDay(t: number | null): void;
  setEndlessSand(on: boolean): void;
  /** Let a tide in, 0..1 strong. */
  inviteTide(strength: number): void;
  clearBeach(): void;
  saveSlot(n: number, name: string): Promise<void>;
  deleteSlot(n: number): void;

  // Gallery. These reject with an Error whose code is a GalleryError.
  listCreations(list: GalleryList, cursor?: string | null): Promise<GalleryPage>;
  /** Open a castle to look at (mode "visit"). */
  visit(creation: Creation): Promise<void>;
  /** Start a free build from a copy of the castle being visited. */
  remix(): Promise<void>;
  /** Share the castle on the beach now (free build, or after a run) under a name. */
  share(name: string): Promise<Creation>;
  unshare(id: string): Promise<void>;
  /** Ask Toki to open its report window for a castle. */
  report(id: string): Promise<void>;
}

export interface Game {
  readonly state: GameState;
  readonly act: Actions;
  /** Called after the state changed, at most once per frame. */
  subscribe(fn: () => void): () => void;
  /** Once per frame: runs the round and steps the simulation. */
  update(dt: number): void;

  items(): Item[];
  milestones(): MilestoneInfo[];
  challenges(): ChallengeInfo[];
  beaches(): BeachInfo[];
  treasures(): TreasureInfo[];
  bottles(): BottleInfo[];
  slots(): SlotInfo[];
  daily(): DailyInfo;
}

/** What the game needs from the renderer (the renderer implements all of it). */
export type GameRenderer = Pick<Renderer, "setBeach" | "setTimeOfDay" | "setCameraMode" | "focus" | "setCursor" | "shake" | "capture" | "setCrab" | "setQuality" | "setSaver">;

// =============================================================================================
// Interface (src/ui) and sound (src/audio)
// =============================================================================================

export interface Ui {
  /** Once per frame, for anything that follows the world (floating labels). */
  update(dt: number): void;
}

export interface AudioEngine {
  /** Call on the first tap or key: browsers only allow sound after one. */
  unlock(): void;
  /** 0..1 each. */
  setVolumes(sound: number, music: number): void;
  setBeach(beach: BeachId): void;
  /** Once per frame: follows the sea and the water on the plot. */
  update(dt: number): void;
  /** Quiet while the page is hidden or the game is paused. */
  suspend(on: boolean): void;
}

// =============================================================================================
// Events on the bus
// =============================================================================================

export interface Events {
  // ---- from the simulation ----
  /** A lump of sand gave way at once. volume in m³. */
  "sim:collapse": { x: number; z: number; volume: number };
  /** Water hit something steep. power 0..1. */
  "sim:splash": { x: number; z: number; power: number };
  /** A wave arrived at the plot's seaward edge. */
  "sim:wave": { power: number };
  /** Something happened to a thing. */
  "sim:thing": { id: number; kind: ThingKind; what: "fell" | "floated" | "stranded" | "crumbled" | "unearthed" | "buried" | "lost"; x: number; z: number };

  // ---- from the renderer's pointer handling (only while a tool gesture, never during camera moves) ----
  /** Finger or mouse went down on the sand. thing: the thing under it, if any. */
  "input:down": { x: number; y: number; z: number; thing: number | null };
  /** It moved while down. speed in m/s over the sand. */
  "input:move": { x: number; y: number; z: number; dirX: number; dirZ: number; speed: number };
  "input:up": {};
  /** Down and up again without moving. */
  "input:tap": { x: number; y: number; z: number; thing: number | null };
  /** Where a mouse hovers over the sand (null when it leaves). Touch never hovers. */
  "input:hover": { x: number; y: number; z: number } | null;

  // ---- from the game ----
  "game:screen": { screen: "title" | "play"; mode: Mode | null; beach: BeachId };
  "game:phase": { phase: Phase; tide: number };
  "game:bell": {};
  /** Every frame a brush is working. amount 0..1: how much sand it moved this frame (0: nothing to do there). */
  "game:stroke": { kind: BrushKind; x: number; y: number; z: number; radius: number; amount: number; moist: number; speed: number };
  "game:strokeEnd": {};
  "game:stamp": { mold: MoldId; x: number; y: number; z: number; radius: number; ok: boolean };
  "game:place": { kind: ThingKind; id: number; x: number; y: number; z: number };
  "game:take": { kind: ThingKind; x: number; y: number; z: number };
  /** A treasure or bottle was picked up. first: never found before. */
  "game:found": { kind: ThingKind; variant: number; x: number; y: number; z: number; first: boolean; shells: number };
  "game:shells": { delta: number; total: number };
  "game:unlock": { items: string[]; milestone: string | null };
  "game:result": TideResult;
  "game:over": RunSummary;
  "game:goal": { index: number; done: boolean };
  /** The crab should do something. */
  "game:crab": { mood?: "cheer" | "scared" | "curious" | "dig"; x?: number; z?: number };
  "game:denied": { why: "sand" | "edge" | "water" | "stock" | "locked" | "phase" };
  "game:settings": Settings;

  // ---- from the interface ----
  /** For the sound of wood, rope and chalk. */
  "ui:sound": { kind: "tap" | "open" | "close" | "tab" | "buy" | "deny" | "star" | "chalk" | "sign" };
}
