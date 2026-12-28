// Supermarkets and what they sell: a door for every branch of a chain on the map, food that is
// carried, eaten and works for a while (never more than two at once), the offer of the day, the
// gift, the peel cars skid on; and in the shared world what somebody ate is told to the others,
// and a browser moves its own hero by it as the server does.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M } from '../src/core/math';
import { CHAINS, CHAIN_HALLS, entranceOf } from '../src/data/chains';
import { EATING, FOODS, FOOD_BY_ID } from '../src/data/food';
import { PEEL } from '../src/data/frost';
import { PARACHUTE } from '../src/data/onFoot';
import { SHOP_BY_ID } from '../src/data/shops';
import { ON_FOOT } from '../src/data/onFoot';
import { Game } from '../src/Game';
import type { NetClient } from '../src/net/NetClient';
import type { ClientMsg, ServerMsg } from '../src/net/protocol';
import { Seat } from '../src/net/Seat';
import { SharedClient } from '../src/net/SharedClient';
import { playIntent } from '../src/game/Intents';
import type { Slot } from '../src/game/Slot';
import { offerOf, priceToday } from '../src/systems/offers';
import { shopDialogId } from '../src/systems/shopDialog';
import { branchesOn, chainOf } from '../src/world/ChainRooms';
import { project } from '../src/world/GeoProjection';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { interiorOf } from '../src/world/Rooms';
import { WorldMap } from '../src/world/WorldMap';

const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');
const DT = 1 / 60;

function alone(): { g: Game; s: Slot } {
  const g = new Game(world, new AudioSynth(), 5);
  const s = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  s.state = 'playing';
  if (s.player.vehicle) s.vehicleUse.leave(true);
  g.vehicles.length = 0;
  g.npcs.length = 0;
  g.rebuildGrids();
  const b = world.bounds;
  const r = world.nav.nearestEdge((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, 400 * M, (e) => e.from.core && e.to.core && e.road.width > 7 * M)!;
  s.player.place(r.x, r.y, Math.atan2(r.edge.dirY, r.edge.dirX));
  return { g, s };
}
const give = (s: Slot, ...ids: string[]): void => ids.forEach((id) => s.inventory.add(id));
const run = (g: Game, secs: number): void => {
  for (let t = 0; t < secs; t += DT) g.step(DT);
};
const foodWith = (key: string): string => FOODS.find((d) => d.boost && key in d.boost)!.id;

describe('the branches of the chains', () => {
  it('knows a shop of a chain from its car park, its offices and its neighbours', () => {
    expect(chainOf({ name: 'Lidl', kind: 'supermarket' })?.id).toBe('lidl');
    expect(chainOf({ name: 'Billa Mega Mall', kind: 'supermarket' })?.id).toBe('billa');
    expect(chainOf({ name: 'Kaufland', kind: 'building' })?.id).toBe('kaufland');
    for (const [name, kind] of [['Lidl', 'parking'], ['Кауфланд България - централа', 'building'], ['Billabong', 'supermarket']] as const) expect(chainOf({ name, kind })).toBeNull();
  });

  it('gives every one on the map a door in the street, apart from every other, and a room told by its id alone', () => {
    const { g } = alone();
    const branches = branchesOn(world);
    expect(branches.length).toBeGreaterThanOrEqual(5);
    const rooms = g.rooms.list.filter((r) => r.def.chain);
    expect(rooms.length).toBe(branches.length);
    for (const r of rooms) {
      expect(world.isInsideBuilding(r.outside.x, r.outside.y), r.def.id).toBe(false);
      expect(interiorOf(r.def.id)).toBe(r.def);
      expect(g.rooms.doorNear(r.outside.x, r.outside.y, 1.8 * M)).toBe(r);
      for (const o of g.rooms.list) if (o !== r) expect(Math.hypot(o.x - r.x, o.y - r.y), `${o.def.id} by ${r.def.id}`).toBeGreaterThan(4 * M);
    }
    expect(interiorOf('lidl_L_x')).toBeNull();
  });

  it('has its door by the real entrance where that is known, whichever wall is nearer to the shop', () => {
    const { g } = alone();
    let known = 0;
    for (const { place } of branchesOn(world)) {
      const real = entranceOf(place.id);
      if (!real) continue;
      known++;
      const r = g.rooms.list.find((o) => o.def.id.endsWith(`_${place.id}`))!;
      const p = project(real[0]!, real[1]!);
      expect(Math.hypot(r.x - p.x, r.y - p.y) / M, r.def.id).toBeLessThan(10.5);
    }
    expect(known).toBeGreaterThanOrEqual(2);
    // Billa in The Mall: on the side of the car park and Цариградско, not on the yard behind (the owner found it there)
    const mall = g.rooms.list.find((o) => o.def.id.endsWith('_10249381132'))!;
    expect(mall.outside.x).toBeLessThan(mall.x);
    expect(mall.outside.y).toBeGreaterThan(mall.y);
  });

  it('has a hall of every size, with someone at a till who sells', () => {
    expect(CHAIN_HALLS.length).toBe(CHAINS.length * 3);
    for (const h of CHAIN_HALLS) expect(h.staff.filter((p) => p.shop).map((p) => p.shop)).toEqual([h.chain]);
  });

  it('sells into the bag: the offer of the day is cheaper, and after three foods the fourth is a gift', () => {
    const { g, s } = alone();
    const r = g.rooms.list.find((o) => o.def.chain)!;
    const shop = SHOP_BY_ID[r.def.chain!]!;
    s.player.place(r.outside.x, r.outside.y, 0);
    s.indoors.enter(s.indoors.doorAt()!);
    expect(s.indoors.here).toBe(r);
    s.player.cash = 1000;
    const buy = (id: string): number => {
      const was = s.player.cash;
      s.dialog.start(shopDialogId(shop.id));
      s.dialog.choose(s.dialog.choices.findIndex((c) => c.item === id));
      s.dialog.end();
      return was - s.player.cash;
    };
    const offer = offerOf(shop.id, g.clock.day);
    expect(buy(offer.id)).toBe(Math.ceil(offer.price / 2));
    const other = FOODS.find((d) => d.id !== offer.id)!;
    expect(buy(other.id)).toBe(other.price);
    const count = (): number => FOODS.reduce((n, d) => n + s.inventory.count(d.id), 0);
    expect(count()).toBe(2);
    buy(other.id);
    expect(count()).toBe(4);
    // the same day is the same offer to everyone, and another day brings others
    expect(new Set([...Array(20).keys()].map((d) => offerOf(shop.id, d).id)).size).toBeGreaterThan(4);
    expect(priceToday({ label: '', tone: 'accept', price: 9 }, 0)).toBe(9);
  });
});

describe('eating', () => {
  it('takes one from the bag, gives health at once and a boost for its time', () => {
    const { g, s } = alone();
    const id = foodWith('jump');
    const d = FOOD_BY_ID.get(id)!;
    expect(s.eating.eat(id)).toBe(false);
    give(s, id, id);
    s.player.health = 50;
    expect(playIntent(s, { do: 'eat', id })).toBe(true);
    expect(s.inventory.count(id)).toBe(1);
    expect(s.player.health).toBe(50 + d.heal!);
    expect(s.player.boost.jump).toBe(d.boost!.jump);
    run(g, 5);
    // the same again starts its time anew, no more
    s.eating.eat(id);
    expect(s.eating.active).toHaveLength(1);
    expect(s.eating.active[0]!.left).toBeCloseTo(d.boost!.seconds, 1);
    s.eating.update(d.boost!.seconds + 1);
    expect(s.player.boost.jump).toBe(1);
    expect(s.eating.active).toHaveLength(0);
  });

  it('works two at once at most, and nothing eaten opens the parachute by a jump', () => {
    const { s } = alone();
    const boosts = FOODS.filter((d) => d.boost);
    for (const d of boosts) {
      give(s, d.id);
      s.player.frost.frozen = 0;
      expect(s.eating.eat(d.id), d.id).toBe(true);
      expect(s.eating.shown().filter((a) => !a.tired).length).toBeLessThanOrEqual(EATING.most);
      expect(s.player.boost.jump * ON_FOOT.jumpHeight).toBeLessThan(PARACHUTE.aloft);
    }
  });

  it('no wall is run through, however fast', () => {
    const { g, s } = alone();
    const fastest = FOODS.reduce((a, b) => ((b.boost?.run ?? 1) > (a.boost?.run ?? 1) ? b : a));
    let top = 0;
    for (let way = 0; way < 8; way++) {
      give(s, fastest.id);
      s.eating.eat(fastest.id);
      const a = (way * Math.PI) / 4;
      for (let i = 0; i < 240; i++) {
        // straight on, whatever is there
        s.player.vx = Math.cos(a) * ON_FOOT.run * fastest.boost!.run! * M;
        s.player.vy = Math.sin(a) * ON_FOOT.run * fastest.boost!.run! * M;
        g.step(DT);
        top = Math.max(top, Math.hypot(s.player.vx, s.player.vy) / M);
        expect(world.isInsideBuilding(s.player.x, s.player.y), `way ${way}, step ${i}`).toBe(false);
      }
    }
    expect(top).toBeGreaterThan(ON_FOOT.run * 2);
  });

  it('jumps higher and runs faster, and a slump comes after the drink', () => {
    const peak = (id?: string): number => {
      const { g, s } = alone();
      if (id) {
        give(s, id);
        s.eating.eat(id);
      }
      playIntent(s, { do: 'jump' });
      let top = 0;
      for (let i = 0; i < 60; i++) {
        g.step(DT);
        top = Math.max(top, s.player.z);
      }
      return top;
    };
    expect(peak(foodWith('jump')) / peak()).toBeGreaterThan(1.8);
    const { s } = alone();
    const d = FOODS.find((o) => o.boost?.slump)!;
    give(s, d.id);
    s.eating.eat(d.id);
    expect(s.player.boost.run).toBe(d.boost!.run);
    s.eating.update(d.boost!.seconds + 1);
    expect(s.player.boost.run).toBe(d.boost!.slump!.run);
    s.eating.update(d.boost!.slump!.seconds);
    expect(s.player.boost.run).toBe(1);
  });

  it('thaws, softens a blast, and is all gone after the hospital', () => {
    const { s } = alone();
    give(s, foodWith('thaws'), foodWith('most'), foodWith('regen'));
    s.player.frost.frozen = 3;
    // frozen, nothing else can be eaten
    expect(s.eating.eat(foodWith('regen'))).toBe(false);
    expect(s.eating.eat(foodWith('thaws'))).toBe(true);
    expect(s.player.frost.frozen).toBe(0);
    s.eating.eat(foodWith('most'));
    for (let i = 0; i < 5; i++) s.life.damage(400, 'explosion');
    expect(s.player.dead).toBe(false);
    expect(s.player.health).toBe(1);
    s.eating.reset();
    s.player.health = s.player.maxHealth;
    s.life.damage(400, 'explosion');
    expect(s.player.dead).toBe(true);
    expect(s.eating.active).toHaveLength(0);
  });

  it('leaves two boosts at work alone unless one is chosen, and the slump still comes after a drink pushed out', () => {
    const { s } = alone();
    const [a, b, c] = FOODS.filter((d) => d.boost && !d.boost.slump);
    const drink = FOODS.find((d) => d.boost?.slump)!;
    give(s, a!.id, b!.id, c!.id, drink.id);
    s.eating.eat(drink.id);
    s.eating.eat(a!.id);
    expect(s.eating.next()?.boost).toBeUndefined();
    s.eating.eat(b!.id);
    expect(s.eating.shown().find((o) => o.food === drink)?.tired).toBe(true);
    expect(s.player.boost.run).toBeLessThan((a!.boost!.run ?? 1) * (b!.boost!.run ?? 1) + 0.01);
  });

  it('keeps the cold off only while it works: not once pushed out, nor into a round of freeze tag', () => {
    const { s } = alone();
    const hot = foodWith('thaws');
    const others = FOODS.filter((d) => d.boost && !d.boost.thaws && d.boost.seconds > 30).slice(0, 2);
    give(s, hot, hot, ...others.map((d) => d.id));
    s.eating.eat(hot);
    expect(s.player.frost.immune).toBeGreaterThan(10);
    for (const d of others) s.eating.eat(d.id);
    expect(s.player.frost.immune).toBe(0);
    s.eating.reset();
    s.eating.eat(hot);
    s.eating.fairPlay();
    expect(s.player.frost.immune).toBe(0);
    expect(s.eating.active).toHaveLength(0);
  });

  it('is a bite at a time, and a peel never takes the place of ice', () => {
    const { g, s } = alone();
    const id = foodWith('jump');
    give(s, id, id);
    expect(playIntent(s, { do: 'eat', id })).toBe(true);
    expect(playIntent(s, { do: 'eat', id })).toBe(false);
    run(g, EATING.pause + 0.1);
    expect(playIntent(s, { do: 'eat', id })).toBe(true);
    g.ice.add(0, 0, 2 * M);
    for (let i = 0; i < PEEL.most + 5; i++) g.ice.add((i + 1) * 20 * M, 0, M, true);
    expect(g.ice.list.filter((p) => p.peel)).toHaveLength(PEEL.most);
    expect(g.ice.list.filter((p) => !p.peel)).toHaveLength(1);
  });

  it('keeps passers-by quiet, not the officers', () => {
    const { g, s } = alone();
    const p = s.player;
    const near = (type: string): void => {
      g.npcs.length = 0;
      g.spawnNpc(type, p.x + 5 * M, p.y, {});
      g.rebuildGrids();
    };
    const seen = (): boolean => (s.wanted as unknown as { witnessed(x: number, y: number): boolean }).witnessed(p.x, p.y);
    near('civilian');
    expect(seen()).toBe(true);
    give(s, foodWith('hushes'));
    s.eating.eat(foodWith('hushes'));
    expect(seen()).toBe(false);
    near('cop');
    expect(seen()).toBe(true);
  });

  it('leaves a peel, thrown behind, that turns a car over it and lies there a while', () => {
    const { g, s } = alone();
    const banana = FOODS.find((d) => d.leaves)!;
    give(s, banana.id);
    s.eating.eat(banana.id);
    expect(s.inventory.count(banana.leaves!)).toBe(1);
    expect(s.eating.eat(banana.leaves)).toBe(true);
    const peel = g.ice.list[0]!;
    expect(peel.peel).toBe(true);
    const car = g.spawnVehicle('m5', peel.x, peel.y, s.player.angle);
    car.vx = Math.cos(car.angle) * 15 * M;
    car.vy = Math.sin(car.angle) * 15 * M;
    g.rebuildGrids();
    let spin = 0;
    for (let i = 0; i < 20; i++) {
      g.physics.step(DT);
      spin = Math.max(spin, Math.abs(car.spin));
    }
    expect(spin).toBeGreaterThan(0.6);
  });
});

describe('eating in the shared world', () => {
  it('tells the others for a few seconds what was eaten, and the eater what still works; the peel comes as a peel', () => {
    const g = new Game(world, new AudioSynth(), 21);
    g.shared = true;
    g.resetWorld();
    const seats = ['Ана', 'Иво'].map((name) => {
      const seat = new Seat();
      seat.join(g, name, null, false, new Set());
      const c = new Game(world, new AudioSynth(), 1);
      c.shared = true;
      const me = c.addSlotAsIs({ input: new InputManager(null), audio: new AudioSynth(), id: seat.slot!.id });
      me.state = 'playing';
      const handlers: ((m: ServerMsg) => void)[] = [];
      const net = { onMessage: (h: (m: ServerMsg) => void) => handlers.push(h), send: (m: ClientMsg) => seat.receive(g, m) } as unknown as NetClient;
      new SharedClient(c, me, net, () => 0);
      const told = (): void => {
        const snap = structuredClone(seat.snapshot(g, { cues: [], booms: [], pops: [] })!);
        for (const h of handlers) h(snap);
      };
      return { c, me, slot: seat.slot!, told };
    });
    const [ana, ivo] = seats as [(typeof seats)[0], (typeof seats)[0]];
    if (ana.slot.player.vehicle) ana.slot.vehicleUse.leave(true);
    ivo.slot.player.place(ana.slot.player.x + 8 * M, ana.slot.player.y);
    const deliver = (): void => seats.forEach((o) => o.told());
    const banana = FOODS.find((d) => d.leaves)!;
    give(ana.slot, banana.id);
    expect(ana.slot.eating.eat(banana.id)).toBe(true);
    deliver();
    const seen = ivo.c.slots.find((o) => o.id === ana.slot.id)!;
    expect(seen.eating.told).toBe(banana.id);
    expect(ana.me.eating.active[0]).toMatchObject({ id: banana.id });
    expect(ana.me.player.boost).toEqual(ana.slot.player.boost);
    expect(ivo.me.eating.active).toHaveLength(0);
    // a few seconds on it is not said any more, and still works
    ana.slot.eating.update(EATING.told + 0.1);
    deliver();
    expect(seen.eating.told).toBe('');
    expect(ana.me.eating.active).toHaveLength(1);
    ana.slot.eating.eat(banana.leaves);
    deliver();
    // to the very end of it, the last moments told rounded: the page draws every one
    ana.slot.eating.update(ana.slot.eating.active[0]!.left - 3 / 60);
    for (let i = 0; i < 5; i++) {
      deliver();
      expect(() => ana.me.eating.shown()).not.toThrow();
      ana.slot.eating.update(1 / 60);
    }
    expect(ana.me.eating.active).toHaveLength(0);
    expect(ivo.c.ice.list[0]?.peel).toBe(true);
    ana.slot.eating.reset();
    deliver();
    expect(ana.me.player.boost.jump).toBe(1);
  });
});
