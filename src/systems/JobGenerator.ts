import { M } from '../core/math';
import type { Rng } from '../core/math';
import { getCharacter } from '../data/characters';
import type { DialogPhoto, DialogTree } from '../data/dialogs';
import { ENCOUNTERS } from '../data/jobs';
import { PLACE_KINDS } from '../data/placeKinds';
import { TEXT } from '../data/text';
import type { FilledStep, JobPlace, JobSpot, JobTemplate, JobVariant } from '../data/jobs';
import type { QuestDef, QuestStepDef } from '../data/quests';
import type { PhaseId } from '../data/timeOfDay';
import type { AnchorSpec } from '../world/WorldMap';
import type { Place } from '../world/Places';
import { districts } from '../world/Districts';
import { closesAt } from '../world/placeFacts';
import type { WeekTime } from '../world/placeFacts';

/** How the offer ended when the player said yes (`DIALOG_ENDED`'s outcome). */
export const JOB_ACCEPTED = 'accepted';

/** Where a job finds its places (the map's `Places`; a fake one in tests). */
export interface PlaceSource {
  near(
    kinds: string[], x: number, y: number, min: number, max: number, rnd: () => number,
    opts?: { snap?: AnchorSpec['snap']; skip?: Set<string>; open?: WeekTime; names?: string[]; cuisine?: string[]; ok?: (p: Place) => boolean },
  ): Place | null;
  around(base: Place, min: number, max: number, rnd: () => number, snap?: AnchorSpec['snap']): Place | null;
}

/** A job made up for one meeting: plain data, so it can be saved or sent to another player. */
export interface Job {
  quest: QuestDef;
  /** What the person says, and the player's yes or no. */
  offer: DialogTree;
  /** What the people the job sends you to ask say (`say` on a step): one line each. */
  dialogs: DialogTree[];
  giver: { npc: string; character: string; tag: string; at: Place };
  /** The template it was made from, and its variant (by index). */
  template: string;
  variant: number;
}

/** Roads wind: the way is about this much longer than the straight line. */
const DETOUR = 1.3;
/** `{to.dist}` is said to the nearest so many metres. */
const SAY_DIST = 50;
/** Keys whose `$slot` strings are places (a step's, an action's, a stop's). */
const PLACE_KEYS = new Set(['at', 'to', 'stops']);
/** `{to.dir}`: the way from the place it is measured from, as one of eight (north first, clockwise). */
const direction = (from: Place, to: Place): string => {
  const bearing = (Math.atan2(to.x - from.x, -(to.y - from.y)) / (Math.PI * 2) + 1) % 1;
  return TEXT.directions[Math.round(bearing * 8) % 8]!;
};

const isSpot = (d: JobPlace | JobSpot): d is JobSpot => 'around' in d;
const inHours = ([from, to]: [number, number], hour: number): boolean => (from <= to ? hour >= from && hour < to : hour >= from || hour < to);

/** How likely meeting this job is now (its weight, by the part of the day and the hour); 0: not now. */
export function jobOdds(t: JobTemplate, phase: PhaseId, hour: number): number {
  if (t.phases && !t.phases.includes(phase)) return 0;
  if (t.hours && !inHours(t.hours, hour)) return t.weight * (t.offHours ?? 0);
  return t.weight;
}
/** `{to}`, `{to.closes}`: a slot of the lines, and what may follow its dot. */
const SLOT = /\{(\w+(?:\.\w+)?)\}/g;
/** Slots left for the quest's objective line to fill. */
const LATER = new Set(['place', 'time']);
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/**
 * Makes one job out of a template (`src/data/jobs.ts`) for someone standing at `at`:
 * picks the variant, the places (real mapped ones, so far apart), the lines and the
 * thing, all from `rng`, and writes the quest and the offer. Null when the map has no
 * places that fit round there. The same seed makes the same job.
 */
export function makeJob(t: JobTemplate, at: Place, places: PlaceSource, rng: Rng, id: string, variant?: number, now?: WeekTime): Job | null {
  const vi = variant ?? t.variants.indexOf(rng.weighted(t.variants, (v) => v.weight)!);
  const v: JobVariant | undefined = t.variants[vi];
  if (!v) return null;
  const who = rng.pick(t.giver.who);
  const character = getCharacter(who.character);
  const rnd = (): number => rng.next();

  // ---- the places, each measured from one before it
  const spots: Record<string, Place> = { giver: at };
  const measured: Record<string, string> = {};
  const used = new Set([at.label]);
  for (const [name, def] of Object.entries({ ...t.places, ...v.places })) {
    let p: Place | null;
    if (isSpot(def)) {
      const base = spots[def.around];
      p = base ? places.around(base, def.min, def.max, rnd, def.snap) : null;
    } else {
      const base = spots[def.from];
      const hood = base && def.otherDistrict ? districts().at(base.x, base.y)?.id : undefined;
      const ok = hood ? (q: Place): boolean => (districts().at(q.x, q.y)?.id ?? hood) !== hood : undefined;
      p = base
        ? places.near(def.kinds, base.x, base.y, def.min, def.max, rnd, { snap: def.snap, skip: used, open: def.open ? now : undefined, names: def.names, cuisine: def.cuisine, ok })
        : null;
    }
    if (!p) return null;
    spots[name] = p;
    measured[name] = isSpot(def) ? def.around : def.from;
    if (!isSpot(def)) used.add(p.label);
  }

  // ---- the way the player goes: pay and time grow with it
  let km = 0,
    from = at;
  const legKm = v.steps.map((s) => {
    // to its place, or round its stops in the order written
    let leg = 0;
    for (const slot of [s.at, ...(s.stops ?? [])]) {
      const to = typeof slot === 'string' ? spots[slot.slice(1)] : undefined;
      if (!to) continue;
      leg += (Math.hypot(to.x - from.x, to.y - from.y) / M / 1000) * DETOUR;
      from = to;
    }
    km += leg;
    return leg;
  });
  const reward = Math.round(((t.reward.base + t.reward.perKm * km) * (v.pay ?? 1)) / 10) * 10;
  const timed = v.limit ?? ENCOUNTERS.giveUp;
  const limit = Math.round((timed.base + timed.perKm * km) / 5) * 5;

  // ---- the words
  const vars: Record<string, string> = {
    name: character.name, who: character.id, item: t.items ? rng.pick(t.items) : '', reward: `$${reward}`, limit: clock(limit),
  };
  for (const [name, p] of Object.entries(spots)) {
    vars[name] = p.label;
    // what the places store knows of it, for the lines that tell it
    const f = p.fact;
    const closes = now && closesAt(f, now);
    if (closes) vars[`${name}.closes`] = closes;
    if (f?.address) vars[`${name}.address`] = f.address;
    const hood = districts().at(p.x, p.y);
    if (hood) vars[`${name}.district`] = hood.short;
    // for a riddle: what it is, the first letter of its name, and where from the place before it
    const word = p.kind && PLACE_KINDS[p.kind]?.word;
    if (word) vars[`${name}.kind`] = word;
    const initial = p.name?.match(/[\p{L}\p{N}]/u)?.[0];
    if (initial) vars[`${name}.initial`] = initial.toUpperCase();
    const base = spots[measured[name] ?? ''];
    if (base && base !== p) {
      vars[`${name}.dir`] = direction(base, p);
      vars[`${name}.dist`] = String(Math.max(SAY_DIST, Math.round(Math.hypot(p.x - base.x, p.y - base.y) / M / SAY_DIST) * SAY_DIST));
    }
  }
  const fill = (s: string): string => s.replace(SLOT, (all, k: string) => vars[k] ?? all);
  // a line is picked among those this job can fill whole (`{to.closes}` only for a place whose hours are known)
  const whole = (s: string): boolean => [...s.matchAll(SLOT)].every((m) => m[1]! in vars || LATER.has(m[1]!));
  const line = (list: string[]): string => {
    const can = list.filter(whole);
    const s = fill(rng.pick(can.length ? can : list));
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const tag = (name: string): string => `${id}.${name}`;
  let missing = false;
  // slots become anchors, `@` names this job's own tags, every other string is filled in
  const write = (x: unknown, key: string): unknown => {
    if (typeof x === 'string') {
      if (PLACE_KEYS.has(key) && x.startsWith('$')) {
        const p = spots[x.slice(1)];
        if (!p) missing = true;
        return p?.spec;
      }
      return x.startsWith('@') ? tag(x.slice(1)) : fill(x);
    }
    if (Array.isArray(x)) return x.map((e) => write(e, key));
    if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, e]) => [k, write(e, k)]));
    return x;
  };
  /** The step with the time its `leg` gives it, if it has one. */
  const withLeg = <S extends { within?: number }>(step: S, leg: FilledStep['leg'], i: number): S =>
    leg ? { ...step, within: Math.round((leg.base + leg.perKm * legKm[i]!) / 5) * 5 } : step;
  // what the people asked say: a conversation of one line each, which the step waits for
  const dialogs: DialogTree[] = [];
  // the quest's steps have none of what only a job's has (`leg`, `say`, `speaker`)
  const steps = (write(v.steps, 'steps') as FilledStep[]).map((s, i): QuestStepDef => {
    if (s.say === undefined) {
      const { leg, say, speaker, ...step } = s;
      return withLeg(step, leg, i);
    }
    const { leg, say, speaker, ...step } = s;
    const tree: DialogTree = {
      id: `${id}.say${i}`,
      start: 'say',
      nodes: { say: { speaker: speaker ?? '', text: line(say), choices: [{ label: TEXT.mission.heard, tone: 'accept' }] } },
    };
    dialogs.push(tree);
    return { ...withLeg(step, leg, i), dialog: tree.id };
  });
  if (missing) return null;

  const quest: QuestDef = {
    id, title: line(t.title), tagline: line(t.tagline), giver: character.id, reward, steps,
    completeText: line(v.completeText), failText: line(t.failText), limit,
    ...(t.fragile ? { fragile: t.fragile } : {}),
  };
  // the first place of the job with a photo (else a chain's logo): the player sees where they are sent
  // never the place of a riddle (a hidden step): its photo would give it away
  const secret = new Set(v.steps.flatMap((s) => (s.hidden && typeof s.at === 'string' ? [s.at.slice(1)] : [])));
  const sent = Object.entries(spots).filter(([name]) => name !== 'giver' && !secret.has(name)).map(([, p]) => p);
  const shot = sent.find((p) => p.fact?.photo);
  const branded = sent.find((p) => p.fact?.logo);
  const photo: DialogPhoto | undefined = shot
    ? { src: shot.fact!.photo!.small, large: shot.fact!.photo!.large, author: shot.fact!.photo!.author, caption: shot.label }
    : branded
      ? { src: branded.fact!.logo!.src, large: branded.fact!.logo!.src, author: '', caption: branded.label, logo: true }
      : undefined;
  const offerId = `${id}.offer`;
  const offer: DialogTree = {
    id: offerId,
    start: 'ask',
    nodes: {
      ask: {
        speaker: character.id,
        text: line(v.ask),
        ...(photo ? { photo } : {}),
        choices: [
          { label: t.yes, tone: 'accept', next: 'yes', effects: [{ do: 'startQuest', quest: id }] },
          { label: t.no, tone: 'decline', next: 'no' },
        ],
      },
      yes: { speaker: character.id, text: line(t.thanks), effects: [{ do: 'outcome', value: JOB_ACCEPTED }] },
      no: { speaker: character.id, text: line(t.bye), effects: [{ do: 'outcome', value: 'declined' }] },
    },
  };
  return { quest, offer, dialogs, giver: { npc: who.npc, character: character.id, tag: tag('giver'), at }, template: t.id, variant: vi };
}
