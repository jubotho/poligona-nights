import DATA from './sights.json';
import FACTS from './sightFacts.json';
import WRITTEN from './sightTexts.json';
import type { SightDef } from './sights';

const baked = FACTS as Record<string, Pick<SightDef, 'text' | 'from' | 'inscription' | 'about'>>;
/** A card written by hand (`sightTexts.json`) stands over the baked one: its text, and no Wikipedia line under it. */
const written = (WRITTEN as { texts: Record<string, { text: string }> }).texts;
const factsOf = (id: string): Partial<SightDef> | undefined => (written[id] ? { ...baked[id], text: written[id].text, from: '' } : baked[id]);

/**
 * Sofia's sights, all of them with their outlines (270 KB), and what a photographed one tells
 * (`sightFacts.json`, 150 KB, baked; over it `sightTexts.json`, written by hand): loaded only by what steps the world (the game server; a game
 * alone, by a dynamic import), never by a player's page (`tests/architecture.test.ts`), which
 * is told a card when its player photographs one.
 */
export const SIGHTS: SightDef[] = (DATA.sights as SightDef[]).map((d) => {
  const f = factsOf(d.id);
  return f ? { ...d, ...f } : d;
});
