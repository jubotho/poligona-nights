import type { SaveStats } from '../../core/SaveSystem';
import { VEHICLE_BY_ID } from '../../data/vehicles';
import { STAT_PAGE } from '../../data/stats';
import type { StatRow, StatUnit } from '../../data/stats';
import { TEXT } from '../../data/text';
import type { Slot } from '../../game/Slot';
import { AMBER, CYAN, DISPLAY, MONO, PINK, UI } from './kit';
import type { HudKit } from './kit';

/** Sizes before the HUD's scale (and before shrinking to fit a small screen). */
const LINE = 21;
const HEAD = 30;
const GAP = 14;
const TOP = 84;
const COLUMN = 300;

/** A count as the player reads it. */
export function shownCount(v: number, unit: StatUnit): string {
  const t = TEXT.stats;
  switch (unit) {
    case 'km':
      return `${(v / 1000).toFixed(1)} ${t.km}`;
    case 'm':
      return `${Math.round(v)} ${t.m}`;
    case 'kmh':
      return `${Math.round(v)} ${t.kmh}`;
    case 's':
      return `${v.toFixed(1)} ${t.s}`;
    case 'min': {
      const min = Math.floor(v / 60);
      if (min === 0) return `${Math.round(v)} ${t.s}`;
      return min < 60 ? `${min} ${t.min}` : t.hours(Math.floor(min / 60), min % 60);
    }
    case 'cash':
      return '$' + Math.round(v).toLocaleString('en-US');
    case 'stars':
      return v > 0 ? '★'.repeat(Math.min(5, Math.round(v))) : '0';
    case 'times':
      return String(Math.round(v));
  }
}

/** What a row of the page says for these stats. */
export function shownRow(row: StatRow, stats: SaveStats): string {
  if ('n' in row) return shownCount(stats.n[row.n] ?? 0, row.unit);
  if ('best' in row) return shownCount(stats.best[row.best] ?? 0, row.unit);
  if ('seen' in row) {
    const n = stats.seen[row.seen]?.length ?? 0;
    return row.of ? `${n} / ${row.of}` : String(n);
  }
  let top = '';
  let most = 0;
  for (const k in stats.n) {
    if (k.startsWith(row.most) && stats.n[k] > most) {
      most = stats.n[k];
      top = k.slice(row.most.length);
    }
  }
  return VEHICLE_BY_ID[top]?.name ?? TEXT.stats.none;
}

/** The stats page over the pause screen (pause → СТАТИСТИКА): `STAT_PAGE`'s groups in columns, shrunk to fit. */
export class StatsPage {
  constructor(private readonly k: HudKit) {}

  draw(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const k = this.k;
    c.fillStyle = 'rgba(6,5,16,0.88)';
    c.fillRect(0, 0, w, h);
    const left = 20 + k.inset.l;
    const right = w - 20 - k.inset.r;
    const cols = Math.max(1, Math.min(3, Math.floor((right - left) / (COLUMN * k.u))));
    const heights = STAT_PAGE.map((g) => HEAD + g.rows.length * LINE + GAP);
    const placed = columns(heights, cols);
    const tallest = Math.max(...placed.map((col) => col.reduce((sum, i) => sum + heights[i], 0)));
    // the title, the columns and the button, on a screen of any height
    const u = Math.min(k.u, (h - 20 - k.inset.t - k.inset.b) / (TOP + tallest + 70));
    const colW = Math.min(COLUMN * 1.2 * u, (right - left) / cols);
    const x0 = (left + right) / 2 - (colW * cols) / 2;
    const y0 = 10 + k.inset.t;

    c.font = `${52 * u}px ${DISPLAY}`;
    c.textAlign = 'left';
    for (const [dx, dy, color] of [[-3, 2, CYAN], [3, -2, PINK], [0, 0, '#ffffff']] as const) {
      c.fillStyle = color;
      c.fillText(TEXT.stats.title, x0 + dx, y0 + 52 * u + dy);
    }

    let bottom = 0;
    placed.forEach((col, ci) => {
      const x = x0 + ci * colW;
      let y = y0 + TOP * u;
      for (const gi of col) {
        const group = STAT_PAGE[gi];
        k.text(c, group.title, x, y + 12 * u, `800 ${12 * u}px ${MONO}`, AMBER, 'left', false);
        y += HEAD * u;
        for (const row of group.rows) {
          k.text(c, row.label, x, y, `${13 * u}px ${UI}`, 'rgba(255,255,255,0.72)', 'left', false);
          k.text(c, shownRow(row, me.stats), x + colW - 18 * u, y, `700 ${13 * u}px ${MONO}`, '#ffffff', 'right', false);
          y += LINE * u;
        }
        y += GAP * u;
      }
      bottom = Math.max(bottom, y);
    });
    const bh = 46 * u;
    k.button(c, me, 'stats_back', TEXT.stats.back, x0, Math.min(bottom, h - bh - 10 - k.inset.b), 200 * u, bh, true);
  }
}

/** The groups (by their heights) in `n` columns in their order, each about as tall as the others. */
function columns(heights: number[], n: number): number[][] {
  const total = heights.reduce((a, b) => a + b, 0);
  const out: number[][] = [[]];
  let sum = 0;
  heights.forEach((hgt, i) => {
    const left = n - out.length;
    if (out[out.length - 1].length && left > 0 && sum + hgt / 2 > (total * out.length) / n) out.push([]);
    out[out.length - 1].push(i);
    sum += hgt;
  });
  return out;
}
