// What a player has and keeps (`ITEMS` in src/data/items.ts, `game/Inventory.ts`): a thing
// had once is theirs only once, what is counted is used up one at a time, and what saves
// kept before the inventory (the flags `arms`, `gear`, `cocoa`, `insurance`) reads the same.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M } from '../src/core/math';
import { parseSave } from '../src/core/SaveSystem';
import { THROWERS, getThrower } from '../src/data/frost';
import { INSURANCE, INVENTORY_TABS, ITEMS, ITEM_KINDS, MOST_OF_ONE } from '../src/data/items';
import { TOUCH, TOUCH_BUTTONS } from '../src/data/phone';
import { SHOP_BY_ID } from '../src/data/shops';
import { WORLD_CONFIG } from '../src/data/world';
import { Game } from '../src/Game';
import { runAction } from '../src/game/Actions';
import { WAYPOINT_REACH } from '../src/game/Gps';
import { isIntent, playIntent } from '../src/game/Intents';
import { Inventory } from '../src/game/Inventory';
import { CAR_CHOICE, ITEM_CHOICE } from '../src/game/PausePage';
import type { Slot } from '../src/game/Slot';
import { COLOURS, TAKEN_OFF } from '../src/game/Wardrobe';
import { shopDialogId } from '../src/systems/shopDialog';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

type Flags = Record<string, string | number | boolean>;
const ids = (inv: Inventory, kind: Parameters<Inventory['of']>[0]): string[] => inv.of(kind).map((d) => d.id);

describe('the inventory, on the flags of a save alone', () => {
  it('everyone has snowballs and nothing else', () => {
    const inv = new Inventory({ flags: {} });
    expect(ids(inv, 'thrower')).toEqual(['snowball']);
    expect(ids(inv, 'wear')).toEqual([]);
    expect(ids(inv, 'supply')).toEqual([]);
    expect(inv.full('snowball')).toBe(true);
    expect(inv.take('snowball')).toBe(false);
  });

  it('a thing had once is theirs once: got again it is refused, in the order got', () => {
    const host = { flags: {} as Flags };
    const inv = new Inventory(host);
    expect(inv.add('iceberg')).toBe(true);
    expect(inv.add('flake')).toBe(true);
    expect(inv.add('iceberg')).toBe(false);
    expect(inv.add('jacket')).toBe(true);
    expect(inv.add('jacket', 3)).toBe(false);
    expect(ids(inv, 'thrower')).toEqual(['snowball', 'iceberg', 'flake']);
    expect(inv.count('iceberg')).toBe(1);
    expect(inv.full('iceberg')).toBe(true);
    expect(inv.full('blizzard')).toBe(false);
    expect(host.flags).toEqual({ arms: 'iceberg,flake', gear: 'jacket' });
    expect(inv.take('iceberg')).toBe(true);
    expect(inv.take('iceberg')).toBe(false);
    expect(inv.take('flake')).toBe(true);
    expect(host.flags).toEqual({ gear: 'jacket' });
  });

  it('what is counted is had many of, and used up one at a time', () => {
    const host = { flags: {} as Flags };
    const inv = new Inventory(host);
    expect(inv.add('cocoa')).toBe(true);
    expect(inv.add('cocoa', 2)).toBe(true);
    expect(inv.count('cocoa')).toBe(3);
    expect(inv.full('cocoa')).toBe(false);
    expect(ids(inv, 'supply')).toEqual(['cocoa']);
    expect(inv.take('cocoa', 4)).toBe(false);
    expect(inv.take('cocoa', 2)).toBe(true);
    expect(host.flags).toEqual({ cocoa: 1 });
    expect(inv.take('cocoa')).toBe(true);
    expect(host.flags).toEqual({});
    // never more than a player can carry
    expect(inv.add('cocoa', 500)).toBe(true);
    expect(inv.count('cocoa')).toBe(MOST_OF_ONE);
    expect(inv.full('cocoa')).toBe(true);
    expect(inv.add('cocoa')).toBe(false);
  });

  it('reads what saves kept before it, and nothing a save made up', () => {
    const inv = new Inventory({ flags: { arms: 'blizzard,iceberg', gear: 'jacket,gloves', cocoa: 2, insurance: 1 } });
    expect(ids(inv, 'thrower')).toEqual(['snowball', 'blizzard', 'iceberg']);
    expect(ids(inv, 'wear')).toEqual(['jacket', 'gloves']);
    expect(ids(inv, 'supply')).toEqual(['cocoa', INSURANCE]);
    expect(inv.count(INSURANCE)).toBe(1);
    // a thing of another kind, one twice, one nobody can have, what is no thing, a count that is no number
    const odd = new Inventory({ flags: { arms: 'jacket,flake,flake,police_frost,nothing,snowball,cocoa', gear: 7, cocoa: 'many', insurance: -3 } });
    expect(ids(odd, 'thrower')).toEqual(['snowball', 'flake']);
    expect(ids(odd, 'wear')).toEqual([]);
    expect(ids(odd, 'supply')).toEqual([]);
    expect(odd.add('nothing')).toBe(false);
    expect(odd.add('police_frost')).toBe(false);
  });

  it('follows the flags when they are told anew (a browser of the shared world)', () => {
    const host = { flags: { arms: 'flake' } as Flags };
    const inv = new Inventory(host);
    expect(ids(inv, 'thrower')).toEqual(['snowball', 'flake']);
    host.flags = { arms: 'flake,blizzard', cocoa: 1 };
    expect(ids(inv, 'thrower')).toEqual(['snowball', 'flake', 'blizzard']);
    expect(inv.count('cocoa')).toBe(1);
  });

  it('is kept by a save as it is', () => {
    const host = { flags: {} as Flags };
    const inv = new Inventory(host);
    for (const d of ITEMS) inv.add(d.id, 2);
    const back = new Inventory({ flags: parseSave(JSON.parse(JSON.stringify({ version: 1, cash: 0, flags: host.flags })))!.flags });
    for (const d of ITEMS) expect(back.count(d.id), d.id).toBe(d.many ? 2 : 1);
  });
});

describe('the registry of items', () => {
  it('names every thing once, and no thing by a flag the save keeps something else under', () => {
    const flags = new Set(['icePlay', 'questMemory', TAKEN_OFF, COLOURS, ...Object.values(ITEM_KINDS).map((k) => k.flag)]);
    expect(new Set(ITEMS.map((d) => d.id)).size).toBe(ITEMS.length);
    for (const d of ITEMS) {
      expect(flags.has(d.id), `${d.id} is a flag of the save`).toBe(false);
      expect(d.name, d.id).not.toBe('');
      expect(d.blurb, `${d.id} says what it does`).not.toBe('');
      expect(d.given && d.many, `${d.id}: what everyone has is not counted`).toBeFalsy();
    }
    // a kind's whole list fits in a flag: a save drops a longer string (`cleanFlags`)
    for (const kind of Object.keys(ITEM_KINDS)) expect(ITEMS.filter((d) => d.kind === kind && !d.many).map((d) => d.id).join(',').length, kind).toBeLessThanOrEqual(200);
  });

  it('holds every thrower a player can have, and none that only officers carry', () => {
    expect(ITEMS.filter((d) => d.kind === 'thrower').map((d) => d.id)).toEqual(THROWERS.filter((t) => !t.service).map((t) => t.id));
    for (const t of THROWERS) if (t.service) expect(t.price, `${t.id} is never sold`).toBe(0);
  });
});

describe('the inventory in the game', () => {
  const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
  const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');
  const alone = (): { g: Game; s: Slot } => {
    const g = new Game(world, new AudioSynth(), 5);
    const s = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    s.state = 'playing';
    return { g, s };
  };

  it('a blaster given is in hand and loaded; given again it is one still', () => {
    const { s } = alone();
    runAction(s, { do: 'giveItem', id: 'blizzard' });
    expect(s.arsenal.held).toBe('blizzard');
    s.arsenal.loads['blizzard'] = 3;
    runAction(s, { do: 'giveItem', id: 'flake' });
    runAction(s, { do: 'giveItem', id: 'blizzard' });
    expect(s.arsenal.held).toBe('blizzard');
    expect(s.arsenal.load).toBe(getThrower('blizzard').load);
    expect(s.arsenal.owned).toEqual(['snowball', 'blizzard', 'flake']);
    // what no player can have is given to none
    runAction(s, { do: 'giveItem', id: 'police_frost' });
    runAction(s, { do: 'giveItem', id: 'nothing' });
    expect(s.arsenal.owned).toEqual(['snowball', 'blizzard', 'flake']);
    expect(s.arsenal.held).toBe('blizzard');
  });

  it('what is worn works from the moment it is given; cups are counted', () => {
    const { s } = alone();
    runAction(s, { do: 'giveItem', id: 'jacket' });
    expect(s.coldTaken).toBeLessThan(1);
    const taken = s.coldTaken;
    runAction(s, { do: 'giveItem', id: 'jacket' });
    expect(s.coldTaken).toBe(taken);
    expect(s.inventory.count('jacket')).toBe(1);
    runAction(s, { do: 'giveItem', id: 'cocoa', n: 3 });
    runAction(s, { do: 'giveItem', id: 'cocoa' });
    expect(s.arsenal.cups).toBe(4);
  });

  it('a hospital stay paid ahead is used up there, and the money stays', () => {
    const { g, s } = alone();
    runAction(s, { do: 'insure', times: 2 });
    expect(s.inventory.count(INSURANCE)).toBe(2);
    s.player.cash = 1000;
    s.life.damage(1e6, 'test');
    for (let t = 0; t < 20 && s.life.downKind; t += 1 / 60) g.step(1 / 60);
    expect(s.life.downKind).toBe('');
    expect(s.player.cash).toBe(1000);
    expect(s.inventory.count(INSURANCE)).toBe(1);
    expect(WORLD_CONFIG.deathCashLoss).toBeGreaterThan(0);
  });

  it("at Пламен's a blaster and a jacket are sold once, a cup of cocoa until no more can be carried", () => {
    const { s } = alone();
    const shop = SHOP_BY_ID['plamen']!;
    const d = s.dialog;
    /** Asks for `id` at its counter; the node the seller answers with. */
    const ask = (id: string): string => {
      const it = shop.items.find((o) => o.id === id)!;
      if (!d.active) d.start(shopDialogId(shop.id));
      // (a counter is a press away; a word before the shelf comes back is gone past)
      while (!d.awaitingChoice) d.advance();
      expect(d.choose(d.choices.findIndex((c) => c.next === 'g_' + it.group))).toBe(true);
      expect(d.choose(d.choices.findIndex((c) => c.next === 'got_' + it.id))).toBe(true);
      const said = d.nodeId.replace(new RegExp(`_${it.group}$`), '');
      return said;
    };
    s.player.cash = 10000;
    expect(ask('frost_flake')).toBe('got_frost_flake');
    const left = s.player.cash;
    expect(left).toBe(10000 - getThrower('flake').price);
    expect(ask('frost_flake')).toBe('owned');
    expect(s.player.cash).toBe(left);
    expect(ask('gear_jacket')).toBe('got_gear_jacket');
    expect(ask('gear_jacket')).toBe('owned');
    expect(ask('gear_cocoa')).toBe('got_gear_cocoa');
    expect(ask('gear_cocoa')).toBe('got_gear_cocoa');
    expect(s.arsenal.cups).toBe(2);
    expect(s.arsenal.owned).toEqual(['snowball', 'flake']);
    // one won before it was bought (an achievement's prize) is not sold either
    runAction(s, { do: 'giveItem', id: 'iceberg' });
    const before = s.player.cash;
    expect(ask('frost_iceberg')).toBe('owned');
    expect(s.player.cash).toBe(before);
    // a thing that is counted is sold until they carry all they can: then no more of it, and no money taken
    expect(ask('insurance')).toBe('got_insurance');
    expect(s.inventory.count(INSURANCE)).toBe(1);
    s.inventory.add(INSURANCE, MOST_OF_ONE);
    s.inventory.add('cocoa', MOST_OF_ONE);
    const full = s.player.cash;
    expect(ask('insurance')).toBe('full');
    expect(ask('gear_cocoa')).toBe('full');
    expect([s.player.cash, s.inventory.count(INSURANCE), s.arsenal.cups]).toEqual([full, MOST_OF_ONE, MOST_OF_ONE]);
  });

  it('a player who starts anew (their flags empty, as a new game leaves them) has nothing but snowballs', () => {
    const { s } = alone();
    runAction(s, { do: 'giveItem', id: 'iceberg' });
    runAction(s, { do: 'giveItem', id: 'gloves' });
    s.flags = {};
    s.reset();
    expect(s.arsenal.owned).toEqual(['snowball']);
    expect(s.inventory.of('wear')).toEqual([]);
    expect(s.arsenal.held).toBe('snowball');
  });
});

describe("the inventory's page", () => {
  const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
  const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');
  const playing = (): { g: Game; s: Slot } => {
    const g = new Game(world, new AudioSynth(), 5);
    const s = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    s.state = 'playing';
    return { g, s };
  };

  it('opened from play it goes back to play; from the pause screen, back to the pause screen', () => {
    const { s } = playing();
    s.page.show('inventory');
    expect([s.state, s.page.open, s.halted]).toEqual(['paused', 'inventory', true]);
    s.page.back();
    expect([s.state, s.page.open]).toEqual(['playing', '']);
    s.state = 'paused';
    expect(s.page.choose('inventory')).toBe(true);
    expect(s.page.choose('page_back')).toBe(true);
    expect([s.state, s.page.open]).toEqual(['paused', '']);
  });

  it('a card of a thrower they have takes it in hand; one they have not does nothing', () => {
    const { s } = playing();
    runAction(s, { do: 'giveItem', id: 'blizzard' });
    runAction(s, { do: 'giveItem', id: 'iceberg' });
    s.page.show('inventory');
    expect(s.page.choose(`${ITEM_CHOICE}blizzard`)).toBe(true);
    expect(s.arsenal.held).toBe('blizzard');
    s.page.choose(`${ITEM_CHOICE}flake`);
    s.page.choose(`${ITEM_CHOICE}police_frost`);
    s.page.choose(`${ITEM_CHOICE}jacket`);
    expect(s.arsenal.held).toBe('blizzard');
    expect(playIntent(s, { do: 'arm', id: 'snowball' })).toBe(true);
    expect(playIntent(s, { do: 'arm', id: 'snowball' })).toBe(false);
    // as the line carries it: a name, short, or none (the next one)
    expect(isIntent({ do: 'arm' })).toBe(true);
    expect(isIntent({ do: 'arm', id: 'iceberg' })).toBe(true);
    expect(isIntent({ do: 'arm', id: 7 })).toBe(false);
    expect(isIntent({ do: 'arm', id: 'x'.repeat(41) })).toBe(false);
  });

  it('has a tab for each kind and the cars, and turns the pages of a tab that holds many', () => {
    const { s } = playing();
    s.page.show('inventory');
    s.page.choose('bag_tab_99');
    expect(INVENTORY_TABS[s.page.bag]!.id).toBe('cars');
    const p = s.player;
    for (let i = 0; i < 8; i++) s.garage.give('golf', { x: p.x + (i + 1) * 300, y: p.y, angle: 0 });
    s.page.rows = 6;
    s.page.choose('page_next');
    expect(s.page.first).toBe(6);
    s.page.choose('page_next');
    expect(s.page.first).toBe(6);
    s.page.choose('bag_tab_0');
    expect([s.page.bag, s.page.first]).toEqual([0, 0]);
    // every thing of the kind is a card: theirs first
    runAction(s, { do: 'giveItem', id: 'iceberg' });
    expect(s.inventory.all('thrower').map((d) => d.id).slice(0, 2)).toEqual(['snowball', 'iceberg']);
    expect(s.inventory.all('thrower').length).toBe(ITEMS.filter((d) => d.kind === 'thrower').length);
  });

  it("a card of a car puts the GPS's point on it, and pressed again takes it off", () => {
    const { s } = playing();
    const p = s.player;
    const car = s.garage.give('golf', { x: p.x + 4000, y: p.y + 1500, angle: 0 });
    s.page.show('inventory');
    expect(s.page.leadsTo(car.x, car.y)).toBe(false);
    expect(s.page.choose(`${CAR_CHOICE}0`)).toBe(true);
    expect(s.page.leadsTo(car.x, car.y)).toBe(true);
    s.page.choose(`${CAR_CHOICE}0`);
    expect(s.gps.waypoint).toBeNull();
    s.page.choose(`${CAR_CHOICE}7`);
    expect(s.gps.waypoint).toBeNull();
  });

  it('two cars parked side by side are two points for the GPS; one they stand by gets none', () => {
    const { s } = playing();
    const p = s.player;
    const one = s.garage.give('golf', { x: p.x + 4000, y: p.y + 1500, angle: 0 });
    const two = s.garage.give('golf', { x: p.x + 4000 + 6 * M, y: p.y + 1500, angle: 0 });
    expect(Math.hypot(one.x - two.x, one.y - two.y)).toBeLessThan(WAYPOINT_REACH * M);
    s.page.show('inventory');
    s.page.choose(`${CAR_CHOICE}0`);
    expect([s.page.leadsTo(one.x, one.y), s.page.leadsTo(two.x, two.y)]).toEqual([true, false]);
    // the other one's card moves the point to it: it does not take the first one's off
    s.page.choose(`${CAR_CHOICE}1`);
    expect([s.page.leadsTo(one.x, one.y), s.page.leadsTo(two.x, two.y)]).toEqual([false, true]);
    s.page.choose(`${CAR_CHOICE}1`);
    expect(s.gps.waypoint).toBeNull();
    // a point on a car they stand by would be reached, and gone, the step it was put
    expect(s.page.beside(one.x, one.y)).toBe(false);
    const body = s.focus();
    body.x = one.x + 5 * M;
    body.y = one.y;
    expect(s.page.beside(one.x, one.y)).toBe(true);
    s.page.choose(`${CAR_CHOICE}0`);
    expect(s.gps.waypoint).toBeNull();
  });

  it('turns back from a page that is no longer there to the last one that is', () => {
    const { s } = playing();
    const p = s.player;
    s.page.show('inventory');
    s.page.choose('bag_tab_99');
    for (let i = 0; i < 8; i++) s.garage.give('golf', { x: p.x + (i + 1) * 300, y: p.y, angle: 0 });
    s.page.rows = 3;
    s.page.choose('page_next');
    s.page.choose('page_next');
    expect(s.page.first).toBe(6);
    // five of them burn out under the page shown: what is left is one page
    for (const v of s.garage.cars.slice(0, 5)) v.alive = false;
    s.garage.update();
    s.page.choose('page_prev');
    expect(s.page.first).toBe(0);
  });

  it('on a phone its bag, and the way out of a car beside it, cover no other button', () => {
    for (const mode of ['car', 'plane', 'ride', 'foot'] as const) {
      const shown = TOUCH_BUTTONS.filter((b) => b.modes.includes(mode));
      expect(shown.some((b) => b.action === 'inventory'), mode).toBe(true);
      for (const [w, h] of [[640, 360], [667, 375], [844, 390], [915, 412], [1180, 820], [1024, 768], [1366, 1024]] as const) {
        const short = Math.min(w, h);
        const rect = (b: (typeof shown)[number]) => {
          const cx = b.from.endsWith('l') ? b.x * short : w - b.x * short,
            cy = b.from.startsWith('t') ? b.y * short : h - b.y * short;
          return { l: cx - (b.w * short) / 2, r: cx + (b.w * short) / 2, t: cy - (b.h * short) / 2, b: cy + (b.h * short) / 2 };
        };
        for (const a of shown.filter((b) => b.id === 'bag' || b.id === 'get_out' || b.id === 'warm')) {
          const ra = rect(a);
          // on a phone the two wide ones stay in the band the status at the top keeps (`StatusHud.objective`): never under the objective
          if (a.id !== 'bag' && short < TOUCH.hud.refHeight) expect(w - ra.l, `${mode} ${w}x${h}: ${a.id} in the middle`).toBeLessThanOrEqual((220 * short) / TOUCH.hud.refHeight + 30);
          for (const o of shown) {
            if (o === a) continue;
            const ro = rect(o);
            expect(ra.l >= ro.r || ra.r <= ro.l || ra.t >= ro.b || ra.b <= ro.t, `${mode} ${w}x${h}: ${a.id} over ${o.id}`).toBe(true);
          }
        }
      }
    }
  });
});
