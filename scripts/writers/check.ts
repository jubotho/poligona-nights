/**
 * What a job written by the model (or by hand) must be before it is played: the game's own
 * names only, every place and tag defined before it is used, sane numbers, every word the
 * player reads Bulgarian, nothing a game for 13 and up must not have, and made on the real
 * map. The writers' room (`main.ts`) asks the editor to fix what this finds; the tests
 * (`tests/writtenJobs.test.ts`) hold every written job to it.
 */
import { CHARACTER_BY_ID } from '../../src/data/characters';
import type { CharacterDef, PortraitSpec } from '../../src/data/characters';
import { JOB_REACH } from '../../src/data/jobs';
import type { JobPlace, JobSpot, JobStep, JobTemplate, JobVariant } from '../../src/data/jobs';
import { NPC_BY_ID } from '../../src/data/npcs';
import { PLACE_KINDS } from '../../src/data/placeKinds';
import { PHASES } from '../../src/data/timeOfDay';
import { VEHICLE_BY_ID } from '../../src/data/vehicles';
import { PICKUP_BY_ID } from '../../src/data/world';

export interface Issue {
  /** Where: `variants[1].steps[0].text`. */
  at: string;
  what: string;
}

/** What a written job may use: a peaceful errand of the street, never the police or the story. */
export const WRITERS = {
  /** Who may ask, and who a job may put on the street. */
  npcs: ['civilian', 'pensioner', 'tracksuit', 'cabbie', 'courier'],
  /** The cars a job may put on the street (to follow, to race, to bring back). */
  vehicles: ['taxi', 'octavia', 'corolla', 'golf', 'yaris', 'clio', 'duster', 'passat', 'tucson', 'sportage', 'qashqai', 'cclass', 'bmw3', 'a4', 'eclass', 'm4', 'mustang', 'gtr', 'p911', 'sprinter', 'transit', 'transporter'],
  pickups: ['lost_item'],
  steps: ['GO_TO_LOCATION', 'TALK_TO_NPC', 'DELIVER_VEHICLE', 'FIND_ITEM', 'WAIT_AT', 'LOOK_AT', 'PHOTO_OF', 'VISIT_ALL', 'FOLLOW', 'RACE'],
  // a car to follow or race is sent off by its step (FOLLOW / RACE), never by a verb
  verbs: ['spawnVehicle', 'spawnNpc', 'spawnPickup', 'dismiss', 'follow', 'despawn', 'message', 'intel'],
  vehicleClasses: ['car', 'van', 'truck', 'bike', 'plane'],
  /** Kinds the game's own jobs may name but a written one never: where drink is the point. */
  noKinds: ['bar', 'pub', 'wine', 'winery', 'biergarten', 'brewery', 'alcohol', 'beverages'],
  snaps: ['road', 'curb', 'open', 'park', 'yard', 'lane', 'none'],
  /** The longest line of each kind the player reads (characters). */
  length: { title: 34, tagline: 130, answer: 26, line: 280, objective: 90, clue: 70, name: 26, role: 60, item: 40 },
  /** The fields of a place (where a job sends you), of a spot round one, of a step. */
  placeKeys: ['kinds', 'from', 'min', 'max', 'snap', 'open', 'names', 'cuisine', 'otherDistrict'],
  spotKeys: ['around', 'min', 'max', 'snap'],
  stepKeys: ['type', 'text', 'at', 'radius', 'search', 'tag', 'seconds', 'within', 'inVehicle', 'withNpc', 'protect', 'hidden', 'clues', 'stops', 'onFoot', 'by', 'maxKmh', 'pace', 'onStart', 'onDone', 'leg', 'say', 'speaker'],
};

/** Words a game for 13 and up never says: weapons and harm to people, drink, smoke, drugs, betting, swearing. */
const STEMS = [
  'убий', 'убие', 'убих', 'убит', 'убиец', 'убийств', 'самоуби', 'мъртъв', 'мъртв', 'труп', 'кърв', 'кръв', 'пистолет', 'оръж', 'пушк', 'нож', 'бомб',
  'гранат', 'взрив', 'застрел', 'стреля', 'изстрел', 'пребий', 'пребия', 'пребит', 'набий', 'набия', 'ритни', 'отвлеч', 'заложни', 'открадн', 'краде',
  'крадец', 'крадл', 'кражб', 'обирдж', 'алкохол', 'бира', 'бири', 'бирен', 'ракия', 'ракиj', 'водка', 'уиски', 'коняк', 'шампанск', 'мастик', 'пиян',
  'махмурлук', 'цигар', 'тютюн', 'вейп', 'наргиле', 'наркот', 'дрога', 'дроги', 'хашиш', 'марихуан', 'кокаин', 'хероин', 'екстази', 'амфетамин',
  'канабис', 'хазарт', 'казино', 'залаг', 'облог', 'покер', 'рулетк', 'лотари', 'букмейк', 'секс', 'еротич', 'мамка', 'курв', 'шиба', 'путк', 'гъз',
];
const WORDS = ['вино', 'виното', 'бой', 'бия', 'бие', 'биеш', 'бием', 'биете', 'бият', 'удрям', 'пура', 'пури', 'тото', 'лото'];
/** Words that begin as a bad one and are not (scissors are a hairdresser's). */
const FINE = ['ножиц', 'ножч'];
const CYR = 'а-яёѝ';
const BAD = new RegExp(`(?<![${CYR}])(?:(?:${STEMS.join('|')})[${CYR}]*|(?:${WORDS.join('|')})(?![${CYR}]))`, 'giu');
/** The first word of a line a game for 13 and up never says, else null. */
export function badWord(s: string): string | null {
  for (const m of s.matchAll(BAD)) if (!FINE.some((f) => m[0].toLowerCase().startsWith(f))) return m[0];
  return null;
}

/** The words a line may hold in braces, past the job's places (`{to}`, `{to.kind}`). */
const VARS = ['name', 'item', 'reward', 'limit'];
const PLACE_VARS = ['closes', 'address', 'district', 'kind', 'initial', 'dir', 'dist'];
/** What a spot (no place of the map, no name, no hours) tells of itself. */
const SPOT_VARS = ['district', 'dir', 'dist'];
/** What only some places know (their hours, their address): a list needs a line without them. */
const MAYBE = ['closes', 'address'];
const strings = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === 'string');

/** A face's parts (a record, so the compiler asks for a new one here). */
const HAIR: Record<PortraitSpec['hairStyle'], true> = { short: true, slick: true, bald: true, long: true, bun: true, buzz: true, curly: true, quiff: true };
const BEARDS: Record<PortraitSpec['beard'], true> = { none: true, stubble: true, full: true, mustache: true, goatee: true, vandyke: true };

const isSpot = (d: JobPlace | JobSpot): d is JobSpot => 'around' in d;
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** Every issue of one template; `characters` are the ones this batch brings, beside the game's own. */
export function checkTemplate(raw: unknown, characters: Record<string, CharacterDef> = {}): Issue[] {
  const issues: Issue[] = [];
  const bad = (at: string, what: string): void => void issues.push({ at, what });
  if (!isObj(raw)) return [{ at: '', what: 'not an object' }];
  const t = raw as unknown as JobTemplate;
  const who = (id: string): CharacterDef | undefined => characters[id] ?? CHARACTER_BY_ID[id];

  // ---- the frame
  if (typeof t.id !== 'string' || !/^[a-z][a-z0-9_]{2,48}$/.test(t.id)) bad('id', 'an id of a-z, 0-9 and _ (3 to 49)');
  if (!num(t.weight) || t.weight <= 0 || t.weight > 5) bad('weight', 'a weight above 0, at most 5');
  if (t.phases !== undefined && (!Array.isArray(t.phases) || !t.phases.every((p) => PHASES.some((q) => q.id === p)))) bad('phases', `parts of the day: ${PHASES.map((p) => p.id).join(', ')}`);
  if (t.hours !== undefined && !(Array.isArray(t.hours) && t.hours.length === 2 && t.hours.every((h) => Number.isInteger(h) && h >= 0 && h <= 24))) bad('hours', '[from, to): two whole hours 0-24');
  if (t.offHours !== undefined && (!num(t.offHours) || t.offHours < 0 || t.offHours > 1)) bad('offHours', 'between 0 and 1');
  if (t.fragile !== undefined && !(isObj(t.fragile) && Number.isInteger(t.fragile.knocks) && t.fragile.knocks >= 0 && t.fragile.knocks <= 5 && num(t.fragile.speed) && t.fragile.speed >= 2 && t.fragile.speed <= 15)) bad('fragile', '{ knocks 0-5, speed 2-15 m/s }');
  if (!isObj(t.reward) || !num(t.reward.base) || !num(t.reward.perKm) || t.reward.base < 40 || t.reward.base > 400 || t.reward.perKm < 0 || t.reward.perKm > 300) bad('reward', '{ base 40-400, perKm 0-300 }');

  // ---- who asks, and where they stand
  if (!isObj(t.giver) || !Array.isArray(t.giver.who) || !t.giver.who.length || !Array.isArray(t.giver.at) || !t.giver.at.length) bad('giver', '{ who: [{ npc, character }], at: [kinds] }');
  else {
    t.giver.who.forEach((w, i) => {
      if (!WRITERS.npcs.includes(w?.npc)) bad(`giver.who[${i}].npc`, `one of ${WRITERS.npcs.join(', ')}`);
      if (!who(w?.character)) bad(`giver.who[${i}].character`, `no character "${w?.character}"`);
    });
    t.giver.at.forEach((k, i) => kindOk(k, `giver.at[${i}]`, bad));
  }

  // ---- the places, each measured from one defined before it
  const places = new Set(['giver']);
  const spots = new Set<string>();
  const placesOf = (defs: unknown, at: string, into: Set<string>): void => {
    if (!isObj(defs)) return bad(at, 'an object of places');
    for (const [name, d] of Object.entries(defs)) {
      const where = `${at}.${name}`;
      if (!/^[a-z][a-z0-9_]*$/.test(name) || name === 'giver') bad(where, 'a place is named a-z, 0-9, _ (not giver)');
      if (!isObj(d)) {
        bad(where, 'a place or a spot');
        continue;
      }
      const spot = isSpot(d as unknown as JobPlace | JobSpot);
      if (spot) spots.add(name);
      for (const k of Object.keys(d)) if (!(spot ? WRITERS.spotKeys : WRITERS.placeKeys).includes(k)) bad(`${where}.${k}`, 'no such field');
      const base = spot ? (d as unknown as JobSpot).around : (d as unknown as JobPlace).from;
      if (!into.has(base)) bad(where, `measured from "${base}", which is not a place defined before it`);
      if (!num(d.min) || !num(d.max) || d.min < 0 || d.max <= d.min || d.max > JOB_REACH) bad(where, `0 <= min < max <= ${JOB_REACH} metres`);
      if (d.snap !== undefined && !WRITERS.snaps.includes(d.snap as string)) bad(`${where}.snap`, `one of ${WRITERS.snaps.join(', ')}`);
      if (!spot) {
        const p = d as unknown as JobPlace;
        if (!Array.isArray(p.kinds) || !p.kinds.length) bad(`${where}.kinds`, 'kinds of places');
        else p.kinds.forEach((k, i) => kindOk(k, `${where}.kinds[${i}]`, bad));
        if (p.names !== undefined && !(Array.isArray(p.names) && p.names.every((n) => typeof n === 'string' && n.length >= 3))) bad(`${where}.names`, 'parts of names, 3 letters or more');
      }
      into.add(name);
    }
  };
  placesOf(t.places, 'places', places);

  // ---- the lines the player reads
  const text = (s: unknown, at: string, max: number, vars: Set<string>, step = false): void => {
    if (typeof s !== 'string' || !s.trim()) return bad(at, 'a line of text');
    if (s.length > max) bad(at, `at most ${max} characters (${s.length})`);
    for (const m of s.matchAll(/\{([^}]*)\}/g)) {
      const v = m[1]!;
      const [p, part] = v.split('.');
      const ok = (step && (v === 'place' || v === 'time')) || (!part && (VARS.includes(v) || vars.has(v))) || (!!part && vars.has(p!) && (spots.has(p!) ? SPOT_VARS : PLACE_VARS).includes(part));
      if (!ok) bad(at, `{${v}} is not a word a line may hold here${v === 'who' ? ' (the one who asked is {name})' : ''}`);
      if (v === 'item' && !t.items?.length) bad(at, '{item} with no items');
    }
    const words = s.replace(/\{[^}]*\}/g, '');
    if (/[A-Za-z]/.test(words)) bad(at, 'Latin letters: every word the player reads is Bulgarian');
    if (!/[а-яА-Я]/.test(words) && words.trim()) bad(at, 'no Bulgarian in it');
    const w = badWord(words);
    if (w) bad(at, `"${w}": not in a game for 13 and up (no weapons, harm, drink, smoke, drugs, betting, theft, swearing)`);
  };
  const lines = (list: unknown, at: string, max: number, vars: Set<string>): void => {
    if (!Array.isArray(list) || !list.length) return bad(at, 'a list of lines');
    list.forEach((s, i) => text(s, `${at}[${i}]`, max, vars));
    // a place's hours or address are known only for some: one line must do without them
    if (strings(list) && list.every((s) => [...s.matchAll(/\{[a-z0-9_]+\.([a-z]+)\}/g)].some((m) => MAYBE.includes(m[1]!)))) bad(at, `every line needs a place's ${MAYBE.join(' or ')}, which only some places have: give one without`);
  };
  const plain = (s: unknown, at: string): void => {
    text(s, at, WRITERS.length.answer, new Set());
    if (typeof s === 'string' && s.includes('{')) bad(at, 'an answer of the player is shown as it is: no {words} in it');
  };
  const L = WRITERS.length;
  lines(t.title, 'title', L.title, places);
  lines(t.tagline, 'tagline', L.tagline, places);
  plain(t.yes, 'yes');
  plain(t.no, 'no');
  lines(t.thanks, 'thanks', L.line, places);
  lines(t.bye, 'bye', L.line, places);
  lines(t.failText, 'failText', L.line, places);
  if (t.items !== undefined) {
    // an item is filled into a line, and a line is filled once: no {words} in an item
    lines(t.items, 'items', L.item, new Set());
    if (strings(t.items) && t.items.some((s) => s.includes('{'))) bad('items', 'an item is said as it is: no {words} in it');
  }

  // ---- the variants
  if (!Array.isArray(t.variants) || !t.variants.length) bad('variants', 'at least one variant');
  else t.variants.forEach((v, i) => checkVariant(v, `variants[${i}]`, new Set(places), { text, lines, bad, who, spots }));
  return issues;
}

type Checks = {
  text: (s: unknown, at: string, max: number, vars: Set<string>, step?: boolean) => void;
  lines: (list: unknown, at: string, max: number, vars: Set<string>) => void;
  bad: (at: string, what: string) => void;
  who: (id: string) => CharacterDef | undefined;
  spots: Set<string>;
};

/** What a tag stands for on the street: a car, a person, a thing to pick up. */
type Thing = 'car' | 'person' | 'thing';

function checkVariant(v: JobVariant, at: string, places: Set<string>, c: Checks): void {
  const { text, lines, bad, who } = c;
  if (!isObj(v)) return bad(at, 'a variant');
  if (!num(v.weight) || v.weight <= 0) bad(`${at}.weight`, 'above 0');
  if (v.pay !== undefined && (!num(v.pay) || v.pay < 0.5 || v.pay > 3)) bad(`${at}.pay`, 'between 0.5 and 3');
  if (v.limit !== undefined && !(isObj(v.limit) && num(v.limit.base) && num(v.limit.perKm) && v.limit.base >= 30 && v.limit.base <= 900 && v.limit.perKm >= 0 && v.limit.perKm <= 900)) bad(`${at}.limit`, '{ base 30-900, perKm 0-900 } seconds');
  if (v.places !== undefined && !isObj(v.places)) bad(`${at}.places`, 'an object of places');
  else if (v.places) {
    // a variant's own places, or ones in place of the template's of the same name: checked as the template's
    for (const [name, d] of Object.entries(v.places)) {
      const where = `${at}.places.${name}`;
      if (!/^[a-z][a-z0-9_]*$/.test(name) || name === 'giver') bad(where, 'a place is named a-z, 0-9, _ (not giver)');
      if (!isObj(d)) {
        bad(where, 'a place or a spot');
        continue;
      }
      const spot = isSpot(d);
      if (spot) c.spots.add(name);
      for (const k of Object.keys(d)) if (!(spot ? WRITERS.spotKeys : WRITERS.placeKeys).includes(k)) bad(`${where}.${k}`, 'no such field');
      const base = spot ? d.around : d.from;
      if (!places.has(base) && base !== name) bad(where, `measured from "${base}", not a place of the job`);
      if (!num(d.min) || !num(d.max) || d.min < 0 || d.max <= d.min || d.max > JOB_REACH) bad(where, `0 <= min < max <= ${JOB_REACH} metres`);
      if (d.snap !== undefined && !WRITERS.snaps.includes(d.snap as string)) bad(`${where}.snap`, `one of ${WRITERS.snaps.join(', ')}`);
      if (!spot) {
        if (!Array.isArray(d.kinds) || !d.kinds.length) bad(`${where}.kinds`, 'kinds of places');
        else d.kinds.forEach((k, i) => kindOk(k, `${where}.kinds[${i}]`, bad));
        if (d.names !== undefined && !(Array.isArray(d.names) && d.names.every((n) => typeof n === 'string' && n.length >= 3))) bad(`${where}.names`, 'parts of names, 3 letters or more');
      }
      places.add(name);
    }
  }
  // a timed job shows its time
  if (v.limit && Array.isArray(v.steps) && !v.steps.some((s) => isObj(s) && typeof s.text === 'string' && s.text.includes('{time}'))) bad(`${at}.limit`, 'a timed variant shows its time: {time} in a step\'s text');
  const L = WRITERS.length;
  lines(v.ask, `${at}.ask`, L.line, places);
  lines(v.completeText, `${at}.completeText`, L.line, places);
  if (!Array.isArray(v.steps) || !v.steps.length) return bad(`${at}.steps`, 'at least one step');
  if (v.steps.length > 6) bad(`${at}.steps`, 'at most 6 steps');
  const tags = new Map<string, Thing>([['@giver', 'person']]);
  let timed = !!v.limit;
  v.steps.forEach((s, i) => {
    const where = `${at}.steps[${i}]`;
    if (!isObj(s)) return bad(where, 'a step');
    for (const k of Object.keys(s)) if (!WRITERS.stepKeys.includes(k)) bad(`${where}.${k}`, 'no such field for a written job');
    if (!WRITERS.steps.includes(s.type)) return bad(`${where}.type`, `one of ${WRITERS.steps.join(', ')}`);
    const slot = (x: unknown, f: string): void => {
      if (typeof x !== 'string' || !x.startsWith('$') || !places.has(x.slice(1))) bad(`${where}.${f}`, `a place of the job, as $name (${[...places].join(', ')})`);
    };
    const tagged = (x: unknown, f: string, is?: Thing): void => {
      if (typeof x !== 'string' || !x.startsWith('@') || !tags.has(x)) return bad(`${where}.${f}`, `a tag put on the street before (by an onStart of this or an earlier step), or @giver: ${[...tags.keys()].join(', ')}`);
      if (is && tags.get(x) !== is) bad(`${where}.${f}`, `${x} is a ${tags.get(x)}, and this needs a ${is}`);
    };
    // what it puts on the street comes first, so its tags are known to the step itself
    for (const [list, name] of [[s.onStart, 'onStart'], [s.onDone, 'onDone']] as const) {
      if (list === undefined) continue;
      if (!Array.isArray(list)) {
        bad(`${where}.${name}`, 'a list of actions');
        continue;
      }
      list.forEach((a, k) => checkAction(a as unknown as Record<string, unknown>, `${where}.${name}[${k}]`, places, tags, c, name === 'onStart'));
    }
    if (s.type !== 'VISIT_ALL' && s.type !== 'TALK_TO_NPC') slot(s.at, 'at');
    else if (s.at !== undefined) slot(s.at, 'at');
    if (s.radius !== undefined && (!num(s.radius) || s.radius < 3 || s.radius > 80)) bad(`${where}.radius`, '3 to 80 metres');
    if (s.seconds !== undefined && (!num(s.seconds) || s.seconds < 1 || s.seconds > 60)) bad(`${where}.seconds`, '1 to 60');
    if (s.within !== undefined) bad(`${where}.within`, 'give a leg its time with `leg`, not `within`');
    if (s.leg !== undefined && !(isObj(s.leg) && num(s.leg.base) && num(s.leg.perKm) && s.leg.base >= 20 && s.leg.base <= 600 && s.leg.perKm >= 0 && s.leg.perKm <= 600)) bad(`${where}.leg`, '{ base 20-600, perKm 0-600 } seconds');
    if (s.leg) timed = true;
    if (s.maxKmh !== undefined && (!num(s.maxKmh) || s.maxKmh < 20 || s.maxKmh > 90)) bad(`${where}.maxKmh`, '20 to 90');
    if (s.pace !== undefined && (!num(s.pace) || s.pace < 0.5 || s.pace > 1.2)) bad(`${where}.pace`, '0.5 to 1.2');
    if (s.by !== undefined && !(Array.isArray(s.by) && s.by.length && s.by.every((b) => WRITERS.vehicleClasses.includes(b)))) bad(`${where}.by`, `classes of ${WRITERS.vehicleClasses.join(', ')}`);
    if (s.onFoot && s.by) bad(where, 'on foot and in a vehicle at once');
    if (s.hidden && s.type !== 'GO_TO_LOCATION') bad(`${where}.hidden`, 'only a GO_TO_LOCATION is hidden');
    if (s.clues !== undefined && !s.hidden) bad(`${where}.clues`, 'clues are for a hidden step');
    if (s.hidden && !(Array.isArray(s.clues) && s.clues.length >= 1 && s.clues.length <= 4)) bad(`${where}.clues`, '1 to 4 clues for a hidden step');
    if (s.clues !== undefined && !Array.isArray(s.clues)) bad(`${where}.clues`, 'a list of clues');
    else (s.clues ?? []).forEach((cl, k) => text(cl, `${where}.clues[${k}]`, WRITERS.length.clue, places));
    text(s.text, `${where}.text`, WRITERS.length.objective, places, true);
    // {time}: the job's or the leg's time left, or how long still to wait or look
    if (typeof s.text === 'string' && s.text.includes('{time}') && !timed && s.seconds === undefined) bad(`${where}.text`, '{time} with no limit, leg nor seconds');
    if (s.withNpc !== undefined) tagged(s.withNpc, 'withNpc', 'person');
    if (s.inVehicle !== undefined) tagged(s.inVehicle, 'inVehicle', 'car');
    if (s.protect !== undefined && !Array.isArray(s.protect)) bad(`${where}.protect`, 'a list of tags');
    else (s.protect ?? []).forEach((p, k) => tagged(p, `protect[${k}]`));
    switch (s.type) {
      case 'TALK_TO_NPC':
        tagged(s.tag, 'tag', 'person');
        if (!Array.isArray(s.say) || !s.say.length) bad(`${where}.say`, 'what the person asked says (a list of one or more lines)');
        else lines(s.say, `${where}.say`, WRITERS.length.line, places);
        if (typeof s.speaker !== 'string' || !who(s.speaker)) bad(`${where}.speaker`, 'the character who speaks');
        break;
      case 'FIND_ITEM':
        tagged(s.tag, 'tag', 'thing');
        if (!Array.isArray(s.onStart) || !s.onStart.some((a) => isObj(a) && a.do === 'spawnPickup' && a.tag === s.tag)) bad(where, 'a FIND_ITEM puts its thing out (spawnPickup with its tag) in its own onStart');
        if (!num(s.radius) || s.radius < 10) bad(`${where}.radius`, 'the ring to search: 10 m or more');
        break;
      case 'FOLLOW':
      case 'RACE':
        tagged(s.tag, 'tag', 'car');
        break;
      case 'VISIT_ALL':
        if (!Array.isArray(s.stops) || s.stops.length < 2 || s.stops.length > 6) bad(`${where}.stops`, '2 to 6 stops');
        else s.stops.forEach((x, k) => slot(x, `stops[${k}]`));
        break;
      case 'WAIT_AT':
      case 'LOOK_AT':
        if (!num(s.seconds)) bad(`${where}.seconds`, 'how long');
        break;
      case 'DELIVER_VEHICLE':
        // a car brought (tag), someone carried (withNpc), or both
        if (s.tag !== undefined) tagged(s.tag, 'tag', 'car');
        if (!s.withNpc && !s.tag) bad(where, 'a DELIVER_VEHICLE brings a car (tag) or carries someone (withNpc)');
        break;
    }
    if (s.say !== undefined && s.type !== 'TALK_TO_NPC') bad(`${where}.say`, 'only someone you talk to says something');
  });
}

function checkAction(a: Record<string, unknown>, at: string, places: Set<string>, tags: Map<string, Thing>, c: Checks, start: boolean): void {
  const { text, bad, who } = c;
  if (!isObj(a) || !WRITERS.verbs.includes(a.do as string)) return bad(`${at}.do`, `one of ${WRITERS.verbs.join(', ')}`);
  const slot = (x: unknown, f: string): void => {
    if (typeof x !== 'string' || !x.startsWith('$') || !places.has(x.slice(1))) bad(`${at}.${f}`, 'a place of the job, as $name');
  };
  const tag = a.tag as string | undefined;
  const newTag = (is: Thing): void => {
    if (typeof tag !== 'string' || !/^@[a-z][a-z0-9_]*$/.test(tag) || tag === '@giver') return bad(`${at}.tag`, 'a new tag, @name');
    if (!start) bad(at, 'things are put on the street when a step starts (onStart)');
    tags.set(tag, is);
  };
  switch (a.do) {
    case 'spawnVehicle':
      newTag('car');
      if (!WRITERS.vehicles.includes(a.vehicle as string) || !VEHICLE_BY_ID[a.vehicle as string]) bad(`${at}.vehicle`, `one of ${WRITERS.vehicles.join(', ')}`);
      if (a.color !== undefined && !/^#[0-9a-f]{6}$/i.test(a.color as string)) bad(`${at}.color`, '#rrggbb');
      slot(a.at, 'at');
      break;
    case 'spawnNpc':
      newTag('person');
      if (!WRITERS.npcs.includes(a.npc as string) || !NPC_BY_ID[a.npc as string]) bad(`${at}.npc`, `one of ${WRITERS.npcs.join(', ')}`);
      if (a.character !== undefined && !who(a.character as string)) bad(`${at}.character`, `no character "${a.character}"`);
      if (a.count !== undefined && a.count !== 1) bad(`${at}.count`, 'one person');
      slot(a.at, 'at');
      break;
    case 'spawnPickup':
      newTag('thing');
      if (!WRITERS.pickups.includes(a.pickup as string) || !PICKUP_BY_ID[a.pickup as string]) bad(`${at}.pickup`, `one of ${WRITERS.pickups.join(', ')}`);
      slot(a.at, 'at');
      break;
    case 'dismiss':
    case 'follow':
    case 'despawn':
      if (!tags.has(tag as string)) bad(`${at}.tag`, 'someone or something the job put on the street, or @giver');
      break;
    case 'message':
      if (a.from !== '{who}' && (typeof a.from !== 'string' || !who(a.from))) bad(`${at}.from`, '"{who}" (the one who asked) or a character');
      text(a.text, `${at}.text`, WRITERS.length.line, places);
      break;
    case 'intel':
      slot(a.at, 'at');
      text(a.label, `${at}.label`, WRITERS.length.title, places);
      break;
  }
}

function kindOk(k: unknown, at: string, bad: (at: string, what: string) => void): void {
  const kind = PLACE_KINDS[k as string];
  if (typeof k !== 'string' || (!kind && k !== 'block' && k !== 'building')) bad(at, `no kind of place "${String(k)}"`);
  else if (kind?.avoid || WRITERS.noKinds.includes(k)) bad(at, `a written job never sends anyone to a ${k}`);
}

/** A new character the model drew: Bulgarian name and role, a face of the portrait's own parts. */
export function checkCharacter(raw: unknown): Issue[] {
  const issues: Issue[] = [];
  const bad = (at: string, what: string): void => void issues.push({ at, what });
  if (!isObj(raw)) return [{ at: '', what: 'not an object' }];
  const c = raw as unknown as CharacterDef;
  if (typeof c.id !== 'string' || !/^[a-z][a-z0-9_]{2,30}$/.test(c.id)) bad('id', 'a-z, 0-9, _');
  // one the game has already: only the same one, kept on the review page before
  const had = CHARACTER_BY_ID[c.id];
  if (had && JSON.stringify(had) !== JSON.stringify(c)) bad('id', `"${c.id}" is already a character of the game`);
  for (const [f, max] of [['name', WRITERS.length.name], ['role', WRITERS.length.role]] as const) {
    const s = c[f];
    if (typeof s !== 'string' || !/[а-яА-Я]/.test(s) || /[A-Za-z]/.test(s) || s.length > max) bad(f, `Bulgarian, at most ${max} characters`);
    else if (badWord(s)) bad(f, `"${badWord(s)}": not in a game for 13 and up`);
  }
  if (c.color !== '#ffd23a') bad('color', 'the street\'s yellow, #ffd23a');
  const p = c.portrait as PortraitSpec | undefined;
  if (!isObj(p)) return [...issues, { at: 'portrait', what: 'a portrait' }];
  const hex = (x: unknown): boolean => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);
  for (const f of ['skin', 'hair', 'hatColor', 'jacket', 'shirt'] as const) if (!hex(p[f])) bad(`portrait.${f}`, '#rrggbb');
  for (const f of ['eyes', 'lips'] as const) if (p[f] !== undefined && !hex(p[f])) bad(`portrait.${f}`, '#rrggbb');
  if (!(p.hairStyle in HAIR)) bad('portrait.hairStyle', Object.keys(HAIR).join(', '));
  if (!(p.beard in BEARDS)) bad('portrait.beard', Object.keys(BEARDS).join(', '));
  if (!['none', 'shades', 'round', 'square'].includes(p.glasses)) bad('portrait.glasses', 'none, shades, round, square');
  if (!['none', 'cap', 'beanie', 'flatcap', 'headset'].includes(p.hat)) bad('portrait.hat', 'none, cap, beanie, flatcap, headset');
  if (p.top !== undefined && !['jacket', 'tee'].includes(p.top)) bad('portrait.top', 'jacket, tee');
  if (!num(p.jaw) || p.jaw < 0.85 || p.jaw > 1.2) bad('portrait.jaw', '0.85-1.2');
  if (!num(p.age) || p.age < 0 || p.age > 1) bad('portrait.age', '0-1');
  for (const f of ['smile', 'blush'] as const) if (p[f] !== undefined && (!num(p[f]) || p[f]! < 0 || p[f]! > 1)) bad(`portrait.${f}`, '0-1');
  if (p.browTilt !== undefined && (!num(p.browTilt) || p.browTilt < -1 || p.browTilt > 1)) bad('portrait.browTilt', '-1 to 1');
  // the street's people carry no cigarette and no scar
  if (!Array.isArray(p.extras) || !p.extras.every((e) => ['earring', 'chain', 'mole'].includes(e))) bad('portrait.extras', 'of earring, chain, mole');
  if (!(Array.isArray(p.bg) && p.bg.length === 2 && p.bg.every(hex))) bad('portrait.bg', 'two colours');
  return issues;
}

/** Of a written job's steps, the kinds in order: two jobs of one shape are told apart by their words alone. */
export const shapeOf = (t: JobTemplate): string =>
  (Array.isArray(t?.variants) ? t.variants : [])
    .map((v) => (Array.isArray(v?.steps) ? v.steps : []).map((s: JobStep) => (isObj(s) ? String(s.type) + (s.hidden ? '?' : '') + (s.onFoot ? '!' : '') : '?')).join('>'))
    .join(' | ');
