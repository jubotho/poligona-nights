import { ITEMS, ITEM_BY_ID, ITEM_KINDS, MOST_OF_ONE } from '../data/items';
import type { ItemDef, ItemKind } from '../data/items';

/** What the inventory needs of its player: the save's flags, where it is kept. */
export interface InventoryHost {
  flags: Record<string, string | number | boolean>;
}

/**
 * What a player has and keeps (`ITEMS` in src/data/items.ts): the one place that says so.
 * Nothing else reads or writes where it is kept: the save's flags, so it is saved, told to
 * a browser of the shared world with them, and read there the same. A thing had once is
 * listed in its kind's flag, in the order got; one had many of is a number under its own id.
 */
export class Inventory {
  /** Each kind's list as last read from its flag. */
  private readonly read = new Map<ItemKind, { raw: unknown; ids: string[] }>();

  constructor(private readonly s: InventoryHost) {}

  /** The ones of a kind had once that they got, in the order got: the same list for as long as nothing is added or gone. */
  listed(kind: ItemKind): readonly string[] {
    const raw = this.s.flags[ITEM_KINDS[kind].flag];
    const was = this.read.get(kind);
    if (was && was.raw === raw) return was.ids;
    // a save may come from anyone's browser: only real things of this kind, each once
    const one = (id: string): boolean => {
      const d = ITEM_BY_ID.get(id);
      return !!d && d.kind === kind && !d.given && !d.many;
    };
    const ids = typeof raw === 'string' && raw ? [...new Set(raw.split(','))].filter(one) : [];
    this.read.set(kind, { raw, ids });
    return ids;
  }

  /** How many of it they have (of a thing had once: 1 or 0). */
  count(id: string): number {
    const d = ITEM_BY_ID.get(id);
    if (!d) return 0;
    if (d.given) return 1;
    if (!d.many) return this.listed(d.kind).includes(id) ? 1 : 0;
    const n = this.s.flags[id];
    return typeof n === 'number' && n > 0 ? Math.min(MOST_OF_ONE, Math.floor(n)) : 0;
  }

  has(id: string): boolean {
    return this.count(id) > 0;
  }

  /** They have all of it there is to have: nobody sells or gives them another. */
  full(id: string): boolean {
    const d = ITEM_BY_ID.get(id);
    return !!d && this.count(id) >= (d.many ? MOST_OF_ONE : 1);
  }

  /** `n` more of it are theirs (one, of a thing had once); false when they could have no more. */
  add(id: string, n = 1): boolean {
    const d = ITEM_BY_ID.get(id);
    if (!d || this.full(id) || !(n >= 1)) return false;
    if (d.many) this.s.flags[id] = Math.min(MOST_OF_ONE, this.count(id) + Math.floor(n));
    else this.s.flags[ITEM_KINDS[d.kind].flag] = [...this.listed(d.kind), id].join(',');
    return true;
  }

  /** `n` of it are used up or gone; false, and nothing taken, when they have fewer. */
  take(id: string, n = 1): boolean {
    const d = ITEM_BY_ID.get(id);
    if (!d || d.given || !(n >= 1) || this.count(id) < n) return false;
    const f = this.s.flags;
    if (d.many) {
      const left = this.count(id) - Math.floor(n);
      if (left > 0) f[id] = left;
      else delete f[id];
    } else {
      const flag = ITEM_KINDS[d.kind].flag;
      const left = this.listed(d.kind).filter((o) => o !== id);
      if (left.length) f[flag] = left.join(',');
      else delete f[flag];
    }
    return true;
  }

  /** Every thing of a kind: theirs first (as `of`), then what they have not got yet (the inventory's page shows both). */
  all(kind: ItemKind): ItemDef[] {
    const mine = this.of(kind);
    return [...mine, ...ITEMS.filter((d) => d.kind === kind && !mine.includes(d))];
  }

  /** The things of a kind they have: what everyone has first, then theirs in the order got, then what is counted. */
  of(kind: ItemKind): ItemDef[] {
    const got = this.listed(kind).map((id) => ITEM_BY_ID.get(id)!);
    return [...ITEMS.filter((d) => d.kind === kind && d.given), ...got, ...ITEMS.filter((d) => d.kind === kind && d.many && this.has(d.id))];
  }
}
