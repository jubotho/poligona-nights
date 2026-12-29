import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { M, dist } from '../src/core/math';
import { InputManager } from '../src/core/InputManager';
import { CHARACTERS, CHARACTER_BY_ID } from '../src/data/characters';
import { DAILY_ISSUES, DAILY_KINDS, DAILY_LEAD, DAILY_STAMP, dailyQuestId } from '../src/data/daily';
import type { DailyKind, DailyMission } from '../src/data/daily';
import { NPC_BY_ID } from '../src/data/npcs';
import { PEOPLE_MODELS, bodyOf } from '../src/data/people';
import { boothsOn } from '../src/systems/QuestSystem';
import { TEXT } from '../src/data/text';
import { VEHICLE_BY_ID } from '../src/data/vehicles';
import { PICKUP_BY_ID } from '../src/data/world';
import { Game } from '../src/Game';
import { DailyPaper } from '../src/game/DailyPaper';
import { isIntent, playIntent } from '../src/game/Intents';
import type { Slot } from '../src/game/Slot';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';
import type { AnchorSpec } from '../src/world/WorldMap';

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

/** Every place a mission names, down to the one it is measured from. */
function placesOf(m: DailyMission): AnchorSpec[] {
  const out: AnchorSpec[] = [];
  const add = (spec: AnchorSpec): void => void (spec.kind === 'near' ? add(spec.of) : out.push(spec));
  for (const s of m.quest.steps) {
    for (const spec of [s.at, ...(s.stops ?? [])]) if (spec) add(spec);
    for (const a of [...(s.onStart ?? []), ...(s.onDone ?? [])]) if ('at' in a) add(a.at);
  }
  return out;
}
const placeId = (spec: AnchorSpec): string => (spec.kind === 'landmark' ? `${spec.name}#${spec.id ?? ''}` : JSON.stringify(spec));

describe('the issues of the daily paper', () => {
  it('come out one a day, the newest last, each with one mission of every kind in the page\'s order', () => {
    const dates = DAILY_ISSUES.map((i) => i.date);
    expect(dates).toEqual([...new Set(dates)].sort());
    for (const issue of DAILY_ISSUES) {
      expect(issue.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(issue.missions.map((m) => m.kind)).toEqual(DAILY_KINDS);
      for (const m of issue.missions) {
        expect(m.quest.id).toBe(dailyQuestId(issue.date, m.kind));
        expect(m.source.url).toMatch(/^https:\/\//);
        expect(m.headline.length).toBeGreaterThan(20);
        for (const d of m.dialogs ?? []) expect(d.id.startsWith(`${m.quest.id}.`), d.id).toBe(true);
      }
    }
  });

  it('name only registered people, vehicles and pickups', () => {
    for (const m of DAILY_ISSUES.flatMap((i) => i.missions)) {
      expect(CHARACTER_BY_ID[m.quest.giver], m.quest.giver).toBeDefined();
      for (const d of m.dialogs ?? []) for (const n of Object.values(d.nodes)) expect(CHARACTER_BY_ID[n.speaker], n.speaker).toBeDefined();
      for (const a of m.quest.steps.flatMap((s) => [...(s.onStart ?? []), ...(s.onDone ?? [])])) {
        if (a.do === 'spawnVehicle') expect(VEHICLE_BY_ID[a.vehicle], a.vehicle).toBeDefined();
        if (a.do === 'spawnNpc') expect(NPC_BY_ID[a.npc], a.npc).toBeDefined();
        if (a.do === 'spawnPickup') expect(PICKUP_BY_ID[a.pickup], a.pickup).toBeDefined();
        if (a.do === 'message') expect(CHARACTER_BY_ID[a.from], a.from).toBeDefined();
      }
    }
  });

  it('stand on the district\'s map, or name in `needs` every place past it', () => {
    for (const m of DAILY_ISSUES.flatMap((i) => i.missions)) {
      const needs = new Set((m.needs ?? []).map(placeId));
      for (const spec of placesOf(m)) {
        if (needs.has(placeId(spec))) continue;
        expect(world.locate(spec), `${m.quest.id}: ${placeId(spec)}`).not.toBeNull();
        const a = world.resolveAnchor(spec);
        expect(world.isInsideBuilding(a.x, a.y), `${m.quest.id}: ${placeId(spec)} outside walls`).toBe(false);
      }
    }
  });
});

it('no vehicle of a mission stands on a phone booth', () => {
  const phones = boothsOn((spec) => world.locate(spec)).map((b) => world.resolveAnchor(b.at));
  expect(phones.length).toBeGreaterThan(0);
  for (const m of DAILY_ISSUES.flatMap((i) => i.missions)) {
    if (m.needs) continue;
    for (const a of m.quest.steps.flatMap((s) => [...(s.onStart ?? []), ...(s.onDone ?? [])])) {
      if (a.do !== 'spawnVehicle') continue;
      const at = world.resolveAnchor(a.at);
      for (const o of phones) expect(dist(at.x, at.y, o.x, o.y) / M, `${m.quest.id}: ${a.tag}`).toBeGreaterThan(5);
    }
  }
});

it('a character with a body of their own wears a grown-up one of that sex, the same each time', () => {
  for (const c of CHARACTERS) {
    if (!c.body) continue;
    const worn = bodyOf('civilian', 1, c.id);
    expect(bodyOf('civilian', 2, c.id), c.id).toBe(worn);
    expect(PEOPLE_MODELS.bodies[worn], c.id).toMatchObject({ group: 'adult', set: c.body });
  }
});

describe('a player\'s daily paper', () => {
  /** As if every step of it were done. */
  const finish = (s: Slot, kind: DailyKind): void => {
    s.quests.active = null;
    s.bus.emit('QUEST_COMPLETED', { quest: dailyQuestId(s.daily.issue.date, kind), reward: 0, ending: '' });
  };

  it('starts a mission from the page, one at a time, and lets it be given up and played again', () => {
    const s = player();
    expect(playIntent(s, { do: 'playDaily', kind: 'quick' })).toBe(true);
    expect(s.quests.active?.def.id).toBe(dailyQuestId(s.daily.issue.date, 'quick'));
    expect(s.daily.stateOf('quick')).toBe('playing');
    // another is taken straight in its place
    const other = DAILY_KINDS.find((k) => k !== 'quick' && s.daily.stateOf(k) === 'open')!;
    expect(playIntent(s, { do: 'playDaily', kind: other })).toBe(true);
    expect(s.daily.stateOf(other)).toBe('playing');
    expect(s.daily.stateOf('quick')).toBe('open');
    expect(playIntent(s, { do: 'playDaily', kind: 'quick' })).toBe(true);
    expect(playIntent(s, { do: 'dropDaily' })).toBe(true);
    expect(s.quests.active).toBeNull();
    expect(s.messages.banner?.subtitle).toBe(TEXT.daily.dropped);
    expect(playIntent(s, { do: 'dropDaily' })).toBe(false);
    expect(s.daily.stateOf('quick')).toBe('open');
    expect(s.daily.start('quick')).toBe(true);
  });

  it('never gives up a mission that is not the paper\'s', () => {
    const s = player();
    expect(s.quests.start('tsarigradsko_boost')).toBe(true);
    expect(s.daily.drop()).toBe(false);
    expect(s.quests.active).not.toBeNull();
  });

  it('is played once each, and earns the stamp, then the gold one, once', () => {
    const s = player();
    DAILY_KINDS.forEach((kind, i) => {
      finish(s, kind);
      finish(s, kind);
      expect(s.daily.count).toBe(i + 1);
      expect(s.daily.stateOf(kind)).toBe('done');
      expect(s.daily.start(kind)).toBe(false);
      expect(s.daily.stamps).toEqual({ all: i + 1 >= DAILY_STAMP.stamp ? 1 : 0, gold: i + 1 >= DAILY_STAMP.gold ? 1 : 0 });
    });
  });

  it('remembers how each mission ended, for a later issue to recall', () => {
    const s = player();
    const id = dailyQuestId(s.daily.issue.date, 'quick');
    expect(s.story.remembers(id)).toBe(false);
    expect(s.daily.start('quick')).toBe(true);
    // played to its end, however its steps went
    (s.quests as unknown as { complete(): void }).complete();
    expect(s.daily.stateOf('quick')).toBe('done');
    expect(s.story.remembers(id)).toBe(true);
    expect(typeof s.flags.questMemory).toBe('string');
    // it is part of what is saved, as plain text
    expect(JSON.parse(JSON.stringify(s.flags)).questMemory).toBe(s.flags.questMemory);
  });

  it('starts afresh with a new issue: what was done of an older one counts for nothing', () => {
    const s = player();
    s.flags[DailyPaper.FLAG] = '2020-01-01:quick,drive';
    expect(s.daily.count).toBe(0);
    finish(s, 'big');
    expect(s.flags[DailyPaper.FLAG]).toBe(`${s.daily.issue.date}:big`);
  });

  it('does not offer a mission whose places the map does not hold', () => {
    const s = player();
    for (const m of s.daily.issue.missions) expect(s.daily.stateOf(m.kind), m.kind).toBe(m.needs ? 'missing' : 'open');
  });

  describe('leads from mission to mission', () => {
    /** Seconds of play later, the last banner read. */
    const later = (s: Slot, seconds: number): void => {
      s.messages.banner = null;
      s.daily.update(seconds);
    };

    it('by itself only after the banner on the screen, and leaves the point marked on the map', () => {
      const s = player();
      s.daily.enter();
      s.messages.showBanner('ДОБРЕ ДОШЪЛ', '', '#ffffff', 7);
      s.daily.update(100);
      expect(running(s)).toBe('');
      const marked = { x: 10, y: 20, label: '' };
      s.gps.waypoint = marked;
      later(s, 100);
      expect(running(s)).toBe('quick');
      expect(s.gps.waypoint).toBe(marked);
    });

    const running = (s: Slot): string => s.quests.active?.def.id.split('.').at(-1) ?? '';

    it('shows the first one as theirs at once, starts it when they are out of the paper, then the next', () => {
      const s = player();
      s.daily.enter();
      expect(s.daily.stateOf('quick')).toBe('playing');
      s.state = 'paused';
      later(s, DAILY_LEAD.first + 1);
      expect(running(s)).toBe('');
      s.state = 'playing';
      later(s, DAILY_LEAD.first + 1);
      expect(running(s)).toBe('quick');
      finish(s, 'quick');
      const second = s.daily.next;
      expect(second).not.toBe('');
      expect(second).not.toBe('quick');
      later(s, DAILY_LEAD.after - 1);
      expect(running(s)).toBe('');
      later(s, 2);
      expect(running(s)).toBe(second);
    });

    it('leaves them be once they give one up, also before it started, until they choose or come in again', () => {
      const s = player();
      s.daily.enter();
      expect(playIntent(s, { do: 'dropDaily' })).toBe(true);
      expect(s.daily.stateOf('quick')).toBe('open');
      later(s, 100);
      expect(running(s)).toBe('');
      // only their line was lost: nothing changes; coming in anew, the first is theirs again
      s.daily.enter(true);
      expect(s.daily.next).toBe('');
      s.daily.enter();
      expect(s.daily.next).toBe('quick');
    });

    it('starts a failed one over only once they have gone from there', () => {
      const s = player();
      s.daily.start('quick');
      s.quests.fail('late');
      later(s, 100);
      expect(running(s)).toBe('');
      const body = s.player.vehicle ?? s.player;
      body.x += (DAILY_LEAD.gone + 1) * M;
      later(s, 100);
      expect(running(s)).toBe('quick');
    });

    it('gives way to the story, whose phone rings meanwhile, and starts over after it', () => {
      const s = player();
      s.daily.start('quick');
      s.interaction.updatePhones();
      expect(s.interaction.rings.size).toBe(1);
      expect(s.gps.main()?.label).toBe(TEXT.gps.booth);
      expect(s.gps.target()?.line ?? 'paper').toBe('paper');
      expect(s.story.begin('tsarigradsko_boost')).toBe(true);
      expect(running(s)).toBe('tsarigradsko_boost');
      expect(s.daily.stateOf('quick')).toBe('busy');
      s.interaction.updatePhones();
      expect(s.interaction.rings.size).toBe(0);
      s.quests.fail('');
      later(s, DAILY_LEAD.after + 1);
      expect(running(s)).toBe('quick');
    });

    it('people with a job come up only when no mission of it is on or about to be', () => {
      const s = player();
      s.daily.enter();
      for (let i = 0; i < 400; i++) s.encounters.update(1);
      expect(s.encounters.waiting).toBeNull();
      s.daily.drop();
      for (let i = 0; i < 400 && !s.encounters.waiting; i++) s.encounters.update(1);
      expect(s.encounters.waiting).not.toBeNull();
    });

    it('someone already waiting with a job still asks during it: three arrows, and it gives way to the job', () => {
      const s = player();
      for (let i = 0; i < 400 && !s.encounters.waiting; i++) s.encounters.update(1);
      const job = s.encounters.waiting!;
      s.daily.start('quick');
      s.interaction.updatePhones();
      s.encounters.update(1);
      expect(s.gps.main()?.line).toBe('main');
      expect(s.gps.job()).toMatchObject({ line: 'job', kind: 'person', x: job.giver.at.x, y: job.giver.at.y });
      // the paper's own arrow whenever its step has a place
      expect(s.gps.daily()?.line).toBe(s.quests.marker() ? 'paper' : undefined);
      expect(s.quests.start(job.quest.id)).toBe(true);
      expect(s.quests.active?.def.id).toBe(job.quest.id);
      expect(s.gps.daily()).toBeNull();
      expect(s.gps.job()?.line).toBe(s.quests.marker() ? 'job' : undefined);
      expect(s.daily.next).toBe('quick');
    });

    it('has nothing left to start once all are done', () => {
      const s = player();
      for (const kind of DAILY_KINDS) finish(s, kind);
      s.daily.enter();
      expect(s.daily.next).toBe('');
    });
  });

  it('lies open as they come in, and closing it is the way into play', () => {
    const s = player();
    s.page.greet();
    expect([s.state, s.page.open]).toEqual(['paused', 'paper']);
    // then the picture of the story mission they have come to, and only then play
    s.page.choose('page_back');
    expect([s.state, s.page.open, s.page.story?.id]).toEqual(['paused', 'story', s.quests.nextStoryQuest()!.id]);
    s.page.choose('page_back');
    expect([s.state, s.page.open]).toEqual(['playing', '']);
    s.state = 'paused';
    s.page.choose('paper');
    s.page.choose('page_back');
    expect([s.state, s.page.open]).toEqual(['paused', '']);
  });

  it('starts a mission chosen as they come in after the story\'s picture', () => {
    const s = player();
    s.page.greet();
    s.page.choose('daily:quick');
    expect([s.page.open, s.quests.active]).toEqual(['story', null]);
    s.page.choose('page_back');
    expect([s.state, s.quests.active?.def.id]).toEqual(['playing', dailyQuestId(s.daily.issue.date, 'quick')]);
  });

  it('goes straight into play once the whole story is done', () => {
    const s = player();
    for (const q of s.quests.stories) s.quests.completed.add(q.id);
    s.page.greet();
    s.page.choose('page_back');
    expect([s.state, s.page.open]).toEqual(['playing', '']);
  });

  it('takes only a mission\'s kind from the network', () => {
    expect(isIntent({ do: 'playDaily', kind: 'riddle' })).toBe(true);
    expect(isIntent({ do: 'playDaily', kind: 'constructor' })).toBe(false);
    expect(isIntent({ do: 'playDaily' })).toBe(false);
    expect(isIntent({ do: 'dropDaily' })).toBe(true);
  });
});
