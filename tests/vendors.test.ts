// The ice-cream van: it stops for who waves at it, sells at its hatch, and waits while someone is served.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M } from '../src/core/math';
import { FOOD_BY_ID } from '../src/data/food';
import { TEXT } from '../src/data/text';
import { VEHICLES } from '../src/data/vehicles';
import { TUNES } from '../src/data/vendors';
import type { Vehicle } from '../src/entities/Vehicle';
import { makeBrain } from '../src/entities/Vehicle';
import { Game } from '../src/Game';
import type { Slot } from '../src/game/Slot';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const osm = JSON.parse(readFileSync(fileURLToPath(new URL('../data/map/osm.json', import.meta.url)), 'utf8')) as OsmData;
const map = new WorldMap(parseOsm(osm), 'baked');

/** The van setting off down a long street, a player on foot on the pavement ahead of it. */
function street(k: number): { g: Game; me: Slot; v: Vehicle } {
  const g = new Game(map, new AudioSynth(), 3);
  const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  me.state = 'playing';
  if (me.player.vehicle) me.vehicleUse.leave(true);
  const streets = map.nav.edges.filter((e) => e.traffic && e.road.level === 0 && e.length > 110 * M && e.road.cls === 'residential' && e.from.core && e.to.core);
  const e = streets[Math.floor(k * streets.length)]!;
  const at = (along: number, off: number): [number, number] => [e.from.x + e.dirX * along - e.dirY * off, e.from.y + e.dirY * along + e.dirX * off];
  const [x, y] = at(15 * M, e.road.width / 4);
  g.clearSpot(x, y);
  const v = g.spawnVehicle('icecream', x, y, Math.atan2(e.dirY, e.dirX));
  v.driver = 'ai';
  v.driverType = v.def.driver;
  v.brain = makeBrain('traffic');
  v.persistent = true;
  g.step(1 / 60);
  const [px, py] = at(34 * M, e.road.width / 2 + 1.5 * M);
  me.player.place(px, py, 0);
  return { g, me, v };
}

describe('a van that sells in the street', () => {
  it('has a food and a tune that exist', () => {
    for (const d of VEHICLES) {
      if (!d.vendor) continue;
      expect(d.round, d.id).toBeDefined();
      expect(FOOD_BY_ID.has(d.vendor.food), d.id).toBe(true);
      expect(TUNES[d.vendor.tune], d.id).toBeDefined();
    }
  });

  it('stops for who waves, sells at its hatch, waits, and drives on', () => {
    let sold = 0;
    for (const k of [0.2, 0.45, 0.7]) {
      const { g, me, v } = street(k);
      // on its own it would not stop here for long
      v.brain!.round!.left = 500 * M;
      g.rebuildGrids();
      me.interaction.updatePrompt();
      if (me.interaction.prompt !== TEXT.vendor.wave(v.def.name)) continue;
      me.interaction.interact();
      expect(v.brain!.round!.hailed).toBe(true);
      let t = 0;
      for (; t < 60 * 25 && !(v.brain!.round!.wait > 0); t++) g.step(1 / 60);
      if (!(v.brain!.round!.wait > 0)) continue;
      const hatch = v.localToWorld(v.def.vendor!.hatch * M, v.halfW + 1 * M);
      me.player.place(hatch.x, hatch.y, 0);
      g.rebuildGrids();
      me.interaction.updatePrompt();
      const food = FOOD_BY_ID.get(v.def.vendor!.food)!;
      expect(me.interaction.prompt).toBe(TEXT.vendor.buy(food.name, food.price));
      me.player.cash = food.price;
      me.interaction.interact();
      expect(me.inventory.count(food.id)).toBe(1);
      expect(me.player.cash).toBe(0);
      // no money, no ice cream
      me.interaction.interact();
      expect(me.inventory.count(food.id)).toBe(1);
      // it does not drive off under their nose, and goes on once they left
      for (t = 0; t < 60 * 20; t++) {
        me.player.place(hatch.x, hatch.y, 0);
        g.step(1 / 60);
      }
      expect(v.brain!.round!.wait).toBeGreaterThan(0);
      me.player.place(hatch.x + 25 * M, hatch.y + 25 * M, 0);
      for (t = 0; t < 60 * 4; t++) g.step(1 / 60);
      expect(v.brain!.round!.wait).toBeLessThanOrEqual(0);
      sold++;
    }
    expect(sold).toBeGreaterThanOrEqual(2);
  }, 60_000);
});
