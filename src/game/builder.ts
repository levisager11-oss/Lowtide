// A small helper to build on a beach with code (challenge setups and the picks): brushes along
// paths, molds, things. Uses endless sand, outside the undo history.
import type { BrushKind, MoldId, ThingKind } from "../core/catalog";
import type { Sim } from "../core/contracts";

export interface Builder {
  sim: Sim;
  /** Press a mold (on whatever is there already). */
  mold(mold: MoldId, x: number, z: number, scale?: number, rot?: number): boolean;
  /** Draw a brush along a path of points, a number of passes. */
  path(kind: BrushKind, pts: [number, number][], radius: number, passes?: number, strength?: number, levelY?: number): void;
  /** Work a brush on one spot for a while. */
  dab(kind: BrushKind, x: number, z: number, radius: number, seconds: number, strength?: number): void;
  /** A closed ring of points (for moats and walls round a keep). */
  ring(cx: number, cz: number, rx: number, rz?: number, n?: number): [number, number][];
  /** Put a thing down; returns its id. */
  thing(kind: ThingKind, x: number, z: number, variant?: number, rot?: number, scale?: number): number;
  /** Many molds in a row from a to b. */
  row(mold: MoldId, a: [number, number], b: [number, number], count: number, scale?: number): void;
}

const FRAME = 1 / 30;

export function createBuilder(sim: Sim): Builder {
  const brushAt = (kind: BrushKind, x: number, z: number, radius: number, dirX: number, dirZ: number, strength: number, levelY?: number) =>
    sim.brush({ kind, x, z, radius, strength, dt: FRAME, dirX, dirZ, carried: Infinity, carriedMoist: 0.6, levelY });

  const self: Builder = {
    sim,
    mold(mold, x, z, scale = 1, rot = 0) {
      return sim.stamp({ mold, x, z, rot, scale, carried: Infinity }).ok;
    },
    path(kind, pts, radius, passes = 1, strength = 1, levelY) {
      for (let p = 0; p < passes; p++) {
        for (let s = 1; s < pts.length; s++) {
          const [ax, az] = pts[s - 1], [bx, bz] = pts[s];
          const len = Math.hypot(bx - ax, bz - az);
          if (len < 1e-6) continue;
          const dx = (bx - ax) / len, dz = (bz - az) / len;
          const steps = Math.max(1, Math.ceil(len / (radius * 0.5)));
          for (let k = 0; k <= steps; k++) {
            const u = k / steps;
            brushAt(kind, ax + (bx - ax) * u, az + (bz - az) * u, radius, dx, dz, strength, levelY);
          }
        }
      }
    },
    dab(kind, x, z, radius, seconds, strength = 1) {
      const n = Math.max(1, Math.round(seconds / FRAME));
      for (let k = 0; k < n; k++) brushAt(kind, x, z, radius, 0, 0, strength);
    },
    ring(cx, cz, rx, rz = rx, n = 32) {
      const out: [number, number][] = [];
      for (let k = 0; k <= n; k++) {
        const a = (k / n) * Math.PI * 2;
        out.push([cx + Math.cos(a) * rx, cz + Math.sin(a) * rz]);
      }
      return out;
    },
    thing(kind, x, z, variant = 0, rot = 0, scale = 1) {
      return sim.addThing({ kind, variant, x, z, rot, scale });
    },
    row(mold, a, b, count, scale = 1) {
      for (let k = 0; k < count; k++) {
        const u = count === 1 ? 0.5 : k / (count - 1);
        const rot = Math.atan2(b[1] - a[1], b[0] - a[0]);
        self.mold(mold, a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, scale, -rot);
      }
    },
  };
  return self;
}
