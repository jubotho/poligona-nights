/**
 * An issue of the daily paper as the writer hands it in, made into the game's own
 * (`DailyIssue`). The writer names each place once, by its number in the city's list
 * (`city.ts`), and says `$name` for it in the steps; the news it is made from by its number
 * in the day's list, so an address or a newspaper can never be made up.
 */
import { DAILY_KINDS, dailyQuestId } from '../../../src/data/daily';
import type { DailyIssue, DailyKind, DailyMission } from '../../../src/data/daily';
import type { DialogTree } from '../../../src/data/dialogs';
import type { QuestDef } from '../../../src/data/quests';
import type { AnchorSpec } from '../../../src/world/WorldMap';
import type { City } from './city';
import type { News } from './feeds';

/** A talk: what someone says, line after line, and the player's one reply, or a few to choose from. */
export interface DraftTalk {
  speaker: string;
  lines: string[];
  answer?: string;
  /** Replies to choose from: each may note a fact in the mission, and be answered back (`then`). */
  answers?: { say: string; note?: string; then?: string[] }[];
}
export interface DraftMission {
  kind: DailyKind;
  news: number;
  headline: string;
  title: string;
  tagline: string;
  giver: string;
  reward: number;
  places: Record<string, { place: number; dist?: number; bearing?: number; snap?: string; label?: string }>;
  talks?: Record<string, DraftTalk>;
  steps: Record<string, unknown>[];
  completeText: string;
  failText: string;
  limit?: number;
  fragile?: { knocks: number; speed: number; from?: number; orElse?: unknown[] };
  endings?: { if: string; completeText: string; reward?: number }[];
  /** What the player did yesterday, noted from the start: a fact, and which of yesterday's missions (with which ending). */
  recalls?: Record<string, { mission: DailyKind; ending?: string }>;
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
/** The fields whose `$name` is a place. */
const PLACE_KEYS = new Set(['at', 'to', 'stops']);

/** One draft made into a mission, with what stands in the way of it. */
function toMission(raw: unknown, date: string, news: News[], city: City, yesterday?: DailyIssue): { mission: DailyMission | null; problems: string[] } {
  const problems: string[] = [];
  if (!isObj(raw)) return { mission: null, problems: ['a mission is an object'] };
  const d = raw as unknown as DraftMission;
  const say = (what: string): void => void problems.push(`${String(d.kind)}: ${what}`);
  if (!DAILY_KINDS.includes(d.kind)) say(`kind is one of ${DAILY_KINDS.join(', ')}`);
  const from = Number.isInteger(d.news) ? news[d.news] : undefined;
  if (!from) say(`news: no item number ${String(d.news)}`);
  if (!Array.isArray(d.steps) || !d.steps.every(isObj)) say('steps: a list of objects');
  if (!isObj(d.places)) say('places: an object of places');
  if (d.talks !== undefined && !isObj(d.talks)) say('talks: an object of talks');
  if (problems.length) return { mission: null, problems };

  const id = dailyQuestId(date, d.kind);
  const spots = new Map<string, AnchorSpec>();
  const needs = new Map<string, AnchorSpec>();
  for (const [name, p] of Object.entries(d.places)) {
    const lm = isObj(p) ? city.byId(p.place) : null;
    if (!lm) {
      say(`places.${name}: no place number ${isObj(p) ? String(p.place) : '?'}: take the numbers find_places gives`);
      continue;
    }
    const named: AnchorSpec = { kind: 'landmark', name: lm.name, id: lm.id };
    needs.set(String(lm.id), named);
    const snap = (p.snap ?? 'curb') as AnchorSpec['snap'];
    const label = p.label ? { label: p.label } : {};
    if (p.dist !== undefined && !(p.dist >= 0 && p.dist <= 300)) say(`places.${name}.dist: 0 to 300 metres from the place it is measured from`);
    spots.set(name, p.dist ? { kind: 'near', of: { ...named, snap: 'none' }, dist: p.dist, bearing: p.bearing ?? 0, snap, ...label } : { ...named, snap, ...label });
  }

  const write = (x: unknown, key: string): unknown => {
    if (typeof x === 'string' && PLACE_KEYS.has(key)) {
      const spot = spots.get(x.replace(/^\$/, ''));
      if (!spot) say(`${key} '${x}' is none of its places`);
      return spot;
    }
    if (key === 'dialog' && typeof x === 'string') {
      if (!d.talks?.[x]) say(`dialog '${x}' is none of its talks`);
      return `${id}.${x}`;
    }
    if (Array.isArray(x)) return x.map((e) => write(e, key));
    if (isObj(x)) return Object.fromEntries(Object.entries(x).map(([k, e]) => [k, write(e, k)]));
    return x;
  };
  const steps = write(d.steps, 'steps') as QuestDef['steps'];
  const recalls: Record<string, string> = {};
  for (const [name, r] of Object.entries(d.recalls === undefined ? {} : isObj(d.recalls) ? d.recalls : { '?': null })) {
    const was = isObj(r) ? yesterday?.missions.find((m) => m.kind === r.mission) : undefined;
    const ends = ['', ...(was?.quest.endings ?? []).map((e) => e.if)];
    if (!was) say(`recalls.${name}: { mission: the kind of one of yesterday's missions, ending? }${yesterday ? '' : '; there was no issue yesterday, so nothing can be recalled'}`);
    else if (isObj(r) && r.ending !== undefined && !ends.includes(r.ending as string)) say(`recalls.${name}: yesterday's ${was.kind} has no ending '${String(r.ending)}': one of ${ends.map((e) => `"${e}"`).join(', ')}, or leave it out`);
    else recalls[name] = was.quest.id + (isObj(r) && r.ending !== undefined ? `:${String(r.ending)}` : '');
  }
  const dialogs = Object.entries(d.talks ?? {}).flatMap(([name, t]): DialogTree[] => {
    const lines = isObj(t) && Array.isArray(t.lines) ? t.lines : [];
    type Answer = NonNullable<DraftTalk['answers']>[number];
    const answers: Answer[] = isObj(t) && Array.isArray(t.answers) ? t.answers : isObj(t) && t.answers === undefined ? [{ say: t.answer! }] : [];
    if (!lines.length || lines.length > 4 || !answers.length || answers.length > 3 || !answers.every((a) => isObj(a) && (a.then === undefined || (Array.isArray(a.then) && a.then.length <= 2)))) {
      say(`talks.${name}: { speaker, lines (1 to 4), answer } or { speaker, lines, answers: 2 or 3 of { say, note?, then?: 1 or 2 lines } }`);
      return [];
    }
    const speaker = t.speaker;
    const nodes: Record<string, unknown> = {};
    lines.forEach((text, i) => (nodes[`n${i}`] = { speaker, text, ...(i < lines.length - 1 ? { next: `n${i + 1}` } : {}) }));
    // the last line asks; what is said back to an answer is its own run of lines
    (nodes[`n${lines.length - 1}`] as { choices: unknown[] }).choices = answers.map((a, k) => {
      const back = a.then ?? [];
      back.forEach((text, i) => (nodes[`a${k}n${i}`] = { speaker, text, ...(i < back.length - 1 ? { next: `a${k}n${i + 1}` } : {}) }));
      return { label: a.say, tone: k === 0 ? 'accept' : 'ask', ...(back.length ? { next: `a${k}n0` } : {}), ...(a.note !== undefined ? { effects: [{ do: 'note', fact: a.note }] } : {}) };
    });
    return [{ id: `${id}.${name}`, start: 'n0', nodes } as unknown as DialogTree];
  });
  if (problems.length || !from) return { mission: null, problems };
  return {
    problems,
    mission: {
      kind: d.kind,
      headline: d.headline,
      source: { name: from.source, url: from.url },
      needs: [...needs.values()],
      ...(dialogs.length ? { dialogs } : {}),
      quest: {
        id, title: d.title, tagline: d.tagline, giver: d.giver, reward: d.reward, steps, completeText: d.completeText, failText: d.failText,
        ...(d.limit !== undefined ? { limit: d.limit } : {}),
        ...(d.fragile !== undefined ? { fragile: write(d.fragile, 'fragile') as QuestDef['fragile'] } : {}),
        ...(d.endings !== undefined ? { endings: d.endings } : {}),
        ...(d.recalls !== undefined ? { recalls } : {}),
      },
    },
  };
}

/** What the writer has handed in so far: the missions as drafts, and the face of the city's goal. */
export interface Handed {
  missions: unknown;
  city?: unknown;
}

const kindOf = (m: unknown): unknown => (isObj(m) && DAILY_KINDS.includes(m.kind as DailyKind) ? m.kind : null);

/**
 * A hand-in laid over what was handed in before: a mission takes the place of the one of its
 * kind, the others stay as they were, and so does the city's goal when it is left out. So an
 * issue sent back is mended by handing in only what changes, not all of it again.
 */
export function mended(before: Handed, input: unknown): Handed {
  const o = isObj(input) ? input : {};
  const city = o.city ?? before.city;
  if (o.missions !== undefined && !Array.isArray(o.missions)) return { missions: o.missions, city };
  const now = (o.missions ?? []) as unknown[];
  // what had no kind of its own was never kept
  const kept = (Array.isArray(before.missions) ? before.missions : []).filter((m) => kindOf(m) && !now.some((n) => kindOf(n) === kindOf(m)));
  return { missions: [...kept, ...now], city };
}

/** The kinds a hand-in holds, as the log names them. */
export const kindsOf = (input: unknown): string =>
  (isObj(input) && Array.isArray(input.missions) ? input.missions : []).map((m) => String(kindOf(m) ?? '?')).concat(isObj(input) && input.city !== undefined ? ['city'] : []).join(', ') || 'nothing';

/** The issue the drafts make, null while something stands in the way. `yesterday`: the issue before it, whose missions it may recall. */
export function toIssue(raw: unknown, date: string, news: News[], city: City, yesterday?: DailyIssue): { issue: DailyIssue | null; problems: string[] } {
  if (!Array.isArray(raw)) return { issue: null, problems: ['missions: a list'] };
  const made = raw.map((r) => toMission(r, date, news, city, yesterday));
  const problems = made.flatMap((m) => m.problems);
  const missions = DAILY_KINDS.flatMap((kind) => made.flatMap((m) => (m.mission?.kind === kind ? [m.mission] : [])));
  if (!problems.length && missions.map((m) => m.kind).join() !== DAILY_KINDS.join()) problems.push(`missions: one of each kind (${DAILY_KINDS.join(', ')})`);
  if (new Set(missions.map((m) => m.source.url)).size < missions.length) problems.push('news: each mission from a different item');
  return { issue: problems.length ? null : { date, missions }, problems };
}
