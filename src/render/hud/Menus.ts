import { TEXT } from '../../data/text';
import { IOS_TAB } from '../../core/Device';
import { IOS_HOME_SCREEN_HINT, TOUCH_HELP } from '../../data/phone';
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

  /**
   * The controls on the start screen, in a panel as tall and wide as its rows, made
   * smaller until it fits between the buttons and the credits and left of `right` (the
   * column of what's new), in the middle where it can be; left out where it would be
   * too small to read.
   */
  private controlsPanel(c: CanvasRenderingContext2D, top: number, w: number, h: number, right: number): void {
    const k = this.k;
    const was = k.u;
    const rows = k.touch ? TOUCH_HELP : TEXT.keys;
    // in units of u: the first row's line, then a row each, and room under the last
    const tall = 26 + rows.length * 25;
    // the widest row, as controlsList lays it out, with the panel's margins
    let wide = 0;
    for (const [key, what] of rows) {
      c.font = `700 ${11.5 * was}px ${MONO}`;
      const at = Math.max(170 * was, c.measureText(key).width + 24);
      c.font = `${13 * was}px ${UI}`;
      wide = Math.max(wide, 20 + at + c.measureText(what).width + 20);
    }
    // the credits' line is under it
    const room = right - 20;
    const s = Math.min(1, (h - 30 - top) / (tall * was), room / wide);
    if (s < 0.6) return;
    k.u = was * s;
    try {
      const cw = Math.min(Math.max(620 * k.u, wide * s), room);
      const cx = Math.max(20, Math.min(w / 2 - cw / 2, right - cw));
      k.panel(c, cx, top, cw, tall * k.u, 'rgba(255,255,255,0.12)');
      this.controlsList(c, cx + 20, top + 30 * k.u, 170 * k.u);
    } finally {
      k.u = was;
    }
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
      this.k.button(c, me, 'shared', TEXT.menu.play, w / 2 - bw / 2, by, bw, bh, true);
    } else if (me.session.hasSave) {
      this.k.button(c, me, 'continue', TEXT.menu.continue, w / 2 - bw / 2, by, bw, bh, true);
      by += bh + 12 * u;
      this.k.button(c, me, 'new', this.k.touch ? TEXT.menu.newGame : TEXT.menu.newGameKey, w / 2 - bw / 2, by, bw, bh, false);
    } else {
      this.k.button(c, me, 'new', TEXT.menu.start, w / 2 - bw / 2, by, bw, bh, true);
    }
    if (!me.session.sharedOnly) {
      by += bh + 12 * u;
      this.k.button(c, me, 'shared', TEXT.menu.shared, w / 2 - bw / 2, by, bw, bh, false);
    }
    by += bh + 16 * u;
    if (IOS_TAB) this.k.text(c, IOS_HOME_SCREEN_HINT, w / 2, by + 8 * u, `700 ${12 * u}px ${UI}`, AMBER, 'center');
    else if (!this.k.touch && Math.floor(this.k.t * 1.6) % 2 === 0) this.k.text(c, TEXT.menu.pressEnter, w / 2, by + 6 * u, `700 ${12 * u}px ${MONO}`, 'rgba(255,255,255,0.7)', 'center');

    // what's new: a column right of the buttons, where there is room for one
    const pw = Math.min(360 * u, w / 2 - bw / 2 - 48);
    const news = pw > 200 && this.versions.length > 0;
    if (news) this.whatsNew(c, w - pw - 24, ty + 80 * u, pw, h - 30 - (ty + 80 * u));
    this.controlsPanel(c, by + 30 * u, w, h, news ? w - pw - 24 - 16 : w - 20);

    const st = this.world.stats;
    this.k.text(
      c, `${TEXT.menu.worldStats(st.roads, st.buildings, st.navNodes, st.source === 'baked')}  ·  Map data © OpenStreetMap contributors${this.map.imagery ? '  ·  ' + this.map.imagery.grid.attribution : ''}`,
      w / 2, h - 14, `${11 * u}px ${UI}`, 'rgba(255,255,255,0.5)', 'center',
    );
  }

  /**
   * The pause screen, drawn alone (no HUD under it) over a dark veil, and made smaller
   * until it fits: on a phone lying sideways it was taller than the screen.
   */
  pause(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const k = this.k;
    const was = k.u;
    // the title, the longer column, the buttons and the note under them, in units of u
    const tall = 136 + Math.max((k.touch ? TOUCH_HELP : TEXT.keys).length, 8) * 25 + 22 + 48 + 34;
    // room kept above, and below for the map data's credits
    const top = 12 + k.inset.t,
      bottom = 30 + k.inset.b;
    k.u = Math.min(was, (h - top - bottom) / tall);
    try {
      this.pauseScreen(c, me, w, h, Math.max(top, top + (h - top - bottom - tall * k.u) / 2));
    } finally {
      k.u = was;
    }
  }

  private pauseScreen(c: CanvasRenderingContext2D, me: Slot, w: number, h: number, y: number): void {
    const u = this.k.u;
    c.fillStyle = 'rgba(6,5,16,0.94)';
    c.fillRect(0, 0, w, h);
    const pw = Math.min(900 * u, w - 40 - this.k.inset.l - this.k.inset.r);
    const x = w / 2 - pw / 2;
    c.font = `${72 * u}px ${DISPLAY}`;
    c.textAlign = 'left';
    c.fillStyle = CYAN;
    c.fillText(TEXT.pause.title, x - 3, y + 62 * u + 2);
    c.fillStyle = PINK;
    c.fillText(TEXT.pause.title, x + 3, y + 62 * u - 2);
    c.fillStyle = '#ffffff';
    c.fillText(TEXT.pause.title, x, y + 62 * u);
    this.k.text(c, TEXT.pause.controls, x, y + 108 * u, `700 ${12 * u}px ${UI}`, AMBER, 'left', false);
    const listed = this.controlsList(c, x, y + 136 * u, 170 * u);

    const sx = x + pw - 250 * u;
    this.k.text(c, TEXT.pause.record, sx, y + 108 * u, `700 ${12 * u}px ${UI}`, AMBER, 'left', false);
    const n = me.stats.n;
    const count = (key: string): string => String(Math.round(n[key] ?? 0));
    const rows: [string, string][] = [
      [TEXT.pause.stats.missions, `${me.quests.stories.filter((q) => me.quests.completed.has(q.id)).length} / ${me.quests.stories.length}`],
      [TEXT.pause.stats.jobs, count('jobs')],
      [TEXT.pause.stats.cash, '$' + Math.round(n.cash ?? 0).toLocaleString('en-US')],
      [TEXT.pause.stats.cars, count('taken')],
      [TEXT.pause.stats.distance, `${((n.drive ?? 0) / 1000).toFixed(1)} ${TEXT.pause.km}`],
      [TEXT.pause.stats.down, `${count('hospital')} / ${count('arrested')}`],
      [TEXT.pause.stats.time, `${Math.floor((n.time ?? 0) / 60)} ${TEXT.pause.min}`],
      [TEXT.pause.stats.achievements, `${me.stats.seen.achievement?.length ?? 0} / ${me.g.achievements.list.length}`],
    ];
    rows.forEach(([k, v], i) => {
      const ry = y + 136 * u + i * 25 * u;
      this.k.text(c, k, sx, ry, `${13 * u}px ${UI}`, 'rgba(255,255,255,0.7)', 'left', false);
      this.k.text(c, v, x + pw, ry, `700 ${13 * u}px ${MONO}`, '#ffffff', 'right', false);
    });

    // under the longer of the two columns: the keys, the record
    const by = y + 136 * u + Math.max(listed, 8 * 25 * u) + 22 * u;
    // the hour is everyone's in the shared world, and a new game there is leaving it
    const buttons: [string, string][] = [
      ['resume', TEXT.pause.resume],
      ['stats', TEXT.pause.statsPage],
      ['achievements', TEXT.pause.achievementsPage],
      // alone there is no one else; the hour is everyone's in the shared world
      me.g.shared ? ['players', TEXT.pause.playersPage] : ['time', me.g.clock.phase.short],
      ['ice', me.icePlay ? TEXT.pause.iceOn : TEXT.pause.iceOff],
      ['mute', me.audio.muted ? TEXT.pause.audioOff : TEXT.pause.audioOn],
      ['diag', me.ui.diag ? TEXT.pause.diagOn : TEXT.pause.diagOff],
      me.g.shared ? ['leave', TEXT.pause.leave] : ['new', TEXT.pause.newGame],
    ];
    // freeze tag, for one who plays with ice in the shared world
    if (me.g.shared && me.icePlay && !me.tagTeam) buttons.splice(4, 0, ['tag', TEXT.pause.tag]);
    const gap = 12 * u;
    const bw = (pw - gap * (buttons.length - 1)) / buttons.length,
      bh = 48 * u;
    buttons.forEach(([id, label], i) => this.k.button(c, me, id, label, x + (bw + gap) * i, by, bw, bh, i === 0));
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
