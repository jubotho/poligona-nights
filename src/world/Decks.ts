import { M } from '../core/math';
import { DECKS } from '../data/decks';
import type { Road } from './OsmParser';

/**
 * The decks of the bridges, as the simulation knows them. The world is flat, so where a
 * bridge crosses a street both lie at the same spot: what tells them apart is the level
 * each thing is on (`Entity.level`, 0 the ground). A thing comes onto a deck only by
 * crossing one of the deck's open ends inwards (`enter`), stays on it while it is within
 * the deck (`stay`), and is held there by the deck's sides (`wall`), which also keep what
 * is under the deck out of its abutments (`keep` does the first two for a thing each
 * step). At an open end the deck and the road that leads onto it are one surface: the two
 * things either side of that line do meet (`joined`). Nothing here knows a height: how
 * high a deck stands is the view's to measure.
 *
 * Asked for every moving thing every step, so it costs one lookup where no deck is near
 * (`near`), which is nearly everywhere.
 */

/** A piece of a deck's road: from (ax, ay) along the unit (ux, uy) for `len`. */
interface Seg {
  level: number;
  ax: number;
  ay: number;
  ux: number;
  uy: number;
  len: number;
  half: number;
  /** Where the piece is the deck's open end: the level past it; -1: the deck goes on, or is shut. */
  toA: number;
  toB: number;
}

/** A stretch of a deck nothing passes under (its abutment), for what is on the level `to`. */
interface Bar {
  to: number;
  ax: number;
  ay: number;
  ux: number;
  uy: number;
  len: number;
  half: number;
  /** Its end is cut straight across: past it there is no wall (the deck's open end, and where the abutment stops). */
  flatA: boolean;
  flatB: boolean;
}

/** A deck's open end: the line across it at (x, y), (ux, uy) pointing out of the deck, `half` the road's half width. */
interface Mouth {
  x: number;
  y: number;
  ux: number;
  uy: number;
  half: number;
  level: number;
  to: number;
}

/** What of the decks is near a point. */
export interface DeckCell {
  segs: Seg[];
  bars: Bar[];
  mouths: Mouth[];
  /** The open ends within `JOIN`: where two levels are one surface. */
  gates: Mouth[];
}

/** A thing with a level, as `keep` moves it. */
interface Leveled {
  level: number;
  x: number;
  y: number;
  lx: number;
  ly: number;
}

/** Where a wall pushes a circle: along (nx, ny) by `depth`. */
interface Push {
  nx: number;
  ny: number;
  depth: number;
}

const CELL = 32 * M;
/** How far from its middle a thing's body still reaches (the ends of a lorry): its middle's cell must hold the walls it can touch. */
const REACH = 8 * M;
/** How far past a line a thing may be when its crossing is noticed (a step at any speed). */
const STEP = 3 * M;
/** A thing this far off its deck is still on it (it was pushed, and is on its way back). */
const SLACK = 1 * M;
/**
 * This far either side of a deck's open end the deck and the road that leads onto it are
 * one surface: as far as a driver looks ahead, and more than two lorries' lengths.
 */
const JOIN = 30 * M;
/** A thing that has just crossed an open end is this far past the line before its level follows. */
const LATE = 1.5 * M;

const key = (cx: number, cy: number): number => (cx + 32768) * 65536 + (cy + 32768);

export class Decks {
  private readonly cells = new Map<number, DeckCell>();
  /** How many roads are decks: none, and nothing is ever asked. */
  readonly count: number;

  constructor(roads: readonly Road[]) {
    let count = 0;
    for (const r of roads) {
      if (!(r.level > 0) || !r.ends || r.pts.length < 2) continue;
      count++;
      this.add(r);
    }
    this.count = count;
  }

  private cell(cx: number, cy: number): DeckCell {
    const k = key(cx, cy);
    let c = this.cells.get(k);
    if (!c) this.cells.set(k, (c = { segs: [], bars: [], mouths: [], gates: [] }));
    return c;
  }

  private into<T>(item: T, list: (c: DeckCell) => T[], ax: number, ay: number, bx: number, by: number, pad: number): void {
    const x0 = Math.floor((Math.min(ax, bx) - pad) / CELL),
      x1 = Math.floor((Math.max(ax, bx) + pad) / CELL),
      y0 = Math.floor((Math.min(ay, by) - pad) / CELL),
      y1 = Math.floor((Math.max(ay, by) + pad) / CELL);
    for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) list(this.cell(cx, cy)).push(item);
  }

  private add(r: Road): void {
    const half = r.width / 2;
    const out = DECKS.out * M;
    const [first, last] = r.ends!;
    const n = r.pts.length;
    // its pieces, each knowing whether it is an open end
    const pieces: Seg[] = [];
    for (let i = 0; i + 1 < n; i++) {
      const a = r.pts[i]!,
        b = r.pts[i + 1]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 1e-6) continue;
      pieces.push({ level: r.level, ax: a.x, ay: a.y, ux: (b.x - a.x) / len, uy: (b.y - a.y) / len, len, half, toA: -1, toB: -1 });
    }
    if (!pieces.length) return;
    const head = pieces[0]!,
      tail = pieces[pieces.length - 1]!;
    if (first.to !== r.level) head.toA = first.to;
    if (last.to !== r.level) tail.toB = last.to;
    for (const s of pieces) this.into(s, (c) => c.segs, s.ax, s.ay, s.ax + s.ux * s.len, s.ay + s.uy * s.len, half + out + REACH);
    // the lines across its open ends
    const mouth = (s: Seg, atB: boolean, to: number): void => {
      const m: Mouth = {
        x: atB ? s.ax + s.ux * s.len : s.ax, y: atB ? s.ay + s.uy * s.len : s.ay,
        ux: atB ? s.ux : -s.ux, uy: atB ? s.uy : -s.uy, half, level: r.level, to,
      };
      const w = half + out;
      this.into(m, (c) => c.mouths, m.x - m.uy * w, m.y + m.ux * w, m.x + m.uy * w, m.y - m.ux * w, STEP);
      this.into(m, (c) => c.gates, m.x - m.uy * w, m.y + m.ux * w, m.x + m.uy * w, m.y - m.ux * w, JOIN);
    };
    if (head.toA >= 0) mouth(head, false, head.toA);
    if (tail.toB >= 0) mouth(tail, true, tail.toB);
    // and the stretch from each that nothing passes under
    const bar = (fromB: boolean, to: number, shut: number): void => {
      let left = shut * M;
      for (let i = 0; i < pieces.length && left > 0.01 * M; i++) {
        const s = pieces[fromB ? pieces.length - 1 - i : i]!;
        const len = Math.min(left, s.len);
        left -= len;
        // from the deck's end inwards
        const ax = fromB ? s.ax + s.ux * s.len : s.ax,
          ay = fromB ? s.ay + s.uy * s.len : s.ay;
        const b: Bar = { to, ax, ay, ux: fromB ? -s.ux : s.ux, uy: fromB ? -s.uy : s.uy, len, half: half + DECKS.kerb * M, flatA: i === 0, flatB: left <= 0.01 * M };
        this.into(b, (c) => c.bars, ax, ay, ax + b.ux * len, ay + b.uy * len, b.half + REACH);
      }
    };
    if (head.toA >= 0 && head.toA < r.level && first.shut > 0) bar(false, head.toA, first.shut);
    if (tail.toB >= 0 && tail.toB < r.level && last.shut > 0) bar(true, tail.toB, last.shut);
  }

  /** What of the decks is near a point; undefined where none is, which is nearly everywhere. */
  near(x: number, y: number): DeckCell | undefined {
    return this.cells.get(key(Math.floor(x / CELL), Math.floor(y / CELL)));
  }

  /**
   * A thing's level after it moved, from where its level was last looked at to where it is
   * now: off a deck past the deck's end (or where the deck is gone), onto one across an
   * open end, within `margin` of the road's edge. `c`: what of the decks is near it.
   */
  keep(e: Leveled, c: DeckCell | undefined, margin: number): void {
    if (e.level > 0) e.level = this.stay(c, e.level, e.x, e.y);
    if (c) e.level = this.enter(c, e.level, e.lx, e.ly, e.x, e.y, margin);
    e.lx = e.x;
    e.ly = e.y;
  }

  /**
   * Are two things on different levels on one surface all the same? At a deck's open end:
   * the one on the deck up to `JOIN` inside the end, the other up to `JOIN` out on the road
   * that leads to it, both within the deck's width. One under the deck is not: it is inside
   * the end's line, on the lower level. Asked only where levels differ.
   */
  joined(a: { level: number; x: number; y: number }, b: { level: number; x: number; y: number }): boolean {
    const c = this.near(a.x, a.y);
    if (!c) return false;
    for (const m of c.gates) {
      const on = m.level === a.level && m.to === b.level ? a : m.level === b.level && m.to === a.level ? b : null;
      if (!on) continue;
      const off = on === a ? b : a;
      // along the end's way out: the one on the deck inside the line, the other outside it
      const s = (on.x - m.x) * m.ux + (on.y - m.y) * m.uy;
      if (s > LATE || s < -JOIN) continue;
      const t = (off.x - m.x) * m.ux + (off.y - m.y) * m.uy;
      if (t < -LATE || t > JOIN) continue;
      const w = m.half + DECKS.out * M;
      if (Math.abs((on.x - m.x) * m.uy - (on.y - m.y) * m.ux) <= w && Math.abs((off.x - m.x) * m.uy - (off.y - m.y) * m.ux) <= w) return true;
    }
    return false;
  }

  /**
   * The level of a thing on `level` that moved from (px, py) to (x, y): the deck's, where it
   * crossed a deck's open end inwards, within `margin` of the road's edge, coming from the
   * level that end leads to.
   */
  enter(c: DeckCell, level: number, px: number, py: number, x: number, y: number, margin: number): number {
    for (const m of c.mouths) {
      if (m.to !== level) continue;
      const s0 = (px - m.x) * m.ux + (py - m.y) * m.uy;
      if (s0 <= 0) continue;
      const s1 = (x - m.x) * m.ux + (y - m.y) * m.uy;
      if (s1 > 0) continue;
      const t = s0 / (s0 - s1);
      const lx = px + (x - px) * t - m.x,
        ly = py + (y - py) * t - m.y;
      if (Math.abs(lx * m.uy - ly * m.ux) <= m.half + margin) return m.level;
    }
    return level;
  }

  /**
   * The level of a thing on the deck `level` that stands at (x, y): the same while it is
   * within a deck of that level; past a deck's open end, the level that end leads to; 0
   * where no such deck is near (`c` undefined too).
   */
  stay(c: DeckCell | undefined, level: number, x: number, y: number): number {
    if (!c) return 0;
    let left = 0,
      nearest = Infinity;
    for (const s of c.segs) {
      if (s.level !== level) continue;
      const dx = x - s.ax,
        dy = y - s.ay;
      const t = dx * s.ux + dy * s.uy;
      const reach = s.half + DECKS.out * M + SLACK;
      const open = t < 0 ? s.toA : t > s.len ? s.toB : -1;
      if (open >= 0) {
        // past its open end: the nearest such end says where it leads
        const d = t < 0 ? -t : t - s.len;
        if (d < nearest && Math.abs(dx * s.uy - dy * s.ux) <= reach) {
          nearest = d;
          left = open;
        }
        continue;
      }
      const k = t < 0 ? 0 : t > s.len ? s.len : t;
      const ox = dx - s.ux * k,
        oy = dy - s.uy * k;
      if (ox * ox + oy * oy <= reach * reach) return level;
    }
    return left;
  }

  /**
   * Is the circle at (x, y) pushed by a deck's wall? One on a deck (`level` above 0) is
   * held within `margin` of the road's edge by the parapet; one under a deck is kept out
   * of the deck's abutment. Fills `out` with the push.
   */
  wall(c: DeckCell, level: number, x: number, y: number, r: number, margin: number, out: Push): boolean {
    if (level > 0) {
      // the nearest wall of all, and the nearest that is a piece's side (not its rounded end)
      let best = Infinity,
        side = Infinity,
        sx = 0,
        sy = 0,
        free = false;
      for (const s of c.segs) {
        if (s.level !== level) continue;
        const dx = x - s.ax,
          dy = y - s.ay;
        const t = dx * s.ux + dy * s.uy;
        if ((t < 0 ? s.toA : t > s.len ? s.toB : -1) >= 0) {
          // just past an open end, within its width: on its way off the deck, and this piece does not hold it
          if ((t < 0 ? -t : t - s.len) <= REACH && Math.abs(dx * s.uy - dy * s.ux) <= s.half + DECKS.out * M) free = true;
          continue;
        }
        const k = t < 0 ? 0 : t > s.len ? s.len : t;
        const ox = s.ux * k - dx,
          oy = s.uy * k - dy;
        const d = Math.hypot(ox, oy);
        const over = d + r - (s.half + margin);
        // within one piece is within the deck: the pieces overlap where they join
        if (over <= 0) return false;
        if (d <= 1e-6) continue;
        if (over < best) {
          best = over;
          out.nx = ox / d;
          out.ny = oy / d;
          out.depth = over;
        }
        if (k === t && over < side) {
          side = over;
          sx = ox / d;
          sy = oy / d;
        }
      }
      if (free) {
        // off the deck's end nothing holds it but the side of a piece that goes on past that end
        // (a deck in two ways with a street at their joint): never the rounded end of the piece behind it
        if (side === Infinity) return false;
        out.nx = sx;
        out.ny = sy;
        out.depth = side;
        return true;
      }
      if (best < Infinity) return true;
    }
    for (const b of c.bars) {
      if (b.to !== level) continue;
      const dx = x - b.ax,
        dy = y - b.ay;
      const t = dx * b.ux + dy * b.uy;
      if ((t < 0 && b.flatA) || (t > b.len && b.flatB)) continue;
      const k = t < 0 ? 0 : t > b.len ? b.len : t;
      const ox = dx - b.ux * k,
        oy = dy - b.uy * k;
      const d = Math.hypot(ox, oy);
      // a wall with one side: what is already within (it came in by the deck's end) is let be
      if (d < b.half || d >= b.half + r) continue;
      out.nx = ox / d;
      out.ny = oy / d;
      out.depth = b.half + r - d;
      return true;
    }
    return false;
  }

  /** The level of a thing put down at (x, y) beside one that is on `level`: the same where a deck of it is there, else the ground. */
  beside(level: number, x: number, y: number): number {
    return level > 0 && this.stay(this.near(x, y), level, x, y) === level ? level : 0;
  }
}
