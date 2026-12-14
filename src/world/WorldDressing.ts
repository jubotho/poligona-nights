import { bboxOf, clamp, dist, hash32, M, pointInPolygon, Rng } from '../core/math';
import type { Vec2 } from '../core/math';
import { NavGraph } from './NavGraph';
import type { AreaKind, ParsedMap, Road } from './OsmParser';
import type { Contact, Lamp, Tree, WorldMap } from './WorldMap';

/**
 * Street furniture and derived features worked out once when a map loads:
 * bridges between road islands, junctions, crosswalks and stop lines, parking
 * bays, street lamps, trees and street-name labels. Each builder fills the
 * matching collection on the WorldMap.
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
    const cands: { id: number; x: number; y: number; comp: number; hit: NonNullable<ReturnType<NavGraph['nearestEdge']>> }[] = [];
    for (const n of g.nodes) {
      if (n.comp === g.mainComp || !inExtent(w, n.x, n.y)) continue;
      const hit = g.nearestEdge(n.x, n.y, 45 * M, (e) => e.from.comp === g.mainComp);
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
        traffic: false, foot: false, construction: false, unpaved: false, bridge: false, service: 'connector', speed: 6 * M, rank: 3,
        length: dist(c.x, c.y, target.x, target.y), bbox: bboxOf(pts),
      });
    }
  }
}

export function buildJunctions(w: WorldMap): void {
  for (const [id, list] of w.nodeRoads) {
    let ends = 0,
      maxW = 0;
    let p: Vec2 | null = null;
    for (const { road, i } of list) {
      if (!road.drivable || road.rank < 4 || road.construction) continue;
      ends += i === 0 || i === road.pts.length - 1 ? 1 : 2;
      maxW = Math.max(maxW, road.width);
      p = road.pts[i]!;
    }
    if (p && ends >= 3) w.junctions.set(id, { x: p.x, y: p.y, radius: maxW / 2 + 1.6 * M });
  }
}

export function buildCrossings(w: WorldMap, parsed: ParsedMap): void {
  const major = (r: Road): boolean => r.drivable && r.rank >= 4 && !r.construction;
  const locate = (f: { id: number; x: number; y: number }): { road: Road; angle: number; x: number; y: number } | null => {
    for (const { road, i } of w.roadsAtNode(f.id)) {
      if (!major(road)) continue;
      const a = road.pts[Math.max(0, i - 1)]!,
        b = road.pts[Math.min(road.pts.length - 1, i + 1)]!;
      return { road, angle: Math.atan2(b.y - a.y, b.x - a.x), x: f.x, y: f.y };
    }
    const hit = w.nearestRoad(f.x, f.y, 5 * M, major);
    return hit ? { road: hit.road, angle: hit.angle, x: hit.x, y: hit.y } : null;
  };
  for (const c of parsed.crossings) {
    const hit = locate(c);
    if (hit) w.crosswalks.push({ x: hit.x, y: hit.y, angle: hit.angle, width: hit.road.width, depth: 3.4 * M });
  }
  for (const s of parsed.signals) {
    const hit = locate(s);
    if (!hit) continue;
    const r = hit.road;
    if (r.oneway) w.stopLines.push({ x: hit.x, y: hit.y, angle: hit.angle, width: r.width - 0.6 * M, offset: 0 });
    else {
      const half = r.width / 2 - 0.3 * M;
      w.stopLines.push({ x: hit.x, y: hit.y, angle: hit.angle, width: half, offset: half / 2 });
      w.stopLines.push({ x: hit.x, y: hit.y, angle: hit.angle + Math.PI, width: half, offset: half / 2 });
    }
  }
}

export function buildParking(w: WorldMap): void {
  const bayW = 2.6 * M,
    bayL = 5.0 * M,
    aisle = 6.2 * M;
  for (const area of w.areas) {
    if (area.kind !== 'parking' || area.area < 120 || area.area > 40000) continue;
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

export function buildLamps(w: WorldMap): void {
  const spacing = 34 * M;
  for (const r of w.roads) {
    if (!r.drivable || r.rank < 5 || r.construction) continue;
    const rng = new Rng(hash32(r.osmId + 101));
    let next = rng.range(4, 20) * M;
    let acc = 0,
      side = rng.chance(0.5) ? 1 : -1;
    for (let i = 0; i + 1 < r.pts.length; i++) {
      const a = r.pts[i]!,
        b = r.pts[i + 1]!;
      const l = dist(a.x, a.y, b.x, b.y);
      if (l < 1) continue;
      const dx = (b.x - a.x) / l,
        dy = (b.y - a.y) / l;
      while (next <= acc + l) {
        const d = next - acc;
        const s = r.oneway ? 1 : side;
        const off = r.width / 2 + 1.0 * M;
        const x = a.x + dx * d - dy * off * s,
          y = a.y + dy * d + dx * off * s;
        next += spacing;
        side = -side;
        if (!inExtent(w, x, y) || w.isInsideBuilding(x, y)) continue;
        if (w.roadClearance(x, y, 12 * M, (o) => o.drivable && o !== r) < 0.4 * M) continue;
        const lamp: Lamp = { x, y, hx: x + dy * 2.0 * M * s, hy: y - dx * 2.0 * M * s, seed: hash32(w.lamps.length + 5) };
        w.lamps.push(lamp);
        w.lampGrid.insert(lamp, x, y, x, y);
      }
      acc += l;
    }
  }
}

function inExtent(w: WorldMap, x: number, y: number): boolean {
  const e = w.extent;
  return x >= e.minX && x <= e.maxX && y >= e.minY && y <= e.maxY;
}

export function buildTrees(w: WorldMap, osmTrees: Vec2[], canopy?: { x: number; y: number; r: number }[]): void {
  const c: Contact = { nx: 0, ny: 0, depth: 0, building: null };
  const add = (x: number, y: number, rng: Rng, big: number, crown = 0): boolean => {
    if (!inExtent(w, x, y)) return false;
    if (w.circleVsBuildings(x, y, 2.4 * M, c)) return false;
    if (w.roadClearance(x, y, 12 * M) < 1.3 * M) return false;
    const r = crown > 0 ? crown * M : rng.range(2.1, 3.4) * big * M;
    for (const o of w.treeGrid.queryRadius(x, y, r * 1.2)) if (dist(o.x, o.y, x, y) < (o.r + r) * 0.62) return false;
    const tree: Tree = { x, y, r, variant: rng.int(0, 3), height: crown > 0 ? 4.5 + crown * 1.5 + rng.range(0, 2) : rng.range(6, 11) * big };
    w.trees.push(tree);
    w.treeGrid.insert(tree, x - r, y - r, x + r, y + r);
    return true;
  };
  const treeRng = new Rng(4242);
  for (const t of osmTrees) add(t.x, t.y, treeRng, 1);
  if (canopy && canopy.length > 0) {
    // real crowns from the aerial photos: trees stand where they really stand.
    // Only woods still get a scatter, because the photos were taken before the leaves came out.
    for (const t of canopy) add(t.x, t.y, treeRng, 1, clamp(t.r, 1.8, 6.5));
    for (const area of w.areas) {
      if (area.kind !== 'scrub' && area.kind !== 'park') continue;
      const rng = new Rng(hash32(area.id * 13 + 7));
      const want = Math.min(260, Math.max(1, Math.round(area.area / 85)));
      const bb = area.bbox;
      for (let placed = 0, tries = 0; placed < want && tries < want * 6; tries++) {
        const x = rng.range(bb.minX, bb.maxX),
          y = rng.range(bb.minY, bb.maxY);
        if (pointInPolygon(x, y, area.pts) && add(x, y, rng, area.kind === 'scrub' ? 0.8 : 1)) placed++;
      }
    }
    return;
  }
  const density: Partial<Record<AreaKind, number>> = { park: 95, grass: 150, scrub: 60, residential: 520, playground: 260 };
  for (const area of w.areas) {
    const per = density[area.kind];
    if (!per) continue;
    const rng = new Rng(hash32(area.id * 13 + 7));
    const want = Math.min(area.kind === 'residential' ? 70 : 46, Math.max(1, Math.round(area.area / per)));
    const bb = area.bbox;
    for (let placed = 0, tries = 0; placed < want && tries < want * 7; tries++) {
      const x = rng.range(bb.minX, bb.maxX),
        y = rng.range(bb.minY, bb.maxY);
      if (pointInPolygon(x, y, area.pts) && add(x, y, rng, area.kind === 'scrub' ? 0.72 : 1)) placed++;
    }
  }
  // yard trees: panel blocks stand in planted yards. Random spots in a belt 4-22 m off
  // the walls (where a path, road or other block is, add() says no)
  for (const b of w.buildings) {
    if (b.kind !== 'residential' || b.area < 250 || b.canopy) continue;
    const rng = new Rng(hash32(b.osmId * 31 + 5));
    const n = b.pts.length;
    let perimeter = 0;
    for (let i = 0; i < n; i++) perimeter += dist(b.pts[i]!.x, b.pts[i]!.y, b.pts[(i + 1) % n]!.x, b.pts[(i + 1) % n]!.y);
    const tries = Math.round(perimeter / (5 * M));
    for (let k = 0; k < tries; k++) {
      const i = rng.int(0, n - 1);
      const a = b.pts[i]!,
        c = b.pts[(i + 1) % n]!;
      const l = dist(a.x, a.y, c.x, c.y);
      if (l < 4 * M) continue;
      // footprints run clockwise on screen: (dy, -dx) points out of the block
      const nx = (c.y - a.y) / l,
        ny = -(c.x - a.x) / l;
      const d = rng.range(0, l),
        off = rng.range(4, 22) * M;
      add(a.x + ((c.x - a.x) / l) * d + nx * off, a.y + ((c.y - a.y) / l) * d + ny * off, rng, rng.range(0.85, 1.25));
    }
  }
  // trees lining the footpaths through the yards
  for (const r of w.roads) {
    if (!r.foot || r.length < 12 * M) continue;
    const rng = new Rng(hash32(r.osmId + 3301));
    for (let d = rng.range(4, 12) * M; d < r.length; d += rng.range(10, 18) * M) {
      if (!rng.chance(0.45)) continue;
      const p = pointAlong(w, r.pts, d),
        q = pointAlong(w, r.pts, Math.min(r.length, d + 1 * M));
      const l = dist(p.x, p.y, q.x, q.y) || 1;
      const off = (r.width / 2 + rng.range(2.2, 3.5) * M) * (rng.chance(0.5) ? 1 : -1);
      add(p.x - ((q.y - p.y) / l) * off, p.y + ((q.x - p.x) / l) * off, rng, rng.range(0.8, 1.1));
    }
  }
  // street trees behind the pavement of quieter streets
  for (const r of w.roads) {
    if (!r.drivable || r.construction || (r.cls !== 'residential' && r.cls !== 'tertiary' && r.cls !== 'secondary')) continue;
    const rng = new Rng(hash32(r.osmId + 977));
    for (let d = rng.range(6, 20) * M; d < r.length; d += rng.range(15, 27) * M) {
      if (!rng.chance(0.62)) continue;
      let acc = 0;
      for (let i = 0; i + 1 < r.pts.length; i++) {
        const a = r.pts[i]!,
          b = r.pts[i + 1]!;
        const l = dist(a.x, a.y, b.x, b.y);
        if (d <= acc + l && l > 0) {
          const t = (d - acc) / l,
            s = rng.chance(0.5) ? 1 : -1;
          const off = (r.width / 2 + 4.2 * M) * s;
          add(a.x + (b.x - a.x) * t - ((b.y - a.y) / l) * off, a.y + (b.y - a.y) * t + ((b.x - a.x) / l) * off, rng, 0.9);
          break;
        }
        acc += l;
      }
    }
  }
}
/** Position and heading at distance `d` along a polyline. */
function pointAlong(w: WorldMap, pts: readonly Vec2[], d: number): Vec2 {
  let acc = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!,
      b = pts[i + 1]!;
    const l = dist(a.x, a.y, b.x, b.y);
    if (l > 0 && d <= acc + l) {
      const t = clamp((d - acc) / l, 0, 1);
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    acc += l;
  }
  return pts[pts.length - 1]!;
}

/**
 * Street names painted on the tarmac, the way a map labels them: on straight
 * stretches, clear of junctions, never upside down, and not repeated too often.
 */
export function buildStreetLabels(w: WorldMap): void {
  for (const r of w.roads) {
    if (!r.drivable || !r.name || r.rank < 4 || r.construction || r.unpaved || r.bridge) continue;
    const size = clamp(r.width * 0.3, 1.5 * M, 3.2 * M);
    const span = r.name.length * size * 0.62;
    if (r.length < span + 5 * M) continue;
    const count = Math.max(1, Math.round(r.length / (150 * M)));
    for (let k = 0; k < count; k++) {
      const d = (r.length * (k + 0.5)) / count;
      const a = pointAlong(w, r.pts, d - span / 2),
        b = pointAlong(w, r.pts, d + span / 2),
        mid = pointAlong(w, r.pts, d);
      // too bendy to carry straight text
      if (dist(a.x, a.y, b.x, b.y) < span * 0.95) continue;
      if (!w.inBounds(mid.x, mid.y, 4 * M)) continue;
      let clear = true;
      for (const j of w.junctions.values()) {
        if (dist(j.x, j.y, mid.x, mid.y) < span / 2 + j.radius) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;
      if (w.streetLabels.some((o) => o.text === r.name && dist(o.x, o.y, mid.x, mid.y) < 110 * M)) continue;
      let angle = Math.atan2(b.y - a.y, b.x - a.x);
      if (angle > Math.PI / 2) angle -= Math.PI;
      if (angle <= -Math.PI / 2) angle += Math.PI;
      w.streetLabels.push({ x: mid.x, y: mid.y, angle, text: r.name, size });
    }
  }
}
