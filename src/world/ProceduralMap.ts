import { Rng } from '../core/math';
import { MAP_BBOX } from './GeoProjection';
import type { OsmData, OsmElement } from './OsmParser';

/**
 * Last-resort offline fallback: a synthetic street grid in Overpass JSON form,
 * so the normal OSM parser, nav graph and anchors keep working without any data file.
 */
export function generateProceduralOsm(seed = 1337): OsmData {
  const rng = new Rng(seed);
  const b = MAP_BBOX;
  const elements: OsmElement[] = [];
  const cols = 9,
    rows = 8;
  let wayId = 1;
  const lat = (r: number): number => b.south + ((b.north - b.south) * r) / (rows - 1);
  const lon = (c: number): number => b.west + ((b.east - b.west) * c) / (cols - 1);
  const nodeId = (r: number, c: number): number => 1000 + r * 100 + c;
  const names = ['бул. Цариградско шосе', 'Иван Абаджиев', 'Петър Протич', 'Йерусалим', 'Усмивка', 'Михаил Тенев', 'Боян Дамянов', 'бул. Брюксел'];

  for (let r = 0; r < rows; r++) {
    const major = r === 1;
    elements.push({
      type: 'way', id: wayId++,
      tags: { highway: major ? 'primary' : r % 3 === 0 ? 'tertiary' : 'residential', name: names[r % names.length]!, ...(major ? { lanes: '4' } : {}) },
      nodes: Array.from({ length: cols }, (_, c) => nodeId(r, c)),
      geometry: Array.from({ length: cols }, (_, c) => ({ lat: lat(r), lon: lon(c) })),
    });
  }
  for (let c = 0; c < cols; c++) {
    elements.push({
      type: 'way', id: wayId++,
      tags: { highway: c === 4 ? 'secondary' : 'residential', name: names[(c + 3) % names.length]! },
      nodes: Array.from({ length: rows }, (_, r) => nodeId(r, c)),
      geometry: Array.from({ length: rows }, (_, r) => ({ lat: lat(r), lon: lon(c) })),
    });
  }
  const ring = (s: number, w: number, n: number, e: number): { lat: number; lon: number }[] => [
    { lat: s, lon: w }, { lat: s, lon: e }, { lat: n, lon: e }, { lat: n, lon: w }, { lat: s, lon: w },
  ];
  const dLat = (b.north - b.south) / (rows - 1),
    dLon = (b.east - b.west) / (cols - 1);
  const kinds = ['apartments', 'apartments', 'office', 'retail', 'yes', 'industrial'];
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const s0 = lat(r) + dLat * 0.2,
        w0 = lon(c) + dLon * 0.18;
      if (rng.chance(0.14)) {
        elements.push({ type: 'way', id: wayId++, tags: { leisure: 'park' }, geometry: ring(s0, w0, s0 + dLat * 0.6, w0 + dLon * 0.64) });
        continue;
      }
      if (rng.chance(0.12)) {
        elements.push({ type: 'way', id: wayId++, tags: { amenity: 'parking' }, geometry: ring(s0, w0, s0 + dLat * 0.6, w0 + dLon * 0.64) });
        continue;
      }
      const n = rng.int(1, 3);
      for (let i = 0; i < n; i++) {
        const s = s0 + (dLat * 0.62 * i) / n,
          h = (dLat * 0.62) / n - dLat * 0.07;
        const w = w0 + rng.range(0, dLon * 0.12),
          wd = rng.range(dLon * 0.3, dLon * 0.52);
        elements.push({
          type: 'way', id: wayId++,
          tags: { building: rng.pick(kinds), 'building:levels': String(rng.int(2, 12)) },
          geometry: ring(s, w, s + h, w + wd),
        });
      }
    }
  }
  const pois: [string, string, number, number][] = [
    ['Shell', 'fuel', 0.2, 0.3], ['McDonald\'s', 'fast_food', 0.3, 0.42], ['The Mall', 'marketplace', 0.5, 0.24],
    ['Очна Болница “Зора”', 'hospital', 0.36, 0.55], ['Касов център на БНБ', 'bank', 0.78, 0.3],
    ['OMV', 'fuel', 0.14, 0.62], ['Хермес парк', 'bus_station', 0.42, 0.12],
  ];
  pois.forEach(([name, amenity, u, v], i) => {
    elements.push({ type: 'node', id: 5000 + i, lat: b.south + (b.north - b.south) * v, lon: b.west + (b.east - b.west) * u, tags: { name, amenity } });
  });
  return { elements, bbox: b };
}
