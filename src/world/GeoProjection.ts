import type { AABB, Vec2 } from '../core/math';
import MAP_AREA from '../data/mapArea.json';

/** Equirectangular projection of Poligona, Sofia onto the game canvas. */
export const PX_PER_METER = 14;
/** World origin (see src/data/mapArea.json). */
export const MAP_CENTER = MAP_AREA.center;
/** The playable area: the bake scripts fetch exactly this. */
export const MAP_BBOX = MAP_AREA.bbox;

const EARTH_RADIUS = 6378137;
const DEG = Math.PI / 180;
const COS_LAT = Math.cos(MAP_CENTER.lat * DEG);

export interface LatLon {
  lat: number;
  lon: number;
}

/** (lat, lon) → world pixels. X grows east, Y grows south (canvas convention). */
export function project(lat: number, lon: number): Vec2 {
  return {
    x: EARTH_RADIUS * (lon - MAP_CENTER.lon) * DEG * COS_LAT * PX_PER_METER,
    y: -EARTH_RADIUS * (lat - MAP_CENTER.lat) * DEG * PX_PER_METER,
  };
}

export function unproject(x: number, y: number): LatLon {
  return {
    lat: MAP_CENTER.lat - y / (EARTH_RADIUS * DEG * PX_PER_METER),
    lon: MAP_CENTER.lon + x / (EARTH_RADIUS * DEG * COS_LAT * PX_PER_METER),
  };
}

export const metersToPx = (m: number): number => m * PX_PER_METER;
export const pxToMeters = (px: number): number => px / PX_PER_METER;

/** World-space rectangle covered by a lat/lon bounding box. */
export function projectBBox(b: { south: number; west: number; north: number; east: number }): AABB {
  const nw = project(b.north, b.west);
  const se = project(b.south, b.east);
  return { minX: nw.x, minY: nw.y, maxX: se.x, maxY: se.y };
}

/** The home district (Poligona) in world px: repeated names and block numbers resolve here first. */
export const HOME_AREA: AABB = projectBBox(MAP_AREA.home);

export const inHomeArea = (x: number, y: number): boolean =>
  x >= HOME_AREA.minX && x <= HOME_AREA.maxX && y >= HOME_AREA.minY && y <= HOME_AREA.maxY;

/** Of several places answering to one name, the ones in the home district (all of them when none is). */
export function preferHome<T>(items: T[], at: (t: T) => Vec2): T[] {
  const home = items.filter((t) => {
    const p = at(t);
    return inHomeArea(p.x, p.y);
  });
  return home.length > 0 ? home : items;
}
