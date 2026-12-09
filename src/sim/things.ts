// Things on the beach, each behaving by its class (see ThingClass in catalog.ts):
//   stake  planted; falls when the sand under it goes or deep fast water pulls at it, then lies like a light thing
//   light  lies on the sand; rolled and carried off by flowing water; buried by sand poured over it
//   float  like light, but rides on the water surface once the water is deep enough
//   heavy  never moves; water and sand go round it
//   log    blocks like heavy until the water around it is deep, then floats away
//   piece  molded sand on two feet; crumbles back into sand when a foot loses its ground or the water wears it
import { CELL, HALF, N, NZ, Z_MAX, Z_MIN, colOf, rowOf, cellX, cellZ, clamp } from "../core/constants";
import { THINGS, type ThingClass, type ThingDef, type ThingKind } from "../core/catalog";
import type { Thing, ThingSpec, ThingState } from "../core/contracts";
import type { World } from "./world";
import { groundAtW, sampleField } from "./queries";
import { rebuildWaterSolid } from "./water";

export class SimThing implements Thing {
  readonly id: number;
  readonly kind: ThingKind;
  readonly variant: number;
  x = 0; y = 0; z = 0;
  rot = 0; scale = 1;
  tilt = 0; tiltDir = 0;
  state: ThingState = "ok";
  integrity = 1;
  // ---- Internal ----
  readonly cls: ThingClass;
  /** Velocity while carried by water (m/s). */
  vx = 0; vz = 0;
  /** Ground height where a stake was planted, or a piece's feet stood. */
  plantY = 0;
  footA = 0;
  footB = 0;
  /** Seconds the thing has been barely moving (to notice it has been stranded). */
  still = 0;
  /** Whether it stands in the solid mask right now. */
  blocking = false;

  constructor(id: number, kind: ThingKind, variant: number) {
    this.id = id;
    this.kind = kind;
    this.variant = variant;
    this.cls = (THINGS[kind] as ThingDef).cls;
  }

  get def(): ThingDef { return THINGS[this.kind] as ThingDef; }
}

export function cloneThing(t: SimThing): SimThing {
  const c = new SimThing(t.id, t.kind, t.variant);
  c.x = t.x; c.y = t.y; c.z = t.z; c.rot = t.rot; c.scale = t.scale; c.tilt = t.tilt; c.tiltDir = t.tiltDir;
  c.state = t.state; c.integrity = t.integrity; c.vx = t.vx; c.vz = t.vz; c.plantY = t.plantY;
  c.footA = t.footA; c.footB = t.footB; c.still = t.still; c.blocking = t.blocking;
  return c;
}

/** Sand in a piece (m³) at scale 1; returned to the beach when it crumbles. */
export function pieceVolume(kind: ThingKind, scale: number): number {
  const base = kind === "arch" ? 0.128 : kind === "bridge" ? 0.16 : (THINGS[kind] as ThingDef).radius * (THINGS[kind] as ThingDef).height * 0.08;
  return base * scale * scale * scale;
}

export function isThingKind(kind: unknown): kind is ThingKind {
  return typeof kind === "string" && Object.prototype.hasOwnProperty.call(THINGS, kind);
}

export function addThing(W: World, spec: ThingSpec): number {
  if (!spec || !isThingKind(spec.kind)) return -1;
  const x = clamp(Number.isFinite(spec.x) ? spec.x : 0, -HALF + 0.01, HALF - 0.01);
  const z = clamp(Number.isFinite(spec.z) ? spec.z : 0, Z_MIN + 0.01, Z_MAX - 0.01);
  W.history.thingsChanging();
  const t = new SimThing(W.nextThingId++, spec.kind, Math.max(0, Math.floor(spec.variant ?? 0)) || 0);
  t.x = x; t.z = z;
  t.rot = Number.isFinite(spec.rot) ? spec.rot! : 0;
  t.scale = clamp(Number.isFinite(spec.scale) ? spec.scale! : 1, 0.2, 4);
  const g = groundAtW(W, x, z);
  const depth = Number.isFinite(spec.buried) ? Math.max(0, spec.buried!) : 0;
  if (depth > 0) {
    t.y = g - depth;
    t.state = "buried";
  } else {
    t.y = g;
  }
  plant(W, t);
  W.things.push(t);
  W.solidDirty = true;
  return t.id;
}

/** Record where a thing stands now (stakes remember the ground they're in, pieces their feet). */
function plant(W: World, t: SimThing): void {
  t.plantY = t.y;
  if (t.cls === "piece") {
    const f = feet(t), ax = f[0], az = f[1], bx = f[2], bz = f[3];
    t.footA = groundAtW(W, ax, az);
    t.footB = groundAtW(W, bx, bz);
  }
}

/** World positions of a piece's two feet. */
const footXZ = new Float64Array(4);
function feet(t: SimThing): Float64Array {
  const r = t.def.radius * t.scale * 0.78;
  // Rotation about y turns local +x to (cos rot, -sin rot).
  const dx = Math.cos(t.rot) * r, dz = -Math.sin(t.rot) * r;
  footXZ[0] = t.x - dx; footXZ[1] = t.z - dz; footXZ[2] = t.x + dx; footXZ[3] = t.z + dz;
  return footXZ;
}

export function removeThing(W: World, id: number): void {
  const at = W.things.findIndex((t) => t.id === id);
  if (at < 0) return;
  W.history.thingsChanging();
  W.things.splice(at, 1);
  W.solidDirty = true;
}

export function moveThing(W: World, id: number, x: number, z: number, rot?: number): void {
  const t = W.things.find((q) => q.id === id);
  if (!t || !Number.isFinite(x) || !Number.isFinite(z)) return;
  W.history.thingsChanging();
  t.x = clamp(x, -HALF + 0.01, HALF - 0.01);
  t.z = clamp(z, Z_MIN + 0.01, Z_MAX - 0.01);
  if (rot !== undefined && Number.isFinite(rot)) t.rot = rot;
  t.y = groundAtW(W, t.x, t.z);
  t.state = "ok";
  t.tilt = 0;
  t.vx = t.vz = 0;
  t.still = 0;
  t.integrity = t.cls === "piece" ? t.integrity : 1;
  plant(W, t);
  W.solidDirty = true;
}

/** Rebuild the solid mask from the heavy things and the logs lying on the sand. */
export function rebuildSolid(W: World): void {
  W.solidDirty = false;
  const solid = W.solid;
  let any = false;
  for (let k = 0; k < solid.length; k++) if (solid[k]) { solid[k] = 0; any = true; }
  for (const t of W.things) {
    t.blocking = (t.cls === "heavy" || t.cls === "log") && t.state === "ok";
    if (!t.blocking) continue;
    const def = t.def;
    const ci = colOf(t.x), cj = rowOf(t.z);
    if (t.cls === "log") {
      // A log is long: a line of cells along its length.
      const len = def.radius * t.scale * 0.9, wid = Math.max(CELL * 0.75, def.height * t.scale * 0.45);
      const ax = Math.cos(t.rot), az = -Math.sin(t.rot);
      const reach = Math.ceil((len + wid) / CELL);
      for (let dj = -reach; dj <= reach; dj++) {
        for (let di = -reach; di <= reach; di++) {
          const i = Math.floor(ci) + di, j = Math.floor(cj) + dj;
          if (i < 1 || j < 1 || i > N - 2 || j > NZ - 2) continue;
          const px = cellX(i) - t.x, pz = cellZ(j) - t.z;
          const along = px * ax + pz * az, across = -px * az + pz * ax;
          if (Math.abs(along) <= len && Math.abs(across) <= wid) { solid[j * N + i] = 1; any = true; }
        }
      }
    } else {
      const r = Math.max(CELL * 0.6, def.radius * t.scale * 0.8);
      const reach = Math.ceil(r / CELL);
      for (let dj = -reach; dj <= reach; dj++) {
        for (let di = -reach; di <= reach; di++) {
          const i = Math.floor(ci) + di, j = Math.floor(cj) + dj;
          if (i < 1 || j < 1 || i > N - 2 || j > NZ - 2) continue;
          const px = cellX(i) - t.x, pz = cellZ(j) - t.z;
          if (px * px + pz * pz <= r * r) { solid[j * N + i] = 1; any = true; }
        }
      }
    }
  }
  // Water can't stand inside a rock.
  if (any) for (let k = 0; k < solid.length; k++) if (solid[k] && W.water[k] > 0) W.addWater(k, -W.water[k]);
  rebuildWaterSolid(W);
  W.wakeWater();
}

type ThingEvent = "fell" | "floated" | "stranded" | "crumbled" | "unearthed" | "buried" | "lost";

function tell(W: World, t: SimThing, what: ThingEvent): void {
  W.emit("sim:thing", { id: t.id, kind: t.kind, what, x: t.x, z: t.z });
}

/** Advance every thing by dt. Things that are gone are removed at the end. */
export function thingsStep(W: World, dt: number): void {
  const list = W.things;
  if (list.length === 0) return;
  let solidChange = false;
  for (const t of list) {
    if (t.state === "gone") continue;
    const before = t.blocking;
    switch (t.cls) {
      case "stake": stake(W, t, dt); break;
      case "light": loose(W, t, dt, false); break;
      case "float": loose(W, t, dt, true); break;
      case "heavy": heavy(W, t, dt); break;
      case "log": log(W, t, dt); break;
      case "piece": piece(W, t, dt); break;
    }
    if ((t.state as ThingState) !== "gone" && (Math.abs(t.x) > HALF || t.z < Z_MIN || t.z > Z_MAX)) {
      t.state = "gone";
      tell(W, t, "lost");
    }
    const blockingNow = (t.cls === "heavy" || t.cls === "log") && t.state === "ok";
    if (blockingNow !== before) solidChange = true;
  }
  let removed = false;
  for (let n = list.length - 1; n >= 0; n--) {
    if (list[n].state === "gone") { if (list[n].blocking) solidChange = true; list.splice(n, 1); removed = true; }
  }
  if (solidChange || (removed && W.solidDirty)) W.solidDirty = true;
}

/** Ground, water depth and flow at a thing. */
interface Here { g: number; h: number; ux: number; uz: number; sp: number; }
const here: Here = { g: 0, h: 0, ux: 0, uz: 0, sp: 0 };
function look(W: World, x: number, z: number): Here {
  here.g = groundAtW(W, x, z);
  here.h = sampleField(W, W.water, x, z);
  here.ux = sampleField(W, W.vx, x, z);
  here.uz = sampleField(W, W.vz, x, z);
  here.sp = Math.hypot(here.ux, here.uz);
  return here;
}

/** Buried things wait for the sand above them to go; things on the sand can be covered. */
function burial(W: World, t: SimThing, g: number): boolean {
  const ht = t.def.height * t.scale;
  if (t.state === "buried") {
    // Dug down to within a few centimetres of its base (or half its height, for small things).
    if (g <= t.y + Math.min(ht * 0.45, 0.06)) {
      t.state = "ok";
      t.y = Math.min(t.y, g);
      tell(W, t, "unearthed");
    }
    return true;
  }
  if ((t.state === "ok" || t.state === "fallen") && g > t.y + Math.max(0.024, ht * 0.65)) {
    t.state = "buried";
    t.vx = t.vz = 0;
    tell(W, t, "buried");
    return true;
  }
  return false;
}

/** Sand lost from round a stake's foot before it falls (m), and the h·u² of water that knocks it over. */
const STAKE_LOST = 0.12;
const STAKE_PULL = 0.06;

function stake(W: World, t: SimThing, dt: number): void {
  if (t.state === "fallen" || t.state === "floating") { loose(W, t, dt, false); fallTilt(t, dt); return; }
  const at = look(W, t.x, t.z);
  if (burial(W, t, at.g)) return;
  // Sand going from under it makes it lean, then fall; so does deep fast water.
  const lost = t.plantY - at.g;
  const pull = at.h * at.sp * at.sp;
  // Toy scale: stakes are planted about 12 cm deep and stand twice as tall as life size.
  t.tilt = clamp(lost / STAKE_LOST, 0, 1) * 0.25;
  if (lost > STAKE_LOST || pull > STAKE_PULL) {
    t.state = "fallen";
    const dir = at.sp > 0.2 ? Math.atan2(at.uz, at.ux) : downhill(W, t.x, t.z);
    t.tiltDir = dir;
    t.y = at.g;
    tell(W, t, "fell");
    return;
  }
  // A thing on the sand follows the sand down.
  if (at.g < t.y) t.y = at.g;
}

function fallTilt(t: SimThing, dt: number): void {
  if (t.tilt < 1) t.tilt = Math.min(1, t.tilt + dt * 2.2);
}

/** How fast the open sea beyond the simulated water carries floating things away (m/s). */
const SEA_DRIFT = 0.3;

/** Light and float things (and fallen stakes): lie on the sand, get carried by the water. */
function loose(W: World, t: SimThing, dt: number, floats: boolean): void {
  const at = look(W, t.x, t.z);
  if (burial(W, t, at.g)) return;
  const def = t.def;
  const ht = def.height * t.scale;
  const rest: ThingState = t.cls === "stake" ? "fallen" : "ok";
  const moving = t.state === "floating";
  if (floats) {
    // Floats ride the surface once the water is deep enough.
    if (!moving && at.h > ht * 0.35 + 0.012) { t.state = "floating"; tell(W, t, "floated"); }
    else if (moving && at.h < ht * 0.12 + 0.008) { t.state = rest; t.vx = t.vz = 0; tell(W, t, "stranded"); }
  } else {
    // Light things are rolled along once the flow is fast enough for their size.
    // Water speed is life size while the things are toys, so a toy twice as big rolls as easily as the real one.
    const need = 0.3 + 0.9 * def.radius * t.scale;
    if (!moving && at.h > Math.max(0.006, ht * 0.25) && at.sp > need) { t.state = "floating"; tell(W, t, "floated"); }
    else if (moving) {
      const speed = Math.hypot(t.vx, t.vz);
      if (at.sp < need * 0.6 && speed < 0.06) t.still += dt; else t.still = 0;
      if (t.still > 0.4 || at.h <= 0) { t.state = rest; t.vx = t.vz = 0; t.still = 0; tell(W, t, "stranded"); }
    }
  }
  if (t.state === "floating") {
    const k = Math.min(1, dt * (floats ? 3 : 2.2));
    const carry = floats ? 1 : 0.75;
    t.vx += (at.ux * carry - t.vx) * k;
    t.vz += (at.uz * carry - t.vz) * k;
    // Carried out onto the open sea beyond the simulated water, the sea takes it away (one put
    // down on the still water out there stays where it is).
    if (floats && t.z > W.edgeZ && t.vz > 0.02) t.vz += (SEA_DRIFT - t.vz) * k;
    // A little downhill drift under water for things rolled along the bottom.
    if (!floats) {
      const d = downhillVec(W, t.x, t.z);
      t.vx += d[0] * dt * 0.8; t.vz += d[1] * dt * 0.8;
    }
    t.x += t.vx * dt;
    t.z += t.vz * dt;
    if (floats) {
      const g2 = groundAtW(W, t.x, t.z), h2 = sampleField(W, W.water, t.x, t.z);
      t.y = g2 + h2;
      // Turn slowly with the flow.
      if (at.sp > 0.15) t.rot += clamp(angleDiff(-Math.atan2(at.uz, at.ux), t.rot), -1, 1) * dt * 0.6;
    } else {
      t.y = groundAtW(W, t.x, t.z);
    }
    return;
  }
  if (at.g < t.y) t.y = at.g;
}

function heavy(W: World, t: SimThing, _dt: number): void {
  const g = groundAtW(W, t.x, t.z);
  if (t.state === "buried") { burial(W, t, g); return; }
  if (g < t.y) t.y = g;
}

function log(W: World, t: SimThing, dt: number): void {
  const ht = t.def.height * t.scale;
  if (t.state === "buried") { burial(W, t, groundAtW(W, t.x, t.z)); return; }
  if (t.state === "ok") {
    // Deep water all round lifts it.
    const r = t.def.radius * t.scale * 0.6 + CELL;
    let depth = 0;
    for (let a = 0; a < 4; a++) {
      const ang = t.rot + (a * Math.PI) / 2;
      depth += sampleField(W, W.water, t.x + Math.cos(ang) * r, t.z - Math.sin(ang) * r);
    }
    depth *= 0.25;
    if (depth > ht * 0.5) { t.state = "floating"; tell(W, t, "floated"); W.solidDirty = true; return; }
    const g = groundAtW(W, t.x, t.z);
    if (g < t.y) t.y = g;
    return;
  }
  // Floating like any float, but it stops blocking; it strands when the water gets shallow.
  const at = look(W, t.x, t.z);
  if (at.h < ht * 0.32) {
    t.state = "ok"; t.vx = t.vz = 0; t.y = at.g;
    tell(W, t, "stranded");
    W.solidDirty = true;
    return;
  }
  const k = Math.min(1, dt * 1.6);
  t.vx += (at.ux - t.vx) * k;
  t.vz += (at.uz - t.vz) * k;
  if (t.z > W.edgeZ && t.vz > 0.02) t.vz += (SEA_DRIFT - t.vz) * k;
  t.x += t.vx * dt; t.z += t.vz * dt;
  t.y = groundAtW(W, t.x, t.z) + sampleField(W, W.water, t.x, t.z) - ht * 0.4;
  if (at.sp > 0.1) t.rot += clamp(angleDiff(-Math.atan2(at.uz, at.ux), t.rot), -1, 1) * dt * 0.4;
}

function piece(W: World, t: SimThing, dt: number): void {
  if (t.state === "fallen") {
    t.integrity -= dt * 1.6;
    if (t.integrity <= 0) {
      t.integrity = 0;
      crumble(W, t);
      t.state = "gone";
      tell(W, t, "crumbled");
    }
    return;
  }
  if (t.state !== "ok") return;
  const f = feet(t), ax = f[0], az = f[1], bx = f[2], bz = f[3];
  const a = look(W, ax, az);
  const ga = a.g, ha = a.h, spa = a.sp;
  const b = look(W, bx, bz);
  // Water wears it from the feet up.
  const wear = (ha * (1 + 4 * spa * spa) + b.h * (1 + 4 * b.sp * b.sp)) * 0.9;
  if (wear > 0) t.integrity = Math.max(0, t.integrity - wear * dt);
  const lostA = t.footA - ga, lostB = t.footB - b.g;
  if (lostA > 0.1 || lostB > 0.1 || t.integrity < 0.35) {
    t.state = "fallen";
    t.tiltDir = lostA > lostB ? Math.atan2(az - t.z, ax - t.x) : Math.atan2(bz - t.z, bx - t.x);
    t.tilt = 0.4;
    tell(W, t, "fell");
  }
}

/** A crumbled piece's sand goes back onto the beach along where it stood. */
function crumble(W: World, t: SimThing): void {
  const vol = pieceVolume(t.kind, t.scale);
  const f = feet(t), ax = f[0], az = f[1], bx = f[2], bz = f[3];
  const blobs = 5;
  for (let b = 0; b < blobs; b++) {
    const s = b / (blobs - 1);
    depositBlob(W, ax + (bx - ax) * s, az + (bz - az) * s, vol / blobs, 0.14 * Math.max(0.6, t.scale), 0.75);
  }
}

/** Put a volume of loose sand down in a soft round heap (used when things turn back into sand). */
export function depositBlob(W: World, x: number, z: number, vol: number, radius: number, moist: number): number {
  const ci = colOf(x), cj = rowOf(z);
  const reach = Math.ceil(radius / CELL) + 1;
  const i0 = Math.max(1, Math.floor(ci - reach)), i1 = Math.min(N - 2, Math.ceil(ci + reach));
  const j0 = Math.max(1, Math.floor(cj - reach)), j1 = Math.min(NZ - 2, Math.ceil(cj + reach));
  let sum = 0;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * N + i;
    if (W.solid[k] || W.fade[k] === 0) continue;
    const d = Math.hypot(cellX(i) - x, cellZ(j) - z) / radius;
    if (d < 1) sum += (1 - d * d);
  }
  if (sum <= 0) return 0;
  const per = vol / (CELL * CELL) / sum;
  let placed = 0;
  W.history.touchRect(i0, j0, i1, j1);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * N + i;
    if (W.solid[k] || W.fade[k] === 0) continue;
    const d = Math.hypot(cellX(i) - x, cellZ(j) - z) / radius;
    if (d >= 1) continue;
    const add = per * (1 - d * d);
    W.history.touch(k, 2);
    W.ground[k] += add;
    placed += add;
    const f = Math.min(1, add / 0.03);
    W.moist[k] += (moist - W.moist[k]) * f;
    W.pack[k] *= 1 - f;
  }
  W.activateRect(i0, j0, i1, j1);
  W.markDirty(i0, j0, i1, j1);
  return placed * CELL * CELL;
}

function downhill(W: World, x: number, z: number): number {
  const d = downhillVec(W, x, z);
  return Math.atan2(d[1], d[0]);
}

const dvec: [number, number] = [0, 0];
function downhillVec(W: World, x: number, z: number): [number, number] {
  const e = CELL;
  dvec[0] = groundAtW(W, x - e, z) - groundAtW(W, x + e, z);
  dvec[1] = groundAtW(W, x, z - e) - groundAtW(W, x, z + e);
  dvec[0] /= 2 * e; dvec[1] /= 2 * e;
  return dvec;
}

function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}
