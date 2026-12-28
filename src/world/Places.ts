import { M } from '../core/math';
import { NearPicker } from '../core/NearPicker';
import { PLACE_KINDS } from '../data/placeKinds';
import { TEXT } from '../data/text';
import type { Landmark } from './OsmParser';
import { landmarkRef, openAt } from './placeFacts';
import type { PlaceFact, PlaceFacts, WeekTime } from './placeFacts';
import { isLost } from './OpenSpots';
import type { AnchorSpec, WorldMap } from './WorldMap';

/** A spot a job names: an anchor, where it resolves on this map and how the player reads it. */
export interface Place {
  spec: AnchorSpec;
  label: string;
  x: number;
  y: number;
  /** What the places store knows of it (hours, photo…), when the game has a store. */
  fact?: PlaceFact;
  /** A mapped place's kind (OSM's: `pharmacy`, `playground`…) and its bare name, as the player reads it. */
  kind?: string;
  name?: string;
}

/** Most candidates looked at for one pick: the first good one wins. */
const TRIES = 48;

/**
 * The mapped places of the district by kind (bus stops, pharmacies, blocks…), to pick
 * one near a point: jobs made up on the street name real places. A place counts only
 * where it can be reached: on the map, out of walls and by a road of the core network.
 */
export class Places {
  private pickers: Map<string, NearPicker<Landmark>> | null = null;
  private found: Landmark[] = [];
  /**
   * What the places store knows of the map's places: set by the game server, which
   * holds the store (server/placeFacts.ts); null knows only the map.
   */
  facts: PlaceFacts | null = null;

  /** One for a world (`g.places`), for all its players: it is the whole map's places, sorted out once. */
  constructor(private readonly w: WorldMap) {}

  /**
   * Sorts the map's places out by kind, in one pass over them all. Done the first time a
   * place is asked for; a city's worth takes a moment, so the game server does it before
   * anyone plays.
   */
  warm(): void {
    if (this.pickers) return;
    const byKind = new Map<string, Landmark[]>();
    for (const l of this.w.landmarks) {
      if (!l.name || !this.w.inBounds(l.x, l.y)) continue;
      let list = byKind.get(l.kind);
      if (!list) byKind.set(l.kind, (list = []));
      list.push(l);
    }
    this.pickers = new Map();
    for (const [kind, all] of byKind) this.pickers.set(kind, new NearPicker(all, (l) => l, 100 * M));
  }

  private picker(kind: string): NearPicker<Landmark> {
    this.warm();
    let p = this.pickers!.get(kind);
    if (!p) this.pickers!.set(kind, (p = new NearPicker<Landmark>([], (l) => l, 100 * M)));
    return p;
  }

  /** How the player reads a mapped place: `спирка „Дружба“`, or its name alone. */
  static label(name: string, kind: string): string {
    const word = PLACE_KINDS[kind]?.word;
    if (!word || /["„“«»]/.test(name) || name.toLowerCase().includes(word)) return name;
    return TEXT.placeName(word, name);
  }

  /** Where an anchor stands, if the player can get there (null when not). */
  private reach(spec: AnchorSpec): Place | null {
    const w = this.w;
    const a = w.resolveAnchor(spec, false);
    if (!w.inBounds(a.x, a.y) || w.isInsideBuilding(a.x, a.y) || !w.nav.nearestCore(a.x, a.y, 60 * M) || isLost(w, spec, a)) return null;
    return { spec, label: a.label, x: a.x, y: a.y };
  }

  /**
   * A mapped place of one of `kinds`, `min`–`max` metres from (x, y), whose name is not
   * in `skip`; random among those, from `rnd`. Null when there is none.
   */
  near(
    kinds: string[], x: number, y: number, min: number, max: number, rnd: () => number,
    opts: { snap?: AnchorSpec['snap']; skip?: Set<string>; ok?: (p: Place) => boolean; open?: WeekTime; names?: string[]; cuisine?: string[] } = {},
  ): Place | null {
    const found = this.found;
    found.length = 0;
    for (const k of kinds) this.picker(k).within(x, y, max * M, found);
    const facts = this.facts;
    const factOf = (lm: Landmark): PlaceFact | undefined => facts?.get(landmarkRef(lm)) ?? undefined;
    if (opts.names || opts.cuisine) {
      // only those of a name (a chain), or that cook it
      const names = opts.names?.map((n) => n.toLowerCase()) ?? [];
      const keep = found.filter((lm) => {
        const f = factOf(lm);
        const cooks = opts.cuisine && f?.cuisine?.some((c) => opts.cuisine!.includes(c));
        const called = [lm.name, f?.name, f?.brand].some((n) => n && names.some((w) => n.toLowerCase().includes(w)));
        return cooks || called;
      });
      found.length = 0;
      found.push(...keep);
    }
    // shuffled from the seed: every candidate as likely, the same ones for the same seed
    for (let i = found.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [found[i], found[j]] = [found[j]!, found[i]!];
    }
    let list: Landmark[] = found;
    const open = opts.open;
    if (open && facts) {
      // open then by its hours first, then those whose hours nobody knows; never one shut then
      const sure: Landmark[] = [],
        maybe: Landmark[] = [];
      for (const lm of found) {
        const d = Math.hypot(lm.x - x, lm.y - y) / M;
        if (d < min || d > max) continue;
        const o = openAt(factOf(lm), open);
        if (o === 'open') sure.push(lm);
        else if (o === 'unknown') maybe.push(lm);
      }
      list = sure.concat(maybe);
    }
    let tries = 0;
    for (const lm of list) {
      const d = Math.hypot(lm.x - x, lm.y - y) / M;
      if (d < min || d > max) continue;
      const fact = factOf(lm);
      const label = Places.label(fact?.name || lm.name, lm.kind);
      if (opts.skip?.has(label)) continue;
      if (++tries > TRIES) break;
      const p = this.reach({ kind: 'landmark', name: lm.name, id: lm.id, snap: opts.snap ?? 'open', label });
      if (!p) continue;
      // snapping moves it: still in the span from where it stands
      const ds = Math.hypot(p.x - x, p.y - y) / M;
      if (ds < min * 0.8 || ds > max * 1.2 || (opts.ok && !opts.ok(p))) continue;
      const named = { ...p, kind: lm.kind, name: fact?.name || lm.name };
      return fact ? { ...named, fact } : named;
    }
    return null;
  }

  /**
   * The mapped place of one of `kinds` nearest to (x, y) as the crow flies, no further than
   * `max` metres, that the player can get to; null when there is none. It looks a little
   * further each time, so what it costs goes with how near the place is, not with the map.
   */
  nearest(kinds: string[], x: number, y: number, max: number, snap: AnchorSpec['snap'] = 'open'): Place | null {
    const found = this.found;
    let tries = 0;
    // metres already looked through
    let done = -1;
    for (let r = Math.min(max, 500); ; r = Math.min(max, r * 2)) {
      found.length = 0;
      for (const k of kinds) this.picker(k).within(x, y, r * M, found);
      // the cells hold some from past `r` too: those wait for a wider look, where nearer ones may turn up
      const ring = found
        .map((lm) => ({ lm, d: Math.hypot(lm.x - x, lm.y - y) / M }))
        .filter((c) => c.d > done && c.d <= r)
        .sort((a, b) => a.d - b.d || a.lm.id - b.lm.id);
      for (const { lm } of ring) {
        if (++tries > TRIES) return null;
        const fact = this.facts?.get(landmarkRef(lm)) ?? undefined;
        const label = Places.label(fact?.name || lm.name, lm.kind);
        const p = this.reach({ kind: 'landmark', name: lm.name, id: lm.id, snap, label });
        if (!p) continue;
        const named = { ...p, kind: lm.kind, name: fact?.name || lm.name };
        return fact ? { ...named, fact } : named;
      }
      if (r >= max) return null;
      done = r;
    }
  }

  /**
   * A spot on the pavement `min`–`max` metres from (x, y), when no place of the kinds
   * stands there: anchored to, and named after, the nearest place of one of `kinds`
   * (or else a block), so it is still a real place the player can find.
   */
  beside(kinds: string[], x: number, y: number, min: number, max: number, rnd: () => number, ok?: (p: Place) => boolean): Place | null {
    const found = this.found;
    for (let i = 0; i < 8; i++) {
      const ang = rnd() * Math.PI * 2,
        r = (min + (max - min) * rnd()) * M;
      const px = x + Math.cos(ang) * r,
        py = y + Math.sin(ang) * r;
      for (const group of [kinds, ['block']]) {
        found.length = 0;
        for (const k of group) this.picker(k).within(px, py, 300 * M, found);
        let best: Landmark | null = null,
          bestD = 300 * M;
        for (const lm of found) {
          const d = Math.hypot(lm.x - px, lm.y - py);
          if (d < bestD) {
            bestD = d;
            best = lm;
          }
        }
        if (!best) continue;
        const label = Places.label(best.name, best.kind);
        // from that place to the spot: a bearing clockwise from north, in metres
        const bearing = Math.round(((Math.atan2(px - best.x, -(py - best.y)) * 180) / Math.PI + 360) % 360);
        const of: AnchorSpec = { kind: 'landmark', name: best.name, id: best.id, snap: 'none' };
        const p = this.reach({ kind: 'near', of, dist: Math.round(bestD / M), bearing, snap: 'open', label });
        const d = p && Math.hypot(p.x - x, p.y - y) / M;
        if (p && d! >= min * 0.8 && d! <= max * 1.2 && (!ok || ok(p))) return p;
        break;
      }
    }
    return null;
  }

  /** A spot `min`–`max` metres round `base` that the player can walk to (a lost thing's). */
  around(base: Place, min: number, max: number, rnd: () => number, snap: AnchorSpec['snap'] = 'open'): Place | null {
    for (let i = 0; i < 8; i++) {
      const spec: AnchorSpec = { kind: 'near', of: base.spec, dist: Math.round(min + (max - min) * rnd()), bearing: Math.round(rnd() * 360), snap, label: base.label };
      const p = this.reach(spec);
      if (!p) continue;
      const d = Math.hypot(p.x - base.x, p.y - base.y) / M;
      if (d >= min * 0.5 && d <= max * 1.5) return p;
    }
    return null;
  }
}
