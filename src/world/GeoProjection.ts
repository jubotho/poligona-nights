import type { AABB, Vec2 } from '../core/math';
import MAP_AREA from '../data/mapArea.json';

/**
 * The flat map of the game: world pixels east and south of the map centre, on the plane
 * that touches the Earth there (the WGS84 ellipsoid at `groundHeight`). It is the very
 * frame Google's 3D tiles are placed in (`render/three/GoogleTiles3D.ts`), so a street
 * from the map data lies on its street in the photographed city across the whole of
 * Sofia, not only near the centre.
 */
export const PX_PER_METER = 14;
/** World origin (see src/data/mapArea.json). */
export const MAP_CENTER = MAP_AREA.center;
/** The playable area: the bake scripts fetch exactly this. */
export const MAP_BBOX = MAP_AREA.bbox;

/** WGS84: the equatorial radius (m) and the first eccentricity squared. */
const WGS84_A = 6378137;
const WGS84_E2 = 0.0066943799901413165;
const DEG = Math.PI / 180;
/** Everything is taken to stand at street level at the centre: a hill 100 m higher 10 km away is 16 cm off. */
const HEIGHT = MAP_AREA.groundHeight;

const LAT0 = MAP_CENTER.lat * DEG,
  LON0 = MAP_CENTER.lon * DEG;
const SIN0 = Math.sin(LAT0),
  COS0 = Math.cos(LAT0);
/** The ellipsoid's radii of curvature at the centre: along the meridian, and across it. */
const N0 = WGS84_A / Math.sqrt(1 - WGS84_E2 * SIN0 * SIN0);
const M0 = (N0 * (1 - WGS84_E2)) / (1 - WGS84_E2 * SIN0 * SIN0);
/** The centre, from the Earth's axis (m) and above its equator (m). */
const P0 = (N0 + HEIGHT) * COS0,
  Z0 = (N0 * (1 - WGS84_E2) + HEIGHT) * SIN0;

export interface LatLon {
  lat: number;
  lon: number;
}

/** (lat, lon) → world pixels. X grows east, Y grows south (canvas convention). */
export function project(lat: number, lon: number): Vec2 {
  const phi = lat * DEG,
    dl = lon * DEG - LON0;
  const s = Math.sin(phi),
    c = Math.cos(phi);
  const n = WGS84_A / Math.sqrt(1 - WGS84_E2 * s * s);
  // from the Earth's axis, and above the equator; then east and north on the centre's plane
  const p = (n + HEIGHT) * c,
    z = (n * (1 - WGS84_E2) + HEIGHT) * s;
  const east = p * Math.sin(dl);
  const north = (z - Z0) * COS0 - (p * Math.cos(dl) - P0) * SIN0;
  return { x: east * PX_PER_METER, y: -north * PX_PER_METER };
}

export function unproject(x: number, y: number): LatLon {
  const east = x / PX_PER_METER,
    north = -y / PX_PER_METER;
  // a first guess on a flat Earth, then put right against `project` (it closes in a few rounds)
  let lat = MAP_CENTER.lat + north / (M0 * DEG),
    lon = MAP_CENTER.lon + east / (N0 * COS0 * DEG);
  for (let i = 0; i < 6; i++) {
    const q = project(lat, lon);
    lat += (north + q.y / PX_PER_METER) / (M0 * DEG);
    lon += (east - q.x / PX_PER_METER) / (N0 * Math.cos(lat * DEG) * DEG);
  }
  return { lat, lon };
}


/**
 * The world-space rectangle inside a lat/lon bounding box: on the flat map its edges bend
 * a little (by metres across a city), and the rectangle keeps within all four.
 */
export function projectBBox(b: { south: number; west: number; north: number; east: number }): AABB {
  const r: AABB = { minX: -Infinity, minY: -Infinity, maxX: Infinity, maxY: Infinity };
  const STEPS = 8;
  for (let i = 0; i <= STEPS; i++) {
    const lat = b.south + ((b.north - b.south) * i) / STEPS,
      lon = b.west + ((b.east - b.west) * i) / STEPS;
    r.minX = Math.max(r.minX, project(lat, b.west).x);
    r.maxX = Math.min(r.maxX, project(lat, b.east).x);
    r.minY = Math.max(r.minY, project(b.north, lon).y);
    r.maxY = Math.min(r.maxY, project(b.south, lon).y);
  }
  return r;
}

/** The home district (Poligona) in world px: repeated names and block numbers resolve here first. */
export const HOME_AREA: AABB = projectBBox(MAP_AREA.home);

export const inHomeArea = (x: number, y: number): boolean =>
  x >= HOME_AREA.minX && x <= HOME_AREA.maxX && y >= HOME_AREA.minY && y <= HOME_AREA.maxY;

/**
 * The district the story is set in (`bbox` of mapArea.json) in world px, however wide
 * the baked map is: a name that is not in the home district is looked for here before
 * the rest of the city, and relative anchors are measured in it, so the story's places
 * stay where they are as the map grows.
 */
export const DISTRICT_AREA: AABB = projectBBox(MAP_AREA.bbox);

export const inDistrict = (x: number, y: number): boolean =>
  x >= DISTRICT_AREA.minX && x <= DISTRICT_AREA.maxX && y >= DISTRICT_AREA.minY && y <= DISTRICT_AREA.maxY;

/** Of several places answering to one name, the ones in the home district (all of them when none is). */
export function preferHome<T>(items: T[], at: (t: T) => Vec2): T[] {
  const home = items.filter((t) => {
    const p = at(t);
    return inHomeArea(p.x, p.y);
  });
  return home.length > 0 ? home : items;
}
