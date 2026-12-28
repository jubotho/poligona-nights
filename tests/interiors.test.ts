import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { M } from '../src/core/math';
import { CHARACTER_BY_ID } from '../src/data/characters';
import type { Action } from '../src/data/actions';
import { CHAIN_HALLS } from '../src/data/chains';
import { INTERIORS } from '../src/data/interiors';
import type { InteriorDef } from '../src/data/interiors';
import { NPC_BY_ID } from '../src/data/npcs';
import { ITEM_BY_ID } from '../src/data/items';
import { SHOPS, SHOP_BY_ID } from '../src/data/shops';
import type { ShopDef } from '../src/data/shops';
import { VEHICLE_BY_ID } from '../src/data/vehicles';
import { DialogSystem } from '../src/systems/DialogSystem';
import type { DialogHost } from '../src/systems/DialogSystem';
import { ONE_SHELF, allDialogs, shopDialog, shopDialogId } from '../src/systems/shopDialog';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { collideInRoom, footprint, placeRoom, roomBox, roomToWorld, worldToRoom } from '../src/world/RoomPlacement';
import { WorldMap } from '../src/world/WorldMap';

const inside = (r: { x0: number; z0: number; x1: number; z1: number }, x: number, z: number, m = 0): boolean =>
  x >= r.x0 - m && x <= r.x1 + m && z >= r.z0 - m && z <= r.z1 + m;

/** A shop and a room of the tests' own, so the engine is checked whatever the game's content is. */
const SHOP: ShopDef = {
  id: 'test', seller: 'andy', greeting: 'Hi', poor: 'No money', bye: 'Bye',
  groups: [{ id: 'cars', label: 'Cars', line: 'Which?' }, { id: 'lives', label: 'Lives', line: 'Here' }],
  items: [
    { id: 'kit', group: 'lives', label: 'Kit', price: 100, action: { do: 'heal', amount: 100 }, line: 'There' },
    { id: 'golf', group: 'cars', label: 'Golf', price: 2400, action: { do: 'giveVehicle', vehicle: 'golf', at: { kind: 'rel', u: 0.5, v: 0.5 } }, line: 'Keys' },
    { id: 'coat', group: 'lives', label: 'Coat', price: 60, action: { do: 'giveItem', id: 'jacket' }, line: 'Warm' },
  ],
};
const ROOM: InteriorDef = {
  id: 'test', label: 'Test',
  at: { kind: 'landmark', name: 'Марвик', snap: 'none' },
  room: { w: 6, d: 5, h: 2.8, door: 1.2 },
  look: { floor: '#ccc', floor2: '#999', walls: '#eee', skirting: '#aaa', ceiling: '#fff', door: '#b00' },
  props: [{ kind: 'counter', x: 2, z: 3, w: 3, d: 0.6, h: 1, solid: true }],
  staff: [],
};

describe('Interiors and shops (data)', () => {
  it('keeps every prop and everyone who works there inside the room, the way in clear', () => {
    for (const def of [...INTERIORS, ...CHAIN_HALLS]) {
      const box = roomBox(def);
      expect(box.x0, def.id + ' door within the front wall').toBeLessThan(-0.5);
      expect(box.x1, def.id + ' door within the front wall').toBeGreaterThan(0.5);
      for (const wd of def.windows ?? []) {
        const len = wd.wall === 'front' || wd.wall === 'back' ? [box.x0, box.x1] : [box.z0, box.z1];
        expect(wd.from >= len[0]! && wd.to <= len[1]! && wd.from < wd.to, `${def.id} ${wd.wall} window within its wall`).toBe(true);
        if (wd.wall === 'front') expect(wd.from > 0.5 || wd.to < -0.5, def.id + ' window clear of the door').toBe(true);
      }
      for (const p of def.props) {
        const f = footprint(p);
        expect(inside(box, f.x0, f.z0, 0.01) && inside(box, f.x1, f.z1, 0.01), `${def.id} ${p.kind} at ${p.x},${p.z}`).toBe(true);
        expect((p.y ?? 0) + p.h, `${def.id} ${p.kind} under the ceiling`).toBeLessThanOrEqual(def.room.h);
      }
      const solids = def.props.filter((p) => p.solid).map(footprint);
      // you come in at (0, 0.9): nothing stands there
      for (const s of solids) expect(inside(s, 0, 0.9, 0.4), `${def.id}: the door is blocked`).toBe(false);
      for (const s of def.staff) {
        expect(NPC_BY_ID[s.npc], s.npc).toBeDefined();
        const who = `${def.id} ${s.character ?? s.npc} at ${s.x},${s.z}`;
        if (s.character) expect(CHARACTER_BY_ID[s.character], who).toBeDefined();
        if (s.shop) {
          expect(SHOP_BY_ID[s.shop], who).toBeDefined();
          expect(s.character, who + ': a seller is somebody').toBeDefined();
        }
        expect(inside(box, s.x, s.z), `${who} in the room`).toBe(true);
        for (const f of solids) expect(inside(f, s.x, s.z), `${who} inside furniture`).toBe(false);
      }
      for (const p of def.props) if (p.kind === 'menuboard') expect(SHOP_BY_ID[p.menu ?? ''], `${def.id} menu board: shop ${p.menu}`).toBeDefined();
    }
  });

  it('sells things that exist, each listed under one of the counters', () => {
    for (const shop of SHOPS) {
      expect(CHARACTER_BY_ID[shop.seller], shop.seller).toBeDefined();
      const groups = new Set(shop.groups.map((g) => g.id));
      for (const g of shop.groups) {
        const n = shop.items.filter((it) => it.group === g.id).length;
        expect(n, `${shop.id}.${g.id} items`).toBeGreaterThan(0);
        expect(n, `${shop.id}.${g.id} items on one shelf`).toBeLessThanOrEqual(ONE_SHELF);
      }
      for (const it of shop.items) {
        expect(groups.has(it.group), `${it.id} counter`).toBe(true);
        expect(it.price, it.id).toBeGreaterThan(0);
        if (it.action.do === 'giveVehicle') expect(VEHICLE_BY_ID[it.action.vehicle], it.action.vehicle).toBeDefined();
      }
    }
  });

  it('turns every shop into a conversation where every answer leads somewhere', () => {
    const all = allDialogs();
    for (const shop of SHOPS) {
      const d = all[shopDialogId(shop.id)]!;
      expect(d.nodes[d.start]).toBeDefined();
      for (const [id, n] of Object.entries(d.nodes)) {
        expect(CHARACTER_BY_ID[n.speaker], `${d.id}.${id} speaker`).toBeDefined();
        if (n.next) expect(d.nodes[n.next], `${d.id}.${id} → ${n.next}`).toBeDefined();
        for (const c of n.choices ?? []) {
          if (c.next) expect(d.nodes[c.next], `${d.id}.${id} → ${c.next}`).toBeDefined();
          if (c.price) expect(d.nodes[c.tooPoor ?? ''], `${d.id}.${id} short of money`).toBeDefined();
          if (c.item) {
            expect(ITEM_BY_ID.has(c.item), `${d.id}.${id} sells ${c.item}`).toBe(true);
            expect(d.nodes[c.owned ?? ''], `${d.id}.${id} had already`).toBeDefined();
          }
        }
      }
    }
  });
});

describe('Buying at a counter', () => {
  class Host implements DialogHost {
    cash = 0;
    bought: Action[] = [];
    /** Things to keep that this player has already. */
    has: string[] = [];
    runAction(a: Action): void {
      this.bought.push(a);
    }
    owns(item: string): boolean {
      return this.has.includes(item);
    }
    getFlag(): unknown {
      return undefined;
    }
    dialogBlip(): void {}
    dialogStarted(): void {}
    dialogEnded(): void {}
    pay(amount: number): boolean {
      if (this.cash < amount) return false;
      this.cash -= amount;
      return true;
    }
  }
  const shop = SHOP;
  const tree = shopDialog(shop);
  const item = shop.items[0]!;
  const at = (id: string): number => shop.items.findIndex((it) => it.id === id);
  const coat = shop.items[at('coat')]!;
  const open = (cash: number): { host: Host; d: DialogSystem } => {
    const host = new Host();
    host.cash = cash;
    const d = new DialogSystem(host, { [tree.id]: tree });
    d.start(tree.id);
    return { host, d };
  };

  it('has everything on the shelf at once: five things are five presses, no word waited for', () => {
    const { host, d } = open(item.price * 5 + 5);
    for (let i = 0; i < 5; i++) {
      expect(d.awaitingChoice).toBe(true);
      expect(d.choose(at(item.id))).toBe(true);
      expect(d.visibleText).toBe(item.line);
    }
    expect(host.cash).toBe(5);
    expect(host.bought).toEqual(Array(5).fill(item.action));
    // goodbye is the last answer, and nothing is waited for after it either
    expect(d.choose(d.choices.length - 1)).toBe(true);
    expect(d.active).toBe(false);
  });

  it('hands over a car with a word first: a press too many does not buy it twice', () => {
    const car = shop.items[at('golf')]!;
    const { host, d } = open(car.price * 2);
    expect(d.choose(at('golf'))).toBe(true);
    expect(d.choose(at('golf'))).toBe(false);
    expect(host.cash).toBe(car.price);
    d.advance();
    d.advance();
    expect(d.awaitingChoice).toBe(true);
  });

  it('sells a thing to keep once: asked again, the money stays and the seller says they have it', () => {
    const { host, d } = open(coat.price * 3);
    expect(d.choices[at('coat')]!.item).toBe('jacket');
    expect(d.choose(at('coat'))).toBe(true);
    expect(host.cash).toBe(coat.price * 2);
    host.has.push('jacket');
    expect(d.choose(at('coat'))).toBe(true);
    expect(d.nodeId).toBe('owned_all');
    expect(host.cash).toBe(coat.price * 2);
    expect(host.bought).toEqual([coat.action]);
  });

  it('sells nothing when the money is short, and the shelf stays', () => {
    const { host, d } = open(item.price - 1);
    expect(d.choose(at(item.id))).toBe(true);
    expect(host.cash).toBe(item.price - 1);
    expect(host.bought).toEqual([]);
    expect(d.nodeId).toBe('poor_all');
    expect(d.awaitingChoice).toBe(true);
  });

  it('of many things has a shelf for each counter, the others a press away', () => {
    const many = shopDialog({ ...shop, items: [...Array(ONE_SHELF + 1).keys()].map((n) => ({ ...item, id: `kit${n}`, group: n % 2 ? 'cars' : 'lives' })) });
    const d = new DialogSystem(new Host(), { [many.id]: many });
    d.start(many.id);
    const tabs = (): string[] => d.choices.filter((c) => !c.price && c.tone === 'ask').map((c) => (c.here ? `[${c.label}]` : c.label));
    expect(tabs()).toEqual(['[Cars]', 'Lives']);
    d.choose(d.choices.findIndex((c) => c.label === 'Lives'));
    expect(tabs()).toEqual(['Cars', '[Lives]']);
    expect(d.visibleText).toBe('Here');
  });
});

describe('Rooms on the real map', () => {
  const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
  const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');

  it('puts every room behind its real door, inside its real building', () => {
    for (const def of INTERIORS) {
      expect(world.locate(def.at), `${def.id} resolves by name`).not.toBeNull();
      const r = placeRoom(world, def);
      const box = roomBox(def);
      // the room's corners (a little in) are inside the building, the street outside the door is not
      for (const [x, z] of [[box.x0 + 0.3, 0.3], [box.x1 - 0.3, 0.3], [box.x0 + 0.3, box.z1 - 0.3], [box.x1 - 0.3, box.z1 - 0.3]] as const) {
        const p = roomToWorld(r, x, z);
        expect(world.isInsideBuilding(p.x, p.y), `${def.id} corner ${x},${z} in the building`).toBe(true);
      }
      expect(world.isInsideBuilding(r.outside.x, r.outside.y), `${def.id} way out`).toBe(false);
      expect(world.isInsideBuilding(r.inside.x, r.inside.y), `${def.id} way in`).toBe(true);
      expect(world.nav.nearestCore(r.outside.x, r.outside.y, 60 * M), `${def.id} near a road`).not.toBeNull();
    }
    // bought cars wait by a kerb out in the street
    for (const shop of SHOPS)
      for (const it of shop.items)
        if (it.action.do === 'giveVehicle') {
          const a = world.resolveAnchor(it.action.at);
          expect(world.locate(it.action.at), it.id).not.toBeNull();
          expect(world.isInsideBuilding(a.x, a.y), `${it.id} kerb`).toBe(false);
        }
  }, 30000);

  it('keeps people within the walls and out of the furniture', () => {
    const def = ROOM;
    const r = placeRoom(world, def);
    const box = roomBox(def);
    const e = { indoor: def.id, x: 0, y: 0, vx: 0, vy: 0, radius: 0.42 * M };
    // through the back wall
    Object.assign(e, roomToWorld(r, 0, def.room.d + 2));
    collideInRoom(r, e);
    let l = worldToRoom(r, e.x, e.y);
    expect(l.y).toBeLessThanOrEqual(box.z1 - 0.41);
    // into a solid prop
    const s = def.props.find((p) => p.solid)!;
    Object.assign(e, roomToWorld(r, s.x, s.z));
    collideInRoom(r, e);
    l = worldToRoom(r, e.x, e.y);
    expect(inside(footprint(s), l.x, l.y, 0.4)).toBe(false);
  });
});
