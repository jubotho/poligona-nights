import * as THREE from 'three';
import { carEnvironment } from './carLook';
import type { Game } from '../../Game';
import type { CameraProjector } from '../../core/Camera';
import { M, mixHex } from '../../core/math';
import type { AABB, Vec2 } from '../../core/math';
import type { TimePreset } from '../../data/timeOfDay';
import type { WorldMap } from '../../world/WorldMap';
import type { ImageryLayer } from '../ImageryLayer';
import { Actors3D } from './Actors3D';
import { City3D } from './City3D';
import { Fx3D } from './Fx3D';
import { Ground3D } from './Ground3D';
import { GoogleTiles3D, wantsGoogleTiles } from './GoogleTiles3D';
import { WORLD_CONFIG } from '../../data/world';
import { S, parseColor } from './util';

/** Vertical field of view (degrees) and how steeply the camera looks down (radians from the horizon). */
const FOV = 36;
const PITCH = 0.98;
/** Mouse aim and screen prompts are projected at chest height, so pointing at a person hits the person. */
const AIM_HEIGHT = 1.1;
const HEADLIGHTS = 4;

/**
 * The tilted 3D view of the district. The simulation stays flat and unchanged;
 * this only draws it: a perspective camera that follows the game's 2D camera
 * from the south, real shadows from a sun that matches the aerial photos, and
 * the hooks that let mouse aim and spawn culling work through the perspective.
 */
export class Scene3D {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 1, 1600);
  /** Google's Photorealistic 3D Tiles, when the page asked for them (`?imagery=google3d`). */
  private google: GoogleTiles3D | null = null;
  readonly projector: CameraProjector;
  readonly ground: Ground3D;
  readonly city: City3D;
  readonly actors = new Actors3D();
  private fx = new Fx3D();
  /** The ground on screen, in metres (groundBounds is in world px). */
  private viewM = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  private sun = new THREE.DirectionalLight(0xffffff, 2);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x777777, 1.5);
  private spots: THREE.SpotLight[] = [];
  private presetId = '';
  private sunDir = new THREE.Vector3(0.5, 1, 0.4).normalize();
  private lightsOn = false;
  private viewW = 1280;
  private viewH = 720;
  private v3 = new THREE.Vector3();
  private sources: { x: number; y: number; angle: number; d: number }[] = [];
  private groundBounds: AABB = { minX: -1, minY: -1, maxX: 1, maxY: 1 };
  stats = { roads: 0, buildings: 0, vehicles: 0, npcs: 0 };

  constructor(
    world: WorldMap,
    imagery: ImageryLayer | null,
    /** The 2D canvas (HUD); the WebGL canvas is slipped in right underneath it. */
    hudCanvas: HTMLCanvasElement,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'gl';
    hudCanvas.parentElement!.insertBefore(this.canvas, hudCanvas);
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setClearColor('#14161b');
    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.ground = new Ground3D(world, imagery, aniso);
    this.city = new City3D(world, imagery, aniso);
    this.scene.add(this.ground.group, this.city.group, this.actors.group, this.fx.group);
    if (wantsGoogleTiles()) {
      // Google's photographed 3D city replaces our ground and buildings on screen; the game still plays on OSM
      const start = world.resolveAnchor(WORLD_CONFIG.playerStart);
      this.google = new GoogleTiles3D(this.camera, this.renderer, { x: start.x * S, z: start.y * S });
      this.scene.add(this.google.group);
      this.ground.group.visible = false;
      this.city.group.visible = false;
    }
    this.stats.roads = world.roads.filter((r) => r.drivable).length;

    // what car paint and glass reflect (only PBR materials, i.e. vehicles, use it)
    this.scene.environment = carEnvironment(this.renderer);
    this.scene.add(this.hemi);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.06;
    // photographed shadows are already on the ground under the drawn ones
    this.sun.shadow.intensity = imagery ? 0.62 : 0.85;
    this.scene.add(this.sun, this.sun.target);
    for (let i = 0; i < HEADLIGHTS; i++) {
      const s = new THREE.SpotLight('#fff0c8', 0, 46, 0.5, 0.75, 2);
      this.spots.push(s);
      this.scene.add(s, s.target);
    }

    this.projector = {
      toScreen: (wx, wy) => this.toScreen(wx, wy, AIM_HEIGHT),
      toWorld: (sx, sy) => this.toWorld(sx, sy, AIM_HEIGHT),
      bounds: (margin) => {
        const b = this.groundBounds;
        return { minX: b.minX - margin, minY: b.minY - margin, maxX: b.maxX + margin, maxY: b.maxY + margin };
      },
    };
  }

  setVisible(on: boolean): void {
    this.google?.setVisible(on);
    this.canvas.style.display = on ? 'block' : 'none';
  }

  resize(w: number, h: number, dpr: number): void {
    this.viewW = w;
    this.viewH = h;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, true);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // -------------------------------------------------------------- projection
  /** World px (+ height in metres) → CSS pixels on screen. */
  toScreen(wx: number, wy: number, height = 0): Vec2 {
    const v = this.v3.set(wx * S, height, wy * S).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * this.viewW, y: (-v.y * 0.5 + 0.5) * this.viewH };
  }

  /** Screen point → the world px it covers on the horizontal plane at `height` metres. */
  toWorld(sx: number, sy: number, height = 0): Vec2 {
    const cam = this.camera;
    const v = this.v3.set((sx / this.viewW) * 2 - 1, -(sy / this.viewH) * 2 + 1, 0.5).unproject(cam);
    const dx = v.x - cam.position.x,
      dy = v.y - cam.position.y,
      dz = v.z - cam.position.z;
    // the camera always looks down, but guard the horizon anyway
    const t = dy < -1e-5 ? (height - cam.position.y) / dy : 4000 / (Math.hypot(dx, dz) || 1);
    return { x: (cam.position.x + dx * t) * M, y: (cam.position.z + dz * t) * M };
  }

  // ------------------------------------------------------------- time of day
  private applyTime(p: TimePreset): void {
    this.presetId = p.id;
    this.lightsOn = p.lights > 0;
    const k = (p.ambient[0] + p.ambient[1] + p.ambient[2]) / 765;
    const max = Math.max(...p.ambient, 1);
    const tint = `rgb(${Math.round((p.ambient[0] / max) * 255)},${Math.round((p.ambient[1] / max) * 255)},${Math.round((p.ambient[2] / max) * 255)})`;
    const sky = new THREE.Color().lerpColors(new THREE.Color('#e6eeff'), parseColor(tint), this.lightsOn ? 0.75 : 0);
    this.hemi.color.copy(sky);
    this.hemi.groundColor.copy(sky).multiplyScalar(0.55);
    this.hemi.intensity = 0.4 + 1.2 * k;
    this.sun.color.set(this.lightsOn ? mixHex('#ffffff', p.accent, 0.6) : '#fff3de');
    this.sun.intensity = this.lightsOn ? 2.2 * k * 0.95 : 2.2;
    // the sun stands opposite to where the preset throws its shadows
    const len = p.shadowLen / M;
    this.sunDir.set(-p.shadowDir[0] * len, 1, -p.shadowDir[1] * len).normalize();
    this.renderer.setClearColor(this.lightsOn ? '#0a0b12' : '#23262b');
    this.scene.environmentIntensity = this.lightsOn ? 0.15 + 0.6 * k : 1;
    this.city.applyTime(p);
  }

  // ------------------------------------------------------------------ render
  render(g: Game, alpha: number): void {
    const cam = g.camera;
    const preset = g.timePreset;
    if (preset.id !== this.presetId) this.applyTime(preset);

    // ---- camera: the 2D camera's centre and zoom, seen from the south at a tilt
    const half = cam.viewH / (2 * cam.rzoom * M); // metres from the centre to the top edge in the flat view
    const dist = (half / Math.tan((FOV * Math.PI) / 360)) * 1.12;
    const tx = cam.rx * S,
      tz = cam.ry * S;
    const c = this.camera;
    c.position.set(tx, dist * Math.sin(PITCH), tz + dist * Math.cos(PITCH));
    c.lookAt(tx, 0, tz);
    c.updateMatrixWorld();

    // ground footprint of the view, for spawn culling in the simulation
    const corners = [this.toWorld(0, 0), this.toWorld(this.viewW, 0), this.toWorld(0, this.viewH), this.toWorld(this.viewW, this.viewH)];
    const b = this.groundBounds;
    b.minX = Math.min(...corners.map((p) => p.x));
    b.maxX = Math.max(...corners.map((p) => p.x));
    b.minY = Math.min(...corners.map((p) => p.y));
    b.maxY = Math.max(...corners.map((p) => p.y));

    // ---- sun and its shadow box follow the view
    const reach = Math.min(220, Math.max(70, dist * 1.25));
    const sc = this.sun.shadow.camera;
    if (Math.abs(sc.right - reach) > 6) {
      sc.left = -reach;
      sc.right = reach;
      sc.top = reach;
      sc.bottom = -reach;
      sc.near = 10;
      sc.far = 900;
      sc.updateProjectionMatrix();
    }
    // step the shadow box in whole texels so shadow edges do not crawl as the camera moves
    const texel = (reach * 2) / 2048;
    const sx = Math.round(tx / texel) * texel,
      sz = Math.round((tz - half * 0.35) / texel) * texel;
    this.sun.target.position.set(sx, 0, sz);
    this.sun.position.set(sx + this.sunDir.x * 420, this.sunDir.y * 420, sz + this.sunDir.z * 420);

    const p = g.player;
    const fx = p.vehicle ? p.vehicle.rx(alpha) : p.rx(alpha),
      fy = p.vehicle ? p.vehicle.ry(alpha) : p.ry(alpha);
    const view = this.viewM;
    view.minX = b.minX * S;
    view.minY = b.minY * S;
    view.maxX = b.maxX * S;
    view.maxY = b.maxY * S;
    this.ground.update(tx, tz, view);
    this.city.update(tx, tz, view, c.position.x, c.position.y, c.position.z, fx * S, fy * S);
    this.actors.sync(g, alpha, g.uiTime, this.lightsOn);
    this.fx.sync(g.fx);

    // ---- headlights that really light the road, for the nearest few vehicles
    if (this.lightsOn) this.actors.headlightSources(g, alpha, fx, fy, this.sources);
    else this.sources.length = 0;
    for (let i = 0; i < this.spots.length; i++) {
      const s = this.spots[i]!;
      const src = this.sources[i];
      if (!src) {
        s.intensity = 0;
        continue;
      }
      const cx = Math.cos(src.angle),
        cy = Math.sin(src.angle);
      s.position.set((src.x - cx * 6) * S, 1.5, (src.y - cy * 6) * S);
      s.target.position.set((src.x + cx * 260) * S, 0, (src.y + cy * 260) * S);
      s.intensity = 620;
    }

    this.google?.update(c, this.renderer, performance.now());
    this.renderer.render(this.scene, c);
    this.stats.buildings = this.city.drawnBuildings;
    this.stats.vehicles = this.actors.stats.vehicles;
    this.stats.npcs = this.actors.stats.npcs;
  }
}
