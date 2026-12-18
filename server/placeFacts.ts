/**
 * The places store as the shared world's `Game` asks it (`Places.facts`): one place by
 * its id, answered at once from the SQLite file on this machine (node:sqlite reads it
 * synchronously, a few microseconds), so a job made in a step knows the place's hours
 * and photo. Kept in memory once read, and forgotten when the import has replaced the store.
 */
import { factOf } from '../src/world/placeFacts';
import type { PlaceFact, PlaceFacts } from '../src/world/placeFacts';
import type { PlaceStore } from './places';

/** Places kept in memory before the oldest are let go. */
const KEEP = 20_000;

export class StoreFacts implements PlaceFacts {
  private readonly kept = new Map<string, PlaceFact | null>();
  /** The store's build the kept facts were read from. */
  private seen = 0;

  constructor(private readonly store: PlaceStore) {}

  get(id: string): PlaceFact | null {
    const v = this.store.version;
    if (v !== this.seen) {
      this.kept.clear();
      this.seen = v;
    }
    const had = this.kept.get(id);
    if (had !== undefined) return had;
    let fact: PlaceFact | null = null;
    try {
      const r = this.store.record(id);
      fact = r && factOf(r);
    } catch (e) {
      // a store being replaced, or none: the map alone, this once
      console.log(`places: ${id}: ${(e as Error).message}`);
      return null;
    }
    if (this.kept.size >= KEEP) this.kept.delete(this.kept.keys().next().value!);
    this.kept.set(id, fact);
    return fact;
  }
}
