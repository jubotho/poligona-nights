import { M, clamp01, dist, lerp, offsetPolyline } from '../core/math';
import type { Vec2 } from '../core/math';
import type { Road } from '../world/OsmParser';
import type { WorldMap } from '../world/WorldMap';

/** Lane paint of one road as plain polylines, shared by the 2D and the 3D renderer. */
export interface RoadPaint {
  /** Continuous centre lines. */
  solid: Vec2[][];
  /** Dashed lane dividers. */
  dashed: Vec2[][];
  /** Thin lines along the carriageway edge of bigger roads. */
  edge: Vec2[][];
}

/** Cut the part of a polyline between distances d0..d1 measured along it. */
export function slicePolyline(pts: readonly Vec2[], d0: number, d1: number): Vec2[] {
  const out: Vec2[] = [];
  let acc = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!,
      b = pts[i + 1]!;
    const l = dist(a.x, a.y, b.x, b.y);
    if (l <= 0) continue;
    const s = acc,
      e = acc + l;
    if (e >= d0 && s <= d1) {
      const t0 = clamp01((d0 - s) / l),
        t1 = clamp01((d1 - s) / l);
      if (out.length === 0) out.push({ x: lerp(a.x, b.x, t0), y: lerp(a.y, b.y, t0) });
      out.push({ x: lerp(a.x, b.x, t1), y: lerp(a.y, b.y, t1) });
    }
    acc = e;
  }
  return out;
}

/**
 * Which lines a road gets: paint stops short of junctions, one-way streets only
 * have lane dividers, wide roads get a double centre line and edge lines.
 */
export function roadPaint(world: WorldMap, r: Road): RoadPaint {
  const out: RoadPaint = { solid: [], dashed: [], edge: [] };
  if (!r.drivable || r.construction || r.unpaved || r.rank < 4) return out;

  const cuts: [number, number][] = [];
  let acc = 0;
  for (let i = 0; i < r.pts.length; i++) {
    if (i > 0) acc += dist(r.pts[i - 1]!.x, r.pts[i - 1]!.y, r.pts[i]!.x, r.pts[i]!.y);
    const j = world.junctions.get(r.nodeIds[i]!);
    if (j) cuts.push([acc - j.radius, acc + j.radius]);
  }
  const spans: [number, number][] = [];
  let from = 0;
  for (const [a, b] of cuts) {
    if (a > from) spans.push([from, a]);
    from = Math.max(from, b);
  }
  if (from < r.length) spans.push([from, r.length]);

  const lw = r.laneWidth;
  for (const [d0, d1] of spans) {
    if (d1 - d0 < 4 * M) continue;
    const seg = slicePolyline(r.pts, d0, d1);
    if (seg.length < 2) continue;
    const add = (target: Vec2[][], off: number): void => {
      target.push(off === 0 ? seg : offsetPolyline(seg, off));
    };
    if (r.cls === 'link') {
      add(out.edge, r.width / 2 - 0.4 * M);
      add(out.edge, -(r.width / 2 - 0.4 * M));
      continue;
    }
    if (r.oneway) {
      for (let k = 1; k < r.lanes; k++) add(out.dashed, (k - r.lanes / 2) * lw);
    } else {
      const per = Math.max(1, Math.floor(r.lanes / 2));
      const centre = (r.lanes - per * 2) * 0.5 * lw;
      if (centre > 0) {
        add(out.solid, centre);
        add(out.solid, -centre);
      } else if (r.lanes >= 4) {
        add(out.solid, 0.16 * M);
        add(out.solid, -0.16 * M);
      } else if (r.rank >= 6) {
        add(out.solid, 0);
      } else {
        add(out.dashed, 0);
      }
      for (let k = 1; k < per; k++) {
        add(out.dashed, centre + k * lw);
        add(out.dashed, -(centre + k * lw));
      }
    }
    if (r.rank >= 6) {
      add(out.edge, r.width / 2 - 0.4 * M);
      add(out.edge, -(r.width / 2 - 0.4 * M));
    }
  }
  return out;
}
