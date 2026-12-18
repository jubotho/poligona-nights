import DATA from './districts.json';

/**
 * Sofia's neighbourhoods with their real borders (OSM `place=suburb|quarter|neighbourhood`:
 * ж.к. Младост 1, кв. Полигона, …), rings of [lat, lon]: baked by
 * `node scripts/fetch-districts.mjs` into districts.json, read by `world/Districts.ts`.
 * Where several hold a spot (ж.к. Люлин and Люлин 5), the smallest is where you are.
 */
export interface DistrictDef {
  /** OSM's `r123` / `w123`. */
  id: string;
  /** As mapped: `ж.к. Младост 1`. */
  name: string;
  place: string;
  rings: [number, number][][];
}

export const DISTRICTS: DistrictDef[] = DATA.districts as DistrictDef[];

/** The word before a neighbourhood's name, left out where a line names it (`до Младост 1`). */
export const DISTRICT_PREFIXES = ['ж.к. ', 'кв. ', 'в.з. ', 'м. ', 'НПЗ ', 'СПЗ '];
