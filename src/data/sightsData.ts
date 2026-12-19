import DATA from './sights.json';
import FACTS from './sightFacts.json';
import type { SightDef } from './sights';

const facts = FACTS as Record<string, Pick<SightDef, 'text' | 'from' | 'inscription' | 'about'>>;

/**
 * Sofia's sights, all of them with their outlines (270 KB), and what a photographed one tells
 * (`sightFacts.json`, 150 KB): loaded only by what steps the world (the game server; a game
 * alone, by a dynamic import), never by a player's page (`tests/architecture.test.ts`), which
 * is told a card when its player photographs one.
 */
export const SIGHTS: SightDef[] = (DATA.sights as SightDef[]).map((d) => (facts[d.id] ? { ...d, ...facts[d.id] } : d));
