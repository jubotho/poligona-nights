// The city's goal of the day: one number for everyone who plays, kept by the world, paid to
// everyone who gave to it.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { DAILY_CITY, DAILY_ISSUES, DAILY_KINDS } from '../src/data/daily';
import type { DailyIssue } from '../src/data/daily';
import { TEXT } from '../src/data/text';
import { Game } from '../src/Game';
import { runAction } from '../src/game/Actions';
import { CityGoal } from '../src/game/CityGoal';
import { issueProblems } from '../src/game/issueCheck';
import type { Slot } from '../src/game/Slot';
import { Mirror } from '../src/net/Mirror';
import { Snapshots } from '../src/net/snapshot';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';
import { CityKeeper, cityDays } from '../server/cityGoals';

let world: WorldMap;
beforeAll(() => {
  world = new WorldMap(parseOsm(JSON.parse(readFileSync(fileURLToPath(new URL('../data/map/osm.json', import.meta.url)), 'utf8')) as OsmData), 'baked');
});
const dirs: string[] = [];
afterEach(() => {
  vi.useRealTimers();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const LAST = DAILY_ISSUES[DAILY_ISSUES.length - 1]!;
const issueOf = (date: string, goal: number): DailyIssue => ({
  date,
  missions: LAST.missions.map((m) => ({ ...m, quest: { ...m.quest, id: m.quest.id.replace(LAST.date, date) }, dialogs: m.dialogs?.map((d) => ({ ...d, id: d.id.replace(LAST.date, date) })) })),
  city: { title: 'Да разчистим снега', text: 'Всяка мисия е една разчистена улица.', doneText: 'Улиците са чисти!', goal, reward: 500 },
});
function city(goal = 4): { g: Game; join(): Slot } {
  const g = new Game(world, new AudioSynth(), 5);
  g.publish(issueOf('2027-01-05', goal));
  return {
    g,
    join(): Slot {
      const s = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
      s.state = 'playing';
      s.daily.enter();
      return s;
    },
  };
}
const complete = (s: Slot, kind: (typeof DAILY_KINDS)[number]): void => {
  expect(s.daily.start(kind)).toBe(true);
  (s.quests as unknown as { complete(): void }).complete();
};

it('every mission of the issue anyone completes is a point; when the city makes it, everyone who gave is paid once, and the others only hear of it', () => {
  const { g, join } = city(4);
  const a = join(), b = join(), idle = join();
  complete(a, 'quick');
  expect(g.city.state).toMatchObject({ date: '2027-01-05', count: 1, reached: false });
  expect(a.messages.toasts.at(-1)?.text).toBe(TEXT.daily.city.chip(1, 4));
  expect(g.city.given(a)).toBe(1);
  complete(b, 'quick');
  // what the missions themselves paid is theirs already
  const cash = [a, b, idle].map((s) => s.player.cash);
  g.city.chipIn(b, 2);
  expect(g.city.state).toMatchObject({ count: 4, reached: true });
  expect([a, b, idle].map((s, i) => s.player.cash - cash[i]!), 'who gave is paid the goal\'s reward, who did not is not').toEqual([500, 500, 0]);
  // their mission's own word stays up; the city's comes once the screen is free
  expect(a.messages.banner?.title).toBe(TEXT.mission.jobPassed);
  a.messages.banner = null;
  a.daily.update(1 / 60);
  expect(a.messages.banner).toMatchObject({ title: TEXT.daily.city.reached, detail: 'Улиците са чисти!' });
  idle.messages.banner = null;
  idle.daily.update(1 / 60);
  expect(idle.messages.banner).toBeNull();
  expect(idle.messages.toasts.at(-1)?.text).toBe(TEXT.daily.city.made('Да разчистим снега'));
  // once: more points after it pay nobody again; someone new who gives after it is paid too
  const had = a.player.cash;
  g.city.chipIn(a, 1);
  expect(a.player.cash).toBe(had);
  expect(g.city.state.count).toBe(5);
  const late = idle.player.cash;
  g.city.chipIn(idle, 1);
  expect(idle.player.cash - late).toBe(500);
});

it('what a step promises the city is given when its mission of the issue is completed, never by a step played and dropped', () => {
  const { g, join } = city(100);
  const a = join();
  for (let i = 0; i < 5; i++) {
    expect(a.daily.start('quick')).toBe(true);
    runAction(a, { do: 'chipIn', n: 3 });
    expect(a.daily.drop()).toBe(true);
  }
  expect(g.city.state.count).toBe(0);
  expect(a.daily.start('quick')).toBe(true);
  runAction(a, { do: 'chipIn', n: 2 });
  runAction(a, { do: 'chipIn' });
  (a.quests as unknown as { complete(): void }).complete();
  expect(g.city.given(a), 'the mission\'s own point and the three it promised').toBe(4);
  expect(a.flags[CityGoal.HELD]).toBeUndefined();
  // a mission of the issue before, finished after the new one is out, gives today's goal nothing
  expect(a.daily.start('drive')).toBe(true);
  runAction(a, { do: 'chipIn', n: 3 });
  g.publish(issueOf('2027-01-06', 50));
  (a.quests as unknown as { complete(): void }).complete();
  expect(g.city.state).toMatchObject({ date: '2027-01-06', count: 0 });
  // nor does a quest that is no mission of the paper
  a.quests.offer({ id: 'job', title: 't', tagline: '', giver: 'zhoro', reward: 1, completeText: '', failText: '', steps: [{ type: 'WAIT_AT', at: { kind: 'landmark', name: 'Gabco' }, radius: 9000, seconds: 0.1, text: '' }] });
  expect(a.quests.start('job')).toBe(true);
  runAction(a, { do: 'chipIn', n: 3 });
  (a.quests as unknown as { complete(): void }).complete();
  expect(g.city.state.count).toBe(0);
});

it('a world that lost its count knows it again from who comes in: their points, and that the goal was made if they were paid', () => {
  const { g, join } = city(6);
  const other = join();
  other.flags[CityGoal.FLAG] = '2027-01-05:2:0';
  const had = other.player.cash;
  const s = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  s.flags[CityGoal.FLAG] = '2027-01-05:6:1';
  const mine = s.player.cash;
  s.daily.enter();
  expect(g.city.state).toMatchObject({ count: 6, reached: true });
  expect(s.player.cash, 'paid already').toBe(mine);
  expect(other.player.cash - had, 'the others who gave are paid at once').toBe(500);
  // a new game of one's own starts the city afresh too
  g.city.reset();
  expect(g.city.state).toMatchObject({ count: 0, reached: false });
});

it('someone who came in before the day\'s issue was out is paid when it comes out', () => {
  const g = new Game(world, new AudioSynth(), 5);
  const s = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  s.flags[CityGoal.FLAG] = '2027-01-05:2:0';
  s.daily.enter();
  g.city.restore([{ date: '2027-01-05', count: 9, reached: true, city: issueOf('2027-01-05', 9).city! }]);
  const had = s.player.cash;
  g.publish(issueOf('2027-01-05', 9));
  expect(s.player.cash - had).toBe(500);
});

it('nobody gives more than a day\'s most, so a step played over and over does not make it alone', () => {
  const { g, join } = city(100);
  const a = join();
  for (let i = 0; i < 40; i++) g.city.chipIn(a, 3);
  expect(g.city.given(a)).toBe(DAILY_CITY.most);
  expect(g.city.state.count).toBe(DAILY_CITY.most);
  g.city.chipIn(a, -5);
  expect(g.city.state.count).toBe(DAILY_CITY.most);
});

it('someone who gave and was away when the city made it is paid as they come back, also after the next issue is out; an older day is gone', () => {
  const { g, join } = city(3);
  const a = join(), b = join();
  g.city.chipIn(a, 1);
  const flags = { ...a.flags };
  const cash = a.player.cash;
  g.removeSlot(a);
  g.city.chipIn(b, 2);
  expect(g.city.state.reached).toBe(true);
  g.publish(issueOf('2027-01-06', 9));
  expect(g.city.state).toMatchObject({ date: '2027-01-06', count: 0, reached: false });
  expect(g.city.before).toMatchObject({ date: '2027-01-05', reached: true });
  const back = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  back.flags = { ...flags };
  back.state = 'playing';
  const before = back.player.cash;
  back.daily.enter();
  expect(back.player.cash - before).toBe(500);
  expect(cash).toBe(before);
  back.daily.enter();
  expect(back.player.cash - before, 'once').toBe(500);
  // what they gave yesterday is no point of today
  expect(g.city.given(back)).toBe(0);
  g.city.chipIn(back, 1);
  expect(g.city.given(back)).toBe(1);
  // two issues on, the first day's goal is forgotten
  g.publish(issueOf('2027-01-07', 9));
  const gone = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  gone.flags = { [CityGoal.FLAG]: '2027-01-05:2:0' };
  const kept = gone.player.cash;
  gone.daily.enter();
  expect(gone.player.cash).toBe(kept);
});

it('an issue that names no goal has the plain one, and one player alone keeps their own points in their own game', () => {
  const g = new Game(world, new AudioSynth(), 5);
  expect(g.city.state).toMatchObject({ date: LAST.date, count: 0, city: { title: TEXT.daily.city.title, goal: DAILY_CITY.goal, reward: DAILY_CITY.reward } });
  const s = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  s.flags[CityGoal.FLAG] = `${LAST.date}:3:0`;
  s.daily.enter();
  expect(g.city.state.count).toBe(3);
});

it('a browser of the shared world is told how far the city is, when it changes', () => {
  const { g, join } = city(9);
  const s = join();
  const snaps = new Snapshots();
  const told = (): ReturnType<Snapshots['build']> => snaps.build(g, s, 0, null, { cues: [], booms: [], pops: [] }, []);
  expect(told().me.city).toMatchObject({ date: '2027-01-05', count: 0 });
  expect(told().me.city).toBeUndefined();
  g.city.chipIn(s, 1);
  const snap = told();
  expect(snap.me.city).toMatchObject({ count: 1, reached: false });
  // and its own world shows it
  const page = new Game(world, new AudioSynth(), 5);
  const me = page.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  new Mirror(page, me).apply(JSON.parse(JSON.stringify(snap)) as typeof snap, 0);
  expect(page.city.state).toMatchObject({ date: '2027-01-05', count: 1, city: { title: 'Да разчистим снега', goal: 9 } });
  expect(page.city.given(me)).toBe(1);
});

it('the server keeps it across a restart, with the days before for the nightly paper', () => {
  const dir = mkdtempSync(join(tmpdir(), 'city-'));
  dirs.push(dir);
  const file = join(dir, 'deep', 'city.8080.json');
  vi.useFakeTimers();
  const first = city(9);
  const keeper = new CityKeeper(file, first.g);
  keeper.start();
  first.g.city.chipIn(first.join(), 2);
  first.g.publish(issueOf('2027-01-06', 9));
  first.g.city.chipIn(first.join(), 3);
  keeper.save();
  expect(cityDays(JSON.parse(readFileSync(file, 'utf8'))).map((d) => [d.date, d.count])).toEqual([['2027-01-05', 2], ['2027-01-06', 3]]);
  // started again: the built-in issue first, then the day's own comes out
  const again = new Game(world, new AudioSynth(), 5);
  new CityKeeper(file, again).start();
  again.publish(issueOf('2027-01-06', 9));
  expect(again.city.state).toMatchObject({ date: '2027-01-06', count: 3 });
  expect(again.city.before).toMatchObject({ date: '2027-01-05', count: 2 });
  expect(cityDays({ days: [{ date: 'x' }, null, 5, { date: '2027-01-05', count: 1, reached: false, city: { goal: 5, reward: 100 } }, { date: '2027-01-05', count: -1, reached: false, city: issueOf('2027-01-05', 9).city }] })).toEqual([]);
});

it('an issue may name its goal, held to its measure', () => {
  const ok = issueOf(LAST.date, 30);
  ok.missions = LAST.missions;
  expect(issueProblems(ok)).toEqual([]);
  expect(issueProblems({ ...ok, city: { ...ok.city!, goal: 2 } }).join('\n')).toMatch(/city:/);
  expect(issueProblems({ ...ok, city: { title: 'x' } }).join('\n')).toMatch(/city:/);
  expect(issueProblems({ ...ok, city: { ...ok.city!, more: 1 } }).join('\n')).toMatch(/city:/);
});
