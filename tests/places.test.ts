import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { Calls, skuDollars } from '../scripts/places/calls';
import { cellCircle, topCells } from '../scripts/places/google';
import { matchPlaces, metres, nameAgreement } from '../scripts/places/match';
import { runImport } from '../scripts/places/main';
import { osmPieces } from '../scripts/places/osm';
import type { ProgressState } from '../scripts/places/progress';
import { imageSize, resizePhoto } from '../scripts/places/photos';
import { readStore } from '../scripts/places/store';
import { summary } from '../scripts/places/summary';
import MAP_AREA from '../src/data/mapArea.json';
import { PLACE_KINDS } from '../src/data/placeKinds';
import { GOOGLE_KINDS, NAME_KINDS } from '../src/data/places';
import { googleKind, kindByName } from '../scripts/places/build';
import { formatHours, fromGooglePeriods, isOpenAt, parseOsmHours } from '../src/world/openingHours';
import { hasLatin, normalName, toBulgarian } from '../src/world/translit';
import { cwebp, fakeSources, gp, near, NO_GAP, osm, png } from './placesFixture';

describe('Bulgarian names', () => {
  it('reads English and other words as Bulgarian writes them, not letter by letter', () => {
    expect(toBulgarian('Sofia Tech Park')).toBe('София Тех Парк');
    expect(toBulgarian('Little Smiles')).toBe('Литъл Смайлс');
    expect(toBulgarian('Bike Corner')).toBe('Байк Корнър');
    expect(toBulgarian('Cashterminal')).toBe('Кеш Терминал');
    expect(toBulgarian('EasyCredit')).toBe('Изи Кредит');
    expect(toBulgarian('SDI Group')).toBe('Ес Ди Ай Груп');
    expect(toBulgarian('Atelier Gourmet')).toBe('Ателие Гурме');
    expect(toBulgarian('Цар Борис III')).toBe('Цар Борис III');
  });

  it("reads a car park Google names in German or English as one here would", () => {
    expect(toBulgarian('Parkplatz zhk Poligona')).toBe('Паркинг жк Полигона');
    expect(toBulgarian('Parking Lot')).toBe('Паркинг');
  });

  it('reads Latin names the Bulgarian way', () => {
    expect(toBulgarian('Shtastlivetsa')).toBe('Щастливеца');
    expect(toBulgarian('Zhivko Yankov')).toBe('Живко Янков');
    expect(toBulgarian('Maria')).toBe('Мария');
    expect(toBulgarian('Toyota')).toBe('Тойота');
    expect(toBulgarian('Humanic')).toBe('Хуманик');
    expect(toBulgarian('Jack Black')).toBe('Джак Блек');
    expect(toBulgarian('Celio')).toBe('Селио');
    expect(toBulgarian('OMV')).toBe('ОМВ');
  });
  it('says brands as people say them, whole or word by word', () => {
    expect(toBulgarian('Lidl')).toBe('Лидл');
    expect(toBulgarian("McDonald's")).toBe('Макдоналдс');
    expect(toBulgarian('dm')).toBe('дм');
    expect(toBulgarian('Billa')).toBe('Била');
    expect(toBulgarian('Pizza Lab')).toBe('Пица Лаб');
    expect(toBulgarian('Kaufland Express')).toBe('Кауфланд Експрес');
    expect(toBulgarian('Sport')).toBe('Спорт');
  });
  it('keeps Cyrillic, web addresses and Roman numerals, and mends look-alike letters', () => {
    expect(toBulgarian('Аптека Зора')).toBe('Аптека Зора');
    expect(toBulgarian('БАН IV км.')).toBe('БАН IV км.');
    expect(toBulgarian('www.toner.bg')).toBe('www.toner.bg');
    expect(toBulgarian('Oптика Биби')).toBe('Оптика Биби');
    expect(hasLatin(toBulgarian('Oптика Биби'))).toBe(false);
  });
  it('compares names across sources and alphabets', () => {
    expect(normalName('„Лидл“ ЕООД')).toBe(normalName('Lidl'));
    expect(nameAgreement({ name: 'Марешки' }, 'Аптеки Марешки')).toBe(2);
    expect(nameAgreement({ name: 'Luxor' }, 'Луксор')).toBe(4);
    expect(nameAgreement({ name: 'Box Now' }, 'BoxNow')).toBe(4);
    expect(nameAgreement({ name: 'Армеец' }, 'ЗАД "Армеец" АД')).toBe(4);
    expect(nameAgreement({ name: 'Институт по микробиология' }, 'Институт по микробиология „Стефан Ангелов“ – БАН')).toBe(3);
    expect(nameAgreement({ name: 'Kaufland' }, 'СПИДИ - СОФИЯ - КАУФЛАНД (АВТОМАТ)')).toBe(2);
    expect(nameAgreement({ name: 'Кафе Ретро' }, 'Retro')).toBe(2);
    expect(nameAgreement({ brand: 'Shell' }, 'Shell Младост')).toBe(2);
    expect(nameAgreement({ name: 'Зелен ресторант' }, 'Зелен бар')).toBe(1);
    expect(nameAgreement({ name: 'Аптека' }, 'Фурна')).toBe(0);
  });
});

describe('Opening hours', () => {
  it('reads OSM weekly hours', () => {
    const h = parseOsmHours('Mo-Fr 09:00-20:00; Sa 10:00-14:00')!;
    expect(isOpenAt(h, 0, 9 * 60)).toBe(true);
    expect(isOpenAt(h, 4, 20 * 60)).toBe(false);
    expect(isOpenAt(h, 5, 13 * 60 + 59)).toBe(true);
    expect(isOpenAt(h, 6, 12 * 60)).toBe(false);
    expect(formatHours(h)).toBe('Mo-Fr 09:00-20:00; Sa 10:00-14:00; Su off');
  });
  it('reads 24/7, past midnight, two spans and holidays', () => {
    const all = parseOsmHours('24/7')!;
    expect(isOpenAt(all, 6, 23 * 60 + 40)).toBe(true);
    const bar = parseOsmHours('Mo-Su 20:00-02:00')!;
    expect(isOpenAt(bar, 1, 60)).toBe(true); // Tuesday 01:00, still Monday's night
    expect(isOpenAt(bar, 1, 3 * 60)).toBe(false);
    const lunch = parseOsmHours('Mo-Fr 08:00-12:00,13:00-17:00; PH off')!;
    expect(isOpenAt(lunch, 2, 12 * 60 + 30)).toBe(false);
    expect(isOpenAt(lunch, 2, 13 * 60)).toBe(true);
    expect(parseOsmHours('Mo-Sa 08:00-20:00, Su 09:00-14:00')![6]).toEqual([[540, 840]]);
    expect(parseOsmHours('Mo-Su,PH 07:00-23:00')![3]).toEqual([[420, 1380]]);
  });
  it('gives null, never a guess, for what it cannot read', () => {
    expect(parseOsmHours('по договаряне')).toBeNull();
    expect(parseOsmHours('Jan-Mar Mo 10:00-12:00')).toBeNull();
    expect(parseOsmHours('')).toBeNull();
  });
  it("reads Google's periods (Sunday is day 0 there)", () => {
    const h = fromGooglePeriods([
      { open: { day: 1, hour: 9, minute: 0 }, close: { day: 1, hour: 18, minute: 0 } },
      { open: { day: 6, hour: 22, minute: 0 }, close: { day: 0, hour: 4, minute: 0 } },
    ])!;
    expect(isOpenAt(h, 0, 10 * 60)).toBe(true);
    expect(isOpenAt(h, 6, 3 * 60)).toBe(true); // Sunday 03:00, Saturday's night
    expect(fromGooglePeriods([{ open: { day: 0, hour: 0, minute: 0 } }])!.every((d) => d.length === 1)).toBe(true);
  });
});

describe('OSM ↔ Google', () => {
  it('matches by kind group, distance and name; unsure pairs go to review', () => {
    const o = [
      osm('n1', 'pharmacy', 'amenity', near(0, 0), { name: 'Марешки' }),
      osm('n2', 'supermarket', 'shop', near(200, 0), { name: 'Lidl', brand: 'Lidl' }),
      osm('n3', 'cafe', 'amenity', near(400, 0), { name: 'Ретро' }),
      osm('n4', 'bakery', 'shop', near(600, 0), { name: 'Хлебница' }),
      osm('w5', 'block', 'addr:housenumber', near(800, 0), { building: 'yes' }),
      osm('n6', 'research', 'office', near(1000, 0), { name: 'Институт по микробиология' }),
      osm('n7', 'cafe', 'amenity', near(1200, 0), { name: 'Нова' }),
    ];
    const g = [
      gp('A', 'Аптеки Марешки', ['pharmacy', 'store'], near(0, 15)),
      gp('B', 'Лидл', ['supermarket', 'grocery_store'], near(200, 30)),
      gp('C', 'Retro Lounge', ['cafe'], near(400, 60)), // too far for a name that only begins alike
      gp('D', 'Банка Хлебница', ['bank'], near(600, 10)), // the wrong kind, and only holds the name
      gp('F', 'Институт по микробиология „Стефан Ангелов“ – БАН', ['research_institute'], near(1000, 5)), // its own kind, one place
      gp('G', 'Нова', ['cafe', 'restaurant'], near(1200, 70)), // the same name and kind, a little further
      gp('E', 'Марешки', ['pharmacy'], near(0, 300)), // another branch, far away
    ];
    const m = matchPlaces(o, g);
    expect([...m.pairs].sort()).toEqual([
      ['n1', 'A'],
      ['n2', 'B'],
      ['n6', 'F'],
      ['n7', 'G'],
    ]);
    expect(m.review.map((r) => [r.osm, r.google])).toEqual([
      ['n4', 'D'],
      ['n3', 'C'],
    ]);
    expect(metres(near(0, 0).lat, near(0, 0).lon, near(0, 15).lat, near(0, 15).lon)).toBeCloseTo(15, 0);
  });
  it('maps every Google kind to a kind that has its Bulgarian word', () => {
    for (const [type, kind] of Object.entries(GOOGLE_KINDS)) expect(PLACE_KINDS[kind], `${type} → ${kind}`).toBeDefined();
    for (const [start, kind] of Object.entries(NAME_KINDS)) expect(PLACE_KINDS[kind], `${start} → ${kind}`).toBeDefined();
  });
  it('gives a place Google does not type the kind its name says', () => {
    expect(kindByName('Автосервиз "Bosch"')).toBe('car_repair');
    expect(kindByName('Детска градина 17')).toBe('kindergarten');
    expect(kindByName('Калиман ЕООД')).toBe('company');
    expect(kindByName('M3D EOOD')).toBe('company');
    expect(kindByName('Бараката')).toBeNull(); // "бар " only as a whole word
    expect(kindByName('Тварт')).toBeNull();
    const untyped = { id: 'x', displayName: { text: 'Автосервиз Иванов' }, types: ['point_of_interest', 'establishment'], location: { latitude: 0, longitude: 0 } };
    expect(googleKind(untyped as Parameters<typeof googleKind>[0])).toBe('car_repair');
  });
  it('covers the whole area with its grid', () => {
    const cells = topCells(MAP_AREA.bbox, 600);
    const b = MAP_AREA.bbox;
    const far = cells.reduce((m, c) => {
      const at = cellCircle(b, c);
      return { lat: Math.max(m.lat, at.lat), lon: Math.max(m.lon, at.lon) };
    }, { lat: -90, lon: -180 });
    expect(far.lat + 300 / 111_320).toBeGreaterThan(b.north);
    expect(far.lon).toBeGreaterThan(b.east - 0.005);
  });
});

describe('The places import', () => {
  const dir = mkdtempSync(join(tmpdir(), 'places-'));
  process.env.GOOGLE_PLACES_KEY = 'test-key';
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const run = (fetch: typeof globalThis.fetch, extra: Partial<Parameters<typeof runImport>[0]> = {}) =>
    runImport({ data: dir, offline: false, budget: 1000, dollars: 20, refresh: false, google: true, fetch, log: () => {}, gapMs: NO_GAP, ...extra });

  it('builds the store from every source, each place once, in Bulgarian', async () => {
    const src = fakeSources();
    const r = await run(src.fetch);
    const { records, meta } = readStore(r.db);
    const ids = records.map((p) => p.id);
    expect(ids).toEqual(['gGC', 'n1', 'n2', 'n4', 'n5', 'w3']); // no bench, nothing outside the area, no street
    const b = MAP_AREA.bbox;
    for (const p of records) {
      expect(p.lat >= b.south && p.lat <= b.north && p.lon >= b.west && p.lon <= b.east, p.id).toBe(true);
      expect(hasLatin(p.name), `${p.id} ${p.name}`).toBe(false);
      if (p.kind !== 'block' && p.kind !== 'building') expect(p.kindWord, p.id).not.toBe('');
    }
    const by = Object.fromEntries(records.map((p) => [p.id, p]));
    expect(by.n2.name).toBe('Лидл');
    expect(by.n2.phone).toBe('02 123 4567');
    expect(by.n2.rating).toBe(4.3);
    expect(by.n2.sources).toEqual(['osm', 'google']);
    expect(by.n1.logo).toBeNull();
    expect(by.n1.hours && isOpenAt(by.n1.hours, 6, 21 * 60)).toBe(true);
    expect(by.n4.kind).toBe('bus_stop');
    expect(by.w3.name).toBe('бл. 57');
    expect(by.gGC.kind).toBe('bakery');
    expect(by.gGC.kindWord).toBe('фурна');
    expect(by.gGC.price).toBe(1);
    expect(by.gGC.hoursText).toBe('Mo 07:00-19:00; Tu-Su off');
    if (cwebp) {
      expect(by.n1.photos).toEqual([{ small: '/photos/n1-0-320.webp', large: '/photos/n1-0-1024.webp', width: 64, height: 48, author: 'Иван', source: 'google' }]);
      expect(by.n5.photos[0].source).toBe('commons');
      expect(by.n5.photos[0].author).toBe('Мария, CC BY-SA 4.0, Wikimedia Commons');
      expect(by.n5.sources).toContain('commons');
      expect(by.n2.logo).toEqual({ src: '/photos/logo-Q2-256.webp', width: 64, height: 48, brand: 'Q2', author: 'Мария, CC BY-SA 4.0, Wikimedia Commons' });
    }
    // Lidl has hours nowhere: details asked; Марешки has them in OSM but no phone: asked too
    expect(src.asked.filter((u) => u.includes('/places/G') && u.includes('?languageCode')).length).toBe(3);
    expect(meta.places).toBe(6);
    expect(summary(r.db)).toContain('**6 records**');
  });

  it('asks nothing again: a second run and an offline rebuild make the same store', async () => {
    const before = readStore(join(dir, 'places', 'places.sqlite')).records;
    const src = fakeSources();
    const again = await run(src.fetch);
    expect(src.asked).toEqual([]);
    expect(again.calls).toEqual({});
    const offline = await run((() => {
      throw new Error('offline asked');
    }) as unknown as typeof fetch, { offline: true });
    expect(offline.calls).toEqual({});
    expect(readStore(offline.db).records).toEqual(before);
  });

  it('stops at its budget and goes on from there next time', async () => {
    const d2 = mkdtempSync(join(tmpdir(), 'places-budget-'));
    try {
      const first = await runImport({ data: d2, offline: false, budget: 3, dollars: 20, refresh: false, google: true, fetch: fakeSources().fetch, log: () => {}, gapMs: NO_GAP });
      expect(first.stopped).toMatch(/budget/);
      expect(Object.values(first.calls).reduce((s, n) => s + n, 0)).toBe(3);
      const second = await runImport({ data: d2, offline: false, budget: 1000, dollars: 20, refresh: false, google: true, fetch: fakeSources().fetch, log: () => {}, gapMs: NO_GAP });
      expect(second.stopped).toBeNull();
      expect(readStore(second.db).records.length).toBe(6);
    } finally {
      rmSync(d2, { recursive: true, force: true });
    }
  });

  it('takes OSM over the whole city in pieces, Google only over the district, and says how far it is', async () => {
    const d4 = mkdtempSync(join(tmpdir(), 'places-city-'));
    try {
      const city = MAP_AREA.city;
      const pieces = osmPieces({ name: city.name, bbox: city.bbox, piece: city.piece });
      const first = pieces[0];
      // the first piece fails on every server this run
      const failing = (base: typeof globalThis.fetch): typeof globalThis.fetch =>
        (async (input: string | URL | Request, init?: RequestInit) => {
          const body = decodeURIComponent(String(init?.body ?? ''));
          if (String(input).includes('/api/interpreter') && body.includes(`[bbox:${first.south},${first.west},`)) return new Response('busy', { status: 504 });
          return base(input, init);
        }) as typeof globalThis.fetch;
      const src = fakeSources();
      const opts = { data: d4, offline: false, budget: 1000, dollars: 20, refresh: false, google: true, log: () => {}, gapMs: NO_GAP, area: 'city' as const, overpassRetryMs: 0 };
      const r = await runImport({ ...opts, fetch: failing(src.fetch) });
      expect(r.osmMissing).toEqual([first.key]);
      const ids = readStore(r.db).records.map((p) => p.id);
      expect(ids).toContain('n7'); // 5 km off: outside the district, inside the city
      expect(ids.filter((id) => id === 'n1')).toHaveLength(1); // every piece gave it: kept once
      const nearby = src.asked.filter((u) => u.endsWith('places:searchNearby')).length;
      expect(nearby).toBeGreaterThan(0);
      const progress = JSON.parse(readFileSync(join(d4, 'places', 'progress.json'), 'utf8')) as ProgressState;
      expect(progress.finished).not.toBeNull();
      expect(progress.phase).toBeNull();
      expect(progress.phases[0]).toMatchObject({ name: 'osm', done: pieces.length, of: pieces.length });
      expect(progress.counts.osmMissing).toBe(first.key);
      expect(progress.counts.places).toBe(ids.length);
      // the next run asks only the piece that failed, and Google nothing again
      const again = fakeSources();
      const second = await runImport({ ...opts, fetch: again.fetch });
      expect(second.osmMissing).toEqual([]);
      expect(again.asked.filter((u) => u.includes('/api/interpreter'))).toHaveLength(1);
      expect(again.asked.filter((u) => u.includes('places.googleapis.com'))).toEqual([]);
    } finally {
      rmSync(d4, { recursive: true, force: true });
    }
  });

  it.skipIf(!cwebp)('leaves out a photo cwebp cannot read, and goes on', async () => {
    const d5 = mkdtempSync(join(tmpdir(), 'places-photo-'));
    try {
      // a JPEG header (SOF0, 64 x 48) over nothing a decoder can read
      const bad = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0, 48, 0, 64, 3, 1, 0x22, 0]), Buffer.alloc(64, 0x55)]);
      writeFileSync(join(d5, 'bad.jpg'), bad);
      expect(await resizePhoto(join(d5, 'bad.jpg'), join(d5, 'photos'), 'n1', 0)).toBeNull();
    } finally {
      rmSync(d5, { recursive: true, force: true });
    }
  });

  it("keeps a month's Google calls within the free ones plus the dollars", async () => {
    const d3 = mkdtempSync(join(tmpdir(), 'places-month-'));
    try {
      const raw = join(d3, 'places', 'raw');
      mkdirSync(raw, { recursive: true });
      const at = new Date().toISOString();
      const line = JSON.stringify({ at, source: 'google', sku: 'photo', file: 'x', status: 200, ms: 1 });
      writeFileSync(join(raw, 'log.jsonl'), `${Array(1000).fill(line).join('\n')}\n`);
      const calls = new Calls({ rawDir: raw, offline: false, budget: 100, dollars: 0, gapMs: { overpass: 0, google: 0, commons: 0 } });
      expect(calls.month.photo).toBe(1000);
      const got = await calls.get('google/photos/x-0.json', 'google', 'photo', async () => new Response('{}'));
      expect(got).toBeNull();
      expect(calls.stopped).toMatch(/month/);
      expect(skuDollars('details', 1500)).toBe(10);
      expect(skuDollars('nearby', 5000)).toBe(0);
    } finally {
      rmSync(d3, { recursive: true, force: true });
    }
  });

  it('reads the size of the photos it is given', () => {
    expect(imageSize(png(64, 48))).toEqual({ width: 64, height: 48 });
    expect(imageSize(Buffer.from('<html>'))).toBeNull();
  });
});
