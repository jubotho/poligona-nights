import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M } from '../src/core/math';
import { Game } from '../src/Game';
import { districts } from '../src/world/Districts';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { Sights } from '../src/world/Sights';
import type { SightsTold } from '../src/world/Sights';
import { WorldMap } from '../src/world/WorldMap';
import AREA from '../src/data/mapArea.json';
import { SIGHTS } from '../src/data/sightsData';
import type { LatLon, SightKind } from '../src/data/sights';

const B = AREA.city.bbox;
const inCity = ([lat, lon]: LatLon) => lat >= B.south && lat <= B.north && lon >= B.west && lon <= B.east;
const count = (k: SightKind) => SIGHTS.filter((s) => s.kind === k).length;

describe("Sofia's sights (what achievements send a player to find)", () => {
  it('has each sight once, named, of a known kind, with somewhere to be', () => {
    expect(new Set(SIGHTS.map((s) => s.id)).size).toBe(SIGHTS.length);
    for (const s of SIGHTS) {
      expect(s.name.trim(), s.id).not.toBe('');
      expect(s.at || s.rings?.length || s.lines?.length, s.id).toBeTruthy();
      for (const r of s.rings ?? []) expect(r.length, s.id).toBeGreaterThanOrEqual(4);
      for (const l of s.lines ?? []) expect(l.length, s.id).toBeGreaterThanOrEqual(2);
    }
  });

  it('stands in the city: every point, every corner of a lake or a park', () => {
    for (const s of SIGHTS) {
      if (s.at) expect(inCity(s.at), s.id).toBe(true);
      if (s.kind === 'lake' || s.kind === 'park') expect(inCity(s.at!), s.id).toBe(true);
      for (const l of s.lines ?? []) for (const p of l) expect(inCity(p), s.id).toBe(true);
    }
  });

  it('knows enough of each kind to make a goal of it', () => {
    expect(count('region')).toBeGreaterThanOrEqual(20);
    expect(count('metro')).toBeGreaterThanOrEqual(40);
    expect(count('park')).toBeGreaterThanOrEqual(50);
    expect(count('monument')).toBeGreaterThanOrEqual(100);
    expect(count('lake')).toBeGreaterThanOrEqual(10);
    expect(count('river')).toBeGreaterThanOrEqual(10);
    // one park under one name, however many pieces OSM maps it in
    expect(SIGHTS.filter((s) => s.kind === 'park' && s.name === 'Южен парк')).toHaveLength(1);
    // a river is one sight, whatever word OSM puts before its name
    expect(SIGHTS.filter((s) => s.kind === 'river' && /Искър/.test(s.name)).map((s) => s.name)).toEqual(['Искър']);
  });
});

const osm = JSON.parse(readFileSync(fileURLToPath(new URL('../data/map/osm.json', import.meta.url)), 'utf8')) as OsmData;

describe('coming to a sight (world/Sights.ts)', () => {
  const world = new WorldMap(parseOsm(osm), 'baked');
  const sights = new Sights();
  sights.load(SIGHTS, world.roads);
  const of = (k: SightKind) => [...sights.byId.values()].filter((s) => s.kind === k);

  it('finds a point within its reach and not past it', () => {
    for (const s of of('monument').slice(0, 40)) {
      expect(sights.at(s.x + s.reach * 0.7, s.y).map((h) => h.id), s.id).toContain(s.id);
      expect(sights.at(s.x + s.reach * 1.3 + 300 * M, s.y).map((h) => h.id), s.id).not.toContain(s.id);
    }
  });

  it('finds an outline from inside it, and a river along its course', () => {
    const park = of('park').find((p) => p.name === 'Южен парк')!;
    const ring = park.rings[0]!;
    // a corner of the park, a little way in towards its middle
    const c = ring[0]!;
    const mx = ring.reduce((s, p) => s + p.x, 0) / ring.length,
      my = ring.reduce((s, p) => s + p.y, 0) / ring.length;
    expect(sights.at(c.x + (mx - c.x) * 0.02, c.y + (my - c.y) * 0.02).map((h) => h.id)).toContain(park.id);
    const river = of('river').find((r) => r.name === 'Искър')!;
    const [a, b] = [river.lines[0]![0]!, river.lines[0]![1]!];
    expect(sights.at((a.x + b.x) / 2, (a.y + b.y) / 2).map((h) => h.id)).toContain(river.id);
    expect(river.district).toBe('');
    // a region holds its neighbourhoods: from the middle of the district one of them
    const mid = world.extent;
    expect(sights.at((mid.minX + mid.maxX) / 2, (mid.minY + mid.maxY) / 2).filter((h) => h.kind === 'region')).toHaveLength(1);
  });

  it('knows what each neighbourhood holds, and tells a page the same counts', () => {
    const home = districts().at((world.extent.minX + world.extent.maxX) / 2, (world.extent.minY + world.extent.maxY) / 2)!;
    expect(sights.streetsIn(home.id)).toBeGreaterThan(5);
    const told = Sights.fromTold(JSON.parse(JSON.stringify(sights.tell())) as SightsTold);
    for (const k of ['park', 'monument', 'metro', 'region'] as const) expect(told.count(k), k).toBe(of(k).length);
    expect(told.sightsIn(home.id)).toBe(sights.of(home.id).length);
    expect(told.streetsIn(home.id)).toBe(sights.streetsIn(home.id));
    expect(told.at(home.minX, home.minY)).toHaveLength(0);
  });

  it('notes a sight a player on foot comes to, once, and tells their bus', () => {
    const g = new Game(world, new AudioSynth(), 7);
    g.sights.load(SIGHTS, world.roads);
    const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    me.state = 'playing';
    me.vehicleUse.leave(true);
    for (let i = 0; i < 30; i++) g.step(1 / 60);
    const heard: string[] = [];
    me.bus.on('SEEN', (e) => heard.push(`${e.kind}:${e.id}`));
    const b = world.bounds;
    const m = of('monument').find((s) => b.minX + 50 * M < s.x && s.x < b.maxX - 50 * M && b.minY + 50 * M < s.y && s.y < b.maxY - 50 * M)!;
    expect(m).toBeTruthy();
    for (let i = 0; i < 60; i++) {
      me.player.place(m.x, m.y, 0);
      g.step(1 / 60);
    }
    expect(me.stats.seen.monument).toEqual([m.id]);
    expect(heard.filter((h) => h === `monument:${m.id}`)).toHaveLength(1);
    expect(me.stats.seen.region?.length).toBeGreaterThan(0);
  });
});
