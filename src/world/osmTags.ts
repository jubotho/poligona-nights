import type { AreaKind, BuildingKind, RoadClass } from './OsmParser';

/**
 * How OpenStreetMap tags become game kinds: road classes with real lane widths
 * and speeds, building kinds with default floor counts and storey heights, and
 * land-use patches. Extend the tables here to support more tags.
 */

// ------------------------------------------------------------- road classes
export interface RoadSpec {
  cls: RoadClass;
  laneWidth: number; // metres
  lanesOneway: number;
  lanesTwoway: number;
  speed: number; // m/s
  rank: number;
  drivable: boolean;
  traffic: boolean;
}
const R = (
  cls: RoadClass, laneWidth: number, lanesOneway: number, lanesTwoway: number, speed: number, rank: number,
  drivable = true, traffic = true,
): RoadSpec => ({ cls, laneWidth, lanesOneway, lanesTwoway, speed, rank, drivable, traffic });

/** Realistic widths by `highway` tag. Extend here to support more tags. */
export const ROAD_SPECS: Record<string, RoadSpec> = {
  motorway: R('trunk', 3.6, 3, 6, 19, 9),
  trunk: R('trunk', 3.6, 3, 6, 19, 9),
  primary: R('primary', 3.5, 2, 4, 16, 8),
  secondary: R('secondary', 3.4, 2, 2, 14, 7),
  tertiary: R('tertiary', 3.3, 1, 2, 12, 6),
  unclassified: R('residential', 3.1, 1, 2, 10, 5),
  residential: R('residential', 3.1, 1, 2, 9, 5),
  living_street: R('residential', 3.0, 1, 2, 6, 5),
  motorway_link: R('link', 3.9, 1, 2, 12, 4),
  trunk_link: R('link', 3.9, 1, 2, 12, 4),
  primary_link: R('link', 3.9, 1, 2, 11, 4),
  secondary_link: R('link', 3.9, 1, 2, 10, 4),
  tertiary_link: R('link', 3.7, 1, 2, 9, 4),
  service: R('service', 2.3, 2, 2, 6, 3, true, false),
  track: R('track', 1.7, 2, 2, 5, 2, true, false),
  pedestrian: R('foot', 2.0, 2, 2, 0, 1, false, false),
  footway: R('foot', 1.1, 2, 2, 0, 1, false, false),
  path: R('foot', 0.9, 2, 2, 0, 1, false, false),
  cycleway: R('foot', 1.0, 2, 2, 0, 1, false, false),
  steps: R('foot', 1.1, 2, 2, 0, 1, false, false),
};

export const UNPAVED_SURFACES = new Set(['dirt', 'ground', 'earth', 'unpaved', 'gravel', 'compacted', 'fine_gravel', 'sand', 'mud', 'grass']);

export function classifyBuilding(tags: Record<string, string>, areaM2: number): BuildingKind {
  const b = tags.building ?? 'yes';
  if (b === 'roof' || b === 'carport') return 'canopy';
  if (/^(apartments|residential|dormitory|hotel)$/.test(b)) return 'residential';
  if (/^(house|detached|semidetached_house|terrace|bungalow|cabin|hut)$/.test(b)) return 'house';
  if (/^(office|commercial)$/.test(b)) return 'office';
  if (/^(retail|supermarket|kiosk)$/.test(b)) return 'retail';
  if (/^(industrial|warehouse|manufacture|hangar)$/.test(b)) return 'industrial';
  if (/^(school|kindergarten|university|hospital|public|civic|church|college)$/.test(b)) return 'civic';
  if (/^(service|garage|garages|shed|transformer_tower|parking)$/.test(b)) return 'utility';
  if (areaM2 < 90) return 'utility';
  if (areaM2 < 260) return 'house';
  return 'generic';
}

export function defaultLevels(kind: BuildingKind, areaM2: number, seed: number): number {
  const r = (seed % 1000) / 1000;
  switch (kind) {
    case 'residential': return 3 + Math.floor(r * 5); // 3–7 panel blocks
    case 'office': return 8 + Math.floor(r * 5); // 8–12
    case 'retail': return areaM2 > 4000 ? 3 : 1 + Math.floor(r * 2);
    case 'industrial': return 1 + Math.floor(r * 2);
    case 'civic': return 2 + Math.floor(r * 2);
    case 'house': return 1 + Math.floor(r * 2);
    case 'utility': return 1;
    case 'canopy': return 1;
    default: return areaM2 > 3000 ? 2 + Math.floor(r * 2) : 2 + Math.floor(r * 4);
  }
}

export function levelHeight(kind: BuildingKind): number {
  if (kind === 'industrial' || kind === 'retail') return 4.6;
  if (kind === 'canopy') return 5.2;
  if (kind === 'utility') return 2.8;
  return 3.1;
}

export function classifyArea(tags: Record<string, string>): { kind: AreaKind; rank: number } | null {
  const lu = tags.landuse,
    le = tags.leisure,
    na = tags.natural;
  if (tags.amenity === 'parking') return tags.parking === 'underground' ? null : { kind: 'parking', rank: 5 };
  if (le === 'park' || le === 'garden') return { kind: 'park', rank: 3 };
  if (le === 'playground') return { kind: 'playground', rank: 6 };
  if (le === 'pitch' || le === 'sports_centre' || le === 'track') return { kind: 'pitch', rank: 6 };
  if (lu === 'grass' || lu === 'meadow' || lu === 'village_green' || lu === 'recreation_ground') return { kind: 'grass', rank: 3 };
  if (na === 'grassland' || na === 'heath') return { kind: 'grass', rank: 2 };
  if (na === 'scrub' || na === 'wood' || lu === 'forest') return { kind: 'scrub', rank: 4 };
  if (na === 'water' || lu === 'basin' || lu === 'reservoir') return { kind: 'water', rank: 4 };
  if (lu === 'residential') return { kind: 'residential', rank: 0 };
  if (lu === 'commercial' || lu === 'retail') return { kind: 'commercial', rank: 0 };
  if (lu === 'industrial' || lu === 'railway' || lu === 'garages') return { kind: 'industrial', rank: 0 };
  if (lu === 'military') return { kind: 'military', rank: 0 };
  if (lu === 'construction' || lu === 'brownfield') return { kind: 'construction', rank: 1 };
  return null;
}

/** Storey height used to turn a floor count into metres. */
export function storeyHeight(kind: BuildingKind): number {
  return levelHeight(kind);
}

/** Ways that are not part of the surface world: indoor, underground, platforms, areas. */
export function skipWay(tags: Record<string, string>): boolean {
  const hw = tags.highway!;
  if (hw === 'corridor' || hw === 'elevator' || hw === 'proposed' || hw === 'platform') return true;
  if (tags.indoor === 'yes' || tags.location === 'underground') return true;
  if (tags.level !== undefined && tags.level !== '0') return true;
  // underground garages and pedestrian underpasses are not part of the surface world
  const layer = parseInt(tags.layer ?? '0', 10) || 0;
  const minor = ROAD_SPECS[hw]?.cls === 'service' || ROAD_SPECS[hw]?.cls === 'foot';
  if (tags.tunnel === 'yes' && layer < 0 && minor) return true;
  if (tags.area === 'yes') return true;
  return false;
}
