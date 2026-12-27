import { closestT, dist } from '../core/math';
import type { Vec2 } from '../core/math';
import { SpatialHashGrid } from './SpatialHashGrid';

/** The subset of a road the graph needs; `Road` from OsmParser satisfies it. */
export interface NavRoad {
  id: number;
  name: string;
  pts: Vec2[];
  nodeIds: number[];
  oneway: boolean;
  lanes: number;
  laneWidth: number;
  width: number;
  speed: number;
  traffic: boolean;
  cls: string;
  /** 0 on the ground, 1 and up on the deck of a bridge (`Road.level`). */
  level: number;
}

export interface NavNode {
  id: number;
  idx: number;
  x: number;
  y: number;
  /** Outgoing edges. */
  edges: NavEdge[];
  /** Weakly-connected component id. */
  comp: number;
  /** Outside the playable rectangle: ambient traffic enters / leaves here. */
  exit: boolean;
  /**
   * Part of the mutually reachable heart of the network: you can drive from any
   * core node to any other. One-way stubs that only lead in or out are not core.
   */
  core: boolean;
}

export interface NavEdge {
  idx: number;
  from: NavNode;
  to: NavNode;
  road: NavRoad;
  length: number;
  dirX: number;
  dirY: number;
  /** Lanes available in this direction of travel. */
  lanes: number;
  /** Ambient traffic may drive this edge (pruned for dead ends). */
  traffic: boolean;
}

/** A search for a way through the graph that can be carried on a little at a time (`NavGraph.search`). */
export interface PathSearch {
  /** Visits up to `budget` more junctions; true once the search is over. */
  step(budget: number): boolean;
  /** Gives the search up. */
  cancel(): void;
  done: boolean;
  /** The way found, both ends included; null while it is looked for, and when there is none within reach. */
  path: NavNode[] | null;
  /** Junctions visited so far. */
  expanded: number;
}

export interface EdgeHit {
  edge: NavEdge;
  t: number;
  x: number;
  y: number;
  dist: number;
}

/** Lanes per direction + the sideways offset of the lane centre (right of travel). */
export function lanesPerDirection(road: NavRoad): number {
  return road.oneway ? Math.max(1, road.lanes) : Math.max(1, Math.floor(road.lanes / 2));
}
export function laneOffset(edge: NavEdge, lane: number): number {
  const road = edge.road;
  const n = edge.lanes;
  const l = Math.min(Math.max(0, lane), n - 1);
  if (road.oneway) return ((n - 1) / 2 - l) * road.laneWidth;
  if (road.lanes < 2) return Math.min(road.width * 0.22, road.laneWidth * 0.4);
  const centre = road.lanes - 2 * n; // odd lane counts leave a centre turn lane
  return (centre * 0.5 + n - 0.5 - l) * road.laneWidth;
}

class MinHeap {
  private items: number[] = [];
  private prio: number[] = [];
  get size(): number {
    return this.items.length;
  }
  clear(): void {
    this.items.length = 0;
    this.prio.length = 0;
  }
  push(item: number, p: number): void {
    const it = this.items,
      pr = this.prio;
    let i = it.length;
    it.push(item);
    pr.push(p);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (pr[parent]! <= p) break;
      it[i] = it[parent]!;
      pr[i] = pr[parent]!;
      i = parent;
    }
    it[i] = item;
    pr[i] = p;
  }
  pop(): number {
    const it = this.items,
      pr = this.prio;
    const top = it[0]!;
    const last = it.pop()!,
      lastP = pr.pop()!;
    const n = it.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && pr[c + 1]! < pr[c]!) c++;
        if (pr[c]! >= lastP) break;
        it[i] = it[c]!;
        pr[i] = pr[c]!;
        i = c;
      }
      it[i] = last;
      pr[i] = lastP;
    }
    return top;
  }
}

/**
 * Directed road graph: one node per OSM node, one edge per driving direction of
 * each road segment. Used by traffic, pedestrians, police pursuit and the GPS.
 */
export class NavGraph {
  nodes: NavNode[] = [];
  edges: NavEdge[] = [];
  private byId = new Map<number, NavNode>();
  private grid = new SpatialHashGrid<NavEdge>(360);
  private gridDirty = true;
  private maxSpeed = 1;
  mainComp = 0;

  static fromRoads(roads: readonly NavRoad[], filter: (r: NavRoad) => boolean = () => true): NavGraph {
    const g = new NavGraph();
    for (const road of roads) {
      if (!filter(road)) continue;
      for (let i = 0; i + 1 < road.pts.length; i++) {
        const a = g.addNode(road.nodeIds[i]!, road.pts[i]!.x, road.pts[i]!.y);
        const b = g.addNode(road.nodeIds[i + 1]!, road.pts[i + 1]!.x, road.pts[i + 1]!.y);
        if (a === b) continue;
        g.addEdge(a, b, road);
        if (!road.oneway) g.addEdge(b, a, road);
      }
    }
    g.finalize();
    return g;
  }

  getNode(id: number): NavNode | undefined {
    return this.byId.get(id);
  }

  addNode(id: number, x: number, y: number): NavNode {
    let n = this.byId.get(id);
    if (!n) {
      n = { id, idx: this.nodes.length, x, y, edges: [], comp: -1, exit: false, core: false };
      this.nodes.push(n);
      this.byId.set(id, n);
    }
    return n;
  }

  addEdge(from: NavNode, to: NavNode, road: NavRoad): NavEdge {
    const length = dist(from.x, from.y, to.x, to.y) || 0.001;
    const e: NavEdge = {
      idx: this.edges.length, from, to, road, length,
      dirX: (to.x - from.x) / length, dirY: (to.y - from.y) / length,
      lanes: lanesPerDirection(road), traffic: road.traffic,
    };
    from.edges.push(e);
    this.edges.push(e);
    this.maxSpeed = Math.max(this.maxSpeed, road.speed);
    this.gridDirty = true;
    return e;
  }

  /** Drop edges (e.g. roads running through buildings) and rebuild indices. */
  removeEdges(pred: (e: NavEdge) => boolean): number {
    const before = this.edges.length;
    this.edges = this.edges.filter((e) => !pred(e));
    for (const n of this.nodes) n.edges = n.edges.filter((e) => !pred(e));
    this.edges.forEach((e, i) => (e.idx = i));
    this.gridDirty = true;
    this.finalize();
    return before - this.edges.length;
  }

  /** Label components and prune ambient traffic away from cul-de-sacs. */
  finalize(isExit?: (n: NavNode) => boolean): void {
    // undirected adjacency for component labelling
    const adj: number[][] = this.nodes.map(() => []);
    for (const e of this.edges) {
      adj[e.from.idx]!.push(e.to.idx);
      adj[e.to.idx]!.push(e.from.idx);
    }
    for (const n of this.nodes) n.comp = -1;
    let comp = 0,
      best = 0,
      bestSize = 0;
    for (const start of this.nodes) {
      if (start.comp !== -1) continue;
      let size = 0;
      const stack = [start.idx];
      start.comp = comp;
      while (stack.length) {
        const i = stack.pop()!;
        size++;
        for (const j of adj[i]!) {
          const m = this.nodes[j]!;
          if (m.comp === -1) {
            m.comp = comp;
            stack.push(j);
          }
        }
      }
      if (size > bestSize) {
        bestSize = size;
        best = comp;
      }
      comp++;
    }
    this.mainComp = best;
    if (isExit) for (const n of this.nodes) n.exit = isExit(n);
    this.markCore();
    // an edge is fine for traffic when the car can keep going afterwards
    for (const e of this.edges) e.traffic = e.road.traffic && e.from.comp === best;
    let changed = true;
    while (changed) {
      changed = false;
      for (const e of this.edges) {
        if (!e.traffic || e.to.exit) continue;
        let onward = false;
        for (const o of e.to.edges) {
          if (o.traffic && o.to !== e.from) {
            onward = true;
            break;
          }
        }
        if (!onward) {
          e.traffic = false;
          changed = true;
        }
      }
    }
  }

  /** Largest strongly connected set, found from a few well-connected hub nodes. */
  private markCore(): void {
    const n = this.nodes.length;
    for (const node of this.nodes) node.core = false;
    if (n === 0) return;
    const reverse: number[][] = this.nodes.map(() => []);
    for (const e of this.edges) reverse[e.to.idx]!.push(e.from.idx);
    const reach = (start: number, back: boolean): Uint8Array => {
      const seen = new Uint8Array(n);
      const stack = [start];
      seen[start] = 1;
      while (stack.length) {
        const i = stack.pop()!;
        const next = back ? reverse[i]! : this.nodes[i]!.edges.map((e) => e.to.idx);
        for (const j of next) {
          if (!seen[j]) {
            seen[j] = 1;
            stack.push(j);
          }
        }
      }
      return seen;
    };
    const hubs = this.nodes
      .filter((node) => node.comp === this.mainComp)
      .sort((a, b) => b.edges.length - a.edges.length)
      .slice(0, 6);
    let bestSet: Uint8Array | null = null,
      bestCount = 0;
    for (const hub of hubs) {
      const f = reach(hub.idx, false),
        b = reach(hub.idx, true);
      let count = 0;
      for (let i = 0; i < n; i++) {
        f[i] = f[i]! & b[i]!;
        count += f[i]!;
      }
      if (count > bestCount) {
        bestCount = count;
        bestSet = f;
      }
    }
    if (bestSet) for (let i = 0; i < n; i++) this.nodes[i]!.core = bestSet[i] === 1;
  }

  /** Nearest node you can both drive to and drive away from. */
  nearestCore(x: number, y: number, maxDist = 900): NavNode | null {
    return this.nearestNode(x, y, maxDist, (node) => node.core);
  }

  /**
   * The nearest node of a road on `level` (a bridge's deck, or the ground: also under a
   * bridge) that you can both drive to and away from (`core`). A route to or from a thing
   * starts on the level the thing is on. On a deck with no such node (one that only leads
   * out of the map, or in) the nearest node of the deck will do: it is where the thing is.
   */
  nearestOn(level: number, x: number, y: number, maxDist = 900): NavNode | null {
    return this.nodeOn(level, x, y, maxDist, true) ?? (level > 0 ? this.nodeOn(level, x, y, maxDist, false) : null);
  }

  private nodeOn(level: number, x: number, y: number, maxDist: number, core: boolean): NavNode | null {
    const ok = (n: NavNode): boolean => !core || n.core;
    const hit = this.nearestEdge(x, y, maxDist, (e) => e.road.level === level && (ok(e.from) || ok(e.to)));
    if (!hit) return null;
    const a = hit.edge.from,
      b = hit.edge.to;
    const first = dist(x, y, a.x, a.y) <= dist(x, y, b.x, b.y) ? a : b;
    return ok(first) ? first : first === a ? b : a;
  }

  /**
   * Builds now what is otherwise built the first time someone asks where the nearest street
   * is (a city's worth takes a moment): the game server does it before anyone plays.
   */
  warm(): void {
    this.ensureGrid();
  }

  private ensureGrid(): void {
    if (!this.gridDirty) return;
    this.grid.clear();
    for (const e of this.edges) {
      this.grid.insert(e, Math.min(e.from.x, e.to.x), Math.min(e.from.y, e.to.y), Math.max(e.from.x, e.to.x), Math.max(e.from.y, e.to.y));
    }
    this.gridDirty = false;
  }

  /** Closest point on any edge within `maxDist`. */
  nearestEdge(x: number, y: number, maxDist = 600, pred?: (e: NavEdge) => boolean): EdgeHit | null {
    this.ensureGrid();
    let best: EdgeHit | null = null;
    // widen the search ring until something is found
    for (let r = Math.min(maxDist, 240); ; r = Math.min(maxDist, r * 2)) {
      for (const e of this.grid.queryRadius(x, y, r)) {
        if (pred && !pred(e)) continue;
        const t = closestT(x, y, e.from.x, e.from.y, e.to.x, e.to.y);
        const px = e.from.x + (e.to.x - e.from.x) * t,
          py = e.from.y + (e.to.y - e.from.y) * t;
        const d = Math.hypot(px - x, py - y);
        if (d <= maxDist && (!best || d < best.dist)) best = { edge: e, t, x: px, y: py, dist: d };
      }
      if ((best && best.dist <= r) || r >= maxDist) break;
    }
    return best;
  }

  nearestNode(x: number, y: number, maxDist = 900, pred?: (n: NavNode) => boolean): NavNode | null {
    const hit = this.nearestEdge(x, y, maxDist, pred ? (e) => pred(e.from) || pred(e.to) : undefined);
    if (!hit) return null;
    const a = hit.edge.from,
      b = hit.edge.to;
    const da = dist(x, y, a.x, a.y),
      db = dist(x, y, b.x, b.y);
    const first = da <= db ? a : b,
      second = da <= db ? b : a;
    if (!pred || pred(first)) return first;
    return pred(second) ? second : null;
  }

  /**
   * A* over travel time. Returns the node sequence including both ends; null when there is
   * no way, or none found within `maxExpand` junctions (a route across a whole city is
   * tens of thousands). All at once: for a way to somewhere near. A way that may lead
   * across the city is looked for a little each step (`search`, `systems/Routes.ts`).
   * `haste` above 1 leans that much harder towards the goal: far fewer junctions visited,
   * for a way that may be a little slower than the quickest.
   */
  findPath(from: NavNode, to: NavNode, maxExpand = 80000, haste = 1): NavNode[] | null {
    const s = this.search(from, to, maxExpand, haste);
    s.step(Infinity);
    return s.path;
  }

  /**
   * The same search, carried on a few junctions at a time: `step(budget)` visits up to
   * `budget` more and says whether it is over. It costs what it visits, not the size of
   * the map; what it works on is its own until it is over (or `cancel`led), then kept for
   * the next search.
   */
  search(from: NavNode, to: NavNode, maxExpand = 80000, haste = 1): PathSearch {
    const nodes = this.nodes;
    const out: PathSearch = { done: false, path: null, expanded: 0, step: () => true, cancel: () => {} };
    if (from === to) {
      out.done = true;
      out.path = [from];
      return out;
    }
    const s = this.spare.pop() ?? { g: new Float64Array(0), came: new Int32Array(0), seen: new Float64Array(0), stamp: 0, heap: new MinHeap() };
    if (s.g.length < nodes.length) {
      s.g = new Float64Array(nodes.length);
      s.came = new Int32Array(nodes.length);
      s.seen = new Float64Array(nodes.length);
      s.stamp = 0;
    }
    const { g, came, seen, heap } = s;
    // told apart from the searches before it by a stamp: nothing is cleared
    const mark = ++s.stamp;
    const OPEN = mark * 2,
      CLOSED = mark * 2 + 1;
    heap.clear();
    const maxSpeed = this.maxSpeed;
    const h = (a: NavNode): number => (haste * dist(a.x, a.y, to.x, to.y)) / maxSpeed;
    g[from.idx] = 0;
    came[from.idx] = -1;
    seen[from.idx] = OPEN;
    heap.push(from.idx, h(from));
    const over = (path: NavNode[] | null): true => {
      out.done = true;
      out.path = path;
      this.spare.push(s);
      out.step = () => true;
      out.cancel = () => {};
      return true;
    };
    out.cancel = () => void over(null);
    out.step = (budget: number): boolean => {
      // the graph grew under the search (a map that streams in): what it knew no longer holds
      if (nodes !== this.nodes || nodes.length > g.length) return over(null);
      for (let left = budget; left > 0; left--) {
        if (heap.size === 0) return over(null);
        const ci = heap.pop();
        if (seen[ci] === CLOSED) {
          left++;
          continue;
        }
        seen[ci] = CLOSED;
        const cur = nodes[ci]!;
        if (cur === to) {
          const path: NavNode[] = [];
          for (let i = ci; i !== -1; i = came[i]!) path.push(nodes[i]!);
          return over(path.reverse());
        }
        if (++out.expanded > maxExpand) return over(null);
        for (const e of cur.edges) {
          const ni = e.to.idx;
          if (seen[ni] === CLOSED) continue;
          const cost = g[ci]! + e.length / e.road.speed;
          if (seen[ni] !== OPEN || cost < g[ni]!) {
            g[ni] = cost;
            came[ni] = ci;
            seen[ni] = OPEN;
            heap.push(ni, cost + h(e.to));
          }
        }
      }
      return false;
    };
    return out;
  }

  /** What a search works on (a few numbers a junction), kept between searches. */
  private spare: { g: Float64Array; came: Int32Array; seen: Float64Array; stamp: number; heap: MinHeap }[] = [];

  /** Pick the next edge for a wandering agent, avoiding U-turns when possible. */
  nextEdge(edge: NavEdge, rand: number, pred: (e: NavEdge) => boolean = () => true): NavEdge | null {
    const opts: NavEdge[] = [];
    let weightSum = 0;
    const weights: number[] = [];
    for (const o of edge.to.edges) {
      if (o.to === edge.from || !pred(o)) continue;
      // prefer carrying straight on: looks natural and keeps flow on main roads
      const straight = edge.dirX * o.dirX + edge.dirY * o.dirY;
      const w = (0.35 + Math.max(0, straight)) * (o.road.name && o.road.name === edge.road.name ? 2.2 : 1);
      opts.push(o);
      weights.push(w);
      weightSum += w;
    }
    if (opts.length === 0) {
      for (const o of edge.to.edges) if (o.to === edge.from && pred(o)) return o;
      return null;
    }
    let acc = rand * weightSum;
    for (let i = 0; i < opts.length; i++) {
      acc -= weights[i]!;
      if (acc <= 0) return opts[i]!;
    }
    return opts[opts.length - 1]!;
  }
}
