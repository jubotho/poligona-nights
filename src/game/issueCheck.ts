import { CHARACTER_BY_ID } from '../data/characters';
import { DAILY_CITY, DAILY_KINDS, dailyQuestId } from '../data/daily';
import type { DailyIssue, DailyKind } from '../data/daily';
import type { DialogTree } from '../data/dialogs';
import { PEACEFUL } from '../data/peaceful';
import { questProblems } from '../systems/quest/check';

/**
 * Whether an issue of the daily paper that came as a file (written at night, not built into
 * the game) can be played: held to by the program that writes it and again by the server
 * that takes it. It may use only peaceful kinds of steps and verbs, never money, the
 * police, the time of day or what the player owns. It may branch (`note`, `if`, `endings`,
 * `orElse`), and every way through it is then held to the same.
 */
const STEPS = ['GO_TO_LOCATION', 'TALK_TO_NPC', 'DELIVER_VEHICLE', 'FIND_ITEM', 'WAIT_AT', 'LOOK_AT', 'PHOTO_OF', 'VISIT_ALL', 'FOLLOW', 'RACE', 'ASK_ALL', 'CHOOSE_ONE', 'COLLECT', 'CATCH', 'SHADOW', 'PICK_UP', 'LIFT_VEHICLE', 'SPRAY'];
const STEP_KEYS: Record<string, (x: unknown) => boolean> = {
  type: (x) => STEPS.includes(x as string), text: line, at: anchor, stops: (x) => Array.isArray(x) && x.length > 1 && x.length <= 6 && x.every(anchor),
  radius: within(4, 100), seconds: within(1, 30), within: within(20, 1800), pace: within(0.4, 1.1), maxKmh: within(10, 90),
  tag: line, dialog: line, inVehicle: line, withNpc: line, protect: lines, clues: lines, onFoot: flag, hidden: flag, search: flag, siren: flag,
  by: (x) => Array.isArray(x) && x.length > 0 && x.every((c) => ['car', 'van', 'truck', 'bike'].includes(c as string)), onStart: actions, onDone: actions,
  if: fact, unless: fact, orElse: actions,
  people: (x) => Array.isArray(x) && x.length >= 2 && x.length <= 4 && x.every((p) => isObj(p) && only(p, ['tag', 'dialog', 'note']) && line(p.tag) && line(p.dialog) && (p.note === undefined || fact(p.note))),
};
/** The lists of actions a step has. */
const ACTION_LISTS = ['onStart', 'onDone', 'orElse'];
/** What each verb takes; `?`: may be left out. */
const VERBS: Record<string, Record<string, (x: unknown) => boolean>> = {
  spawnVehicle: { tag: line, vehicle: (x) => PEACEFUL.vehicles.includes(x as string) || PEACEFUL.service.includes(x as string), at: anchor, 'color?': (x) => typeof x === 'string' && /^#[\da-f]{6}$/i.test(x), 'keys?': flag },
  spawnNpc: { tag: line, npc: (x) => PEACEFUL.npcs.includes(x as string), at: anchor, 'character?': (x) => has(CHARACTER_BY_ID, x), 'count?': within(1, 6) },
  spawnPickup: { tag: line, pickup: (x) => PEACEFUL.pickups.includes(x as string), at: anchor, 'count?': within(1, 8), 'spread?': within(5, 60) },
  dismiss: { tag: line }, follow: { tag: line }, despawn: { tag: line }, runAway: { tag: line }, stay: { tag: line }, chipIn: { 'n?': within(1, 3) },
  walk: { tag: line, to: anchor, 'pace?': within(0.8, 1.6) },
  message: { from: (x) => has(CHARACTER_BY_ID, x), text: line },
  note: { fact },
};
/** The most nodes of a talk, answers at one of them, and other endings of a mission. */
const MOST = { nodes: 16, answers: 4, endings: 4, recalls: 2 };
/** A mission recalls only missions of the issues so many days before its own. */
const RECALL_DAYS = 3;
const SNAPS = ['road', 'curb', 'open', 'park', 'yard', 'lane', 'none'];
const REWARD = [100, 1500] as const;

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
function line(x: unknown): boolean {
  return typeof x === 'string' && x.length > 0 && x.length <= 300;
}
function lines(x: unknown): boolean {
  return Array.isArray(x) && x.length > 0 && x.length <= 6 && x.every(line);
}
/** The name of something noted in a quest. */
function fact(x: unknown): boolean {
  return typeof x === 'string' && /^[a-z][a-z0-9_]{0,23}$/.test(x);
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
  for (const k of ['if', 'unless']) if (x[k] !== undefined && !fact(x[k])) return `${x.do}: its ${k} is no fact's name`;
  const extra = Object.keys(x).find((k) => !['do', 'if', 'unless'].includes(k) && !(k in takes) && !(`${k}?` in takes));
  return extra ? `${x.do} takes no ${extra}` : null;
};
function actions(x: unknown): boolean {
  return Array.isArray(x) && x.length <= 12;
}

const only = (x: Record<string, unknown>, keys: string[]): boolean => Object.keys(x).every((k) => keys.includes(k));
/** What an answer may do: note a fact, nothing else. */
const notes = (x: unknown): boolean => Array.isArray(x) && x.length > 0 && x.length <= 2 && x.every((a) => isObj(a) && a.do === 'note' && fact(a.fact) && Object.keys(a).length === 2);

/**
 * A talk that ends whatever is answered: nodes said one after another, a node that asks with
 * up to four answers, each leading on or ending it; an answer may note a fact. Every node is
 * known and reached, and none comes round again.
 */
function talk(d: unknown, id: string): d is DialogTree {
  if (!isObj(d) || typeof d.id !== 'string' || !d.id.startsWith(`${id}.`) || !line(d.id) || !isObj(d.nodes) || Object.keys(d).length !== 3) return false;
  const nodes = d.nodes;
  const ids = Object.keys(nodes);
  if (!ids.length || ids.length > MOST.nodes) return false;
  const known = (x: unknown): x is string => typeof x === 'string' && Object.hasOwn(nodes, x);
  for (const n of Object.values(nodes)) {
    if (!isObj(n) || !has(CHARACTER_BY_ID, n.speaker) || !line(n.text) || !only(n, ['speaker', 'text', 'next', 'choices'])) return false;
    if (n.next !== undefined && (n.choices !== undefined || !known(n.next))) return false;
    if (n.choices === undefined) continue;
    if (!Array.isArray(n.choices) || !n.choices.length || n.choices.length > MOST.answers) return false;
    for (const c of n.choices as unknown[]) {
      if (!isObj(c) || !line(c.label) || !['accept', 'push', 'ask', 'decline'].includes(c.tone as string) || !only(c, ['label', 'tone', 'next', 'effects'])) return false;
      if ((c.next !== undefined && !known(c.next)) || (c.effects !== undefined && !notes(c.effects))) return false;
    }
  }
  // from its start: every node is come to, and none leads back to one before it
  const state = new Map<string, 'open' | 'closed'>();
  const ends = (at: string): boolean => {
    if (state.get(at) === 'open') return false;
    if (state.get(at) === 'closed') return true;
    state.set(at, 'open');
    const n = nodes[at] as { next?: string; choices?: { next?: string }[] };
    const on = n.choices ? n.choices.flatMap((c) => (c.next === undefined ? [] : [c.next])) : n.next === undefined ? [] : [n.next];
    if (!on.every(ends)) return false;
    state.set(at, 'closed');
    return true;
  };
  return known(d.start) && ends(d.start) && state.size === ids.length;
}

export function issueProblems(raw: unknown): string[] {
  if (!isObj(raw) || typeof raw.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.date) || !Array.isArray(raw.missions)) return ['an issue has a date and missions'];
  const date = raw.date;
  const out: string[] = [];
  if (raw.missions.map((m: unknown) => isObj(m) && m.kind).join() !== DAILY_KINDS.join()) return [`missions: one of each kind, in this order: ${DAILY_KINDS.join(', ')}`];
  const c = raw.city;
  if (c !== undefined && !(isObj(c) && only(c, ['title', 'text', 'doneText', 'goal', 'reward']) && line(c.title) && line(c.text) && line(c.doneText) && within(...DAILY_CITY.goals)(c.goal) && within(...REWARD)(c.reward))) {
    out.push(`city: { title, text, doneText, goal: ${DAILY_CITY.goals.join(' to ')}, reward: ${REWARD.join(' to ')} }`);
  }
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
    const f = q.fragile;
    if (f !== undefined && !(isObj(f) && only(f, ['knocks', 'speed', 'from', 'orElse']) && within(1, 6)(f.knocks) && within(2, 12)(f.speed) && (f.from === undefined || within(0, 10)(f.from)) && (f.orElse === undefined || actions(f.orElse)))) say('fragile: { knocks 1-6, speed 2-12, from?, orElse? }');
    for (const a of isObj(f) && Array.isArray(f.orElse) ? f.orElse : []) {
      const why = actionProblem(a);
      if (why) say(`fragile orElse: ${why}`);
    }
    const ends = q.endings;
    if (ends !== undefined && !(Array.isArray(ends) && ends.length > 0 && ends.length <= MOST.endings && ends.every((e) => isObj(e) && only(e, ['if', 'completeText', 'reward']) && fact(e.if) && line(e.completeText) && (e.reward === undefined || within(...REWARD)(e.reward))))) {
      say(`endings: 1 to ${MOST.endings} of { if: a fact, completeText, reward?: ${REWARD.join(' to ')} }`);
    }
    const back = q.recalls;
    const days = (from: string): number => Math.round((Date.parse(date) - Date.parse(from)) / 86_400_000);
    const recall = (key: unknown): boolean => {
      const at = typeof key === 'string' ? /^daily\.(\d{4}-\d{2}-\d{2})\.([a-z]+)(:[a-z0-9_]{0,24})?$/.exec(key) : null;
      return !!at && DAILY_KINDS.includes(at[2] as DailyKind) && days(at[1]!) >= 1 && days(at[1]!) <= RECALL_DAYS;
    };
    if (back !== undefined && !(isObj(back) && Object.keys(back).length > 0 && Object.keys(back).length <= MOST.recalls && Object.entries(back).every(([f, key]) => fact(f) && recall(key)))) {
      say(`recalls: 1 or ${MOST.recalls} of fact: a mission of the ${RECALL_DAYS} issues before it, with its ending or without`);
    }
    const extra = Object.keys(q).find((k) => !['id', 'title', 'tagline', 'giver', 'reward', 'steps', 'completeText', 'failText', 'limit', 'fragile', 'endings', 'recalls'].includes(k));
    if (extra) say(`a quest takes no ${extra}`);

    const dialogs: DialogTree[] = [];
    if (m.dialogs !== undefined && !Array.isArray(m.dialogs)) say('dialogs: a list');
    for (const d of Array.isArray(m.dialogs) ? (m.dialogs as unknown[]) : []) {
      if (talk(d, id)) dialogs.push(d);
      else say(`a talk is wrong: ${isObj(d) ? String(d.id) : '?'} (its speaker is a character id, its lines are texts, an answer leads to a line of it or ends it and may only note a fact, nothing comes round again)`);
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
      for (const name of ACTION_LISTS) {
        for (const a of Array.isArray(s[name]) ? (s[name] as unknown[]) : []) {
          const why = actionProblem(a);
          if (why) bad(why);
        }
      }
    });
    // what the player is to drive comes with its keys: getting in is never taking it
    const driven = new Set(q.steps.flatMap((s: Record<string, unknown>) => [s.inVehicle, s.type === 'DELIVER_VEHICLE' && s.inVehicle === undefined ? s.tag : undefined]).filter((t) => typeof t === 'string'));
    for (const s of whole ? (q.steps as Record<string, unknown>[]) : []) {
      for (const a of ACTION_LISTS.flatMap((name) => (s[name] ?? []) as Record<string, unknown>[])) {
        if (a.do === 'spawnVehicle' && driven.has(a.tag as string) && a.keys !== true) say(`spawnVehicle '${String(a.tag)}': the player drives it, so give keys: true`);
      }
    }
    if (whole && isObj(q)) out.push(...questProblems(q as unknown as DailyIssue['missions'][number]['quest'], Object.fromEntries(dialogs.map((d) => [d.id, d]))));
  });
  return out;
}
