import { TOUCH_FIRST } from '../core/Device';
import { TOUCH } from '../data/phone';
import { QUALITY, QUALITY_STEPS } from '../data/quality';
import type { QualityLevel } from '../data/quality';
import { QualityGovernor } from './QualityGovernor';
import type { Slot } from '../game/Slot';
import type { WorldMap } from '../world/WorldMap';
import { HudRenderer } from './HudRenderer';
import { ImageryLayer } from './ImageryLayer';
import { MapLayer } from './hud/MapLayer';
import { drawPopups } from './hud/popups';
import { Scene3D } from './three/Scene3D';

/**
 * The quality step this device last settled on (kept in the browser, a phone and a computer
 * apart): the next visit starts there, not at the sharpest step with a stutter down the
 * ladder every time. The governor still steps up from it when frames are fast.
 */
const QUALITY_KEY = `poligona.quality.${TOUCH_FIRST ? 'phone' : 'computer'}`;

function remembered(count: number): number {
  try {
    const n = Number(localStorage.getItem(QUALITY_KEY) ?? 0);
    return Number.isInteger(n) ? Math.max(0, Math.min(count - 1, n)) : 0;
  } catch {
    return 0; // storage is off (private browsing): start at the sharpest
  }
}

function remember(level: number): void {
  try {
    localStorage.setItem(QUALITY_KEY, String(level));
  } catch {
    /* storage is off or full: nothing is kept */
  }
}

/**
 * Draws the game: the 3D scene (first person or behind the hero, see
 * `src/data/views.ts`) on a WebGL canvas, and over it, on the 2D canvas, the
 * floating text, a vignette and the HUD.
 */
export class Renderer {
  readonly ctx: CanvasRenderingContext2D;
  readonly hud: HudRenderer;
  /** Aerial photos of the district for the minimap and the Tab map (null when they have not been baked). */
  readonly imagery: ImageryLayer | null;
  readonly scene: Scene3D;
  dpr = 1;
  w = 1280;
  h = 720;
  /** Counters for debugging / automated checks. */
  stats = { vehicles: 0, npcs: 0 };
  /** The quality ladder of this device, and the step the view is drawn at. */
  readonly levels: QualityLevel[] = TOUCH_FIRST ? QUALITY.phone : QUALITY.computer;
  private readonly governor = new QualityGovernor(QUALITY_STEPS, this.levels.length);
  /** `?quality=N` holds a step (testing); null: the governor picks. */
  private readonly held: number | null;
  private lastFrame = -1;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    world: WorldMap,
  ) {
    // transparent canvas: only the HUD is drawn here, over the WebGL one
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
    this.imagery = world.imagery ? new ImageryLayer(world.imagery, import.meta.env.BASE_URL) : null;
    this.hud = new HudRenderer(new MapLayer(world, this.imagery), world);
    this.scene = new Scene3D(canvas, world);
    const q = new URLSearchParams(location.search).get('quality');
    this.held = q === null || q === '' || !Number.isFinite(Number(q)) ? null : Math.max(0, Math.min(this.levels.length - 1, Math.round(Number(q))));
    this.governor.level = this.held ?? remembered(this.levels.length);
    this.scene.setQuality(this.quality);
    this.resize();
  }

  /** The quality step the view is drawn at now. */
  get quality(): QualityLevel {
    return this.levels[this.governor.level]!;
  }

  get qualityStep(): number {
    return this.governor.level;
  }

  resize(): void {
    // a phone's screen has more pixels than its GPU can fill every frame
    this.dpr = Math.min(window.devicePixelRatio || 1, TOUCH_FIRST ? TOUCH.pixelRatio : 2);
    this.w = Math.max(320, window.innerWidth);
    this.h = Math.max(240, window.innerHeight);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.canvas.style.width = this.w + 'px';
    this.canvas.style.height = this.h + 'px';
    // the 3D view as sharp as the quality step allows; the HUD stays sharp
    this.scene.resize(this.w, this.h, Math.min(window.devicePixelRatio || 1, this.quality.pixelRatio));
  }

  /** Judges this frame's speed; on a new quality step, draws at it from now on. */
  private pace(me: Slot): void {
    const now = performance.now();
    const dt = this.lastFrame < 0 ? 0 : (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    const judge = this.held === null && me.state === 'playing' && !document.hidden;
    if (!this.governor.frame(dt, judge)) return;
    remember(this.governor.level);
    this.scene.setQuality(this.quality);
    this.resize();
  }

  render(me: Slot, alpha: number, fps: number): void {
    const ctx = this.ctx;
    const s3 = this.scene;
    this.pace(me);
    me.camera.resize(this.w, this.h);
    this.imagery?.beginFrame();
    s3.render(me, alpha);
    const W = this.canvas.width,
      H = this.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, W, H);
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.46, W / 2, H / 2, Math.hypot(W, H) * 0.64);
    vg.addColorStop(0, 'rgba(6,4,18,0)');
    vg.addColorStop(1, `rgba(6,4,18,${(0.26 + 0.2 * me.g.clock.lights).toFixed(3)})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
    drawPopups(ctx, me.g.fx, (x, y) => s3.toScreen(x, y, 1.6), this.dpr);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.hud.draw(ctx, me, this.w, this.h, { fps, step: this.governor.level, steps: this.levels.length });
    this.stats.vehicles = s3.stats.vehicles;
    this.stats.npcs = s3.stats.npcs;
  }
}
