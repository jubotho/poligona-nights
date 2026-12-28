import * as THREE from 'three';
import { TilesRenderer } from '3d-tiles-renderer';
import { GLTFExtensionsPlugin, ReorientationPlugin } from '3d-tiles-renderer/plugins';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { DEVICE_GB, TOUCH_FIRST } from '../../core/Device';
import { GOOGLE_3D } from '../../data/google3d';
import MAP_AREA from '../../data/mapArea.json';
import { MAP_CENTER } from '../../world/GeoProjection';
import type { WorldMap } from '../../world/WorldMap';
import type { TileDiag } from '../Diagnostics';
import { TerrainMap } from './TerrainMap';
import { TILE_FAILED, TILE_LOADING, TILE_PARSING, TileBudget, tileMemory } from './tileBudget';
import { heldOnce } from './tilePhoto';
import { TilesAgain } from './tilesAgain';
import { TilesPace } from './tilesPace';

/**
 * Google's Photorealistic 3D Tiles: the city on screen, its real blocks, trees and
 * parked cars. The page asks only our own server, at the paths Google's tilesets name
 * (`/v1/3dtiles/…`): it keeps every tile on its disk and fetches one it does not have
 * from Google with a token the page never sees (server/tiles.ts; in development Vite's
 * server does the same, vite.config.ts). Only a picture: streets, walls and everything
 * the game plays on stay OpenStreetMap. The browser keeps the tiles it got for
 * `GOOGLE_3D.cacheDays` (public/google-tiles-sw.js); `?google=off` leaves the city out
 * (the automated checks do).
 */

const DEG = Math.PI / 180;

/** Our server's copy of Google's root tileset, on the page's own site. */
const rootUrl = (): string => new URL(`${import.meta.env.BASE_URL}v1/3dtiles/root.json`, location.href).href;

/** Draw Google's city? Unless the page says `?google=off`. */
export function wantsGoogleTiles(): boolean {
  return typeof location !== 'undefined' && new URLSearchParams(location.search).get('google') !== 'off';
}

/** Let the browser keep downloaded tiles for a while (public/google-tiles-sw.js). */
function keepTilesInBrowser(): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const base = import.meta.env.BASE_URL;
  navigator.serviceWorker.register(`${base}google-tiles-sw.js?days=${GOOGLE_3D.cacheDays}`, { scope: base }).catch((err: unknown) => {
    console.warn('[google] tile cache unavailable:', err);
  });
  // ask the browser not to clear the cache when space runs low (granted at its discretion,
  // e.g. to a game added to the Home Screen); refused or not, the 30 days still apply
  void navigator.storage?.persist?.().catch(() => false);
}

export class GoogleTiles3D {
  /** In the scene's frame: X east, Y up, Z south, metres; it never moves. */
  readonly group = new THREE.Group();
  /** The real ground: everything of ours stands on it. */
  readonly terrain: TerrainMap;
  private tiles: TilesRenderer;
  private lastCheck = 0;
  private attribution: HTMLDivElement;
  private attrText = '';
  /** The data providers named by the tiles in view, and how many name each. */
  private readonly credits = new Map<string, number>();
  /** Coarser than the quality step while the tiles in view would fill the memory. */
  private readonly budget = new TileBudget(GOOGLE_3D.budget);
  /** How often the tiles are gone through. */
  readonly pace = new TilesPace({ ...GOOGLE_3D.pace, passes: TOUCH_FIRST ? GOOGLE_3D.pace.passes.phone : GOOGLE_3D.pace.passes.computer });
  /** When the tiles that did not come are asked for again. */
  private readonly again = new TilesAgain(GOOGLE_3D.again);
  /** The quality step's screen-space error (pixels), before the budget's factor. */
  private detail = 0;
  /**
   * The tiles asked for lately, by address, and when (ms), oldest first. A tile asked for a
   * second time was let go of in between, loaded or still loading: that is a reload. By
   * address, since the library makes a new tile of it when it lets go of the tileset above.
   */
  private readonly asked = new Map<string, number>();
  /** When each tile on its way in was asked for (ms). */
  private readonly askedAt = new WeakMap<object, number>();
  /** Tiles asked for again since the last check. */
  private reloads = 0;
  /** Tiles asked for, and asked for again, since the page opened (the diagnostics panel). */
  private askedEver = 0;
  private againEver = 0;
  /**
   * When the detail last changed (ms). Only a tile first asked for since then counts when it
   * is asked for again: a coarser city asks again for the coarse tiles it let go of while it was sharp.
   */
  private detailAt = 0;

  constructor(
    camera: THREE.Camera,
    renderer: THREE.WebGLRenderer,
    /** Each material of the city as it loads (the sky tints it with the hour's light). */
    onMaterial: (m: THREE.Material) => void,
  ) {
    const tiles = (this.tiles = new TilesRenderer(rootUrl()));
    // the data providers each tile names (its copyright), counted over the tiles in view
    tiles.addEventListener('tile-visibility-change', (e: { tile: { engineData?: { metadata?: { asset?: { copyright?: string } } } }; visible: boolean }) => {
      for (const c of (e.tile.engineData?.metadata?.asset?.copyright ?? '').split(';')) {
        const name = c.trim();
        if (!name) continue;
        const n = (this.credits.get(name) ?? 0) + (e.visible ? 1 : -1);
        if (n > 0) this.credits.set(name, n);
        else this.credits.delete(name);
      }
    });
    // sharper than Google's default: the city is seen from the street, not from the air
    const profile = TOUCH_FIRST ? GOOGLE_3D.phone : GOOGLE_3D;
    // as much as the device can hold: a computer that says it has more memory keeps more tiles
    const mem = tileMemory(profile.memory, DEVICE_GB);
    Object.assign(tiles.lruCache, { minSize: mem.minTiles, maxSize: mem.maxTiles, minBytesSize: mem.minBytes, maxBytesSize: mem.maxBytes });
    keepTilesInBrowser();
    tiles.parseQueue.maxJobs = profile.decode.jobs;
    const draco = new DRACOLoader().setDecoderPath(`${import.meta.env.BASE_URL}draco/`).setWorkerLimit(profile.decode.dracoThreads);
    tiles.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: draco }));
    // the tiles' own frame puts X west and Z north at the map centre: turn it to X east, Z south
    tiles.registerPlugin(new ReorientationPlugin({ lat: MAP_CENTER.lat * DEG, lon: MAP_CENTER.lon * DEG, height: MAP_AREA.groundHeight, recenter: true }));
    tiles.setCamera(camera);
    tiles.setResolutionFromRenderer(camera, renderer);
    // not every frame goes through the tiles: only one that has something to find (tilesPace.ts)
    tiles.registerPlugin(this.pace);
    const turn = new THREE.Group();
    turn.rotation.y = Math.PI;
    turn.add(tiles.group);
    this.group.add(turn);
    this.terrain = new TerrainMap(tiles, this.group, renderer, TOUCH_FIRST ? { ...GOOGLE_3D.terrain, ...GOOGLE_3D.phone.terrain } : GOOGLE_3D.terrain);
    // a tile asked for again soon after, at the same detail: the memory let it go (the budget's churn)
    tiles.addEventListener('tile-download-start', (e: { url: string; tile: object }) => {
      const now = performance.now();
      const at = this.asked.get(e.url);
      this.askedEver++;
      if (at !== undefined && at >= this.detailAt) {
        this.reloads++;
        this.againEver++;
      }
      this.asked.delete(e.url);
      this.asked.set(e.url, now);
      this.askedAt.set(e.tile, now);
    });
    // a tile on its way in is kept until it is in (for `keepLoading` seconds at most): the library
    // lets go first of what is still loading and no frame uses, so turning on the spot each turn's
    // tiles were let go of half-loaded and asked for again on the next turn
    tiles.addEventListener('update-after', () => this.keepLoading());
    // the tiles are photographs: lit by nothing, shadowing nothing of ours
    tiles.addEventListener('load-model', (e: { scene: THREE.Object3D; tile: { geometricError?: number } }) => {
      const error = e.tile.geometricError ?? 1e3;
      e.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = false;
        m.receiveShadow = false;
        for (const mt of Array.isArray(m.material) ? m.material : [m.material]) {
          onMaterial(mt);
          const photo = (mt as THREE.MeshBasicMaterial).map;
          if (photo) heldOnce(photo);
        }
        this.terrain.tag(m, error);
      });
    });

    // always on screen; on a phone low in the middle, between the thumbs' controls
    const a = (this.attribution = document.createElement('div'));
    a.style.cssText =
      (TOUCH_FIRST
        ? 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(4px + env(safe-area-inset-bottom));text-align:center;max-width:40vw;font:600 9px/1.2 Arial,sans-serif;'
        : 'position:fixed;right:10px;bottom:30px;text-align:right;max-width:46vw;font:600 11px/1.3 Arial,sans-serif;') +
      'z-index:5;pointer-events:none;color:#fff;text-shadow:0 1px 2px #000';
    document.body.appendChild(a);
  }

  /** The attribution on screen now (it goes into a picture too). */
  get credit(): string {
    this.updateAttribution();
    return this.attrText;
  }

  /** How sharp the city is: the screen-space error tiles are refined to (pixels). */
  setDetail(errorTarget: number): void {
    this.detail = errorTarget;
    this.refine();
  }

  /** The error the tiles are refined to: the quality step's, times the budget's factor. */
  private refine(): void {
    const target = this.detail * this.budget.factor;
    // before the quality step is told, the library's own default stands
    if (!(target > 0) || target === this.tiles.errorTarget) return;
    this.tiles.errorTarget = target;
    this.pace.hurry();
    this.detailAt = performance.now();
  }

  /** How much coarser than the quality step the city is drawn now, to stay within its memory (1: not at all). */
  get coarser(): number {
    return this.budget.factor;
  }

  /** What the diagnostics panel shows of the tiles (the library's counts are not in its types). */
  diag(): TileDiag {
    const c = this.tiles.lruCache;
    const stats = (this.tiles as unknown as { stats: { inCache: number; downloading: number; parsing: number } }).stats;
    return {
      tiles: stats.inCache,
      bytes: (c as unknown as { cachedBytes: number }).cachedBytes,
      maxBytes: c.maxBytesSize,
      asked: this.askedEver,
      again: this.againEver,
      loading: stats.downloading,
      parsing: stats.parsing,
      coarser: this.budget.factor,
    };
  }

  /**
   * The part of the tiles' memory the tiles in use take (1: all of it), by bytes or by
   * count, whichever is fuller. The cache's set of tiles used this frame is not in the
   * library's types; without it, what the cache holds stands in.
   */
  private fill(): number {
    const c = this.tiles.lruCache;
    const used = (c as unknown as { usedSet?: Set<unknown> }).usedSet;
    if (!used) return (c as unknown as { cachedBytes: number }).cachedBytes / c.maxBytesSize;
    let bytes = 0;
    for (const t of used) bytes += c.getMemoryUsage(t);
    return Math.max(bytes / c.maxBytesSize, used.size / c.maxSize);
  }

  /** Per frame, after the camera has moved; (x, z) is the player, metres. */
  update(camera: THREE.Camera, renderer: THREE.WebGLRenderer, now: number, x: number, z: number, world: WorldMap): void {
    this.terrain.follow(x, z);
    this.tiles.setResolutionFromRenderer(camera, renderer);
    this.tiles.update();
    this.terrain.update(renderer, now, world);
    if (now - this.lastCheck > 250) {
      const dt = Math.min(1, (now - this.lastCheck) / 1000);
      this.lastCheck = now;
      this.updateAttribution();
      this.askAgain(now);
      if (this.budget.update(this.fill(), this.reloads, dt)) this.refine();
      this.reloads = 0;
      const forget = performance.now() - GOOGLE_3D.budget.remember * 1000;
      for (const [url, at] of this.asked) {
        if (at >= forget) break;
        this.asked.delete(url);
      }
    }
  }

  /** Asks again, when it is time, for the tiles that did not come, the root tileset among them. */
  private askAgain(now: number): void {
    const t = this.tiles as unknown as { stats: { failed: number }; rootLoadingState: number };
    if (!this.again.due(t.stats.failed > 0 || t.rootLoadingState === TILE_FAILED, now)) return;
    this.tiles.resetFailedTiles();
    this.pace.hurry();
  }

  /** Marks the tiles on their way in used, after the library's own marks and before it lets go of any. */
  private keepLoading(): void {
    const cache = this.tiles.lruCache;
    const since = performance.now() - GOOGLE_3D.budget.keepLoading * 1000;
    for (const tile of (this.tiles as unknown as { loadingTiles: Set<{ internal: { loadingState: number } }> }).loadingTiles) {
      const state = tile.internal.loadingState;
      if ((state === TILE_LOADING || state === TILE_PARSING) && (this.askedAt.get(tile) ?? 0) >= since) cache.markUsed(tile);
    }
  }

  private updateAttribution(): void {
    // Google's logo text plus the data providers it names (Google itself only once)
    const credits = new Set(['Google', GOOGLE_3D.ion.credit]);
    const named = [...this.credits].sort((a, b) => b[1] - a[1]);
    for (const [c] of named) for (const part of c.split(/,\s*/)) if (part) credits.add(part);
    const text = `Map data: ${[...credits].join(' · ')}`;
    if (text !== this.attrText) this.attribution.textContent = this.attrText = text;
  }
}

