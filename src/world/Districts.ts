import { M } from '../core/math';
import { DISTRICTS, DISTRICT_PREFIXES } from '../data/districts';
import type { DistrictDef } from '../data/districts';
import { project } from './GeoProjection';

/** A neighbourhood in world pixels. */
export interface District {
  id: string;
  /** As mapped: `ж.к. Младост 1`. */
  name: string;
  /** Without the word before it: `Младост 1`. */
  short: string;
  /** Its size in square metres: the smallest of those that hold a spot wins. */
  area: number;
  rings: { x: number; y: number }[][];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** The side of a cell of the lookup grid. */
const CELL = 500 * M;

function inRing(r: { x: number; y: number }[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i]!,
      b = r[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function ringArea(r: { x: number; y: number }[]): number {
  let s = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j]!.x + r[i]!.x) * (r[j]!.y - r[i]!.y);
  return Math.abs(s / 2) / (M * M);
}

/**
 * Which real neighbourhood a spot is in (world/Districts reads `src/data/districts.ts`):
 * the HUD names it, jobs say it. Read-only and the same for every game, so it is built
 * once for the process.
 */
export class Districts {
  readonly list: District[];
  private readonly grid = new Map<string, District[]>();

  constructor(defs: DistrictDef[] = DISTRICTS) {
    this.list = defs.map((d) => {
      const rings = d.rings.map((r) => r.map(([lat, lon]) => project(lat, lon)));
      const pts = rings.flat();
      const short = DISTRICT_PREFIXES.reduce((n, p) => (n.startsWith(p) ? n.slice(p.length) : n), d.name);
      return {
        id: d.id, name: d.name, short, rings,
        area: rings.reduce((s, r) => s + ringArea(r), 0),
        minX: Math.min(...pts.map((p) => p.x)), minY: Math.min(...pts.map((p) => p.y)),
        maxX: Math.max(...pts.map((p) => p.x)), maxY: Math.max(...pts.map((p) => p.y)),
      };
    });
    // smallest first: the first that holds a spot is where you are
    this.list.sort((a, b) => a.area - b.area);
    for (const d of this.list) {
      for (let cx = Math.floor(d.minX / CELL); cx <= Math.floor(d.maxX / CELL); cx++) {
        for (let cy = Math.floor(d.minY / CELL); cy <= Math.floor(d.maxY / CELL); cy++) {
          const k = `${cx},${cy}`;
          let list = this.grid.get(k);
          if (!list) this.grid.set(k, (list = []));
          list.push(d);
        }
      }
    }
  }

  /** The neighbourhood (x, y) is in, or null outside every one mapped. */
  at(x: number, y: number): District | null {
    const list = this.grid.get(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`);
    if (!list) return null;
    for (const d of list) {
      if (x < d.minX || x > d.maxX || y < d.minY || y > d.maxY) continue;
      // inside an odd number of its rings (an outer ring, not the hole in it)
      let n = 0;
      for (const r of d.rings) if (inRing(r, x, y)) n++;
      if (n % 2) return d;
    }
    return null;
  }

  /** The one of this name (`Младост 1` or `ж.к. Младост 1`), if mapped. */
  named(name: string): District | null {
    return this.list.find((d) => d.name === name || d.short === name) ?? null;
  }
}

/** Built once: the same borders for every game in the process, never changed (not game state). */
const BUILT: { all?: Districts } = {};
/** The neighbourhoods, built the first time they are asked for. */
export function districts(): Districts {
  return (BUILT.all ??= new Districts());
}
