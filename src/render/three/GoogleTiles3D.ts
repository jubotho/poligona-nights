import * as THREE from 'three';
import { TilesRenderer } from '3d-tiles-renderer';
import { CesiumIonAuthPlugin, GLTFExtensionsPlugin, GoogleCloudAuthPlugin, ReorientationPlugin } from '3d-tiles-renderer/plugins';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { TOUCH_FIRST } from '../../core/Device';
import { GOOGLE_3D } from '../../data/google3d';
import MAP_AREA from '../../data/mapArea.json';
import { MAP_CENTER } from '../../world/GeoProjection';
import type { WorldMap } from '../../world/WorldMap';
import { TerrainMap } from './TerrainMap';

/**
 * Google's Photorealistic 3D Tiles: the city on screen, its real blocks, trees and
 * parked cars, streamed live through Cesium ion with the owner's token
 * (`VITE_CESIUM_ION_TOKEN`) or from the Map Tiles API with the owner's key
 * (`VITE_GOOGLE_TILES_KEY`), both in `.env.local`, never committed. Only a picture: streets,
 * walls and everything the game plays on stay OpenStreetMap. Nothing from the tiles is
 * served from our server, traced or reused; the player's browser keeps downloaded tiles
 * for `GOOGLE_3D.cacheDays` (public/google-tiles-sw.js). Each page load is one billed
 * session; `?google=off` leaves them out (the automated checks do).
 */

const ROOT = 'https://tile.googleapis.com/v1/3dtiles/root.json';
const DEG = Math.PI / 180;

/** The key, when this build has one. */
export const googleTilesKey = (): string => (import.meta.env.VITE_GOOGLE_TILES_KEY as string | undefined) ?? '';
/** The Cesium ion token, when this build has one: then the city comes through Cesium ion. */
const ionToken = (): string => (import.meta.env.VITE_CESIUM_ION_TOKEN as string | undefined) ?? '';

/** Draw Google's city? Whenever this build has a token or a key, unless the page says `?google=off`. */
export function wantsGoogleTiles(): boolean {
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('google') === 'off') return false;
  if (ionToken() !== '' || googleTilesKey() !== '') return true;
  console.warn('[google] no VITE_CESIUM_ION_TOKEN or VITE_GOOGLE_TILES_KEY in .env.local: the city is not drawn');
  return false;
}

/** Let the browser keep downloaded tiles for a while (public/google-tiles-sw.js). */
function keepTilesInBrowser(): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const base = import.meta.env.BASE_URL;
  navigator.serviceWorker.register(`${base}google-tiles-sw.js?days=${GOOGLE_3D.cacheDays}&hours=${GOOGLE_3D.sessionHours}`, { scope: base }).catch((err: unknown) => {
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
  /** Who brings the tiles, when not Google itself. */
  private credit: string;

  constructor(
    camera: THREE.Camera,
    renderer: THREE.WebGLRenderer,
    /** Each material of the city as it loads (the sky tints it with the hour's light). */
    onMaterial: (m: THREE.Material) => void,
  ) {
    const viaIon = ionToken() !== '';
    const tiles = (this.tiles = new TilesRenderer(viaIon ? undefined : ROOT));
    // through Cesium ion, its plugin asks for the asset and hands Google's URL on to a Google plugin of its own
    tiles.registerPlugin(
      viaIon
        ? new CesiumIonAuthPlugin({ apiToken: ionToken(), assetId: String(GOOGLE_3D.ion.asset), autoRefreshToken: true, useRecommendedSettings: false })
        : new GoogleCloudAuthPlugin({ apiToken: googleTilesKey(), autoRefreshToken: true, useRecommendedSettings: false }),
    );
    this.credit = viaIon ? GOOGLE_3D.ion.credit : '';
    // sharper than Google's default: the city is seen from the street, not from the air
    const profile = TOUCH_FIRST ? GOOGLE_3D.phone : GOOGLE_3D;
    const mem = profile.memory;
    Object.assign(tiles.lruCache, { minSize: mem.minTiles, maxSize: mem.maxTiles, minBytesSize: mem.minBytes, maxBytesSize: mem.maxBytes });
    keepTilesInBrowser();
    tiles.parseQueue.maxJobs = profile.decode.jobs;
    const draco = new DRACOLoader().setDecoderPath(`${import.meta.env.BASE_URL}draco/`).setWorkerLimit(profile.decode.dracoThreads);
    tiles.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: draco }));
    // the tiles' own frame puts X west and Z north at the map centre: turn it to X east, Z south
    tiles.registerPlugin(new ReorientationPlugin({ lat: MAP_CENTER.lat * DEG, lon: MAP_CENTER.lon * DEG, height: MAP_AREA.groundHeight, recenter: true }));
    tiles.setCamera(camera);
    tiles.setResolutionFromRenderer(camera, renderer);
    const turn = new THREE.Group();
    turn.rotation.y = Math.PI;
    turn.add(tiles.group);
    this.group.add(turn);
    this.terrain = new TerrainMap(tiles, this.group, renderer, TOUCH_FIRST ? { ...GOOGLE_3D.terrain, ...GOOGLE_3D.phone.terrain } : GOOGLE_3D.terrain);
    // the tiles are photographs: lit by nothing, shadowing nothing of ours
    tiles.addEventListener('load-model', (e: { scene: THREE.Object3D; tile: { geometricError?: number } }) => {
      const error = e.tile.geometricError ?? 1e3;
      e.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = false;
        m.receiveShadow = false;
        for (const mt of Array.isArray(m.material) ? m.material : [m.material]) onMaterial(mt);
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

  /**
   * How far along the segment a → b (metres, the scene's frame) the photographed city
   * first stands in the way, 0..1; null when nothing does. For the view only (the
   * camera keeping out of walls, eaves and trees): the game's walls stay the map's.
   */
  hit(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number | null {
    const dir = this.ray.ray.direction.set(bx - ax, by - ay, bz - az);
    const len = dir.length();
    if (len < 1e-3) return null;
    dir.multiplyScalar(1 / len);
    this.ray.ray.origin.set(ax, ay, az);
    this.ray.near = 0;
    this.ray.far = len;
    this.hits.length = 0;
    this.ray.intersectObject(this.tiles.group, true, this.hits);
    const h = this.hits[0];
    return h ? h.distance / len : null;
  }
  private readonly ray = Object.assign(new THREE.Raycaster(), { firstHitOnly: true });
  private readonly hits: THREE.Intersection[] = [];

  /** How sharp the city is: the screen-space error tiles are refined to (pixels). */
  setDetail(errorTarget: number): void {
    this.tiles.errorTarget = errorTarget;
  }

  /** Per frame, after the camera has moved; (x, z) is the player, metres. */
  update(camera: THREE.Camera, renderer: THREE.WebGLRenderer, now: number, x: number, z: number, world: WorldMap): void {
    this.terrain.follow(x, z);
    this.tiles.setResolutionFromRenderer(camera, renderer);
    this.tiles.update();
    this.terrain.update(renderer, now, world);
    if (now - this.lastCheck > 250) {
      this.lastCheck = now;
      this.updateAttribution();
    }
  }

  private updateAttribution(): void {
    // Google's logo text plus the data providers it names (Google itself only once)
    const credits = new Set(['Google']);
    if (this.credit) credits.add(this.credit);
    for (const a of this.tiles.getAttributions()) if (a.type === 'string') for (const c of String(a.value).split(/[;,]\s*/)) if (c) credits.add(c);
    const text = `Map data: ${[...credits].join(' · ')}`;
    if (text !== this.attrText) this.attribution.textContent = this.attrText = text;
  }
}

