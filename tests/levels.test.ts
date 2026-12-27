// A bridge's deck is a level of its own (docs/architecture/conventions.md, *Levels*): which
// roads are decks and where each is come onto (world/roadLevels.ts), who is on one and what
// holds them there (world/Decks.ts), and that what is on a deck never meets what is under it.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { M } from '../src/core/math';
import { DECKS } from '../src/data/decks';
import { VEHICLE_BY_ID } from '../src/data/vehicles';
import { Vehicle } from '../src/entities/Vehicle';
import { Game } from '../src/Game';
import { levelIn, VF_LEVEL_SHIFT } from '../src/net/protocol';
import { vehicleFlags } from '../src/net/vehicleRow';
import { MAP_CENTER, project } from '../src/world/GeoProjection';
import { decodeCell, encodeMap } from '../src/world/MapData';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData, OsmElement, Road } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const LAT = MAP_CENTER.lat,
  LON = MAP_CENTER.lon;

/** A way of the test map: its nodes as [id, degrees north of the middle, degrees east of it]. */
function way(id: number, tags: Record<string, string>, nodes: [number, number, number][]): OsmElement {
  return { type: 'way', id, tags, nodes: nodes.map((n) => n[0]), geometry: nodes.map((n) => ({ lat: LAT + n[1], lon: LON + n[2] })) };
}

/**
 * A boulevard from west to east, its middle 330 m a bridge; a street running under the
 * bridge's middle, another under it 8 m from its west end, a dead end coming up to it from
 * the south, and two streets on the ground that cross without a node.
 */
function map(): OsmData {
  const road = { highway: 'primary', name: 'Булевард' };
  return {
    bbox: { south: LAT - 0.006, west: LON - 0.008, north: LAT + 0.006, east: LON + 0.008 },
    elements: [
      way(1, road, [[10, 0, -0.004], [11, 0, -0.002]]),
      way(2, { ...road, bridge: 'yes', layer: '1' }, [[11, 0, -0.002], [14, 0, 0], [12, 0, 0.002]]),
      way(3, road, [[12, 0, 0.002], [13, 0, 0.004]]),
      way(4, { highway: 'residential', name: 'Долна' }, [[20, -0.001, 0], [21, 0.001, 0]]),
      way(5, { highway: 'residential', name: 'Крайна' }, [[22, -0.001, -0.0019], [23, 0.001, -0.0019]]),
      way(6, { highway: 'residential', name: 'Сляпа' }, [[24, -0.001, 0.001], [25, -0.0001, 0.001]]),
      way(7, { highway: 'residential', name: 'Първа' }, [[30, 0.003, -0.001], [31, 0.003, 0.001]]),
      way(8, { highway: 'residential', name: 'Втора' }, [[32, 0.002, 0], [33, 0.004, 0]]),
    ],
  };
}

const named = (roads: readonly Road[], name: string): Road => roads.find((r) => r.name === name)!;
const shared = (a: Road, b: Road): number => a.nodeIds.filter((id) => b.nodeIds.includes(id)).length;

describe('the levels of the map', () => {
  const roads = parseOsm(map()).roads;
  const deck = roads.find((r) => r.bridge)!;

  it('a bridge cars drive on is a deck, at its layer; the rest is the ground', () => {
    expect(deck.level).toBe(1);
    expect(roads.filter((r) => !r.bridge).every((r) => r.level === 0 && !r.ends)).toBe(true);
    const high = parseOsm({ ...map(), elements: [way(2, { highway: 'primary', bridge: 'viaduct', layer: '2' }, [[11, 0, -0.002], [12, 0, 0.002]])] }).roads[0]!;
    expect(high.level).toBe(2);
    // a footbridge is no deck: nothing drives onto it
    const foot = parseOsm({ ...map(), elements: [way(2, { highway: 'footway', bridge: 'yes', layer: '1' }, [[11, 0, -0.002], [12, 0, 0.002]])] }).roads[0]!;
    expect(foot.level).toBe(0);
  });

  it('a street that runs under a bridge does not join it; two streets on the ground that cross do', () => {
    expect(shared(deck, named(roads, 'Долна'))).toBe(0);
    expect(shared(deck, named(roads, 'Крайна'))).toBe(0);
    expect(shared(named(roads, 'Първа'), named(roads, 'Втора'))).toBe(1);
    // the deck is joined to the boulevard at its two ends, and nowhere else
    expect(roads.filter((r) => r !== deck && shared(deck, r) > 0).map((r) => r.osmId).sort()).toEqual([1, 3]);
  });

  it('a deck is open where the boulevard meets it, and shut for a stretch from each end: less where a street runs under sooner', () => {
    const [west, east] = deck.ends!;
    expect(west.to).toBe(0);
    expect(east.to).toBe(0);
    expect(east.shut).toBe(DECKS.abutment);
    // „Крайна“ runs under it 8 m in: shut only up to it
    expect(west.shut).toBeGreaterThan(0);
    expect(west.shut).toBeLessThan(6);
  });

  it('a deck in two ways is shut where one goes on as the other', () => {
    const two = parseOsm({
      ...map(),
      elements: [
        way(1, { highway: 'primary' }, [[10, 0, -0.004], [11, 0, -0.002]]),
        way(2, { highway: 'primary', bridge: 'yes' }, [[11, 0, -0.002], [14, 0, 0]]),
        way(3, { highway: 'primary', bridge: 'yes' }, [[14, 0, 0], [12, 0, 0.002]]),
      ],
    }).roads;
    expect(two[1]!.ends).toEqual([{ to: 0, shut: DECKS.abutment }, { to: 1, shut: 0 }]);
    // its far end stops in the air: shut too
    expect(two[2]!.ends).toEqual([{ to: 1, shut: 0 }, { to: 1, shut: 0 }]);
  });

  it('the bake keeps a deck as it is', () => {
    const w = new WorldMap(parseOsm(map()), 'baked');
    const rows = encodeMap({ bounds: w.bounds, extent: w.extent, roads: w.roads, buildings: [], areas: [], landmarks: [], busStops: [], parkingSpots: [], crowns: [], lamps: [] });
    const back = decodeCell(rows).roads;
    const d = back.find((r) => r.bridge)!;
    expect(d.level).toBe(1);
    expect(d.ends).toEqual(deck.ends);
    // and the ground costs nothing more: its rows are as long as they were
    expect(rows.roads.filter((r) => r.length > 14).length).toBe(1);
    expect(back.filter((r) => !r.bridge).every((r) => r.level === 0 && !r.ends)).toBe(true);
  });

  it('a dead end under a bridge is not joined to the bridge over it', () => {
    const w = new WorldMap(parseOsm(map()), 'baked');
    expect(w.roads.filter((r) => r.service === 'connector').every((r) => r.level === 0)).toBe(true);
    const blind = named(w.roads, 'Сляпа');
    for (const r of w.roads) if (r.service === 'connector') expect(shared(r, blind)).toBe(0);
    // no way from the street under the bridge onto it
    const under = w.nav.getNode(named(w.roads, 'Долна').nodeIds[0]!),
      on = w.nav.getNode(deck.nodeIds[1]!);
    expect(under && on && w.nav.findPath(under, on)).toBeFalsy();
  });

  it('on the real map no street joins a bridge anywhere but at the bridge\'s ends, and every deck can be come onto', () => {
    const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
    const real = parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData).roads;
    const decks = real.filter((r) => r.level > 0);
    expect(decks.length).toBeGreaterThan(8);
    const inside = new Map<number, Road>();
    for (const d of decks) for (const id of d.nodeIds.slice(1, -1)) inside.set(id, d);
    const joined = real.filter((r) => r.drivable && r.nodeIds.some((id) => inside.has(id) && inside.get(id) !== r && inside.get(id)!.level !== r.level));
    expect(joined.map((r) => r.name || r.osmId)).toEqual([]);
    // a deck, or the run of decks it is a part of, has an open end
    const open = (d: Road, seen = new Set<Road>()): boolean => {
      if (seen.has(d)) return false;
      seen.add(d);
      if (d.ends!.some((e) => e.to !== d.level)) return true;
      return decks.some((o) => o !== d && o.level === d.level && (o.nodeIds.includes(d.nodeIds[0]!) || o.nodeIds.includes(d.nodeIds[d.nodeIds.length - 1]!)) && open(o, seen));
    };
    expect(decks.filter((d) => !open(d)).map((d) => d.name || d.osmId)).toEqual([]);
  });
});

describe('who is on a bridge (world/Decks.ts)', () => {
  const w = new WorldMap(parseOsm(map()), 'baked');
  const decks = w.decks;
  const deck = w.roads.find((r) => r.bridge)!;
  const at = (north: number, east: number): { x: number; y: number } => project(LAT + north, LON + east);
  const half = deck.width / 2;
  /** Moves a thing in steps of half a metre along a line and gives the level it ends on (and the highest on the way). */
  const walk = (from: { x: number; y: number }, to: { x: number; y: number }, level = 0, margin = DECKS.kerb * M): { level: number; top: number } => {
    const n = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / (0.5 * M));
    let top = level,
      px = from.x,
      py = from.y;
    for (let i = 1; i <= n; i++) {
      const x = from.x + ((to.x - from.x) * i) / n,
        y = from.y + ((to.y - from.y) * i) / n;
      const near = decks.near(x, y);
      if (level > 0) level = decks.stay(near, level, x, y);
      if (near) level = decks.enter(near, level, px, py, x, y, margin);
      top = Math.max(top, level);
      px = x;
      py = y;
    }
    return { level, top };
  };

  it('nothing is asked where no deck is near', () => {
    expect(decks.count).toBe(1);
    expect(decks.near(at(0.004, 0.004).x, at(0.004, 0.004).y)).toBeUndefined();
  });

  it('a car that drives onto it at its end is on it, right across, and off it past the far end', () => {
    expect(walk(at(0, -0.003), at(0, 0))).toEqual({ level: 1, top: 1 });
    expect(walk(at(0, -0.003), at(0, 0.003))).toEqual({ level: 0, top: 1 });
    // and the other way
    expect(walk(at(0, 0.003), at(0, -0.0005))).toEqual({ level: 1, top: 1 });
  });

  it('a car that crosses under it, or drives along under it, stays on the street', () => {
    expect(walk(at(-0.001, 0), at(0.001, 0)).top).toBe(0);
    // in from the side, then along under it to its end and out
    expect(walk(at(-0.0005, 0.0005), at(0, 0.0005)).top).toBe(0);
    expect(walk(at(0, 0.0005), at(0, 0.003)).top).toBe(0);
  });

  it('who comes back in at the end it has just come out under is on the deck: that is its way up', () => {
    expect(walk(at(0, 0.003), at(0, 0.001)).level).toBe(1);
  });

  it('a car wide of the road at the deck\'s end stays on the ground; someone on its pavement walks on', () => {
    const off = (half + 2 * M) / M / 111320;
    expect(walk(at(off, -0.003), at(off, -0.001)).top).toBe(0);
    expect(walk(at(off, -0.003), at(off, -0.001), 0, DECKS.out * M).level).toBe(1);
  });

  it('the parapet holds what is on it, and lets it out at the end', () => {
    const push = { nx: 0, ny: 0, depth: 0 };
    const mid = at(0, 0.0005);
    const cell = decks.near(mid.x, mid.y)!;
    const r = 1 * M;
    expect(decks.wall(cell, 1, mid.x, mid.y, r, DECKS.kerb * M, push)).toBe(false);
    // its side a hand over the parapet's line (north is -y): pushed back south, by as much
    const over = half + DECKS.kerb * M - r + 0.3 * M;
    expect(decks.wall(cell, 1, mid.x, mid.y - over, r, DECKS.kerb * M, push)).toBe(true);
    expect(push.ny).toBeGreaterThan(0.99);
    expect(push.depth / M).toBeCloseTo(0.3, 1);
    // someone on foot may go further out: the pavement
    expect(decks.wall(cell, 1, mid.x, mid.y - over, r, DECKS.out * M, push)).toBe(false);
    // past the open end nothing holds it
    const out = at(0, 0.00205);
    expect(decks.wall(decks.near(out.x, out.y)!, 1, out.x, out.y - over, r, DECKS.kerb * M, push)).toBe(false);
  });

  it('nothing on the ground comes in under the deck by its abutment, only further along', () => {
    const push = { nx: 0, ny: 0, depth: 0 };
    const r = 1 * M;
    const side = half + DECKS.kerb * M + r - 0.2 * M;
    // 8 m in from the east end: shut. Its side just in the wall: pushed out north
    const by = at(0, 0.0019);
    expect(decks.wall(decks.near(by.x, by.y)!, 0, by.x, by.y - side, r, DECKS.kerb * M, push)).toBe(true);
    expect(push.ny).toBeLessThan(-0.99);
    expect(push.depth / M).toBeCloseTo(0.2, 1);
    // one already under the deck there (it came in by the end) is let be
    expect(decks.wall(decks.near(by.x, by.y)!, 0, by.x, by.y, r, DECKS.kerb * M, push)).toBe(false);
    // in the middle of the span the way under is free
    const mid = at(0, 0.0005);
    expect(decks.wall(decks.near(mid.x, mid.y)!, 0, mid.x, mid.y - side, r, DECKS.kerb * M, push)).toBe(false);
    // 8 m in from the west end too: „Крайна“ runs under it there
    const west = at(0, -0.0019);
    expect(decks.wall(decks.near(west.x, west.y)!, 0, west.x, west.y - side, r, DECKS.kerb * M, push)).toBe(false);
  });

  it('at an open end the deck and the road onto it are one surface: the two either side of the line meet', () => {
    const end = at(0, -0.002);
    const on = { level: 1, x: end.x + 3 * M, y: end.y },
      off = { level: 0, x: end.x - 3 * M, y: end.y };
    expect(decks.joined(on, off)).toBe(true);
    expect(decks.joined(off, on)).toBe(true);
    // as far as a driver looks ahead
    expect(decks.joined({ level: 1, x: end.x + 20 * M, y: end.y }, { level: 0, x: end.x - 20 * M, y: end.y })).toBe(true);
    // one under the deck is not on that surface, nor one beside the road, nor anyone in the middle of the span
    expect(decks.joined(on, { level: 0, x: end.x + 5 * M, y: end.y })).toBe(false);
    expect(decks.joined(on, { level: 0, x: end.x - 3 * M, y: end.y + half + 6 * M })).toBe(false);
    const mid = at(0, 0.0005);
    expect(decks.joined({ level: 1, x: mid.x, y: mid.y }, { level: 0, x: mid.x + 2 * M, y: mid.y })).toBe(false);
  });

  it('a thing pushed across an open end comes onto the deck all the same: the crossing is looked for from where its level was last looked at', () => {
    const end = at(0, -0.002);
    const e = { level: 0, x: end.x - 1 * M, y: end.y, lx: end.x - 1 * M, ly: end.y };
    decks.keep(e, decks.near(e.x, e.y), DECKS.kerb * M);
    // shoved by another after its own move (nothing asks then), then on its way
    e.x += 2 * M;
    e.x += 0.3 * M;
    decks.keep(e, decks.near(e.x, e.y), DECKS.kerb * M);
    expect(e.level).toBe(1);
    expect([e.lx, e.ly]).toEqual([e.x, e.y]);
  });

  it('a deck in two ways with a street at their joint keeps its parapet past the joint; off a deck\'s own end nothing holds', () => {
    const two = new WorldMap(
      parseOsm({
        ...map(),
        elements: [
          way(1, { highway: 'primary' }, [[10, 0, -0.004], [11, 0, -0.002]]),
          way(2, { highway: 'primary', bridge: 'yes' }, [[11, 0, -0.002], [15, 0, -0.001], [14, 0, 0]]),
          way(3, { highway: 'primary', bridge: 'yes' }, [[14, 0, 0], [12, 0, 0.002]]),
          way(4, { highway: 'primary' }, [[12, 0, 0.002], [13, 0, 0.004]]),
          way(5, { highway: 'residential' }, [[20, -0.001, 0], [14, 0, 0]]),
        ],
      }),
      'baked',
    ).decks;
    const push = { nx: 0, ny: 0, depth: 0 };
    const r = 1 * M,
      over = half + DECKS.kerb * M - r + 0.3 * M;
    const joint = at(0, 0);
    for (const d of [-15, -4, 4, 15, 40]) {
      const x = joint.x + d * M;
      expect(two.wall(two.near(x, joint.y)!, 1, x, joint.y - over, r, DECKS.kerb * M, push), `${d} m from the joint`).toBe(true);
      expect(push.ny).toBeGreaterThan(0.99);
    }
    // the deck's own east end: 3 m past it and wide of the road, the piece behind does not pull it back
    const east = at(0, 0.002);
    expect(two.wall(two.near(east.x + 3 * M, east.y)!, 1, east.x + 3 * M, east.y - over, r, DECKS.kerb * M, push)).toBe(false);
    // and the deck of one way and two pieces likewise (its west end)
    const west = at(0, -0.002);
    expect(two.wall(two.near(west.x - 3 * M, west.y)!, 1, west.x - 3 * M, west.y - over, r, DECKS.kerb * M, push)).toBe(false);
  });

  it('who gets out of a car on the deck stands on the deck; beside a car under it, on the ground', () => {
    const mid = at(0, 0.0005);
    expect(decks.beside(1, mid.x, mid.y - half)).toBe(1);
    expect(decks.beside(0, mid.x, mid.y - half)).toBe(0);
    expect(decks.beside(1, mid.x, mid.y - half - 30 * M)).toBe(0);
  });
});

describe('a bridge in the game', () => {
  const at = (north: number, east: number): { x: number; y: number } => project(LAT + north, LON + east);
  const game = (): Game => new Game(new WorldMap(parseOsm(map()), 'baked'), new AudioSynth(), 3);

  /** Two cars driven at each other through the spot under the bridge's middle; how far apart their speeds end. */
  function meet(levelA: number, levelB: number): { a: Vehicle; b: Vehicle } {
    const g = game();
    const p = at(0, 0.0005);
    const a = g.spawnVehicle('golf', p.x - 6 * M, p.y, 0, { level: levelA }),
      b = g.spawnVehicle('golf', p.x + 6 * M, p.y, Math.PI, { level: levelB });
    for (let i = 0; i < 90; i++) {
      a.vx = 8 * M;
      b.vx = -8 * M;
      a.vy = b.vy = 0;
      g.step(1 / 60);
    }
    return { a, b };
  }

  it('a car on the deck and a car under it pass through the same spot and never meet', () => {
    const { a, b } = meet(1, 0);
    // each went on its way: they have changed sides
    expect(a.x).toBeGreaterThan(b.x + 6 * M);
    expect(a.health).toBe(a.def.health);
    expect(a.dents.length + b.dents.length).toBe(0);
    expect(a.level).toBe(1);
    expect(b.level).toBe(0);
  });

  it('a car on the road before the bridge runs into one standing just on it: the line between them is no wall of air', () => {
    const g = game();
    const end = at(0, -0.002);
    const on = g.spawnVehicle('golf', end.x + 3 * M, end.y, 0, { level: 1 }),
      off = g.spawnVehicle('golf', end.x - 8 * M, end.y, 0);
    for (let i = 0; i < 150; i++) {
      off.vx = 6 * M;
      off.vy = 0;
      g.step(1 / 60);
    }
    // it did not pass through: still behind it, and the one standing was shoved on
    expect(off.x).toBeLessThan(on.x - on.halfL);
    expect(on.x).toBeGreaterThan(end.x + 3.5 * M);
  });

  it('two cars on the same level there do', () => {
    for (const level of [0, 1]) {
      const { a, b } = meet(level, level);
      expect(a.x).toBeLessThan(b.x);
    }
  });

  it('a car driven along the boulevard goes up onto the deck and down off it; the parapet keeps it from going over the side', () => {
    const g = game();
    const from = at(0, -0.003);
    const v = g.spawnVehicle('golf', from.x, from.y, 0);
    const levels = new Set<number>();
    let onDeckAt = 0;
    for (let i = 0; i < 60 * 40 && v.x < at(0, 0.003).x; i++) {
      v.vx = 20 * M;
      // once up on it, steered into its north side all the way
      v.vy = v.level ? -3 * M : 0;
      g.step(1 / 60);
      levels.add(v.level);
      if (v.level === 1) onDeckAt = Math.max(onDeckAt, from.y - v.y);
    }
    expect([...levels].sort()).toEqual([0, 1]);
    expect(v.level).toBe(0);
    // on the deck it never got further out than the parapet lets its side
    const deck = g.world.roads.find((r) => r.bridge)!;
    expect(onDeckAt).toBeGreaterThan(1 * M);
    expect(onDeckAt).toBeLessThanOrEqual(deck.width / 2 + DECKS.kerb * M - v.halfW + 0.2 * M);
  });

  it('the server tells a browser the level in the car\'s flags, and nothing more for a car on the ground', () => {
    const v = new Vehicle(1, VEHICLE_BY_ID.golf!, '#fff');
    const ground = vehicleFlags(v);
    expect(levelIn(ground, VF_LEVEL_SHIFT)).toBe(0);
    v.level = DECKS.top;
    expect(levelIn(vehicleFlags(v), VF_LEVEL_SHIFT)).toBe(DECKS.top);
    expect(vehicleFlags(v) & ((1 << VF_LEVEL_SHIFT) - 1)).toBe(ground);
  });
});
