import type { Game } from '../Game';
import { clamp } from '../core/math';
import type { WorldMap } from '../world/WorldMap';
import { DialogBox } from './hud/DialogBox';
import { HudKit, MONO } from './hud/kit';
import { Menus } from './hud/Menus';
import { Minimap } from './hud/Minimap';
import { StatusHud } from './hud/StatusHud';
import { TacticalMap } from './hud/TacticalMap';
import { TouchPad } from './hud/TouchPad';
import { TOUCH } from '../data/phone';
import { TEXT } from '../data/text';
import type { MapLayer } from './hud/MapLayer';

/**
 * Screen-space UI, drawn on the 2D canvas over either view. This file only decides
 * what is on screen and in which order; each widget lives in `render/hud/` and
 * shares fonts, colours and helpers through `HudKit`.
 */
export class HudRenderer {
  private readonly k = new HudKit();
  private readonly minimap: Minimap;
  private readonly status: StatusHud;
  private readonly dialog: DialogBox;
  private readonly menus: Menus;
  private readonly tactical: TacticalMap;
  private readonly pad: TouchPad;

  constructor(map: MapLayer, world: WorldMap) {
    this.minimap = new Minimap(this.k, map, world);
    this.status = new StatusHud(this.k);
    this.dialog = new DialogBox(this.k);
    this.menus = new Menus(this.k, map, world);
    this.tactical = new TacticalMap(this.k, map, world);
    this.pad = new TouchPad(this.k);
  }

  /** `perf`: frames a second and the quality step (src/data/quality.ts), always shown. */
  draw(c: CanvasRenderingContext2D, g: Game, w: number, h: number, perf: { fps: number; step: number; steps: number }): void {
    const k = this.k;
    k.t = g.uiTime;
    const touch = g.ui.touch;
    k.touch = touch !== null;
    if (touch) k.inset = touch.inset;
    k.u = touch ? clamp(h / TOUCH.hud.refHeight, TOUCH.hud.min, TOUCH.hud.max) : clamp(h / 900, 0.78, 1.35);
    g.ui.buttons.length = 0;
    g.ui.choiceRects.length = 0;
    g.ui.dialogRect = null;
    g.ui.minimapRect = null;
    c.lineJoin = 'round';
    c.setLineDash([]);
    c.textBaseline = 'alphabetic';
    c.globalAlpha = 1;
    if (g.state === 'menu') {
      this.menus.menu(c, g, w, h);
      this.pad.rotate(c, g, w, h);
      return;
    }
    if (g.mapOpen) {
      this.tactical.tactical(c, g, w, h);
      this.pad.controls(c, g);
      this.pad.rotate(c, g, w, h);
      return;
    }
    const s = this.status;
    s.vignettes(c, g, w, h);
    s.gpsArrow(c, g, w, h);
    s.prompt(c, g, w);
    this.minimap.minimap(c, g);
    s.status(c, g, w);
    s.objective(c, g, w);
    s.toasts(c, g, w);
    if (g.dialog.active) this.dialog.dialog(c, g, w, h);
    else {
      s.pager(c, g, h);
      s.vehiclePanel(c, g, w, h);
      this.pad.controls(c, g);
    }
    s.banner(c, g, w, h);
    if (g.life.downKind) s.down(c, g, w, h);
    if (g.state === 'paused') this.menus.pause(c, g, w, h);
    this.fps(c, g, w, h, perf);
    this.pad.rotate(c, g, w, h);
  }

  /**
   * Frames a second, faint, always: on a computer in the bottom-right corner; on a
   * phone under the minimap's street plate, clear of the thumbs and the notch.
   */
  private fps(c: CanvasRenderingContext2D, g: Game, w: number, h: number, perf: { fps: number; step: number; steps: number }): void {
    const k = this.k;
    const text = TEXT.hud.fps(perf.fps, perf.step, perf.steps);
    const r = g.ui.minimapRect;
    c.globalAlpha = k.touch ? 0.6 : 0.45;
    if (k.touch && r) k.text(c, text, r.x + 2, r.y + r.h + 14 * k.u, `600 ${11 * k.u}px ${MONO}`, '#ffffff', 'left', true);
    else k.text(c, text, w - 10, h - 8, `11px ${MONO}`, '#ffffff', 'right', false);
    c.globalAlpha = 1;
  }
}
