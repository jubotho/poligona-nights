import * as THREE from 'three';
import { carEnvironment } from './carLook';
import type { Game } from '../../Game';
import type { CameraProjector } from '../../core/Camera';
import { M, mixHex } from '../../core/math';
import type { Vec2 } from '../../core/math';
import type { TimePreset } from '../../data/timeOfDay';
import type { ViewDef } from '../../data/views';
import type { Room } from '../../world/RoomPlacement';
import { Actors3D } from './Actors3D';
import { CAMERA_RIGS } from './CameraRigs';
import type { RigFrame } from './CameraRigs';
import { Fx3D } from './Fx3D';
import { GoogleTiles3D, wantsGoogleTiles } from './GoogleTiles3D';
import { Rooms3D, keepCameraIn } from './Room3D';
import { S, parseColor } from './util';
import type { Ground } from './util';

/** Mouse aim and screen prompts are projected at chest height, so pointing at a person hits the person. */
const AIM_HEIGHT = 1.1;

/**
 * The 3D view. The city on screen is Google's Photorealistic 3D Tiles; we draw only
 * what moves (people, cars, pickups, markers, effects) on top of it. The simulation
 * stays flat and unchanged (OpenStreetMap streets and walls); what we draw stands on
 * the real ground (`ground`, from the tiles' TerrainMap). Without the tiles (no key, or
 * `?google=off` in tests) a plain flat ground stands in for the city.
 */
export class Scene3D {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.12, 700);
  /** The view the camera was last set up for, and what its rig reported. */
  private viewDef: ViewDef | null = null;
  private rig: RigFrame = { body: true };
  /** Sky (and fog) colour of the current time of day. */
  private sky = new THREE.Color('#b4c8dc');
  private google: GoogleTiles3D | null = null;
  readonly projector: CameraProjector;
  readonly actors = new Actors3D();
  private fx = new Fx3D();
  private sun = new THREE.DirectionalLight(0xffffff, 2);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x777777, 1.5);
  private presetId = '';
  private viewW = 1280;
  private viewH = 720;
  private v3 = new THREE.Vector3();
  stats = { vehicles: 0, npcs: 0 };
  /** The rooms behind doors (shops), and the plates over their doors. */
  private rooms = new Rooms3D();
  /** The floor of the room the player is in; null in the street. */
  private floor: number | null = null;
  /** The ground of the street: Google's, or flat without the tiles. */
  private readonly street: Ground = (x, z) => this.google?.terrain.heightAt(x, z) ?? 0;
  /** The real ground under a point; in a room, its floor. */
  readonly ground: Ground = (x, z) => this.floor ?? this.street(x, z);

  constructor(
    /** The 2D canvas (HUD); the WebGL canvas is slipped in right underneath it. */
    hudCanvas: HTMLCanvasElement,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'gl';
    hudCanvas.parentElement!.insertBefore(this.canvas, hudCanvas);
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.scene.add(this.actors.group, this.fx.group, this.rooms.group);
    if (wantsGoogleTiles()) {
      this.google = new GoogleTiles3D(this.camera, this.renderer);
      this.scene.add(this.google.group);
    } else {
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#6d7266' }));
      ground.position.y = -0.02;
      this.scene.add(ground);
    }

    // what car paint and glass reflect (only PBR materials, i.e. vehicles, use it)
    this.scene.environment = carEnvironment(this.renderer);
    this.scene.add(this.hemi, this.sun, this.sun.target);

    this.projector = {
      toScreen: (wx, wy) => this.toScreen(wx, wy, AIM_HEIGHT),
      toWorld: (sx, sy) => this.toWorld(sx, sy, AIM_HEIGHT),
      bounds: (margin) => {
        // everything within the draw distance, all round (you can turn)
        const c = this.camera.position;
        const r = (this.viewDef?.drawDistance ?? 400) * M + margin;
        return { minX: c.x * M - r, minY: c.z * M - r, maxX: c.x * M + r, maxY: c.z * M + r };
      },
      isVisible: (x, y, margin) => this.sees(x, y, margin),
    };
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
  /** World px (+ metres above the ground) → CSS pixels on screen; points behind the camera are nowhere on screen. */
  toScreen(wx: number, wy: number, above = 0): Vec2 {
    const v = this.v3.set(wx * S, this.ground(wx * S, wy * S) + above, wy * S).project(this.camera);
    if (v.z > 1) return { x: -1e5, y: -1e5 };
    return { x: (v.x * 0.5 + 0.5) * this.viewW, y: (-v.y * 0.5 + 0.5) * this.viewH };
  }

  /** Screen point → the world px it covers at `above` metres over the ground. */
  toWorld(sx: number, sy: number, above = 0): Vec2 {
    const cam = this.camera;
    const c = cam.position;
    const v = this.v3.set((sx / this.viewW) * 2 - 1, -(sy / this.viewH) * 2 + 1, 0.5).unproject(cam);
    const dx = v.x - c.x,
      dy = v.y - c.y,
      dz = v.z - c.z;
    // looking at or above the horizon: a point far ahead
    if (dy >= -1e-5) {
      const t = 4000 / (Math.hypot(dx, dz) || 1);
      return { x: (c.x + dx * t) * M, y: (c.z + dz * t) * M };
    }
    // the plane at the ground under the camera, then twice more at the ground where the ray lands
    let x = c.x,
      z = c.z;
    for (let i = 0; i < 3; i++) {
      const t = Math.max(0, (this.ground(x, z) + above - c.y) / dy);
      x = c.x + dx * t;
      z = c.z + dz * t;
    }
    return { x: x * M, y: z * M };
  }

  /**
   * Could the player see this ground point? Within the draw distance and inside the
   * camera's horizontal view cone (grown by `margin`), or right beside the camera.
   */
  private sees(x: number, y: number, margin: number): boolean {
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

  // ------------------------------------------------------------- time of day
  private applyTime(p: TimePreset): void {
    this.presetId = p.id;
    const night = p.lights > 0;
    const k = (p.ambient[0] + p.ambient[1] + p.ambient[2]) / 765;
    const max = Math.max(...p.ambient, 1);
    const tint = `rgb(${Math.round((p.ambient[0] / max) * 255)},${Math.round((p.ambient[1] / max) * 255)},${Math.round((p.ambient[2] / max) * 255)})`;
    const light = new THREE.Color().lerpColors(new THREE.Color('#e6eeff'), parseColor(tint), night ? 0.75 : 0);
    this.hemi.color.copy(light);
    this.hemi.groundColor.copy(light).multiplyScalar(0.55);
    this.hemi.intensity = 0.4 + 1.2 * k;
    this.sun.color.set(night ? mixHex('#ffffff', p.accent, 0.6) : '#fff3de');
    this.sun.intensity = night ? 2.2 * k * 0.95 : 2.2;
    // the sun stands opposite to where the preset throws its shadows
    const len = p.shadowLen / M;
    this.sun.position.set(p.shadowDir[0] * -len * 100, 100, p.shadowDir[1] * -len * 100);
    // hazy blue by day, tinted by the preset at dusk / night
    this.sky.set(night ? '#0c0f1a' : '#b4c8dc').lerp(new THREE.Color(p.accent), night ? 0.12 : 0.1);
    this.applySky();
    this.scene.environmentIntensity = night ? 0.15 + 0.6 * k : 1;
  }

  // ------------------------------------------------------------------- views
  /** Lens, clipping, sky and fog for a view. */
  private setView(view: ViewDef): void {
    this.viewDef = view;
    const c = this.camera;
    c.fov = view.fov;
    c.far = view.drawDistance * 1.6;
    c.updateProjectionMatrix();
    this.applySky();
  }

  private applySky(): void {
    const d = this.viewDef?.drawDistance ?? 400;
    this.scene.background = this.sky;
    this.scene.fog = new THREE.Fog(this.sky, d * 0.3, d);
  }

  // ------------------------------------------------------------------- rooms
  /** Into a room (the street and Google's city hidden, the room's light) or back out. */
  private goTo(here: Room | null): void {
    this.actors.space = here?.def.id ?? '';
    if (this.google) this.google.group.visible = !here;
    if (here) {
      this.floor = this.street(here.outside.x * S, here.outside.y * S);
      this.hemi.color.set('#fff6e8');
      this.hemi.groundColor.set('#8a7a60');
      this.hemi.intensity = 1.9;
      this.sun.color.set('#fff3de');
      this.sun.intensity = 0.9;
      // strip lights overhead: the light comes from above
      this.sun.position.set(20, 100, 35);
      this.scene.environmentIntensity = 0.6;
    } else {
      this.floor = null;
      // the time of day's light again
      this.presetId = '';
    }
  }

  // ------------------------------------------------------------------ render
  render(g: Game, alpha: number): void {
    const here = g.indoors.here;
    if ((here?.def.id ?? '') !== this.actors.space) this.goTo(here);
    const preset = g.timePreset;
    if (!here && preset.id !== this.presetId) this.applyTime(preset);
    const view = g.views.current;
    if (view !== this.viewDef) this.setView(view);

    // the view's rig places the camera
    const c = this.camera;
    CAMERA_RIGS[view.rig]({ g, alpha, view, camera: c, ground: this.ground }, this.rig);
    if (here && this.floor !== null) {
      const p0 = g.player;
      const head = keepCameraIn(here, this.floor, c, p0.rx(alpha) * S, this.floor + 1.6, p0.ry(alpha) * S);
      if (view.rig !== 'eye') this.rig.body = head > 0.9;
    }
    c.updateMatrixWorld();
    this.actors.showBody = this.rig.body;

    const p = g.player;
    const fx = p.vehicle ? p.vehicle.rx(alpha) : p.rx(alpha),
      fy = p.vehicle ? p.vehicle.ry(alpha) : p.ry(alpha);
    this.actors.sync(g, alpha, g.uiTime, preset.lights > 0, this.ground);
    this.fx.sync(g.fx, this.ground);
    this.rooms.sync(g.indoors.rooms, here, this.floor ?? 0, this.street, g.uiTime);
    if (!here) this.google?.update(c, this.renderer, performance.now(), fx * S, fy * S, g.world);
    this.renderer.render(this.scene, c);
    this.stats.vehicles = this.actors.stats.vehicles;
    this.stats.npcs = this.actors.stats.npcs;
  }
}
