import type { Slot } from '../game/Slot';
import { clamp } from '../core/math';
import type { WorldMap } from '../world/WorldMap';
import type { DiagReading } from './Diagnostics';
import { ArrestBar } from './hud/ArrestBar';
import { Crosshair } from './hud/Crosshair';
import { FoodHud } from './hud/FoodHud';
import { FrostHud } from './hud/FrostHud';
import { HintsHud } from './hud/HintsHud';
import { DiagPanel } from './hud/DiagPanel';
import { DialogBox } from './hud/DialogBox';
import { HudKit, MONO } from './hud/kit';
import { Menus } from './hud/Menus';
import { Minimap } from './hud/Minimap';
import { PaperPage } from './hud/PaperPage';
import { AlbumPage } from './hud/AlbumPage';
import { PhotoFlight } from './hud/PhotoFlight';
import { PhotoHud } from './hud/PhotoHud';
import { RadioPlate } from './hud/RadioPlate';
import { SightPrompt } from './hud/SightPrompt';
import { StatsPage } from './hud/StatsPage';
import { AchievementsPage } from './hud/AchievementsPage';
import { InventoryPage } from './hud/InventoryPage';
import { PlayersPage } from './hud/PlayersPage';
import { StatusHud } from './hud/StatusHud';
import { StoryArt } from './hud/StoryArt';
import { TacticalMap } from './hud/TacticalMap';
import { LineLook } from './hud/LineLook';
import { LineMap } from './hud/LineMap';
import { TouchPad } from './hud/TouchPad';
import { TOUCH } from '../data/phone';
import { TEXT } from '../data/text';
import type { MapLayer } from './hud/MapLayer';
import type { Photos } from './Photos';

/**
 * How the view is drawing: frames a second, the quality step, how much coarser the city is for
 * its memory; the diagnostics panel's last reading while it is on.
 */
export interface Perf {
  fps: number;
  step: number;
  steps: number;
  coarser: number;
  diag: DiagReading | null;
}

/**
 * Screen-space UI, drawn on the 2D canvas over either view. This file only decides
 * what is on screen and in which order; each widget lives in `render/hud/` and
 * shares fonts, colours and helpers through `HudKit`.
 */
export class HudRenderer {
  private readonly k = new HudKit();
  private readonly minimap: Minimap;
  private readonly status: StatusHud;
  private readonly arrest: ArrestBar;
  private readonly frost: FrostHud;
  private readonly food: FoodHud;
  readonly crosshair: Crosshair;
  private readonly dialog: DialogBox;
  private readonly menus: Menus;
  private readonly statsPage: StatsPage;
  private readonly paperPage: PaperPage;
  private readonly achievementsPage: AchievementsPage;
  private readonly inventoryPage: InventoryPage;
  private readonly playersPage: PlayersPage;
  private readonly tactical: TacticalMap;
  private readonly lineMap: LineMap;
  private readonly lineLook: LineLook;
  private readonly pad: TouchPad;
  private readonly photo: PhotoHud;
  private readonly flight: PhotoFlight;
  private readonly albumPage: AlbumPage;
  private readonly radio: RadioPlate;
  private readonly sight: SightPrompt;
  private readonly diag: DiagPanel;
  private readonly hints: HintsHud;
  private readonly art: StoryArt;

  constructor(map: MapLayer, world: WorldMap, photos: Photos) {
    this.minimap = new Minimap(this.k, map);
    this.status = new StatusHud(this.k);
    this.arrest = new ArrestBar(this.k);
    this.frost = new FrostHud(this.k);
    this.food = new FoodHud(this.k);
    this.crosshair = new Crosshair(this.k);
    this.dialog = new DialogBox(this.k);
    this.menus = new Menus(this.k, map, world);
    this.statsPage = new StatsPage(this.k);
    this.paperPage = new PaperPage(this.k);
    this.achievementsPage = new AchievementsPage(this.k);
    this.inventoryPage = new InventoryPage(this.k);
    this.playersPage = new PlayersPage(this.k);
    this.tactical = new TacticalMap(this.k, map, world);
    this.lineMap = new LineMap(this.k, map, world);
    this.lineLook = new LineLook(this.k, map);
    this.pad = new TouchPad(this.k);
    this.radio = new RadioPlate(this.k);
    this.sight = new SightPrompt(this.k);
    this.photo = new PhotoHud(this.k, this.sight);
    this.flight = new PhotoFlight(this.k, photos);
    this.albumPage = new AlbumPage(this.k, photos.album);
    this.diag = new DiagPanel(this.k);
    this.hints = new HintsHud(this.k);
    this.art = new StoryArt(this.k);
  }

  /** `perf`: frames a second and the quality step (src/data/quality.ts), always shown. */
  draw(c: CanvasRenderingContext2D, me: Slot, w: number, h: number, perf: Perf): void {
    const k = this.k;
    k.t = me.g.uiTime;
    const touch = me.ui.touch;
    k.touch = touch !== null;
    if (touch) k.inset = touch.inset;
    k.u = touch ? clamp(h / TOUCH.hud.refHeight, TOUCH.hud.min, TOUCH.hud.max) : clamp(h / 900, 0.78, 1.35);
    me.ui.buttons.length = 0;
    me.ui.choiceRects.length = 0;
    me.ui.choiceMarks.length = 0;
    me.ui.dialogRect = null;
    me.ui.minimapRect = null;
    c.lineJoin = 'round';
    c.setLineDash([]);
    c.textBaseline = 'alphabetic';
    c.globalAlpha = 1;
    if (me.state === 'menu') {
      this.menus.menu(c, me, w, h);
      this.pad.rotate(c, me, w, h);
      return;
    }
    if (me.photo.open) {
      // photo mode: a clean view and its few controls, or the picture just taken on its way to the album
      if (!this.flight.on) {
        this.photo.draw(c, me, w, h);
        this.pad.controls(c, me);
      }
      this.flight.draw(c, me, w, h);
      this.status.toasts(c, me, w);
      this.fps(c, me, w, h, perf);
      if (perf.diag) this.diag.draw(c, me, w, h, perf.diag);
      this.pad.rotate(c, me, w, h);
      return;
    }
    if (me.mapOpen) {
      this.tactical.tactical(c, me, w, h);
      this.pad.controls(c, me);
      this.pad.rotate(c, me, w, h);
      return;
    }
    if (me.state === 'paused') {
      // the pause screen and its pages alone: the HUD showing through them made them hard to read
      if (me.page.open === 'paper') this.paperPage.draw(c, me, w, h);
      else if (me.page.open === 'story') this.art.page(c, me, w, h);
      else if (me.page.open === 'stats') this.statsPage.draw(c, me, w, h);
      else if (me.page.open === 'achievements') this.achievementsPage.draw(c, me, w, h);
      else if (me.page.open === 'inventory') this.inventoryPage.draw(c, me, w, h);
      else if (me.page.open === 'album') {
        this.albumPage.draw(c, me, w, h);
        // a picture saved, or taken away
        this.status.toasts(c, me, w);
      }
      else if (me.page.open === 'players') this.playersPage.draw(c, me, w, h);
      else this.menus.pause(c, me, w, h);
      this.fps(c, me, w, h, perf);
      // over the pause screen too: what pausing does to the frames and the requests shows
      if (perf.diag) this.diag.draw(c, me, w, h, perf.diag);
      this.pad.rotate(c, me, w, h);
      return;
    }
    const s = this.status;
    s.vignettes(c, me, w, h);
    // the line between phone booths: its green letters under the HUD (the flight comes over everything, below)
    this.lineLook.under(c, me, w, h);
    this.frost.draw(c, me, w, h);
    this.food.draw(c, me, w, h);
    this.crosshair.draw(c, me);
    s.gpsArrow(c, me, w, h);
    s.prompt(c, me, w);
    if (!me.dialog.active) this.sight.draw(c, me, w, h);
    this.minimap.minimap(c, me);
    s.status(c, me, w);
    const top = s.objective(c, me, w);
    s.toasts(c, me, w);
    // the flight down the line fills the screen, over the panels; the key that hangs up stays in sight,
    // and what comes after is drawn over it: a card, a phone's buttons, the arrest
    const flying = this.lineLook.over(c, me, w, h);
    if (flying) s.prompt(c, me, w);
    if (me.dialog.active) {
      this.dialog.dialog(c, me, w, h);
      // the line's card: the booths it goes to, on the map over it
      if (me.line.open) this.lineMap.draw(c, me, w, h);
    }
    else {
      if (!flying) {
        const low = s.pager(c, me, h);
        s.vehiclePanel(c, me, w, h);
        this.radio.draw(c, me, w, top);
        if (!me.life.downKind) this.hints.draw(c, me, w, h, top, low);
      }
      this.pad.controls(c, me);
    }
    if (!this.art.draw(c, me, w, h)) s.banner(c, me, w, h);
    // over the toasts and the banners, which used to hide it
    this.arrest.draw(c, me, w, h);
    if (me.life.downKind) s.down(c, me, w, h);
    // a picture whose monument is told of already
    this.flight.draw(c, me, w, h);
    this.fps(c, me, w, h, perf);
    if (perf.diag) this.diag.draw(c, me, w, h, perf.diag);
    this.pad.rotate(c, me, w, h);
  }

  /**
   * Frames a second, faint, always (in the shared world the line to the server after
   * them): on a computer in the bottom-right corner; on a phone under the minimap's
   * street plate, clear of the thumbs and the notch.
   */
  private fps(c: CanvasRenderingContext2D, me: Slot, w: number, h: number, perf: Perf): void {
    const k = this.k;
    const line = me.ui.line;
    const text = TEXT.hud.fps(perf.fps, perf.step, perf.steps, perf.coarser) + (line ? TEXT.hud.line(line.answer * 1000, line.gap * 1000) : '');
    const r = me.ui.minimapRect;
    c.globalAlpha = k.touch ? 0.6 : 0.45;
    if (k.touch && r) k.text(c, text, r.x + 2, r.y + r.h + 14 * k.u, `600 ${11 * k.u}px ${MONO}`, '#ffffff', 'left', true);
    else k.text(c, text, w - 10, h - 8, `11px ${MONO}`, '#ffffff', 'right', false);
    c.globalAlpha = 1;
  }
}
