import type { Vec2 } from '../../core/math';
import { M, Rng, TAU, clamp, dist, hash32, pointInPolygon, shade } from '../../core/math';
import { ROOFS, WALLS } from '../../data/buildingLook';
import type { Building, LandArea, Road } from '../../world/OsmParser';
import type { Crosswalk, StopLine, WorldMap } from '../../world/WorldMap';
import { roadPaint, slicePolyline } from '../roadPaint';
import { heightFactor, tracePoly } from './style';
import type { AreaGfx, BuildingGfx, RoadGfx, RoofDetail } from './style';

/**
 * Everything about the static map that can be worked out once: road surfaces and
 * paint, land-use patches, crosswalks, stop lines and building outlines with their
 * roof details. The layers only draw these paths.
 */
export class MapGeometry {
  readonly roads: RoadGfx[] = [];
  readonly buildings: BuildingGfx[] = [];
  readonly areas: AreaGfx[] = [];
  readonly crosswalkPaths = new Map<Crosswalk, Path2D>();
  readonly stopLinePaths = new Map<StopLine, Path2D>();

  constructor(private readonly world: WorldMap) {
    for (const r of world.roads) this.roads[r.id] = this.buildRoad(r);
    for (const a of world.areas) this.areas[a.id] = this.buildArea(a);
    for (const b of world.buildings) this.buildings[b.id] = this.buildBuilding(b);
    for (const c of world.crosswalks) this.crosswalkPaths.set(c, this.buildCrosswalk(c));
    for (const s of world.stopLines) this.stopLinePaths.set(s, this.buildStopLine(s));
  }

  private buildRoad(r: Road): RoadGfx {
    const path = new Path2D();
    tracePoly(path, r.pts, false);
    const g: RoadGfx = { path, solid: null, dashed: null, edge: null, patches: null, manholes: null, order: r.rank * 100000 + (r.bridge ? 50000 : 0) + r.id };
    if (!r.drivable || r.construction || r.unpaved || r.rank < 4) return g;

    const paint = roadPaint(this.world, r);
    const toPath = (lines: Vec2[][]): Path2D | null => {
      if (lines.length === 0) return null;
      const p = new Path2D();
      for (const line of lines) tracePoly(p, line, false);
      return p;
    };
    g.solid = toPath(paint.solid);
    g.dashed = toPath(paint.dashed);
    g.edge = toPath(paint.edge);

    // weathering: tar repairs and manhole covers
    if (r.rank >= 5 && r.length > 20 * M) {
      const rng = new Rng(hash32(r.osmId + 17));
      const patches = new Path2D(),
        manholes = new Path2D();
      let any = false,
        anyHole = false;
      for (let d = rng.range(8, 30) * M; d < r.length - 6 * M; d += rng.range(18, 46) * M) {
        const seg = slicePolyline(r.pts, d, d + 1);
        if (seg.length < 2) continue;
        const a = Math.atan2(seg[1]!.y - seg[0]!.y, seg[1]!.x - seg[0]!.x);
        const off = rng.range(-0.32, 0.32) * r.width;
        const x = seg[0]!.x - Math.sin(a) * off,
          y = seg[0]!.y + Math.cos(a) * off;
        if (rng.chance(0.3)) {
          manholes.moveTo(x + 0.42 * M, y);
          manholes.arc(x, y, 0.42 * M, 0, TAU);
          anyHole = true;
        } else {
          const w = rng.range(1.5, 5) * M,
            h = rng.range(0.9, 2.2) * M;
          const c = Math.cos(a),
            s = Math.sin(a);
          patches.moveTo(x - c * w / 2 + s * h / 2, y - s * w / 2 - c * h / 2);
          patches.lineTo(x + c * w / 2 + s * h / 2, y + s * w / 2 - c * h / 2);
          patches.lineTo(x + c * w / 2 - s * h / 2, y + s * w / 2 + c * h / 2);
          patches.lineTo(x - c * w / 2 - s * h / 2, y - s * w / 2 + c * h / 2);
          patches.closePath();
          any = true;
        }
      }
      if (any) g.patches = patches;
      if (anyHole) g.manholes = manholes;
    }
    return g;
  }

  private buildArea(a: LandArea): AreaGfx {
    const path = new Path2D();
    tracePoly(path, a.pts, true);
    let bays: Path2D | null = null;
    if (a.kind === 'parking') {
      const half = 2.5 * M,
        w = 1.3 * M;
      for (const s of this.world.parkingSpots) {
        if (s.area !== a.id) continue;
        bays ??= new Path2D();
        const c = Math.cos(s.angle),
          sn = Math.sin(s.angle);
        for (const side of [-1, 1]) {
          bays.moveTo(s.x - c * half - sn * w * side, s.y - sn * half + c * w * side);
          bays.lineTo(s.x + c * half - sn * w * side, s.y + sn * half + c * w * side);
        }
      }
    }
    return { path, bays };
  }

  private buildCrosswalk(c: Crosswalk): Path2D {
    const p = new Path2D();
    const cs = Math.cos(c.angle),
      sn = Math.sin(c.angle);
    const stripe = 0.55 * M,
      pitch = 1.1 * M;
    const n = Math.max(2, Math.floor((c.width - 0.6 * M) / pitch));
    const start = (-(n - 1) * pitch) / 2;
    for (let i = 0; i < n; i++) {
      const lat = start + i * pitch;
      // stripe: long side along the road, short side across it
      const corner = (dl: number, dw: number): [number, number] => [c.x + cs * dl - sn * (lat + dw), c.y + sn * dl + cs * (lat + dw)];
      const [x0, y0] = corner(-c.depth / 2, -stripe / 2);
      const [x1, y1] = corner(c.depth / 2, -stripe / 2);
      const [x2, y2] = corner(c.depth / 2, stripe / 2);
      const [x3, y3] = corner(-c.depth / 2, stripe / 2);
      p.moveTo(x0, y0);
      p.lineTo(x1, y1);
      p.lineTo(x2, y2);
      p.lineTo(x3, y3);
      p.closePath();
    }
    return p;
  }

  private buildStopLine(s: StopLine): Path2D {
    const p = new Path2D();
    const cs = Math.cos(s.angle),
      sn = Math.sin(s.angle);
    const back = -3.4 * M,
      t = 0.45 * M;
    const corner = (dl: number, dw: number): [number, number] => [s.x + cs * dl - sn * dw, s.y + sn * dl + cs * dw];
    const [x0, y0] = corner(back, s.offset - s.width / 2);
    const [x1, y1] = corner(back, s.offset + s.width / 2);
    const [x2, y2] = corner(back - t, s.offset + s.width / 2);
    const [x3, y3] = corner(back - t, s.offset - s.width / 2);
    p.moveTo(x0, y0);
    p.lineTo(x1, y1);
    p.lineTo(x2, y2);
    p.lineTo(x3, y3);
    p.closePath();
    return p;
  }

  private buildBuilding(b: Building): BuildingGfx {
    const rng = new Rng(b.seed);
    const path = new Path2D();
    tracePoly(path, b.pts, true);
    const n = b.pts.length;
    const normals = new Float32Array(n * 2);
    let axis = 0,
      longest = 0;
    for (let i = 0; i < n; i++) {
      const a = b.pts[i]!,
        c = b.pts[(i + 1) % n]!;
      const ex = c.x - a.x,
        ey = c.y - a.y;
      const l = Math.hypot(ex, ey) || 1;
      // polygons are clockwise on screen, so (ey, -ex) points outward
      normals[i * 2] = ey / l;
      normals[i * 2 + 1] = -ex / l;
      if (l > longest) {
        longest = l;
        axis = Math.atan2(ey, ex);
      }
    }
    const generated = rng.pick(WALLS[b.kind]);
    const wall = b.wallColor ?? generated;
    const pitched = b.kind === 'house' || (b.kind === 'civic' && rng.chance(0.5));
    let roof = rng.pick(ROOFS[b.kind]);
    let tex: BuildingGfx['tex'] = 'roofNoise';
    if (pitched) {
      roof = rng.pick(ROOFS.house);
      tex = 'roofTile';
    } else if (b.kind === 'industrial' || (b.kind === 'generic' && b.area > 1500 && rng.chance(0.45))) {
      tex = 'roofMetal';
      if (b.kind !== 'industrial') roof = rng.pick(ROOFS.industrial);
    }
    const g: BuildingGfx = {
      path, hf: heightFactor(b.height), wall, roof, rim: shade(roof, 0.28), tex, axis, normals,
      wallColors: [], details: [], label: '', labelSize: 0,
      glass: b.kind === 'office' ? 'rgba(18,40,66,0.62)' : 'rgba(22,30,46,0.5)', pitched,
    };
    if (!b.canopy && !pitched) g.details = this.roofDetails(b, rng);
    if (b.name && b.area > 700 && !b.canopy) {
      g.label = b.name.toUpperCase();
      g.labelSize = clamp((Math.sqrt(b.area) * M) / Math.max(4, g.label.length) * 1.05, 13, 64);
    } else if ((b.label || b.houseNumber) && b.area > 90 && !b.canopy) {
      // block / house number, the way residents know the building
      g.label = (b.label || b.houseNumber).toUpperCase();
      g.labelSize = clamp((Math.sqrt(b.area) * M) / Math.max(4, g.label.length) * 0.8, 12, 44);
    }
    return g;
  }

  private roofDetails(b: Building, rng: Rng): RoofDetail[] {
    const out: RoofDetail[] = [];
    const want = Math.round(clamp(b.area / 130, 1, 36));
    const bb = b.bbox;
    const kinds: RoofDetail['kind'][] =
      b.kind === 'retail' ? ['hvac', 'hvac', 'skylight', 'skylight', 'vent']
        : b.kind === 'office' ? ['hvac', 'hvac', 'vent', 'stair', 'solar']
          : b.kind === 'industrial' ? ['vent', 'vent', 'hvac', 'skylight']
            : b.kind === 'residential' ? ['stair', 'vent', 'vent', 'tank', 'hvac']
              : ['vent', 'hvac', 'stair'];
    if (b.kind === 'office' && b.levels >= 16 && b.area > 500) {
      out.push({ kind: 'helipad', x: b.center.x, y: b.center.y, w: 5.5 * M, h: 5.5 * M, rot: 0 });
    }
    const fits = (x: number, y: number, r: number): boolean => {
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU;
        if (!pointInPolygon(x + Math.cos(a) * r, y + Math.sin(a) * r, b.pts)) return false;
      }
      for (const o of out) if (dist(o.x, o.y, x, y) < r + Math.max(o.w, o.h) * 0.7) return false;
      return true;
    };
    const axis = this.axisOf(b);
    for (let tries = 0; out.length < want && tries < want * 9; tries++) {
      const kind = rng.pick(kinds);
      const size = kind === 'hvac' ? [rng.range(1.6, 2.8), rng.range(1.4, 2.2)]
        : kind === 'skylight' ? [rng.range(2.2, 4.4), rng.range(1.2, 2)]
          : kind === 'vent' ? [0.9, 0.9]
            : kind === 'stair' ? [rng.range(2.6, 3.6), rng.range(2.2, 3)]
              : kind === 'tank' ? [1.9, 1.9]
                : [rng.range(3, 5.5), rng.range(2, 3.2)];
      const w = size[0]! * M,
        h = size[1]! * M;
      const x = rng.range(bb.minX, bb.maxX),
        y = rng.range(bb.minY, bb.maxY);
      if (fits(x, y, Math.max(w, h) * 0.75 + 0.7 * M)) out.push({ kind, x, y, w, h, rot: axis });
    }
    return out;
  }

  private axisOf(b: Building): number {
    let axis = 0,
      longest = 0;
    for (let i = 0; i < b.pts.length; i++) {
      const a = b.pts[i]!,
        c = b.pts[(i + 1) % b.pts.length]!;
      const l = dist(a.x, a.y, c.x, c.y);
      if (l > longest) {
        longest = l;
        axis = Math.atan2(c.y - a.y, c.x - a.x);
      }
    }
    return axis;
  }
}
