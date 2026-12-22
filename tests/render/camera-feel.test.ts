// The camera's touches: the swoop out of the title, thuds and shakes. They must feel the same at any
// frame rate, stay small, and always leave the camera exactly where it was.
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { CameraRig } from "../../src/render/input";
import type { Sim } from "../../src/core/contracts";

const sim = { groundAt: () => 0, waterAt: () => 0, sea: { level: -0.4 }, fields: null } as unknown as Sim;

function played(hz: number) {
  const rig = new CameraRig(), cam = new THREE.PerspectiveCamera(30, 1.6, 0.1, 500), dt = 1 / hz;
  const run = (seconds: number, seen: (i: number) => void = () => { /* */ }) => { for (let i = 0; i < Math.round(seconds * hz); i++) { rig.update(dt, cam, sim); seen(i); } };
  rig.setMode("title"); run(2);
  const from = cam.position.clone();
  rig.setMode("play");
  let firstStep = 0, atOneAndAHalf = 0;
  run(1.5, (i) => { if (i === 0) firstStep = cam.position.distanceTo(from); });
  atOneAndAHalf = cam.position.distanceTo(from);
  run(4);
  const rest = cam.position.clone();
  const feel = (seconds: number) => { let most = 0; run(seconds, () => { most = Math.max(most, cam.position.distanceTo(rest)); }); return { most, left: cam.position.distanceTo(rest) }; };
  return { rig, feel, firstStep, atOneAndAHalf, whole: rest.distanceTo(from) };
}

describe("the camera's touches", () => {
  for (const hz of [60, 20]) {
    it(`sets off gently from the title and is there within a second and a half (${hz} a second)`, () => {
      const p = played(hz);
      expect(p.firstStep * hz).toBeLessThan(p.whole * 1.6);
      expect(p.atOneAndAHalf).toBeGreaterThan(p.whole * 0.97);
    });
    it(`a thud and a shake are small and leave no trace (${hz} a second)`, () => {
      const p = played(hz);
      p.rig.thud(1);
      const thud = p.feel(1.2);
      expect(thud.most).toBeGreaterThan(0.02);
      expect(thud.most).toBeLessThan(0.2);
      expect(thud.left).toBeLessThan(1e-3);
      p.rig.shake(1);
      const shake = p.feel(3);
      expect(shake.most).toBeGreaterThan(0.02);
      expect(shake.most).toBeLessThan(0.5);
      expect(shake.left).toBeLessThan(1e-3);
    });
  }
});
