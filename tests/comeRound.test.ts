// Coming round: out of the hospital or clinic nearest to where the player fell, out of the
// nearest police station after an arrest, and at the district's own spots where the map knows none.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M, dist } from '../src/core/math';
import { TEXT } from '../src/data/text';
import { CRIMES } from '../src/data/wanted';
import { WORLD_CONFIG } from '../src/data/world';
import { Game } from '../src/Game';
import { runAction } from '../src/game/Actions';
import type { Slot } from '../src/game/Slot';
import { parseOsm } from '../src/world/OsmParser';
import type { Landmark, OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const osm = JSON.parse(readFileSync(fileURLToPath(new URL('../data/map/osm.json', import.meta.url)), 'utf8')) as OsmData;
const world = new WorldMap(parseOsm(osm), 'baked');
const C = WORLD_CONFIG.comeRound;

function play(): { g: Game; me: Slot } {
  const g = new Game(world, new AudioSynth(), 7);
  const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  me.state = 'playing';
  me.vehicleUse.leave(true);
  return { g, me };
}

/** The player goes down at (x, y) and comes round; where, and what they are told (the banner's three lines). */
function down(kind: 'dead' | 'busted', x: number, y: number, before?: (me: Slot) => void): { x: number; y: number; told: string } {
  const { g, me } = play();
  me.player.place(x, y, 0);
  me.player.cash = 1000;
  before?.(me);
  if (kind === 'dead') me.life.damage(1e6, 'test');
  else me.life.busted();
  expect(me.life.downKind).toBe(kind);
  for (let t = 0; t < 60 * 20 && me.life.downKind; t++) g.step(1 / 60);
  expect(me.life.downKind).toBe('');
  const b = me.messages.banner!;
  expect(b).not.toBeNull();
  return { x: me.player.x, y: me.player.y, told: [b.title, b.subtitle, b.detail].join('\n') };
}

const healing = world.landmarks.filter((l) => l.name && C.dead.kinds.includes(l.kind));
const metres = (a: { x: number; y: number }, b: { x: number; y: number }): number => dist(a.x, a.y, b.x, b.y) / M;

describe('coming round', () => {
  it('the nearest of the map is no further than any other the player can get to', () => {
    const g = play().g;
    const b = world.bounds;
    for (const [fx, fy] of [[0.2, 0.2], [0.5, 0.5], [0.8, 0.3], [0.3, 0.8], [0.9, 0.9]] as const) {
      const at = { x: b.minX + (b.maxX - b.minX) * fx, y: b.minY + (b.maxY - b.minY) * fy };
      const p = g.places.nearest(C.dead.kinds, at.x, at.y, C.dead.within, 'curb')!;
      expect(p, `${fx} ${fy}`).not.toBeNull();
      expect(C.dead.kinds).toContain(p.kind);
      const lm = healing.find((l) => l.id === (p.spec.kind === 'landmark' ? p.spec.id : -1))!;
      // every one nearer than it is one nobody can get to: asked for alone, it is not found
      for (const o of healing) {
        if (metres(o, at) >= metres(lm, at)) continue;
        expect(g.places.nearest([o.kind], o.x, o.y, 1, 'curb')?.name, o.name).not.toBe(o.name);
      }
      // and never past how far it may look
      expect(g.places.nearest(C.dead.kinds, at.x, at.y, metres(lm, at) - 5, 'curb')?.name).not.toBe(p.name);
    }
  });

  it('knocked out at two ends of the district: out of two hospitals, each the one near there, and told its name', () => {
    const g = play().g;
    const b = world.bounds;
    const ends = [[0.2, 0.2], [0.9, 0.9]].map(([fx, fy]) => world.findSafeSpawn(b.minX + (b.maxX - b.minX) * fx!, b.minY + (b.maxY - b.minY) * fy!));
    const out = ends.map((e) => ({ e, want: g.places.nearest(C.dead.kinds, e.x, e.y, C.dead.within, 'curb')!, got: down('dead', e.x, e.y) }));
    for (const { want, got } of out) {
      expect(metres(got, want)).toBeLessThan(5);
      expect(got.told).toContain(want.label);
      expect(world.isInsideBuilding(got.x, got.y)).toBe(false);
    }
    expect(out[0]!.want.label).not.toBe(out[1]!.want.label);
    expect(metres(out[0]!.got, out[1]!.got)).toBeGreaterThan(500);
  });

  it('arrested where the map knows no police station: let go at the square, as before', () => {
    expect(world.landmarks.some((l) => l.name && C.busted.kinds.includes(l.kind))).toBe(false);
    const b = world.bounds;
    const e = world.findSafeSpawn(b.minX + (b.maxX - b.minX) * 0.8, b.minY + (b.maxY - b.minY) * 0.3);
    const square = world.resolveAnchor(C.busted.else);
    const got = down('busted', e.x, e.y);
    expect(metres(got, square)).toBeLessThan(5);
    expect(got.told).toContain(square.label);
  });

  it('arrested by a station of the map: let go there', () => {
    // a station of our own, by a real clinic's door (the district's map has none)
    const by = healing.find((l) => play().g.places.nearest([l.kind], l.x, l.y, 1, 'curb')?.name === l.name)!;
    const station: Landmark = { id: 987654321, name: '07 Районно управление', kind: C.busted.kinds[0]!, x: by.x, y: by.y, indoor: by.indoor };
    const withStation = new WorldMap({ ...parseOsm(osm), landmarks: [...parseOsm(osm).landmarks, station] }, 'baked');
    const g = new Game(withStation, new AudioSynth(), 7);
    const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    me.state = 'playing';
    me.vehicleUse.leave(true);
    const e = withStation.findSafeSpawn(by.x + 300 * M, by.y + 200 * M);
    me.player.place(e.x, e.y, 0);
    me.life.busted();
    for (let t = 0; t < 60 * 20 && me.life.downKind; t++) g.step(1 / 60);
    expect(metres(me.player, by)).toBeLessThan(120);
    expect(me.messages.banner!.subtitle).toContain(station.name);
  });

  it('is told in a banner: out of where, what had happened and what it cost', () => {
    const R = TEXT.hud.released;
    const b = world.bounds;
    const e = world.findSafeSpawn(b.minX + (b.maxX - b.minX) * 0.5, b.minY + (b.maxY - b.minY) * 0.5);
    const bill = Math.round(1000 * WORLD_CONFIG.deathCashLoss);
    const hurt = down('dead', e.x, e.y).told.split('\n');
    expect(hurt[0]).toBe(R.dead);
    expect(hurt[1]).toMatch(/^от ./);
    // a cause with no words of its own is still told, and the bill with it
    expect(hurt[2]).toBe(R.bill(R.hurt, bill));
    expect(R.bill(R.why['explosion']!, bill)).toContain(String(bill));
    // paid ahead: no bill
    expect(down('dead', e.x, e.y, (me) => runAction(me, { do: 'insure', times: 1 })).told.split('\n')[2]).toBe(R.insured(R.hurt));
    // arrested for the heaviest thing of the chase, whatever came after it
    const heavy = Object.keys(CRIMES).sort((x, y) => CRIMES[y]!.heat - CRIMES[x]!.heat);
    let bail = 0;
    const held = down('busted', e.x, e.y, (me) => {
      me.wanted.report(heavy[0]!, e.x, e.y);
      me.wanted.report(heavy[1]!, e.x, e.y);
      expect(me.wanted.charge).toBe(heavy[0]);
      me.player.cash = 50000;
      bail = me.wanted.response.fine;
    }).told.split('\n');
    expect(held[0]).toBe(R.busted);
    expect(bail).toBeGreaterThan(0);
    expect(held[2]).toBe(R.arrest(CRIMES[heavy[0]!]!.charge, bail));
    // and for nothing anyone saw: no charge is made up
    expect(down('busted', e.x, e.y).told.split('\n')[2]).toBe(R.arrest('', 0));
    // every crime has its words
    for (const [id, c] of Object.entries(CRIMES)) expect(c.charge, id).toMatch(/[а-я]{4}/);
  });
});
