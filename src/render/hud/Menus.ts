import { TEXT } from '../../data/text';
import { IOS_TAB } from '../../core/Device';
import { IOS_HOME_SCREEN_HINT, TOUCH_HELP } from '../../data/phone';
import { QUESTS } from '../../data/quests';
import { latestVersions } from '../../data/whatsNew';
import type { Version } from '../../data/whatsNew';
import type { Slot } from '../../game/Slot';
import type { WorldMap } from '../../world/WorldMap';
import type { MapLayer } from './MapLayer';
import { DISPLAY, UI, MONO, PINK, CYAN, AMBER, rr } from './kit';
import type { HudKit } from './kit';

/** Title screen and pause screen. */
export class Menus {
  /** The newest versions, for the start screen. */
  private readonly versions: Version[] = latestVersions();

  constructor(
    private readonly k: HudKit,
    private readonly map: MapLayer,
    private readonly world: WorldMap,
  ) {}

  private button(c: CanvasRenderingContext2D, me: Slot, id: string, label: string, x: number, y: number, w: number, h: number, primary: boolean): void {
    // a finger needs a bigger target than a mouse
    if (this.k.touch && h < 44) h = 44;
    const m = me.input.mouse;
    const hover = m.x >= x && m.x <= x + w && m.y >= y && m.y <= y + h;
    rr(c, x, y, w, h, 8);
    c.fillStyle = primary ? (hover ? '#ff5aa3' : PINK) : hover ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.07)';
    c.fill();
    c.strokeStyle = primary ? '#ffd0e4' : 'rgba(255,255,255,0.3)';
    c.lineWidth = 1.5;
    c.stroke();
    this.k.text(c, label, x + w / 2, y + h / 2 + 6 * this.k.u, `700 ${16 * this.k.u}px ${UI}`, primary ? '#12061a' : '#ffffff', 'center', false);
    me.ui.buttons.push({ id, rect: { x, y, w, h } });
  }

  /** The newest versions and what each brought, as much as fits in `maxH`. */
  private whatsNew(c: CanvasRenderingContext2D, x: number, y: number, w: number, maxH: number): void {
    const u = this.k.u;
    const line = 17 * u;
    const font = `${13 * u}px ${UI}`;
    // lay it out first, to size the panel
    const rows: { text: string; head: boolean }[] = [];
    c.font = font;
    for (const v of this.versions) {
      rows.push({ text: TEXT.whatsNew.when(v.at), head: true });
      for (const item of v.items) for (const [i, part] of wrap(c, item, w - 44 * u).entries()) rows.push({ text: (i ? '  ' : '• ') + part, head: false });
    }
    let h = 44 * u;
    let n = 0;
    for (const r of rows) {
      const dh = r.head ? line + 6 * u : line;
      if (h + dh > maxH) break;
      h += dh;
      n++;
    }
    if (n === 0) return;
    this.k.panel(c, x, y, w, h, 'rgba(255,255,255,0.12)');
    this.k.text(c, TEXT.whatsNew.title, x + 16 * u, y + 26 * u, `800 ${13 * u}px ${MONO}`, AMBER, 'left', false);
    let ry = y + 30 * u;
    for (const r of rows.slice(0, n)) {
      ry += r.head ? line + 6 * u : line;
      if (r.head) this.k.text(c, r.text, x + 16 * u, ry, `700 ${11.5 * u}px ${MONO}`, CYAN, 'left', false);
      else this.k.text(c, r.text, x + 20 * u, ry, font, '#e6e6f0', 'left', false);
    }
  }

  private controlsList(c: CanvasRenderingContext2D, x: number, y: number, colW: number): number {
    const u = this.k.u;
    const rows = this.k.touch ? TOUCH_HELP : TEXT.keys;
    rows.forEach(([k, v], i) => {
      const ry = y + i * 25 * u;
      c.font = `700 ${11.5 * u}px ${MONO}`;
      const kw = c.measureText(k).width + 14;
      rr(c, x, ry - 14 * u, kw, 19 * u, 4);
      c.fillStyle = 'rgba(255,255,255,0.1)';
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.25)';
      c.lineWidth = 1;
      c.stroke();
      this.k.text(c, k, x + 7, ry, `700 ${11.5 * u}px ${MONO}`, CYAN, 'left', false);
      this.k.text(c, v, x + Math.max(colW, kw + 10), ry, `${13 * u}px ${UI}`, '#e6e6f0', 'left', false);
    });
    return rows.length * 25 * u;
  }

  menu(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const u = this.k.u;
    const grad = c.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(8,4,22,0.9)');
    grad.addColorStop(0.45, 'rgba(18,6,34,0.55)');
    grad.addColorStop(1, 'rgba(6,4,16,0.94)');
    c.fillStyle = grad;
    c.fillRect(0, 0, w, h);
    // scanlines
    c.fillStyle = 'rgba(0,0,0,0.12)';
    for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1);

    const ty = h * 0.25;
    const size = Math.min(150 * u, w * 0.115);
    c.font = `${size}px ${DISPLAY}`;
    c.textAlign = 'center';
    const title = TEXT.title;
    const jitter = Math.sin(this.k.t * 1.7) * 2;
    c.fillStyle = CYAN;
    c.fillText(title, w / 2 - 5 - jitter, ty + 3);
    c.fillStyle = PINK;
    c.fillText(title, w / 2 + 5 + jitter, ty - 3);
    c.fillStyle = '#fff6e8';
    c.fillText(title, w / 2, ty);
    this.k.text(c, TEXT.place, w / 2, ty + 34 * u, `700 ${15 * u}px ${MONO}`, AMBER, 'center');
    this.k.text(c, TEXT.tagline, w / 2, ty + 60 * u, `${16 * u}px ${UI}`, 'rgba(255,255,255,0.78)', 'center');

    const bw = 250 * u,
      bh = 52 * u;
    let by = ty + 92 * u;
    if (me.session.sharedOnly) {
      this.button(c, me, 'shared', TEXT.menu.play, w / 2 - bw / 2, by, bw, bh, true);
    } else if (me.session.hasSave) {
      this.button(c, me, 'continue', TEXT.menu.continue, w / 2 - bw / 2, by, bw, bh, true);
      by += bh + 12 * u;
      this.button(c, me, 'new', this.k.touch ? TEXT.menu.newGame : TEXT.menu.newGameKey, w / 2 - bw / 2, by, bw, bh, false);
    } else {
      this.button(c, me, 'new', TEXT.menu.start, w / 2 - bw / 2, by, bw, bh, true);
    }
    if (!me.session.sharedOnly) {
      by += bh + 12 * u;
      this.button(c, me, 'shared', TEXT.menu.shared, w / 2 - bw / 2, by, bw, bh, false);
    }
    by += bh + 16 * u;
    if (IOS_TAB) this.k.text(c, IOS_HOME_SCREEN_HINT, w / 2, by + 8 * u, `700 ${12 * u}px ${UI}`, AMBER, 'center');
    else if (!this.k.touch && Math.floor(this.k.t * 1.6) % 2 === 0) this.k.text(c, TEXT.menu.pressEnter, w / 2, by + 6 * u, `700 ${12 * u}px ${MONO}`, 'rgba(255,255,255,0.7)', 'center');

    const cw = Math.min(620 * u, w - 40);
    const cx = w / 2 - cw / 2,
      cy = by + 30 * u;
    if (cy + 240 * u < h) {
      this.k.panel(c, cx, cy, cw, 226 * u, 'rgba(255,255,255,0.12)');
      this.controlsList(c, cx + 20, cy + 30 * u, 170 * u);
    }
    // what's new: a column right of the buttons, where there is room for one
    const pw = Math.min(360 * u, w / 2 - bw / 2 - 48);
    if (pw > 200 && this.versions.length) this.whatsNew(c, w - pw - 24, ty + 80 * u, pw, h - 30 - (ty + 80 * u));

    const st = this.world.stats;
    this.k.text(
      c, `${TEXT.menu.worldStats(st.roads, st.buildings, st.navNodes, st.source === 'baked')}  ·  Map data © OpenStreetMap contributors${this.map.imagery ? '  ·  ' + this.map.imagery.grid.attribution : ''}`,
      w / 2, h - 14, `${11 * u}px ${UI}`, 'rgba(255,255,255,0.5)', 'center',
    );
  }

  pause(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const u = this.k.u;
    c.fillStyle = 'rgba(6,5,16,0.82)';
    c.fillRect(0, 0, w, h);
    const pw = Math.min(900 * u, w - 40);
    const x = w / 2 - pw / 2,
      y = Math.max(20, h / 2 - 300 * u);
    c.font = `${72 * u}px ${DISPLAY}`;
    c.textAlign = 'left';
    c.fillStyle = CYAN;
    c.fillText(TEXT.pause.title, x - 3, y + 62 * u + 2);
    c.fillStyle = PINK;
    c.fillText(TEXT.pause.title, x + 3, y + 62 * u - 2);
    c.fillStyle = '#ffffff';
    c.fillText(TEXT.pause.title, x, y + 62 * u);
    this.k.text(c, TEXT.pause.controls, x, y + 108 * u, `700 ${12 * u}px ${UI}`, AMBER, 'left', false);
    this.controlsList(c, x, y + 136 * u, 170 * u);

    const sx = x + pw - 250 * u;
    this.k.text(c, TEXT.pause.record, sx, y + 108 * u, `700 ${12 * u}px ${UI}`, AMBER, 'left', false);
    const s = me.stats;
    const mins = Math.floor(s.playTime / 60);
    const rows: [string, string][] = [
      [TEXT.pause.stats.missions, `${me.quests.completed.size} / ${QUESTS.length}`],
      [TEXT.pause.stats.jobs, String(s.jobsCompleted)],
      [TEXT.pause.stats.cash, '$' + Math.round(s.cashEarned).toLocaleString('en-US')],
      [TEXT.pause.stats.cars, String(s.vehiclesStolen)],
      [TEXT.pause.stats.distance, `${(s.distanceDriven / 1000).toFixed(1)} ${TEXT.pause.km}`],
      [TEXT.pause.stats.down, `${s.timesWipedOut} / ${s.timesArrested}`],
      [TEXT.pause.stats.time, `${mins} ${TEXT.pause.min}`],
    ];
    rows.forEach(([k, v], i) => {
      const ry = y + 136 * u + i * 25 * u;
      this.k.text(c, k, sx, ry, `${13 * u}px ${UI}`, 'rgba(255,255,255,0.7)', 'left', false);
      this.k.text(c, v, x + pw, ry, `700 ${13 * u}px ${MONO}`, '#ffffff', 'right', false);
    });

    const by = y + 136 * u + 8 * 25 * u + 22 * u;
    const bw = (pw - 36 * u) / 4,
      bh = 48 * u;
    this.button(c, me, 'resume', TEXT.pause.resume, x, by, bw, bh, true);
    // the hour is everyone's in the shared world, and a new game there is leaving it
    if (!me.g.shared) this.button(c, me, 'time', me.g.clock.phase.short, x + (bw + 12 * u), by, bw, bh, false);
    this.button(c, me, 'mute', me.audio.muted ? TEXT.pause.audioOff : TEXT.pause.audioOn, x + (bw + 12 * u) * 2, by, bw, bh, false);
    if (me.g.shared) this.button(c, me, 'leave', TEXT.pause.leave, x + (bw + 12 * u) * 3, by, bw, bh, false);
    else this.button(c, me, 'new', TEXT.pause.newGame, x + (bw + 12 * u) * 3, by, bw, bh, false);
    this.k.text(c, me.g.shared ? TEXT.net.pausedNote : TEXT.pause.saved, x, by + bh + 26 * u, `${12 * u}px ${UI}`, 'rgba(255,255,255,0.5)', 'left', false);
  }
}

/** `text` broken into lines no wider than `w` in the canvas's current font. */
function wrap(c: CanvasRenderingContext2D, text: string, w: number): string[] {
  const out: string[] = [];
  let cur = '';
  for (const word of text.split(' ')) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && c.measureText(next).width > w) {
      out.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}
