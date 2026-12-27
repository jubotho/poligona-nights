import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math';
import { CHARACTER_BY_ID } from '../src/data/characters';
import { JOB_REACH, JOB_TEMPLATES } from '../src/data/jobs';
import type { JobPlace } from '../src/data/jobs';
import { districts } from '../src/world/Districts';
import { PLACE_KINDS } from '../src/data/placeKinds';
import type { Action } from '../src/data/actions';
import { NPC_BY_ID } from '../src/data/npcs';
import { VEHICLE_BY_ID } from '../src/data/vehicles';
import { OPEN_SPOT, PICKUP_BY_ID, WORLD_CONFIG } from '../src/data/world';
import { ACTIONS } from '../src/game/Actions';
import { JOB_ACCEPTED, jobOdds, makeJob } from '../src/systems/JobGenerator';
import type { Job } from '../src/systems/JobGenerator';
import { STEP_HANDLERS } from '../src/systems/QuestSystem';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { Places } from '../src/world/Places';
import type { Place } from '../src/world/Places';
import { photoExtras } from '../src/world/Imagery';
import { WorldMap } from '../src/world/WorldMap';
import { closesAt, landmarkRef, openAt } from '../src/world/placeFacts';
import type { PlaceFact } from '../src/world/placeFacts';

const M = 14;
let world: WorldMap;
let places: Places;
/** Spots the player may be at when someone appears: across the district. */
const centres: { x: number; y: number }[] = [];

beforeAll(() => {
  const read = <T>(name: string): T => JSON.parse(readFileSync(fileURLToPath(new URL(`../data/map/${name}`, import.meta.url)), 'utf8')) as T;
  // as the game has it: with the tree crowns and parked cars found in the aerial photos
  world = new WorldMap(parseOsm(read<OsmData>('osm.json')), 'baked', photoExtras(read('cars.json'), read('canopy.json')));
  places = new Places(world);
  const start = world.resolveAnchor(WORLD_CONFIG.playerStart);
  centres.push(start);
  for (const name of ['кв. Полигона', 'Gabco', 'McDonald', 'Печатница на БНБ', 'Бизнес Център Евротур']) {
    const lm = world.findLandmark(name)!;
    centres.push({ x: lm.x, y: lm.y });
  }
});

/** Every job of one template and variant made from a few seeds round each centre. */
function jobsOf(t: (typeof JOB_TEMPLATES)[number], variant: number, seeds = 4): { jobs: Job[]; tries: number } {
  const jobs: Job[] = [];
  let tries = 0;
  for (const c of centres) {
    for (let s = 1; s <= seeds; s++) {
      const rng = new Rng(s * 7919 + variant);
      const rnd = (): number => rng.next();
      const at = places.near(t.giver.at, c.x, c.y, 45, 140, rnd) ?? places.beside(t.giver.at, c.x, c.y, 45, 140, rnd);
      if (!at) continue;
      tries++;
      const job = makeJob(t, at, places, rng, `job${s}`, variant);
      if (job) jobs.push(job);
    }
  }
  return { jobs, tries };
}

const anchorsOf = (job: Job): { name: string; at: Place['spec'] }[] => {
  const out: { name: string; at: Place['spec'] }[] = [{ name: 'giver', at: job.giver.at.spec }];
  job.quest.steps.forEach((s, i) => {
    if (s.at) out.push({ name: `step ${i}`, at: s.at });
    (s.stops ?? []).forEach((at, k) => out.push({ name: `step ${i} stop ${k}`, at }));
    for (const a of [...(s.onStart ?? []), ...(s.onDone ?? [])]) if ('at' in a) out.push({ name: `step ${i} ${a.do}`, at: a.at });
  });
  return out;
};

describe('Jobs on the street', () => {
  it('only names registered NPC types, characters, pickups, verbs and step kinds', () => {
    const ids = new Set<string>();
    for (const t of JOB_TEMPLATES) {
      expect(ids.has(t.id), `${t.id} is unique`).toBe(false);
      ids.add(t.id);
      expect(t.variants.length).toBeGreaterThan(0);
      for (const w of t.giver.who) {
        expect(NPC_BY_ID[w.npc], w.npc).toBeDefined();
        expect(CHARACTER_BY_ID[w.character], w.character).toBeDefined();
      }
      for (const v of t.variants) {
        for (const s of v.steps) {
          expect(STEP_HANDLERS[s.type]).toBeDefined();
          for (const a of [...(s.onStart ?? []), ...(s.onDone ?? [])] as Action[]) {
            expect(ACTIONS[a.do], a.do).toBeDefined();
            if (a.do === 'spawnPickup') expect(PICKUP_BY_ID[a.pickup], a.pickup).toBeDefined();
            if (a.do === 'spawnNpc') expect(NPC_BY_ID[a.npc], a.npc).toBeDefined();
            if (a.do === 'spawnNpc' && a.character) expect(CHARACTER_BY_ID[a.character], a.character).toBeDefined();
            if (a.do === 'spawnVehicle') expect(VEHICLE_BY_ID[a.vehicle], a.vehicle).toBeDefined();
          }
          // someone asked says something, as a character of the game
          if (s.say) expect(s.type, `${t.id}: say`).toBe('TALK_TO_NPC');
          if (s.speaker) expect(CHARACTER_BY_ID[s.speaker], s.speaker).toBeDefined();
          for (const stop of s.stops ?? []) expect(typeof stop === 'string' && stop.startsWith('$'), `${t.id}: a stop is a place of the job`).toBe(true);
        }
        // every place a step names is one the template or the variant defines
        const names = new Set(['giver', ...Object.keys(t.places), ...Object.keys(v.places ?? {})]);
        for (const s of v.steps) {
          for (const at of [s.at, ...(s.stops ?? [])]) if (typeof at === 'string') expect(names.has(at.slice(1)), `${t.id}: ${at}`).toBe(true);
        }
        // a timed job says how long it has
        if (v.limit) expect(v.steps.some((s) => s.text.includes('{time}')), `${t.id} shows its time`).toBe(true);
      }
    }
    for (const { word } of Object.values(PLACE_KINDS)) expect(word).toMatch(/^[а-я ]+$/);
  });

  it('makes jobs out of every template and variant, all over the real district', () => {
    let named = 0;
    for (const t of JOB_TEMPLATES) {
      t.variants.forEach((v, vi) => {
        // a job for places of one name (the airport, a chain) is made where they are: is one on this map?
        const defs = Object.values({ ...t.places, ...v.places }).filter((d): d is JobPlace => 'kinds' in d && !!d.names);
        const here = defs.every((d) => world.landmarks.some((l) => d.kinds.includes(l.kind) && d.names!.some((n) => l.name.toLowerCase().includes(n.toLowerCase()))));
        if (!here) return;
        if (defs.length) named++;
        const { jobs, tries } = jobsOf(t, vi);
        expect(tries, `${t.id}/${vi}: someone to ask`).toBeGreaterThanOrEqual(centres.length * 3);
        expect(jobs.length / tries, `${t.id}/${vi}: jobs made`).toBeGreaterThan(0.7);
      });
    }
    expect(named, 'jobs for places of one name the district has').toBeGreaterThan(2);
  });

  it('keeps every place of a job within 3 km of the one before it (the owner\'s reach)', () => {
    for (const t of JOB_TEMPLATES) {
      for (const v of [{ places: t.places }, ...t.variants]) {
        for (const [name, d] of Object.entries(v.places ?? {})) expect(d.max, `${t.id}: ${name}`).toBeLessThanOrEqual(JOB_REACH);
      }
    }
  });

  it('sends a ride across town into another neighbourhood, and names it', () => {
    const t = JOB_TEMPLATES.find((j) => j.id === 'cross_town')!;
    const { jobs } = jobsOf(t, 0, 4);
    expect(jobs.length).toBeGreaterThan(5);
    let named = 0;
    for (const j of jobs) {
      const to = j.quest.steps[0]!.at!;
      const p = world.resolveAnchor(to, false);
      const from = districts().at(j.giver.at.x, j.giver.at.y)?.id;
      const there = districts().at(p.x, p.y)?.id;
      if (from && there) expect(there, 'another neighbourhood').not.toBe(from);
      if (/в (ж\.к\. |кв\. )?[А-Я]/.test(j.offer.nodes.ask!.text) && there) named++;
    }
    expect(named).toBeGreaterThan(0);
  });

  it('names only real places a player can get to, within the template’s distances', () => {
    const start = world.resolveAnchor(WORLD_CONFIG.playerStart);
    const from = world.nav.nearestCore(start.x, start.y)!;
    for (const t of JOB_TEMPLATES) {
      t.variants.forEach((v, vi) => {
        for (const job of jobsOf(t, vi, 2).jobs) {
          for (const { name, at } of anchorsOf(job)) {
            const label = `${t.id}/${vi} ${name}`;
            if (at.kind === 'landmark') expect(world.locate(at), `${label} resolves by name`).not.toBeNull();
            const a = world.resolveAnchor(at);
            expect(world.inBounds(a.x, a.y), `${label} in bounds`).toBe(true);
            expect(world.isInsideBuilding(a.x, a.y), `${label} outside walls`).toBe(false);
            const node = world.nav.nearestCore(a.x, a.y, 60 * M);
            expect(node, `${label} by a road`).not.toBeNull();
            expect(world.nav.findPath(from, node!), `${label} reachable`).not.toBeNull();
          }
          // the first place a step goes to is as far from where they stand as the template says
          const i = v.steps.findIndex((s) => typeof s.at === 'string');
          const first = i >= 0 ? { ...t.places, ...v.places }[(v.steps[i]!.at as string).slice(1)] : undefined;
          const step0 = job.quest.steps[i];
          if (step0?.at && first && 'from' in first && first.from === 'giver') {
            const a = world.resolveAnchor(step0.at);
            const d = Math.hypot(a.x - job.giver.at.x, a.y - job.giver.at.y) / M;
            expect(d, `${label(t.id, vi)} first leg`).toBeGreaterThan(first.min * 0.8);
            expect(d, `${label(t.id, vi)} first leg`).toBeLessThan(first.max * 1.2);
          }
        }
      });
    }
  });

  it('puts the people who ask out in the open: never in bushes or on a lawn, never in a tree', () => {
    let open = 0,
      all = 0;
    for (const t of JOB_TEMPLATES) {
      for (const job of jobsOf(t, 0, 2).jobs) {
        const a = job.giver.at;
        all++;
        const ground = world.groundAt(a.x, a.y);
        const inTree = world.crownGrid.queryRadius(a.x, a.y, 8 * M).some((c) => Math.hypot(c.x - a.x, c.y - a.y) < c.r * M);
        if (!OPEN_SPOT.avoid.includes(ground) && !inTree) open++;
      }
    }
    expect(all).toBeGreaterThan(20);
    expect(open / all, `${open} of ${all} in the open`).toBeGreaterThan(0.99);
  });

  it('writes everything out: no slots, no unfilled words, its own tags, a yes and a no', () => {
    for (const t of JOB_TEMPLATES) {
      t.variants.forEach((_, vi) => {
        for (const job of jobsOf(t, vi, 2).jobs) {
          const q = job.quest;
          const texts = [q.title, q.tagline, q.completeText, q.failText, ...Object.values(job.offer.nodes).map((n) => n.text)];
          for (const s of q.steps) texts.push(s.text);
          for (const x of texts) {
            // only the objective's own {place} and {time} are left; `$200` is money, `$to` a slot
            expect(x.replace(/\{(place|time)\}/g, ''), `${t.id}: ${x}`).not.toMatch(/[{}]|\$[a-z]|@[a-z]/);
            expect(x.trim().length).toBeGreaterThan(0);
          }
          for (const s of q.steps) {
            for (const tag of [s.tag, s.withNpc, s.inVehicle, ...(s.protect ?? [])]) if (tag) expect(tag.startsWith(`${q.id}.`), tag).toBe(true);
            for (const a of [...(s.onStart ?? []), ...(s.onDone ?? [])]) {
              if ('tag' in a) expect(a.tag.startsWith(`${q.id}.`), a.tag).toBe(true);
              if (a.do === 'message') expect(CHARACTER_BY_ID[a.from], a.from).toBeDefined();
            }
          }
          expect(q.reward).toBeGreaterThan(0);
          // every job ends some time, so a stuck one cannot keep the payphones quiet for ever
          expect(q.limit).toBeGreaterThan(30);
          expect(q.reward % 10).toBe(0);
          expect(CHARACTER_BY_ID[q.giver]).toBeDefined();
          // the offer: a yes that starts this very job, a no, and every branch leads somewhere
          const d = job.offer;
          const choices = d.nodes[d.start]!.choices!;
          expect(choices.map((c) => c.tone).sort()).toEqual(['accept', 'decline']);
          expect(choices.find((c) => c.tone === 'accept')!.effects).toContainEqual({ do: 'startQuest', quest: q.id });
          for (const c of choices) expect(d.nodes[c.next!]).toBeDefined();
          expect(d.nodes.yes!.effects).toContainEqual({ do: 'outcome', value: JOB_ACCEPTED });
        }
      });
    }
  });

  it('makes the same job from the same seed, and different ones from others', () => {
    const t = JOB_TEMPLATES[0]!;
    const c = centres[1]!;
    const make = (seed: number): Job | null => {
      const rng = new Rng(seed);
      const rnd = (): number => rng.next();
      const at = (places.near(t.giver.at, c.x, c.y, 45, 140, rnd) ?? places.beside(t.giver.at, c.x, c.y, 45, 140, rnd))!;
      return makeJob(t, at, places, rng, 'job1');
    };
    expect(make(42)).toEqual(make(42));
    const all = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((s) => JSON.stringify(make(s)?.quest.steps)));
    expect(all.size).toBeGreaterThan(4);
  });

  it('reads places as the player would: a kind word before a bare name', () => {
    expect(Places.label('Зора', 'pharmacy')).toBe('аптека „Зора“');
    expect(Places.label('Аптека Зора', 'pharmacy')).toBe('Аптека Зора');
    expect(Places.label('Дрогерия "Медидом"', 'pharmacy')).toBe('Дрогерия "Медидом"');
    expect(Places.label('бл. 12', 'block')).toBe('бл. 12');
  });
});

const label = (id: string, vi: number): string => `${id}/${vi}`;

describe('Games on the street', () => {
  const made = (id: string): Job => {
    const t = JOB_TEMPLATES.find((o) => o.id === id)!;
    const job = jobsOf(t, 0).jobs[0];
    expect(job, id).toBeDefined();
    return job!;
  };

  it('writes a riddle: what the place is, its first letter and which way, its marker hidden', () => {
    const step = made('riddle_hunt').quest.steps[0]!;
    expect(step.hidden && step.onFoot).toBe(true);
    expect(step.text).toMatch(/^Намери [а-я ]+ от загадката/);
    expect(step.clues![0]).toMatch(/^На около \d+ м на (север|юг|изток|запад|североизток|северозапад|югоизток|югозапад) от мястото, където говорихме$/);
    // the offer shows no photo of the place, though the store has one: it would give the riddle away
    const photo = { small: '/a.jpg', large: '/b.jpg', author: 'тест' };
    places.facts = { get: (id: string) => ({ id, name: 'Място', hours: null, phone: null, address: null, photo }) } as unknown as Places['facts'];
    try {
      expect(made('riddle_hunt').offer.nodes.ask!.photo).toBeUndefined();
      expect(made('food_craving').offer.nodes.ask!.photo?.src).toBe('/a.jpg');
    } finally {
      places.facts = null;
    }
    expect(step.clues![1]).toMatch(/^Името започва с „[\p{Lu}\p{N}]“$/u);
  });

  it('turns what the people asked say into one-line conversations the steps wait for', () => {
    const job = made('lost_cat');
    const talks = job.quest.steps.filter((s) => s.type === 'TALK_TO_NPC');
    expect(talks).toHaveLength(2);
    expect(job.dialogs.map((d) => d.id)).toEqual(talks.map((s) => s.dialog));
    const first = job.dialogs[0]!.nodes[job.dialogs[0]!.start]!;
    expect(first.speaker).toBe('baba_pena');
    expect(first.text).toContain('чичо Гошо');
    expect(first.choices).toHaveLength(1);
    // the steps keep only what a quest knows
    expect(talks.some((s) => 'say' in s || 'speaker' in s)).toBe(false);
  });

  it('sends a poster round three real stops, any order, and pays for the whole round', () => {
    const job = made('concert_posters');
    const step = job.quest.steps[0]!;
    expect(step.type).toBe('VISIT_ALL');
    expect(step.stops).toHaveLength(3);
    for (const stop of step.stops!) expect(stop.kind).toBe('landmark');
    expect(job.quest.reward).toBeGreaterThan(120);
  });
});

describe('When a job is met', () => {
  const base = JOB_TEMPLATES[0]!;
  it('keeps to its parts of the day and its hours, past midnight too', () => {
    const night = { ...base, weight: 2, hours: [20, 7] as [number, number] };
    expect(jobOdds(night, 'night', 23)).toBe(2);
    expect(jobOdds(night, 'night', 3)).toBe(2);
    expect(jobOdds(night, 'day', 12)).toBe(0);
    expect(jobOdds({ ...night, offHours: 0.25 }, 'day', 12)).toBe(0.5);
    expect(jobOdds({ ...base, weight: 1, phases: ['day'] }, 'night', 12)).toBe(0);
    expect(jobOdds({ ...base, weight: 1, hours: [7, 11] }, 'sunrise', 7)).toBe(1);
    expect(jobOdds({ ...base, weight: 1, hours: [7, 11] }, 'day', 11)).toBe(0);
  });
});

describe('Jobs and the places store', () => {
  // nights open 20:00–02:00 every day, days 08:00–20:00: a fake store for the map's pharmacies
  const night: [number, number][][] = Array.from({ length: 7 }, () => [[1200, 1560]]);
  const day: [number, number][][] = Array.from({ length: 7 }, () => [[480, 1200]]);
  const fake = (id: string): PlaceFact => {
    const odd = Number(id.slice(1)) % 2 === 1;
    return { id, name: `Аптека ${id}`, hours: odd ? night : day, phone: null, address: 'ул. Тестова 1', photo: odd ? { small: `/photos/${id}-0-320.webp`, large: `/photos/${id}-0-1024.webp`, author: 'Тест' } : null, brand: null, logo: null, cuisine: [] };
  };
  const at23 = { day: 2, minute: 23 * 60 };

  it('reads a place\'s closing time off its week', () => {
    const f = fake('n1');
    expect(closesAt(f, at23)).toBe('2:00');
    expect(closesAt(f, { day: 3, minute: 60 })).toBe('2:00'); // still the night before
    expect(closesAt(f, { day: 3, minute: 3 * 60 })).toBeNull(); // shut
    const always: PlaceFact = { ...f, hours: Array.from({ length: 7 }, () => [[0, 1440]]) };
    expect(closesAt(always, at23)).toBeNull(); // never closes
    expect(openAt(always, at23)).toBe('open');
    expect(openAt({ ...f, hours: null }, at23)).toBe('unknown');
    expect(landmarkRef({ id: 5, kind: 'block' })).toBe('w5');
    expect(landmarkRef({ id: 5, kind: 'pharmacy' })).toBe('n5');
  });

  it('sends you only to a place open then, tells when it shuts and shows its photo', () => {
    const withFacts = new Places(world);
    const asked: string[] = [];
    withFacts.facts = { get: (id) => (asked.push(id), id.startsWith('n') ? fake(id) : null) };
    const t = JOB_TEMPLATES.find((j) => j.id === 'night_pharmacy')!;
    let made = 0,
      told = 0;
    for (const c of centres) {
      for (let s = 1; s <= 6; s++) {
        const rng = new Rng(s * 104729);
        const rnd = (): number => rng.next();
        const at = withFacts.near(t.giver.at, c.x, c.y, 45, 140, rnd) ?? withFacts.beside(t.giver.at, c.x, c.y, 45, 140, rnd);
        const job = at && makeJob(t, at, withFacts, rng, `job${s}`, undefined, at23);
        if (!job) continue;
        made++;
        const to = job.quest.steps[0]!.at!;
        expect(to.kind === 'landmark' && typeof to.id === 'number' && to.id % 2 === 1, 'a pharmacy open at 23:00').toBe(true);
        const ask = job.offer.nodes.ask!;
        expect(ask.text).not.toMatch(/\{/);
        expect(ask.photo?.src).toMatch(/^\/photos\/n\d+-0-320\.webp$/);
        expect(ask.photo?.caption).toContain('Аптека');
        if (ask.text.includes('2:00')) told++;
      }
    }
    expect(asked.length).toBeGreaterThan(0);
    expect(made).toBeGreaterThan(5);
    expect(told, 'some lines tell when it shuts').toBeGreaterThan(0);
  });

  it('without a store, a job never says what it does not know', () => {
    const t = JOB_TEMPLATES.find((j) => j.id === 'night_pharmacy')!;
    const { jobs } = jobsOf(t, 0, 6);
    expect(jobs.length).toBeGreaterThan(5);
    for (const j of jobs) {
      expect(j.offer.nodes.ask!.text).not.toMatch(/\{/);
      expect(j.offer.nodes.ask!.photo).toBeUndefined();
    }
  });
});

describe('Jobs by chain and cuisine', () => {
  it('finds what a place cooks in the store, and pins a chain\'s logo where there is no photo', () => {
    const withFacts = new Places(world);
    // every restaurant cooks sushi and is a chain with a logo, by the store
    withFacts.facts = {
      get: (id) => ({ id, name: `Суши ${id}`, hours: null, phone: null, address: null, photo: null, brand: 'Суши Мания', logo: { src: '/photos/logo-Q1-256.webp', author: '' }, cuisine: ['sushi'] }),
    };
    const t = JOB_TEMPLATES.find((j) => j.id === 'food_craving')!;
    const vi = t.variants.findIndex((v) => v.places?.to && 'cuisine' in v.places.to && v.places.to.cuisine?.includes('sushi'));
    let made = 0;
    for (const c of centres) {
      for (let s = 1; s <= 3; s++) {
        const rng = new Rng(s * 31 + 7);
        const rnd = (): number => rng.next();
        const at = withFacts.near(t.giver.at, c.x, c.y, 45, 140, rnd) ?? withFacts.beside(t.giver.at, c.x, c.y, 45, 140, rnd);
        const job = at && makeJob(t, at, withFacts, rng, `job${s}`, vi, { day: 4, minute: 13 * 60 });
        if (!job) continue;
        made++;
        const pin = job.offer.nodes.ask!.photo!;
        expect(pin.logo).toBe(true);
        expect(pin.src).toBe('/photos/logo-Q1-256.webp');
      }
    }
    expect(made).toBeGreaterThan(5);
  });
});
