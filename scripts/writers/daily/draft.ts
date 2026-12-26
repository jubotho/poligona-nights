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

export interface DraftTalk {
  speaker: string;
  lines: string[];
  answer: string;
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
  fragile?: { knocks: number; speed: number; from?: number };
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
/** The fields whose `$name` is a place. */
const PLACE_KEYS = new Set(['at', 'to', 'stops']);

/** One draft made into a mission, with what stands in the way of it. */
function toMission(raw: unknown, date: string, news: News[], city: City): { mission: DailyMission | null; problems: string[] } {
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
  const dialogs = Object.entries(d.talks ?? {}).flatMap(([name, t]): DialogTree[] => {
    if (!isObj(t) || !Array.isArray(t.lines) || !t.lines.length || t.lines.length > 4) {
      say(`talks.${name}: { speaker, lines (1 to 4), answer }`);
      return [];
    }
    const { speaker, lines, answer } = t;
    return [{
      id: `${id}.${name}`,
      start: 'n0',
      nodes: Object.fromEntries(lines.map((text, i) => [`n${i}`, i < lines.length - 1 ? { speaker, text, next: `n${i + 1}` } : { speaker, text, choices: [{ label: answer, tone: 'accept' as const }] }])),
    }];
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
        ...(d.fragile !== undefined ? { fragile: d.fragile } : {}),
      },
    },
  };
}

/** The issue the drafts make, null while something stands in the way. */
export function toIssue(raw: unknown, date: string, news: News[], city: City): { issue: DailyIssue | null; problems: string[] } {
  if (!Array.isArray(raw)) return { issue: null, problems: ['missions: a list'] };
  const made = raw.map((r) => toMission(r, date, news, city));
  const problems = made.flatMap((m) => m.problems);
  const missions = DAILY_KINDS.flatMap((kind) => made.flatMap((m) => (m.mission?.kind === kind ? [m.mission] : [])));
  if (!problems.length && missions.map((m) => m.kind).join() !== DAILY_KINDS.join()) problems.push(`missions: one of each kind (${DAILY_KINDS.join(', ')})`);
  if (new Set(missions.map((m) => m.source.url)).size < missions.length) problems.push('news: each mission from a different item');
  return { issue: problems.length ? null : { date, missions }, problems };
}
