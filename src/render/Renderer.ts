import type { Game } from '../Game';
import { M } from '../core/math';
import type { AABB } from '../core/math';
import type { TimePreset } from '../data/timeOfDay';
import { WORLD_CONFIG } from '../data/world';
import type { Vehicle } from '../entities/Vehicle';
import type { Lamp, WorldMap } from '../world/WorldMap';
import { EntityRenderer } from './EntityRenderer';
import { FxRenderer } from './FxRenderer';
import { HudRenderer } from './HudRenderer';
import { ImageryLayer } from './ImageryLayer';
import { heightFactor, MapRenderer } from './MapRenderer';
import { makeCanvas, TextureCache } from './TextureCache';
import { ObjectRenderer } from './sprites/ObjectRenderer';
import { Scene3D } from './three/Scene3D';

export type ViewMode = '2d' | '3d';
const VIEW_KEY = 'poligona-nights-view';

const PINK = '#ff2e88';

/**
 * Two ways to look at the same simulation: the tilted 3D view (default) and the
 * original top-down 2D view; `toggleMode` switches between them. The HUD is
 * always drawn on the 2D canvas, which sits on top of the WebGL one.
 *
 * 2D pipeline, back to front:
 *   ground → decals → shadows → props → people + cars → trees/lamps →
 *   2.5D buildings → high particles → night lighting → glows → grade → HUD.
 * Everything is culled to the camera view through the world's spatial grids.
 */
export class Renderer {
  readonly ctx: CanvasRenderingContext2D;
  readonly tex: TextureCache;
  readonly map: MapRenderer;
  readonly ents: EntityRenderer;
  readonly objs: ObjectRenderer;
  readonly fxr: FxRenderer;
  readonly hud: HudRenderer;
  /** Aerial photos of the district (null when they have not been baked). */
  readonly imagery: ImageryLayer | null;
  private light: HTMLCanvasElement;
  private lctx: CanvasRenderingContext2D;
  private lamps: Lamp[] = [];
  dpr = 1;
  w = 1280;
  h = 720;
  /** Counters for debugging / automated checks. */
  stats = { roads: 0, buildings: 0, vehicles: 0, npcs: 0 };
  mode: ViewMode = '2d';
  private scene3d: Scene3D | null = null;
  private failed3d = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly world: WorldMap,
  ) {
    // transparent canvas: in the 3D view only the HUD is drawn here, over the WebGL canvas
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
    this.tex = new TextureCache(ctx);
    this.imagery = world.imagery ? new ImageryLayer(world.imagery, import.meta.env.BASE_URL) : null;
    this.map = new MapRenderer(world, this.tex, this.imagery);
    this.ents = new EntityRenderer();
    this.objs = new ObjectRenderer();
    this.fxr = new FxRenderer(this.tex);
    this.hud = new HudRenderer(this.map, world);
    this.light = makeCanvas(8, 8);
    this.lctx = this.light.getContext('2d')!;
    this.resize();
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(VIEW_KEY);
    } catch {
      /* private mode */
    }
    this.setMode(saved === '2d' ? '2d' : '3d');
  }

  /** Switch view. Falls back to 2D when WebGL is not available. */
  setMode(mode: ViewMode): ViewMode {
    if (mode === '3d' && !this.scene3d && !this.failed3d) {
      try {
        this.scene3d = new Scene3D(this.world, this.imagery, this.canvas);
        this.scene3d.resize(this.w, this.h, this.dpr);
      } catch (err) {
        console.warn('[view] 3D view unavailable, staying in 2D:', err);
        this.failed3d = true;
      }
    }
    this.mode = mode === '3d' && this.scene3d ? '3d' : '2d';
    this.scene3d?.setVisible(this.mode === '3d');
    try {
      localStorage.setItem(VIEW_KEY, this.mode);
    } catch {
      /* private mode */
    }
    return this.mode;
  }

  toggleMode(): ViewMode {
    return this.setMode(this.mode === '3d' ? '2d' : '3d');
  }

  resize(): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = Math.max(320, window.innerWidth);
    this.h = Math.max(240, window.innerHeight);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.canvas.style.width = this.w + 'px';
    this.canvas.style.height = this.h + 'px';
    // the darkness layer is soft by nature: half resolution is plenty
    this.light.width = Math.ceil(this.canvas.width / 2);
    this.light.height = Math.ceil(this.canvas.height / 2);
    this.scene3d?.resize(this.w, this.h, this.dpr);
  }

  /** 3D view: WebGL draws the world, this canvas only carries floating text, vignette and HUD. */
  private render3D(g: Game, alpha: number, fps: number): void {
    const ctx = this.ctx;
    const s3 = this.scene3d!;
    const W = this.canvas.width,
      H = this.canvas.height;
    g.camera.projector = s3.projector;
    s3.render(g, alpha);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, W, H);
    const preset = g.timePreset;
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.46, W / 2, H / 2, Math.hypot(W, H) * 0.64);
    vg.addColorStop(0, 'rgba(6,4,18,0)');
    vg.addColorStop(1, `rgba(6,4,18,${preset.lights > 0 ? 0.46 : 0.26})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
    this.fxr.popupsScreen(ctx, g.fx, (x, y) => s3.toScreen(x, y, 1.6), this.dpr);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.hud.draw(ctx, g, this.w, this.h, fps);
    this.stats.roads = s3.stats.roads;
    this.stats.buildings = s3.stats.buildings;
    this.stats.vehicles = s3.stats.vehicles;
    this.stats.npcs = s3.stats.npcs;
  }

  render(g: Game, alpha: number, fps: number): void {
    const ctx = this.ctx;
    const cam = g.camera;
    cam.resize(this.w, this.h);
    cam.interpolate(alpha);
    this.imagery?.beginFrame();
    if (this.mode === '3d' && this.scene3d) return this.render3D(g, alpha, fps);
    cam.projector = null;
    const W = this.canvas.width,
      H = this.canvas.height;
    const z = cam.rzoom * this.dpr;
    const view = cam.viewBounds(0);
    const preset = g.timePreset;
    const p = g.player;
    const time = g.uiTime;
    const fx = p.vehicle ? p.vehicle.rx(alpha) : p.rx(alpha),
      fy = p.vehicle ? p.vehicle.ry(alpha) : p.ry(alpha);
    const world = (): void => ctx.setTransform(z, 0, 0, z, W / 2 - cam.rx * z, H / 2 - cam.ry * z);

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    world();
    this.map.drawGround(ctx, view, z);
    this.fxr.ground(ctx, g.fx, view);

    // ---- shadows
    this.map.drawShadows(ctx, view, preset);
    const sdx = preset.shadowDir[0] * 5,
      sdy = preset.shadowDir[1] * 5;
    ctx.fillStyle = 'rgba(14,10,30,0.34)';
    const pad = 8 * M;
    const vis = (x: number, y: number): boolean => x > view.minX - pad && x < view.maxX + pad && y > view.minY - pad && y < view.maxY + pad;
    let nv = 0,
      nn = 0;
    for (const v of g.vehicles) if (v.alive && vis(v.x, v.y)) this.ents.vehicleShadow(ctx, v, alpha, sdx, sdy);
    for (const n of g.npcs) if (n.alive && !n.vehicle && !n.dead && vis(n.x, n.y)) this.ents.personShadow(ctx, n.rx(alpha), n.ry(alpha), n.radius, sdx, sdy);
    if (!p.vehicle && !p.dead) this.ents.personShadow(ctx, fx, fy, p.radius, sdx, sdy);

    // ---- things on the ground
    for (const ph of g.payphones) if (vis(ph.x, ph.y)) this.objs.payphone(ctx, ph.x, ph.y, ph.angle, ph.ringing, time);
    for (const pk of g.pickups) if (pk.active && vis(pk.x, pk.y)) this.objs.pickup(ctx, pk.def, pk.x, pk.y, time);
    const marker = g.state === 'playing' ? g.gps.target() : null;
    if (marker && marker.kind === 'place') this.objs.beacon(ctx, marker, cam.rx, cam.ry, time, marker.label === 'WAYPOINT' ? '#28e0ff' : PINK);

    // ---- people and vehicles
    for (const n of g.npcs) if (n.alive && n.dead && vis(n.x, n.y)) this.ents.npc(ctx, n, alpha);
    for (const n of g.npcs) {
      if (!n.alive || n.dead || n.vehicle || !vis(n.x, n.y)) continue;
      this.ents.npc(ctx, n, alpha);
      nn++;
    }
    for (const v of g.vehicles) {
      if (!v.alive || !vis(v.x, v.y)) continue;
      this.ents.vehicle(ctx, v, alpha, time);
      nv++;
    }
    if (!p.vehicle) {
      const def = p.current.def;
      if (!p.dead && g.state === 'playing') {
        // subtle ring so you never lose yourself in a crowd
        ctx.strokeStyle = 'rgba(40,224,255,0.55)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(fx, fy, p.radius + 5.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      const blink = p.invuln > 0 && p.dashTime <= 0 && Math.floor(time * 14) % 2 === 0;
      this.ents.person(ctx, fx, fy, p.rangle(alpha), {
        ...WORLD_CONFIG.playerLook,
        walkPhase: p.walkPhase, moving: p.moving, weapon: def, punch: p.punchAnim, recoil: p.recoilAnim,
        flash: p.hurtFlash, lying: p.dead, fade: blink ? 0.45 : 1, rolling: p.dashTime,
      });
    }
    this.objs.projectiles(ctx, g, alpha);
    this.fxr.particles(ctx, g.fx, view, 'low');

    // ---- the city rising above the street
    this.map.drawTrees(ctx, view, cam.rx, cam.ry, fx, fy);
    this.map.drawLamps(ctx, view, cam.rx, cam.ry, preset.lights > 0);
    this.map.drawBuildings(ctx, view, cam.rx, cam.ry, g.timeIndex, fx, fy);
    this.fxr.particles(ctx, g.fx, view, 'high');
    if (marker && marker.kind !== 'place') this.objs.beacon(ctx, marker, cam.rx, cam.ry, time, PINK);
    this.edgeOfDistrict(ctx, view);

    // ---- night
    if (preset.lights > 0) {
      this.lighting(g, alpha, view, z, preset, fx, fy, time);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(this.light, 0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
      world();
      this.map.drawLitWindows(ctx);
      this.glows(g, alpha, view, time);
      this.objs.projectiles(ctx, g, alpha);
      this.fxr.particles(ctx, g.fx, view, 'glow');
    }

    // ---- colour grade + vignette
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = preset.grade;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.hypot(W, H) * 0.62);
    vg.addColorStop(0, 'rgba(6,4,18,0)');
    vg.addColorStop(1, `rgba(6,4,18,${preset.lights > 0 ? 0.5 : 0.3})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);

    world();
    this.fxr.popups(ctx, g.fx, cam.rzoom);

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.hud.draw(ctx, g, this.w, this.h, fps);
    this.stats.vehicles = nv;
    this.stats.npcs = nn;
    this.stats.roads = this.map.drawnRoads;
    this.stats.buildings = this.map.drawnBuildings;
  }

  /** Dim everything beyond the playable rectangle and mark the border. */
  private edgeOfDistrict(ctx: CanvasRenderingContext2D, view: AABB): void {
    const b = this.world.bounds;
    if (view.minX >= b.minX && view.maxX <= b.maxX && view.minY >= b.minY && view.maxY <= b.maxY) return;
    ctx.fillStyle = 'rgba(6,5,16,0.62)';
    const big = 100000;
    ctx.fillRect(b.minX - big, b.minY - big, big, big * 2 + (b.maxY - b.minY));
    ctx.fillRect(b.maxX, b.minY - big, big, big * 2 + (b.maxY - b.minY));
    ctx.fillRect(b.minX, b.minY - big, b.maxX - b.minX, big);
    ctx.fillRect(b.minX, b.maxY, b.maxX - b.minX, big);
    ctx.strokeStyle = 'rgba(255,194,51,0.75)';
    ctx.lineWidth = 3;
    ctx.setLineDash([22, 16]);
    ctx.strokeRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
    ctx.setLineDash([]);
  }

  private headlightsOn(v: Vehicle): boolean {
    return !v.wreck && !v.onFire && v.occupied;
  }

  /** Build the darkness layer: ambient colour, with every light source added back in. */
  private lighting(g: Game, alpha: number, view: AABB, z: number, preset: TimePreset, fx: number, fy: number, time: number): void {
    const l = this.lctx;
    const lw = this.light.width,
      lh = this.light.height;
    const cam = g.camera;
    l.setTransform(1, 0, 0, 1, 0, 0);
    l.globalCompositeOperation = 'source-over';
    l.globalAlpha = 1;
    l.fillStyle = `rgb(${preset.ambient[0]},${preset.ambient[1]},${preset.ambient[2]})`;
    l.fillRect(0, 0, lw, lh);
    const s = z / 2;
    l.setTransform(s, 0, 0, s, lw / 2 - cam.rx * s, lh / 2 - cam.ry * s);
    l.globalCompositeOperation = 'lighter';
    const glow = (x: number, y: number, r: number, rgb: string, a: number): void => {
      if (x + r < view.minX || x - r > view.maxX || y + r < view.minY || y - r > view.maxY) return;
      l.globalAlpha = a;
      l.drawImage(this.tex.glow(rgb), x - r, y - r, r * 2, r * 2);
    };

    for (const lamp of this.map.visibleLamps(view, this.lamps)) glow(lamp.hx, lamp.hy, 15 * M, '255,200,130', 0.95);
    const cone = this.tex.cone();
    for (const v of g.vehicles) {
      if (!v.alive) continue;
      const x = v.rx(alpha),
        y = v.ry(alpha);
      if (x < view.minX - 30 * M || x > view.maxX + 30 * M || y < view.minY - 30 * M || y > view.maxY + 30 * M) continue;
      if (this.headlightsOn(v)) {
        l.save();
        l.translate(x, y);
        l.rotate(v.rangle(alpha));
        l.globalAlpha = 0.95;
        const len = 27 * M,
          wid = 17 * M;
        l.drawImage(cone, v.halfL - 4, -wid / 2 - v.halfW * 0.45, len, wid);
        l.drawImage(cone, v.halfL - 4, -wid / 2 + v.halfW * 0.45, len, wid);
        l.restore();
        glow(x, y, 4.5 * M, '255,240,210', 0.5);
        const back = v.localToWorld(-v.halfL, 0);
        glow(back.x, back.y, (v.braking ? 5 : 3) * M, '255,40,30', v.braking ? 0.9 : 0.5);
      }
      if (v.sirenOn) {
        const phase = Math.floor(time * 7) % 2;
        glow(x, y, 13 * M, phase ? '60,110,255' : '255,40,60', 0.9);
      }
    }
    // everything above was at street level: keep it off the rooftops
    l.globalCompositeOperation = 'source-over';
    l.globalAlpha = 1;
    const a = preset.ambient;
    this.map.maskRoofs(l, cam.rx, cam.ry, `rgb(${Math.min(255, a[0] + 14)},${Math.min(255, a[1] + 14)},${Math.min(255, a[2] + 18)})`);
    l.globalCompositeOperation = 'lighter';
    if (!g.player.vehicle) glow(fx, fy, 5.5 * M, '200,210,255', 0.55);
    for (const ph of g.payphones) glow(ph.x, ph.y, (ph.ringing ? 7 + Math.sin(time * 8) : 4.5) * M, ph.ringing ? '255,70,160' : '110,170,255', 0.8);
    for (const pk of g.pickups) if (pk.active) glow(pk.x, pk.y, 3 * M, this.rgb(pk.def.color), 0.7);
    for (const f of g.fx.lights) glow(f.x, f.y, f.r, f.color, Math.min(1, (f.life / f.max) * 1.2));
    const m = g.state === 'playing' ? g.gps.target() : null;
    if (m) glow(m.x, m.y, 7 * M, '255,70,160', 0.6);
    l.globalAlpha = 1;
  }

  private rgbCache = new Map<string, string>();
  private rgb(hex: string): string {
    let v = this.rgbCache.get(hex);
    if (!v) {
      const n = parseInt(hex.slice(1), 16);
      v = `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
      this.rgbCache.set(hex, v);
    }
    return v;
  }

  /** Additive glow sprites painted after the darkness: lamp heads, lenses, beams, sirens. */
  private glows(g: Game, alpha: number, view: AABB, time: number): void {
    const ctx = this.ctx;
    const cam = g.camera;
    ctx.globalCompositeOperation = 'lighter';
    const glow = (x: number, y: number, r: number, rgb: string, a: number): void => {
      if (x + r < view.minX || x - r > view.maxX || y + r < view.minY || y - r > view.maxY) return;
      ctx.globalAlpha = a;
      ctx.drawImage(this.tex.glow(rgb), x - r, y - r, r * 2, r * 2);
    };
    const hf = heightFactor(8.5);
    for (const lamp of this.lamps) {
      const hx = lamp.hx + (lamp.hx - cam.rx) * hf,
        hy = lamp.hy + (lamp.hy - cam.ry) * hf;
      glow(hx, hy, 3.2 * M, '255,214,150', 0.85);
    }
    const cone = this.tex.cone();
    for (const v of g.vehicles) {
      if (!v.alive) continue;
      const x = v.rx(alpha),
        y = v.ry(alpha);
      if (x < view.minX - 30 * M || x > view.maxX + 30 * M || y < view.minY - 30 * M || y > view.maxY + 30 * M) continue;
      if (this.headlightsOn(v)) {
        // a faint visible beam in the air, plus bright lenses
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(v.rangle(alpha));
        ctx.globalAlpha = 0.13;
        const len = 20 * M,
          wid = 11 * M;
        ctx.drawImage(cone, v.halfL - 2, -wid / 2 - v.halfW * 0.45, len, wid);
        ctx.drawImage(cone, v.halfL - 2, -wid / 2 + v.halfW * 0.45, len, wid);
        ctx.restore();
        for (const side of [-1, 1]) {
          const hl = v.localToWorld(v.halfL - 1, side * v.halfW * 0.62);
          glow(hl.x, hl.y, 1.5 * M, '255,246,214', 0.95);
          const tl = v.localToWorld(-v.halfL + 1, side * v.halfW * 0.66);
          glow(tl.x, tl.y, (v.braking ? 1.9 : 1.1) * M, '255,40,30', v.braking ? 1 : 0.7);
        }
      }
      if (v.sirenOn) {
        const phase = Math.floor(time * 7) % 2;
        const bar = v.localToWorld(-v.halfL + ((v.def.style.cabinStart + v.def.style.cabinEnd) / 2) * v.halfL * 2, (phase ? 1 : -1) * v.halfW * 0.4);
        glow(bar.x, bar.y, 4.5 * M, phase ? '70,120,255' : '255,50,70', 0.85);
      }
    }
    for (const ph of g.payphones) glow(ph.x, ph.y, 2.2 * M, ph.ringing ? '255,70,160' : '120,180,255', 0.5);
    for (const pk of g.pickups) if (pk.active) glow(pk.x, pk.y, 1.6 * M, this.rgb(pk.def.color), 0.45);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}
