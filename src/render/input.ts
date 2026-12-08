// The camera rig (an orbit with damping around a focus on the plot) and everything the pointer
// does on the canvas: tool gestures (emitted as input:* events) and camera gestures.
//
// Touch:  play: one finger = tool; two fingers drag = orbit, pinch = zoom (towards the fingers), twist = turn.
//         visit / photo: one finger orbits, two fingers as above.
// Mouse:  left = tool (play) or orbit (visit/photo); right-drag = orbit; middle-drag or shift+left = pan;
//         wheel = zoom (towards the pointer). Keys: Q/E turn, arrow keys pan.
// title:  drifts by itself and takes no input.
import * as THREE from "three";
import { HALF, N, cellX, cellZ, clamp } from "../core/constants";
import type { Bus } from "../core/bus";
import type { CameraMode, Sim } from "../core/contracts";

const DEG = Math.PI / 180;
export const PITCH_MIN = 5 * DEG, PITCH_MAX = 88 * DEG;
export const DIST_MIN = 1.7, DIST_MAX = 24;
/** The lens is longer than it used to be (30 instead of 42 degrees): distances given from outside
 *  in the old lens's terms are multiplied by this to keep the same framing. */
export const LENS = Math.tan(21 * DEG) / Math.tan(15 * DEG);
/** The default play view: a three-quarter look down at the plot with the sea beyond. */
export const PLAY_PITCH = 38 * DEG, PLAY_DIST = 15.5;
const PLAY_FOCUS_Z = 0.4;

export class CameraRig {
  mode: CameraMode = "play";
  yaw = 0; pitch = PLAY_PITCH; dist = PLAY_DIST;
  focus = new THREE.Vector3(0, 0, PLAY_FOCUS_Z);
  tYaw = 0; tPitch = PLAY_PITCH; tDist = PLAY_DIST;
  tFocus = new THREE.Vector3(0, 0, PLAY_FOCUS_Z);
  /** Tall screens step back so the plot still fits across (set by the renderer from the aspect). */
  distScale = 1;
  private shakeAmt = 0;
  private shakeT = 0;
  private focusY = 0;
  private titleT = 0;
  private titleScan = -1;
  private titleC = new THREE.Vector3(0, 0, -0.8);
  private titleSize = 1.5;

  setMode(m: CameraMode): void {
    if (m === "title" && this.mode !== "title") { this.titleT = 0; this.titleScan = -1; }
    if (this.mode === "title" && m !== "title") {
      this.tPitch = PLAY_PITCH; this.tDist = PLAY_DIST; this.tFocus.set(0, 0, PLAY_FOCUS_Z);
      this.tYaw = Math.round(this.yaw / (Math.PI * 2)) * Math.PI * 2;
    }
    this.mode = m;
  }
  shake(a: number): void { this.shakeAmt = Math.max(this.shakeAmt, clamp(a, 0, 1)); }
  orbit(dYaw: number, dPitch: number): void {
    this.tYaw += dYaw;
    this.tPitch = clamp(this.tPitch + dPitch, PITCH_MIN, PITCH_MAX);
  }
  zoom(factor: number, toward?: THREE.Vector3 | null): void {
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
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    // The camera looks along (-sin yaw, cos yaw); its right is (-cos yaw, -sin yaw).
    this.tFocus.x += -c * right - s * fwd;
    this.tFocus.z += -s * right + c * fwd;
    this.clampFocus();
  }
  clampFocus(): void {
    this.tFocus.x = clamp(this.tFocus.x, -HALF, HALF);
    this.tFocus.z = clamp(this.tFocus.z, -HALF, HALF);
  }

  /** Where the castle is: the centre and size of what was built (rescanned now and then on the title). */
  private scanCastle(sim: Sim): void {
    let sx = 0, sz = 0, sw = 0, top = 0;
    try {
      const f = sim.fields;
      const g = f.ground, b = f.base;
      for (let j = 0; j < N; j += 2) for (let i = 0; i < N; i += 2) {
        const k = j * N + i;
        const h = g[k] - b[k];
        if (h > 0.06) { const w = h * h; sx += cellX(i) * w; sz += cellZ(j) * w; sw += w; if (h > top) top = h; }
      }
      if (sw > 0) {
        const cx = sx / sw, cz = sz / sw;
        let r2 = 0, rw = 0;
        for (let j = 0; j < N; j += 2) for (let i = 0; i < N; i += 2) {
          const k = j * N + i, h = g[k] - b[k];
          if (h > 0.06) { const w = h * h; r2 += ((cellX(i) - cx) ** 2 + (cellZ(j) - cz) ** 2) * w; rw += w; }
        }
        this.titleC.set(cx, 0, cz);
        this.titleSize = clamp(Math.sqrt(r2 / Math.max(rw, 1e-6)) * 1.6 + top * 0.8, 0.8, 4);
        return;
      }
    } catch { /* sim not ready */ }
    this.titleC.set(0, 0, -0.8);
    this.titleSize = 1.5;
  }

  update(dt: number, cam: THREE.PerspectiveCamera, sim: Sim): void {
    if (this.mode === "title") {
      this.titleT += dt;
      if (this.titleScan < 0 || this.titleT - this.titleScan > 2.5) { this.scanCastle(sim); this.titleScan = this.titleT; }
      // From the water's edge, looking back up the beach across the castle towards the hut: the
      // castle large in front, the hut and the dunes behind, wet sand and the sea's edge in the
      // foreground. A slow sway around that.
      const sway = Math.sin(this.titleT * 0.045);
      this.tYaw = 2.3 + sway * 0.32;
      this.tPitch = (11 + 3 * Math.sin(this.titleT * 0.06 + 1)) * DEG;
      this.tDist = clamp(this.titleSize * 3.6, 5.5, 11);
      // Frame a little towards the hut so it joins the picture.
      this.tFocus.set(this.titleC.x - 0.35, 0, this.titleC.z - 0.25);
    }
    const k = 1 - Math.exp(-dt * (this.mode === "title" ? 1.2 : 7.5));
    this.yaw += (this.tYaw - this.yaw) * k;
    this.pitch += (this.tPitch - this.pitch) * k;
    this.dist += (this.tDist - this.dist) * k;
    this.focus.x += (this.tFocus.x - this.focus.x) * k;
    this.focus.z += (this.tFocus.z - this.focus.z) * k;
    // The focus rides on the sand under it (smoothly, so the camera doesn't jump over towers).
    let gy = 0;
    try { gy = Math.max(sim.groundAt(this.focus.x, this.focus.z), sim.sea.level); } catch { /* sim not ready */ }
    if (this.mode === "title") gy += this.titleSize * 0.12;
    this.focusY += (gy * 0.8 - this.focusY) * (1 - Math.exp(-dt * 2.5));
    this.focus.y = this.focusY;

    const d = this.dist * this.distScale;
    const cp = Math.cos(this.pitch);
    const pos = cam.position.set(
      this.focus.x + Math.sin(this.yaw) * cp * d,
      this.focus.y + Math.sin(this.pitch) * d,
      this.focus.z - Math.cos(this.yaw) * cp * d,
    );
    // Never under the sand or the water.
    let floor = -10;
    try { floor = Math.max(sim.groundAt(pos.x, pos.z), sim.sea.level) + 0.25; } catch { /* */ }
    if (pos.y < floor) pos.y = floor;
    cam.lookAt(this.focus);
    if (this.shakeAmt > 0.001) {
      this.shakeT += dt;
      const a = this.shakeAmt * this.shakeAmt * 0.05 * Math.min(1.5, d / 8);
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
    },
  };
}
