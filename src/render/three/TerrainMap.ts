import * as THREE from 'three';
import type { TilesRenderer } from '3d-tiles-renderer';
import type { GOOGLE_3D } from '../../data/google3d';
import type { WorldMap } from '../../world/WorldMap';
import { GroundGrid } from './GroundGrid';
import { packBridges } from './deckImage';
import { groundImage, offGround, packFootprints } from './groundImage';
import type { Footprints } from './groundImage';
import type { TerrainReply, TerrainRequest } from './terrainWorker';

/** Writes the height of every surface (red), "something is here" (green) and how coarse its tile is (blue). */
const HEIGHT_MATERIAL = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  uniforms: { uErr: { value: 0 } },
  vertexShader: 'varying float vY; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: 'uniform float uErr; varying float vY; void main() { gl_FragColor = vec4(vY, 1.0, uErr, 1.0); }',
});

export type TerrainCfg = typeof GOOGLE_3D.terrain;

/**
 * The real ground, which climbs and falls (the game itself is flat): what everything we
 * draw stands on. Measured from Google's city and then kept (GroundGrid), so the same
 * spot always has the same height; only sharper tiles coming in can still correct it.
 *
 * The city round the player is drawn from straight above into a height image (an extra
 * camera also keeps the tiles all round the player loaded), at most every `every`
 * seconds and only when there is something new to see: tiles have come in, or the
 * player has moved on to a new step. The image moves in whole steps, so every
 * measurement lands on the same cells. Turning it into ground (groundImage.ts: roofs and
 * crowns cut out, parked cars planed off, holes filled, ripples smoothed) runs in a
 * worker (terrainWorker.ts), so the game never waits for it; on the page only where
 * there is no worker. A bridge's deck is kept apart from the ground under it (`deckAt`,
 * deckImage.ts): who stands on which the simulation says (`Entity.level`, world/Decks.ts). Nothing of it is stored: it lives in memory while the city is on
 * screen.
 */
export class TerrainMap {
  private readonly grid: GroundGrid;
  /** The bridges' decks, apart from the ground under them (deckImage.ts). */
  private readonly decks: GroundGrid;
  private readonly cam: THREE.OrthographicCamera;
  private readonly scene = new THREE.Scene();
  private readonly target: THREE.WebGLRenderTarget | null = null;
  /** The buffer the next height image is read into; away in the worker while it works. */
  private pixels: Float32Array | null;
  private busy = false;
  private last = -1e9;
  /** Something new to measure: tiles came in, or the image moved. */
  private dirty = true;
  /** Where the overhead camera stands (metres). */
  private cx = NaN;
  private cz = NaN;
  private worker: Worker | null = null;
  /** The footprints and crowns, for measuring on the page. */
  private fp: Footprints | null = null;
  /** The map's `rev` the footprints were packed at (-1: never). */
  private fpOf = -1;
  private mask: CanvasRenderingContext2D | null = null;
  /** Goes up whenever the ground or a deck has been measured anew: what was made from them is made again. */
  rev = 0;

  constructor(
    tiles: TilesRenderer,
    /** The group holding Google's city in the main scene. */
    private readonly city: THREE.Object3D,
    renderer: THREE.WebGLRenderer,
    private readonly cfg: TerrainCfg,
  ) {
    const { size, texels: n, detail } = cfg;
    this.grid = new GroundGrid(size / n);
    this.decks = new GroundGrid(size / n);
    this.cam = new THREE.OrthographicCamera(-size / 2, size / 2, size / 2, -size / 2, 1, 4000);
    // looking straight down, north at the top of the image
    this.cam.up.set(0, 0, -1);
    tiles.setCamera(this.cam);
    tiles.setResolution(this.cam, detail, detail);
    this.pixels = new Float32Array(n * n * 4);
    this.scene.overrideMaterial = HEIGHT_MATERIAL;
    if (renderer.extensions.has('EXT_color_buffer_float')) {
      this.target = new THREE.WebGLRenderTarget(n, n, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    } else console.warn('[terrain] no float render targets: everything stands at street level of the map centre');
  }

  /** Ground height (metres) at a scene point. */
  heightAt(x: number, z: number): number {
    return this.grid.heightAt(x, z);
  }

  /** The height of a bridge's deck at a scene point (metres); NaN where no deck has been measured. */
  deckAt(x: number, z: number): number {
    return this.decks.heightAt(x, z, NaN);
  }

  /** A tile mesh of Google's city that has just come in, and how coarse its tile is (metres): sharper tiles win. */
  tag(mesh: THREE.Mesh, error: number): void {
    this.dirty = true;
    mesh.onBeforeRender = (_r, _s, _c, _g, material) => {
      if (material !== HEIGHT_MATERIAL) return;
      HEIGHT_MATERIAL.uniforms.uErr!.value = error;
      HEIGHT_MATERIAL.uniformsNeedUpdate = true;
    };
  }

  /** Before the tiles update: keep the overhead camera above the player, in whole steps. */
  follow(x: number, z: number): void {
    const t = this.cfg.step;
    x = Math.round(x / t) * t;
    z = Math.round(z / t) * t;
    if (x === this.cx && z === this.cz) return;
    this.cx = x;
    this.cz = z;
    this.dirty = true;
    this.grid.forget(x, z, this.cfg.keep);
    this.decks.forget(x, z, this.cfg.keep);
    this.cam.position.set(x, 2000, z);
    this.cam.lookAt(x, 0, z);
    this.cam.updateMatrixWorld();
  }

  /** After the tiles update: take a new height image when one is due. */
  update(renderer: THREE.WebGLRenderer, now: number, world: WorldMap): void {
    const target = this.target;
    const px = this.pixels;
    // with the buildings round the player still to come, a roof would be taken for ground and kept
    if (!target || !px || this.busy || !this.dirty || world.settling || now - this.last < this.cfg.every * 1000) return;
    this.last = now;
    this.dirty = false;
    this.busy = true;
    if (!this.fp || this.fpOf !== world.rev) this.start(world);
    const cx = this.cx,
      cz = this.cz;
    // draw the city alone, in heights; then hand it back to the main scene
    const home = this.city.parent;
    this.scene.add(this.city);
    const before = renderer.getRenderTarget();
    const clear = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.render(this.scene, this.cam);
    renderer.setRenderTarget(before);
    renderer.setClearColor(clear, alpha);
    home?.add(this.city);
    const n = this.cfg.texels;
    renderer
      .readRenderTargetPixelsAsync(target, 0, 0, n, n, px)
      .then(() => {
        if (this.worker) {
          this.pixels = null;
          this.worker.postMessage({ kind: 'run', px, cx, cz } satisfies TerrainRequest, [px.buffer]);
          return;
        }
        this.onPage(px, cx, cz);
        this.busy = false;
      })
      .catch((err: unknown) => {
        console.warn('[terrain] height read failed:', err);
        this.busy = false;
      });
  }

  /**
   * Before the first measurement, and again whenever the map's cells have changed: the
   * footprints and crowns it holds go to the worker, or stay for the page.
   */
  private start(world: WorldMap): void {
    const fp = (this.fp = packFootprints(world.buildings, world.crowns, packBridges(world.roads)));
    const first = this.fpOf === -1;
    this.fpOf = world.rev;
    if (!first) {
      this.worker?.postMessage({ kind: 'init', cfg: this.cfg, fp } satisfies TerrainRequest);
      return;
    }
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return;
    try {
      const w = new Worker(new URL('./terrainWorker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (ev: MessageEvent<TerrainReply>) => this.done(ev.data);
      w.onerror = (ev) => {
        // the worker could not run: measure on the page from now on
        console.warn('[terrain] worker failed, measuring on the page:', ev.message);
        ev.preventDefault();
        w.terminate();
        this.worker = null;
        this.pixels ??= new Float32Array(this.cfg.texels * this.cfg.texels * 4);
        this.busy = false;
        this.dirty = true;
      };
      w.postMessage({ kind: 'init', cfg: this.cfg, fp } satisfies TerrainRequest);
      this.worker = w;
    } catch (err) {
      console.warn('[terrain] no worker, measuring on the page:', err);
    }
  }

  /** Where there is no worker: the same work on the page. */
  private onPage(px: Float32Array, cx: number, cz: number): void {
    const n = this.cfg.texels;
    if (!this.mask) {
      const cv = document.createElement('canvas');
      cv.width = cv.height = n;
      this.mask = cv.getContext('2d', { willReadFrequently: true })!;
    }
    const r = groundImage(px, offGround(this.mask, this.cfg, this.fp!, cx, cz), this.cfg, this.fp!, cx, cz);
    this.merge(cx, cz, r?.h ?? null, r?.e ?? null, r?.deck?.h ?? null, r?.deck?.e ?? null);
  }

  /** The worker's ground for one image. */
  private done(m: TerrainReply): void {
    this.pixels = m.px;
    this.busy = false;
    this.merge(m.cx, m.cz, m.h, m.e, m.dh, m.de);
  }

  /** Keep what is better than what the grid holds. */
  private merge(cx: number, cz: number, h: Float32Array | null, e: Float32Array | null, dh: Float32Array | null, de: Float32Array | null): void {
    // the tiles had not come in yet: try again
    if (!h || !e) {
      this.dirty = true;
      return;
    }
    const { size, texels: n } = this.cfg;
    const cell = size / n;
    const i0 = Math.round((cx - size / 2) / cell),
      j0 = Math.round((cz - size / 2) / cell);
    const changed = this.grid.merge(i0, j0, n, h, e) + (dh && de ? this.decks.merge(i0, j0, n, dh, de) : 0);
    if (changed) this.rev++;
    // what is not measured yet (further than the image reaches, or where the tiles are still
    // to come) stands as high as the ground last measured round the player: a city is not
    // flat, and the height of the place the game started at is far off across it
    this.grid.fallback = this.grid.heightAt(cx, cz);
  }
}
