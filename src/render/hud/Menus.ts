import { TEXT } from '../../data/text';
import { IOS_TAB } from '../../core/Device';
import { IOS_HOME_SCREEN_HINT, TOUCH_HELP } from '../../data/phone';
import { FRAME_CAP } from '../../data/quality';
import { latestVersions } from '../../data/whatsNew';
import type { Version } from '../../data/whatsNew';
import type { Slot } from '../../game/Slot';
import type { WorldMap } from '../../world/WorldMap';
import type { MapLayer } from './MapLayer';
import { DISPLAY, UI, MONO, PINK, CYAN, AMBER, rr } from './kit';
import type { HudKit } from './kit';
import { drawKeyLines, keyLines } from './keyText';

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

  /**
   * A "did you know" (`game/Hints.ts`: a new one every few seconds), in lines no wider than
   * `wide`: its heading, then its words. From `x` to the right, or about it (`centre`).
   * Answers how tall it is.
   */
  private fact(c: CanvasRenderingContext2D, me: Slot, x: number, y: number, wide: number, centre: boolean): number {
    const f = me.hints.fact(this.k.t);
    if (!f || wide < 180) return 0;
    const u = this.k.u;
    const l = keyLines(c, me.hints.words(f), wide, 13, u);
    this.k.text(c, TEXT.hints.fact, x, y + 10 * u, `800 ${10.5 * u}px ${MONO}`, AMBER, centre ? 'center' : 'left', false);
    drawKeyLines(c, this.k, l, x, y + 28 * u, 18 * u, 13, 'rgba(255,255,255,0.86)', centre);
    return (20 + l.lines.length * 18) * u;
  }

  /** The title screen's "did you know", in a panel like the one of what's new; left out where it would reach below `bottom`. */
  private factPanel(c: CanvasRenderingContext2D, me: Slot, x: number, y: number, w: number, bottom: number): void {
    const f = me.hints.fact(this.k.t);
    if (!f) return;
    const u = this.k.u;
    const l = keyLines(c, me.hints.words(f), w - 32 * u, 13, u);
    const h = (40 + l.lines.length * 18) * u;
    if (y + h > bottom) return;
    this.k.panel(c, x, y, w, h, 'rgba(255,255,255,0.12)');
    this.k.text(c, TEXT.hints.fact, x + 16 * u, y + 26 * u, `800 ${13 * u}px ${MONO}`, AMBER, 'left', false);
    drawKeyLines(c, this.k, l, x + 16 * u, y + 44 * u, 18 * u, 13, '#e6e6f0');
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
    // where the players talk and the news go: smaller, they are not the way in
    by += bh + 12 * u;
    const half = (bw - 10 * u) / 2;
    this.k.button(c, me, 'discord', TEXT.menu.discord, w / 2 - bw / 2, by, half, 38 * u, false, 14);
    this.k.button(c, me, 'viber', TEXT.menu.viber, w / 2 + bw / 2 - half, by, half, 38 * u, false, 14);
    by += Math.max(38 * u, this.k.touch ? 44 : 0) + 16 * u;
    if (IOS_TAB) this.k.text(c, IOS_HOME_SCREEN_HINT, w / 2, by + 8 * u, `700 ${12 * u}px ${UI}`, AMBER, 'center');
    else if (!this.k.touch && Math.floor(this.k.t * 1.6) % 2 === 0) this.k.text(c, TEXT.menu.pressEnter, w / 2, by + 6 * u, `700 ${12 * u}px ${MONO}`, 'rgba(255,255,255,0.7)', 'center');

    // what's new: a column right of the buttons, where there is room for one
    const pw = Math.min(360 * u, w / 2 - bw / 2 - 48);
    const news = pw > 200 && this.versions.length > 0;
    if (news) this.whatsNew(c, w - pw - 24, ty + 80 * u, pw, h - 30 - (ty + 80 * u));
    // and left of them, where there is room too: something the game can do
    if (pw > 200) this.factPanel(c, me, 24, ty + 80 * u, pw, by + 22 * u);
    this.controlsPanel(c, by + 30 * u, w, h, news ? w - pw - 24 - 16 : w - 20);

    const st = this.world.stats;
    this.k.text(
      c, `${TEXT.menu.worldStats(st.roads, st.buildings, st.navNodes, st.source === 'baked')}  ·  Map data © OpenStreetMap contributors${this.map.imagery ? '  ·  ' + this.map.imagery.grid.attribution : ''}`,
      w / 2, h - 14, `${11 * u}px ${UI}`, 'rgba(255,255,255,0.5)', 'center',
    );
  }

  /**
   * The pause screen, drawn alone (no HUD under it) over a dark veil: the title, then the
   * buttons in a column on the left (in two to four where one is too tall: a phone lying sideways),
   * the controls and the record beside them; made smaller until it fits the screen.
   */
  pause(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const k = this.k;
    const was = k.u;
    const groups = this.pauseButtons(me);
    // room kept above, and below for the map data's credits
    const top = 12 + k.inset.t,
      bottom = 30 + k.inset.b;
    const roomW = w - 40 - k.inset.l - k.inset.r,
      roomH = h - top - bottom;
    const rows = Math.max((k.touch ? TOUCH_HELP : TEXT.keys).length, 8);
    // the largest u at which it fits, with one column of buttons or two
    const fit = (cols: number): { u: number; cols: number } => {
      let u = Math.min(was, roomW / (PAUSE_WIDE + (cols - 1) * PAUSE_COL));
      while (u > 0.3 && this.pauseTall(groups, cols, rows, u) > roomH) u *= 0.97;
      return { u, cols };
    };
    // more columns only where that makes it clearly bigger (a phone lying sideways: up to four)
    let pick = fit(1);
    for (const cols of [2, 3, 4]) {
      const more = fit(cols);
      if (more.u > pick.u * 1.05) pick = more;
    }
    k.u = pick.u;
    try {
      // a "did you know" under it all, where there is room for it as it is: the screen is never made smaller for one
      const bare = this.pauseTall(groups, pick.cols, rows, pick.u);
      const fact = bare + PAUSE_FACT * pick.u <= roomH;
      const tall = bare + (fact ? PAUSE_FACT * pick.u : 0);
      this.pauseScreen(c, me, w, h, top + Math.max(0, (roomH - tall) / 2), groups, pick.cols, fact);
    } finally {
      k.u = was;
    }
  }

  /** The pause screen's buttons: the pages and what goes on, the switches, the way out. */
  private pauseButtons(me: Slot): PauseButton[][] {
    const pages: PauseButton[] = [
      ['resume', TEXT.pause.resume],
      ['paper', TEXT.pause.paperPage(me.daily.count, me.daily.issue.missions.length)],
      ['stats', TEXT.pause.statsPage],
      ['achievements', TEXT.pause.achievementsPage],
      ['inventory', TEXT.pause.inventoryPage],
      ['album', TEXT.pause.albumPage],
    ];
    // alone there is no one else; the hour is everyone's in the shared world, skipped only where it lets its players
    if (me.g.shared) pages.push(['players', TEXT.pause.playersPage]);
    if (me.g.hourIsFree) pages.push(['time', me.g.clock.phase.short]);
    // freeze tag, for one who plays with ice in the shared world: beside the switch that lets them
    const tag: PauseButton[] = me.g.shared && me.icePlay && !me.tagTeam ? [['tag', TEXT.pause.tag]] : [];
    return [
      pages,
      [
        ['ice', me.icePlay ? TEXT.pause.iceOn : TEXT.pause.iceOff],
        ...tag,
        ['mute', me.audio.muted ? TEXT.pause.audioOff : TEXT.pause.audioOn],
        ['diag', me.ui.diag ? TEXT.pause.diagOn : TEXT.pause.diagOff],
        ['cap', me.ui.cap ? TEXT.pause.capOn(FRAME_CAP.fps) : TEXT.pause.capOff],
        ['hints', this.k.touch && me.hints.level !== 'off' ? TEXT.pause.hintsOn : TEXT.pause.hints[me.hints.level]],
      ],
      // out of the game: to where the players talk; a new game in the shared world is leaving it
      [['discord', TEXT.menu.discord], ['viber', TEXT.menu.viber], me.g.shared ? ['leave', TEXT.pause.leave] : ['new', TEXT.pause.newGame]],
    ];
  }

  /** A button's height in pixels: the pages' bigger than the rest, and a finger's at least 44. */
  private pauseButtonH(group: number, u: number): number {
    return Math.max((group === 0 ? 44 : 34) * u, this.k.touch ? 44 : 0);
  }

  /** The column of buttons' height in pixels. */
  private pauseColumnH(groups: PauseButton[][], cols: number, u: number): number {
    let y = 0;
    groups.forEach((g, i) => {
      if (i) y += PAUSE_GROUP_GAP * u;
      const rows = Math.ceil(g.length / cols);
      y += rows * this.pauseButtonH(i, u) + (rows - 1) * PAUSE_GAP * u;
    });
    return y;
  }

  /** The whole screen's height in pixels: the title, the taller of the column and the lists, the note. */
  private pauseTall(groups: PauseButton[][], cols: number, rows: number, u: number): number {
    return 94 * u + Math.max(this.pauseColumnH(groups, cols, u), (42 + rows * 25) * u) + 34 * u;
  }

  private pauseScreen(c: CanvasRenderingContext2D, me: Slot, w: number, h: number, y: number, groups: PauseButton[][], cols: number, fact: boolean): void {
    const u = this.k.u;
    c.fillStyle = 'rgba(6,5,16,0.94)';
    c.fillRect(0, 0, w, h);
    const pw = (PAUSE_WIDE + (cols - 1) * PAUSE_COL) * u;
    const x = w / 2 - pw / 2;
    c.font = `${72 * u}px ${DISPLAY}`;
    c.textAlign = 'left';
    c.fillStyle = CYAN;
    c.fillText(TEXT.pause.title, x - 3, y + 62 * u + 2);
    c.fillStyle = PINK;
    c.fillText(TEXT.pause.title, x + 3, y + 62 * u - 2);
    c.fillStyle = '#ffffff';
    c.fillText(TEXT.pause.title, x, y + 62 * u);

    // the buttons, a column on the left, a group under another
    const colW = (PAUSE_COL * cols + PAUSE_GAP * (cols - 1)) * u,
      bw = PAUSE_COL * u;
    let by = y + 94 * u;
    groups.forEach((g, gi) => {
      if (gi) by += PAUSE_GROUP_GAP * u;
      const bh = this.pauseButtonH(gi, u);
      g.forEach(([id, label], i) => {
        const bx = x + (i % cols) * (bw + PAUSE_GAP * u),
          ry = by + Math.floor(i / cols) * (bh + PAUSE_GAP * u);
        this.k.button(c, me, id, label, bx, ry, bw, bh, gi === 0 && i === 0, gi === 0 ? 16 : 14);
      });
      const rows = Math.ceil(g.length / cols);
      by += rows * bh + (rows - 1) * PAUSE_GAP * u;
    });

    // beside them: the controls, and the record on the right
    const lx = x + colW + 40 * u;
    this.k.text(c, TEXT.pause.controls, lx, y + 108 * u, `700 ${12 * u}px ${UI}`, AMBER, 'left', false);
    const listed = this.controlsList(c, lx, y + 136 * u, 170 * u);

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

    // under the taller of the column and the lists
    const ny = Math.max(by, y + 136 * u + Math.max(listed, 8 * 25 * u) - 14 * u) + 26 * u;
    this.k.text(c, me.g.shared ? TEXT.net.pausedNote : TEXT.pause.saved, x, ny, `${12 * u}px ${UI}`, 'rgba(255,255,255,0.5)', 'left', false);
    // under it: something else the game can do
    if (fact) this.fact(c, me, x, ny + 14 * u, pw, false);
  }
}

/** A pause screen's button: what it does (`PlayerControls`) and its word. */
type PauseButton = [string, string];

/** A column of the pause screen's buttons wide, in units of u, and the gaps between them and their groups. */
const PAUSE_COL = 200,
  PAUSE_GAP = 8,
  PAUSE_GROUP_GAP = 18;
/** Room under the pause screen's note for its "did you know": the heading and two lines, in units of u. */
const PAUSE_FACT = 64;
/** The pause screen's width with one column of buttons, in units of u: the column, the controls, the record. */
const PAUSE_WIDE = PAUSE_COL + 40 + 620 + 40 + 250;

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
