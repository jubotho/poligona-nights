import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { DAILY_ISSUES, dailyQuestId } from '../src/data/daily';
import type { DailyIssue } from '../src/data/daily';
import type { DialogNode } from '../src/data/dialogs';
import { Game } from '../src/Game';
import { issueProblems } from '../src/game/issueCheck';
import type { Slot } from '../src/game/Slot';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';
import { DailyIssues } from '../server/dailyIssues';
import { BRANCH_EXAMPLE, COLLECT_EXAMPLE, EXAMPLES, RECALL_EXAMPLE } from '../scripts/writers/daily/examples';
import { City } from '../scripts/writers/daily/city';
import { kindsOf, mended, toIssue } from '../scripts/writers/daily/draft';
import { playThrough } from '../scripts/writers/daily/play';
import { WORK_VEHICLES } from '../scripts/writers/daily/brief';
import { PEACEFUL } from '../src/data/peaceful';
import { branching, toldBefore, workProblems, workVehicles, yesterdayList } from '../scripts/writers/daily/write';
import { questWays } from '../src/systems/quest/ways';
import { parseFeed } from '../scripts/writers/daily/feeds';
import { Ledger } from '../scripts/writers/daily/ledger';
import { wordProblems } from '../scripts/writers/daily/words';

const LAST = DAILY_ISSUES[DAILY_ISSUES.length - 1]!;
/** The last issue as if written for another day, changed by `edit`. */
function issueOf(date: string, edit: (issue: DailyIssue) => void = () => {}): DailyIssue {
  const issue = JSON.parse(JSON.stringify(LAST).replaceAll(LAST.date, date)) as DailyIssue;
  edit(issue);
  return issue;
}

/** The last thing said in the first talk an issue has. */
function talkOf(i: DailyIssue): DialogNode {
  const nodes = Object.values(i.missions.flatMap((m) => m.dialogs ?? [])[0]!.nodes);
  return nodes[nodes.length - 1]!;
}

let world: WorldMap;
beforeAll(() => {
  const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
  world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');
});
function player(): Slot {
  const s = new Game(world, new AudioSynth(), 5).addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  s.state = 'playing';
  return s;
}
const finish = (s: Slot): void => s.bus.emit('QUEST_COMPLETED', { quest: s.quests.active!.def.id, reward: 0 } as never);

describe('an issue that comes as a file', () => {
  it('is held to what the paper may use', () => {
    expect(issueProblems(LAST).join('\n')).toBe('');
    const broken: [RegExp, (i: DailyIssue) => void][] = [
      [/missions/, (i) => i.missions.pop()],
      [/no such action "giveCash"/, (i) => (i.missions[0]!.quest.steps[0]!.onStart = [{ do: 'giveCash', amount: 9 }])],
      [/spawnVehicle: its vehicle/, (i) => (i.missions[0]!.quest.steps[0]!.onStart = [{ do: 'spawnVehicle', tag: 'x', vehicle: 'toString', at: i.missions[0]!.quest.steps[0]!.at! }])],
      [/spawnNpc: its npc/, (i) => (i.missions[0]!.quest.steps[0]!.onStart = [{ do: 'spawnNpc', tag: 'x', npc: 'cop', at: i.missions[0]!.quest.steps[0]!.at! }])],
      [/spawnPickup: its pickup/, (i) => (i.missions[0]!.quest.steps[0]!.onStart = [{ do: 'spawnPickup', tag: 'x', pickup: 'cash_big', at: i.missions[0]!.quest.steps[0]!.at! }])],
      [/dialogs: a list/, (i) => ((i.missions[0] as { dialogs: unknown }).dialogs = 5)],
      [/a talk is wrong/, (i) => (talkOf(i).choices![0]!.next = 'toString')],
      [/a talk is wrong/, (i) => Object.assign(talkOf(i), { choices: undefined, next: 'n0' })],
      [/a talk is wrong/, (i) => (talkOf(i).effects = [{ do: 'giveCash', amount: 9 }])],
      [/reward/, (i) => (i.missions[1]!.quest.reward = 1e9)],
      [/giver/, (i) => (i.missions[1]!.quest.giver = 'nobody')],
      [/type is wrong/, (i) => ((i.missions[2]!.quest.steps[0] as { type: string }).type = 'STEAL_VEHICLE')],
      [/at is wrong/, (i) => (i.missions[2]!.quest.steps[0]!.at = { kind: 'rel', u: 0, v: 0 })],
      [/withNpc 'ghost'/, (i) => ((i.missions[2]!.quest.steps[1] as { withNpc: string }).withNpc = 'ghost')],
      [/source/, (i) => (i.missions[3]!.source.url = 'javascript:alert(1)')],
      [/its id is/, (i) => (i.missions[4]!.quest.id = 'tsarigradsko_boost')],
    ];
    for (const [what, edit] of broken) expect(issueProblems(issueOf('2027-01-05', edit)).join('\n')).toMatch(what);
    for (const junk of [null, 5, {}, { date: '2027-01-05', missions: [null, 1, 2, 3, 4] }]) expect(issueProblems(junk).length).toBeGreaterThan(0);
  });

  describe('in the folder the server looks in', () => {
    let dir = '';
    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'issues-'));
      vi.spyOn(console, 'log').mockImplementation(() => {});
      vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => {
      rmSync(dir, { recursive: true });
      vi.restoreAllMocks();
    });
    const put = (date: string, text = JSON.stringify(issueOf(date))): void => writeFileSync(join(dir, `${date}.json`), text);

    it('comes out at midnight in Sofia, not before', async () => {
      const g = player().g;
      let now = new Date('2027-01-04T21:59:00Z');
      const paper = new DailyIssues(dir, g, () => now);
      put('2027-01-05');
      await paper.look();
      expect(g.issue.date).toBe(LAST.date);
      now = new Date('2027-01-04T22:00:00Z');
      await paper.look();
      expect(g.issue.date).toBe('2027-01-05');
    });

    it('stays out when it is broken: the newest whole one is taken, and nothing is thrown', async () => {
      const g = player().g;
      put('2027-01-05');
      put('2027-01-06', '{ "date": "2027-01-06", "missions": [');
      put('2027-01-07', JSON.stringify(issueOf('2027-01-05')));
      await new DailyIssues(dir, g, () => new Date('2027-01-08T10:00:00Z')).look();
      expect(g.issue.date).toBe('2027-01-05');
      expect(vi.mocked(console.error)).toHaveBeenCalledTimes(2);
      await new DailyIssues(join(dir, 'gone'), g).look();
    });
  });
});

describe('a new issue while they play', () => {
  const NEW = '2027-01-05';
  it('lets the mission being played end, which counts for no stamp of the new one, then leads on', () => {
    const s = player();
    s.daily.enter();
    s.daily.start('quick');
    s.g.publish(issueOf(NEW));
    const old = dailyQuestId(LAST.date, 'quick');
    expect(s.quests.active?.def.id).toBe(old);
    expect(s.daily.next).toBe('quick');
    (s.quests as { active: unknown }).active = null;
    s.bus.emit('QUEST_COMPLETED', { quest: old } as never);
    expect(s.daily.count).toBe(0);
    s.messages.banner = null;
    s.daily.update(100);
    expect(s.quests.active?.def.id).toBe(dailyQuestId(NEW, 'quick'));
    finish(s);
    expect(s.daily.count).toBe(1);
  });

  it('leaves alone who had given the missions up, and each player to their own', () => {
    const s = player();
    const other = s.g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    other.state = 'playing';
    s.daily.enter();
    other.daily.enter();
    s.daily.drop();
    s.g.publish(issueOf(NEW));
    expect([s.daily.next, other.daily.next]).toEqual(['', 'quick']);
    expect(s.daily.stateOf('quick')).toBe('open');
  });
});

describe('what the writer hands in', () => {
  const news = [0, 1, 2, 3, 4].map((n) => ({ title: `Новина ${n}`, about: '', url: `https://a.bg/${n}`, source: 'a.bg', day: '2027-01-04' }));
  const city = { byId: (id: unknown) => (id === 7 ? { id: 7, name: 'бл. 7' } : null) } as never;
  const draft = (kind: string, n: number): Record<string, unknown> => ({
    kind, news: n, headline: 'Истинско заглавие от вчера', title: 'Мисия', tagline: 'Иди и виж.', giver: 'zhoro', reward: 300,
    places: { home: { place: 7 }, yard: { place: 7, dist: 10, bearing: 90, snap: 'open' } },
    talks: { hello: { speaker: 'zhoro', lines: ['Здрасти!', 'Готово.'], answer: 'Ясно' } },
    steps: [{ type: 'TALK_TO_NPC', tag: 'z', dialog: 'hello', text: 'Говори с Жоро', onStart: [{ do: 'spawnNpc', tag: 'z', npc: 'civilian', at: '$yard' }] }, { type: 'GO_TO_LOCATION', at: '$home', radius: 10, text: 'Иди до {place}' }],
    completeText: 'Браво!', failText: 'Друг път.',
  });
  const all = (): Record<string, unknown>[] => ['big', 'quick', 'drive', 'person', 'riddle'].map(draft);

  it('becomes an issue the game can play, in the order of the page, its news and places by their numbers', () => {
    const { issue, problems } = toIssue(all(), '2027-01-05', news, city);
    expect(problems).toEqual([]);
    expect(issueProblems(issue)).toEqual([]);
    expect(wordProblems(issue!)).toEqual([]);
    expect(issue!.missions[0]!.source).toEqual({ name: 'a.bg', url: 'https://a.bg/1' });
    expect(issue!.missions[0]!.quest.steps[1]!.at).toEqual({ kind: 'landmark', name: 'бл. 7', id: 7, snap: 'curb' });
  });

  it('is sent back with what is wrong: a made-up place, news or talk, one story twice, a word out of place', () => {
    const wrong = (edit: (d: Record<string, unknown>[]) => void): string => {
      const d = all();
      edit(d);
      return toIssue(d, '2027-01-05', news, city).problems.join('\n');
    };
    expect(wrong((d) => (d[0]!.places = { home: { place: 8 }, yard: { place: 7 } }))).toMatch(/no place number 8/);
    expect(wrong((d) => (d[0]!.news = 99))).toMatch(/no item number 99/);
    expect(wrong((d) => (d[0]!.news = 1))).toMatch(/different item/);
    expect(wrong((d) => (d[0]!.talks = {}))).toMatch(/none of its talks/);
    expect(wrong((d) => d.pop())).toMatch(/one of each kind/);
    expect(toIssue('all', '2027-01-05', news, city).issue).toBeNull();
    const { issue } = toIssue(all(), '2027-01-05', news, city);
    issue!.missions[0]!.quest.title = 'Go {place}';
    issue!.missions[1]!.quest.completeText = 'Ето ти бира!';
    expect(wordProblems(issue!).join('\n')).toMatch(/Latin[\s\S]*бира/);
  });

  it('is mended by handing in only what changes: a mission takes the place of the one of its kind, the rest and the city stay', () => {
    const face = { title: 'Да стоплим София', text: 'Всяка мисия е една топла стая.', doneText: 'Стоплихме я!' };
    const first = mended({ missions: [] }, { missions: all(), city: face });
    expect(toIssue(first.missions, '2027-01-05', news, city).problems).toEqual([]);
    // only the quick one again, with another title: the other four and the city are as they were
    const second = mended(first, { missions: [{ ...draft('quick', 1), title: 'Нова' }] });
    const { issue, problems } = toIssue(second.missions, '2027-01-05', news, city);
    expect(problems).toEqual([]);
    expect(issue!.missions.map((m) => m.quest.title)).toEqual(['Нова', 'Мисия', 'Мисия', 'Мисия', 'Мисия']);
    expect(second.city).toBe(face);
    expect(kindsOf({ missions: [draft('quick', 1)] })).toBe('quick');
    // the city alone, and a mission with no kind of its own, which is told and never kept
    const third = mended(second, { city: { ...face, title: 'Да светне София' }, missions: [{ ...draft('quick', 1), kind: 'small' }] });
    expect((third.city as typeof face).title).toBe('Да светне София');
    expect(toIssue(third.missions, '2027-01-05', news, city).problems.join('\n')).toMatch(/kind is one of/);
    expect(kindsOf({ missions: [{ kind: 'small' }], city: face })).toBe('?, city');
    const fourth = mended(third, {});
    expect((fourth.missions as unknown[]).length).toBe(5);
    expect(toIssue(fourth.missions, '2027-01-05', news, city).issue!.missions[0]!.quest.title).toBe('Нова');
    // the first time all five are needed, and what is no list is said so
    expect(toIssue(mended({ missions: [] }, { missions: all().slice(0, 2) }).missions, '2027-01-05', news, city).problems.join('\n')).toMatch(/one of each kind/);
    expect(toIssue(mended(first, { missions: 'the same' }).missions, '2027-01-05', news, city).problems).toEqual(['missions: a list']);
  });
});

describe('a mission of the paper that branches', () => {
  const news = [0, 1, 2, 3, 4].map((n) => ({ title: `Новина ${n}`, about: '', url: `https://a.bg/${n}`, source: 'a.bg', day: '2027-01-04' }));
  /** A block of Mladost 1 and a pharmacy 120 m from it, which the district's map holds. */
  const places = { block: { place: 15241901 }, pitch: { place: 10296568584, label: 'игрището' } };
  const plain = (kind: string, n: number): Record<string, unknown> => ({
    kind, news: n, headline: 'Истинско заглавие от вчера', title: 'Мисия', tagline: 'Иди и виж.', giver: 'zhoro', reward: 300, places,
    steps: [{ type: 'GO_TO_LOCATION', at: '$block', radius: 10, text: 'Иди до {place}' }], completeText: 'Браво!', failText: 'Друг път.',
  });
  /** An example as the day's mission with someone: its places stand for the two blocks. */
  const written = (edit: (d: Record<string, unknown>) => void = () => {}, example: object = BRANCH_EXAMPLE, date = '2027-01-05', yesterday?: DailyIssue): ReturnType<typeof toIssue> => {
    const person: Record<string, unknown> = { ...plain('person', 2), title: 'Къде е Ники?', giver: 'niki', ...(JSON.parse(JSON.stringify(example)) as object) };
    // an example's second place is the second block, its others the first
    person.places = Object.fromEntries(Object.entries(person.places as Record<string, { place: number }>).map(([name, p]) => [name, { ...p, place: places[name === 'pitch' || p.place === 2 ? 'pitch' : 'block'].place }]));
    edit(person);
    return toIssue([plain('quick', 0), plain('drive', 1), person, plain('riddle', 3), plain('big', 4)], date, news, new City(world), yesterday);
  };
  /** The issue of the day before: its mission with someone is the one that gathers letters, which may end `ran`. */
  const dayBefore = (): DailyIssue => written(() => {}, COLLECT_EXAMPLE, '2027-01-04').issue!;

  it('the one the writer is shown is whole, and is played to its own ending on each of its three ways', () => {
    const { issue, problems } = written();
    expect(problems).toEqual([]);
    expect(issueProblems(issue)).toEqual([]);
    expect(wordProblems(issue!)).toEqual([]);
    const m = issue!.missions[2]!;
    const ways = questWays(m.quest, Object.fromEntries(m.dialogs!.map((d) => [d.id, d]))).ways;
    expect(ways.map((w) => [w.steps.map((p) => p.index), w.ending])).toEqual([[[0, 1], 'told'], [[0, 2], ''], [[0, 2], 'late']]);
    expect(playThrough(m, new City(world))).toEqual([]);
    expect(branching(issue!)).toBe(1);
  });

  it.each(Object.keys(EXAMPLES))('the small mission the writer is shown for "%s" is whole, and every way through it is played to its end', (name) => {
    const { issue, problems } = written(() => {}, EXAMPLES[name], '2027-01-05', dayBefore());
    expect(problems).toEqual([]);
    expect(issueProblems(issue)).toEqual([]);
    expect(wordProblems(issue!)).toEqual([]);
    expect(playThrough(issue!.missions[2]!, new City(world))).toEqual([]);
  });

  it('a mission that recalls yesterday: each set of what was done then is a way of its own, played with that in the save', () => {
    const { issue, problems } = written(() => {}, RECALL_EXAMPLE, '2027-01-05', dayBefore());
    expect(problems).toEqual([]);
    const m = issue!.missions[2]!;
    expect(m.quest.recalls).toEqual({ met: 'daily.2027-01-04.person', ran: 'daily.2027-01-04.person:ran' });
    expect(questWays(m.quest, {}).ways.map((w) => [w.recalled, w.ending])).toEqual([[[], ''], [['met'], 'met'], [['met', 'ran'], 'met']]);
    expect(playThrough(m, new City(world))).toEqual([]);
    expect(branching(issue!), 'what was done yesterday is no choice of today').toBe(0);
    expect(yesterdayList(dayBefore())).toContain('"ran": „Три от пет.');
    // what it may recall is what was there to do
    expect(written(() => {}, RECALL_EXAMPLE).problems.join('\n')).toMatch(/recalls\.met.*no issue yesterday/);
    expect(written((d) => void (d.recalls = { met: { mission: 'person', ending: 'won' } }), RECALL_EXAMPLE, '2027-01-05', dayBefore()).problems.join('\n')).toMatch(/no ending 'won': one of "", "ran"/);
    // and an issue on the server is held to it too: only the last days, only missions of the paper
    const far = JSON.parse(JSON.stringify(issue)) as DailyIssue;
    far.missions[2]!.quest.recalls = { met: 'daily.2026-12-20.person' };
    expect(issueProblems(far).join('\n')).toMatch(/person: recalls: 1 or 2 of fact/);
    far.missions[2]!.quest.recalls = { met: 'm1_first' };
    expect(issueProblems(far).join('\n')).toMatch(/person: recalls/);
  });

  it('an issue has a few missions with a vehicle at work, each with another, and the next issues are told which', () => {
    const tow = written(() => {}, EXAMPLES.tow).issue!;
    expect(workVehicles(tow.missions[2]!)).toEqual(['towtruck']);
    expect(workProblems(tow)).toEqual([]);
    expect(toldBefore(tow.date, tow.missions[2]!)).toContain('with towtruck');
    // none at all, or the same one twice
    expect(workProblems(written().issue!).join()).toMatch(/0 of the five missions/);
    const twice = JSON.parse(JSON.stringify(tow)) as DailyIssue;
    twice.missions[1]!.quest.steps = twice.missions[2]!.quest.steps;
    expect(workProblems(twice).join()).toMatch(/towtruck is in two/);
    // every vehicle the paper may lend is explained to the writer
    expect(Object.keys(WORK_VEHICLES).sort()).toEqual([...PEACEFUL.service].sort());
  });

  it('a mission with a vehicle at work is sent back when it cannot be done with it', () => {
    type Step = { type: string; inVehicle?: string; onStart?: Record<string, unknown>[] };
    const steps = (d: Record<string, unknown>): Step[] => d.steps as Step[];
    const said = (edit: (d: Record<string, unknown>) => void, example: object): string => issueProblems(written(edit, example).issue).join('\n');
    // without its keys, getting in would be taking it
    expect(said((d) => delete steps(d)[0]!.onStart![0]!.keys, EXAMPLES.tow!)).toMatch(/give keys: true/);
    // no crane on a bus, no cannon on a tow truck, more people than seats
    expect(said((d) => (steps(d)[0]!.onStart![0]!.vehicle = 'conecto'), EXAMPLES.tow!)).not.toBe('');
    expect(said((d) => (steps(d)[0]!.onStart![0]!.vehicle = 'towtruck'), EXAMPLES.hose!)).not.toBe('');
    expect(said((d) => (steps(d)[0]!.onStart![0]!.vehicle = 'learner'), EXAMPLES.bus!)).not.toBe('');
  });

  it('people a mission puts at one spot stand apart, so each can be talked to', () => {
    const huddle = written((d) => {
      const spots = d.places as Record<string, { dist?: number; bearing?: number }>;
      spots.swing = { ...spots.swing, dist: spots.bench!.dist, bearing: spots.bench!.bearing };
      spots.garage = { ...spots.garage, dist: spots.bench!.dist, bearing: spots.bench!.bearing };
    }, EXAMPLES.investigation).issue!;
    expect(playThrough(huddle.missions[2]!, new City(world))).toEqual([]);
  });

  it('is sent back when a way through it cannot be played, or when what it notes is misspelt or may do more than note', () => {
    // nobody was told to follow, so on that way she never gets in
    const stuck = written((d) => delete ((d.steps as { onDone?: unknown }[])[0]!).onDone).issue!;
    expect(issueProblems(stuck)).toEqual([]);
    expect(playThrough(stuck.missions[2]!, new City(world)).join()).toMatch(/does not get in.*\[on the way where told was noted\]/);
    expect(issueProblems(written((d) => ((d.endings as { if: string }[])[0]!.if = 'tould')).issue).join()).toMatch(/reads 'tould', which nothing notes/);
    expect(issueProblems(written((d) => ((d.endings as { if: string }[])[0]!.if = 'To Ld')).issue).join()).toMatch(/endings: 1 to 4/);
    const greedy = written().issue!;
    Object.values(greedy.missions[2]!.dialogs![0]!.nodes).find((n) => n.choices)!.choices![0]!.effects = [{ do: 'giveCash', amount: 500 }];
    expect(issueProblems(greedy).join()).toMatch(/a talk is wrong/);
    expect(written((d) => ((d.talks as { where: { answers: unknown[] } }).where.answers = [])).problems.join()).toMatch(/talks.where/);
  });
});

describe('the money of the paper', () => {
  it('is counted before it is spent, stays counted when an answer never comes, and holds over all tries', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ledger-'));
    const open = (): Ledger => new Ledger(join(dir, 'ledger.json'), { issue: 3, month: 5, tries: 2 }, '2027-01-05', '2027-01');
    const first = open();
    first.tried();
    first.reserve(1)(0.25);
    first.reserve(1);
    const second = open();
    expect([second.spent, second.spentInMonth, second.mayTry]).toEqual([1.25, 1.25, true]);
    expect(() => second.reserve(2)).toThrow(/this issue/);
    second.tried();
    expect(open().mayTry).toBe(false);
    const next = new Ledger(join(dir, 'ledger.json'), { issue: 30, month: 5, tries: 2 }, '2027-01-06', '2027-01');
    expect(() => next.reserve(4)).toThrow(/this month/);
    rmSync(dir, { recursive: true });
  });
});

describe('the news', () => {
  it('are read from a feed by Sofia\'s day, with their tags and entities gone, and what is no news left out', () => {
    const item = (title: string, link: string, at: string): string => `<item><title>${title}</title><link>${link}</link><description><![CDATA[<p>Три &quot;коли&quot;</p>]]></description><pubDate>${at}</pubDate></item>`;
    const xml = `<rss>${item('<![CDATA[Трамвай &amp; сняг]]>', 'https://a.bg/1', 'Sat, 26 Dec 2026 22:30:00 GMT')}${item('Без връзка', 'javascript:1', 'Sat, 26 Dec 2026 10:00:00 GMT')}${item('Без дата', 'https://a.bg/2', '')}</rss>`;
    expect(parseFeed(xml, 'a.bg')).toEqual([{ title: 'Трамвай & сняг', about: 'Три "коли"', url: 'https://a.bg/1', source: 'a.bg', day: '2026-12-27' }]);
  });
});
