import { CHARACTER_BY_ID } from '../data/characters';
import { DAILY_KINDS, dailyQuestId } from '../data/daily';
import type { DailyIssue } from '../data/daily';
import type { DialogTree } from '../data/dialogs';
import { PEACEFUL } from '../data/peaceful';
import { questProblems } from '../systems/quest/check';

/**
 * Whether an issue of the daily paper that came as a file (written at night, not built into
 * the game) can be played: held to by the program that writes it and again by the server
 * that takes it. It may use only peaceful kinds of steps and verbs, never money, the
 * police, the time of day or what the player owns.
 */
const STEPS = ['GO_TO_LOCATION', 'TALK_TO_NPC', 'DELIVER_VEHICLE', 'FIND_ITEM', 'WAIT_AT', 'LOOK_AT', 'PHOTO_OF', 'VISIT_ALL', 'FOLLOW', 'RACE'];
const STEP_KEYS: Record<string, (x: unknown) => boolean> = {
  type: (x) => STEPS.includes(x as string), text: line, at: anchor, stops: (x) => Array.isArray(x) && x.length > 1 && x.length <= 6 && x.every(anchor),
  radius: within(4, 100), seconds: within(1, 30), within: within(20, 1800), pace: within(0.4, 1.1), maxKmh: within(20, 90),
  tag: line, dialog: line, inVehicle: line, withNpc: line, protect: lines, clues: lines, onFoot: flag, hidden: flag,
  by: (x) => Array.isArray(x) && x.length > 0 && x.every((c) => ['car', 'van', 'truck', 'bike'].includes(c as string)), onStart: actions, onDone: actions,
};
/** What each verb takes; `?`: may be left out. */
const VERBS: Record<string, Record<string, (x: unknown) => boolean>> = {
  spawnVehicle: { tag: line, vehicle: (x) => PEACEFUL.vehicles.includes(x as string), at: anchor, 'color?': (x) => typeof x === 'string' && /^#[\da-f]{6}$/i.test(x), 'keys?': flag },
  spawnNpc: { tag: line, npc: (x) => PEACEFUL.npcs.includes(x as string), at: anchor, 'character?': (x) => has(CHARACTER_BY_ID, x), 'count?': within(1, 6) },
  spawnPickup: { tag: line, pickup: (x) => PEACEFUL.pickups.includes(x as string), at: anchor },
  dismiss: { tag: line }, follow: { tag: line }, despawn: { tag: line },
  message: { from: (x) => has(CHARACTER_BY_ID, x), text: line },
};
const SNAPS = ['road', 'curb', 'open', 'park', 'yard', 'lane', 'none'];
const REWARD = [100, 1500] as const;

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
function line(x: unknown): boolean {
  return typeof x === 'string' && x.length > 0 && x.length <= 300;
}
function lines(x: unknown): boolean {
  return Array.isArray(x) && x.length > 0 && x.length <= 6 && x.every(line);
}
function flag(x: unknown): boolean {
  return typeof x === 'boolean';
}
function within(min: number, max: number): (x: unknown) => boolean {
  return (x) => typeof x === 'number' && x >= min && x <= max;
}
function has(list: Record<string, unknown>, x: unknown): boolean {
  return typeof x === 'string' && Object.hasOwn(list, x);
}
/** A named place (one of the city by its number), or a spot beside one. */
function anchor(x: unknown): boolean {
  if (!isObj(x) || (x.snap !== undefined && !SNAPS.includes(x.snap as string)) || (x.label !== undefined && !line(x.label))) return false;
  if (x.kind === 'near') return isObj(x.of) && x.of.kind === 'landmark' && anchor(x.of) && within(0, 300)(x.dist) && (x.bearing === undefined || within(-360, 360)(x.bearing));
  return x.kind === 'landmark' && line(x.name) && (x.id === undefined || Number.isInteger(x.id));
}
const actionProblem = (x: unknown): string | null => {
  if (!isObj(x) || typeof x.do !== 'string' || !Object.hasOwn(VERBS, x.do)) return `no such action ${JSON.stringify(isObj(x) ? x.do : x)}`;
  const takes = VERBS[x.do]!;
  for (const [k, ok] of Object.entries(takes)) {
    const name = k.replace('?', '');
    if (x[name] === undefined ? !k.endsWith('?') : !ok(x[name])) return `${x.do}: its ${name} is missing or wrong`;
  }
  const extra = Object.keys(x).find((k) => k !== 'do' && !(k in takes) && !(`${k}?` in takes));
  return extra ? `${x.do} takes no ${extra}` : null;
};
function actions(x: unknown): boolean {
  return Array.isArray(x) && x.length <= 12;
}

/** A talk that ends: a few nodes said one after another, each known, none twice, the last with the player's answer. */
function talk(d: unknown, id: string): d is DialogTree {
  if (!isObj(d) || typeof d.id !== 'string' || !d.id.startsWith(`${id}.`) || !line(d.id) || !isObj(d.nodes)) return false;
  const nodes = d.nodes;
  if (Object.keys(d).length !== 3 || Object.keys(nodes).length > 8) return false;
  const seen = new Set<string>();
  for (let at = d.start; ; ) {
    if (typeof at !== 'string' || seen.has(at) || !Object.hasOwn(nodes, at)) return false;
    seen.add(at);
    const n = nodes[at];
    if (!isObj(n) || !has(CHARACTER_BY_ID, n.speaker) || !line(n.text)) return false;
    if (Object.keys(n).some((k) => !['speaker', 'text', 'next', 'choices'].includes(k))) return false;
    if (n.next !== undefined && n.choices === undefined) {
      at = n.next;
      continue;
    }
    // the answers end it: none leads on
    const last = Array.isArray(n.choices) && n.choices.length > 0 && n.choices.length <= 4 && n.next === undefined;
    return last && seen.size === Object.keys(nodes).length && (n.choices as unknown[]).every((c) => isObj(c) && line(c.label) && ['accept', 'push', 'ask', 'decline'].includes(c.tone as string) && Object.keys(c).length === 2);
  }
}

export function issueProblems(raw: unknown): string[] {
  if (!isObj(raw) || typeof raw.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.date) || !Array.isArray(raw.missions)) return ['an issue has a date and missions'];
  const date = raw.date;
  const out: string[] = [];
  if (raw.missions.map((m: unknown) => isObj(m) && m.kind).join() !== DAILY_KINDS.join()) return [`missions: one of each kind, in this order: ${DAILY_KINDS.join(', ')}`];
  raw.missions.forEach((m: Record<string, unknown>, i) => {
    const kind = DAILY_KINDS[i]!;
    const say = (what: string): void => void out.push(`${kind}: ${what}`);
    const id = dailyQuestId(date, kind);
    const q = m.quest,
      src = m.source;
    if (!line(m.headline)) say('headline');
    if (!isObj(src) || !line(src.name) || typeof src.url !== 'string' || !/^https?:\/\//.test(src.url)) say('source');
    if (m.needs !== undefined && !(Array.isArray(m.needs) && m.needs.every(anchor))) say('needs');
    if (!isObj(q)) return say('no quest');
    if (q.id !== id) say(`its id is ${id}`);
    for (const k of ['title', 'tagline', 'completeText', 'failText']) if (!line(q[k])) say(k);
    if (!has(CHARACTER_BY_ID, q.giver)) say(`giver: no character '${String(q.giver)}'`);
    if (!within(...REWARD)(q.reward)) say(`reward: ${REWARD.join(' to ')}`);
    if (q.limit !== undefined && !within(60, 3600)(q.limit)) say('limit: 60 to 3600 seconds');
    if (q.fragile !== undefined && !(isObj(q.fragile) && within(1, 6)(q.fragile.knocks) && within(2, 12)(q.fragile.speed) && (q.fragile.from === undefined || within(0, 10)(q.fragile.from)))) say('fragile: { knocks 1-6, speed 2-12, from? }');
    const extra = Object.keys(q).find((k) => !['id', 'title', 'tagline', 'giver', 'reward', 'steps', 'completeText', 'failText', 'limit', 'fragile'].includes(k));
    if (extra) say(`a quest takes no ${extra}`);

    const dialogs: DialogTree[] = [];
    if (m.dialogs !== undefined && !Array.isArray(m.dialogs)) say('dialogs: a list');
    for (const d of Array.isArray(m.dialogs) ? (m.dialogs as unknown[]) : []) {
      if (talk(d, id)) dialogs.push(d);
      else say(`a talk is wrong: ${isObj(d) ? String(d.id) : '?'} (its speaker is a character id, its lines are texts, the last one has the player's answer)`);
    }
    if (!Array.isArray(q.steps) || !q.steps.length || q.steps.length > 10 || !q.steps.every(isObj)) return say('steps: 1 to 10');
    let whole = true;
    q.steps.forEach((s: Record<string, unknown>, k) => {
      const bad = (what: string): void => {
        whole = false;
        say(`step ${k} ${String(s.type)}: ${what}`);
      };
      for (const [key, x] of Object.entries(s)) if (!Object.hasOwn(STEP_KEYS, key) || !STEP_KEYS[key]!(x)) bad(`${key} is ${Object.hasOwn(STEP_KEYS, key) ? 'wrong' : 'no field of a step'}`);
      if (!line(s.text)) bad('text');
      for (const list of [s.onStart, s.onDone]) {
        for (const a of Array.isArray(list) ? list : []) {
          const why = actionProblem(a);
          if (why) bad(why);
        }
      }
    });
    if (whole && isObj(q)) out.push(...questProblems(q as unknown as DailyIssue['missions'][number]['quest'], Object.fromEntries(dialogs.map((d) => [d.id, d]))));
  });
  return out;
}
