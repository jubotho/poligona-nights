/** What the player reads of an issue: Bulgarian, short enough for its place, nothing a game for 13 and up never says. */
import type { DailyIssue } from '../../../src/data/daily';
import { badWord } from '../check';
import { LENGTH } from './brief';

/** Every line of a mission, with where it is and how long it may be. */
export function linesOf(m: DailyIssue['missions'][number]): [where: string, text: string, most: number][] {
  const q = m.quest;
  const out: [string, string, number][] = [
    ['headline', m.headline, LENGTH.headline], ['title', q.title, LENGTH.title], ['tagline', q.tagline, LENGTH.tagline],
    ['completeText', q.completeText, LENGTH.ending], ['failText', q.failText, LENGTH.ending],
  ];
  for (const e of q.endings ?? []) out.push([`the ending if ${e.if}`, e.completeText, LENGTH.ending]);
  for (const a of q.fragile?.orElse ?? []) if (a.do === 'message') out.push(['fragile orElse message', a.text, LENGTH.message]);
  q.steps.forEach((s, i) => {
    out.push([`steps[${i}].text`, s.text, LENGTH.objective]);
    (s.clues ?? []).forEach((c, k) => out.push([`steps[${i}].clues[${k}]`, c, LENGTH.clue]));
    for (const spec of [s.at, ...(s.stops ?? [])]) if (spec?.label) out.push([`steps[${i}] label`, spec.label, LENGTH.label]);
    for (const a of [...(s.onStart ?? []), ...(s.onDone ?? []), ...(s.orElse ?? [])]) if (a.do === 'message') out.push([`steps[${i}] message`, a.text, LENGTH.message]);
  });
  for (const d of m.dialogs ?? []) {
    for (const [id, n] of Object.entries(d.nodes)) {
      out.push([`talk ${d.id} ${id}`, n.text, LENGTH.talk]);
      for (const c of n.choices ?? []) out.push([`talk ${d.id} answer`, c.label, LENGTH.answer]);
    }
  }
  return out;
}

/** The lines of the city's goal, as `linesOf` gives a mission's. */
export const cityLines = (issue: DailyIssue): [where: string, text: string, most: number][] =>
  issue.city ? [['title', issue.city.title, LENGTH.cityTitle], ['text', issue.city.text, LENGTH.cityText], ['doneText', issue.city.doneText, LENGTH.ending]] : [];

export function wordProblems(issue: DailyIssue): string[] {
  const out: string[] = [];
  for (const m of [...issue.missions.map((o) => ({ kind: o.kind as string, lines: linesOf(o) })), { kind: 'city', lines: cityLines(issue) }]) {
    for (const [where, text, most] of m.lines) {
      const say = (what: string): void => void out.push(`${m.kind} ${where}: ${what}`);
      if (typeof text !== 'string' || !text.trim()) {
        say('a line of text');
        continue;
      }
      const words = text.replace(/\{(place|time)\}/g, '');
      if (text.length > most) say(`${text.length} characters, ${most} at most`);
      if (/[{}]/.test(words) || (words !== text && !/^steps\[\d+\]\.text$/.test(where))) say('braces: only {place} and {time}, only in a step\'s text');
      if (/[A-Za-z]/.test(words)) say('Latin letters: every word is written in Bulgarian');
      if (m.kind === 'city' && /\d/.test(words)) say('no numbers: the page shows how many');
      if (!/[а-я]/i.test(words)) say('no Bulgarian in it');
      const bad = badWord(words);
      if (bad) say(`"${bad}" is not said in this game`);
    }
  }
  return out;
}
