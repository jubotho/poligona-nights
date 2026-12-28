import { CHAIN_OF_SHOP } from '../data/chains';
import { DIALOG_BY_ID } from '../data/dialogs';
import type { DialogChoice, DialogNode, DialogTree } from '../data/dialogs';
import { ITEM_BY_ID } from '../data/items';
import { SHOPS } from '../data/shops';
import type { ShopDef, ShopItem } from '../data/shops';
import { TEXT } from '../data/text';

/** The dialog that is a shop's counter. */
export const shopDialogId = (shopId: string): string => 'shop_' + shopId;

/** So many things lie on one shelf together; a shop of more has a shelf for each counter. */
export const ONE_SHELF = 20;

/**
 * A shop as a conversation with its seller: a shelf (`DialogNode.shelf`) of everything it sells,
 * or of one counter with the others a press away. A press buys one: it runs the item's action and
 * the shelf stays, with the seller's line over it, so five things are five presses. What is not
 * bought by the handful (a car, a repair) is handed over with a word first, so that a press too
 * many does not buy it twice. Short money goes to the seller's `poor` line, and a thing to keep
 * that the player has already (a blaster, a jacket: `giveItem`) is not sold again: `owned`.
 */
export function shopDialog(shop: ShopDef): DialogTree {
  const s = shop.seller;
  const market = CHAIN_OF_SHOP.has(shop.id) ? shop.id : undefined;
  const one = shop.items.length <= ONE_SHELF;
  const shelves = one ? [{ id: 'all', label: '', line: shop.greeting, items: shop.items }] : shop.groups.map((gr) => ({ ...gr, items: shop.items.filter((it) => it.group === gr.id) }));
  const byHandful = (it: ShopItem): boolean => it.action.do === 'giveItem' || it.action.do === 'heal';
  const nodes: Record<string, DialogNode> = {};
  for (const sh of shelves) {
    const choices: DialogChoice[] = [
      ...sh.items.map((it): DialogChoice => {
        // the thing it gives to keep: one had already is not sold again, nor more of a counted one than can be carried
        const kept = it.item ?? (it.action.do === 'giveItem' ? it.action.id : undefined);
        return {
          label: it.label, tone: 'accept', price: it.price, tooPoor: 'poor_' + sh.id, next: 'got_' + it.id,
          effects: [it.action],
          ...(it.note ? { note: it.note } : {}),
          ...(market && kept ? { market } : {}),
          ...(kept ? { item: kept, owned: (ITEM_BY_ID.get(kept)?.many ? 'full_' : 'owned_') + sh.id } : {}),
        };
      }),
      ...(one ? [] : shelves.map((o): DialogChoice => ({ label: o.label, tone: 'ask', next: 'g_' + o.id, ...(o === sh ? { here: true } : {}) }))),
      { label: TEXT.shop.bye, tone: 'decline', effects: [{ do: 'message', from: s, text: shop.bye }] },
    ];
    const shelf = (text: string): DialogNode => ({ speaker: s, text, shelf: true, choices });
    nodes['g_' + sh.id] = shelf(sh.line ?? shop.greeting);
    nodes['poor_' + sh.id] = shelf(shop.poor);
    nodes['owned_' + sh.id] = shelf(shop.owned ?? TEXT.shop.owned);
    nodes['full_' + sh.id] = shelf(TEXT.shop.full);
    for (const it of sh.items) nodes['got_' + it.id] = byHandful(it) ? shelf(it.line) : { speaker: s, text: it.line, next: 'g_' + sh.id };
  }
  nodes.hello = { ...nodes['g_' + shelves[0]!.id]!, text: shop.greeting };
  return { id: shopDialogId(shop.id), start: 'hello', nodes };
}

/** Every conversation of the game: the story's (data/dialogs.ts) and the shops'. */
export function allDialogs(): Record<string, DialogTree> {
  const all = { ...DIALOG_BY_ID };
  for (const shop of SHOPS) all[shopDialogId(shop.id)] = shopDialog(shop);
  return all;
}
