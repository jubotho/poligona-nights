import { QUEST_MEMORY } from '../../data/quests';

/**
 * WHAT A PLAYER DID BEFORE: how the last quests that ask to be remembered ended
 * (`QuestDef.remembered`), for a later quest to recall (`QuestDef.recalls`). One short text of
 * the save, `<quest id>:<ending>` after each other, the oldest dropped: it never grows.
 */
const parse = (kept: unknown): string[] => (typeof kept === 'string' && kept ? kept.split(',') : []);
const idOf = (entry: string): string => entry.slice(0, entry.indexOf(':'));

/** `kept` with this quest's ending added (''; the plain one), its older one forgotten. */
export function remembering(kept: unknown, id: string, ending: string): string {
  return [...parse(kept).filter((e) => idOf(e) !== id), `${id}:${ending}`].slice(-QUEST_MEMORY.most).join(',');
}

/** Whether `kept` holds what `key` asks: `<id>` completed at all, `<id>:<ending>` with that ending. */
export function remembers(kept: unknown, key: string): boolean {
  return parse(kept).some((e) => (key.includes(':') ? e === key : idOf(e) === key));
}

/** What `key` (of `recalls`) asks of which quest: its id, and its ending when it names one. */
export function recalled(key: string): { id: string; ending?: string } {
  const at = key.indexOf(':');
  return at < 0 ? { id: key } : { id: key.slice(0, at), ending: key.slice(at + 1) };
}

/**
 * The sets of a quest's recalled facts that can be true at once: none of them, and every
 * mix in which one quest has one ending and, remembered with an ending, is remembered at all.
 */
export function recallSets(recalls: Record<string, string> = {}): string[][] {
  const facts = Object.keys(recalls);
  const sets: string[][] = [];
  for (let bits = 0; bits < 1 << Math.min(facts.length, 6); bits++) {
    const set = facts.filter((_, i) => bits & (1 << i));
    const asked = set.map((f) => recalled(recalls[f]!));
    const ok = asked.every((a) => {
      if (a.ending === undefined) return true;
      const same = facts.filter((f) => recalled(recalls[f]!).id === a.id);
      // one ending of that quest, and everything that asks only for the quest itself holds too
      return asked.every((b) => b.id !== a.id || b.ending === undefined || b.ending === a.ending) && same.every((f) => recalled(recalls[f]!).ending !== undefined || set.includes(f));
    });
    if (ok) sets.push(set);
  }
  return sets;
}
