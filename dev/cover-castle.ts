// The castle on Lowtide's cover: built with the game's own molds and brushes (see pictures.mjs).
import type { Builder } from "../src/game/builder";
import type { ThingKind } from "../src/core/catalog";

const TAU = Math.PI * 2;
type P = [number, number];

export function coverCastle(b: Builder): void {
  const u = b.sim.moldInfo("bucket", 1).radius / 0.32, cx = 0, cz = -1.5;
  // A broad hill for the inner castle, one step above the outer court.
  b.path("trench", b.ring(cx, cz, 3.05 * u, 3.05 * u, 80), 0.24 * u, 3);
  // Outer wall: eight towers, spires and domes by turns, walls between, a gate towards the land.
  const R = 2.28 * u, n = 8, at = (k: number, r = R): P => [cx + Math.cos((k / n) * TAU - Math.PI / 2 + Math.PI / n) * r, cz + Math.sin((k / n) * TAU - Math.PI / 2 + Math.PI / n) * r];
  for (let k = 0; k < n; k++) {
    const a = at(k), c = at((k + 1) % n), len = Math.hypot(c[0] - a[0], c[1] - a[1]), ex = (c[0] - a[0]) / len, ez = (c[1] - a[1]) / len;
    if (k === n - 1) continue;                       // the gate's side
    for (const t of [0.3, 0.7]) b.mold("wallblock", a[0] + ex * len * t, a[1] + ez * len * t, 0.9, -Math.atan2(ez, ex));
  }
  for (let k = 0; k < n; k++) {
    const [x, z] = at(k);
    if (k % 2) { b.mold("bucket", x, z, 1); b.mold("bucket", x, z, 0.62); b.mold("dome", x, z, 0.52); }
    else { b.mold("square", x, z, 1); b.mold("bucket", x, z, 0.8); b.mold("spire", x, z, 0.62); }
  }
  // The gatehouse: two slim towers and an arch of wall with a doorway through it.
  const g = cz - R * Math.cos(Math.PI / n);
  b.mold("wallblock", cx, g, 0.8);
  b.mold("wallblock", cx, g, 0.62);
  b.mold("door", cx, g, 1.25);
  // The inner castle: a hall on a hill, four high towers round it, a great round tower on top.
  b.mold("mesa", cx, cz, 1.9);
  const q = 0.98 * u;
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as P[]) {
    const x = cx + sx * q, z = cz + sz * q;
    b.mold("square", x, z, 1);
    b.mold("bucket", x, z, 0.8);
    b.mold("spire", x, z, 0.66);
  }
  b.mold("keep", cx, cz, 1.2);
  b.mold("square", cx, cz, 0.8);
  b.mold("bucket", cx, cz, 0.66);
  b.mold("spire", cx, cz, 0.56);
  b.mold("stairs", cx, cz - 1.42 * u, 1.05, Math.PI / 2);
  for (const s of [-1, 1]) for (const f of [-1, 1]) b.mold("window", cx + s * 0.3, cz + f * 0.52 * u, 0.8);
  // A causeway over the moat, smoothed and patted.
  const cw: P[] = [[cx, g - 0.25 * u], [cx, g - 1.5 * u]];
  b.path("pour", cw, 0.27 * u, 3); b.path("smooth", cw, 0.3 * u, 2); b.path("pat", cw, 0.28 * u, 2);
  b.thing("flag", cx, cz, 3, 0, 1.25);
  for (let k = 0; k < n; k += 2) { const [x, z] = at(k); b.thing("pinwheel", x, z, (k / 2) % 2); }
  for (const s of [-1, 1]) { b.thing("torch", cx + s * 0.52 * u, g - 0.5 * u, 1); b.thing("torch", cx + s * 0.52 * u, g - 1.5 * u, 0); }
  // Shells set along the outside of the moat, a garden round the castle.
  for (let k = 0; k < 26; k++) {
    const a = (k / 26) * TAU + 0.1; if (Math.abs(a - Math.PI * 1.5) < 0.24) continue;
    b.thing("shell_small", cx + Math.cos(a) * 3.5 * u, cz + Math.sin(a) * 3.5 * u, k % 4, a * 3);
  }
  const garden: ThingKind[] = ["poppies", "daisies", "thrift", "sea_lavender", "shrub"];
  for (let k = 0; k < 15; k++) {
    const a = (k / 15) * TAU + 0.35; if (Math.abs(a - Math.PI * 1.5) < 0.3 || (a > 0.7 && a < 2.4)) continue;
    b.thing(garden[k % 5], cx + Math.cos(a) * 3.95 * u, cz + Math.sin(a) * 3.8 * u, k % 3, a);
  }
  b.thing("coral_fan", cx + 2.4, cz + 3.7, 0, 0.4); b.thing("coral_dome", cx - 2.2, cz + 3.8, 1, 1); b.thing("beach_ball", cx - 3.9, cz - 2.6, 0, 0.6);
}
