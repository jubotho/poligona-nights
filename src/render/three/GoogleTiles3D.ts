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
/** How far the photographed ground may be from `groundHeight` at the first reading, metres. */
const FIRST_SHIFT = 40;
/** How far one reading may move from the last before it needs confirming, metres. */
const STEP_SHIFT = 12;
/** Where the ground is probed round the player (metres): the centre and two rings. */
const PROBES: [number, number][] = [[0, 0]];
for (let i = 0; i < 8; i++) {
  const a = (i / 8) * Math.PI * 2,
    r = i % 2 ? 12 : 6;
  PROBES.push([Math.cos(a) * r, Math.sin(a) * r]);
}
const DOWN = new THREE.Vector3(0, -1, 0);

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
  /** In the scene's frame: X east, Y up, Z south, metres, ground at y = 0 once calibrated. */
  readonly group = new THREE.Group();
  /** The real ground round the player, in the group's frame (our trees stand on it). */
  readonly terrain: TerrainMap;
  /** Called with every material of every tile as it comes in, before it is first drawn. */
  onTileMaterial: ((m: THREE.Material) => void) | null = null;
  private tiles: TilesRenderer;
  private ray = new THREE.Raycaster();
  private from = new THREE.Vector3();
  private lastCheck = 0;
  /** Height of the photographed ground under the player, in the tiles' unshifted frame. */
  private target: number | null = null;
  private pending: number | null = null;
  private agree = 0;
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
    tiles.addEventListener('load-model', (e: { scene: THREE.Object3D }) => {
      e.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = false;
        m.receiveShadow = false;
        if (this.onTileMaterial) for (const mat of ([] as THREE.Material[]).concat(m.material)) this.onTileMaterial(mat);
      });
    });

    const a = (this.attribution = document.createElement('div'));
    a.style.cssText =
      'position:fixed;right:10px;bottom:30px;z-index:5;pointer-events:none;font:600 11px/1.3 Arial,sans-serif;' +
      'color:#fff;text-shadow:0 1px 2px #000;text-align:right;max-width:46vw';
    document.body.appendChild(a);
  }

  /** Per frame, after the camera has moved; (x, z) is where the camera looks, near the player. */
  update(camera: THREE.Camera, renderer: THREE.WebGLRenderer, now: number, x: number, z: number, world: WorldMap): void {
    this.terrain.follow(x, z);
    this.tiles.setResolutionFromRenderer(camera, renderer);
    this.tiles.update();
    this.terrain.update(renderer, now, world);
    if (now - this.lastCheck > 250) {
      this.lastCheck = now;
      this.measure(x, z);
      this.updateAttribution();
    }
    // glide to the measured ground so the city never jumps
    if (this.target !== null) this.group.position.y += (-this.target - this.group.position.y) * 0.08;
  }

  /**
   * The game is flat but the real ground climbs and falls, so the photographed street is
   * kept at y = 0 where the player is: measured under the camera's centre, taking the
   * lowest surface (the ground, not a roof, tree or car). Coarse tiles that load first can
   * sit far off: the first reading must be near `groundHeight`, later ones near the last
   * (the ground changes slowly), unless three readings in a row agree (a respawn, a jump).
   */
  private measure(x: number, z: number): void {
    this.group.updateMatrixWorld(true);
    // under a crown the photographed city has no ground, only the crown: probe a ring round
    // the player and take the second lowest surface (the lowest may be a hole or a cellar ramp)
    const lows: number[] = [];
    for (const [dx, dz] of PROBES) {
      this.ray.set(this.from.set(x + dx, 3000, z + dz), DOWN);
      const hits = this.ray.intersectObject(this.tiles.group, true);
      if (hits.length) lows.push(hits[hits.length - 1]!.point.y - this.group.position.y);
    }
    if (lows.length < 3) return;
    lows.sort((a, b) => a - b);
    const ground = lows[1]!;
    const near = this.target === null ? Math.abs(ground) < FIRST_SHIFT : Math.abs(ground - this.target) < STEP_SHIFT;
    // a first reading far off is a coarse tile still loading: never confirm it by repetition
    const confirmed = this.target !== null && this.pending !== null && Math.abs(ground - this.pending) < 1.5 && ++this.agree >= 3;
    if (near || confirmed) {
      if (this.target === null) this.group.position.y = -ground;
      this.target = ground;
      this.pending = null;
      this.agree = 0;
    } else if (this.pending === null || Math.abs(ground - this.pending) >= 1.5) {
      this.pending = ground;
      this.agree = 1;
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

