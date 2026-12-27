import { hash32, hashStr } from '../core/math';
import { MARKET } from '../data/chains';
import type { DialogChoice } from '../data/dialogs';
import { FOODS } from '../data/food';
import type { FoodDef } from '../data/food';

/** A chain's offer of the day: one of the foods with a boost, by the game's day alone, so the server and every browser agree. */
export function offerOf(shop: string, day: number): FoodDef {
  const boosts = FOODS.filter((d) => d.boost);
  return boosts[hash32(hashStr(shop) + day * 7919) % boosts.length]!;
}

/** What an answer costs on that day. */
export function priceToday(c: DialogChoice, day: number): number {
  const price = c.price ?? 0;
  return c.market && c.item === offerOf(c.market, day).id ? Math.ceil(price * MARKET.offer) : price;
}
