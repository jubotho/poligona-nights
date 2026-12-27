import { CHAIN_OF_SHOP } from '../data/chains';
import { DIALOG_BY_ID } from '../data/dialogs';
import type { DialogChoice, DialogNode, DialogTree } from '../data/dialogs';
import { ITEM_BY_ID } from '../data/items';
import { SHOPS } from '../data/shops';
import type { ShopDef } from '../data/shops';
import { TEXT } from '../data/text';

/** The dialog that is a shop's counter. */
export const shopDialogId = (shopId: string): string => 'shop_' + shopId;

/**
 * A shop as a conversation with its seller: the counters first, then what each one
 * holds with its price; buying runs the item's action and says the seller's line,
 * short money goes to the seller's `poor` line, and a thing to keep that the player has
 * already (a blaster, a jacket: `giveItem`) is not sold again: the seller's `owned` line.
 * Every purchase comes back to the counters until you say goodbye.
 */
export function shopDialog(shop: ShopDef): DialogTree {
  const s = shop.seller;
  const market = CHAIN_OF_SHOP.has(shop.id) ? shop.id : undefined;
  const counters = (): DialogChoice[] => [
    ...shop.groups.map((gr): DialogChoice => ({ label: gr.label, tone: 'ask', next: 'g_' + gr.id })),
    { label: TEXT.shop.bye, tone: 'decline', next: 'bye' },
  ];
  const nodes: Record<string, DialogNode> = {
    hello: { speaker: s, text: shop.greeting, choices: counters() },
    again: { speaker: s, text: shop.again, choices: counters() },
    poor: { speaker: s, text: shop.poor, next: 'again' },
    owned: { speaker: s, text: shop.owned ?? TEXT.shop.owned, next: 'again' },
    full: { speaker: s, text: TEXT.shop.full, next: 'again' },
    bye: { speaker: s, text: shop.bye },
  };
  for (const gr of shop.groups) {
    const items = shop.items.filter((it) => it.group === gr.id);
    nodes['g_' + gr.id] = {
      speaker: s,
      text: gr.line,
      choices: [
        ...items.map((it): DialogChoice => {
          // the thing it gives to keep: one had already is not sold again, nor more of a counted one than can be carried
          const kept = it.item ?? (it.action.do === 'giveItem' ? it.action.id : undefined);
          return {
            label: it.label, tone: 'accept', price: it.price, tooPoor: 'poor', next: 'got_' + it.id,
            effects: [it.action],
            ...(market && kept ? { market } : {}),
            ...(kept ? { item: kept, owned: ITEM_BY_ID.get(kept)?.many ? 'full' : 'owned' } : {}),
          };
        }),
        { label: TEXT.shop.back, tone: 'decline', next: 'again' },
      ],
    };
    for (const it of items) nodes['got_' + it.id] = { speaker: s, text: it.line, next: 'again' };
  }
  return { id: shopDialogId(shop.id), start: 'hello', nodes };
}

/** Every conversation of the game: the story's (data/dialogs.ts) and the shops'. */
export function allDialogs(): Record<string, DialogTree> {
  const all = { ...DIALOG_BY_ID };
  for (const shop of SHOPS) all[shopDialogId(shop.id)] = shopDialog(shop);
  return all;
}
