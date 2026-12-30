import { M } from '../../core/math';
import { PROFILE } from '../../data/stats';
import type { ProfileRow } from '../../data/stats';
import { TEXT } from '../../data/text';
import { PLAYER_CHOICE } from '../../game/PausePage';
import { playersOf } from '../../game/Profile';
import type { Slot } from '../../game/Slot';
import { titleName } from '../../game/Titles';
import { districts } from '../../world/Districts';
import { AMBER, CYAN, DISPLAY, MONO, PINK, UI, fit } from './kit';
import type { HudKit } from './kit';
import { shownCount } from './StatsPage';

/** Sizes before the HUD's scale (and before shrinking to fit a small screen). */
const TOP = 78;
const ROW = 56;
const FOOT = 70;
const WIDTH = 860;
const LINE = 24;
const GOLD = '#ffd34d';

/** A profile row's count as the player reads it. */
function shown(row: ProfileRow, v: number): string {
  if ('seen' in row) return row.of ? `${v} / ${row.of}` : String(v);
  return shownCount(v, row.unit);
}

/**
 * The players page over the pause screen (pause → ИГРАЧИТЕ, in the shared world): everyone
 * in the city now, this player first, each with the title they go by, where they are and how
 * many achievements they earned; a row opens that player's profile (`slot.profile`: the
 * counts of `PROFILE`, the newest earned). Its buttons' choices go to `slot.page`.
 */
export class PlayersPage {
  constructor(private readonly k: HudKit) {}

  draw(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const k = this.k;
    c.fillStyle = 'rgba(6,5,16,0.9)';
    c.fillRect(0, 0, w, h);
    const left = 20 + k.inset.l,
      right = w - 20 - k.inset.r;
    const u = Math.min(k.u, (right - left) / WIDTH, (h - 20 - k.inset.t - k.inset.b) / (TOP + ROW * 5 + FOOT));
    const pw = Math.min(WIDTH * u, right - left);
    const x0 = (left + right) / 2 - pw / 2;
    const y0 = 10 + k.inset.t;
    const foot = h - k.inset.b - 10 - FOOT * u;
    const bh = Math.max(44 * u, k.touch ? 44 : 0),
      by = foot + 18 * u;
    const who = me.page.profiled();
    if (who) this.profile(c, me, who, x0, y0, pw, foot, u);
    else this.list(c, me, x0, y0, pw, foot, by, bh, u);
    k.button(c, me, 'page_back', TEXT.stats.back, x0 + pw - 200 * u, by, 200 * u, bh, true);
  }

  /** The title over the page, in the pause screen's colours. */
  private heading(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number): void {
    c.font = `${size}px ${DISPLAY}`;
    c.textAlign = 'left';
    for (const [dx, dy, color] of [[-3, 2, CYAN], [3, -2, PINK], [0, 0, '#ffffff']] as const) {
      c.fillStyle = color;
      c.fillText(text, x + dx, y + dy);
    }
  }

  private list(c: CanvasRenderingContext2D, me: Slot, x0: number, y0: number, pw: number, foot: number, by: number, bh: number, u: number): void {
    const k = this.k;
    const page = me.page;
    const t = TEXT.players;
    this.heading(c, t.title, x0, y0 + 48 * u, 48 * u);
    const all = playersOf(me);
    k.text(c, t.now(all.length), x0 + pw, y0 + 44 * u, `800 ${18 * u}px ${MONO}`, GOLD, 'right', false);

    const top = y0 + TOP * u;
    // a row is a button: never lower than a finger's 44 px
    const rowH = Math.max(ROW * u, k.touch ? 50 : 0);
    page.rows = Math.max(1, Math.floor((foot - top) / rowH));
    const first = Math.min(page.first, Math.max(0, all.length - 1));
    const book = me.g.achievements;
    const f = me.focus();
    all.slice(first, first + page.rows).forEach((o, i) => {
      const y = top + i * rowH;
      const rh = rowH - 6 * u;
      const m = me.input.mouse;
      const hover = m.x >= x0 && m.x <= x0 + pw && m.y >= y && m.y <= y + rh;
      c.fillStyle = o === me ? 'rgba(40,224,255,0.10)' : hover ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.05)';
      c.fillRect(x0, y, pw, rh);
      me.ui.buttons.push({ id: `${PLAYER_CHOICE}${o.id}`, rect: { x: x0, y, w: pw, h: rh } });
      const nameW = pw * 0.42;
      c.font = `700 ${17 * u}px ${UI}`;
      const name = fit(c, o.name || t.you, nameW);
      k.text(c, name, x0 + 14 * u, y + 22 * u, c.font, '#ffffff', 'left', false);
      if (o === me) k.text(c, t.you, x0 + 22 * u + c.measureText(name).width, y + 22 * u, `800 ${11 * u}px ${MONO}`, CYAN, 'left', false);
      const title = titleName(book, o.title);
      c.font = `${title ? 'italic 600' : '400'} ${12 * u}px ${UI}`;
      k.text(c, fit(c, title || t.noTitle, nameW), x0 + 14 * u, y + 40 * u, c.font, title ? GOLD : 'rgba(255,255,255,0.4)', 'left', false);
      // where they are now, and how far from here
      const at = o.focus();
      const hood = districts().at(at.x, at.y)?.short ?? '';
      const far = o === me ? '' : t.far(Math.hypot(at.x - f.x, at.y - f.y) / M);
      c.font = `${13 * u}px ${UI}`;
      k.text(c, fit(c, [hood, far].filter((s) => s).join('  ·  '), pw * 0.32), x0 + pw * 0.46, y + 31 * u, c.font, 'rgba(255,255,255,0.7)', 'left', false);
      k.text(c, t.earned(o.profile.read().earned), x0 + pw - 14 * u, y + 31 * u, `800 ${15 * u}px ${MONO}`, GOLD, 'right', false);
    });

    const pages = Math.max(1, Math.ceil(all.length / page.rows));
    if (pages > 1) {
      const at = Math.floor(first / page.rows) + 1;
      k.button(c, me, 'page_prev', TEXT.achievements.prev, x0, by, 64 * u, bh, false);
      k.text(c, TEXT.achievements.page(at, pages), x0 + 110 * u, by + bh / 2 + 6 * u, `700 ${15 * u}px ${MONO}`, '#ffffff', 'center', false);
      k.button(c, me, 'page_next', TEXT.achievements.next, x0 + 156 * u, by, 64 * u, bh, false);
    }
  }

  private profile(c: CanvasRenderingContext2D, me: Slot, o: Slot, x0: number, y0: number, pw: number, foot: number, u: number): void {
    const k = this.k;
    const t = TEXT.players;
    const book = me.g.achievements;
    const p = o.profile.read();
    c.font = `${48 * u}px ${DISPLAY}`;
    this.heading(c, fit(c, o.name || t.you, pw * 0.62), x0, y0 + 48 * u, 48 * u);
    k.text(c, TEXT.achievements.of(p.earned, book.list.length), x0 + pw, y0 + 44 * u, `800 ${20 * u}px ${MONO}`, GOLD, 'right', false);
    const title = titleName(book, o.title);
    k.text(c, title || t.noTitle, x0, y0 + 74 * u, `${title ? 'italic 600' : '400'} ${17 * u}px ${UI}`, title ? GOLD : 'rgba(255,255,255,0.45)', 'left', false);

    // the counts, in two columns; the newest earned beside or under them
    const top = y0 + (TOP + 28) * u;
    const wide = pw > 620 * u;
    const colW = wide ? pw * 0.3 : pw / 2 - 10 * u;
    const rows = Math.ceil(PROFILE.length / 2);
    k.text(c, t.counts, x0, top, `800 ${12 * u}px ${MONO}`, AMBER, 'left', false);
    PROFILE.forEach((row, i) => {
      const cx = x0 + (i < rows ? 0 : colW + 20 * u),
        cy = top + (24 + (i % rows) * LINE) * u;
      k.text(c, row.label, cx, cy, `${13 * u}px ${UI}`, 'rgba(255,255,255,0.72)', 'left', false);
      k.text(c, shown(row, p.counts[i] ?? 0), cx + colW, cy, `700 ${13 * u}px ${MONO}`, '#ffffff', 'right', false);
    });
    const nx = wide ? x0 + colW * 2 + 50 * u : x0,
      ny = wide ? top : top + (24 + rows * LINE + 16) * u;
    k.text(c, t.newest, nx, ny, `800 ${12 * u}px ${MONO}`, AMBER, 'left', false);
    const names = p.newest.map((id) => book.get(id)?.name).filter((n): n is string => !!n);
    if (!names.length) k.text(c, t.none, nx, ny + 24 * u, `${13 * u}px ${UI}`, 'rgba(255,255,255,0.45)', 'left', false);
    c.font = `600 ${13 * u}px ${UI}`;
    names.forEach((n, i) => {
      const ly = ny + (24 + i * LINE) * u;
      if (ly > foot) return;
      k.text(c, `★ ${fit(c, n, x0 + pw - nx - 20 * u)}`, nx, ly, c.font, i === 0 ? GOLD : '#ffffff', 'left', false);
    });
  }
}
