import type { Npc } from './Npc';

/**
 * Whose a thing in the world is: `owner` is one player's `Slot.id`, 0 for the world's.
 * Ask here rather than comparing ids by hand (docs/architecture/engine.md, *Ownership*).
 */
export interface Owned {
  owner: number;
}

/** The player asking (a `Slot`). */
interface Asker {
  readonly id: number;
}

/** It is there for this very player: what their quest, heat or leaving may change. */
export const ownedBy = (o: Owned, s: Asker): boolean => o.owner === s.id;

/**
 * The world's, or this player's: what they may pick up or talk to. It does not say what is
 * drawn: another player's cars and people are seen by everyone, their pickups are not.
 */
export const openTo = (o: Owned, s: Asker): boolean => !o.owner || ownedBy(o, s);

/** Back to the world: nobody's, and no quest finds it by its tag. */
export function letGo(o: Owned & { tag: string }): void {
  o.owner = 0;
  o.tag = '';
}

/** Someone who was there for a player walks on as a passer-by, and leaves once nobody looks. */
export function letGoPerson(n: Npc): void {
  letGo(n);
  n.brain = 'civilian';
  n.fading = true;
}
