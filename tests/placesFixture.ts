/** Fixtures for the places import: a small area's sources, answering like the real ones. */
import { execFileSync } from 'node:child_process';
import { crc32, deflateSync } from 'node:zlib';
import type { GooglePlace } from '../scripts/places/google';
import type { OsmPlace } from '../scripts/places/osm';
import MAP_AREA from '../src/data/mapArea.json';

const C = MAP_AREA.center;
export const near = (dn: number, de: number): { lat: number; lon: number } => ({ lat: C.lat + dn / 111_320, lon: C.lon + de / (111_320 * Math.cos((C.lat * Math.PI) / 180)) });
export const osm = (id: string, kind: string, kindKey: string, at: { lat: number; lon: number }, tags: Record<string, string>): OsmPlace => ({ id, kind, kindKey, ...at, tags: { [kindKey]: kind, ...tags } });
export const gp = (id: string, name: string, types: string[], at: { lat: number; lon: number }, extra: Partial<GooglePlace> = {}): GooglePlace => ({
  id,
  displayName: { text: name },
  location: { latitude: at.lat, longitude: at.lon },
  types,
  primaryType: types[0],
  ...extra,
});

/** A small real PNG, so the photo code reads and resizes a true image. */
export function png(w: number, h: number): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const rows = Buffer.alloc((w * 3 + 1) * h, 120);
  for (let y = 0; y < h; y++) rows[y * (w * 3 + 1)] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

export let cwebp = true;
try {
  execFileSync('cwebp', ['-version'], { stdio: 'ignore' });
} catch {
  cwebp = false;
}

/** The sources, answering from fixtures; counts what it was asked. */
export function fakeSources(): { fetch: typeof fetch; asked: string[] } {
  const asked: string[] = [];
  const a = near(0, 0);
  const elements = [
    { type: 'node', id: 1, ...a, tags: { amenity: 'pharmacy', name: 'Марешки', opening_hours: 'Mo-Su 08:00-22:00' } },
    { type: 'node', id: 2, ...near(200, 0), tags: { shop: 'supermarket', name: 'Lidl', brand: 'Lidl', 'brand:wikidata': 'Q2' } },
    { type: 'way', id: 3, center: near(400, 0), tags: { building: 'apartments', 'addr:housenumber': '57' } },
    { type: 'node', id: 4, ...near(600, 0), tags: { highway: 'bus_stop', public_transport: 'platform', name: 'Блок 57' } },
    { type: 'node', id: 5, ...near(800, 0), tags: { amenity: 'place_of_worship', name: 'Св. Николай', wikidata: 'Q1' } },
    { type: 'node', id: 6, ...near(900, 0), tags: { amenity: 'bench' } },
    { type: 'node', id: 7, ...near(5000, 0), tags: { shop: 'bakery', name: 'Далеч' } },
  ];
  const google = [
    gp('GA', 'Аптеки Марешки', ['pharmacy'], near(0, 10), { photos: [{ name: 'places/GA/photos/p1', widthPx: 800, heightPx: 600, authorAttributions: [{ displayName: 'Иван' }] }] }),
    gp('GB', 'Лидл', ['supermarket'], near(200, 20)),
    gp('GC', 'Фурна Хляб', ['bakery'], near(1000, 0), { photos: [{ name: 'places/GC/photos/p1', widthPx: 640, heightPx: 480 }] }),
    gp('GD', 'ул. Някоя', ['route'], near(1100, 0)),
  ];
  const json = (v: unknown): Response => new Response(JSON.stringify(v), { status: 200, headers: { 'Content-Type': 'application/json' } });
  const fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    asked.push(url);
    if (url.includes('/api/interpreter')) return json({ elements });
    if (url.endsWith('places:searchNearby')) return json({ places: google });
    if (url.endsWith('places:searchText')) return json({ places: [] });
    if (url.includes('/media?')) return json({ photoUri: `https://content.example/${url.split('/')[5]}.png` });
    if (url.startsWith('https://content.example/')) return new Response(new Uint8Array(png(64, 48)));
    if (url.includes('/places/GB?')) return json({ id: 'GB', nationalPhoneNumber: '02 123 4567', websiteUri: 'https://lidl.bg', rating: 4.3, userRatingCount: 812 });
    if (url.includes('/places/GC?'))
      return json({ id: 'GC', regularOpeningHours: { periods: [{ open: { day: 1, hour: 7, minute: 0 }, close: { day: 1, hour: 19, minute: 0 } }] }, priceLevel: 'PRICE_LEVEL_INEXPENSIVE' });
    if (url.includes('/places/')) return new Response('{"error":{"code":404}}', { status: 404 });
    if (url.includes('Special:EntityData/Q2.json')) return json({ entities: { Q2: { claims: { P154: [{ mainsnak: { datavalue: { value: 'Lidl-Logo.svg' } } }] } } } });
    if (url.includes('Special:EntityData/Q1.json')) return json({ entities: { Q1: { claims: { P18: [{ mainsnak: { datavalue: { value: 'Църква.png' } } }] } } } });
    if (url.includes('commons.wikimedia.org/w/api.php'))
      return json({ query: { pages: { '1': { imageinfo: [{ thumburl: 'https://upload.example/c.png', thumbwidth: 64, thumbheight: 48, mime: 'image/png', extmetadata: { Artist: { value: '<a>Мария</a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' } } }] } } } });
    if (url.startsWith('https://upload.example/')) return new Response(new Uint8Array(png(64, 48)));
    return new Response('not found', { status: 404 });
  }) as typeof globalThis.fetch;
  return { fetch, asked };
}


export const NO_GAP = { overpass: 0, google: 0, commons: 0 };
