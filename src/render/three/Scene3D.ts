import { FROST } from '../../data/frost';
import { PLANES } from '../../data/planes';
import * as THREE from 'three';
import type { Slot } from '../../game/Slot';
import type { CameraProjector } from '../../core/Camera';
import { M } from '../../core/math';
import type { Vec2 } from '../../core/math';
import { PHOTO } from '../../data/photo';
import { LOOK } from '../../data/look';
import { DAY_CYCLE } from '../../data/timeOfDay';
import { newSky, skyAt, sunDirection } from '../../systems/DayClock';
import type { QualityLevel } from '../../data/quality';
import type { ViewDef } from '../../data/views';
import type { Room } from '../../world/RoomPlacement';
import { Actors3D } from './Actors3D';
import { NameTags3D } from './NameTags3D';
import { SightMarks3D } from './SightMarks3D';
import { CAMERA_RIGS } from './CameraRigs';
import type { RigFrame } from './CameraRigs';
import { Fx3D } from './Fx3D';
import { Water3D } from './Water3D';
import { Frost3D } from './Frost3D';
import { GoogleTiles3D, wantsGoogleTiles } from './GoogleTiles3D';
import { UnderDecks3D } from './UnderDecks3D';
import { HeadLights3D } from './HeadLights3D';
import { drawShot } from './photoShot';
import { Rooms3D, keepCameraIn } from './Room3D';
import { Reflections } from './reflections';
import { Sky3D } from './Sky3D';
import { newNightEvents, nightAt } from './nightSky';
import { NeonMap } from './NeonMap';
import { NeonSigns3D } from './NeonSigns3D';
import { StreetLights3D } from './StreetLights3D';
import { TOUCH_FIRST } from '../../core/Device';
import type { WorldMap } from '../../world/WorldMap';
import { S } from './util';
import type { Ground, LevelGround, Stand } from './util';
import type { TileDiag } from '../Diagnostics';

/** Mouse aim and screen prompts are projected at chest height, so pointing at a person hits the person. */
const AIM_HEIGHT = FROST.chest;
/** Seconds over which a thing is taken up onto a bridge's deck, or set down from it, where the deck's end and the street do not quite meet. */
const DECK_EASE = 0.35;

/** A colour's hue as light, as bright as white is. */
function unitLight(hex: string): THREE.Color {
  const c = new THREE.Color(hex);
  return c.multiplyScalar(1 / (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b));
}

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
  /** The quality step the view is drawn at (set by the Renderer). */
  private quality: QualityLevel = { pixelRatio: 1, errorTarget: 20, distance: 1 };
  private rig: RigFrame = { body: true };
  /** The sky dome (sun, clouds, moon, stars) and the light of the hour, from the clock. */
  private sky = new Sky3D(DAY_CYCLE.clouds.cover, DAY_CYCLE.clouds.wind);
  private skyState = newSky();
  private fog = new THREE.Fog('#b4c8dc', 100, 400);
  private night = newNightEvents();
  private sunV = new THREE.Vector3();
  private readonly shadeNow = new THREE.Color();
  /** Street lamps: poles, glowing lamps and the light they throw on the city. */
  private lamps: StreetLights3D;
  /** The night's coloured lights on the city (lamps that are not amber, neon signs), and the signs themselves. */
  private readonly neon = new NeonMap();
  private signs: NeonSigns3D;
  /** The headlights of the cars round the camera, as light on the city. */
  readonly beams: HeadLights3D;
  private google: GoogleTiles3D | null = null;
  /** Under the bridges: the space taken out of Google's city, and what we draw there. */
  private underDecks: UnderDecks3D | null = null;
  readonly projector: CameraProjector;
  readonly actors = new Actors3D();
  /** The other players' names over their heads and cars (the shared world). */
  private readonly tags = new NameTags3D();
  private fx = new Fx3D();
  private water = new Water3D();
  private frost = new Frost3D(this.actors);
  private sun = new THREE.DirectionalLight(0xffffff, 2);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x777777, 1.5);
  /** The neon on our own cars and people, with the lamps on: magenta from the west, cyan from the east, low over the roofs (`LOOK.neon`). */
  private readonly neonWest = new THREE.DirectionalLight(LOOK.palette.magenta, 0);
  private readonly neonEast = new THREE.DirectionalLight(LOOK.palette.cyan, 0);
  /** The look's violet, as bright as white is: what the hour's light does not reach leans to it (`LOOK`). */
  private readonly shade = unitLight(LOOK.palette.violet);
  /** What car paint and glass mirror: by day what it always was, by night the night (only PBR materials, i.e. vehicles, use it). */
  private readonly reflections: Reflections;
  private viewW = 1280;
  private viewH = 720;
  private v3 = new THREE.Vector3();
  stats = { vehicles: 0, npcs: 0 };
  /** The rooms behind doors (shops), and the plates over their doors. */
  private rooms = new Rooms3D();
  /** The red columns over the monuments this player has still to photograph. */
  private sightMarks = new SightMarks3D();
  /** The floor of the room the player is in; null in the street. */
  private floor: number | null = null;
  /** The ground of the street: Google's, or flat without the tiles. */
  private readonly street: Ground = (x, z) => this.google?.terrain.heightAt(x, z) ?? 0;
  /** The real ground under a point; in a room, its floor. */
  readonly ground: Ground = (x, z) => this.floor ?? this.street(x, z);
  /** A bridge's deck at a point; NaN where there is none. */
  private readonly deckAt: Ground = (x, z) => this.google?.terrain.deckAt(x, z) ?? NaN;
  /** What is on a bridge stands on its deck where that has been measured, on the street elsewhere. */
  private readonly deck: Ground = (x, z) => {
    const d = this.deckAt(x, z);
    return d === d ? d : this.street(x, z);
  };
  /** The ground the viewer's hero stands on this frame (a bridge's deck, when they are on one): what the screen's points are measured over. */
  private under: Ground = this.ground;
  /** The ground of a level, for what has no body to be taken up or set down (smoke, a tyre's mark, a ball of snow in the air); in a room, its floor. */
  private readonly levelGround: LevelGround = (level) => (level && this.floor === null ? this.deck : this.ground);
  /**
   * How far up onto a deck each car and person is drawn (0 the street, 1 the deck), and
   * when it was last asked: where a deck's end and the street do not quite meet, it is
   * taken up or set down over `DECK_EASE` seconds, never in one frame.
   */
  private readonly lift = new WeakMap<object, { w: number; at: number }>();
  /** The frame's time (s), for `lift`. */
  private now = 0;
  /**
   * The ground a car or a person stands on: a bridge's deck or the street under it, as the
   * simulation says (`Entity.level`: the view never guesses); in a room, its floor.
   */
  readonly stand: Stand = (on) => {
    if (this.floor !== null) return this.ground;
    const to = on.level > 0 ? 1 : 0;
    let l = this.lift.get(on);
    // first seen: where it is
    if (!l) this.lift.set(on, (l = { w: to, at: this.now }));
    if (l.w !== to) {
      const step = (this.now - l.at) / DECK_EASE;
      l.w = to ? Math.min(1, l.w + step) : Math.max(0, l.w - step);
    }
    l.at = this.now;
    const w = l.w;
    if (w === 0) return this.street;
    if (w === 1) return this.deck;
    return (x, z) => {
      const s = this.street(x, z),
        d = this.deckAt(x, z);
      return d === d ? s + (d - s) * w : s;
    };
  };

  /**
   * The browser took the graphics away (a phone, the page long in the background): what
   * was drawn is gone, and the city's textures cannot be made again from what is kept.
   */
  onContextLost: (() => void) | null = null;

  constructor(
    /** The 2D canvas (HUD); the WebGL canvas is slipped in right underneath it. */
    hudCanvas: HTMLCanvasElement,
    world: WorldMap,
  ) {
    this.lamps = new StreetLights3D(world, this.neon);
    this.signs = new NeonSigns3D(world, this.neon);
    // with the lamps: not seen from inside a room
    this.lamps.group.add(this.signs.mesh);
    this.beams = new HeadLights3D();
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'gl';
    hudCanvas.parentElement!.insertBefore(this.canvas, hudCanvas);
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.onContextLost?.();
    });
    this.scene.add(this.sky.mesh, this.lamps.group, this.actors.group, this.fx.group, this.water.group, this.frost.group, this.rooms.group, this.tags.group, this.sightMarks.mesh);
    // updated once per frame in render(), before the batches read them
    this.scene.matrixWorldAutoUpdate = false;
    const lights = { ...this.lamps.uniforms, ...this.neon.uniforms, ...this.beams.uniforms };
    const tint = (m: THREE.Material): void => this.sky.tint(m, lights);
    this.scene.fog = this.fog;
    this.scene.background = this.sky.haze;
    if (wantsGoogleTiles()) {
      this.google = new GoogleTiles3D(this.camera, this.renderer, tint);
      this.underDecks = new UnderDecks3D();
      this.scene.add(this.google.group, this.underDecks.group);
    } else {
      // unlit, like Google's photographed city, and lit the same way by the hour and the lamps
      const flat = new THREE.MeshBasicMaterial({ color: '#7a7f74' });
      tint(flat);
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000).rotateX(-Math.PI / 2), flat);
      ground.position.y = -0.02;
      this.scene.add(ground);
    }

    this.reflections = new Reflections(this.renderer);
    this.scene.environment = this.reflections.texture;
    // X is east
    this.neonWest.position.set(-100, 30, 20);
    this.neonEast.position.set(100, 30, -20);
    this.scene.add(this.hemi, this.sun, this.sun.target, this.neonWest, this.neonEast);

    this.projector = {
      toScreen: (wx, wy, above = AIM_HEIGHT) => this.toScreen(wx, wy, above),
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
    const v = this.v3.set(wx * S, this.under(wx * S, wy * S) + above, wy * S).project(this.camera);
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
      const t = Math.max(0, (this.under(x, z) + above - c.y) / dy);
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
  /** The sky and the light of the hour (in the street; a room has its own light). */
  private applyTime(me: Slot): void {
    const s = skyAt(me.g.clock.hour, this.skyState);
    const sun = sunDirection(me.g.clock.hour);
    nightAt(me.g.time, me.g.clock.day, me.g.seed, this.sunV.set(sun.x, sun.y, sun.z), this.night);
    this.sky.sync(s, sun, me.g.time, this.camera, this.night);
    const c = this.camera.position;
    this.lamps.update(c.x, c.z, me.g.clock.lights, s.night, this.street, this.deckAt, this.renderer);
    this.signs.update(c.x, c.z, s.night, me.g.uiTime, this.street);
    this.neon.update(c.x, c.z, this.street(c.x, c.z), s.night, this.renderer);
    // by day the sun lights the street, by night the moon (opposite it)
    const k = sun.y >= 0 ? 1 : -1;
    this.sun.position.set(sun.x * k * 100, Math.max(0.06, sun.y * k) * 100, sun.z * k * 100);
    this.sun.color.setRGB(s.sun[0], s.sun[1], s.sun[2], THREE.SRGBColorSpace);
    this.sun.intensity = s.sunLight;
    this.hemi.color.setRGB(s.ambient[0], s.ambient[1], s.ambient[2], THREE.SRGBColorSpace);
    // from below comes what the sky's light left: dimmer, and by night as violet as the look says, like the city's shade
    const g = this.hemi.groundColor.copy(this.hemi.color).multiplyScalar(0.55);
    g.lerp(this.shadeNow.copy(this.shade).multiplyScalar(0.2126 * g.r + 0.7152 * g.g + 0.0722 * g.b), s.shade);
    this.hemi.intensity = s.ambientLight;
    this.neonWest.intensity = this.neonEast.intensity = LOOK.neon.models * s.night;
    // the day's picture is dimmed as the light goes, as it always was; the night's is of the night already
    this.reflections.update(s, sun, this.now);
    const dimmed = Math.min(1, Math.max(0.12, s.ambientLight / 1.6));
    this.scene.environmentIntensity = dimmed + (1 - dimmed) * s.night;
    this.fog.color.copy(this.sky.haze);
  }

  // ------------------------------------------------------------------- views
  /**
   * Lens, clipping, sky and fog for a view, drawn as far as the quality step allows.
   * What the player could see (`sees`, `bounds`) keeps the view's whole distance: the
   * game is the same on every step, only the fog comes closer.
   */
  private setView(view: ViewDef): void {
    this.viewDef = view;
    this.camera.fov = view.fov;
    this.lens(this.reach);
  }

  /** How much further than the view's own distance it is drawn now: further from up high (`PLANES.view`). */
  private reach = 1;

  private lens(reach: number): void {
    this.reach = reach;
    const c = this.camera;
    const d = (this.viewDef?.drawDistance ?? 420) * this.quality.distance * reach;
    c.far = d * 1.6;
    // a lens that sees kilometres starts a little further from the eye, or far things flicker
    c.near = 0.12 * Math.min(reach, 12);
    c.updateProjectionMatrix();
    // up high the haze starts further out, or the near city is lost in it too
    const V = PLANES.view;
    const up = (reach - 1) / Math.max(1, this.most - 1);
    this.fog.near = d * (0.3 + (V.clear - 0.3) * Math.min(1, up));
    this.fog.far = d;
    // nothing of ours is posed or drawn past where the fog has taken it: nearer on the coarse steps
    this.actors.seenTo = d;
  }

  /** How many times further the view may reach up high on this device. */
  private readonly most = TOUCH_FIRST ? PLANES.view.phone : PLANES.view.most;

  /** The camera `h` m over the ground: the view reaches as far as that height lets it see. */
  private rise(h: number): void {
    const V = PLANES.view;
    const reach = Math.min(this.most, 1 + Math.max(0, h - V.from) / V.per);
    if (Math.abs(reach - this.reach) > this.reach * 0.04 || (reach === 1 && this.reach !== 1)) this.lens(reach);
  }

  /** How sharp and how far the view is drawn (src/data/quality.ts). */
  setQuality(q: QualityLevel): void {
    this.quality = q;
    this.google?.setDetail(q.errorTarget);
    if (this.viewDef) this.setView(this.viewDef);
  }

  // ------------------------------------------------------------------- rooms
  /** Into a room (the street and Google's city hidden, the room's light) or back out. */
  private goTo(here: Room | null): void {
    this.actors.space = here?.def.id ?? '';
    if (this.google) this.google.group.visible = !here;
    if (this.underDecks) this.underDecks.group.visible = !here;
    if (here) {
      this.floor = this.street(here.outside.x * S, here.outside.y * S);
      this.hemi.color.set('#fff6e8');
      this.hemi.groundColor.set('#8a7a60');
      this.hemi.intensity = 1.9;
      this.sun.color.set('#fff3de');
      this.sun.intensity = 0.9;
      // strip lights overhead: the light comes from above
      this.sun.position.set(20, 100, 35);
      this.neonWest.intensity = this.neonEast.intensity = 0;
      this.scene.environmentIntensity = 0.6;
    } else this.floor = null;
  }

  // ------------------------------------------------------------------ render
  render(me: Slot, alpha: number): void {
    const here = me.indoors.here;
    if ((here?.def.id ?? '') !== this.actors.space) this.goTo(here);
    // photo mode has a lens of its own; the player's view waits untouched
    const view = me.photo.open ? PHOTO.view : me.views.current;
    if (view !== this.viewDef) this.setView(view);

    // the view's rig places the camera, on the ground of what it follows
    const c = this.camera;
    const p0 = me.player,
      focus = p0.vehicle ?? p0;
    this.now = performance.now() / 1000;
    // on the deck or the street its hero, or their car, is on
    this.under = this.stand(focus);
    CAMERA_RIGS[view.rig]({ me, alpha, view, camera: c, ground: this.under }, this.rig);
    this.rise(c.position.y - this.ground(c.position.x, c.position.z));
    if (here && this.floor !== null) {
      const head = keepCameraIn(here, this.floor, c, p0.rx(alpha) * S, this.floor + 1.6, p0.ry(alpha) * S);
      if (view.rig !== 'eye') this.rig.body = head > 0.9;
    }
    c.updateMatrixWorld();
    if (!here) this.applyTime(me);
    else this.sky.sync(this.skyState, sunDirection(me.g.clock.hour), me.g.time, c, this.night);
    this.lamps.group.visible = !here;
    this.actors.showBody = this.rig.body;
    this.actors.eyes = view.rig === 'eye' ? c : null;

    const p = me.player;
    const fx = p.vehicle ? p.vehicle.rx(alpha) : p.rx(alpha),
      fy = p.vehicle ? p.vehicle.ry(alpha) : p.ry(alpha);
    this.actors.sync(me, alpha, me.g.uiTime, me.g.clock.lights > 0.5, this.ground, this.stand, this.levelGround, c);
    // the cars found lit light the city ahead of them (in a room there is no city)
    this.beams.update(this.actors.beams, here ? 0 : this.actors.beamCount, c.position.x, c.position.z, this.renderer);
    this.tags.sync(me, alpha, this.actors.space, this.stand);
    this.fx.sync(me.g.fx, this.levelGround);
    this.water.sync(me.g, alpha, me.g.uiTime, this.levelGround, this.actors.space);
    this.frost.sync(me, alpha, me.g.uiTime, this.levelGround, this.actors.space);
    this.rooms.sync(me.g.rooms.list, here, this.floor ?? 0, this.street, me.g.uiTime, c, this.fog.far);
    // not in a picture: the first one of a monument is taken before the server has said it is found
    this.sightMarks.sync(me, c.position.x, c.position.z, this.ground, me.g.uiTime, !here && !me.photo.open);
    if (!here) this.google?.update(c, this.renderer, performance.now(), fx * S, fy * S, me.g.world);
    if (!here && this.google) this.underDecks?.update(fx * S, fy * S, this.google.terrain, me.g.world);
    // the matrices once, for the batches and the render alike
    this.scene.updateMatrixWorld();
    this.actors.batches.draw(c);
    this.renderer.render(this.scene, c);
    this.stats.vehicles = this.actors.stats.vehicles;
    this.stats.npcs = this.actors.stats.npcs;
  }

  /** The frame just drawn, again at `w` × `h` pixels, sharper than the screen (`photoShot.ts`); call right after `render`. */
  shoot(w: number, h: number, samples: number): { canvas: HTMLCanvasElement; tiles: number } {
    return drawShot(this.renderer, this.scene, this.camera, w, h, samples);
  }

  /** The attribution of Google's city on screen now; '' without the city (or in a room, where it is hidden). */
  get credit(): string {
    return this.google?.group.visible ? this.google.credit : '';
  }

  /** How much coarser Google's city is drawn than the quality step, to stay within its memory (1: not at all). */
  get coarser(): number {
    return this.google?.coarser ?? 1;
  }

  /** Google's tiles as the diagnostics panel shows them; null without them (`?google=off`). */
  tileDiag(): TileDiag | null {
    return this.google?.diag() ?? null;
  }
}
