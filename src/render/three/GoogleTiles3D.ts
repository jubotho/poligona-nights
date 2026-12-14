import * as THREE from 'three';
import { TilesRenderer } from '3d-tiles-renderer';
import { GLTFExtensionsPlugin, GoogleCloudAuthPlugin, ReorientationPlugin } from '3d-tiles-renderer/plugins';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import MAP_AREA from '../../data/mapArea.json';
import { MAP_CENTER } from '../../world/GeoProjection';

/**
 * Google's Photorealistic 3D Tiles as the scenery of the 3D view: the real blocks,
 * trees and parked cars of the district, streamed live from the Map Tiles API with
 * the owner's key. Only a picture: streets, walls and everything the game plays on
 * stay OpenStreetMap, and nothing from the tiles is stored, traced or reused (Google's
 * terms). Off unless the page asks for it (`?imagery=google3d`) and a key is set
 * (`VITE_GOOGLE_TILES_KEY` in `.env.local`, never committed).
 */

const ROOT = 'https://tile.googleapis.com/v1/3dtiles/root.json';
const DEG = Math.PI / 180;
/** The most the photographed ground may differ from `groundHeight`, metres. */
const MAX_SHIFT = 40;

/** The key, when this build has one. */
export const googleTilesKey = (): string => (import.meta.env.VITE_GOOGLE_TILES_KEY as string | undefined) ?? '';

/** Does this page want Google's 3D scenery (and can it have it)? */
export function wantsGoogleTiles(): boolean {
  return typeof location !== 'undefined' && new URLSearchParams(location.search).get('imagery') === 'google3d' && googleTilesKey() !== '';
}

export class GoogleTiles3D {
  /** In the scene's frame: X east, Y up, Z south, metres, ground at y = 0 once calibrated. */
  readonly group = new THREE.Group();
  private tiles: TilesRenderer;
  private ray = new THREE.Raycaster();
  private lastCheck = 0;
  private attribution: HTMLDivElement;
  private attrText = '';

  constructor(
    camera: THREE.Camera,
    renderer: THREE.WebGLRenderer,
    /** A point on the street (metres, scene frame) to measure the ground height at. */
    private readonly groundProbe: { x: number; z: number },
  ) {
    const tiles = (this.tiles = new TilesRenderer(ROOT));
    tiles.registerPlugin(new GoogleCloudAuthPlugin({ apiToken: googleTilesKey(), autoRefreshToken: true }));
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
    // the tiles are photographs: lit by nothing, shadowing nothing of ours
    tiles.addEventListener('load-model', (e: { scene: THREE.Object3D }) => {
      e.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = false;
          m.receiveShadow = false;
        }
      });
    });

    const a = (this.attribution = document.createElement('div'));
    a.style.cssText =
      'position:fixed;right:10px;bottom:30px;z-index:5;pointer-events:none;font:600 11px/1.3 Arial,sans-serif;' +
      'color:#fff;text-shadow:0 1px 2px #000;text-align:right;max-width:46vw';
    document.body.appendChild(a);
  }

  setVisible(on: boolean): void {
    this.group.visible = on;
    this.attribution.style.display = on ? 'block' : 'none';
  }

  /** Per frame, after the camera has moved. */
  update(camera: THREE.Camera, renderer: THREE.WebGLRenderer, now: number): void {
    this.tiles.setResolutionFromRenderer(camera, renderer);
    this.tiles.update();
    if (now - this.lastCheck > 1000) {
      this.lastCheck = now;
      this.calibrate();
      this.updateAttribution();
    }
  }

  /**
   * Put the photographed street level at y = 0, measured where the game starts. The
   * placement from `groundHeight` is already within metres; coarse tiles that load first
   * can sit far above or below the street, so a reading that is far off is ignored, and
   * the lowest surface under the probe (the ground, not a roof or a tree) is taken.
   */
  private calibrate(): void {
    this.group.updateMatrixWorld(true);
    const { x, z } = this.groundProbe;
    this.ray.set(new THREE.Vector3(x, 2000, z), new THREE.Vector3(0, -1, 0));
    const hits = this.ray.intersectObject(this.tiles.group, true);
    const ground = hits.length ? hits[hits.length - 1]!.point.y - this.group.position.y : NaN;
    if (Math.abs(ground) < MAX_SHIFT) this.group.position.y = -ground;
  }

  private updateAttribution(): void {
    // Google's logo text plus the data providers it names (Google itself only once)
    const credits = new Set(['Google']);
    for (const a of this.tiles.getAttributions()) if (a.type === 'string') for (const c of String(a.value).split(/[;,]\s*/)) if (c) credits.add(c);
    const text = `Map data: ${[...credits].join(' · ')}`;
    if (text !== this.attrText) this.attribution.textContent = this.attrText = text;
  }
}
