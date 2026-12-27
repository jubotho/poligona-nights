import { DISTRICT_AREA, inDistrict, inHomeArea, project } from './GeoProjection';
import { bboxOf, clamp, hashStr, M } from '../core/math';
import type { Vec2 } from '../core/math';
import type { NavEdge } from './NavGraph';
import type { AnchorSpec, ResolvedAnchor, WorldMap } from './WorldMap';
import { OPEN_SPOT } from '../data/world';
import { AIRPORTS } from '../data/airports';

/** A point this near a road's centre line (world px) is on it. */
const ON_LINE = 0.05;

/**
 * Turns anchors — places described by what they are (a landmark, a street, a
 * junction, a point near another anchor) — into positions on this map, snapped to
 * the carriageway, the pavement, a kerbside parking place or a yard. Results are
 * cached: an anchor always resolves to the same spot.
 */
export class Anchors {
  private cache = new Map<string, ResolvedAnchor>();

  constructor(private readonly w: WorldMap) {}

  /** Forgets what was resolved: the map changed (a streamed map's cells came or went). */
  forget(): void {
    this.cache.clear();
  }

  /** `keep`: remember it (an anchor of the story); a spot only being tried is not kept. */
  resolve(spec: AnchorSpec, keep = true): ResolvedAnchor {
    const key = JSON.stringify(spec);
    const cached = this.cache.get(key);
    if (cached) return cached;
    const raw = this.locate(spec);
    let res: ResolvedAnchor;
    if (!raw) {
      res = spec.fallback ? this.resolve(spec.fallback) : this.snap({ x: 0, y: 0 }, spec.snap ?? 'road', '');
    } else {
      res = this.snap(this.w.clampToBounds(raw.p, 10 * M), spec.snap ?? 'road', raw.label);
      // a place that says which way it faces (an airport's spot), put there as it is
      if (raw.angle !== undefined && (spec.snap ?? 'road') === 'none') res = { ...res, angle: raw.angle };
    }
    if (spec.label) res = { ...res, label: spec.label };
    if (keep) this.cache.set(key, res);
    return res;
  }

  /** Raw position of an anchor before snapping; null when its named place is not on this map. */
  locate(spec: AnchorSpec): { p: Vec2; label: string; angle?: number } | null {
    switch (spec.kind) {
      case 'airport': {
        const spot = AIRPORTS.find((a) => a.id === spec.airport)?.spots[spec.spot];
        if (!spot) return null;
        const p = project(spot.at[0], spot.at[1]);
        if (!this.w.inBounds(p.x, p.y)) return null;
        // degrees clockwise from north, as the world's angle (x east, y south)
        const h = (spot.heading * Math.PI) / 180;
        return { p, label: spot.label, angle: Math.atan2(-Math.cos(h), Math.sin(h)) };
      }
      case 'landmark': {
        const lm = this.w.findLandmark(spec.name, spec.street, spec.id);
        return lm ? { p: { x: lm.x, y: lm.y }, label: lm.name } : null;
      }
      case 'road': {
        const q = spec.name.toLowerCase();
        const pts: Vec2[] = [];
        let label = '';
        for (const r of this.w.roads) {
          if (!r.drivable || !r.name.toLowerCase().includes(q)) continue;
          label = r.name;
          for (let i = 0; i + 1 < r.pts.length; i++) {
            const m = { x: (r.pts[i]!.x + r.pts[i + 1]!.x) / 2, y: (r.pts[i]!.y + r.pts[i + 1]!.y) / 2 };
            if (this.w.inBounds(m.x, m.y, 12 * M)) pts.push(m);
          }
        }
        if (pts.length === 0) return null;
        // a street that runs on past the home district is meant where it crosses it; one that
        // does not, where it is in the story's district (a city has other streets of its name)
        const inHome = pts.filter((m) => inHomeArea(m.x, m.y));
        const near = inHome.length > 1 ? inHome : pts.filter((m) => inDistrict(m.x, m.y));
        if (near.length > 1) pts.splice(0, pts.length, ...near);
        const bb = bboxOf(pts);
        const alongX = bb.maxX - bb.minX >= bb.maxY - bb.minY;
        pts.sort((a, b) => (alongX ? a.x - b.x : a.y - b.y));
        return { p: pts[Math.round(clamp(spec.t ?? 0.5, 0, 1) * (pts.length - 1))]!, label };
      }
      case 'junction': {
        const qa = spec.a.toLowerCase(),
          qb = spec.b.toLowerCase();
        const ids = new Map<number, Vec2>();
        for (const r of this.w.roads) {
          if (r.drivable && r.name.toLowerCase().includes(qa)) r.nodeIds.forEach((id, i) => ids.set(id, r.pts[i]!));
        }
        let best: Vec2 | null = null,
          label = '';
        for (const r of this.w.roads) {
          if (!r.drivable || !r.name.toLowerCase().includes(qb)) continue;
          for (const id of r.nodeIds) {
            const p = ids.get(id);
            if (p && this.w.inBounds(p.x, p.y) && (!best || Math.hypot(p.x, p.y) < Math.hypot(best.x, best.y))) {
              best = p;
              label = r.name;
            }
          }
        }
        return best ? { p: best, label } : null;
      }
      case 'rel': {
        // measured in the story's district when this map holds it (a wider map does not move them)
        const d = DISTRICT_AREA;
        const b = this.w.inBounds(d.minX, d.minY) && this.w.inBounds(d.maxX, d.maxY) ? d : this.w.bounds;
        return { p: { x: b.minX + (b.maxX - b.minX) * spec.u, y: b.minY + (b.maxY - b.minY) * spec.v }, label: '' };
      }
      case 'near': {
        const base = this.resolve(spec.of);
        // deterministic bearing when none is given, so the place is stable between sessions
        const bearing = spec.bearing !== undefined ? (spec.bearing * Math.PI) / 180 : ((hashStr(JSON.stringify(spec.of)) % 360) * Math.PI) / 180;
        return { p: { x: base.x + Math.sin(bearing) * spec.dist * M, y: base.y - Math.cos(bearing) * spec.dist * M }, label: base.label };
      }
    }
  }

  /** Somewhere to stand and be seen: off the carriageway, out of walls, tree crowns, bushes and lawns. */
  private open(x: number, y: number): boolean {
    const w = this.w;
    if (w.isInsideBuilding(x, y) || w.roadClearance(x, y, 10 * M, (r) => r.drivable) <= 0.3 * M) return false;
    if (OPEN_SPOT.avoid.includes(w.groundAt(x, y))) return false;
    return !w.nearCrown(x, y, OPEN_SPOT.crown * M);
  }

  snap(p: Vec2, mode: NonNullable<AnchorSpec['snap']>, label: string): ResolvedAnchor {
    const name = (x: number, y: number): string => label || this.w.streetNameAt(x, y) || 'Poligona';
    if (mode === 'none') {
      const q = this.w.pushOutOfBuildings(p.x, p.y, 1.2 * M);
      return { x: q.x, y: q.y, angle: 0, label: name(q.x, q.y) };
    }
    const inPlay = (e: NavEdge): boolean => this.w.inBounds((e.from.x + e.to.x) / 2, (e.from.y + e.to.y) / 2, 6 * M);
    let hit =
      mode === 'yard'
        ? this.w.nav.nearestEdge(p.x, p.y, 260 * M, (e) => inPlay(e) && e.road.cls === 'service' && e.from.core && e.to.core)
        : null;
    if (!hit && mode === 'lane') hit = this.w.nav.nearestEdge(p.x, p.y, 200 * M, (e) => inPlay(e) && e.from.core && e.to.core);
    if (!hit) {
      hit = this.w.nav.nearestEdge(p.x, p.y, 2000 * M, (e) =>
        inPlay(e) && e.from.core && e.to.core && (mode === 'yard' || (e.road.cls !== 'trunk' && e.road.cls !== 'link' && e.road.cls !== 'track')));
    }
    if (!hit) hit = this.w.nav.nearestEdge(p.x, p.y, 4000 * M);
    if (!hit) return { x: p.x, y: p.y, angle: 0, label: name(p.x, p.y) };
    const e = hit.edge;
    const angle = Math.atan2(e.dirY, e.dirX);
    const rx = -e.dirY,
      ry = e.dirX;
    if (mode === 'open') {
      // on the pavement as `curb`, but out in the open: along the street, off the kerb,
      // the nearest spot to the asked one clear of tree crowns, bushes and lawns
      const side = (p.x - hit.x) * rx + (p.y - hit.y) * ry >= -ON_LINE ? 1 : -1;
      const o = OPEN_SPOT;
      for (let k = 0; k <= o.along / o.steps; k++) {
        for (const sign of k ? [1, -1] : [1]) {
          const along = sign * k * o.steps * M;
          for (const s of [side, -side]) {
            for (const out of o.out) {
              const off = e.road.width / 2 + out * M;
              const cx = hit.x + e.dirX * along + rx * off * s,
                cy = hit.y + e.dirY * along + ry * off * s;
              if (this.open(cx, cy)) return { x: cx, y: cy, angle: Math.atan2(-ry * s, -rx * s), label: name(cx, cy) };
            }
          }
        }
      }
    }
    if (mode === 'curb' || mode === 'open') {
      // stand on the pavement, on the side the requested point is on (a point on the road's
      // own line, as a street's middle is, takes the right-hand side: never left to rounding)
      const side = (p.x - hit.x) * rx + (p.y - hit.y) * ry >= -ON_LINE ? 1 : -1;
      for (const s of [side, -side]) {
        const off = e.road.width / 2 + 1.5 * M;
        const cx = hit.x + rx * off * s,
          cy = hit.y + ry * off * s;
        if (!this.w.isInsideBuilding(cx, cy) && this.w.roadClearance(cx, cy, 10 * M, (r) => r.drivable) > 0.3 * M) {
          return { x: cx, y: cy, angle: Math.atan2(-ry * s, -rx * s), label: name(cx, cy) };
        }
      }
    }
    if (mode === 'park') {
      // pulled off the tarmac the way people park on streets without marked bays: on the side
      // the requested point is on, facing the way traffic on that side drives
      const side = (p.x - hit.x) * rx + (p.y - hit.y) * ry >= -ON_LINE ? 1 : -1;
      for (const s of [side, -side]) {
        const off = e.road.width / 2 + 1.25 * M;
        const cx = hit.x + rx * off * s,
          cy = hit.y + ry * off * s;
        // both ends of the car clear of walls and of every other carriageway
        const clear = [-2.3 * M, 0, 2.3 * M].every((along) => {
          const x = cx + e.dirX * along,
            y = cy + e.dirY * along;
          return !this.w.circleVsBuildings(x, y, 1.3 * M, { nx: 0, ny: 0, depth: 0, building: null }) && this.w.roadClearance(x, y, 10 * M, (r) => r.drivable) > 0.95 * M;
        });
        if (clear) return { x: cx, y: cy, angle: s > 0 ? angle : angle + Math.PI, label: name(cx, cy) };
      }
    }
    // on the carriageway: right-hand lane for two-way streets (and for a lane anchor, of a one-way carriageway too)
    const off =
      mode === 'lane' && e.road.oneway ? Math.max(0, e.road.width / 2 - e.road.laneWidth * 0.5) : e.road.oneway || e.road.cls === 'service' ? 0 : e.road.laneWidth * 0.5;
    return { x: hit.x + rx * off, y: hit.y + ry * off, angle, label: name(hit.x, hit.y) };
  }
}
