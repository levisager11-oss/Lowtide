// Small life, all in one instanced kit (see lifeVertex in shaders/lit.ts for how each moves):
//   0 gull sitting, 1 gull gliding, 2 sailing boat, 3 buoy, 4 butterfly, 5 firefly
import * as THREE from "three";
import { C, Geo, M, mix, type RGB } from "./geo";
import { PAINT } from "./wood";

export const LIFE = { gull: 0, glider: 1, boat: 2, buoy: 3, butterfly: 4, firefly: 5 } as const;

const WHITE: RGB = [0.95, 0.95, 0.93], GREY = C(0xa8b0b8), DARK = C(0x2a2c30), BEAK = C(0xf2b030);

function gullSitting(g: Geo): void {
  g.add(new THREE.IcosahedronGeometry(0.1, 1), { m: M(0, 0.12, 0, 0, 0, 0, 0.9, 0.75, 1.6), color: (lp) => (lp.y > 0.03 ? mix(WHITE, GREY, Math.min(1, (lp.y - 0.03) * 20)) : WHITE), mat: [0, 0, 0, 1], flat: true });
  g.add(new THREE.IcosahedronGeometry(0.06, 0), { m: M(0, 0.22, 0.12), color: WHITE, mat: [0, 0, 0, 1], flat: true });
  g.add(new THREE.ConeGeometry(0.015, 0.07, 4), { m: M(0, 0.215, 0.2, Math.PI / 2, 0, 0), color: BEAK, mat: [0, 0, 0, 1] });
  g.add(new THREE.ConeGeometry(0.05, 0.14, 4), { m: M(0, 0.15, -0.2, -Math.PI / 2 - 0.3, 0, 0, 1, 1, 0.4), color: DARK, mat: [0, 0, 0, 1], flat: true });
  for (const s of [-1, 1]) g.add(new THREE.BoxGeometry(0.012, 0.06, 0.012), { m: M(s * 0.03, 0.035, 0.02), color: BEAK, mat: [0, 0, 0, 1] });
}

function gullGliding(g: Geo): void {
  g.add(new THREE.IcosahedronGeometry(0.1, 0), { m: M(0, 0, 0, 0, 0, 0, 0.8, 0.7, 2.2), color: WHITE, mat: [0, 0, 0, 1], flat: true });
  g.add(new THREE.ConeGeometry(0.015, 0.07, 4), { m: M(0, 0.01, 0.25, Math.PI / 2, 0, 0), color: BEAK, mat: [0, 0, 0, 1] });
  for (const s of [-1, 1]) {
    // inner wing and outer wing (dark tip), slightly raised in a shallow M
    const pts = [
      0, 0.01, 0.08, s * 0.32, 0.05, 0.04, 0, 0.01, -0.06,
      0, 0.01, -0.06, s * 0.32, 0.05, 0.04, s * 0.32, 0.05, -0.08,
      s * 0.32, 0.05, 0.04, s * 0.62, 0.0, -0.06, s * 0.32, 0.05, -0.08,
    ];
    const cols: RGB[] = [WHITE, GREY, WHITE, WHITE, GREY, GREY, GREY, DARK, DARK];
    const mats: [number, number, number, number][] = [[0, 0, 0, 1], [s * 0.5, 0, 0, 1], [0, 0, 0, 1], [0, 0, 0, 1], [s * 0.5, 0, 0, 1], [s * 0.5, 0, 0, 1], [s * 0.5, 0, 0, 1], [s, 0, 0, 1], [s, 0, 0, 1]];
    g.tris(pts, cols, mats);
  }
}

function sailboat(g: Geo): void {
  const hull = new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  g.add(hull, { m: M(0, 0.25, 0, 0, 0, 0, 0.7, 0.55, 2.0), color: (lp) => (lp.y > -0.25 ? PAINT.cream : PAINT.teal), mat: [0, 0, 0, 1] });
  g.add(new THREE.CylinderGeometry(0.69, 0.69, 0.06, 12, 1), { m: M(0, 0.25, 0, 0, 0, 0, 1, 1, 2.9), color: C(0xb48a5a), mat: [0, 0, 0, 1] });
  g.add(new THREE.CylinderGeometry(0.04, 0.05, 3.6, 5), { m: M(0, 2.0, 0.3), color: C(0xd8c4a0), mat: [0, 0, 0, 1] });
  // mainsail and jib: cream with a red band
  g.tris([0, 0.6, 0.25, 0, 3.7, 0.3, 0, 0.6, -1.5], [PAINT.cream, PAINT.cream, PAINT.cream], [0, 0.6, 0, 1]);
  g.tris([0, 0.95, -0.2, 0, 1.25, -0.2, 0, 0.85, -1.2], [PAINT.red, PAINT.red, PAINT.red], [0, 0.6, 0, 1]);
  g.tris([0, 0.7, 0.4, 0, 3.3, 0.33, 0, 0.6, 1.8], [PAINT.cream, PAINT.cream, PAINT.cream], [0, 0.6, 0, 1]);
  g.tris([0, 3.7, 0.3, 0, 3.4, 0.3, 0, 3.55, -0.3], [PAINT.red, PAINT.red, PAINT.red], [0, 0, 0, 1]);
}

function buoy(g: Geo): void {
  g.add(new THREE.SphereGeometry(0.35, 10, 6), { m: M(0, 0.05, 0), color: (lp) => (lp.y > 0.05 ? PAINT.red : PAINT.cream), mat: [0, 0, 0, 1] });
  g.add(new THREE.ConeGeometry(0.2, 0.7, 6, 1, true), { m: M(0, 0.6, 0), color: (lp) => (lp.y > 0.1 ? PAINT.red : PAINT.cream), mat: [0, 0, 0, 1] });
  g.add(new THREE.CylinderGeometry(0.015, 0.015, 0.4, 4), { m: M(0, 1.1, 0), color: DARK, mat: [0, 0, 0, 1] });
  g.add(new THREE.OctahedronGeometry(0.07, 0), { m: M(0, 1.32, 0), color: PAINT.yellow, mat: [0, 1, 0, 1] });
}

function butterfly(g: Geo): void {
  g.add(new THREE.CylinderGeometry(0.004, 0.004, 0.035, 3), { m: M(0, 0, 0, Math.PI / 2, 0, 0), color: DARK, mat: [0, 0, 0, 1] });
  for (const s of [-1, 1]) {
    g.tris([0, 0, 0.012, s * 0.04, 0.0, 0.035, s * 0.045, 0, 0.0, 0, 0, -0.005, s * 0.035, 0, -0.005, s * 0.025, 0, -0.03], [[1, 1, 1], [1, 1, 1], [0.85, 0.85, 0.85], [1, 1, 1], [0.85, 0.85, 0.85], [0.7, 0.7, 0.7]], [s, 0, 0, 1]);
  }
}

function firefly(g: Geo): void {
  g.add(new THREE.OctahedronGeometry(0.018, 0), { color: [1, 0.95, 0.5], mat: [0, 1, 0, 1] });
}

export function lifeGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  const parts = [gullSitting, gullGliding, sailboat, buoy, butterfly, firefly];
  parts.forEach((f, i) => { g.variant = i; f(g); });
  return g.build();
}
