/**
 * Where OpenStreetMap makes a street narrower than it really is: the real width of the
 * carriageway, kerb to kerb, in metres, measured on the aerial photos. A fix matches the
 * pieces of a street by its real name and by what OSM says of them (their lane count,
 * one-way or not), and only ever widens them. The lamps stand at the kerb, people walk
 * beside it and anchors snap to it, so a street drawn too narrow puts them on the road.
 */
export interface RoadWidthFix {
  street: string;
  /** The lane count OSM gives the pieces this fixes. */
  lanes: number;
  oneway: boolean;
  width: number;
}

export const ROAD_WIDTHS: readonly RoadWidthFix[] = [
  // by the railway, between Шипченски проход and Цариградско: mapped with two lanes, really
  // two each way with a wide shoulder on both sides
  { street: 'бул. Асен Йорданов', lanes: 2, oneway: false, width: 19 },
];
