import type { Action } from '../../data/actions';
import type { DialogTree } from '../../data/dialogs';
import { LOSABLE } from '../../data/quests';
import type { QuestDef, QuestStepDef, StepAction } from '../../data/quests';
import { recallSets } from './memory';

/**
 * THE WAYS THROUGH A QUEST. A quest branches by what is noted in it (`{ do: 'note' }`): an
 * answer in a talk, a rule broken and forgiven (`orElse`). A way is one run of it from its
 * first step to an end: which steps are played, what was answered, what was noted when.
 * Whatever checks a quest (its data, a play-through of it) goes over every way, so that no
 * branch is left untried. Plain data in, plain data out: nothing of the world is asked.
 */
export interface QuestWay {
  /** The steps played, in order, with what was noted as each began and as it ended. */
  steps: { index: number; start: string[]; done: string[] }[];
  /** The answers given in each talk, by the step's index: the choice taken at each node that asks (ASK_ALL: of its people in their order). */
  picks: Record<number, number[]>;
  /** CHOOSE_ONE: which of its people was picked, by the step's index. */
  who: Record<number, number>;
  /** The steps whose own rule was broken and forgiven (`orElse`). */
  slips: number[];
  /** The fragile load broke, and that was forgiven. */
  broke: boolean;
  /** What the player did before, noted as it began (`QuestDef.recalls`). */
  recalled: string[];
  /** Everything noted by its end. */
  facts: string[];
  /** The ending it comes to: its `if`, or '' for the plain one. */
  ending: string;
}

/** A way through a talk: the choices taken, and what they note. `who`: the one of a step's people it was with. */
interface TalkWay {
  picks: number[];
  facts: string[];
  who?: number;
}

const noted = (list: Action[] = []): string[] => list.flatMap((a) => (a.do === 'note' ? [a.fact] : []));
const holds = (c: { if?: string; unless?: string }, facts: string[]): boolean =>
  (c.if === undefined || facts.includes(c.if)) && (c.unless === undefined || !facts.includes(c.unless));
const plus = (facts: string[], more: string[]): string[] => [...facts, ...more.filter((f) => !facts.includes(f))];
/** What a step's actions note, given what is noted already. */
const notes = (list: StepAction[] = [], facts: string[]): string[] => list.reduce((all, a) => (holds(a, all) && a.do === 'note' ? plus(all, [a.fact]) : all), facts);

/**
 * The ways through a talk that differ in what they note, each by its first run of answers. A
 * talk that goes round (an offer that can be haggled over) is followed once round.
 */
export function talkWays(tree: DialogTree | undefined): TalkWay[] {
  if (!tree) return [{ picks: [], facts: [] }];
  const found = new Map<string, TalkWay>();
  const walk = (id: string | undefined, picks: number[], facts: string[], seen: string[]): void => {
    if (found.size >= 32) return;
    const node = id === undefined ? undefined : tree.nodes[id];
    if (!node) {
      // its end: what was noted till here is one way
      const key = [...facts].sort().join('|');
      if (!found.has(key)) found.set(key, { picks, facts });
      return;
    }
    // round again: this run of answers never ends the talk
    if (seen.includes(id!)) return;
    const here = plus(facts, noted(node.effects));
    const on = [...seen, id!];
    if (!node.choices?.length) return walk(node.next, picks, here, on);
    node.choices.forEach((c, i) => walk(c.next, [...picks, i], plus(here, noted(c.effects)), on));
  };
  walk(tree.start, [], [], []);
  return found.size ? [...found.values()] : [{ picks: [], facts: [] }];
}

/** The ways through a step's talking, from what is noted as it begins: its one talk, every one of its people, or one of them. */
function talked(step: QuestStepDef, dialogs: Record<string, DialogTree>, begun: string[]): TalkWay[] {
  const withOne = (id: string, note?: string): TalkWay[] => talkWays(dialogs[id]).map((t) => ({ picks: t.picks, facts: plus(t.facts, note === undefined ? [] : [note]) }));
  // nobody to choose between: the step is over as it begins
  if (step.type === 'CHOOSE_ONE' && step.people?.length) return step.people.flatMap((p, who) => withOne(p.dialog, p.note).map((t) => ({ picks: t.picks, facts: plus(begun, t.facts), who })));
  const each = step.type === 'ASK_ALL' ? (step.people ?? []).map((p) => withOne(p.dialog, p.note)) : step.type === 'TALK_TO_NPC' && step.dialog ? [withOne(step.dialog)] : [];
  let runs: TalkWay[] = [{ picks: [], facts: begun }];
  for (const ways of each) runs = runs.flatMap((r) => ways.map((t) => ({ picks: [...r.picks, ...t.picks], facts: plus(r.facts, t.facts) })));
  return runs;
}

/**
 * Every way through `q`, at most `most` (`more`: there are others, so it branches too much to
 * be checked whole). A step's rule is broken as it begins; a fragile load, as the step it is
 * carried from begins.
 */
export function questWays(q: QuestDef, dialogs: Record<string, DialogTree>, most = 16): { ways: QuestWay[]; more: boolean } {
  const ways: QuestWay[] = [];
  let more = false;
  const from = q.fragile?.from ?? 0;
  const walk = (i: number, facts: string[], way: Omit<QuestWay, 'facts' | 'ending'>): void => {
    if (more) return;
    while (q.steps[i] && !holds(q.steps[i]!, facts)) i++;
    const step = q.steps[i];
    if (!step) {
      if (ways.length >= most) more = true;
      else ways.push({ ...way, facts, ending: q.endings?.find((e) => facts.includes(e.if))?.if ?? '' });
      return;
    }
    // the load may break from here on: once not, once at once
    const loads: [boolean, string[]][] = [[way.broke, facts]];
    if (!way.broke && q.fragile?.orElse && i >= from) loads.push([true, notes(q.fragile.orElse, facts)]);
    for (const [broke, carried] of loads) {
      const start = notes(step.onStart, carried);
      const rules: [boolean, string[]][] = [[false, start]];
      if (step.orElse && (step.within !== undefined || step.maxKmh !== undefined || LOSABLE.includes(step.type))) rules.push([true, notes(step.orElse, start)]);
      for (const [slipped, begun] of rules) {
        for (const r of talked(step, dialogs, begun)) {
          const done = notes(step.onDone, r.facts);
          walk(i + 1, done, {
            steps: [...way.steps, { index: i, start: carried, done: r.facts }],
            picks: r.picks.length ? { ...way.picks, [i]: r.picks } : way.picks,
            who: r.who === undefined ? way.who : { ...way.who, [i]: r.who },
            slips: slipped ? [...way.slips, i] : way.slips,
            broke,
            recalled: way.recalled,
          });
        }
      }
    }
  };
  // with nothing remembered first: that is the quest most players get
  for (const recalled of recallSets(q.recalls)) walk(0, recalled, { steps: [], picks: {}, who: {}, slips: [], broke: false, recalled });
  return { ways, more };
}

/** Everything a quest reads as noted: its steps' and actions' `if` and `unless`, its endings. */
export function factsRead(q: QuestDef): string[] {
  const out = new Set<string>();
  const read = (c: { if?: string; unless?: string }): void => {
    if (c.if !== undefined) out.add(c.if);
    if (c.unless !== undefined) out.add(c.unless);
  };
  for (const s of q.steps) {
    read(s);
    for (const a of [...(s.onStart ?? []), ...(s.onDone ?? []), ...(s.orElse ?? [])]) read(a);
  }
  for (const a of q.fragile?.orElse ?? []) read(a);
  for (const e of q.endings ?? []) out.add(e.if);
  return [...out];
}
