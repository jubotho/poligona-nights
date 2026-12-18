import DISTRICTS from './districts.json';

/**
 * The stats page (pause → СТАТИСТИКА): the counts of `s.stats` a player sees, in groups.
 * What each key counts: `game/Tally.ts` (every key: `STAT_KEYS`). A new row is a line
 * here; a new count, a key there. Drawn by `render/hud/StatsPage.ts`.
 */

/** How a count is shown. */
export type StatUnit = 'km' | 'min' | 'times' | 'kmh' | 'm' | 'cash' | 's' | 'stars';

export type StatRow =
  /** A sum (`stats.n`). */
  | { label: string; n: string; unit: StatUnit }
  /** The best ever (`stats.best`). */
  | { label: string; best: string; unit: StatUnit }
  /** How many were come to (`stats.seen`), out of how many there are. */
  | { label: string; seen: string; of?: number }
  /** The model with the most of a family of sums (`drive.def.`): its name. */
  | { label: string; most: string };

/** A row of a profile: a count, never a model's name. */
export type ProfileRow = Exclude<StatRow, { most: string }>;

export interface StatGroup {
  title: string;
  rows: StatRow[];
}

/** Sofia's neighbourhoods, all of them. */
const NEIGHBOURHOODS = DISTRICTS.districts.length;

/**
 * A player's profile, as everyone sees it (pause → ИГРАЧИТЕ → a player: `render/hud/PlayersPage.ts`):
 * a few of the stats page's counts, told to the others' pages as they change (`game/Profile.ts`).
 */
export const PROFILE: ProfileRow[] = [
  { label: 'Квартали', seen: 'district', of: NEIGHBOURHOODS },
  { label: 'Улици', seen: 'street' },
  { label: 'Изминат път', n: 'drive', unit: 'km' },
  { label: 'Най-висока скорост', best: 'speed', unit: 'kmh' },
  { label: 'Взривени коли', n: 'blown', unit: 'times' },
  { label: 'Най-много звезди', best: 'stars', unit: 'stars' },
  { label: 'Прелетени', n: 'fly', unit: 'km' },
  { label: 'Помогнал на хора', n: 'jobs', unit: 'times' },
  { label: 'Време в града', n: 'time', unit: 'min' },
  { label: 'Срещнати играчи', seen: 'player' },
];

export const STAT_PAGE: StatGroup[] = [
  {
    title: 'ПО УЛИЦИТЕ',
    rows: [
      { label: 'Квартали, в които си бил', seen: 'district', of: NEIGHBOURHOODS },
      { label: 'Улици, по които си минал', seen: 'street' },
      { label: 'Изходено пеша', n: 'walk', unit: 'km' },
      { label: 'Време в града', n: 'time', unit: 'min' },
    ],
  },
  {
    title: 'ЗАД ВОЛАНА',
    rows: [
      { label: 'Изминат път', n: 'drive', unit: 'km' },
      { label: 'С кола', n: 'drive.kind.car', unit: 'km' },
      { label: 'С мотор', n: 'drive.kind.bike', unit: 'km' },
      { label: 'С бус или камион', n: 'drive.kind.lorry', unit: 'km' },
      { label: 'Нощем', n: 'drive.night', unit: 'km' },
      { label: 'Най-карана', most: 'drive.def.' },
      { label: 'Най-висока скорост', best: 'speed', unit: 'kmh' },
    ],
  },
  {
    title: 'ПОЛИЦИЯТА',
    rows: [
      { label: 'Най-много звезди', best: 'stars', unit: 'stars' },
      { label: 'Измъквания', n: 'escapes', unit: 'times' },
      { label: 'Измъкнал се от', best: 'escape', unit: 'stars' },
      { label: 'С полицейска кола', n: 'drive.of.cop', unit: 'km' },
      { label: 'Арести', n: 'arrested', unit: 'times' },
    ],
  },
  {
    title: 'КАСКАДИ',
    rows: [
      { label: 'Взети коли', n: 'taken', unit: 'times' },
      { label: 'Взривени коли', n: 'blown', unit: 'times' },
      { label: 'Задни гуми', n: 'wheelies', unit: 'times' },
      { label: 'Най-дълга задна гума', best: 'wheelieTime', unit: 's' },
      { label: 'В болница', n: 'hospital', unit: 'times' },
    ],
  },
  {
    title: 'ВЪВ ВЪЗДУХА',
    rows: [
      { label: 'Излитания', n: 'takeoffs', unit: 'times' },
      { label: 'Меки кацания', n: 'landings', unit: 'times' },
      { label: 'Прелетени', n: 'fly', unit: 'km' },
      { label: 'Във въздуха', n: 'air', unit: 'min' },
      { label: 'Най-високо', best: 'height', unit: 'm' },
      { label: 'Най-бързо в небето', best: 'speed.kind.plane', unit: 'kmh' },
    ],
  },
  {
    title: 'ЗАЕДНО',
    rows: [
      { label: 'Срещнати играчи', seen: 'player' },
      { label: 'Повозил други', n: 'carry', unit: 'km' },
      { label: 'Возил се при други', n: 'ride', unit: 'km' },
      { label: 'Най-много на борда', best: 'aboard', unit: 'times' },
      { label: 'Блъснати коли на играчи', n: 'bump', unit: 'times' },
    ],
  },
  {
    title: 'РАБОТА',
    rows: [
      { label: 'Изпълнени мисии', n: 'missions', unit: 'times' },
      { label: 'Помогнал на хора', n: 'jobs', unit: 'times' },
      { label: 'Изкарани пари', n: 'cash', unit: 'cash' },
    ],
  },
];
