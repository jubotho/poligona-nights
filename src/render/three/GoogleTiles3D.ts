import * as THREE from 'three';
import { TilesRenderer } from '3d-tiles-renderer';
import { GLTFExtensionsPlugin, GoogleCloudAuthPlugin, ReorientationPlugin } from '3d-tiles-renderer/plugins';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GOOGLE_3D } from '../../data/google3d';
import MAP_AREA from '../../data/mapArea.json';
import { MAP_CENTER } from '../../world/GeoProjection';
import type { WorldMap } from '../../world/WorldMap';
import { TerrainMap } from './TerrainMap';

/**
 * Google's Photorealistic 3D Tiles: the city on screen, its real blocks, trees and
 * parked cars, streamed live from the Map Tiles API with the owner's key
 * (`VITE_GOOGLE_TILES_KEY` in `.env.local`, never committed). Only a picture: streets,
 * walls and everything the game plays on stay OpenStreetMap. Nothing from the tiles is
 * served from our server, traced or reused; the player's browser keeps downloaded tiles
 * for `GOOGLE_3D.cacheDays` (public/google-tiles-sw.js). Each page load is one billed
 * session; `?google=off` leaves them out (the automated checks do).
 */

const ROOT = 'https://tile.googleapis.com/v1/3dtiles/root.json';
const DEG = Math.PI / 180;

/** The key, when this build has one. */
export const googleTilesKey = (): string => (import.meta.env.VITE_GOOGLE_TILES_KEY as string | undefined) ?? '';

/** Draw Google's city? Whenever this build has a key, unless the page says `?google=off`. */
export function wantsGoogleTiles(): boolean {
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('google') === 'off') return false;
  if (googleTilesKey() !== '') return true;
  console.warn('[google] no VITE_GOOGLE_TILES_KEY in .env.local: the city is not drawn');
  return false;
}

/** Let the browser keep downloaded tiles for a while (public/google-tiles-sw.js). */
function keepTilesInBrowser(): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const base = import.meta.env.BASE_URL;
  navigator.serviceWorker.register(`${base}google-tiles-sw.js?days=${GOOGLE_3D.cacheDays}`, { scope: base }).catch((err: unknown) => {
    console.warn('[google] tile cache unavailable:', err);
  });
}

export class GoogleTiles3D {
  /** In the scene's frame: X east, Y up, Z south, metres; it never moves. */
  readonly group = new THREE.Group();
  /** The real ground: everything of ours stands on it. */
  readonly terrain: TerrainMap;
  /** Called with every material of every tile as it comes in, before it is first drawn. */
  onTileMaterial: ((m: THREE.Material) => void) | null = null;
  private tiles: TilesRenderer;
  private lastCheck = 0;
  private attribution: HTMLDivElement;
  private attrText = '';

  constructor(
    camera: THREE.Camera,
    renderer: THREE.WebGLRenderer,
  ) {
    const tiles = (this.tiles = new TilesRenderer(ROOT));
    tiles.registerPlugin(new GoogleCloudAuthPlugin({ apiToken: googleTilesKey(), autoRefreshToken: true, useRecommendedSettings: false }));
    // sharper than Google's default: the city is seen from the street, not from the air
    tiles.errorTarget = GOOGLE_3D.errorTarget;
    const mem = GOOGLE_3D.memory;
    Object.assign(tiles.lruCache, { minSize: mem.minTiles, maxSize: mem.maxTiles, minBytesSize: mem.minBytes, maxBytesSize: mem.maxBytes });
    keepTilesInBrowser();
    const draco = new DRACOLoader().setDecoderPath(`${import.meta.env.BASE_URL}draco/`);
    tiles.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: draco }));
    // the tiles' own frame puts X west and Z north at the map centre: turn it to X east, Z south
    tiles.registerPlugin(new ReorientationPlugin({ lat: MAP_CENTER.lat * DEG, lon: MAP_CENTER.lon * DEG, height: MAP_AREA.groundHeight, recenter: true }));
    tiles.setCamera(camera);
    tiles.setResolutionFromRenderer(camera, renderer);
    const turn = new THREE.Group();
    turn.rotation.y = Math.PI;
    turn.add(tiles.group);
    this.group.add(turn);
    this.terrain = new TerrainMap(tiles, this.group, renderer);
    // the tiles are photographs: lit by nothing, shadowing nothing of ours
    tiles.addEventListener('load-model', (e: { scene: THREE.Object3D; tile: { geometricError?: number } }) => {
      const error = e.tile.geometricError ?? 1e3;
      e.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = false;
        m.receiveShadow = false;
        this.terrain.tag(m, error);
        if (this.onTileMaterial) for (const mat of ([] as THREE.Material[]).concat(m.material)) this.onTileMaterial(mat);
      });
    });

    const a = (this.attribution = document.createElement('div'));
    a.style.cssText =
      'position:fixed;right:10px;bottom:30px;z-index:5;pointer-events:none;font:600 11px/1.3 Arial,sans-serif;' +
      'color:#fff;text-shadow:0 1px 2px #000;text-align:right;max-width:46vw';
    document.body.appendChild(a);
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
    for (const a of this.tiles.getAttributions()) if (a.type === 'string') for (const c of String(a.value).split(/[;,]\s*/)) if (c) credits.add(c);
    const text = `Map data: ${[...credits].join(' · ')}`;
    if (text !== this.attrText) this.attribution.textContent = this.attrText = text;
  }
}

