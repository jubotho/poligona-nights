import type { AnchorSpec } from '../world/WorldMap';
import type { DialogTree } from './dialogs';
import type { QuestDef } from './quests';
import { ISSUE_2026_12_26 } from './daily/2026-12-26';

/**
 * THE DAILY PAPER — „Вчера в София“: an issue is five missions, each made up from something
 * that really happened in the city the day before. The headline is true and told in our own
 * words; the story, its people and their names are invented. Never from a death, a crime with
 * a victim or politics. Claude writes one each night on the server (`scripts/writers/daily/`),
 * which publishes it (`Game.publish`); written by hand it is a file in `src/data/daily/`, the
 * newest last in `DAILY_ISSUES`. The newest is on the street, the same for everyone (`src/game/DailyPaper.ts`,
 * pause → ВЕСТНИК).
 */

/** One mission of each kind in every issue, in the order of the page: so the five never feel alike. */
export const DAILY_KINDS = ['quick', 'drive', 'person', 'riddle', 'big'] as const;
export type DailyKind = (typeof DAILY_KINDS)[number];

export interface DailyMission {
  kind: DailyKind;
  /** What really happened, in our own words. */
  headline: string;
  /** Where it was read: the paper's name as the page shows it, and the article (for whoever checks the issue). */
  source: { name: string; url: string };
  /** Its id is `dailyQuestId(date, kind)`. */
  quest: QuestDef;
  /** What the people it sends you to say. */
  dialogs?: DialogTree[];
  /** Places that must be on the map for it to be played (past the district only the city's map holds them). */
  needs?: AnchorSpec[];
}

/**
 * What the whole city does together on the day of an issue: every mission of it that any
 * player completes is a point, and all the points make one number (`src/game/CityGoal.ts`).
 */
export interface DailyCity {
  /** Its name on the page. */
  title: string;
  /** What a point stands for, in one line. */
  text: string;
  /** What everyone who helped hears when the city makes it. */
  doneText: string;
  /** The points the city needs. */
  goal: number;
  /** What each who helped is paid when it is made. */
  reward: number;
}

export interface DailyIssue {
  /** The day it came out, `YYYY-MM-DD`: the stamp in the player's album carries it. */
  date: string;
  missions: DailyMission[];
  /** The city's goal of the day; an issue without one has the plain one (`TEXT.daily.city`, `DAILY_CITY`). */
  city?: DailyCity;
}

/**
 * The city's goal: the points and the pay of an issue that names none, the points a mission
 * completed is, the most one player gives a day, and the least and the most points an issue
 * may ask for: the least is what one player's whole issue gives, so that a quiet day's goal
 * can still be made.
 */
export const DAILY_CITY = { goal: 12, reward: 400, mission: 1, most: 12, goals: [6, 600] as const };

/** So many missions of an issue earn its stamp, and so many make the stamp gold. */
export const DAILY_STAMP = { stamp: 3, gold: DAILY_KINDS.length };

/**
 * How the paper leads from mission to mission by itself: seconds of play before the first one
 * starts (they have just closed the paper) and `after` one has ended; one that was failed
 * starts over once they are `gone` metres from there, so not for someone who is away.
 */
export const DAILY_LEAD = { first: 2.5, after: 6, gone: 4 };

export const dailyQuestId = (date: string, kind: DailyKind): string => `daily.${date}.${kind}`;
/** Whether a quest is a mission of the paper, of any day. */
export const isDailyQuest = (id: string): boolean => id.startsWith('daily.');

/** Every issue, the newest last. */
export const DAILY_ISSUES: DailyIssue[] = [ISSUE_2026_12_26];
