// The simulation's grids as textures: ground (and the untouched base), surface normals with
// moisture and packing, water, the smoothed ground (bicubic at twice the resolution, with its
// slope: what the plot's mesh and shading use) and the baked shade (shadows and occlusion).
// Ground textures update only where the simulation says something changed; water every frame
// while it moves, and then only the rectangle of cells whose water changed (the sea bed beyond
// the beach lies under standing water that mostly doesn't).
import * as THREE from "three";
import { CELL, CELLS, N, NZ } from "../core/constants";
import type { Sim } from "../core/contracts";
import type { Shared } from "./uniforms";
import { faceFragment, shadeFragment, shadeVertex, smoothFragment } from "./shaders/shade";
import { TILE_CELLS } from "./shaders/common";
import { DRAWN_REACH, drawnHeights } from "./display";

/** Tiles across and along the plot (the plot mesh is drawn tile by tile, see terrain.ts). */
export const TILES_X = N / TILE_CELLS, TILES_Z = NZ / TILE_CELLS;

export interface PlotData {
  heightTex: THREE.DataTexture;
  surfaceTex: THREE.DataTexture;
  waterTex: THREE.DataTexture;
  siltTex: THREE.DataTexture;
  /** Highest ground anywhere on the plot (m). */
  readonly maxHeight: number;
  /** Pull changes from the sim into the textures. full: everything. Returns true if the ground changed. */
  sync(gl: THREE.WebGLRenderer, full: boolean, waterEvery: number): boolean;
  /** Re-bake shadows and occlusion if the ground or the sun moved. */
  bakeShade(gl: THREE.WebGLRenderer, sunMoved: boolean): void;
  setShadeQuality(q: number): void;
  /** Start compiling the bakes' shaders (renderer warmUp). */
  warmUp(compile: (o: THREE.Object3D, cam: THREE.Camera, rt: THREE.WebGLRenderTarget | null) => Promise<unknown>): Promise<unknown>;
  /** The plot mesh's step per tile (in half cells: 1 full detail, 2, 4, 8 or 16), TILES_X x TILES_Z, row-major. */
  readonly tiles: Float32Array;
  /** Counts up whenever `tiles` changed. */
  readonly tilesVersion: number;
  dispose(): void;
}

export function createPlotData(sim: Sim, u: Shared): PlotData {
  const f = sim.fields;
  const height = new Float32Array(CELLS * 2);
  /** The ground as drawn (display.ts): the foot rings of pressed faces put back. */
  const drawn = new Float32Array(CELLS);
  const surface = new Uint8Array(CELLS * 4);
  const water = new Float32Array(CELLS * 4);
  /** The silt as last uploaded (the sim's own array keeps changing under it). */
  const silt = new Float32Array(CELLS);

  const mk = (data: ArrayBufferView, format: THREE.PixelFormat, type: THREE.TextureDataType, filter: THREE.MagnificationTextureFilter) => {
    const t = new THREE.DataTexture(data as any, N, NZ, format, type);
    t.magFilter = filter;
    t.minFilter = filter as THREE.MinificationTextureFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  };
  const heightTex = mk(height, THREE.RGFormat, THREE.FloatType, THREE.NearestFilter);
  const surfaceTex = mk(surface, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter);
  const waterTex = mk(water, THREE.RGBAFormat, THREE.FloatType, THREE.NearestFilter);
  const siltTex = mk(silt, THREE.RedFormat, THREE.FloatType, THREE.NearestFilter);
  // The same data again, never drawn with: the source for uploading part of a texture
  // (copyTextureToTexture reads a texture's data from memory only while it has never been uploaded).
  const stage = (data: ArrayBufferView, format: THREE.PixelFormat) => new THREE.DataTexture(data as any, N, NZ, format, THREE.FloatType);
  const waterStage = stage(water, THREE.RGBAFormat), siltStage = stage(silt, THREE.RedFormat);
  const region = new THREE.Box2(), at = new THREE.Vector2();

  // ---- Mesh density per tile, from what the sand holds: full (two vertices per cell) where it is
  // built, packed or steep, coarser where it is gently shaped, very coarse on untouched sand. The
  // same on every quality level (only high spends full density on gently built sand too), so a wall
  // is a wall everywhere. Recomputed for the tiles a change touches.
  const tiles = new Float32Array(TILES_X * TILES_Z).fill(16);
  const tilesTex = new THREE.DataTexture(tiles, TILES_X, TILES_Z, THREE.RedFormat, THREE.FloatType);
  tilesTex.magFilter = tilesTex.minFilter = THREE.NearestFilter;
  tilesTex.generateMipmaps = false;
  tilesTex.needsUpdate = true;
  u.uTiles.value = tilesTex;
  let tilesVersion = 0;
  let tileQ = 1;
  function tileStepOf(tx: number, ty: number): number {
    // How far the sand bends (the second difference along x and z, m per cell²): a straight slope
    // needs no vertices, a step or an edge needs them all. A quad n cells wide misses a bend c by
    // about c n² / 8; the coarse steps stay within a few mm.
    const g = f.ground, b = f.base, p = f.pack;
    const M = 2;   // margin (cells): the vertex snapping looks a cell or two out
    const i0 = Math.max(1, tx * TILE_CELLS - M), i1 = Math.min(N - 2, (tx + 1) * TILE_CELLS - 1 + M);
    const j0 = Math.max(1, ty * TILE_CELLS - M), j1 = Math.min(NZ - 2, (ty + 1) * TILE_CELLS - 1 + M);
    let need = 16;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const k = j * N + i, gk = 2 * g[k];
        const c = Math.max(Math.abs(g[k + 1] + g[k - 1] - gk), Math.abs(g[k + N] + g[k - N] - gk));
        if (c > 0.016 || (p[k] > 0.3 && c > 0.006)) return 1;
        // (Untouched sand, the sea bed's ripples included, never needs more than a vertex per 8 cm.)
        if (c > 0.004 && Math.abs(g[k] - b[k]) > 0.002) need = Math.min(need, 2);
        else if (c > 0.00025) need = Math.min(need, 4);
      }
    }
    if (need === 2 && tileQ === 2) need = 1;
    // The outermost ring meets the beach, whose edge has a vertex every 8 cm.
    if (tx === 0 || ty === 0 || tx === TILES_X - 1 || ty === TILES_Z - 1) need = Math.min(need, 4);
    return need;
  }
  function updateTiles(i0: number, j0: number, i1: number, j1: number): void {
    const t0x = Math.max(0, Math.floor((i0 - 2) / TILE_CELLS)), t1x = Math.min(TILES_X - 1, Math.floor((i1 + 2) / TILE_CELLS));
    const t0y = Math.max(0, Math.floor((j0 - 2) / TILE_CELLS)), t1y = Math.min(TILES_Z - 1, Math.floor((j1 + 2) / TILE_CELLS));
    let changed = false;
    for (let ty = t0y; ty <= t1y; ty++) for (let tx = t0x; tx <= t1x; tx++) {
      const st = tileStepOf(tx, ty);
      if (tiles[ty * TILES_X + tx] !== st) { tiles[ty * TILES_X + tx] = st; changed = true; }
    }
    if (changed) { tilesVersion++; tilesTex.needsUpdate = true; }
  }

  u.uHeight.value = heightTex;
  u.uSurface.value = surfaceTex;
  u.uWater.value = waterTex;
  u.uSilt.value = siltTex;

  let maxHeight = 0, maxAt = 0;
  /** The highest drawn cell, after the drawn heights changed inside the rectangle (inclusive). */
  function updateMax(i0: number, j0: number, i1: number, j1: number): void {
    let mx = -10, at = 0;
    for (let j = j0; j <= j1; j++) for (let k = j * N + i0, e = j * N + i1; k <= e; k++) if (drawn[k] > mx) { mx = drawn[k]; at = k; }
    const ai = maxAt % N, aj = (maxAt - ai) / N;
    // Higher than the top so far, or the top itself was in there (and may have come down): look everywhere.
    if (mx >= maxHeight) { maxHeight = mx; maxAt = at; return; }
    if (ai < i0 || ai > i1 || aj < j0 || aj > j1) return;
    mx = -10;
    for (let k = 0; k < CELLS; k++) if (drawn[k] > mx) { mx = drawn[k]; at = k; }
    maxHeight = mx; maxAt = at;
  }
  let shadeDirty = true;
  // Cells whose smoothed ground needs baking again (inclusive), or null.
  let smoothDirty: { i0: number; j0: number; i1: number; j1: number } | null = { i0: 0, j0: 0, i1: N - 1, j1: NZ - 1 };
  const markSmooth = (i0: number, j0: number, i1: number, j1: number) => {
    if (!smoothDirty) smoothDirty = { i0, j0, i1, j1 };
    else smoothDirty = { i0: Math.min(smoothDirty.i0, i0), j0: Math.min(smoothDirty.j0, j0), i1: Math.max(smoothDirty.i1, i1), j1: Math.max(smoothDirty.j1, j1) };
  };
  let frame = 0;
  let waterWas = true;

  // The ground and which cells are packed (what the drawn heights and the mesh density depend on:
  // packing over 0.5 and over 0.3), as last drawn: a change that only wets, dries or packs the sand
  // a little (the sea lapping at the beach) leaves heights, normals and mesh as they are and needs
  // only its moisture and packing.
  const seenG = new Float32Array(CELLS);
  const seenP = new Uint8Array(CELLS);
  const packBits = (v: number) => (v >= 0.5 ? 1 : 0) | (v > 0.3 ? 2 : 0);
  function seeAll(): void {
    seenG.set(f.ground);
    const p = f.pack;
    for (let k = 0; k < CELLS; k++) seenP[k] = packBits(p[k]);
  }
  /**
   * The cells of the rectangle whose ground or packed-or-not changed since they were last drawn
   * (their bounding box), or null. The sim's rectangle holds every cell that changed at all: the
   * sea wetting the shore and a crumb sliding off a tower far away make one big rectangle.
   */
  const shape = { i0: 0, j0: 0, i1: 0, j1: 0 };
  function shapeChanges(i0: number, j0: number, i1: number, j1: number): typeof shape | null {
    const g = f.ground, p = f.pack;
    let a0 = N, a1 = -1, b0 = NZ, b1 = -1;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0, k = j * N + i0; i <= i1; i++, k++) {
        const pk = packBits(p[k]);
        if (g[k] !== seenG[k] || pk !== seenP[k]) {
          seenG[k] = g[k]; seenP[k] = pk;
          if (i < a0) a0 = i;
          if (i > a1) a1 = i;
          if (j < b0) b0 = j;
          b1 = j;
        }
      }
    }
    if (a1 < 0) return null;
    shape.i0 = a0; shape.j0 = b0; shape.i1 = a1; shape.j1 = b1;
    return shape;
  }

  /** Moisture and packing only, over the cells round a change (as updateRect with `all` writes them). */
  function updateSoil(i0: number, j0: number, i1: number, j1: number): void {
    const m = f.moist, p = f.pack;
    for (let j = Math.max(0, j0 - 1); j <= Math.min(NZ - 1, j1 + 1); j++) {
      for (let i = Math.max(0, i0 - 1); i <= Math.min(N - 1, i1 + 1); i++) {
        const k = j * N + i, o = k * 4;
        surface[o + 2] = Math.round(Math.min(1, Math.max(0, m[k])) * 255);
        surface[o + 3] = Math.round(Math.min(1, Math.max(0, p[k])) * 255);
      }
    }
  }

  /** The surface normal of cell (i, j) from the drawn heights, by central differences (one-sided at the edge). */
  const inv = 1 / (2 * CELL);
  function normalAt(i: number, j: number): void {
    const g = drawn, k = j * N + i;
    const l = i > 0 ? g[k - 1] : g[k], r = i < N - 1 ? g[k + 1] : g[k];
    const d = j > 0 ? g[k - N] : g[k], uu = j < NZ - 1 ? g[k + N] : g[k];
    const sx = (i > 0 && i < N - 1) ? inv : inv * 2, sz = (j > 0 && j < NZ - 1) ? inv : inv * 2;
    const nx = -(r - l) * sx, nz = -(uu - d) * sz;
    const len = Math.sqrt(nx * nx + 1 + nz * nz);
    const o = k * 4;
    surface[o] = Math.round((nx / len * 0.5 + 0.5) * 255);
    surface[o + 1] = Math.round((nz / len * 0.5 + 0.5) * 255);
  }
  /** Cells whose drawn height changed in the last updateRect. */
  const changedCells = new Int32Array(CELLS);

  /**
   * Heights (and normals, with moisture and packing when `all`) of a rectangle. Without `all` only
   * the normals round the cells whose drawn height changed are worked out again (the others come
   * out as they are; updateSoil keeps moisture and packing). Returns true if the ground itself
   * changed (not only moisture or packing).
   */
  function updateRect(i0: number, j0: number, i1: number, j1: number, all: boolean): boolean {
    const b = f.base, m = f.moist, p = f.pack;
    drawnHeights(f.ground as Float32Array, p as Float32Array, drawn, i0, j0, i1, j1);
    const g = drawn;
    let moved = false, nc = 0;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const k = j * N + i;
        if (height[k * 2] !== g[k] || height[k * 2 + 1] !== b[k]) { moved = true; changedCells[nc++] = k; }
        height[k * 2] = g[k];
        height[k * 2 + 1] = b[k];
      }
    }
    if (!all) {
      for (let c = 0; c < nc; c++) {
        const k = changedCells[c], i = k % N, j = (k - i) / N;
        normalAt(i, j);
        if (i > 0) normalAt(i - 1, j);
        if (i < N - 1) normalAt(i + 1, j);
        if (j > 0) normalAt(i, j - 1);
        if (j < NZ - 1) normalAt(i, j + 1);
      }
      return moved;
    }
    for (let j = Math.max(0, j0 - 1); j <= Math.min(NZ - 1, j1 + 1); j++) {
      for (let i = Math.max(0, i0 - 1); i <= Math.min(N - 1, i1 + 1); i++) {
        const k = j * N + i, o = k * 4;
        normalAt(i, j);
        surface[o + 2] = Math.round(Math.min(1, Math.max(0, m[k])) * 255);
        surface[o + 3] = Math.round(Math.min(1, Math.max(0, p[k])) * 255);
      }
    }
    return moved;
  }

  // Changes smaller than these are not worth sending (depth m, speed m/s, foam, silt): a cell is
  // only rewritten (and uploaded) once it has moved further than that from what was sent.
  const EPS_D = 2e-5, EPS_V = 2e-3, EPS_F = 2e-3, EPS_S = 2e-4;
  function syncWater(gl: THREE.WebGLRenderer, all: boolean): void {
    const w = f.water, vx = f.vx, vz = f.vz, fo = f.foam, si = f.silt;
    let i0 = N, i1 = -1, j0 = NZ, j1 = -1;
    for (let j = 0, k = 0; j < NZ; j++) {
      for (let i = 0; i < N; i++, k++) {
        const o = k * 4;
        if (all || Math.abs(w[k] - water[o]) > EPS_D || Math.abs(vx[k] - water[o + 1]) > EPS_V
          || Math.abs(vz[k] - water[o + 2]) > EPS_V || Math.abs(fo[k] - water[o + 3]) > EPS_F || Math.abs(si[k] - silt[k]) > EPS_S) {
          water[o] = w[k]; water[o + 1] = vx[k]; water[o + 2] = vz[k]; water[o + 3] = fo[k]; silt[k] = si[k];
          if (i < i0) i0 = i;
          if (i > i1) i1 = i;
          if (j < j0) j0 = j;
          j1 = j;
        }
      }
    }
    if (all) { waterTex.needsUpdate = true; siltTex.needsUpdate = true; return; }
    if (j1 < 0) return;
    region.min.set(i0, j0); region.max.set(i1 + 1, j1 + 1); at.set(i0, j0);
    gl.copyTextureToTexture(waterStage, waterTex, region, at);
    gl.copyTextureToTexture(siltStage, siltTex, region, at);
  }

  // ---- The smoothed ground: a full-screen pass (scissored to what changed) into a half-float target.
  // (Sizes are given by the plot's columns; rows follow in proportion.)
  let smoothRes = N * 2;
  const mkSmoothRT = (res: number) => new THREE.WebGLRenderTarget(res, (res * NZ) / N, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false,
    magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping,
  });
  let smoothRT = mkSmoothRT(smoothRes);
  const smoothMat = new THREE.ShaderMaterial({
    vertexShader: shadeVertex, fragmentShader: smoothFragment, uniforms: u, depthTest: false, depthWrite: false,
  });
  u.uSmooth.value = smoothRT.texture;
  // Which way built faces look: the same pass at one texel per cell, baked just before.
  const faceRT = mkSmoothRT(N);
  const faceMat = new THREE.ShaderMaterial({
    vertexShader: shadeVertex, fragmentShader: faceFragment, uniforms: u, depthTest: false, depthWrite: false,
  });
  u.uFace.value = faceRT.texture;

  // ---- The shade bake: a full-screen pass into a small texture.
  let shadeRes = N;
  let shadeRT = new THREE.WebGLRenderTarget(shadeRes, (shadeRes * NZ) / N, { type: THREE.UnsignedByteType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
  const shadeMat = new THREE.ShaderMaterial({
    vertexShader: shadeVertex,
    fragmentShader: shadeFragment,
    uniforms: { ...u, uMaxHeight: { value: 1 }, uSteps: { value: 48 }, uAoDirs: { value: 8 } },
    depthTest: false, depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shadeMat);
  quad.frustumCulled = false;
  const qScene = new THREE.Scene(); qScene.add(quad);
  const qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  u.uShade.value = shadeRT.texture;

  return {
    heightTex, surfaceTex, waterTex, siltTex,
    get maxHeight() { return maxHeight; },
    tiles,
    get tilesVersion() { return tilesVersion; },
    sync(gl, full, waterEvery) {
      frame++;
      let changed = false;
      const d = full ? { i0: 0, j0: 0, i1: N - 1, j1: NZ - 1 } : sim.takeDirty();
      if (full) { sim.takeDirty(); seeAll(); }
      if (d) {
        // (A change reaches the drawn heights of the cells around it.)
        const i0 = Math.max(0, d.i0 - DRAWN_REACH), j0 = Math.max(0, d.j0 - DRAWN_REACH);
        const i1 = Math.min(N - 1, d.i1 + DRAWN_REACH), j1 = Math.min(NZ - 1, d.j1 + DRAWN_REACH);
        // Moisture and packing wherever anything changed; heights and normals only round the cells
        // whose shape changed (elsewhere they come out as they are).
        let moved = false, shaped = false, si0 = i0, sj0 = j0, si1 = i1, sj1 = j1;
        if (full) moved = updateRect(i0, j0, i1, j1, true);
        else {
          updateSoil(i0, j0, i1, j1);
          const sh = shapeChanges(d.i0, d.j0, d.i1, d.j1);
          if (sh) {
            shaped = true;
            si0 = Math.max(0, sh.i0 - DRAWN_REACH); sj0 = Math.max(0, sh.j0 - DRAWN_REACH);
            si1 = Math.min(N - 1, sh.i1 + DRAWN_REACH); sj1 = Math.min(NZ - 1, sh.j1 + DRAWN_REACH);
            moved = updateRect(si0, sj0, si1, sj1, false);
          }
        }
        surfaceTex.needsUpdate = true;
        // (The mesh's density follows the shape too: ground and packing.)
        if (full || shaped) updateTiles(si0, sj0, si1, sj1);
        if (moved || full) {
          markSmooth(si0, sj0, si1, sj1);
          heightTex.needsUpdate = true;
          if (full) { maxHeight = -10; maxAt = 0; }
          updateMax(si0, sj0, si1, sj1);
          shadeDirty = true;
          changed = true;
        }
      }
      const active = sim.waterActive;
      if (full || ((active || waterWas) && frame % waterEvery === 0)) syncWater(gl, full);
      waterWas = active;
      return changed;
    },
    bakeShade(gl, sunMoved) {
      if (smoothDirty) {
        const d = smoothDirty;
        smoothDirty = null;
        const prev = gl.getRenderTarget();
        // Texels the changed cells reach: the wide slope looks 3 cells out, the smoothed ground two
        // and, along a wall, two more.
        const bake = (mat: THREE.ShaderMaterial, rt: THREE.WebGLRenderTarget, m: number) => {
          const k = rt.width / N;
          const x0 = Math.max(0, Math.floor((d.i0 - m) * k)), x1 = Math.min(rt.width, Math.ceil((d.i1 + 1 + m) * k));
          const y0 = Math.max(0, Math.floor((d.j0 - m) * k)), y1 = Math.min(rt.height, Math.ceil((d.j1 + 1 + m) * k));
          quad.material = mat;
          rt.scissor.set(x0, y0, x1 - x0, y1 - y0);
          rt.scissorTest = true;
          gl.setRenderTarget(rt);
          gl.render(qScene, qCam);
          rt.scissorTest = false;
        };
        bake(faceMat, faceRT, 4);
        bake(smoothMat, smoothRT, 5);
        gl.setRenderTarget(prev);
        quad.material = shadeMat;
      }
      if (!shadeDirty && !sunMoved) return;
      shadeDirty = false;
      shadeMat.uniforms.uMaxHeight.value = maxHeight + 0.01;
      const prev = gl.getRenderTarget();
      gl.setRenderTarget(shadeRT);
      gl.render(qScene, qCam);
      gl.setRenderTarget(prev);
    },
    warmUp(compile) {
      return Promise.all([compile(new THREE.Mesh(quad.geometry, faceMat), qCam, faceRT), compile(new THREE.Mesh(quad.geometry, smoothMat), qCam, smoothRT), compile(new THREE.Mesh(quad.geometry, shadeMat), qCam, shadeRT)]);
    },
    setShadeQuality(q) {
      if (q !== tileQ) { tileQ = q; updateTiles(0, 0, N - 1, NZ - 1); }
      // The smoothed ground at twice the grid on every level: the cut faces need it.
      const sres = N * 2;
      if (sres !== smoothRes) {
        smoothRes = sres;
        smoothRT.dispose();
        smoothRT = mkSmoothRT(sres);
        u.uSmooth.value = smoothRT.texture;
      }
      smoothDirty = { i0: 0, j0: 0, i1: N - 1, j1: NZ - 1 };
      const res = q === 0 ? N : N * 2;
      shadeMat.uniforms.uSteps.value = q === 0 ? 18 : q === 1 ? 36 : 52;
      shadeMat.uniforms.uAoDirs.value = q === 0 ? 4 : 8;
      if (res !== shadeRes) {
        shadeRes = res;
        shadeRT.dispose();
        shadeRT = new THREE.WebGLRenderTarget(res, (res * NZ) / N, { type: THREE.UnsignedByteType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
        u.uShade.value = shadeRT.texture;
      }
      shadeDirty = true;
    },
    dispose() {
      heightTex.dispose(); surfaceTex.dispose(); waterTex.dispose(); siltTex.dispose(); waterStage.dispose(); siltStage.dispose();
      shadeRT.dispose(); shadeMat.dispose(); quad.geometry.dispose();
      smoothRT.dispose(); smoothMat.dispose(); faceRT.dispose(); faceMat.dispose(); tilesTex.dispose();
    },
  };
}
