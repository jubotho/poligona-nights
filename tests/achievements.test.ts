// Achievements: data (src/data/achievements.ts), the book of them all (game/AchievementBook.ts,
// with the ones made from the map) and a player earning them (game/Achievements.ts).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { parseSave } from '../src/core/SaveSystem';
import { ACHIEVEMENTS, ACHIEVEMENT_GROUPS } from '../src/data/achievements';
import { SIGHTS } from '../src/data/sightsData';
import { GIVEN_TITLES } from '../src/data/titles';
import { VEHICLE_BY_ID } from '../src/data/vehicles';
import { Game } from '../src/Game';
import { goalKey } from '../src/game/AchievementBook';
import { AchievementBook } from '../src/game/AchievementBook';
import { ACTIONS } from '../src/game/Actions';
import type { Slot } from '../src/game/Slot';
import { STAT_KEYS, knownStat } from '../src/game/Tally';
import { titleName, titlesOf } from '../src/game/Titles';
import { districts } from '../src/world/Districts';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { Sights, streetKey } from '../src/world/Sights';
import type { SightsTold } from '../src/world/Sights';
import { WorldMap } from '../src/world/WorldMap';
import { Snapshots } from '../src/net/snapshot';

const osm = JSON.parse(readFileSync(fileURLToPath(new URL('../data/map/osm.json', import.meta.url)), 'utf8')) as OsmData;
const world = new WorldMap(parseOsm(osm), 'baked');

function play(): { g: Game; me: Slot } {
  const g = new Game(world, new AudioSynth(), 7);
  g.sights.load(SIGHTS, world.roads);
  const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  me.state = 'playing';
  return { g, me };
}

function run(g: Game, seconds: number): void {
  for (let i = 0; i < seconds * 60; i++) {
    // the clock banners keep, as the game server moves it
    g.uiTime += 1 / 60;
    g.step(1 / 60);
    for (const s of g.slots) s.input.endFrame();
  }
}

describe('the achievements as data', () => {
  it('are each once, in a group of the page, named and said in Bulgarian, reading a stat that is counted', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    const groups = new Set(ACHIEVEMENT_GROUPS.map((g) => g.id));
    for (const a of ACHIEVEMENTS) {
      expect(groups.has(a.group), a.id).toBe(true);
      expect(a.name, a.id).toMatch(/[А-Яа-я]/);
      expect(a.text, a.id).toMatch(/[А-Яа-я]/);
      const [map, key] = goalKey(a.goal);
      if (map === 'seen') expect((STAT_KEYS.seen as readonly string[]).includes(key), a.id).toBe(true);
      else expect(knownStat(map, key), a.id).toBe(true);
    }
  });

  it('reward with verbs a quest has, and with cars that exist', () => {
    for (const a of ACHIEVEMENTS)
      for (const r of a.reward ?? []) {
        expect(ACTIONS[r.do], a.id).toBeTruthy();
        if (r.do === 'giveVehicle') expect(VEHICLE_BY_ID[r.vehicle], a.id).toBeTruthy();
      }
  });

  it('start with about sixty written', () => {
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(55);
  });
});

describe('the book of them all', () => {
  const sights = new Sights();
  sights.load(SIGHTS, world.roads);
  const book = new AchievementBook(sights);

  it('makes three for a neighbourhood with streets, one for every park and monument', () => {
    const hoods = districts().list;
    const parks = SIGHTS.filter((s) => s.kind === 'park').length;
    const monuments = SIGHTS.filter((s) => s.kind === 'monument').length;
    const withStreets = hoods.filter((d) => sights.streetsIn(d.id) >= 2).length;
    expect(withStreets).toBeGreaterThan(3);
    expect(book.list.length).toBe(ACHIEVEMENTS.length + hoods.length + 2 * withStreets + parks + monuments);
    expect(new Set(book.list.map((a) => a.id)).size).toBe(book.list.length);
    // the ones made from the map are said in Bulgarian too
    for (const a of book.list) expect(a.name, a.id).toMatch(/[А-Яа-я]/);
  });

  it('is the same on a page, built from what it is told', () => {
    const page = new AchievementBook(Sights.fromTold(JSON.parse(JSON.stringify(sights.tell())) as SightsTold));
    expect(page.list.map((a) => [a.id, a.name, book.need(a)])).toEqual(book.list.map((a) => [a.id, a.name, page.need(a)]));
    for (const a of book.list) expect(page.need(a), a.id).toBe(book.need(a));
    const all = book.get('city.metroAll')!;
    expect(book.need(all)).toBe(SIGHTS.filter((s) => s.kind === 'metro').length);
  });
});

describe('a player earning them', () => {
  it('earns one as its stat gets there, once: pays it, shows the banner, plays the sound', () => {
    const { g, me } = play();
    const audio = me.audio as AudioSynth & { achievement: () => void };
    let sounds = 0;
    audio.achievement = () => sounds++;
    // the neighbourhood the game starts in, earned as soon as it is named: its banner first
    run(g, 3);
    expect(me.achievements.has(`hood.in.${me.districtNotice.here}`)).toBe(true);
    run(g, 10);
    expect(me.messages.banner).toBeNull();
    sounds = 0;
    me.stats.n.drive = 999;
    run(g, 1);
    expect(me.achievements.has('road.km1')).toBe(false);
    const cash = me.player.cash;
    me.tally.add('drive', 2);
    run(g, 1);
    expect(me.achievements.has('road.km1')).toBe(true);
    expect(me.player.cash - cash).toBeGreaterThanOrEqual(100);
    expect(me.messages.banner?.subtitle).toContain('Първи километър');
    expect(me.messages.banner?.detail).toBe('Изкарай 1 км с кола');
    expect(sounds).toBe(1);
    me.tally.add('drive', 2);
    run(g, 5);
    expect(me.stats.seen.achievement!.filter((id) => id === 'road.km1')).toHaveLength(1);
  });

  it('earns those a save already reached on joining, told in one banner when they are many', () => {
    const { g, me } = play();
    me.stats = { n: { drive: 60_000, walk: 2000, taken: 30, jobs: 2 }, best: { speed: 210 }, seen: {} };
    run(g, 1);
    for (const id of ['road.km1', 'road.km50', 'road.walk1', 'mis.take1', 'mis.take25', 'work.job1', 'road.speed100', 'road.speed200'])
      expect(me.achievements.has(id), id).toBe(true);
    expect(me.messages.banner?.title).toMatch(/ПОСТИЖЕНИЯ/);
  });

  it('earns a park come to, and a car where one is promised', () => {
    const { g, me } = play();
    run(g, 1);
    const park = g.sights.named('park')[0]!;
    me.tally.found('park', park[0], '');
    me.tally.add('drive.of.cop', 100_000);
    run(g, 1);
    expect(me.achievements.has(`park.${park[0]}`)).toBe(true);
    expect(me.achievements.has('mis.cop100')).toBe(true);
    expect(me.garage.cars.some((v) => v.def.id === 'police')).toBe(true);
  });
});

describe('the achievements page (pause → ПОСТИЖЕНИЯ)', () => {
  it('opens, changes tabs and pages within the tab, and closes', () => {
    const { me } = play();
    const page = me.page;
    expect(page.choose('achievements')).toBe(true);
    expect(page.open).toBe('achievements');
    page.rows = 10;
    page.choose(`ach_tab_${ACHIEVEMENT_GROUPS.findIndex((g) => g.id === 'hoods')}`);
    const inTab = me.g.achievements.list.filter((a) => a.group === 'hoods').length;
    for (let i = 0; i < 200; i++) page.choose('page_next');
    expect(page.first).toBeLessThan(inTab);
    expect(page.first + page.rows).toBeGreaterThanOrEqual(inTab);
    page.choose('page_prev');
    expect(page.first).toBe(Math.max(0, page.first));
    page.choose('ach_tab_99');
    expect(page.tab).toBe(ACHIEVEMENT_GROUPS.length - 1);
    expect(page.first).toBe(0);
    expect(page.choose('resume')).toBe(false);
    expect(page.choose('page_back')).toBe(true);
    expect(page.open).toBe('');
  });
});

describe('what the review found', () => {
  it('parks a car it gives in a free spot, never in the car the player sits in or another given', () => {
    const { g, me } = play();
    run(g, 1);
    const home = me.player.vehicle!;
    me.tally.add('drive.of.cop', 100_000);
    me.tally.add('drive.of.cabbie', 20_000);
    run(g, 1);
    const given = me.garage.cars.filter((v) => v.def.id === 'police' || v.def.id === 'taxi');
    expect(given).toHaveLength(2);
    for (const v of given) expect(Math.hypot(v.x - home.x, v.y - home.y), v.def.id).toBeGreaterThan(6 * 14);
    expect(Math.hypot(given[0]!.x - given[1]!.x, given[0]!.y - given[1]!.y)).toBeGreaterThan(6 * 14);
  });

  it('counts the streets of a save from before they were counted by neighbourhood', () => {
    const { g, me } = play();
    run(g, 3);
    const d = me.districtNotice.here;
    const own = me.g.sights.streetsIn(d);
    expect(own).toBeGreaterThan(5);
    // the streets of the neighbourhood, as a stage-1 save kept them: no street.in
    const keys = world.roads
      .filter((r) => r.name && !r.foot)
      .map((r) => streetKey(r.name, d))
      .filter((k, i, all) => all.indexOf(k) === i && g.sights.streetIn(k) === d);
    me.stats = { n: { time: 10 }, best: {}, seen: { street: keys, district: [d] } };
    run(g, 1);
    expect(me.stats.n[`street.in.${d}`]).toBe(keys.length);
    expect(me.achievements.has(`hood.half.${d}`)).toBe(keys.length >= Math.ceil(own / 2));
  });

  it('keeps what was earned and found when a save is cut to size: the streets go first', () => {
    const book = new AchievementBook((() => {
      const s = new Sights();
      s.load(SIGHTS, world.roads);
      return s;
    })());
    const streets = Array.from({ length: 20_000 }, (_, i) => (i * 7919).toString(36).padStart(7, '0'));
    const save = {
      version: 1, cash: 10,
      stats: { n: {}, best: {}, seen: { street: streets, achievement: book.list.map((a) => a.id), monument: SIGHTS.filter((s) => s.kind === 'monument').map((s) => s.id) } },
    };
    const kept = parseSave(save)!.stats;
    expect(kept.seen.achievement).toHaveLength(book.list.length);
    expect(kept.seen.monument).toHaveLength(SIGHTS.filter((s) => s.kind === 'monument').length);
    expect(kept.seen.street!.length).toBeLessThan(streets.length);
  });
});

describe('telling a browser what was earned', () => {
  it('tells the stats in the snapshot right after one is earned, with the cash it paid', () => {
    const { g, me } = play();
    run(g, 3);
    const snaps = new Snapshots();
    const news = { cues: [], booms: [], pops: [] };
    snaps.build(g, me, 0, null, news, []);
    expect(snaps.build(g, me, 0, null, news, []).me.stats).toBeUndefined();
    me.tally.add('drive', 1500);
    run(g, 1);
    expect(me.achievements.has('road.km1')).toBe(true);
    expect(snaps.build(g, me, 0, null, news, []).me.stats?.seen?.achievement).toContain('road.km1');
  });
});

describe('a title: for all of a tab, under the player\'s name', () => {
  it('is taken only of one earned, kept in the save, dropped when the save never earned it', async () => {
    const { playIntent } = await import('../src/game/Intents');
    const { g, me } = play();
    run(g, 3);
    // one achievement alone is no title, though earned
    const hood = `hood.in.${me.districtNotice.here}`;
    expect(me.achievements.has(hood)).toBe(true);
    expect(playIntent(me, { do: 'title', id: hood })).toBe(false);
    me.tally.found('achievement', 'all.road', '');
    expect(playIntent(me, { do: 'title', id: 'all.air' })).toBe(false);
    expect(me.title).toBe('');
    expect(playIntent(me, { do: 'title', id: 'all.road' })).toBe(true);
    expect(me.title).toBe('all.road');
    // once a second at most: each change is painted again on every other page
    expect(playIntent(me, { do: 'title', id: '' })).toBe(false);
    expect(me.title).toBe('all.road');
    const kept = parseSave(JSON.parse(JSON.stringify({ ...me.session.data(), version: 1, savedAt: 1 })))!;
    expect(kept.title).toBe('all.road');
    // a save that says it goes by one it never earned goes by none
    const other = play();
    other.me.session.restore({ ...kept, stats: { n: {}, best: {}, seen: {} } });
    expect(other.me.title).toBe('');
    other.me.session.restore(kept);
    expect(other.me.title).toBe('all.road');
    other.me.session.restore({ ...kept, title: hood });
    expect(other.me.title).toBe('');
    run(g, 1.1);
    expect(playIntent(me, { do: 'title', id: '' })).toBe(true);
    expect(me.title).toBe('');
  });

  it('is told to the others when it changes, and to the player themself', () => {
    const { g, me } = play();
    const you = g.addSlot({ input: new InputManager(null), audio: new AudioSynth(), name: 'Боби' });
    you.state = 'playing';
    run(g, 3);
    const snaps = new Snapshots();
    const news = { cues: [], booms: [], pops: [] };
    const first = snaps.build(g, me, 0, null, news, []);
    expect(first.who?.map((r) => r.slice(0, 2))).toEqual([[you.id, '']]);
    expect(snaps.build(g, me, 0, null, news, []).who).toBeUndefined();
    you.title = `hood.in.${you.districtNotice.here}`;
    expect(snaps.build(g, me, 0, null, news, []).who?.map((r) => r.slice(0, 2))).toEqual([[you.id, you.title]]);
    const yours = new Snapshots();
    expect(yours.build(g, you, 0, null, news, []).me.title).toBe(you.title);
    expect(yours.build(g, you, 0, null, news, []).me.title).toBeUndefined();
  });
});

describe('a player\'s profile (pause → ИГРАЧИТЕ)', () => {
  it('is told to the others as it changes, now and then; a title chosen at once', async () => {
    const { NET } = await import('../src/data/net');
    const { PROFILE } = await import('../src/data/stats');
    const { g, me } = play();
    const you = g.addSlot({ input: new InputManager(null), audio: new AudioSynth(), name: 'Боби' });
    you.state = 'playing';
    run(g, 3);
    const snaps = new Snapshots();
    const news = { cues: [], booms: [], pops: [] };
    const build = () => snaps.build(g, me, 0, null, news, []);
    const first = build().who!;
    expect(first).toHaveLength(1);
    const [id, title, earned, counts, newest] = first[0]!;
    expect([id, title]).toEqual([you.id, '']);
    expect(earned).toBe(you.stats.seen.achievement!.length);
    expect(counts).toHaveLength(PROFILE.length);
    expect(newest[0]).toBe(you.stats.seen.achievement!.at(-1));
    // a count changes: told at the next round, not every snapshot
    const at = PROFILE.findIndex((r) => 'n' in r && r.n === 'drive');
    you.stats.n.drive = 1234;
    expect(build().who).toBeUndefined();
    let told: number[] | undefined;
    for (let i = 0; i < NET.whoEvery && !told; i++) told = build().who?.[0]?.[3];
    expect(told?.[at]).toBe(1200);
    // a title, at once
    you.title = `hood.in.${you.districtNotice.here}`;
    expect(build().who?.[0]?.[1]).toBe(you.title);
  });

  it('opens from the players page and goes back to it', () => {
    const { g, me } = play();
    const you = g.addSlot({ input: new InputManager(null), audio: new AudioSynth(), name: 'Боби' });
    you.state = 'playing';
    const page = me.page;
    expect(page.choose('players')).toBe(true);
    expect(page.open).toBe('players');
    expect(page.choose(`player:${you.id}`)).toBe(true);
    expect(page.who).toBe(you.id);
    expect(page.choose('page_back')).toBe(true);
    expect([page.open, page.who]).toEqual(['players', 0]);
    expect(page.choose('page_back')).toBe(true);
    expect(page.open).toBe('');
  });
});

describe('a big one, told to everyone', () => {
  it('tells the others a line when a player earns one, never a small one, never what a save brought along', () => {
    const { g, me } = play();
    me.name = 'Ана';
    const you = g.addSlot({ input: new InputManager(null), audio: new AudioSynth(), name: 'Боби' });
    you.state = 'playing';
    run(g, 3);
    const heard = (s: Slot, who: string) => s.messages.toasts.filter((t) => t.text.includes(`${who} спечели`)).map((t) => t.text);
    me.tally.add('drive', 1500);
    run(g, 1);
    expect(me.achievements.has('road.km1')).toBe(true);
    expect(heard(you, 'Ана')).toEqual([]);
    me.tally.add('drive', 500_000);
    run(g, 1);
    expect(me.achievements.has('road.km500')).toBe(true);
    expect(heard(you, 'Ана').some((t) => t.includes('Шофьор на годината'))).toBe(true);
    expect(heard(me, 'Ана')).toEqual([]);
    // one who comes with a save that reached far: no news for the others
    const third = g.addSlot({ input: new InputManager(null), audio: new AudioSynth(), name: 'Цеци' });
    third.state = 'playing';
    third.session.restore({ ...parseSave({ version: 1, cash: 0, stats: { n: { drive: 6_000_000 }, best: {}, seen: {} } })! });
    run(g, 1);
    expect(third.achievements.has('road.km5000')).toBe(true);
    expect(heard(you, 'Цеци')).toEqual([]);
  });
});

describe('achievements for two', () => {
  it('counts the players met, those carried and how many at once, the km ridden with them, and cars bumped', () => {
    const { g, me } = play();
    me.name = 'Ана';
    const you = g.addSlot({ input: new InputManager(null), audio: new AudioSynth(), name: 'Боби' });
    you.state = 'playing';
    run(g, 1);
    const car = me.player.vehicle!;
    // Боби gets in beside her: met, and carried as she drives
    if (you.player.vehicle) you.vehicleUse.leave(true);
    you.player.place(car.x, car.y, car.angle);
    you.vehicleUse.ride(car);
    expect(you.player.vehicle).toBe(car);
    run(g, 1);
    expect(me.stats.seen.player).toEqual(['боби']);
    expect(you.stats.seen.player).toEqual(['ана']);
    me.input.hold('up', true);
    run(g, 3);
    me.input.hold('up', false);
    expect(me.stats.n.carry ?? 0).toBeGreaterThan(5);
    expect(me.stats.n[`carry.def.${car.def.id}`] ?? 0).toBe(me.stats.n.carry);
    expect(me.stats.best.aboard).toBe(1);
    expect(you.stats.n.ride ?? 0).toBeGreaterThan(5);
    expect(you.stats.n.carry ?? 0).toBe(0);
    // her car driven into one another player drives counts; being driven into, or a wall, does not
    const other = g.vehicles.find((v) => v !== car && !v.def.plane && !v.wreck)!;
    other.driver = 'player';
    other.driverSlot = you.id;
    me.bus.emit('VEHICLE_HIT', { vehicle: car, speed: 6, other, rammed: true });
    me.bus.emit('VEHICLE_HIT', { vehicle: car, speed: 6, other, rammed: false });
    me.bus.emit('VEHICLE_HIT', { vehicle: car, speed: 6, other: null, rammed: true });
    expect(me.stats.n.bump).toBe(1);
    run(g, 1);
    expect(me.achievements.has('two.meet1')).toBe(true);
    expect(me.achievements.has('two.bump1')).toBe(true);
  });
});

describe('the titles for all of a tab, and for all there is', () => {
  it('has one for every tab, and one for them all, asking for every other achievement', () => {
    const { g } = play();
    const book = g.achievements;
    for (const { id } of ACHIEVEMENT_GROUPS) {
      const def = book.get(`all.${id}`)!;
      expect(def.group, id).toBe(id);
      expect(book.need(def), id).toBe(book.list.filter((a) => a.group === id && !('allOf' in a.goal)).length);
    }
    expect(book.need(book.get('all.every')!)).toBe(book.list.filter((a) => !('allOf' in a.goal)).length);
  });

  it('is earned with the last of the tab, not before, and the last of all brings „Играч“', () => {
    const { g, me } = play();
    run(g, 1);
    const book = g.achievements;
    const others = (group: string) => book.list.filter((a) => a.group === group && !('allOf' in a.goal));
    const [last, ...rest] = others('mischief');
    for (const a of rest) me.tally.found('achievement', a.id, '');
    run(g, 1);
    expect(me.achievements.has('all.mischief')).toBe(false);
    me.tally.found('achievement', last!.id, '');
    run(g, 1);
    expect(me.achievements.has('all.mischief')).toBe(true);
    expect(me.achievements.has('all.every')).toBe(false);
    for (const a of book.list) if (!('allOf' in a.goal)) me.tally.found('achievement', a.id, '');
    run(g, 1);
    for (const { id } of ACHIEVEMENT_GROUPS) expect(me.achievements.has(`all.${id}`), id).toBe(true);
    expect(me.achievements.has('all.every')).toBe(true);
    expect(titleName(book, 'all.every')).toBe('Играч');
  });
});

describe('a title given by name', () => {
  const given = GIVEN_TITLES[0]!;
  const join = (g: Game, name: string): Slot => {
    const s = g.addSlot({ input: new InputManager(null), audio: new AudioSynth(), name });
    s.state = 'playing';
    return s;
  };

  it('is put on the first time its player comes in, theirs to change, and nobody else\'s', async () => {
    const { playIntent } = await import('../src/game/Intents');
    const { g } = play();
    const theirs = join(g, given.to[0]!.toUpperCase());
    const other = join(g, 'Боби');
    run(g, 3);
    expect(theirs.title).toBe(given.id);
    expect(other.title).toBe('');
    expect(playIntent(other, { do: 'title', id: given.id })).toBe(false);
    expect(titlesOf(theirs).own[0]).toBe(given.id);
    expect(titlesOf(other).own).not.toContain(given.id);
    // changed for one earned, and it stays changed when they come back
    theirs.tally.found('achievement', 'all.road', '');
    expect(playIntent(theirs, { do: 'title', id: 'all.road' })).toBe(true);
    const kept = parseSave(JSON.parse(JSON.stringify({ ...theirs.session.data(), version: 1, savedAt: 1 })))!;
    const again = play().g;
    const back = join(again, given.to[0]!);
    back.session.restore(kept);
    run(again, 1);
    expect(back.title).toBe('all.road');
    // and a save going by the given one keeps it, only under their name
    back.session.restore({ ...kept, title: given.id });
    expect(back.title).toBe(given.id);
    const thief = join(again, 'Цеци');
    thief.session.restore({ ...kept, title: given.id });
    expect(thief.title).toBe('');
  });
});

describe('the list of titles (the button on the top right of ПОСТИЖЕНИЯ)', () => {
  it('opens over the achievements, puts one on or none, and goes back to them', () => {
    const { g, me } = play();
    run(g, 3);
    const page = me.page;
    page.choose('achievements');
    expect(page.choose('titles')).toBe(true);
    expect(page.titles).toBe(true);
    // all of them are listed, one to a tab and one for all, the player's own first
    expect(titlesOf(me).toEarn).toHaveLength(ACHIEVEMENT_GROUPS.length + 1);
    me.tally.found('achievement', 'all.road', '');
    expect(titlesOf(me).own).toEqual(['all.road']);
    expect(titlesOf(me).toEarn).toHaveLength(ACHIEVEMENT_GROUPS.length);
    page.choose('title:all.road');
    run(g, 1.1);
    expect(me.title).toBe('all.road');
    expect(page.titles).toBe(true);
    page.choose('page_back');
    expect([page.open, page.titles]).toEqual(['achievements', false]);
    page.choose('page_back');
    expect(page.open).toBe('');
  });
});
