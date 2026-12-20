// The sand: the plot (a grid displaced by the ground texture) and the beach around it (from the
// beach profile, joined to the plot's edge vertex for vertex), plus the plot's water surface and
// the far sea. Geometry only depends on the beach and the quality; everything that moves lives
// in textures and uniforms.
import * as THREE from "three";
import { HALF, LENGTH, N, NZ, SIZE, Z_MAX, Z_MID, Z_MIN } from "../core/constants";
import { beachProfile } from "../core/beachProfile";
import type { BeachId } from "../core/catalog";
import type { Shared } from "./uniforms";
import { qualityDefines } from "./uniforms";
import { beachFragment, beachVertex, plotFragment, plotVertex } from "./shaders/sand";
import { plotWaterFragment, plotWaterVertex, seaFragment, seaVertex } from "./shaders/water";
import { TILE_CELLS } from "./shaders/common";
import { createRiver } from "./river";

/** How far the beach reaches around the plot (m). */
export const BEACH_X = 64;
export const BEACH_BACK = -44;
export const BEACH_FRONT = HALF + 72;

/** Vertex coordinates across the plot (x): M segments from -HALF to +HALF. */
export function plotCoords(M: number): number[] {
  const out: number[] = [];
  for (let k = 0; k <= M; k++) out.push(k === M ? HALF : -HALF + (k * SIZE) / M);
  return out;
}
/** Vertex coordinates along the plot (z), at the spacing M segments give across it: from Z_MIN to Z_MAX. */
export function plotCoordsZ(M: number): number[] {
  const MZ = (M * NZ) / N;
  const out: number[] = [];
  for (let k = 0; k <= MZ; k++) out.push(k === MZ ? Z_MAX : Z_MIN + (k * LENGTH) / MZ);
  return out;
}

/** Coordinates growing geometrically from `from` towards `to` (exclusive of from), first step `step`. */
function grow(from: number, to: number, step: number, g: number): number[] {
  const out: number[] = [];
  const dir = Math.sign(to - from);
  let x = from, s = step;
  while (Math.abs(to - x) > 1e-6) {
    x += dir * s;
    if (dir * (x - to) > -s * 0.4) x = to;
    out.push(x);
    s *= g;
  }
  return out;
}

function gridIndex(nx: number, nz: number, skip?: (i: number, j: number) => boolean): THREE.BufferAttribute {
  const idx: number[] = [];
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      if (skip && skip(i, j)) continue;
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const arr = nx * nz > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
  return new THREE.BufferAttribute(arr, 1);
}

/** A flat grid over the plot, M segments across (and as many along as keep its quads square). */
export function plotGeometry(M: number): THREE.BufferGeometry {
  const cx = plotCoords(M), cz = plotCoordsZ(M);
  const nx = cx.length, nz = cz.length;
  const pos = new Float32Array(nx * nz * 3);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const o = (j * nx + i) * 3;
    pos[o] = cx[i]; pos[o + 1] = 0; pos[o + 2] = cz[j];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(gridIndex(nx, nz));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, Z_MID), Math.hypot(HALF, LENGTH / 2) * 1.15);
  return g;
}

/** The beach around the plot, with a hole exactly where the plot is. */
export function beachGeometry(beach: BeachId, M: number, coarse: boolean): THREE.BufferGeometry {
  const innerX = plotCoords(M), innerZ = plotCoordsZ(M);
  const step = SIZE / M, gr = coarse ? 1.16 : 1.1;
  const left = grow(-HALF, -BEACH_X, step, gr).reverse();
  const right = grow(HALF, BEACH_X, step, gr);
  const back = grow(Z_MIN, BEACH_BACK, step, gr).reverse();
  const front = grow(Z_MAX, BEACH_FRONT, step, gr);
  const xs = [...left, ...innerX, ...right];
  const zs = [...back, ...innerZ, ...front];
  const nx = xs.length, nz = zs.length;
  const i0 = left.length, i1 = left.length + innerX.length - 1;
  const j0 = back.length, j1 = back.length + innerZ.length - 1;
  const inside = (i: number, j: number) => i > i0 && i < i1 && j > j0 && j < j1;
  const pos = new Float32Array(nx * nz * 3);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const o = (j * nx + i) * 3;
    pos[o] = xs[i]; pos[o + 2] = zs[j];
    pos[o + 1] = inside(i, j) ? 0 : beachProfile(beach, xs[i], zs[j]);
  }
  // Normals from the neighbours in the grid.
  const nor = new Float32Array(nx * nz * 3);
  const y = (i: number, j: number) => pos[(j * nx + i) * 3 + 1];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    if (inside(i, j)) { nor[(j * nx + i) * 3 + 1] = 1; continue; }
    const il = Math.max(0, i - 1), ir = Math.min(nx - 1, i + 1);
    const jd = Math.max(0, j - 1), ju = Math.min(nz - 1, j + 1);
    // Inside the hole the heights are fake; use one-sided differences there.
    const L = inside(il, j) ? i : il, R = inside(ir, j) ? i : ir;
    const D = inside(i, jd) ? j : jd, U = inside(i, ju) ? j : ju;
    const dx = xs[R] - xs[L] || 1, dz = zs[U] - zs[D] || 1;
    const sx = (y(R, j) - y(L, j)) / dx, sz = (y(i, U) - y(i, D)) / dz;
    const len = Math.sqrt(sx * sx + 1 + sz * sz);
    const o = (j * nx + i) * 3;
    nor[o] = -sx / len; nor[o + 1] = 1 / len; nor[o + 2] = -sz / len;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  // Skip the quads inside the plot: quad (i, j) spans xs[i]..xs[i+1].
  g.setIndex(gridIndex(nx, nz, (i, j) => i >= i0 && i < i1 && j >= j0 && j < j1));
  g.computeBoundingSphere();
  return g;
}

/** The far sea: a grid fine near the shore, coarse out to the horizon, with the bed height per vertex. */
export function seaGeometry(beach: BeachId, coarse: boolean): THREE.BufferGeometry {
  const k = coarse ? 2.6 : 1;
  const near = HALF + 14;
  // Rows and columns run exactly along the plot's sides and its seaward edge: there the sea's
  // vertices take the plot's own water level, so the two surfaces meet without a step (which would
  // show as a thin line along the edge, the plot's water and the sea overlapping or leaving a gap).
  const xr = [0, ...grow(0, HALF, 0.22 * k, 1.0), ...grow(HALF, near, 0.22 * k, 1.0), ...grow(near, 3000, 0.22 * k * 1.5, coarse ? 1.13 : 1.07)];
  const xs = [...xr.slice(1).map((x) => -x).reverse(), ...xr];
  const z0 = HALF - 7;
  // Up the beach too, in coarse rows: a high tide stands as a thin sheet on the flat berm beside and
  // behind the plot and has to end where the ground rises, not where the grid does.
  const zBack = HALF - 30;
  const zFine = Z_MAX + 1.5;
  const zs = [zBack, ...grow(zBack, z0, 0.6 * k, 1.0), ...grow(z0, Z_MAX, 0.14 * k, 1.0), ...grow(Z_MAX, zFine, 0.14 * k, 1.0), ...grow(zFine, HALF + 3000, 0.14 * k * 1.3, coarse ? 1.11 : 1.055)];
  const nx = xs.length, nz = zs.length;
  const pos = new Float32Array(nx * nz * 3);
  const bed = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const o = j * nx + i;
    pos[o * 3] = xs[i]; pos[o * 3 + 1] = 0; pos[o * 3 + 2] = zs[j];
    const far = Math.abs(xs[i]) > 400 || zs[j] > 600;
    bed[o] = far ? -60 : beachProfile(beach, xs[i], zs[j]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("bed", new THREE.BufferAttribute(bed, 1));
  g.setIndex(gridIndex(nx, nz));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 1500), 4000);
  return g;
}

export interface Terrain {
  group: THREE.Group;
  plot: THREE.Mesh;
  beach: THREE.Mesh;
  water: THREE.Mesh;
  sea: THREE.Mesh;
  /** Rebuild geometry for a beach and a quality (0..2). */
  build(beach: BeachId, q: number): void;
  /** Redraw the plot's mesh at the given step per tile (plotdata.ts) if the version moved. */
  setTiles(tiles: Float32Array, version: number): void;
  /** Where the simulated water ends (sim.sea.edge): the plot's water mesh is drawn only that far. */
  setEdge(edge: number): void;
  dispose(): void;
}

export function createTerrain(u: Shared): Terrain {
  const premul = {
    transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  } as const;
  const plotMat = new THREE.ShaderMaterial({ vertexShader: plotVertex, fragmentShader: plotFragment, uniforms: u });
  const beachMat = new THREE.ShaderMaterial({ vertexShader: beachVertex, fragmentShader: beachFragment, uniforms: u });
  const waterU = { ...u, uGridStep: { value: SIZE / 256 } };
  const waterMat = new THREE.ShaderMaterial({ vertexShader: plotWaterVertex, fragmentShader: plotWaterFragment, uniforms: waterU, ...premul });
  const seaMat = new THREE.ShaderMaterial({ vertexShader: seaVertex, fragmentShader: seaFragment, uniforms: u, ...premul });

  const group = new THREE.Group();
  group.name = "lowtide-terrain";
  const plot = new THREE.Mesh(new THREE.BufferGeometry(), plotMat);
  const beach = new THREE.Mesh(new THREE.BufferGeometry(), beachMat);
  const water = new THREE.Mesh(new THREE.BufferGeometry(), waterMat);
  const sea = new THREE.Mesh(new THREE.BufferGeometry(), seaMat);
  plot.name = "plot"; beach.name = "beach"; water.name = "plot-water"; sea.name = "sea";
  for (const m of [plot, beach, water, sea]) { m.frustumCulled = false; m.matrixAutoUpdate = false; }
  water.renderOrder = 2;
  sea.renderOrder = 1;
  group.add(plot, beach, sea, water);
  // The delta's river outside the plot.
  const river = createRiver(u);
  group.add(river.mesh);

  let built = "";
  const FINE_M = N * 2, FINE_MZ = NZ * 2;   // fine grid segments across and along
  const TF = TILE_CELLS * 2;   // fine segments per tile
  let fine: THREE.BufferGeometry | null = null;
  let tilesBuilt = -1;
  // The plot's water mesh (rows from Z_MIN, row by row in its index list) is drawn only out to a row
  // past the simulated water's edge: beyond it the sea is drawn, and those vertices would cost
  // (the water's vertex shader is a heavy one) without showing.
  let waterM = 0, edgeNow = HALF;
  const clipWater = () => {
    if (!waterM) return;
    const step = SIZE / waterM, rowsZ = (waterM * NZ) / N;
    const rows = Math.min(rowsZ, Math.ceil((edgeNow - Z_MIN) / step + 1e-6) + 1);
    water.geometry.setDrawRange(0, rows * waterM * 6);
  };
  return {
    group, plot, beach, water, sea,
    setEdge(edge) {
      if (edge === edgeNow) return;
      edgeNow = edge;
      clipWater();
    },
    setTiles(tiles, version) {
      if (!fine || version === tilesBuilt) return;
      tilesBuilt = version;
      const idx = fine.index!;
      const arr = idx.array as Uint32Array;
      const V = FINE_M + 1;
      const TX = FINE_M / TF, TZ = FINE_MZ / TF;
      let n = 0;
      for (let ty = 0; ty < TZ; ty++) for (let tx = 0; tx < TX; tx++) {
        const s = Math.max(1, Math.min(TF, tiles[ty * TX + tx] | 0));
        for (let j = ty * TF; j < (ty + 1) * TF; j += s) for (let i = tx * TF; i < (tx + 1) * TF; i += s) {
          const a = j * V + i, b = a + s, c = a + s * V, d = c + s;
          arr[n++] = a; arr[n++] = c; arr[n++] = b;
          arr[n++] = b; arr[n++] = c; arr[n++] = d;
        }
      }
      idx.clearUpdateRanges();
      idx.addUpdateRange(0, n);
      idx.needsUpdate = true;
      fine.setDrawRange(0, n);
    },
    build(id, q) {
      river.setBeach(id === "delta");
      const key = id + q;
      if (key === built) return;
      const qualityChanged = built.slice(-1) !== String(q);
      built = key;
      // The plot's mesh: one fine grid (two vertices per cell) on every level, drawn tile by tile at
      // the density each tile's sand needs (setTiles). Built once; only its index list changes.
      const MW = q === 0 ? 128 : 256;
      const t0 = performance.now();
      if (!fine) {
        fine = plotGeometry(FINE_M);
        fine.setIndex(new THREE.BufferAttribute(new Uint32Array(FINE_M * FINE_MZ * 6), 1));
        fine.setDrawRange(0, 0);
        plot.geometry.dispose(); plot.geometry = fine;
        tilesBuilt = -1;
      }
      // The beach joins the plot's edge every 8 cm (the plot's edge tiles are never coarser).
      beach.geometry.dispose(); beach.geometry = beachGeometry(id, FINE_M / 4, q === 0);
      water.geometry.dispose(); water.geometry = plotGeometry(MW);
      waterU.uGridStep.value = SIZE / MW;
      waterM = MW; clipWater();
      sea.geometry.dispose(); sea.geometry = seaGeometry(id, q === 0);
      if (qualityChanged) {
        for (const m of [plotMat, beachMat, waterMat, seaMat]) { m.defines = qualityDefines(q); m.needsUpdate = true; }
      }
      if (import.meta.env?.DEV) console.debug(`[render] terrain ${id} q${q} built in ${(performance.now() - t0).toFixed(0)} ms`);
    },
    dispose() {
      river.dispose();
      for (const m of [plot, beach, water, sea]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
      fine = null;
    },
  };
}
