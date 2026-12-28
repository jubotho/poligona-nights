import type { ItemIcon } from './items';

/**
 * FOOD — what a supermarket sells and what eating it does (`game/Eating.ts`). Each is an item
 * (`ITEMS` in items.ts), carried and eaten when it helps: health back at once (`heal`), and for
 * a while a boost. A new food is an entry here (and in no shop's list: `MARKET_ITEMS` in
 * shops.ts sells them all). No boost works on a car: they are the hero's own.
 */
export interface BoostDef {
  /** How long it works (s). */
  seconds: number;
  /** What it does, as the player reads it («скачаш 4 пъти по-високо»). */
  says: string;
  /** Running and walking so many times as fast. */
  run?: number;
  /** Jumping so many times as high. */
  jump?: number;
  /** Comes down from a jump no faster than this (m/s), under a bubble of gum. */
  sink?: number;
  /** With the jump held the bubble lifts them (m/s), until it bursts (`BALLOON` in onFoot.ts): the food is gone with it. */
  lift?: number;
  /** Of a hit's cold, how much gets through. */
  cold?: number;
  /** Thawed at once, and nobody can freeze them while it works. */
  thaws?: boolean;
  /** Health back a second. */
  regen?: number;
  /** One blow (a car blowing up) takes no more health than this, and never the last of it. */
  most?: number;
  /** Out of sight, the police give up so many times as fast. */
  hides?: number;
  /** The cuffs take so many times as long. */
  slips?: number;
  /** Passers-by tell on nobody (officers still do). */
  hushes?: boolean;
  /** Throwing frost so many times as often. */
  throws?: number;
  /** What comes after it: so many seconds at this pace. */
  slump?: { seconds: number; run: number };
}

export interface FoodDef {
  id: string;
  /** Which of the market's foods it lies with (`MARKET_GROUPS`). */
  group: string;
  name: string;
  /** What the others read over whoever ate it («хапна банан»). */
  did: string;
  price: number;
  /** What its boost does, on the shop's shelf, where there is little room. */
  short?: string;
  /** What the cashier says. */
  line: string;
  heal?: number;
  boost?: BoostDef;
  /** The thing left in the hand after it (a banana's peel). */
  leaves?: string;
  /** Not eaten but thrown behind, a slippery patch this wide (m). */
  drops?: number;
  icon: ItemIcon;
}

export const EATING = {
  /** Boosts at work at once: one more takes the place of the one with the least left. */
  most: 2,
  /** How long the others read over a player what they ate (s). */
  told: 6,
  /** Between two bites (s). */
  pause: 0.5,
};

/** The kinds of food a supermarket has, in the order they lie on its shelf. */
export const MARKET_GROUPS = [
  { id: 'fruit', label: 'Плодове' },
  { id: 'pantry', label: 'Мляко, буркани и лакомства' },
  { id: 'drinks', label: 'Напитки' },
  { id: 'bakery', label: 'Хляб и закуски' },
] as const;

export const FOODS: FoodDef[] = [
  // ---- fruit
  {
    id: 'banana', short: 'скок ×4', group: 'fruit', name: 'Банан', did: 'хапна банан', price: 15, heal: 10, leaves: 'peel',
    line: 'Един банан. Кората не я хвърляй където ти падне, че някой ще се хързулне!',
    boost: { seconds: 60, says: 'скачаш 4 пъти по-високо', jump: 4 }, icon: { shape: 'crescent', color: '#ffd83d' },
  },
  {
    id: 'apple', short: 'тичане ×2', group: 'fruit', name: 'Ябълка', did: 'хапна ябълка', price: 15, heal: 10,
    line: 'Хубава ябълка, хрупкава.',
    boost: { seconds: 60, says: 'тичаш двойно по-бързо', run: 2 }, icon: { shape: 'fruit', color: '#e33b3b' },
  },
  {
    id: 'orange_fruit', short: 'против студ', group: 'fruit', name: 'Портокал', did: 'хапна портокал', price: 20, heal: 10,
    line: 'Витамини за зимата. Да не настинеш!',
    boost: { seconds: 90, says: 'студът те хваща наполовина', cold: 0.5 }, icon: { shape: 'fruit', color: '#ff9327' },
  },
  {
    id: 'grapes', short: 'лекува малко по малко', group: 'fruit', name: 'Грозде', did: 'хапна грозде', price: 20,
    line: 'Без семки е, сладко като мед.',
    boost: { seconds: 60, says: 'здравето ти се връща малко по малко', regen: 1.5 }, icon: { shape: 'bunch', color: '#8a4fd0' },
  },
  {
    id: 'watermelon', short: 'пази от взрив', group: 'fruit', name: 'Диня', did: 'хапна диня', price: 25, heal: 15,
    line: 'Чукнах я, кънти. Кората ѝ е като броня!',
    boost: { seconds: 60, says: 'взрив не те праща в болницата', most: 40 }, icon: { shape: 'slice', color: '#ff4f5e' },
  },
  // ---- the shelves
  {
    id: 'yogurt', short: 'звездите падат бързо', group: 'pantry', name: 'Кисело мляко', did: 'хапна кисело мляко', price: 50, heal: 15,
    line: 'Синята кофичка, нали? Истинското.',
    boost: { seconds: 90, says: 'скриеш ли се, полицията се отказва двойно по-бързо', hides: 2 }, icon: { shape: 'pot', color: '#3f7fd6' },
  },
  {
    id: 'lutenitsa', short: 'размразява', group: 'pantry', name: 'Лютеница', did: 'хапна лютеница', price: 40, heal: 10,
    line: 'Люта е! С нея и на Мусала няма да ти е студено.',
    boost: { seconds: 20, says: 'размразяваш се и студът не те хваща', thaws: true }, icon: { shape: 'jar', color: '#d63a24' },
  },
  {
    id: 'garlic', short: 'бавен арест', group: 'pantry', name: 'Чесън', did: 'хапна чесън', price: 60,
    line: 'Цяла глава? Е, твоя работа. Дръж се настрани от хората.',
    boost: { seconds: 60, says: 'полицаите те арестуват два пъти по-бавно', slips: 2 }, icon: { shape: 'bulb', color: '#f4efe2' },
  },
  {
    id: 'seeds', short: 'никой не те издава', group: 'pantry', name: 'Слънчогледови семки', did: 'люпи семки', price: 80,
    line: 'Почерпи и съседите, да имат с какво да си мълчат.',
    boost: { seconds: 60, says: 'минувачите не те издават', hushes: true }, icon: { shape: 'bag', color: '#2c2c34' },
  },
  {
    id: 'gum', short: 'летиш с балон', group: 'pantry', name: 'Дъвка', did: 'дъвче дъвка', price: 100,
    line: 'От онези, с големите балони. Ама се пукат, да знаеш!',
    boost: { seconds: 60, says: 'задръж скока и летиш, докато балонът се пукне', jump: 1.8, sink: 1.1, lift: 3 }, icon: { shape: 'bubble', color: '#ff7ab8' },
  },
  // ---- drinks
  {
    id: 'coffee', short: 'бързо хвърляне', group: 'drinks', name: 'Кафе за из път', did: 'пие кафе', price: 20, heal: 5,
    line: 'Дълго, с една захар. Ще ти се разтреперят ръцете!',
    boost: { seconds: 60, says: 'хвърляш лед по-бързо', throws: 1.5 }, icon: { shape: 'cup', color: '#5b3a22' },
  },
  {
    id: 'energy', short: 'тичане ×3 и умора', group: 'drinks', name: 'Енергийна напитка', did: 'пие енергийна напитка', price: 40,
    line: 'Само една, че после пада батерията.',
    boost: { seconds: 30, says: 'тичаш 3 пъти по-бързо, после за малко си по-бавен', run: 3, slump: { seconds: 10, run: 0.75 } }, icon: { shape: 'can', color: '#39d0c0' },
  },
  { id: 'mineral_water', group: 'drinks', name: 'Вода', did: 'пие вода', price: 4, heal: 8, line: 'Една минерална.', icon: { shape: 'bottle', color: '#6cc6ff' } },
  // ---- the bakery
  {
    id: 'banitsa', short: 'от всичко по малко', group: 'bakery', name: 'Баничка с боза', did: 'хапна баничка с боза', price: 70, heal: 30,
    line: 'Класиката! С това денят започва.',
    boost: { seconds: 45, says: 'тичаш, скачаш и се лекуваш по малко', run: 1.15, jump: 1.4, regen: 1 }, icon: { shape: 'pastry', color: '#e2a33f' },
  },
  { id: 'bread', group: 'bakery', name: 'Хляб', did: 'хапна хляб', price: 8, heal: 20, line: 'Топъл е, внимавай да не го изядеш до вкъщи.', icon: { shape: 'loaf', color: '#c98240' } },
  { id: 'cheese', group: 'bakery', name: 'Сирене', did: 'хапна сирене', price: 14, heal: 25, line: 'Краве, от буцата.', icon: { shape: 'wedge', color: '#fbf6e4' } },
  { id: 'kifla', group: 'bakery', name: 'Кифла с мармалад', did: 'хапна кифла', price: 6, heal: 15, line: 'С шипков мармалад.', icon: { shape: 'loaf', color: '#e0a052' } },
  { id: 'waffle', group: 'bakery', name: 'Вафла', did: 'хапна вафла', price: 4, heal: 8, line: 'Едно време бяха по-големи, знам.', icon: { shape: 'pastry', color: '#8a5230' } },
];

/** Sold in the street from a van (`vendor`, vendors.ts), not in the shops. */
export const STREET_FOODS: FoodDef[] = [
  {
    id: 'ice_cream', group: '', name: 'Фунийка сладолед', did: 'яде сладолед', price: 12, heal: 15,
    line: 'Две топки, яж бързо, че капе.',
    boost: { seconds: 45, says: 'леден си: хвърляш лед по-бързо и скачаш по-високо', throws: 1.4, jump: 1.6 }, icon: { shape: 'cone', color: '#ffb3d1' },
  },
];

/** What eating leaves in the hand: never sold. */
export const LEFTOVERS: FoodDef[] = [
  { id: 'peel', group: '', name: 'Бананова кора', did: 'хвърли бананова кора', price: 0, line: '', drops: 2.6, icon: { shape: 'flaps', color: '#ffd83d' } },
];

export const FOOD_BY_ID = new Map([...FOODS, ...STREET_FOODS, ...LEFTOVERS].map((d) => [d.id, d]));

/** What a food does, in a few words: its boost and for how long, else the health. */
export function foodSays(d: FoodDef): string {
  if (d.drops) return 'падне ли зад теб, колите поднасят на нея';
  return d.boost ? `${d.boost.says} · ${d.boost.seconds} сек` : `+${d.heal ?? 0} здраве`;
}

/** The same on a shop's shelf, as short as it goes. */
export function foodShort(d: FoodDef): string {
  return d.short ?? `+${d.heal ?? 0} здраве`;
}
