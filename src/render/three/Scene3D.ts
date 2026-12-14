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
import { S, parseColor } from './util';
import { CAMERA_RIGS } from './CameraRigs';
import type { RigFrame } from './CameraRigs';
import type { ViewDef } from '../../data/views';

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
  readonly camera = new THREE.PerspectiveCamera(36, 16 / 9, 1, 1600);
  /** The view the camera was last set up for, and what its rig reported. */
  private viewDef: ViewDef | null = null;
  private rig: RigFrame = { centreX: 0, centreZ: 0, eyeLevel: false, body: true, markers: true };
  /** Sky (and fog) colour of the current time of day. */
  private sky = new THREE.Color('#a9c3dd');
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
      this.google = new GoogleTiles3D(this.camera, this.renderer);
      this.scene.add(this.google.group);
      this.ground.group.visible = false;
      this.city.group.visible = false;
      // the photographed blocks and crowns cannot be faded: the player's ring shows through them
      this.actors.showThrough(true);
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
      isVisible: (x, y, margin) => this.sees(x, y, margin),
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
    // behind the camera (eye-level views): nowhere on screen
    if (v.z > 1) return { x: -1e5, y: -1e5 };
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
    // sky and haze for the eye-level views: hazy blue by day, tinted by the preset at dusk / night
    this.sky.set(this.lightsOn ? '#0c0f1a' : '#b4c8dc').lerp(new THREE.Color(p.accent), this.lightsOn ? 0.12 : 0.1);
    this.applySky();
    this.scene.environmentIntensity = this.lightsOn ? 0.15 + 0.6 * k : 1;
    this.city.applyTime(p);
  }

  // ------------------------------------------------------------------- views
  /** Lens, clipping, sky and fog for a view: eye-level views see the horizon. */
  private setView(view: ViewDef): void {
    this.viewDef = view;
    const c = this.camera;
    const eye = view.rig !== 'top';
    c.fov = view.fov;
    c.near = eye ? 0.12 : 1;
    c.far = eye ? view.drawDistance * 1.6 : 1600;
    c.updateProjectionMatrix();
    this.applySky();
  }

  private applySky(): void {
    const eye = this.viewDef !== null && this.viewDef.rig !== 'top';
    if (eye && this.viewDef) {
      const d = this.viewDef.drawDistance;
      this.scene.background = this.sky;
      this.scene.fog = new THREE.Fog(this.sky, d * 0.3, d);
    } else {
      this.scene.background = null;
      this.scene.fog = null;
    }
  }

  /**
   * Could the player see this ground point? From above: inside the ground footprint. At
   * eye level: within the draw distance and inside the camera's horizontal view cone
   * (grown by `margin`), or right beside the camera.
   */
  private sees(x: number, y: number, margin: number): boolean {
    const b = this.groundBounds;
    if (!this.rig.eyeLevel) return x >= b.minX - margin && x <= b.maxX + margin && y >= b.minY - margin && y <= b.maxY + margin;
    const c = this.camera;
    const dx = x * S - c.position.x,
      dz = y * S - c.position.z;
    const d = Math.hypot(dx, dz);
    const m = margin * S;
    if (d > (this.viewDef?.drawDistance ?? 400) + m) return false;
    if (d <= m + 3) return true;
    const f = c.getWorldDirection(this.v3);
    const fl = Math.hypot(f.x, f.z) || 1;
    const cos = (dx * f.x + dz * f.z) / (d * fl);
    const halfH = Math.atan(Math.tan((c.fov * Math.PI) / 360) * c.aspect);
    return Math.acos(Math.max(-1, Math.min(1, cos))) <= halfH + Math.asin(Math.min(1, m / d)) + 0.05;
  }

  // ------------------------------------------------------------------ render
  render(g: Game, alpha: number): void {
    const preset = g.timePreset;
    if (preset.id !== this.presetId) this.applyTime(preset);
    const view = g.views.shown(g.state === 'menu');
    if (view !== this.viewDef) this.setView(view);

    // ---- camera: the view's rig places it
    const c = this.camera;
    const rig = this.rig;
    CAMERA_RIGS[view.rig]({ g, alpha, view, camera: c }, rig);
    c.updateMatrixWorld();
    const tx = rig.centreX,
      tz = rig.centreZ;
    this.actors.showPlayer(rig.body, rig.markers);

    // what is on screen, for streaming and for spawn culling in the simulation
    const b = this.groundBounds;
    if (rig.eyeLevel) {
      // the horizon is in view: everything within the draw distance, all round (you can turn)
      const r = view.drawDistance * M;
      b.minX = c.position.x * M - r;
      b.maxX = c.position.x * M + r;
      b.minY = c.position.z * M - r;
      b.maxY = c.position.z * M + r;
    } else {
      const corners = [this.toWorld(0, 0), this.toWorld(this.viewW, 0), this.toWorld(0, this.viewH), this.toWorld(this.viewW, this.viewH)];
      b.minX = Math.min(...corners.map((p) => p.x));
      b.maxX = Math.max(...corners.map((p) => p.x));
      b.minY = Math.min(...corners.map((p) => p.y));
      b.maxY = Math.max(...corners.map((p) => p.y));
    }

    // ---- sun and its shadow box follow the view (at eye level: the street ahead of you)
    const dist = c.position.distanceTo(this.v3.set(tx, 0, tz));
    const reach = rig.eyeLevel ? 90 : Math.min(220, Math.max(70, dist * 1.25));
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
    const ahead = c.getWorldDirection(this.v3);
    const lead = rig.eyeLevel ? reach * 0.6 : 0;
    const sx = Math.round((tx + ahead.x * lead) / texel) * texel,
      sz = Math.round((tz + (rig.eyeLevel ? ahead.z * lead : -(dist * 0.25))) / texel) * texel;
    this.sun.target.position.set(sx, 0, sz);
    this.sun.position.set(sx + this.sunDir.x * 420, this.sunDir.y * 420, sz + this.sunDir.z * 420);

    const p = g.player;
    const fx = p.vehicle ? p.vehicle.rx(alpha) : p.rx(alpha),
      fy = p.vehicle ? p.vehicle.ry(alpha) : p.ry(alpha);
    const vm = this.viewM;
    vm.minX = b.minX * S;
    vm.minY = b.minY * S;
    vm.maxX = b.maxX * S;
    vm.maxY = b.maxY * S;
    this.ground.update(tx, tz, vm);
    this.city.update(tx, tz, vm, c.position.x, c.position.y, c.position.z, fx * S, fy * S);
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

    this.google?.update(c, this.renderer, performance.now(), fx * S, fy * S);
    this.renderer.render(this.scene, c);
    this.stats.buildings = this.city.drawnBuildings;
    this.stats.vehicles = this.actors.stats.vehicles;
    this.stats.npcs = this.actors.stats.npcs;
  }
}
