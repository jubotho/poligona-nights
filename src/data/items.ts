import { FOODS, LEFTOVERS, STREET_FOODS, foodSays } from './food';
import { FIRST_THROWER, GEAR, THROWERS } from './frost';

/**
 * ITEM REGISTRY — everything a player can have and keep: the throwers of frost, what they
 * wear, the supplies they use up. What each one does stays where it is said (`THROWERS` and
 * `GEAR` in `frost.ts`); this is only what having one means: its kind, whether one is all
 * there is to have, how its card is drawn. A player's own are `game/Inventory.ts`, given by
 * the verb `giveItem`, shown under pause → ИНВЕНТАР (`render/hud/InventoryPage.ts`). A new
 * blaster or warm thing is an entry there and is an item by itself; a thing of another kind
 * is an entry in `OTHER` below, something to eat one in `food.ts`. The cars a player bought are no items: they stand in the
 * world (`game/Garage.ts`).
 */
export type ItemKind = 'thrower' | 'wear' | 'food' | 'supply';

/** How an item's card is drawn (`render/hud/itemIcons.ts`): a shape in its colours. */
export type ItemShape = 'ball' | 'blaster' | 'jacket' | 'vest' | 'gloves' | 'cup' | 'paper'
  // food (`food.ts`): a round fruit, a can, a jar…
  | 'crescent' | 'fruit' | 'bunch' | 'slice' | 'pot' | 'jar' | 'bulb' | 'bag' | 'bubble' | 'can' | 'bottle' | 'loaf' | 'wedge' | 'pastry' | 'flaps' | 'cone';
export interface ItemIcon {
  shape: ItemShape;
  color: string;
  /** A blaster's glow, and how long its barrel is (m). */
  glow?: string;
  long?: number;
  /** A ball's size (m): a bigger one is drawn bigger. */
  size?: number;
}

export interface ItemDef {
  id: string;
  kind: ItemKind;
  name: string;
  /** What it does, in a few words. */
  blurb: string;
  icon: ItemIcon;
  /** Everyone has it from the start (snowballs). */
  given?: boolean;
  /**
   * Many of it can be had, and each use takes one (a cup of cocoa): kept as a number under its
   * own id in the save's flags, so its id must be no flag of a quest's. Without it one is all
   * there is to have: listed in its kind's flag (`ITEM_KINDS`), never sold to its owner again.
   */
  many?: boolean;
  /** What a shop asks for it (0: never sold). */
  price: number;
}

/**
 * The kinds, in the order of the inventory's tabs: the save's flag that lists the ones a
 * player has of it, in the order got (as saves have kept them since before the inventory).
 */
export const ITEM_KINDS: Record<ItemKind, { flag: string }> = {
  thrower: { flag: 'arms' },
  wear: { flag: 'gear' },
  food: { flag: 'food' },
  supply: { flag: 'supplies' },
};

/**
 * The inventory's tabs (pause → ИНВЕНТАР): a kind of item each, then the cars bought
 * (`game/Garage.ts`), which are no items.
 */
export const INVENTORY_TABS: { id: ItemKind | 'cars'; label: string }[] = [
  { id: 'thrower', label: 'ЛЕД' },
  { id: 'wear', label: 'ДРЕХИ' },
  { id: 'food', label: 'ХРАНА' },
  { id: 'supply', label: 'ЗАПАСИ' },
  { id: 'cars', label: 'КОЛИ' },
];

/** The most of one thing a player can have (`many`). */
export const MOST_OF_ONE = 99;

/** A hospital stay paid ahead (the verb `insure`, `game/PlayerLife.ts`). */
export const INSURANCE = 'insurance';

/** Things that are neither a thrower nor something warm. */
const OTHER: ItemDef[] = [
  { id: INSURANCE, kind: 'supply', name: 'Застраховка', blurb: 'следващият път болницата е безплатна', icon: { shape: 'paper', color: '#7ee081' }, many: true, price: 400 },
];

export const ITEMS: ItemDef[] = [
  // what officers carry is no player's
  ...THROWERS.filter((t) => !t.service).map((t): ItemDef => ({
    id: t.id, kind: 'thrower', name: t.name, blurb: t.blurb, price: t.price,
    icon: t.blaster ? { shape: 'blaster', color: t.blaster.body, glow: t.blaster.glow, long: t.blaster.long } : { shape: 'ball', color: t.color, size: t.size },
    ...(t.id === FIRST_THROWER ? { given: true } : {}),
  })),
  ...GEAR.map((d): ItemDef => ({
    id: d.id, kind: d.cup ? 'supply' : 'wear', name: d.name, blurb: d.blurb, price: d.price, icon: d.icon,
    ...(d.cup ? { many: true } : {}),
  })),
  ...[...FOODS, ...STREET_FOODS, ...LEFTOVERS].map((d): ItemDef => ({ id: d.id, kind: 'food', name: d.name, blurb: foodSays(d), price: d.price, icon: d.icon, many: true })),
  ...OTHER,
];

export const ITEM_BY_ID = new Map(ITEMS.map((d) => [d.id, d]));
