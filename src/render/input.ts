// The camera rig (an orbit with damping around a focus on the plot) and everything the pointer
// does on the canvas: tool gestures (emitted as input:* events) and camera gestures.
//
// Touch:  play: one finger = tool; two fingers drag = orbit, pinch = zoom (towards the fingers), twist = turn.
//         visit / photo: one finger orbits, two fingers as above.
// Mouse:  left = tool (play) or orbit (visit/photo); right-drag = orbit; middle-drag or shift+left = pan;
//         wheel = zoom (towards the pointer). Keys: Q/E turn, arrow keys pan.
// title:  drifts by itself and takes no input.
import * as THREE from "three";
import { HALF, N, NZ, Z_MAX, Z_MIN, cellX, cellZ, clamp, smoothstep } from "../core/constants";
import type { Bus } from "../core/bus";
import type { CameraMode, Sim } from "../core/contracts";

const DEG = Math.PI / 180;
export const PITCH_MIN = 5 * DEG, PITCH_MAX = 88 * DEG;
/** Zoom limits (m from the focus), at toy scale: close enough to pat a battlement, far enough to
 *  see the whole plot with the shore and the garden. */
export const DIST_MIN = 2.4, DIST_MAX = 34;
/** The lens is longer than it used to be (30 instead of 42 degrees): distances given from outside
 *  in the old lens's terms are multiplied by this to keep the same framing. */
export const LENS = Math.tan(21 * DEG) / Math.tan(15 * DEG);
/** The default play view: a three-quarter look down at a castle of 4-6 m filling about half the
 *  screen's width, the waterline beyond. Zoom runs from one tower filling the screen (DIST_MIN) to
 *  the whole plot with the shore and the garden (DIST_MAX). */
export const PLAY_PITCH = 38 * DEG, PLAY_DIST = 13.5;
const PLAY_FOCUS_Z = 0.2;
/** How far the focus may leave the plot (m): enough to look along the shore and into the garden. */
const FOCUS_OUT = 1.6;
/** Keep the camera this far from obstacles (the hut's box). */
const CLEAR = 0.7;

/** Where on the screen the focus sits in the title view, per screen shape (NDC, -1..1). */
function titleFraming(aspect: number): { x: number; y: number; fill: number } {
  // Landscape: the sign hangs top centre, the signpost menu takes the right third, plates run
  // along the bottom left: the castle goes centre-left, a little below the middle.
  // Portrait: the sign on top and the menu filling the lower half: the castle in the band between.
  const t = smoothstep(0.75, 1.25, aspect);
  return { x: -0.34 * t, y: 0.53 * (1 - t) - 0.1 * t, fill: 0.52 * (1 - t) + 0.36 * t };
}

const _seg = new THREE.Ray();
const _hit = new THREE.Vector3();
const _box = new THREE.Box3();

export class CameraRig {
  mode: CameraMode = "play";
  yaw = 0; pitch = PLAY_PITCH; dist = PLAY_DIST;
  focus = new THREE.Vector3(0, 0, PLAY_FOCUS_Z);
  tYaw = 0; tPitch = PLAY_PITCH; tDist = PLAY_DIST;
  tFocus = new THREE.Vector3(0, 0, PLAY_FOCUS_Z);
  /** Tall screens step back so the plot still fits across (set by the renderer from the aspect). */
  distScale = 1;
  /** Where the focus sits on the screen (NDC), eased; the renderer turns it into a lens shift. */
  frameX = 0; frameY = 0;
  /** Boxes the camera must stay out of and never look through (the lifeguard hut). */
  obstacles: THREE.Box3[] = [];
  /** Direction towards the sun (the title picks its side of the castle by it). */
  sun = new THREE.Vector3(0, 0.5, 0.8);
  /** The title view's wish for the depth of field: the castle's radius (m), for the sharp band. */
  titleRadius = 2.5;
  private shakeAmt = 0;
  private shakeT = 0;
  /** A thud under the camera (a mold pressed down): a small dip on a spring. */
  private dip = 0;
  private dipV = 0;
  /** 1 as the camera leaves the title, then down to 0: it sets off gently instead of with a jerk. */
  private glide = 0;
  /** No shaking, no dips, for players who asked their device for less motion. */
  private readonly calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  private focusY = 0;
  private titleT = 0;
  private titleScan = -1;
  private titleC = new THREE.Vector3(0, 0, -0.8);
  private titleTop = 1;
  private titleYaw = 1.1;
  private snapNext = true;
  private lift = 0;
  private pull = 1e9;
  private visitPending = false;

  setMode(m: CameraMode): void {
    if (m === "title" && this.mode !== "title") { this.titleT = 0; this.titleScan = -1; }
    if (this.mode === "title" && m !== "title") {
      this.tPitch = PLAY_PITCH; this.tDist = PLAY_DIST; this.tFocus.set(0, 0, PLAY_FOCUS_Z);
      this.tYaw = Math.round(this.yaw / (Math.PI * 2)) * Math.PI * 2;
      this.glide = 1;
    }
    // The very first title starts in place instead of flying in from the play view.
    if (m !== "title") this.snapNext = false;
    // A visited castle is framed like the title (lower, closer, the castle large), on the next update.
    this.visitPending = m === "visit";
    this.mode = m;
  }
  /** Jump to where the camera is heading (no easing) on the next update. */
  snap(): void { this.snapNext = true; }
  shake(a: number): void { if (!this.calm) this.shakeAmt = Math.max(this.shakeAmt, clamp(a, 0, 1)); }
  /** A soft thud, 0..1. */
  thud(a: number): void { if (!this.calm) this.dipV = Math.max(this.dipV, clamp(a, 0, 1) * 3.2); }
  orbit(dYaw: number, dPitch: number): void {
    this.glide = 0;
    this.tYaw += dYaw;
    this.tPitch = clamp(this.tPitch + dPitch, PITCH_MIN, PITCH_MAX);
  }
  zoom(factor: number, toward?: THREE.Vector3 | null): void {
    this.glide = 0;
    const before = this.tDist;
    this.tDist = clamp(this.tDist * factor, DIST_MIN, DIST_MAX);
    if (toward && this.tDist < before) {
      const k = (1 - this.tDist / before) * 0.85;
      this.tFocus.x += (toward.x - this.tFocus.x) * k;
      this.tFocus.z += (toward.z - this.tFocus.z) * k;
      this.clampFocus();
    }
  }
  /** Move the focus (metres): `right` to the screen's right, `fwd` away from the camera. */
  pan(right: number, fwd: number): void {
    this.glide = 0;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    // The camera looks along (-sin yaw, cos yaw); its right is (-cos yaw, -sin yaw).
    this.tFocus.x += -c * right - s * fwd;
    this.tFocus.z += -s * right + c * fwd;
    this.clampFocus();
  }
  clampFocus(): void {
    this.tFocus.x = clamp(this.tFocus.x, -HALF - FOCUS_OUT, HALF + FOCUS_OUT);
    this.tFocus.z = clamp(this.tFocus.z, Z_MIN - FOCUS_OUT, Z_MAX + FOCUS_OUT);
    // Never inside an obstacle.
    for (const b of this.obstacles) {
      _box.copy(b).expandByScalar(CLEAR);
      if (this.tFocus.x > _box.min.x && this.tFocus.x < _box.max.x && this.tFocus.z > _box.min.z && this.tFocus.z < _box.max.z) {
        const dx0 = this.tFocus.x - _box.min.x, dx1 = _box.max.x - this.tFocus.x, dz0 = this.tFocus.z - _box.min.z, dz1 = _box.max.z - this.tFocus.z;
        const m = Math.min(dx0, dx1, dz0, dz1);
        if (m === dx0) this.tFocus.x = _box.min.x; else if (m === dx1) this.tFocus.x = _box.max.x;
        else if (m === dz0) this.tFocus.z = _box.min.z; else this.tFocus.z = _box.max.z;
      }
    }
  }

  /** Where the castle is: the centre, radius and height of what was built (rescanned now and then on the title). */
  private scanCastle(sim: Sim): boolean {
    let found = true;
    let sx = 0, sz = 0, sw = 0, top = 0;
    try {
      const f = sim.fields;
      const g = f.ground, b = f.base;
      for (let j = 0; j < NZ; j += 2) for (let i = 0; i < N; i += 2) {
        const k = j * N + i;
        const h = g[k] - b[k];
        if (h > 0.1) { const w = h * h; sx += cellX(i) * w; sz += cellZ(j) * w; sw += w; if (h > top) top = h; }
      }
      if (sw > 0) {
        const cx = sx / sw, cz = sz / sw;
        let r2 = 0, rw = 0;
        for (let j = 0; j < NZ; j += 2) for (let i = 0; i < N; i += 2) {
          const k = j * N + i, h = g[k] - b[k];
          if (h > 0.1) { const w = h; r2 += ((cellX(i) - cx) ** 2 + (cellZ(j) - cz) ** 2) * w; rw += w; }
        }
        this.titleC.set(cx, 0, cz);
        this.titleRadius = clamp(Math.sqrt(r2 / Math.max(rw, 1e-6)) * 1.45, 1.2, 4.6);
        this.titleTop = clamp(top, 0.4, 3);
      } else throw new Error("empty");
    } catch {
      found = false;
      this.titleC.set(0, 0, -0.8);
      this.titleRadius = 2.2;
      this.titleTop = 0.8;
    }
    // Pick the side to look from: from the land out over the sea, the sea to the left of the
    // castle (the menu takes the right), and a pleasant three-quarter light (never flat front light,
    // never straight into the sun).
    const sx2 = this.sun.x, sz2 = this.sun.z, sl = Math.hypot(sx2, sz2) || 1;
    let best = 1.1, bestS = -1;
    for (let y = 0.55; y <= 1.3; y += 0.05) {
      const fx = -Math.sin(y), fz = Math.cos(y);
      const th = Math.acos(clamp((fx * sx2 + fz * sz2) / sl, -1, 1)) / DEG;   // 0: into the sun, 180: sun behind
      const sc = Math.max(Math.exp(-(((th - 122) / 26) ** 2)), 0.85 * Math.exp(-(((th - 58) / 22) ** 2)))
        + 0.5 * Math.exp(-(((y - 0.95) / 0.45) ** 2));   // a preference for the sea behind the castle
      if (sc > bestS) { bestS = sc; best = y; }
    }
    if (this.titleScan < 0) this.titleYaw = best;
    else this.titleYaw += (best - this.titleYaw) * 0.5;
    return found;
  }

  /** For a picture of the castle: the camera stays turned as it is, but looks at what is built and comes
   *  close enough for it to fill the frame. Stays as it is when nothing is built or the player has
   *  already come closer than that. Returns what puts the camera back. */
  frameCastle(cam: THREE.PerspectiveCamera, sim: Sim): () => void {
    const none = (): void => { /* nothing to put back */ };
    if (this.mode !== "play" && this.mode !== "photo") return none;
    const yawWas = this.titleYaw;
    const found = this.scanCastle(sim);
    this.titleYaw = yawWas;
    if (!found) return none;
    const tanH = Math.tan((cam.fov * DEG) / 2) * Math.max(cam.aspect, 0.5);
    const fit = clamp((this.titleRadius * 1.05) / (0.62 * tanH) / this.distScale, DIST_MIN, DIST_MAX);
    if (this.dist < fit * 0.8) return none;
    const off = Math.hypot(this.focus.x - this.titleC.x, this.focus.z - this.titleC.z);
    if (this.dist <= fit * 1.25 && off <= this.titleRadius * 0.5) return none;
    const was = { x: this.focus.x, z: this.focus.z, y: this.focusY, dist: this.dist, pitch: this.pitch };
    this.focus.x = this.titleC.x; this.focus.z = this.titleC.z;
    this.focusY = was.y + this.titleTop * 0.35;
    this.dist = fit;
    this.pitch = Math.min(this.pitch, 32 * DEG);
    return () => { this.focus.x = was.x; this.focus.z = was.z; this.focusY = was.y; this.dist = was.dist; this.pitch = was.pitch; };
  }

  /** The segment from the focus to the camera at (yaw, pitch, d): how far along it (0..1) the first obstacle starts (1: clear). */
  private clearance(yaw: number, pitch: number, d: number): number {
    if (!this.obstacles.length) return 1;
    const cp = Math.cos(pitch);
    _seg.origin.copy(this.focus);
    _seg.direction.set(Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
    let t = 1;
    for (const b of this.obstacles) {
      _box.copy(b).expandByScalar(CLEAR);
      if (_box.containsPoint(this.focus)) continue;
      const h = _seg.intersectBox(_box, _hit);
      if (h) t = Math.min(t, _hit.distanceTo(this.focus) / d);
    }
    return t;
  }

  update(dt: number, cam: THREE.PerspectiveCamera, sim: Sim): void {
    let fx = 0, fy = 0;
    if (this.mode === "title") {
      this.titleT += dt;
      if (this.titleScan < 0 || this.titleT - this.titleScan > 2.5) { this.scanCastle(sim); this.titleScan = this.titleT; }
      // Low over the sand from the land side, the castle large in the free part of the screen,
      // the sea and its turquoise shallows behind it, the garden at the sides; a slow drift.
      const fr = titleFraming(cam.aspect);
      fx = fr.x; fy = fr.y;
      const sway = Math.sin(this.titleT * 0.045);
      this.tYaw = this.titleYaw + sway * 0.13;
      this.tPitch = (13 + 2.5 * Math.sin(this.titleT * 0.06 + 1)) * DEG;
      // Distance: the castle's width a share of the screen's width.
      const tanH = Math.tan((cam.fov * DEG) / 2) * cam.aspect;
      const want = (this.titleRadius * 1.05) / (fr.fill * tanH);
      this.tDist = clamp(want * (1 + 0.04 * Math.sin(this.titleT * 0.05 + 2)), 5, 40) / this.distScale;
      this.tFocus.set(this.titleC.x, 0, this.titleC.z);
    }
    if (this.visitPending && this.mode === "visit") {
      this.visitPending = false;
      this.titleScan = -1;
      this.scanCastle(sim);
      const tanH = Math.tan((cam.fov * DEG) / 2) * Math.max(cam.aspect, 0.5);
      this.tYaw = this.titleYaw;
      this.tPitch = 20 * DEG;
      this.tDist = clamp((this.titleRadius * 1.05) / (0.62 * tanH) / this.distScale, DIST_MIN, DIST_MAX);
      this.tFocus.set(this.titleC.x, 0, this.titleC.z);
      this.clampFocus();
    }
    // Out of the title the camera swoops: slow to set off, then as quick as ever.
    this.glide = Math.max(0, this.glide - dt / 1.1);
    let k = 1 - Math.exp(-dt * (this.mode === "title" ? 1.2 : 7.5 * (1 - 0.85 * this.glide * this.glide * (3 - 2 * this.glide))));
    if (this.snapNext && this.mode === "title" && this.titleScan >= 0) { k = 1; this.snapNext = false; }
    this.yaw += (this.tYaw - this.yaw) * k;
    this.pitch += (this.tPitch - this.pitch) * k;
    this.dist += (this.tDist - this.dist) * k;
    this.focus.x += (this.tFocus.x - this.focus.x) * k;
    this.focus.z += (this.tFocus.z - this.focus.z) * k;
    const kf = 1 - Math.exp(-dt * 2.5);
    this.frameX += (fx - this.frameX) * (k === 1 ? 1 : kf);
    this.frameY += (fy - this.frameY) * (k === 1 ? 1 : kf);
    // The focus rides on the sand under it (smoothly, so the camera doesn't jump over towers).
    let gy = 0;
    try { gy = Math.max(sim.groundAt(this.focus.x, this.focus.z), sim.sea.level); } catch { /* sim not ready */ }
    if (this.mode === "title") gy = this.titleTop * 0.42 + Math.max(0, gy);
    this.focusY += (gy * 0.8 - this.focusY) * (k === 1 ? 1 : 1 - Math.exp(-dt * 2.5));
    this.focus.y = this.focusY;

    let d = this.dist * this.distScale;
    // Stay out of the hut (and anything else that stands tall): first look over it (a steeper
    // view, up to 22 degrees more), else come closer in front of it. Eased both ways.
    let pitch = this.pitch;
    let liftWant = 0, pullWant = 1e9;
    if (this.obstacles.length) {
      if (this.clearance(this.yaw, pitch, d) < 1) {
        let found = false;
        for (let a = 2; a <= 22; a += 2) {
          if (this.clearance(this.yaw, Math.min(PITCH_MAX, pitch + a * DEG), d) >= 1) { liftWant = a * DEG; found = true; break; }
        }
        if (!found) { liftWant = 0; pullWant = this.clearance(this.yaw, pitch, d) * d * 0.94; }
      }
    }
    const kl = k === 1 ? 1 : 1 - Math.exp(-dt * (liftWant > this.lift ? 6 : 1.5));
    this.lift += (liftWant - this.lift) * kl;
    const pullTo = Math.min(pullWant, d);
    if (this.pull > d) this.pull = d;
    if (k === 1 || (pullWant >= 1e8 && this.pull >= d * 0.995)) this.pull = d;
    else this.pull += (pullTo - this.pull) * (1 - Math.exp(-dt * (pullTo < this.pull ? 14 : 2)));
    pitch = Math.min(PITCH_MAX, pitch + this.lift);
    // Never through: whatever the easing, clamp to what is clear right now.
    const clearNow = this.clearance(this.yaw, pitch, d);
    d = Math.min(d, this.pull, clearNow < 1 ? clearNow * d * 0.94 : d);
    d = Math.max(d, 0.8);

    const cp = Math.cos(pitch);
    const pos = cam.position.set(
      this.focus.x + Math.sin(this.yaw) * cp * d,
      this.focus.y + Math.sin(pitch) * d,
      this.focus.z - Math.cos(this.yaw) * cp * d,
    );
    // Never under the sand or the water.
    let floor = -10;
    try { floor = Math.max(sim.groundAt(pos.x, pos.z), sim.sea.level) + 0.35; } catch { /* */ }
    if (pos.y < floor) pos.y = floor;
    cam.lookAt(this.focus);
    if (this.dip !== 0 || this.dipV !== 0) {
      // Small steps, so the spring is as soft on a slow device as on a fast one.
      for (let left = Math.min(dt, 0.1); left > 0; left -= 0.008) {
        const h = Math.min(left, 0.008);
        this.dipV += (-this.dip * 420 - this.dipV * 24) * h; this.dip += this.dipV * h;
      }
      if (Math.abs(this.dip) + Math.abs(this.dipV) < 1e-4) this.dip = this.dipV = 0;
      cam.position.y -= this.dip * Math.min(1.5, d / 8);
    }
    if (this.shakeAmt > 0.001) {
      this.shakeT += dt;
      const a = this.shakeAmt * this.shakeAmt * 0.16 * Math.min(1.5, d / 8);
      cam.position.x += Math.sin(this.shakeT * 53) * a;
      cam.position.y += Math.sin(this.shakeT * 61 + 1) * a;
      cam.position.z += Math.sin(this.shakeT * 47 + 2) * a;
      cam.rotation.z += Math.sin(this.shakeT * 39) * a * 0.1;
      this.shakeAmt *= Math.exp(-dt * 4);
    }
  }
}

interface Ptr { id: number; type: string; x: number; y: number; sx: number; sy: number; t: number; button: number; }

export interface InputDeps {
  canvas: HTMLCanvasElement;
  camera: THREE.PerspectiveCamera;
  rig: CameraRig;
  sim: Sim;
  bus: Bus;
  pick(ray: THREE.Ray): number | null;
}

export interface Input {
  enabled: boolean;
  /** The pointer used last was a finger. */
  readonly touch: boolean;
  /** A tool gesture is going on. */
  readonly toolActive: boolean;
  /** Where the cursor should be (hover or the finger doing the tool), or null. */
  readonly cursorAt: THREE.Vector3 | null;
  /** Once per frame: emit moves and hover. */
  update(dt: number): void;
  cancel(): void;
  dispose(): void;
}

const TAP_PX = 7;
/** How far back the camera stands at least while the sea comes in (m, like PLAY_DIST). */
const SURGE_DIST = PLAY_DIST * 0.8;
const TOUCH_COMMIT_MS = 90;

export function createInput(d: InputDeps): Input {
  const { canvas, camera, rig, sim, bus } = d;
  const ptrs = new Map<number, Ptr>();
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let enabled = true;
  let touch = false;
  // Gesture state.
  type G = "none" | "tool-pending" | "tool" | "orbit" | "pan" | "two";
  let g: G = "none";
  let toolId = -1;
  let toolMoved = false;
  let lastHit: THREE.Vector3 | null = null;
  let lastHitT = 0;
  let speed = 0;
  let dirty = false;
  let hover: { x: number; y: number } | null = null;
  let hoverDirty = false;
  let hoverHit: THREE.Vector3 | null = null;
  let cursorAt: THREE.Vector3 | null = null;
  let two = { cx: 0, cy: 0, d: 0, a: 0 };
  const keys = new Set<string>();

  function rayAt(x: number, y: number): THREE.Ray {
    const r = canvas.getBoundingClientRect();
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.ray;
  }
  function hitAt(x: number, y: number): THREE.Vector3 | null {
    const rr = rayAt(x, y);
    try {
      const h = sim.raycast(rr.origin.x, rr.origin.y, rr.origin.z, rr.direction.x, rr.direction.y, rr.direction.z);
      return h ? new THREE.Vector3(h.x, h.y, h.z) : null;
    } catch { return null; }
  }
  function pickAt(x: number, y: number): number | null {
    try { return d.pick(rayAt(x, y).clone()); } catch { return null; }
  }

  // ---- Tool gestures
  function toolDown(p: Ptr): boolean {
    const h = hitAt(p.sx, p.sy);
    if (!h) return false;
    g = "tool"; toolId = p.id; toolMoved = false;
    lastHit = h; lastHitT = performance.now(); speed = 0;
    cursorAt = h;
    bus.emit("input:down", { x: h.x, y: h.y, z: h.z, thing: pickAt(p.sx, p.sy) });
    return true;
  }
  function toolUp(p: Ptr | null, tap: boolean): void {
    if (g !== "tool") return;
    bus.emit("input:up", {});
    if (tap && p) {
      const h = hitAt(p.sx, p.sy);
      if (h) bus.emit("input:tap", { x: h.x, y: h.y, z: h.z, thing: pickAt(p.sx, p.sy) });
    }
    g = "none"; toolId = -1; lastHit = null;
    if (touch) cursorAt = null;
  }
  function emitMove(p: Ptr): void {
    const h = hitAt(p.x, p.y);
    if (!h) return;
    const now = performance.now();
    const dtm = Math.max(1, now - lastHitT) / 1000;
    let dx = 0, dz = 0;
    if (lastHit) { dx = h.x - lastHit.x; dz = h.z - lastHit.z; }
    const len = Math.hypot(dx, dz);
    speed = speed * 0.5 + (len / dtm) * 0.5;
    const ux = len > 0.0005 ? dx / len : 0, uz = len > 0.0005 ? dz / len : 0;
    bus.emit("input:move", { x: h.x, y: h.y, z: h.z, dirX: ux, dirZ: uz, speed: len > 0.0005 ? speed : 0 });
    lastHit = h; lastHitT = now;
    cursorAt = h;
  }

  // ---- Two-finger camera
  function twoState(): typeof two {
    const [a, b] = [...ptrs.values()];
    return { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, d: Math.hypot(b.x - a.x, b.y - a.y), a: Math.atan2(b.y - a.y, b.x - a.x) };
  }
  function startTwo(): void {
    if (g === "tool") toolUp(null, false);
    g = "two";
    two = twoState();
  }

  const ORBIT_K = 0.0065;

  function onDown(e: PointerEvent): void {
    if (!enabled || rig.mode === "title") return;
    e.preventDefault();
    touch = e.pointerType === "touch";
    try { canvas.setPointerCapture(e.pointerId); } catch { /* */ }
    const p: Ptr = { id: e.pointerId, type: e.pointerType, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), button: e.button };
    ptrs.set(e.pointerId, p);
    const play = rig.mode === "play";
    if (e.pointerType === "touch") {
      if (ptrs.size === 1) {
        g = play ? "tool-pending" : "orbit";
        if (play) toolId = p.id;
      } else if (ptrs.size === 2) {
        // A second finger cancels a tool gesture that has barely begun; the pair moves the camera.
        startTwo();
      }
      return;
    }
    // Mouse and pen.
    if (ptrs.size > 1) return;
    if (e.button === 1 || (e.button === 0 && e.shiftKey)) g = "pan";
    else if (e.button === 2) g = "orbit";
    else if (e.button === 0) {
      if (play) { if (!toolDown(p)) g = "orbit"; }
      else g = "orbit";
    }
  }

  function onMove(e: PointerEvent): void {
    if (!enabled) return;
    const p = ptrs.get(e.pointerId);
    if (!p) {
      // Mouse hover.
      if (e.pointerType === "mouse" && rig.mode === "play") { hover = { x: e.clientX, y: e.clientY }; hoverDirty = true; touch = false; }
      return;
    }
    const px = p.x, py = p.y;
    p.x = e.clientX; p.y = e.clientY;
    const dx = p.x - px, dy = p.y - py;
    switch (g) {
      case "tool-pending":
        if (Math.hypot(p.x - p.sx, p.y - p.sy) > TAP_PX) { if (toolDown(p)) { dirty = true; toolMoved = true; } else g = "orbit"; }
        break;
      case "tool":
        if (p.id === toolId) {
          if (Math.hypot(p.x - p.sx, p.y - p.sy) > TAP_PX) toolMoved = true;
          dirty = true;
          if (p.type === "mouse") { hover = { x: p.x, y: p.y }; }
        }
        break;
      case "orbit":
        rig.orbit(-dx * ORBIT_K, dy * ORBIT_K);
        break;
      case "pan": {
        const k = rig.dist * rig.distScale * 0.0016 / LENS;
        rig.pan(-dx * k, dy * k);
        break;
      }
      case "two": {
        if (ptrs.size < 2) break;
        const s = twoState();
        rig.orbit(-(s.cx - two.cx) * ORBIT_K * 0.8, (s.cy - two.cy) * ORBIT_K * 0.8);
        let da = s.a - two.a;
        if (da > Math.PI) da -= Math.PI * 2; if (da < -Math.PI) da += Math.PI * 2;
        rig.orbit(-da, 0);
        if (two.d > 10 && s.d > 10) rig.zoom(two.d / s.d, s.d > two.d ? hitAt(s.cx, s.cy) : null);
        two = s;
        break;
      }
    }
  }

  function onUp(e: PointerEvent): void {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    ptrs.delete(e.pointerId);
    try { canvas.releasePointerCapture(e.pointerId); } catch { /* */ }
    if (!enabled) return;
    const moved = Math.hypot(p.x - p.sx, p.y - p.sy) > TAP_PX;
    if (g === "tool-pending" && p.id === toolId) {
      // A quick tap: down, up and tap at once.
      if (e.type !== "pointercancel" && toolDown(p)) toolUp(p, true);
      g = "none";
    } else if (g === "tool" && p.id === toolId) {
      toolUp(p, e.type !== "pointercancel" && !moved && !toolMoved);
    } else if (g === "two") {
      if (ptrs.size === 0) g = "none";
      else if (ptrs.size === 1) g = "none";   // lifting one finger: wait until all are up
    } else if (ptrs.size === 0) g = "none";
    if (ptrs.size === 0 && g !== "tool") g = "none";
  }

  function onWheel(e: WheelEvent): void {
    if (!enabled || rig.mode === "title") return;
    e.preventDefault();
    const dy = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
    const f = Math.exp(clamp(dy, -200, 200) * 0.0012);
    rig.zoom(f, f < 1 ? hitAt(e.clientX, e.clientY) : null);
  }
  function onLeave(e: PointerEvent): void {
    if (e.pointerType !== "mouse" || ptrs.has(e.pointerId)) return;
    hover = null; hoverDirty = true;
  }
  function onKey(e: KeyboardEvent, down: boolean): void {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    const k = e.key.toLowerCase();
    if (!["q", "e", "arrowleft", "arrowright", "arrowup", "arrowdown"].includes(k)) return;
    if (down) { if (enabled && rig.mode !== "title") keys.add(k); } else keys.delete(k);
  }
  // The bell rung: a camera that was brought in close to work steps back to a little nearer than
  // the play view, so the castle and the water coming at it are both in the picture. It never
  // moves closer, and the player can zoom in again at once.
  const offPhase = bus.on("game:phase", (e) => {
    if (e.phase === "surge" && rig.mode === "play" && rig.tDist < SURGE_DIST) rig.tDist = SURGE_DIST;
  });
  const kd = (e: KeyboardEvent) => onKey(e, true), ku = (e: KeyboardEvent) => onKey(e, false);
  const ctx = (e: Event) => e.preventDefault();
  const blur = () => keys.clear();

  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("contextmenu", ctx);
  window.addEventListener("keydown", kd);
  window.addEventListener("keyup", ku);
  window.addEventListener("blur", blur);

  function cancel(): void {
    if (g === "tool") toolUp(null, false);
    for (const id of ptrs.keys()) { try { canvas.releasePointerCapture(id); } catch { /* */ } }
    ptrs.clear();
    g = "none";
    keys.clear();
    if (hoverHit) bus.emit("input:hover", null);
    hover = null; hoverHit = null; cursorAt = null;
  }

  return {
    get enabled() { return enabled; },
    set enabled(v: boolean) { if (!v && enabled) cancel(); enabled = v; },
    get touch() { return touch; },
    get toolActive() { return g === "tool"; },
    get cursorAt() { return cursorAt; },
    update(dt) {
      if (!enabled) return;
      // Keys: Q/E turn, arrows pan.
      if (keys.size) {
        if (keys.has("q")) rig.orbit(dt * 1.6, 0);
        if (keys.has("e")) rig.orbit(-dt * 1.6, 0);
        const sp = dt * Math.max(2, rig.dist * rig.distScale * 0.45 / LENS);
        if (keys.has("arrowleft")) rig.pan(-sp, 0);
        if (keys.has("arrowright")) rig.pan(sp, 0);
        if (keys.has("arrowup")) rig.pan(0, sp);
        if (keys.has("arrowdown")) rig.pan(0, -sp);
      }
      // Touch: a finger that rests long enough becomes a tool gesture.
      if (g === "tool-pending") {
        const p = ptrs.get(toolId);
        if (p && performance.now() - p.t > TOUCH_COMMIT_MS) { if (!toolDown(p)) g = "orbit"; }
      }
      if (g === "tool") {
        const p = ptrs.get(toolId);
        // Emit a move when the finger moved, or when the camera drifted under a still finger.
        if (p && (dirty || keys.size)) { emitMove(p); dirty = false; }
      }
      if (hoverDirty || (hover && rig.mode === "play")) {
        hoverDirty = false;
        if (hover && rig.mode === "play" && !touch) {
          const h = hitAt(hover.x, hover.y);
          if (h) {
            if (!hoverHit || hoverHit.distanceToSquared(h) > 1e-8) bus.emit("input:hover", { x: h.x, y: h.y, z: h.z });
            hoverHit = h;
            if (g !== "tool") cursorAt = h;
          } else if (hoverHit) { bus.emit("input:hover", null); hoverHit = null; if (g !== "tool") cursorAt = null; }
        } else if (hoverHit) { bus.emit("input:hover", null); hoverHit = null; if (g !== "tool") cursorAt = null; }
      }
    },
    cancel,
    dispose() {
      cancel();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("contextmenu", ctx);
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("blur", blur);
      offPhase();
    },
  };
}
