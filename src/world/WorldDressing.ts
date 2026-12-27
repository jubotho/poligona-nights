import { bboxOf, dist, hash32, M, pointInPolygon, Rng } from '../core/math';
import type { AABB, Vec2 } from '../core/math';
import { NavGraph } from './NavGraph';
import type { Road } from './OsmParser';
import type { WorldMap } from './WorldMap';

/**
 * Derived features worked out once when a map loads: bridges between road islands
 * and parking bays. Each builder fills the matching collection on the WorldMap.
 */
/**
 * Parts of the street network only connect outside the baked area, which would leave
 * drivable islands. Bridge each island to the main network with a short service lane
 * wherever a road end comes within a few metres of it and no wall is in the way.
 */
export function stitchRoadIslands(w: WorldMap): void {
  let synthetic = -5_000_000;
  for (let round = 0; round < 6; round++) {
    const g = NavGraph.fromRoads(w.roads, (r) => (r as Road).drivable);
    // only the ground is joined: a road end on a bridge's deck is not near the street under it
    const onDeck = new Set<number>();
    for (const r of w.roads) if (r.drivable && r.level > 0) for (const id of r.nodeIds) onDeck.add(id);
    for (const r of w.roads) if (r.drivable && r.level === 0) for (const id of r.nodeIds) onDeck.delete(id);
    const cands: { id: number; x: number; y: number; comp: number; hit: NonNullable<ReturnType<NavGraph['nearestEdge']>> }[] = [];
    for (const n of g.nodes) {
      if (n.comp === g.mainComp || onDeck.has(n.id) || !inExtent(w, n.x, n.y)) continue;
      const hit = g.nearestEdge(n.x, n.y, 45 * M, (e) => e.from.comp === g.mainComp && e.road.level === 0);
      if (hit && !w.segmentBlocked(n.x, n.y, hit.x, hit.y)) cands.push({ id: n.id, x: n.x, y: n.y, comp: n.comp, hit });
    }
    if (cands.length === 0) return;
    cands.sort((a, b) => a.hit.dist - b.hit.dist);
    const chosen: typeof cands = [];
    for (const c of cands) {
      // a couple of links per island, spread out so one blocked lane does not cut it off
      const sameComp = chosen.filter((o) => o.comp === c.comp);
      if (sameComp.length < 3 && sameComp.every((o) => dist(o.x, o.y, c.x, c.y) > 60 * M)) chosen.push(c);
    }
    for (const c of chosen) {
      const e = c.hit.edge;
      const road = e.road as Road;
      let targetId: number;
      let target: Vec2;
      if (c.hit.t * e.length < 1.5 * M) {
        targetId = e.from.id;
        target = { x: e.from.x, y: e.from.y };
      } else if ((1 - c.hit.t) * e.length < 1.5 * M) {
        targetId = e.to.id;
        target = { x: e.to.x, y: e.to.y };
      } else {
        targetId = synthetic--;
        target = { x: c.hit.x, y: c.hit.y };
        for (let i = 0; i + 1 < road.nodeIds.length; i++) {
          const a = road.nodeIds[i],
            b = road.nodeIds[i + 1];
          if ((a === e.from.id && b === e.to.id) || (a === e.to.id && b === e.from.id)) {
            road.pts.splice(i + 1, 0, target);
            road.nodeIds.splice(i + 1, 0, targetId);
            break;
          }
        }
      }
      const pts = [{ x: c.x, y: c.y }, target];
      w.roads.push({
        id: w.roads.length, osmId: synthetic--, highway: 'service', cls: 'service', name: '', pts,
        nodeIds: [c.id, targetId], oneway: false, lanes: 2, laneWidth: 2.6 * M, width: 5.6 * M, drivable: true,
        traffic: false, foot: false, construction: false, unpaved: false, bridge: false, level: 0, service: 'connector', speed: 6 * M, rank: 3,
        length: dist(c.x, c.y, target.x, target.y), bbox: bboxOf(pts),
      });
    }
  }
}

/** `skip`: car parks whose middle lies in this rectangle get no bays (the aerial photos show the real cars there). */
export function buildParking(w: WorldMap, skip?: AABB): void {
  const bayW = 2.6 * M,
    bayL = 5.0 * M,
    aisle = 6.2 * M;
  for (const area of w.areas) {
    if (area.kind !== 'parking' || area.area < 120 || area.area > 40000) continue;
    const mx = (area.bbox.minX + area.bbox.maxX) / 2,
      my = (area.bbox.minY + area.bbox.maxY) / 2;
    if (skip && mx >= skip.minX && mx <= skip.maxX && my >= skip.minY && my <= skip.maxY) continue;
    const pts = area.pts;
    // align rows with the longest boundary edge
    let ang = 0,
      longest = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]!,
        b = pts[(i + 1) % pts.length]!;
      const l = dist(a.x, a.y, b.x, b.y);
      if (l > longest) {
        longest = l;
        ang = Math.atan2(b.y - a.y, b.x - a.x);
      }
    }
    const c = Math.cos(ang),
      s = Math.sin(ang);
    const local = pts.map((p) => ({ x: p.x * c + p.y * s, y: -p.x * s + p.y * c }));
    const bb = bboxOf(local);
    const rng = new Rng(hash32(area.id + 31));
    let row = 0;
    for (let ly = bb.minY + bayL / 2 + 0.4 * M; ly < bb.maxY - bayL / 2; row++) {
      for (let lx = bb.minX + bayW / 2 + 0.4 * M; lx < bb.maxX - bayW / 2; lx += bayW) {
        const x = lx * c - ly * s,
          y = lx * s + ly * c;
        let ok = true;
        for (const [ox, oy] of [[0, 0], [0, bayL * 0.45], [0, -bayL * 0.45], [bayW * 0.4, 0], [-bayW * 0.4, 0]] as const) {
          const wx = x + ox * c - oy * s,
            wy = y + ox * s + oy * c;
          if (!pointInPolygon(wx, wy, pts) || w.isInsideBuilding(wx, wy)) {
            ok = false;
            break;
          }
        }
        // clear of parking aisles, and well back from real streets so no bumper pokes into a lane
        if (!ok || w.roadClearance(x, y, 12 * M, (r) => !r.foot) < 1.7 * M) continue;
        if (w.roadClearance(x, y, 14 * M, (r) => r.drivable && r.rank >= 4) < 3.4 * M) continue;
        w.parkingSpots.push({ x, y, angle: ang + Math.PI / 2 + (rng.chance(0.5) ? Math.PI : 0), area: area.id, used: false });
      }
      // two rows nose to nose, then a driving aisle
      ly += row % 2 === 0 ? bayL : bayL + aisle;
    }
  }
}

function inExtent(w: WorldMap, x: number, y: number): boolean {
  const e = w.extent;
  return x >= e.minX && x <= e.maxX && y >= e.minY && y <= e.maxY;
}
