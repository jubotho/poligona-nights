import { bboxOf, dist, M, polylineLength, signedArea } from '../core/math';
import type { AABB, Vec2 } from '../core/math';
import { project } from './GeoProjection';
import type { Road } from './OsmParser';
import { SpatialHashGrid } from './SpatialHashGrid';

/** Geometry helpers for the OSM parser: clipping, ring clean-up and turning over/underpasses into junctions. */

export const CLIP_MARGIN = 150 * M;
let syntheticNode = -1_000_000;
/** A fresh id for a node that is not in OSM (clip points, inserted junctions). */
export function newNodeId(): number {
  return syntheticNode--;
}

/** Liang–Barsky clip of a polyline against a rectangle; splits where it leaves. */
export function clipPolyline(pts: Vec2[], ids: number[], r: AABB): { pts: Vec2[]; ids: number[] }[] {
  const out: { pts: Vec2[]; ids: number[] }[] = [];
  let cur: { pts: Vec2[]; ids: number[] } | null = null;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!,
      b = pts[i + 1]!;
    const dx = b.x - a.x,
      dy = b.y - a.y;
    let t0 = 0,
      t1 = 1,
      ok = true;
    const edges: [number, number][] = [
      [-dx, a.x - r.minX],
      [dx, r.maxX - a.x],
      [-dy, a.y - r.minY],
      [dy, r.maxY - a.y],
    ];
    for (const [p, q] of edges) {
      if (p === 0) {
        if (q < 0) ok = false;
      } else {
        const t = q / p;
        if (p < 0) {
          if (t > t1) ok = false;
          else if (t > t0) t0 = t;
        } else {
          if (t < t0) ok = false;
          else if (t < t1) t1 = t;
        }
      }
      if (!ok) break;
    }
    if (!ok) {
      cur = null;
      continue;
    }
    if (!cur || t0 > 0) {
      cur = { pts: [], ids: [] };
      out.push(cur);
      if (t0 > 0) {
        cur.pts.push({ x: a.x + dx * t0, y: a.y + dy * t0 });
        cur.ids.push(newNodeId());
      } else {
        cur.pts.push(a);
        cur.ids.push(ids[i]!);
      }
    }
    if (t1 < 1) {
      cur.pts.push({ x: a.x + dx * t1, y: a.y + dy * t1 });
      cur.ids.push(newNodeId());
      cur = null;
    } else {
      cur.pts.push(b);
      cur.ids.push(ids[i + 1]!);
    }
  }
  return out.filter((p) => p.pts.length >= 2);
}

/** A closed OSM ring projected to world px: near-duplicate points dropped, wound counter-clockwise. */
export function cleanRing(geometry: { lat: number; lon: number }[]): Vec2[] {
  const pts: Vec2[] = [];
  for (const g of geometry) {
    const p = project(g.lat, g.lon);
    const last = pts[pts.length - 1];
    if (!last || dist(last.x, last.y, p.x, p.y) > 0.75) pts.push(p);
  }
  if (pts.length > 1) {
    const a = pts[0]!,
      b = pts[pts.length - 1]!;
    if (dist(a.x, a.y, b.x, b.y) < 0.75) pts.pop();
  }
  if (pts.length >= 3 && signedArea(pts) < 0) pts.reverse();
  return pts;
}

export const isClosed = (g: { lat: number; lon: number }[]): boolean =>
  g.length >= 4 && Math.abs(g[0]!.lat - g[g.length - 1]!.lat) < 1e-7 && Math.abs(g[0]!.lon - g[g.length - 1]!.lon) < 1e-7;

/**
 * OSM models overpasses and underpasses as ways that cross without sharing a node. A
 * bridge's deck is a level of its own (`Road.level`), and streets of two levels pass over
 * each other. The rest of the world is one level (a tunnel too), so there every such
 * crossing becomes a real junction: a shared node is inserted into both roads. Returns
 * the number of junctions added.
 */
export function linkCrossings(roads: Road[]): number {
  interface Insert { i: number; t: number; id: number; p: Vec2 }
  const inserts = new Map<Road, Insert[]>();
  const push = (r: Road, ins: Insert): void => {
    let list = inserts.get(r);
    if (!list) inserts.set(r, (list = []));
    list.push(ins);
  };
  const drivable = roads.filter((r) => r.drivable);
  const END = 1.0 * M;
  let added = 0;
  // every pair of roads whose boxes meet, each once, in the roads' own order: found through
  // a grid, since trying every road against every other is hours of work on a city
  const grid = new SpatialHashGrid<number>(200 * M);
  drivable.forEach((r, i) => grid.insert(i, r.bbox.minX, r.bbox.minY, r.bbox.maxX, r.bbox.maxY));
  const near: number[] = [];
  for (let a = 0; a < drivable.length; a++) {
    const ra = drivable[a]!;
    near.length = 0;
    grid.query(ra.bbox.minX, ra.bbox.minY, ra.bbox.maxX, ra.bbox.maxY, near);
    near.sort((x, y) => x - y);
    for (const b of near) {
      if (b <= a) continue;
      const rb = drivable[b]!;
      if (ra.level !== rb.level) continue;
      if (ra.bbox.minX > rb.bbox.maxX || ra.bbox.maxX < rb.bbox.minX || ra.bbox.minY > rb.bbox.maxY || ra.bbox.maxY < rb.bbox.minY) continue;
      for (let i = 0; i + 1 < ra.pts.length; i++) {
        const p0 = ra.pts[i]!,
          p1 = ra.pts[i + 1]!;
        for (let j = 0; j + 1 < rb.pts.length; j++) {
          const ia = ra.nodeIds[i],
            ib = ra.nodeIds[i + 1],
            ja = rb.nodeIds[j],
            jb = rb.nodeIds[j + 1];
          if (ia === ja || ia === jb || ib === ja || ib === jb) continue;
          const q0 = rb.pts[j]!,
            q1 = rb.pts[j + 1]!;
          const rx = p1.x - p0.x,
            ry = p1.y - p0.y,
            sx = q1.x - q0.x,
            sy = q1.y - q0.y;
          const den = rx * sy - ry * sx;
          if (Math.abs(den) < 1e-9) continue;
          const t = ((q0.x - p0.x) * sy - (q0.y - p0.y) * sx) / den;
          const u = ((q0.x - p0.x) * ry - (q0.y - p0.y) * rx) / den;
          if (t < 0 || t > 1 || u < 0 || u > 1) continue;
          const la = Math.hypot(rx, ry),
            lb = Math.hypot(sx, sy);
          const nearA = t * la < END ? ia : (1 - t) * la < END ? ib : undefined;
          const nearB = u * lb < END ? ja : (1 - u) * lb < END ? jb : undefined;
          if (nearA !== undefined && nearB !== undefined) continue; // two existing nodes on top of each other
          const p = { x: p0.x + rx * t, y: p0.y + ry * t };
          if (nearA !== undefined) push(rb, { i: j, t: u, id: nearA, p: t * la < END ? p0 : p1 });
          else if (nearB !== undefined) push(ra, { i, t, id: nearB, p: u * lb < END ? q0 : q1 });
          else {
            const id = newNodeId();
            push(ra, { i, t, id, p });
            push(rb, { i: j, t: u, id, p });
          }
          added++;
        }
      }
    }
  }
  for (const [road, list] of inserts) {
    list.sort((x, y) => y.i - x.i || y.t - x.t);
    for (const ins of list) {
      road.pts.splice(ins.i + 1, 0, ins.p);
      road.nodeIds.splice(ins.i + 1, 0, ins.id);
    }
    road.length = polylineLength(road.pts);
    road.bbox = bboxOf(road.pts);
  }
  return added;
}
