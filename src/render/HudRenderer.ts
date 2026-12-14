import type { Game } from '../Game';
import { clamp } from '../core/math';
import type { WorldMap } from '../world/WorldMap';
import { DialogBox } from './hud/DialogBox';
import { HudKit, MONO } from './hud/kit';
import { Menus } from './hud/Menus';
import { Minimap } from './hud/Minimap';
import { StatusHud } from './hud/StatusHud';
import { TacticalMap } from './hud/TacticalMap';
import { WeaponBar } from './hud/WeaponBar';
import type { MapRenderer } from './MapRenderer';

/**
 * Screen-space UI, drawn on the 2D canvas over either view. This file only decides
 * what is on screen and in which order; each widget lives in `render/hud/` and
 * shares fonts, colours and helpers through `HudKit`.
 */
export class HudRenderer {
  private readonly k = new HudKit();
  private readonly minimap: Minimap;
  private readonly status: StatusHud;
  private readonly weapons: WeaponBar;
  private readonly dialog: DialogBox;
  private readonly menus: Menus;
  private readonly tactical: TacticalMap;

  constructor(map: MapRenderer, world: WorldMap) {
    this.minimap = new Minimap(this.k, map, world);
    this.status = new StatusHud(this.k);
    this.weapons = new WeaponBar(this.k);
    this.dialog = new DialogBox(this.k);
    this.menus = new Menus(this.k, map, world);
    this.tactical = new TacticalMap(this.k, map, world);
  }

  draw(c: CanvasRenderingContext2D, g: Game, w: number, h: number, fps: number): void {
    const k = this.k;
    k.t = g.uiTime;
    k.u = clamp(h / 900, 0.78, 1.35);
    g.ui.buttons.length = 0;
    g.ui.choiceRects.length = 0;
    g.ui.dialogRect = null;
    c.lineJoin = 'round';
    c.setLineDash([]);
    c.textBaseline = 'alphabetic';
    c.globalAlpha = 1;
    if (g.state === 'menu') {
      this.menus.menu(c, g, w, h);
      return;
    }
    if (g.mapOpen) {
      this.tactical.tactical(c, g, w, h);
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
      this.weapons.weaponBar(c, g, w, h);
      s.pager(c, g, h);
      s.vehiclePanel(c, g, w, h);
    }
    s.banner(c, g, w, h);
    if (!g.dialog.active && g.state === 'playing' && !g.life.downKind) s.crosshair(c, g);
    if (g.life.downKind) s.down(c, g, w, h);
    if (g.state === 'paused') this.menus.pause(c, g, w, h);
    c.globalAlpha = 0.4;
    k.text(c, `${fps.toFixed(0)} fps`, w - 10, h - 8, `11px ${MONO}`, '#ffffff', 'right', false);
    c.globalAlpha = 1;
  }
}
