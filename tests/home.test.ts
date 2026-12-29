// The player's home (data/home.ts, game/Home.ts): a flat of their own behind a door of the
// district, and the safe in it, whose money no arrest and no hospital takes.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M } from '../src/core/math';
import { parseSave } from '../src/core/SaveSystem';
import type { SaveData } from '../src/core/SaveSystem';
import { HOME } from '../src/data/home';
import { INTERIORS, PLACE_MARKS } from '../src/data/interiors';
import { TEXT } from '../src/data/text';
import { WORLD_CONFIG } from '../src/data/world';
import { Game } from '../src/Game';
import type { Slot } from '../src/game/Slot';
import { Seat } from '../src/net/Seat';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { roomToWorld } from '../src/world/RoomPlacement';
import type { Room } from '../src/world/RoomPlacement';
import { WorldMap } from '../src/world/WorldMap';

const osm = JSON.parse(readFileSync(fileURLToPath(new URL('../data/map/osm.json', import.meta.url)), 'utf8')) as OsmData;
const world = new WorldMap(parseOsm(osm), 'baked');

function play(): { g: Game; me: Slot; home: Room } {
  const g = new Game(world, new AudioSynth(), 7);
  const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  me.state = 'playing';
  me.vehicleUse.leave(true);
  return { g, me, home: g.rooms.list.find((r) => r.def.own && r.uses.length > 0)! };
}

/** In at the door and up to the safe, facing it. */
function toSafe(me: Slot, home: Room): void {
  me.indoors.enter(home);
  const safe = home.uses[0]!;
  const at = roomToWorld(home, safe.x, safe.z - safe.d / 2 - 0.6);
  me.player.place(at.x, at.y, home.inside.angle);
  me.interaction.updatePrompt();
}

/** Press the choice of the safe's card that reads `label`. */
function press(me: Slot, label: string): void {
  const i = me.dialog.choices.findIndex((c) => c.label === label);
  expect(i, `${label} among ${me.dialog.choices.map((c) => c.label).join(' | ')}`).toBeGreaterThanOrEqual(0);
  expect(me.dialog.choose(i)).toBe(true);
}

const saved = (me: Slot): SaveData => parseSave(JSON.parse(JSON.stringify({ ...me.session.data(), version: 1, savedAt: 1 })))!;
const T = TEXT.home.safe;

describe('the home (data)', () => {
  it('is one room of the players\' own, marked as a home, with a safe to use', () => {
    const homes = INTERIORS.filter((d) => d.own);
    expect(homes).toHaveLength(1);
    const home = homes[0]!;
    expect(home.mark).toBe('home');
    expect(PLACE_MARKS.home.label).toBeTruthy();
    expect(home.props.filter((p) => p.use === 'safe')).toHaveLength(1);
    expect(home.staff).toEqual([]);
    for (const p of home.props) if (p.use) expect(TEXT.prompt.use[p.use]).toBeTruthy();
  });

  it('stands in a real block of the district, its door out on open ground, a short walk from the booth of the neighbourhood', () => {
    const { g, home } = play();
    expect(world.isInsideBuilding(home.inside.x, home.inside.y)).toBe(true);
    expect(world.isInsideBuilding(home.outside.x, home.outside.y)).toBe(false);
    const phone = Math.min(...g.booths.map((ph) => Math.hypot(ph.x - home.outside.x, ph.y - home.outside.y)));
    expect(g.booths.length).toBeGreaterThan(0);
    expect(phone / M).toBeLessThan(250);
    // the safe can be walked up to: the spot before it is free
    const safe = home.uses[0]!;
    const before = { x: safe.x, z: safe.z - safe.d / 2 - 0.6 };
    expect(home.solids.some((s) => before.x > s.x0 && before.x < s.x1 && before.z > s.z0 && before.z < s.z1)).toBe(false);
  });
});

describe('the safe at home', () => {
  it('opens with the interact key by it: money goes in and comes out, a press each, and the card keeps up', () => {
    const { me, home } = play();
    me.player.cash = 3400;
    toSafe(me, home);
    expect(me.interaction.prompt).toBe(TEXT.prompt.use.safe);
    me.interaction.interact();
    expect(me.dialog.active).toBe(true);
    expect(me.dialog.awaitingChoice).toBe(true);
    expect(me.dialog.visibleText).toBe(T.holds(3400, 0));
    // every row is there, in its place, whatever the money is
    const rows = (cash: number, safe: number): string[] => [T.putAll(cash), ...HOME.safe.put.map(T.put), ...HOME.safe.take.map(T.take), T.takeAll(safe), T.close];
    expect(me.dialog.choices.map((c) => c.label)).toEqual(rows(3400, 0));

    press(me, T.put(1000));
    expect([me.player.cash, me.home.safe]).toEqual([2400, 1000]);
    expect(me.dialog.active).toBe(true);
    expect(me.dialog.visibleText).toBe(T.holds(2400, 1000));
    expect(me.dialog.choices.map((c) => c.label)).toEqual(rows(2400, 1000));
    press(me, T.putAll(2400));
    expect([me.player.cash, me.home.safe]).toEqual([0, 3400]);
    press(me, T.take(1000));
    expect([me.player.cash, me.home.safe]).toEqual([1000, 2400]);
    press(me, T.takeAll(2400));
    expect([me.player.cash, me.home.safe]).toEqual([3400, 0]);
    press(me, T.close);
    expect(me.dialog.active).toBe(false);
  });

  it('a row pressed again never means something else: what cannot be done does nothing', () => {
    const { me, home } = play();
    me.player.cash = 3400;
    toSafe(me, home);
    me.interaction.interact();
    // everything in, twice running: the second press finds nothing more to put in, and takes nothing out
    expect(me.dialog.choose(0)).toBe(true);
    expect(me.dialog.choose(0)).toBe(true);
    expect([me.player.cash, me.home.safe]).toEqual([0, 3400]);
    me.home.take(2500);
    // a thousand in, three times with $2500: the third has no thousand left and does not turn into a withdrawal
    const put = me.dialog.choices.findIndex((c) => c.label === T.put(1000));
    for (let i = 0; i < 3; i++) expect(me.dialog.choose(put)).toBe(true);
    expect([me.player.cash, me.home.safe]).toEqual([500, 2900]);
    // nor does a sum the safe does not hold come out as less
    const take = me.dialog.choices.findIndex((c) => c.label === T.take(5000));
    expect(me.dialog.choose(take)).toBe(true);
    expect([me.player.cash, me.home.safe]).toEqual([500, 2900]);
    expect(me.dialog.active).toBe(true);
  });

  it('keeps up with money that comes while it is open, and closes when its player is carried off', () => {
    const { g, me, home } = play();
    me.player.cash = 2500;
    toSafe(me, home);
    me.interaction.interact();
    me.addCash(250);
    g.step(1 / 60);
    expect(me.dialog.visibleText).toBe(T.holds(Math.floor(me.player.cash), 0));
    expect(me.dialog.awaitingChoice).toBe(true);
    // everything is everything there is at the press, not at the opening
    expect(me.dialog.choose(0)).toBe(true);
    expect(me.player.cash).toBe(0);
    expect(me.home.safe).toBeGreaterThanOrEqual(2750);
    const kept = me.home.safe;
    me.life.busted();
    g.step(1 / 60);
    expect(me.dialog.active).toBe(false);
    expect(me.home.safe).toBe(kept);
  });

  it('never makes or loses money, and moving it is not earning it', () => {
    const { me } = play();
    me.player.cash = 500;
    const earned = me.stats.n.cash ?? 0;
    expect(me.home.put(2000)).toBe(500);
    expect(me.home.put(1)).toBe(0);
    expect(me.home.take(120.9)).toBe(120);
    expect(me.home.take(1e9)).toBe(380);
    expect(me.home.take(5)).toBe(0);
    // a sum below nothing moves nothing the other way
    me.home.put(300);
    expect(me.home.put(-50)).toBe(0);
    expect(me.home.take(-50)).toBe(0);
    expect(me.home.put(Number.NaN)).toBe(0);
    expect([me.player.cash, me.home.safe]).toEqual([200, 300]);
    expect(me.stats.n.cash ?? 0).toBe(earned);
  });

  it('is not used from the street, nor from across the room', () => {
    const { me, home } = play();
    me.interaction.updatePrompt();
    expect(me.indoors.thingAt()).toBeNull();
    me.indoors.enter(home);
    me.interaction.updatePrompt();
    expect(me.interaction.prompt).not.toBe(TEXT.prompt.use.safe);
  });

  it('keeps its money through an arrest and a stay in hospital: only the pocket pays', () => {
    for (const kind of ['busted', 'dead'] as const) {
      const { g, me } = play();
      me.player.cash = 9000;
      me.home.put(8000);
      me.wanted.level = 3;
      if (kind === 'busted') me.life.busted();
      else me.life.damage(1e6, 'test');
      for (let t = 0; t < 60 * 20 && me.life.downKind; t++) g.step(1 / 60);
      expect(me.life.downKind).toBe('');
      expect(me.home.safe, kind).toBe(8000);
      expect(me.player.cash, kind).toBeLessThan(1000);
    }
  });

  it('does not bring the money that comes by itself back once it is put away', () => {
    const { me } = play();
    const { upTo } = WORLD_CONFIG.income;
    me.player.cash = upTo;
    me.home.put(upTo);
    for (let t = 0; t < 5; t++) me.income.update(1);
    expect(me.player.cash).toBe(0);
    // (with an empty safe it would)
    me.home.take(upTo);
    me.player.cash = 0;
    for (let t = 0; t < 5; t++) me.income.update(1);
    expect(me.player.cash).toBeGreaterThan(0);
  });

  it('is kept in the save and comes back; an empty one is not kept, and a save\'s nonsense is not money', () => {
    const { me } = play();
    expect(saved(me).home).toBeUndefined();
    me.player.cash = 700;
    me.home.put(650);
    const save = saved(me);
    expect(save.home).toEqual({ safe: 650 });
    expect(save.cash).toBe(50);
    const fresh = play().me;
    fresh.session.restore(save);
    expect([fresh.player.cash, fresh.home.safe]).toEqual([50, 650]);
    // a new game starts with an empty safe
    fresh.reset();
    expect(fresh.home.safe).toBe(0);
    const base = { ...me.session.data(), version: 1, savedAt: 1 };
    for (const home of [{ safe: -5 }, { safe: 'много' }, { safe: Number.NaN }, { safe: 0 }, 7, null, []]) expect(parseSave({ ...base, home })!.home, JSON.stringify(home)).toBeUndefined();
    expect(parseSave({ ...base, home: { safe: 12.6, gold: 1 } })!.home).toEqual({ safe: 13 });
    // a save from before there was a home
    const { home: _none, ...old } = base;
    expect(parseSave(old)!.home).toBeUndefined();
  });
});

describe('the home in the shared world', () => {
  it('tells a browser what is in its player\'s safe when that changes, and the card of the safe as it stands', () => {
    const g = new Game(world, new AudioSynth(), 7);
    g.shared = true;
    const seat = new Seat();
    seat.join(g, 'Ана', null, false, new Set());
    const s = seat.slot!;
    const news = () => ({ cues: [], booms: [], pops: [] });
    expect(seat.snapshot(g, news())!.me.safe).toBe(0);
    expect(seat.snapshot(g, news())!.me.safe).toBeUndefined();
    s.vehicleUse.leave(true);
    s.player.cash = 2500;
    toSafe(s, g.rooms.list.find((r) => r.def.own)!);
    s.interaction.interact();
    const open = seat.snapshot(g, news())!.me;
    expect(open.node?.text).toBe(T.holds(2500, 0));
    press(s, T.putAll(2500));
    const put = seat.snapshot(g, news())!.me;
    expect(put.safe).toBe(2500);
    expect(put.life[5]).toBe(0);
    // the card is laid out anew: the browser is sent it again
    expect(put.node?.text).toBe(T.holds(0, 2500));
    expect(put.dialog?.[3].length).toBe(put.node?.choices?.length);
  });
});
