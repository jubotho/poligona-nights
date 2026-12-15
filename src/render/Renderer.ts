import { TOUCH_FIRST } from '../core/Device';
import { TOUCH } from '../data/phone';
import type { Game } from '../Game';
import type { WorldMap } from '../world/WorldMap';
import { HudRenderer } from './HudRenderer';
import { ImageryLayer } from './ImageryLayer';
import { MapLayer } from './hud/MapLayer';
import { drawPopups } from './hud/popups';
import { Scene3D } from './three/Scene3D';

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
    this.resize();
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
    this.scene.resize(this.w, this.h, this.dpr);
  }

  render(g: Game, alpha: number, fps: number): void {
    const ctx = this.ctx;
    const s3 = this.scene;
    g.camera.resize(this.w, this.h);
    this.imagery?.beginFrame();
    s3.render(g, alpha);
    const W = this.canvas.width,
      H = this.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, W, H);
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.46, W / 2, H / 2, Math.hypot(W, H) * 0.64);
    vg.addColorStop(0, 'rgba(6,4,18,0)');
    vg.addColorStop(1, `rgba(6,4,18,${(0.26 + 0.2 * g.clock.lights).toFixed(3)})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
    drawPopups(ctx, g.fx, (x, y) => s3.toScreen(x, y, 1.6), this.dpr);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.hud.draw(ctx, g, this.w, this.h, fps);
    this.stats.vehicles = s3.stats.vehicles;
    this.stats.npcs = s3.stats.npcs;
  }
}
