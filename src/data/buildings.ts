/**
 * BUILDING STYLES — what real buildings look like from the street, for the
 * blocks worth getting right. The street data only knows footprints, so facade
 * colours and floor counts that matter for recognising a place are written here.
 *
 * `match` is a block / house number or a building name exactly as mapped
 * (case-insensitive), or the OpenStreetMap way id for unnamed buildings.
 * Everything is optional; unmatched buildings keep their generated look.
 */
export interface BuildingStyle {
  match: string | number;
  /** Main facade colour. */
  wall?: string;
  /** Second facade colour (balcony bands, plinth, trim). */
  trim?: string;
  /** Storeys above ground, when the mapped count is missing or wrong. */
  levels?: number;
  /** Text lettered on the roof instead of the mapped number. */
  label?: string;
}

export const BUILDING_STYLES: BuildingStyle[] = [
  // Around ул. „Иван Абаджиев“. бл. 55 is the owner's word (blue-violet, white balconies);
  // the other three are read off a street-level photo from August 2024.
  { match: 'бл. 55', wall: '#6c70b6', trim: '#e8e8f0' },
  { match: 'бл. 56', wall: '#e3c069', trim: '#d9d5cc' },
  { match: 'бл. 57', wall: '#b9504a', trim: '#9a9ea3' },
  { match: 908987206, wall: '#ad5442', trim: '#8f9499', levels: 3 },
];

/** Marker for the place the player calls home (a block number, building name or OSM way id). */
export const HOME = {
  match: 'бл. 57' as string | number,
  label: 'HOME',
};
