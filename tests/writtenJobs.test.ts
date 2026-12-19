import { describe, expect, it } from 'vitest';
import { badWord, checkCharacter, checkTemplate, shapeOf } from '../scripts/writers/check';
import { CHARACTERS } from '../src/data/characters';
import { JOB_TEMPLATES } from '../src/data/jobs';
import { WRITTEN } from '../src/data/written';

/**
 * The jobs the writers' room wrote and the owner kept (src/data/writtenJobs.json): each is held
 * to everything the program checked before the owner saw it (how often each is made on the map
 * is held in jobs.test.ts, with every job's). A change of the game that breaks one shows here.
 */
describe('Written jobs', () => {
  const own = Object.fromEntries(WRITTEN.characters.map((c) => [c.id, c]));

  it('are the game’s jobs, by ids of their own', () => {
    const ids = JOB_TEMPLATES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of WRITTEN.templates) {
      expect(t.id).toMatch(/^w_/);
      expect(ids).toContain(t.id);
    }
  });

  it('pass every check of the writers’ room', () => {
    for (const t of WRITTEN.templates) expect(checkTemplate(t, own), t.id).toEqual([]);
  });

  it('bring only people with faces of the portrait’s own parts, each named by a kept job', () => {
    const named = new Set(WRITTEN.templates.flatMap((t) => [...JSON.stringify(t).matchAll(/"(?:character|speaker|from)":"([a-z0-9_]+)"/g)].map((m) => m[1]!)));
    for (const c of WRITTEN.characters) {
      expect(checkCharacter(c), c.id).toEqual([]);
      expect(named.has(c.id), c.id).toBe(true);
    }
    const ids = CHARACTERS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('the checks read any draft a model may send, and find what is wrong in it, never crash', () => {
    const say = { type: 'TALK_TO_NPC', tag: '@giver', say: 'един ред, не списък', speaker: 'baba_mara', text: 'Питай' };
    const follow = { type: 'FOLLOW', tag: '@man', at: '$to', text: 'Следвай', onStart: [{ do: 'spawnNpc', tag: '@man', npc: 'civilian', at: '$to' }] };
    const find = { type: 'FIND_ITEM', tag: '@x', at: '$to', radius: 20, text: 'Намери', onStart: { do: 'spawnPickup' }, clues: 'а', protect: '@giver' };
    const drafts: unknown[] = [null, 'текст', {}, { variants: 'няма' }, { variants: [{ steps: [say, follow, find], places: { to: { from: 'giver', min: 10, max: 99, kinds: 'pharmacy' } } }] }];
    for (const d of drafts) {
      expect(() => checkTemplate(d), JSON.stringify(d)).not.toThrow();
      expect(checkTemplate(d).length, JSON.stringify(d)).toBeGreaterThan(0);
      expect(() => shapeOf(d as never)).not.toThrow();
    }
    const found = checkTemplate(drafts[4]).map((i) => `${i.at}: ${i.what}`).join('\n');
    expect(found).toMatch(/say: what the person asked says/);
    expect(found).toMatch(/@man is a person, and this needs a car/);
  });

  it('keep out the words a game for 13 and up never says, and not the words that only begin like one', () => {
    for (const w of ['открадни колата', 'обичам кокаина', 'самоубийство', 'бие го', 'пушка', 'хвърли граната', 'с бира', 'пура', 'Бирената градина']) expect(badWord(w), w).not.toBeNull();
    for (const w of ['Вземи ножиците от фризьорката', 'педалите на колелото', 'добро утро', 'бирник', 'обиколи блока']) expect(badWord(w), w).toBeNull();
  });
});
