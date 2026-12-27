// The city's goal of the day as the nightly paper writes it: its number is the program's, its words are read like any other.
import { expect, it } from 'vitest';
import { DAILY_CITY, DAILY_ISSUES } from '../src/data/daily';
import type { DailyIssue } from '../src/data/daily';
import { cityGoalFor } from '../scripts/writers/daily/write';
import { wordProblems } from '../scripts/writers/daily/words';

const LAST = DAILY_ISSUES[DAILY_ISSUES.length - 1]!;
const issueOf = (goal: number): DailyIssue => ({ ...LAST, city: { title: 'Да разчистим снега', text: 'Всяка мисия е една разчистена улица.', doneText: 'Улиците са чисти!', goal, reward: 500 } });

it('the nightly paper asks a little more than the city made the day before, within what one player can and an issue may', () => {
  expect(cityGoalFor()).toBe(DAILY_CITY.goal);
  expect(cityGoalFor(0)).toBe(DAILY_CITY.goals[0]);
  expect(cityGoalFor(40)).toBe(48);
  expect(cityGoalFor(100_000)).toBe(DAILY_CITY.goals[1]);
  // its words are read like any other of the issue
  const issue = issueOf(30);
  expect(wordProblems(issue)).toEqual([]);
  expect(wordProblems({ ...issue, city: { ...issue.city!, title: 'Clean 40 улици' } }).join('\n')).toMatch(/city title: Latin[\s\S]*city title: no numbers/);
});

