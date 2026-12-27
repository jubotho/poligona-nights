import { GARMENT_BY_ID, placeOf } from '../data/clothes';
import type { Wear } from '../data/clothes';
import type { Inventory, InventoryHost } from './Inventory';

/** The save's flag that lists the clothes a player has but took off. */
export const TAKEN_OFF = 'gearOff';

/**
 * What a player is seen wearing (`src/data/clothes.ts`): the clothes they have, all of them
 * but the ones they took off, one at each place of the body (a jacket or a body warmer), the
 * newest got first. Only how they look: a warm thing they have keeps them warm on or off
 * (`Arsenal.wear`). Another player on a page has no inventory there: theirs is `told`.
 */
export class Wardrobe {
  /** What the server told of this player (their garments' ids); null: read from what they have. */
  told: readonly string[] | null = null;
  private list: readonly Wear[] = [];
  /** What the list was made from. */
  private from: readonly unknown[] = [];

  constructor(
    private readonly s: InventoryHost,
    private readonly inventory: Inventory,
  ) {}

  /** What they have on: the same list for as long as it has not changed (asked of every player, every frame and every snapshot). */
  get on(): readonly Wear[] {
    const a = this.told ?? this.inventory.listed('wear'),
      b = this.told ? null : this.s.flags[TAKEN_OFF];
    if (this.from[0] === a && this.from[1] === b) return this.list;
    this.from = [a, b];
    // told by a server of another version: only clothes this page knows
    const ids = (this.told ?? this.worn()).filter((id) => GARMENT_BY_ID.has(id));
    if (ids.join() !== this.list.map((w) => w.id).join()) this.list = ids.map((id) => ({ id }));
    return this.list;
  }

  has(id: string): boolean {
    return this.on.some((w) => w.id === id);
  }

  /** On, if it was off, and off, if it was on; false for what is not theirs to wear. */
  toggle(id: string): boolean {
    if (!GARMENT_BY_ID.has(id) || !this.inventory.has(id)) return false;
    // off with all they have there: nothing else they own takes its place by itself
    if (this.has(id)) this.keepOff([...this.off(), ...this.mine().filter((o) => placeOf(o) === placeOf(id))]);
    else this.putOn(id);
    return true;
  }

  /** On, in place of what they wore there. */
  putOn(id: string): void {
    const place = placeOf(id);
    const others = this.mine().filter((o) => o !== id && placeOf(o) === place);
    this.keepOff([...this.off().filter((o) => o !== id), ...others]);
  }

  private mine(): string[] {
    return this.inventory.listed('wear').filter((id) => GARMENT_BY_ID.has(id));
  }

  private off(): string[] {
    const raw = this.s.flags[TAKEN_OFF];
    return typeof raw === 'string' && raw ? raw.split(',') : [];
  }

  private keepOff(ids: string[]): void {
    // a save may come from anyone's browser: only what they have, each once
    const mine = this.mine();
    const off = [...new Set(ids)].filter((id) => mine.includes(id));
    if (off.length) this.s.flags[TAKEN_OFF] = off.join(',');
    else delete this.s.flags[TAKEN_OFF];
  }

  private worn(): string[] {
    const off = this.off();
    const taken = new Set<string>();
    return this.mine()
      .reverse()
      .filter((id) => {
        const place = placeOf(id)!;
        if (off.includes(id) || taken.has(place)) return false;
        taken.add(place);
        return true;
      });
  }
}
