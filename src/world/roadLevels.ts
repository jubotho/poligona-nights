import { M, segmentIntersectT } from '../core/math';
import { DECKS } from '../data/decks';
import type { Road } from './OsmParser';
import { SpatialHashGrid } from './SpatialHashGrid';

/**
 * Which roads are the decks of bridges, and where each deck is come onto and left. Worked
 * out once, by the bake, from the whole map: a browser that holds only the cells round its
 * player reads it from the road itself and never needs the road's neighbours.
 */

/** One end of a deck. */
export interface DeckEnd {
  /**
   * The level the way goes on at past this end, where a road of another level meets it
   * here: the end is open, and what crosses it changes level. The deck's own level: shut
   * (the deck goes on as another road of its level, or stops).
   */
  to: number;
  /** Metres of the deck from this end that nothing passes under (`DECKS.abutment`); 0 at a shut end. */
  shut: number;
}

/** A road's level from its OSM tags: a bridge cars drive on is a deck, at its `layer` (1 when it names none). */
export function deckLevel(tags: Record<string, string>, drivable: boolean): number {
  if (!drivable || (tags.bridge !== 'yes' && tags.bridge !== 'viaduct')) return 0;
  const layer = parseInt(tags.layer ?? '', 10);
  return Math.min(DECKS.top, Math.max(1, Number.isFinite(layer) ? layer : 1));
}

/** Gives every deck its two ends (`Road.ends`), once all the roads are known and joined. */
export function setDeckEnds(roads: Road[]): void {
  const decks = roads.filter((r) => r.level > 0 && r.pts.length >= 2);
  if (!decks.length) return;
  // the roads cars drive that meet each end of a deck
  const at = new Map<number, Road[]>();
  for (const r of decks) {
    at.set(r.nodeIds[0]!, []);
    at.set(r.nodeIds[r.nodeIds.length - 1]!, []);
  }
  for (const r of roads) {
    if (!r.drivable) continue;
    for (const id of r.nodeIds) {
      const list = at.get(id);
      if (list && !list.includes(r)) list.push(r);
    }
  }
  // what could pass under a deck: every road and path of a lower level
  const under = new SpatialHashGrid<Road>(60 * M);
  const top = Math.max(...decks.map((r) => r.level));
  for (const r of roads) if (r.level < top) under.insert(r, r.bbox.minX, r.bbox.minY, r.bbox.maxX, r.bbox.maxY);
  const near: Road[] = [];
  for (const r of decks) {
    const end = (last: boolean): DeckEnd => {
      const node = r.nodeIds[last ? r.nodeIds.length - 1 : 0]!;
      const others = at.get(node)!.filter((o) => o !== r && o.level !== r.level);
      if (!others.length) return { to: r.level, shut: 0 };
      const to = Math.min(...others.map((o) => o.level));
      if (to > r.level) return { to, shut: 0 };
      // along the deck from this end, up to the first road that runs under it
      let shut = Math.min(DECKS.abutment, (r.length / M) * DECKS.abutmentShare) * M;
      let s = 0;
      const n = r.pts.length;
      for (let i = 0; i + 1 < n && s < shut; i++) {
        const a = r.pts[last ? n - 1 - i : i]!,
          b = r.pts[last ? n - 2 - i : i + 1]!;
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        near.length = 0;
        under.query(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y), near);
        for (const o of near) {
          if (o.level >= r.level || o.nodeIds.includes(node)) continue;
          for (let j = 0; j + 1 < o.pts.length; j++) {
            const c = o.pts[j]!,
              d = o.pts[j + 1]!;
            const t = segmentIntersectT(a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y);
            if (t < 0) continue;
            // how much of the deck's length the road under it takes: the more, the flatter it crosses
            const ol = Math.hypot(d.x - c.x, d.y - c.y) || 1;
            const sin = Math.abs((b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x)) / ((len || 1) * ol);
            shut = Math.min(shut, s + t * len - o.width / 2 / Math.max(0.3, sin) - DECKS.abutmentGap * M);
          }
        }
        s += len;
      }
      return { to, shut: Math.max(0, Math.round((shut / M) * 10) / 10) };
    };
    r.ends = [end(false), end(true)];
  }
}
