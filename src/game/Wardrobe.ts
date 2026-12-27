import { GARMENT_BY_ID, placeOf, wearOf, wearWord } from '../data/clothes';
import type { Wear } from '../data/clothes';
import type { Inventory, InventoryHost } from './Inventory';

/** The save's flag that lists the clothes a player has but took off. */
export const TAKEN_OFF = 'gearOff';
/** The save's flag that lists those of their clothes that are not in their own colour (`wearWord`). */
export const COLOURS = 'gearColors';

/**
 * What a player is seen wearing (`src/data/clothes.ts`): the clothes they have, all of them
 * but the ones they took off, one at each place of the body (a jacket or a body warmer), the
 * newest got first, each in the colour they picked. Only how they look: a warm thing they have keeps them warm on or off
 * (`Arsenal.wear`). Another player on a page has no inventory there: theirs is `told`.
 */
export class Wardrobe {
  /** What the server told of this player (`wearWord` of each); null: read from what they have. */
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
      b = this.told ? null : this.s.flags[TAKEN_OFF],
      c = this.told ? null : this.s.flags[COLOURS];
    if (this.from[0] === a && this.from[1] === b && this.from[2] === c) return this.list;
    this.from = [a, b, c];
    // told by a server of another version: only clothes, and colours, this page knows
    const list = this.told ? this.told.map(wearOf).filter((w) => w !== null) : this.worn().map((id) => this.inColour(id));
    if (list.map(wearWord).join() !== this.list.map(wearWord).join()) this.list = list;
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

  /** The colour a garment of theirs is in, on or off. */
  colourOf(id: string): string | undefined {
    return this.inColour(id).color ?? GARMENT_BY_ID.get(id)?.color;
  }

  /** Into the next colour it comes in, on or off; false for what is not theirs. */
  recolour(id: string): boolean {
    const d = GARMENT_BY_ID.get(id);
    if (!d || !this.inventory.has(id)) return false;
    const next = d.colors[(d.colors.indexOf(this.colourOf(id)!) + 1) % d.colors.length]!;
    // a save may come from anyone's browser: only what they have, each once
    const words = this.mine()
      .map((o) => (o === id ? wearOf(`${o}:${next}`)! : this.inColour(o)))
      .filter((w) => w.color)
      .map(wearWord);
    if (words.length) this.s.flags[COLOURS] = words.join();
    else delete this.s.flags[COLOURS];
    return true;
  }

  private inColour(id: string): Wear {
    const raw = this.s.flags[COLOURS];
    const word = typeof raw === 'string' ? raw.split(',').find((w) => w.startsWith(`${id}:`)) : undefined;
    return wearOf(word ?? id) ?? { id };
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
