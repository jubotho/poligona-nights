/**
 * Things of Sofia an achievement can send a player to find (docs/tasks/achievements.md),
 * as OSM maps them: baked once by `node scripts/fetch-sights.mjs` into sights.json; what it
 * holds: docs/sights-inventory.md. Points are [lat, lon], areas rings of them, a river its
 * lines. The neighbourhoods are districts.json's; temples, museums, art and playgrounds are
 * the places store's.
 *
 * The sights themselves are `SIGHTS` in `sightsData.ts`: only what steps the world loads
 * them (the game server, a game alone: `world/Sights.ts`), never a player's page, which is
 * told how many there are (`WorldTold.sights`).
 */
export type SightKind = 'region' | 'park' | 'lake' | 'river' | 'monument' | 'metro' | 'station' | 'square' | 'peak' | 'viewpoint';

export type LatLon = [number, number];

export interface SightDef {
  /** OSM's `n123` / `w123` / `r123` (a river: one of its ways). */
  id: string;
  kind: SightKind;
  /** As mapped (a river's without the word for river): `Южен парк`, `Искър`. */
  name: string;
  /** Where it is (a region has none: it is only its rings). */
  at?: LatLon;
  /** A park's, a lake's, a region's, a square's outline. */
  rings?: LatLon[][];
  /** A river's course. */
  lines?: LatLon[][];
  /** A park's or a lake's size in square metres. */
  area?: number;
  /** A metro station's entrances. */
  doors?: LatLon[];
  /** A peak's height in metres. */
  ele?: number;
  /** A monument's kind as mapped (`statue`, `bust`, `stele`…), a river's (`river`, `stream`). */
  type?: string;
}

export const SIGHT_KINDS: SightKind[] = ['region', 'park', 'lake', 'river', 'monument', 'metro', 'station', 'square', 'peak', 'viewpoint'];

/**
 * How near a player on the ground must come to a sight to have found it (m): to a point
 * (a monument, a peak, a station and its entrances), to a line (a river), or to an outline
 * (a park, a lake, a square, a region: inside it, or this near its edge).
 */
export const SIGHT_REACH: Record<SightKind, number> = {
  region: 0, park: 15, lake: 30, river: 30, monument: 25, metro: 30, station: 60, square: 25, peak: 60, viewpoint: 40,
};
