import DATA from './sights.json';
import type { SightDef } from './sights';

/**
 * Sofia's sights, all of them with their outlines (270 KB): loaded only by what steps the
 * world (the game server; a game alone, by a dynamic import), never by a player's page
 * (`tests/architecture.test.ts`).
 */
export const SIGHTS: SightDef[] = DATA.sights as SightDef[];
