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
/** How far the photographed ground may be from `groundHeight` at the first reading, metres. */
const FIRST_SHIFT = 40;
/** How far one reading may move from the last before it needs confirming, metres. */
const STEP_SHIFT = 12;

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
  /** Shared by every tile's shader: where the player is and where the camera looks from. */
  private cut = { uCutFocus: { value: new THREE.Vector3() }, uCutCam: { value: new THREE.Vector3() } };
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
    // the tiles are photographs: lit by nothing, shadowing nothing of ours, cut away round the player
    tiles.addEventListener('load-model', (e: { scene: THREE.Object3D }) => {
      e.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = false;
        m.receiveShadow = false;
        m.renderOrder = -30;
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) addCutaway(mat, this.cut);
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

  /** Per frame, after the camera has moved; (x, z) is where the camera looks, near the player. */
  update(camera: THREE.Camera, renderer: THREE.WebGLRenderer, now: number, x: number, z: number): void {
    this.tiles.setResolutionFromRenderer(camera, renderer);
    this.tiles.update();
    this.cut.uCutFocus.value.set(x, 0, z);
    this.cut.uCutCam.value.copy((camera as THREE.PerspectiveCamera).position);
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
    this.ray.set(new THREE.Vector3(x, 3000, z), new THREE.Vector3(0, -1, 0));
    const hits = this.ray.intersectObject(this.tiles.group, true);
    if (!hits.length) return;
    const ground = hits[hits.length - 1]!.point.y - this.group.position.y;
    const near = this.target === null ? Math.abs(ground) < FIRST_SHIFT : Math.abs(ground - this.target) < STEP_SHIFT;
    if (near || (this.pending !== null && Math.abs(ground - this.pending) < 1.5 && ++this.agree >= 3)) {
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

/**
 * The photographed city is one surface: crowns and walls cannot be faded one by one, and
 * there is nothing under them. So everything more than `CUT_HEIGHT` above the street is
 * cut away (dithered at the edge) within `CUT_RADIUS` of the player and along the line of
 * sight from the camera; our own OSM ground, drawn under the tiles, shows through.
 */
const CUT_HEIGHT = 2.2;
const CUT_RADIUS = 22;
const CUT_SIGHT = 9;
const CUT_EDGE = 7;

function addCutaway(mat: THREE.Material, uniforms: Record<string, { value: unknown }>): void {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('void main() {', 'varying vec3 vCutWorld;\nvoid main() {')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvCutWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace(
      'void main() {',
      `varying vec3 vCutWorld;
uniform vec3 uCutFocus;
uniform vec3 uCutCam;
void main() {
  if (vCutWorld.y > ${CUT_HEIGHT.toFixed(1)}) {
    float ring = length(vCutWorld.xz - uCutFocus.xz) - ${CUT_RADIUS.toFixed(1)};
    vec3 ab = uCutFocus - uCutCam;
    float t = clamp(dot(vCutWorld - uCutCam, ab) / dot(ab, ab), 0.0, 1.0);
    float sight = length(vCutWorld - (uCutCam + ab * t)) - ${CUT_SIGHT.toFixed(1)};
    float cut = 1.0 - smoothstep(0.0, ${CUT_EDGE.toFixed(1)}, min(ring, sight));
    float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (noise < cut) discard;
  }`,
    );
  };
  mat.needsUpdate = true;
}
