import type { Action } from './actions';

/**
 * SHOP REGISTRY — what people sell and for how much. A shop is a conversation with
 * its seller (`systems/shopDialog.ts` turns it into a dialog tree): the counters
 * (`groups`), then what each one holds. Buying runs the item's `action`, a quest
 * verb (`ACTIONS` in game/Actions.ts), so anything a quest can do a shop
 * can sell. Add an item = add an entry here. Every word is Bulgarian.
 */
export interface ShopItem {
  id: string;
  /** The counter it is listed under. */
  group: string;
  label: string;
  /** In the game's money. */
  price: number;
  action: Action;
  /** What the seller says when you buy it. */
  line: string;
}

export interface ShopDef {
  id: string;
  /** Character id of the seller (portrait and name in the dialog). */
  seller: string;
  greeting: string;
  /** Asked again after a purchase or when you come back from a counter. */
  again: string;
  /** When your money is not enough. */
  poor: string;
  bye: string;
  groups: { id: string; label: string; line: string }[];
  items: ShopItem[];
}

export const SHOPS: ShopDef[] = [];

export const SHOP_BY_ID: Record<string, ShopDef> = Object.fromEntries(SHOPS.map((s) => [s.id, s]));
