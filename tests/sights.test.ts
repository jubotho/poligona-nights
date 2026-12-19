import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M } from '../src/core/math';
import { Game } from '../src/Game';
import { isIntent } from '../src/game/Intents';
import { districts } from '../src/world/Districts';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { Sights } from '../src/world/Sights';
import type { SightsTold } from '../src/world/Sights';
import { WorldMap } from '../src/world/WorldMap';
import AREA from '../src/data/mapArea.json';
import { SIGHTS } from '../src/data/sightsData';
import { TEXT } from '../src/data/text';
import WRITTEN from '../src/data/sightTexts.json';
import BAKED from '../src/data/sightFacts.json';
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

  it('notes a sight a player on foot comes to, once, and tells their bus; a monument only by a picture of it, which the HUD urges while near', () => {
    const g = new Game(world, new AudioSynth(), 7);
    g.sights.load(SIGHTS, world.roads);
    const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    me.state = 'playing';
    me.vehicleUse.leave(true);
    for (let i = 0; i < 30; i++) g.step(1 / 60);
    const heard: string[] = [];
    me.bus.on('SEEN', (e) => heard.push(`${e.kind}:${e.id}`));
    const b = world.bounds;
    // one in the open: a camera 10 m off it on some side sees it with no wall between
    const clear = (x: number, y: number, yaw: number): boolean => {
      const cx = x - Math.cos(yaw) * 10 * M, cy = y - Math.sin(yaw) * 10 * M;
      return !world.isInsideBuilding(cx, cy) && !world.isInsideBuilding(x - Math.cos(yaw) * 6 * M, y - Math.sin(yaw) * 6 * M) && !world.raycast(cx, cy, x, y);
    };
    const yaws = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i * Math.PI) / 4);
    const m = of('monument').find((s) => b.minX + 50 * M < s.x && s.x < b.maxX - 50 * M && b.minY + 50 * M < s.y && s.y < b.maxY - 50 * M && yaws.some((a) => clear(s.x, s.y, a)))!;
    expect(m).toBeTruthy();
    const yaw = yaws.find((a) => clear(m.x, m.y, a))!;
    for (let i = 0; i < 60; i++) {
      me.player.place(m.x, m.y, 0);
      g.step(1 / 60);
    }
    expect(me.stats.seen.monument ?? []).toEqual([]);
    // near it, the HUD urges a picture of it, by its name
    expect(me.sightHint.now()).toMatchObject({ id: m.id, name: m.name, framed: false });
    expect(me.stats.seen.region?.length).toBeGreaterThan(0);
    // the hero 6 m before it, the camera behind them looking its way
    me.player.place(m.x - Math.cos(yaw) * 6 * M, m.y - Math.sin(yaw) * 6 * M, yaw);
    const snap = (a: number): boolean => {
      for (let i = 0; i < 20; i++) g.step(1 / 60);
      return me.sightseeing.snap(a, -0.2, 3.4);
    };
    // photo mode tells whether it is in the picture, as the shutter judges it
    expect(me.photo.tryOpen()).toBe(true);
    me.photo.pitch = -0.2;
    me.photo.dist = 3.4;
    me.photo.yaw = yaw;
    expect(me.sightHint.now()).toMatchObject({ id: m.id, framed: true });
    me.photo.yaw = yaw + Math.PI;
    expect(me.sightHint.now()?.framed).toBe(false);
    me.photo.close();
    // looking away from it: not in the picture
    expect(snap(yaw + Math.PI)).toBe(false);
    expect(snap(yaw + 1.2)).toBe(false);
    expect(me.stats.seen.monument ?? []).toEqual([]);
    expect(snap(yaw)).toBe(true);
    expect(me.stats.seen.monument).toEqual([m.id]);
    expect(me.sightHint.now()?.id).not.toBe(m.id);
    expect(heard.filter((h) => h === `monument:${m.id}`)).toHaveLength(1);
    // its card: its name, what it is, ОК
    expect(me.dialog.node?.card?.title).toBe(m.name);
    expect(me.dialog.node?.text.length).toBeGreaterThan(10);
    expect(me.dialog.choices.map((c) => c.label)).toEqual(['ОК']);
    me.dialog.end();
    // once: a second picture finds nothing new and opens no card
    expect(snap(yaw)).toBe(false);
    expect(me.dialog.active).toBe(false);
    // the next one photographed while someone talks to the player: found, its card waits for the talk to end
    const other = of('monument').find((x) => x.id !== m.id && b.minX < x.x && x.x < b.maxX && b.minY < x.y && x.y < b.maxY && yaws.some((a) => clear(x.x, x.y, a)))!;
    const yaw2 = yaws.find((a) => clear(other.x, other.y, a))!;
    me.player.place(other.x - Math.cos(yaw2) * 6 * M, other.y - Math.sin(yaw2) * 6 * M, yaw2);
    me.dialog.add({ id: 'chat', start: 'a', nodes: { a: { speaker: '', text: 'Здрасти' } } });
    me.dialog.start('chat');
    expect(snap(yaw2)).toBe(true);
    expect(me.stats.seen.monument).toContain(other.id);
    expect(me.dialog.node?.card).toBeUndefined();
    me.dialog.end();
    for (let i = 0; i < 3; i++) g.step(1 / 60);
    expect(me.dialog.node?.card?.title).toBe(other.name);
    me.dialog.end();
    // the shutter as it comes over the line: numbers, or nothing
    expect(isIntent({ do: 'snap', yaw: 1, pitch: 0, dist: 3 })).toBe(true);
    expect(isIntent({ do: 'snap', yaw: Number.NaN, pitch: 0, dist: 3 })).toBe(false);
    expect(isIntent({ do: 'snap', yaw: 1, pitch: 0 })).toBe(false);
  });

  it("puts photo mode's camera where the orbit rig does: pulled in by a wall, kept off it, so the picture sees what is before it", () => {
    const g = new Game(world, new AudioSynth(), 7);
    g.sights.load(SIGHTS, world.roads);
    const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    me.vehicleUse.leave(true);
    const b = world.bounds;
    let pulled = 0;
    for (let i = 0; i < 4000 && pulled < 300; i++) {
      const x = b.minX + ((i * 7919) % 1000) / 1000 * (b.maxX - b.minX),
        y = b.minY + ((i * 104729) % 997) / 997 * (b.maxY - b.minY),
        yaw = (i % 16) * (Math.PI / 8);
      if (world.isInsideBuilding(x, y)) continue;
      me.player.place(x, y, yaw);
      const back = 3.4 * Math.cos(-0.2) * M;
      if (!world.raycast(x, y, x - Math.cos(yaw) * back, y - Math.sin(yaw) * back)) continue;
      pulled++;
      const { eye } = me.sightseeing.camera(yaw, -0.2, 3.4);
      // looking past the hero, 8 m ahead of them: no wall at the lens
      const ahead = world.raycast(eye.x, eye.y, x + Math.cos(yaw) * 8 * M, y + Math.sin(yaw) * 8 * M);
      expect(ahead === null || ahead.t > 1e-3, `a wall at the lens at ${x.toFixed(0)}, ${y.toFixed(0)}`).toBe(true);
      expect(world.isInsideBuilding(eye.x, eye.y)).toBe(false);
    }
    expect(pulled).toBeGreaterThan(50);
  });

  it('tells what a monument is: who Dimitar Spisarevski was (written from the sources, over the Wikipedia the bake found)', () => {
    const g = new Game(world, new AudioSynth(), 7);
    g.sights.load(SIGHTS, world.roads);
    const it = [...g.sights.byId.values()].find((s) => s.kind === 'monument' && s.name === 'Димитър Списаревски')!;
    expect((BAKED as Record<string, { from?: string }>)[it.id]?.from).toBe('Димитър Списаревски');
    expect(it.from).toBe('');
    expect(it.text).toMatch(/летец/);
    // no stress marks, no letters the card's font may not have
    for (const s of g.sights.byId.values()) expect(s.text).not.toMatch(/[\u0300\u0301]|\p{L}ѐ|ѐ\p{L}/u);
    // the page is told where to draw their columns, not what they tell
    const told = g.sights.tell();
    expect(told.marks?.length).toBe(g.sights.count('monument'));
    expect(JSON.stringify(told)).not.toMatch(/летец/);
  });

  it('tells a monument with no article what is mapped of it: when it was put up, how tall, of what', () => {
    const g = new Game(world, new AudioSynth(), 7);
    g.sights.load(SIGHTS, world.roads);
    const it = g.sights.byId.get('n4722201300')!;
    expect(it.name).toBe('Паметник на българската авиация');
    expect(TEXT.sights.about(it.about!)).toBe('Открит е на 16 октомври 2012 г. Висок е 10,6 м, от бетон.');
    expect(TEXT.sights.about({ opened: '1926', material: 'bronze', artist: 'Андрей Николов' })).toBe('Открит е през 1926 г. Направен е от бронз. Автор: Андрей Николов.');
    // a material with no word is left out, not named in English
    expect(TEXT.sights.about({ material: 'plastic' })).toBe('');
    expect(JSON.stringify(g.sights.tell())).not.toMatch(/бетон|concrete/);
  });

  it('tells a card written by hand over the baked one, of a monument that is mapped', () => {
    const texts = (WRITTEN as { texts: Record<string, { name: string; text: string }> }).texts;
    const byId = new Map(SIGHTS.map((s) => [s.id, s]));
    for (const [id, t] of Object.entries(texts)) {
      const s = byId.get(id);
      expect(s?.kind, id).toBe('monument');
      expect(s?.name, id).toBe(t.name);
      expect(s?.text, id).toBe(t.text);
      expect(s?.from, id).toBe('');
      expect(t.text.length, id).toBeGreaterThan(80);
    }
    expect(byId.get('n4722201300')?.text).toMatch(/^Паметникът на авиацията/);
  });
});
