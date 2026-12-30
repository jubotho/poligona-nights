import type { SaveStats } from '../../core/SaveSystem';
import { ACHIEVEMENT_GROUPS } from '../../data/achievements';
import type { AchievementDef } from '../../data/achievements';
import { TEXT } from '../../data/text';
import { TITLE_CHOICE } from '../../game/PausePage';
import type { Slot } from '../../game/Slot';
import { titleName, titlesOf } from '../../game/Titles';
import { AMBER, CYAN, DISPLAY, MONO, PINK, UI, fit } from './kit';
import type { HudKit } from './kit';
import { shownCount } from './StatsPage';

/** Sizes before the HUD's scale (and before shrinking to fit a small screen). */
const TOP = 78;
const TAB_H = 34;
const ROW = 50;
const FOOT = 70;
const WIDTH = 860;
/** The button with the player's title on the top right. */
const PICK = 300;
const GOLD = '#ffd34d';

/** What the page shows a player's achievements as: the earned, as a set, made again only when one more is. */
class Earned {
  private of: SaveStats | null = null;
  private count = -1;
  set = new Set<string>();

  read(stats: SaveStats): Set<string> {
    const list = stats.seen.achievement ?? [];
    if (stats !== this.of || list.length !== this.count) {
      this.of = stats;
      this.count = list.length;
      this.set = new Set(list);
    }
    return this.set;
  }
}

/**
 * The achievements page over the pause screen (pause → ПОСТИЖЕНИЯ): a tab for each group
 * (`ACHIEVEMENT_GROUPS`, with how many of it are earned), its achievements a page at a time,
 * the earned first; each with what to do, how far the player is and what it pays. None
 * is kept hidden. An earned one is a button: the player goes by its name (their
 * title, under their name for everyone), or no more. The button on the top right shows the
 * title they go by and opens the list of all theirs (`page.titles`, `game/Titles.ts`). Its
 * buttons' choices go to `slot.page`.
 */
export class AchievementsPage {
  private readonly earned = new Earned();
  /** The tab's achievements in the order shown, kept while nothing changes. */
  private shown: { tab: number; count: number; stats: SaveStats | null; rows: AchievementDef[] } = { tab: -1, count: -1, stats: null, rows: [] };

  constructor(private readonly k: HudKit) {}

  draw(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const k = this.k;
    const book = me.g.achievements;
    const earned = this.earned.read(me.stats);
    const page = me.page;
    c.fillStyle = 'rgba(6,5,16,0.9)';
    c.fillRect(0, 0, w, h);
    const left = 20 + k.inset.l,
      right = w - 20 - k.inset.r;
    const u = Math.min(k.u, (right - left) / WIDTH, (h - 20 - k.inset.t - k.inset.b) / (TOP + TAB_H * 2 + ROW * 4 + FOOT));
    const pw = Math.min(WIDTH * u, right - left);
    const x0 = (left + right) / 2 - pw / 2;
    const y0 = 10 + k.inset.t;

    // the title, and how many of them all are earned
    c.font = `${48 * u}px ${DISPLAY}`;
    c.textAlign = 'left';
    for (const [dx, dy, color] of [[-3, 2, CYAN], [3, -2, PINK], [0, 0, '#ffffff']] as const) {
      c.fillStyle = color;
      c.fillText(page.titles ? TEXT.achievements.titles : TEXT.achievements.title, x0 + dx, y0 + 48 * u + dy);
    }
    const all = book.list;
    // on the top right the title they go by: a button to all of theirs
    const pick = PICK * u;
    k.text(c, TEXT.achievements.of(earned.size, all.length), x0 + pw - pick - 16 * u, y0 + 40 * u, `800 ${20 * u}px ${MONO}`, GOLD, 'right', false);
    c.font = `700 ${15 * k.u}px ${UI}`;
    k.button(c, me, 'titles', `${fit(c, TEXT.achievements.titleIs(titleName(book, me.title) || TEXT.players.noTitle), pick - 44 * u)} ${page.titles ? '▴' : '▾'}`, x0 + pw - pick, y0 + 14 * u, pick, 40 * u, page.titles, 15);
    if (page.titles) {
      this.titles(c, me, x0, y0 + TOP * u, pw, h, u);
      return;
    }

    // the tabs, in as many lines as they need
    let tx = x0,
      ty = y0 + TOP * u;
    // a finger's button is never lower than 44 px (`HudKit.button`): laid out as tall as it is drawn
    const tabH = Math.max(TAB_H * u, k.touch ? 44 : 0);
    ACHIEVEMENT_GROUPS.forEach((g, i) => {
      const ofIt = all.filter((a) => a.group === g.id);
      const label = `${g.label}  ${ofIt.filter((a) => earned.has(a.id)).length}/${ofIt.length}`;
      // in the font `HudKit.button` writes it in
      c.font = `700 ${16 * u}px ${UI}`;
      const tw = c.measureText(label).width + 24 * u;
      if (tx + tw > x0 + pw && tx > x0) {
        tx = x0;
        ty += tabH + 6 * u;
      }
      k.button(c, me, `ach_tab_${i}`, label, tx, ty, tw, tabH, i === page.tab);
      tx += tw + 6 * u;
    });

    // the rows of the tab, as many as fit
    const top = ty + tabH + 16 * u;
    const foot = h - k.inset.b - 10 - FOOT * u;
    // a row is a button (a title): never lower than a finger's 44 px
    const rowH = Math.max(ROW * u, k.touch ? 50 : 0);
    page.rows = Math.max(1, Math.floor((foot - top) / rowH));
    const rows = this.rowsOf(me, page.tab, earned);
    const first = Math.min(page.first, Math.max(0, rows.length - 1));
    rows.slice(first, first + page.rows).forEach((a, i) => this.row(c, me, a, earned.has(a.id), x0, top + i * rowH, pw, rowH, u));

    this.foot(c, me, rows.length, first, x0, pw, foot, u);
  }

  /** A page back and on, and back to where the page was opened from. */
  private foot(c: CanvasRenderingContext2D, me: Slot, count: number, first: number, x0: number, pw: number, foot: number, u: number): void {
    const k = this.k;
    const page = me.page;
    const bh = Math.max(44 * u, k.touch ? 44 : 0),
      by = foot + 18 * u;
    const pages = Math.max(1, Math.ceil(count / page.rows));
    const at = Math.floor(first / page.rows) + 1;
    if (pages > 1) {
      k.button(c, me, 'page_prev', TEXT.achievements.prev, x0, by, 64 * u, bh, false);
      k.text(c, TEXT.achievements.page(at, pages), x0 + 110 * u, by + bh / 2 + 6 * u, `700 ${15 * u}px ${MONO}`, '#ffffff', 'center', false);
      k.button(c, me, 'page_next', TEXT.achievements.next, x0 + 156 * u, by, 64 * u, bh, false);
    }
    k.button(c, me, 'page_back', TEXT.stats.back, x0 + pw - 200 * u, by, 200 * u, bh, true);
  }

  /** Every title the player has, a page at a time, none first: each a button that puts it on. */
  private titles(c: CanvasRenderingContext2D, me: Slot, x0: number, y: number, pw: number, h: number, u: number): void {
    const k = this.k;
    const page = me.page;
    const book = me.g.achievements;
    k.text(c, TEXT.achievements.titlesHow, x0, y + 14 * u, `${14 * u}px ${UI}`, 'rgba(255,255,255,0.7)', 'left', false);
    const top = y + 30 * u;
    const foot = h - k.inset.b - 10 - FOOT * u;
    const rowH = Math.max(ROW * u, k.touch ? 50 : 0);
    page.rows = Math.max(1, Math.floor((foot - top) / rowH));
    const list = ['', ...titlesOf(me)];
    const first = Math.min(page.first, list.length - 1);
    const m = me.input.mouse;
    const rh = rowH - 6 * u;
    list.slice(first, first + page.rows).forEach((id, i) => {
      const ry = top + i * rowH;
      const worn = me.title === id;
      const hover = m.x >= x0 && m.x <= x0 + pw && m.y >= ry && m.y <= ry + rh;
      c.fillStyle = worn ? 'rgba(255,211,77,0.24)' : hover ? 'rgba(255,211,77,0.17)' : 'rgba(255,255,255,0.05)';
      c.fillRect(x0, ry, pw, rh);
      if (worn) {
        c.strokeStyle = GOLD;
        c.lineWidth = 1.5;
        c.strokeRect(x0 + 0.75, ry + 0.75, pw - 1.5, rh - 1.5);
      }
      // the one they go by is only shown: `TITLE_CHOICE` on it again would take it off
      if (!worn) me.ui.buttons.push({ id: `${TITLE_CHOICE}${id}`, rect: { x: x0, y: ry, w: pw, h: rh } });
      const mid = ry + rh / 2 + 6 * u;
      c.font = `${id ? '700' : '400'} ${16 * u}px ${UI}`;
      k.text(c, fit(c, id ? titleName(book, id) : TEXT.achievements.titleNone, pw * 0.45), x0 + 14 * u, mid, c.font, id ? '#ffffff' : 'rgba(255,255,255,0.7)', 'left', false);
      const from = id ? (book.get(id)?.text ?? TEXT.achievements.titleGiven) : '';
      c.font = `${12 * u}px ${UI}`;
      k.text(c, worn ? TEXT.achievements.worn : fit(c, from, pw * 0.48), x0 + pw - 14 * u, mid, worn ? `800 ${11 * u}px ${MONO}` : c.font, worn ? GOLD : 'rgba(255,255,255,0.6)', 'right', false);
    });
    this.foot(c, me, list.length, first, x0, pw, foot, u);
  }

  /** The tab's achievements, the earned first (each part in the book's order). */
  private rowsOf(me: Slot, tab: number, earned: Set<string>): AchievementDef[] {
    const sh = this.shown;
    if (sh.tab === tab && sh.count === earned.size && sh.stats === me.stats && sh.rows.length) return sh.rows;
    const group = ACHIEVEMENT_GROUPS[tab]?.id;
    const ofIt = me.g.achievements.list.filter((a) => a.group === group);
    this.shown = { tab, count: earned.size, stats: me.stats, rows: [...ofIt.filter((a) => earned.has(a.id)), ...ofIt.filter((a) => !earned.has(a.id))] };
    return this.shown.rows;
  }

  private row(c: CanvasRenderingContext2D, me: Slot, a: AchievementDef, done: boolean, x: number, y: number, w: number, h: number, u: number): void {
    const k = this.k;
    const book = me.g.achievements;
    const worn = done && me.title === a.id;
    const m = me.input.mouse;
    const hover = done && m.x >= x && m.x <= x + w && m.y >= y && m.y <= y + h - 6 * u;
    c.fillStyle = worn ? 'rgba(255,211,77,0.24)' : done ? (hover ? 'rgba(255,211,77,0.17)' : 'rgba(255,211,77,0.10)') : 'rgba(255,255,255,0.05)';
    c.fillRect(x, y, w, h - 6 * u);
    if (worn) {
      c.strokeStyle = GOLD;
      c.lineWidth = 1.5;
      c.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 7.5 * u);
    }
    // earned: the row is the button that makes it their title
    if (done) me.ui.buttons.push({ id: `${TITLE_CHOICE}${a.id}`, rect: { x, y, w, h: h - 6 * u } });
    // a mark: earned, or not yet
    k.text(c, done ? '★' : '☆', x + 14 * u, y + 27 * u, `${20 * u}px ${UI}`, done ? GOLD : 'rgba(255,255,255,0.35)', 'center', false);
    const right = 230 * u;
    c.font = `700 ${15 * u}px ${UI}`;
    k.text(c, fit(c, a.name, w - right - 50 * u), x + 34 * u, y + 19 * u, c.font, done ? '#ffffff' : 'rgba(255,255,255,0.88)', 'left', false);
    c.font = `${12 * u}px ${UI}`;
    k.text(c, fit(c, a.text, w - right - 50 * u), x + 34 * u, y + 37 * u, c.font, 'rgba(255,255,255,0.6)', 'left', false);

    // what it pays, and how far the player is
    const pays = [a.cash ? TEXT.achievements.cash(a.cash) : '', a.prize ? TEXT.achievements.prize(a.prize) : ''].filter((s) => s).join('  ');
    k.text(c, pays, x + w - 12 * u, y + 19 * u, `700 ${13 * u}px ${MONO}`, done ? GOLD : AMBER, 'right', false);
    const need = book.need(a);
    if (done) {
      k.text(c, worn ? TEXT.achievements.worn : TEXT.achievements.done, x + w - 12 * u, y + 37 * u, `800 ${11 * u}px ${MONO}`, GOLD, 'right', false);
      return;
    }
    if ('id' in a.goal) return;
    const have = Math.min(need, book.have(a, me.stats, me.tally));
    const unit = a.goal.unit ?? 'times';
    const label = unit === 'times' ? TEXT.achievements.of(Math.floor(have), need) : `${shownCount(have, unit)} / ${shownCount(need, unit)}`;
    const bw = 90 * u,
      bx = x + w - 12 * u - bw,
      bary = y + 31 * u;
    c.fillStyle = 'rgba(255,255,255,0.12)';
    c.fillRect(bx, bary, bw, 5 * u);
    c.fillStyle = CYAN;
    c.fillRect(bx, bary, bw * (need > 0 ? have / need : 0), 5 * u);
    k.text(c, label, bx - 8 * u, y + 37 * u, `700 ${11 * u}px ${MONO}`, 'rgba(255,255,255,0.75)', 'right', false);
  }
}
