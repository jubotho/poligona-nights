import { M, hashStr } from '../core/math';
import type { Vec2 } from '../core/math';
import { SIGHT_KINDS, SIGHT_PHOTO, SIGHT_REACH } from '../data/sights';
import type { SightAbout, SightDef, SightKind } from '../data/sights';
import { districts } from './Districts';
import { project } from './GeoProjection';
import type { Road } from './OsmParser';

/** A sight in world pixels. */
export interface Sight {
  id: string;
  kind: SightKind;
  name: string;
  /** The neighbourhood it is in ('' none: past them all, or a region or a river, which cross many). */
  district: string;
  /** Where it is: its point, else the middle of its outline. */
  x: number;
  y: number;
  points: Vec2[];
  lines: Vec2[][];
  rings: Vec2[][];
  /** How near counts (px); of a kind found by a photo, how far from the camera. */
  reach: number;
  /** A monument's kind as mapped; what it tells when photographed (`SightDef`). */
  type: string;
  text: string;
  from: string;
  inscription: string;
  about: SightAbout | null;
}

/** A sight found by a photo, as a page draws its column: [id, kind, x, y] (world px). */
export type SightMarkTold = [string, SightKind, number, number];

/** What a player's page is told (`WorldTold.sights`): how many there are, by kind and in each neighbourhood. */
export interface SightsTold {
  kinds: Partial<Record<SightKind, number>>;
  /** By neighbourhood id: [its sights, its named streets]. */
  districts: Record<string, [number, number]>;
  /** The sights by name, [id, name], of each kind (a park, a monument… may have an achievement of its own). */
  named: Partial<Record<SightKind, [string, string][]>>;
  /** Where each sight of a kind found by a photo stands (`SIGHT_PHOTO`), of every such kind. */
  marks?: SightMarkTold[];
}

/** The side of a cell of the lookup grid. */
const CELL = 250 * M;
/** Streets are counted for a neighbourhood every this far along them. */
const STREET_STEP = 30 * M;

/** How a street is kept as come to (`stats.seen.street`): its name in its neighbourhood (names repeat across Sofia), short. */
export const streetKey = (name: string, district: string): string => hashStr(`${name}|${district}`).toString(36);

const cellKey = (cx: number, cy: number): number => (cx + 50_000) * 100_000 + (cy + 50_000);

function inRing(r: Vec2[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i]!,
      b = r[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Squared distance from (x, y) to the segment a–b. */
function segment2(x: number, y: number, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len)) : 0;
  const px = a.x + dx * t - x,
    py = a.y + dy * t - y;
  return px * px + py * py;
}

function nearLine(pts: Vec2[], x: number, y: number, r2: number, closed: boolean): boolean {
  for (let i = 1; i < pts.length; i++) if (segment2(x, y, pts[i - 1]!, pts[i]!) <= r2) return true;
  return closed && pts.length > 2 && segment2(x, y, pts[pts.length - 1]!, pts[0]!) <= r2;
}

/**
 * The things of Sofia a player can come to (`src/data/sights.ts`: monuments, parks, lakes,
 * rivers, metro and railway stations, squares, peaks, viewpoints, the districts), on a grid,
 * so finding the ones a player is at looks only near them; and what each neighbourhood holds
 * to be found (its sights, its named streets). One for the world (`g.sights`). Only what steps
 * the world loads the sights (`load`); a player's page is told the counts (`told`).
 */
export class Sights {
  readonly byId = new Map<string, Sight>();
  private readonly grid = new Map<number, Sight[]>();
  private kinds: Partial<Record<SightKind, number>> = {};
  /** Each neighbourhood's sights, and how many named streets it has. */
  private readonly inDistrict = new Map<string, string[]>();
  private readonly streets = new Map<string, number>();
  /** The neighbourhood of each street, by the key a player keeps it as (`streetKey`). */
  private readonly streetDistrict = new Map<string, string>();
  private told: SightsTold | null = null;
  private readonly out: Sight[] = [];
  /** Counts each load (what is built from the sights is built again: `AchievementBook`). */
  rev = 0;

  /** The sights, and the named streets of `roads` (the whole map's) by neighbourhood. */
  load(defs: readonly SightDef[], roads: readonly Road[]): void {
    this.rev++;
    this.markList = null;
    const ds = districts();
    for (const d of defs) {
      const rings = (d.rings ?? []).map((r) => r.map(([lat, lon]) => project(lat, lon)));
      const lines = (d.lines ?? []).map((l) => l.map(([lat, lon]) => project(lat, lon)));
      const points = [d.at, ...(d.doors ?? [])].filter((p) => !!p).map(([lat, lon]) => project(lat, lon));
      const all = [...points, ...rings.flat(), ...lines.flat()];
      if (!all.length) continue;
      const mid = points[0] ?? { x: all.reduce((s, p) => s + p.x, 0) / all.length, y: all.reduce((s, p) => s + p.y, 0) / all.length };
      const sight: Sight = {
        id: d.id, kind: d.kind, name: d.name, x: mid.x, y: mid.y, points, lines, rings, reach: (SIGHT_PHOTO[d.kind]?.reach ?? SIGHT_REACH[d.kind]) * M,
        type: d.type ?? '', text: d.text ?? '', from: d.from ?? '', inscription: d.inscription ?? '', about: d.about ?? null,
        district: d.kind === 'region' || d.kind === 'river' ? '' : (ds.at(mid.x, mid.y)?.id ?? ''),
      };
      this.byId.set(sight.id, sight);
      this.kinds[sight.kind] = (this.kinds[sight.kind] ?? 0) + 1;
      if (sight.district) {
        let list = this.inDistrict.get(sight.district);
        if (!list) this.inDistrict.set(sight.district, (list = []));
        list.push(sight.id);
      }
      // on the cells within reach of it: of an outline all it spans (inside counts), of a river only along it
      const cells = new Set<number>();
      const cover = (pts: Vec2[]): void => {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const p of pts) {
          minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
        }
        for (let cx = Math.floor((minX - sight.reach) / CELL); cx <= Math.floor((maxX + sight.reach) / CELL); cx++)
          for (let cy = Math.floor((minY - sight.reach) / CELL); cy <= Math.floor((maxY + sight.reach) / CELL); cy++) cells.add(cellKey(cx, cy));
      };
      for (const p of points) cover([p]);
      for (const r of rings) cover(r);
      for (const l of lines) for (let i = 1; i < l.length; i++) cover([l[i - 1]!, l[i]!]);
      for (const k of cells) {
        let cell = this.grid.get(k);
        if (!cell) this.grid.set(k, (cell = []));
        cell.push(sight);
      }
    }
    // each neighbourhood's named streets, as a player along them keeps them (`streetKey`)
    const keys = new Map<string, Set<string>>();
    for (const r of roads) {
      if (!r.name || r.foot) continue;
      let gone = STREET_STEP;
      for (let i = 0; i < r.pts.length; i++) {
        const p = r.pts[i]!;
        if (i > 0) gone += Math.hypot(p.x - r.pts[i - 1]!.x, p.y - r.pts[i - 1]!.y);
        if (gone < STREET_STEP && i < r.pts.length - 1) continue;
        gone = 0;
        const d = ds.at(p.x, p.y);
        if (!d) continue;
        let set = keys.get(d.id);
        if (!set) keys.set(d.id, (set = new Set()));
        set.add(streetKey(r.name, d.id));
      }
    }
    for (const [d, set] of keys) {
      this.streets.set(d, set.size);
      for (const k of set) this.streetDistrict.set(k, d);
    }
  }

  /** As a player's page is told them: counts only. */
  static fromTold(told: SightsTold): Sights {
    const s = new Sights();
    s.told = told;
    s.kinds = told.kinds;
    s.rev = 1;
    return s;
  }

  /** Where the sights found by a photo stand (a page: as it was told). */
  marks(): readonly SightMarkTold[] {
    if (this.told) return this.told.marks ?? [];
    if (!this.markList) {
      this.markList = [];
      for (const s of this.byId.values()) if (SIGHT_PHOTO[s.kind]) this.markList.push([s.id, s.kind, Math.round(s.x), Math.round(s.y)]);
    }
    return this.markList;
  }

  private markList: SightMarkTold[] | null = null;

  /** The sights of a kind, [id, name], by name. */
  named(kind: SightKind): readonly [string, string][] {
    if (this.told) return this.told.named[kind] ?? [];
    return [...this.byId.values()]
      .filter((s) => s.kind === kind)
      .map((s): [string, string] => [s.id, s.name])
      .sort((a, b) => a[1].localeCompare(b[1], 'bg') || (a[0] < b[0] ? -1 : 1));
  }

  /** The sights a body on the ground at (x, y) has come to (the same array each call: read it at once). */
  at(x: number, y: number): readonly Sight[] {
    const out = this.out;
    out.length = 0;
    const cell = this.grid.get(cellKey(Math.floor(x / CELL), Math.floor(y / CELL)));
    if (!cell) return out;
    for (const s of cell) {
      const r2 = s.reach * s.reach;
      let hit = false;
      for (const p of s.points) if ((p.x - x) ** 2 + (p.y - y) ** 2 <= r2) hit = true;
      for (const l of s.lines) if (!hit && nearLine(l, x, y, r2, false)) hit = true;
      for (const r of s.rings) if (!hit && (inRing(r, x, y) || (r2 > 0 && nearLine(r, x, y, r2, true)))) hit = true;
      if (hit) out.push(s);
    }
    return out;
  }

  /** Whether it holds the sights themselves (what steps the world), not only how many (a page). */
  get full(): boolean {
    return this.rev > 0 && !this.told;
  }

  /** The neighbourhood a street kept as `key` is in ('' none known). */
  streetIn(key: string): string {
    return this.streetDistrict.get(key) ?? '';
  }

  /** How many sights of a kind there are. */
  count(kind: SightKind): number {
    return this.kinds[kind] ?? 0;
  }

  /** The ids of a neighbourhood's sights (empty on a page, which holds none). */
  of(district: string): readonly string[] {
    return this.inDistrict.get(district) ?? [];
  }

  /** How many sights a neighbourhood has. */
  sightsIn(district: string): number {
    return this.told ? (this.told.districts[district]?.[0] ?? 0) : this.of(district).length;
  }

  /** How many named streets a neighbourhood has. */
  streetsIn(district: string): number {
    return this.told ? (this.told.districts[district]?.[1] ?? 0) : (this.streets.get(district) ?? 0);
  }

  /** What a player's page is told. */
  tell(): SightsTold {
    if (this.told) return this.told;
    const out: SightsTold = { kinds: {}, districts: {}, named: {}, marks: [...this.marks()] };
    for (const k of SIGHT_KINDS) if (this.kinds[k]) out.kinds[k] = this.kinds[k];
    for (const k of SIGHT_KINDS) if (this.kinds[k]) out.named[k] = [...this.named(k)];
    for (const d of new Set([...this.inDistrict.keys(), ...this.streets.keys()])) out.districts[d] = [this.sightsIn(d), this.streetsIn(d)];
    return out;
  }
}
