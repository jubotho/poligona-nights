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
  /**
   * What a player who photographs it is told (`sightFacts.json`, baked by
   * `node scripts/fetch-sight-facts.mjs`): the beginning of the Bulgarian Wikipedia's article
   * `from` (its own, or the person's it is for); else its `inscription` and what is mapped of it
   * (`about`), put in words by `TEXT.sights.about`.
   */
  text?: string;
  from?: string;
  inscription?: string;
  about?: SightAbout;
}

/** What OSM and Wikidata say of a monument with no article: each only when known. */
export interface SightAbout {
  /** When it was put up, as OSM writes it: `1975`, `2012-10`, `2012-10-16`. */
  opened?: string;
  /** How tall (m). */
  height?: number;
  /** What it is made of, OSM's word (`bronze`, `stone`, `concrete`…). */
  material?: string;
  /** Who made it, in Bulgarian. */
  artist?: string;
  /** A description, in Bulgarian, as mapped. */
  note?: string;
  /** What it is for, in Bulgarian. */
  subject?: string;
}

export const SIGHT_KINDS: SightKind[] = ['region', 'park', 'lake', 'river', 'monument', 'metro', 'station', 'square', 'peak', 'viewpoint'];

/**
 * The kinds a player finds only by photographing one (photo mode, `game/Sightseeing.ts`), not
 * by coming near: how far from the camera it may stand (m), and how far off the middle of the
 * picture (radians, either side). A first photo of one tells what it is (its card).
 */
export const SIGHT_PHOTO: Partial<Record<SightKind, { reach: number; aside: number }>> = {
  monument: { reach: 30, aside: 0.55 },
};

/**
 * Over every sight of a kind found by a photo that this player has not photographed yet: a
 * thin red column, seen from `reach` metres, its top see-through, fading out as you come
 * closer than `fadeTo` and gone at `fadeFrom`. Its height and radius in metres, how solid
 * (0–1). Drawn by `render/three/SightMarks3D.ts`.
 */
export const SIGHT_MARK = {
  color: '#ff1f33',
  height: 12,
  radius: 0.4,
  opacity: 0.8,
  reach: 450,
  fadeFrom: 3,
  fadeTo: 9,
};

/**
 * How near a player on the ground must come to a sight to have found it (m; a kind found by a
 * photo, `SIGHT_PHOTO`: how near they are told to photograph it is that one's `reach`): to a point
 * (a monument, a peak, a station and its entrances), to a line (a river), or to an outline
 * (a park, a lake, a square, a region: inside it, or this near its edge).
 */
export const SIGHT_REACH: Record<SightKind, number> = {
  region: 0, park: 15, lake: 30, river: 30, monument: 25, metro: 30, station: 60, square: 25, peak: 60, viewpoint: 40,
};
