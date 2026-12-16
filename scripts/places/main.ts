/**
 * The places import (`npm run fetch-places`): every real place of the played area, from
 * OSM, Google Places and Wikimedia Commons, into one SQLite store. Runs on our server
 * (Google's key works only from there); every answer is kept in raw/ and never asked
 * again, so a run that stops resumes, and `--offline` rebuilds the store from raw/.
 *
 *   node dist-server/places/main.js [--data DIR] [--offline] [--budget N] [--dollars D]
 *     [--refresh] [--no-google] [--upload] [--summary FILE]
 *
 * --data      where places/places.sqlite, places/raw/ and photos/ are (server/.cache here,
 *             /var/lib/poligona on the server)
 * --budget    calls this run may make, all sources (PLACES_IMPORT.defaultBudget)
 * --dollars   what this month's Google calls may cost above the free ones (monthDollars)
 * --refresh   ask again what is older than PLACES_IMPORT.refreshMonths (OSM, details)
 * --upload    put the photos and raw/ in S3 (`imageryBucket` of server/deploy/sites.json)
 * --summary   also write the owner's summary of the store (docs/places-store.md)
 */
import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync, writeFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import SITES from '../../server/deploy/sites.json';
import MAP_AREA from '../../src/data/mapArea.json';
import { PLACES_IMPORT } from '../../src/data/places';
import type { PlacePhoto } from '../../src/world/placeRecord';
import { buildRecords, googleKind, lacksDetails } from './build';
import { Calls, type Source } from './calls';
import { Commons, commonsFileOf } from './commons';
import { Google, type GoogleDetails, type GooglePlace } from './google';
import { matchPlaces, metres, osmGroup } from './match';
import { fetchOsm, osmPlaces, type OsmPlace } from './osm';
import { photoName, resizePhoto } from './photos';
import { writeStore } from './store';
import { summary } from './summary';

export interface ImportOptions {
  data: string;
  offline: boolean;
  budget: number;
  dollars: number;
  refresh: boolean;
  google: boolean;
  fetch?: typeof fetch;
  log?: (s: string) => void;
  /** Pauses between calls (PLACES_IMPORT.gapMs; none in tests). */
  gapMs?: Record<Source, number>;
}

export interface ImportResult {
  places: number;
  calls: Record<string, number>;
  kept: Record<string, number>;
  monthDollars: number;
  stopped: string | null;
  db: string;
}

/** Kinds worth a Text Search when Google's grid did not match them (not stops, blocks, lockers). */
const FIND_SKIP = new Set(['transport', 'post', 'area', 'other']);

export async function runImport(opt: ImportOptions): Promise<ImportResult> {
  const log = opt.log ?? ((s: string) => console.log(s));
  const raw = join(opt.data, 'places', 'raw');
  const photosDir = join(opt.data, 'photos');
  await mkdir(raw, { recursive: true });
  const refreshDays = opt.refresh ? PLACES_IMPORT.refreshMonths * 30 : undefined;
  const calls = new Calls({ rawDir: raw, offline: opt.offline, budget: opt.budget, dollars: opt.dollars, gapMs: opt.gapMs ?? PLACES_IMPORT.gapMs, fetch: opt.fetch });
  const bbox = MAP_AREA.bbox;

  const inside = (p: { lat: number; lon: number }): boolean => p.lat >= bbox.south && p.lat <= bbox.north && p.lon >= bbox.west && p.lon <= bbox.east;

  // 1. OSM
  const osm = osmPlaces(await fetchOsm(calls, bbox, refreshDays));
  log(`OSM: ${osm.length} places`);

  // 2. Google: the grid, then a Text Search for each OSM place it did not match
  const google = new Map<string, GooglePlace>();
  const g = new Google(calls);
  if (opt.google) {
    for (const p of await g.grid(bbox)) google.set(p.id, p);
    log(`Google grid: ${google.size} places`);
    let m = matchPlaces(osm, [...google.values()]);
    const inReview = new Set(m.review.map((r) => r.osm));
    for (const o of osm) {
      const group = osmGroup(o.kind, o.kindKey);
      const name = o.tags.name ?? o.tags.brand;
      if (!group || FIND_SKIP.has(group) || !name || m.pairs.has(o.id) || inReview.has(o.id) || !inside(o)) continue;
      for (const p of await g.find(o.id, name, o.lat, o.lon)) if (!google.has(p.id)) google.set(p.id, p);
    }
    m = matchPlaces(osm, [...google.values()]);
    log(`Google: ${google.size} places, ${m.pairs.size} matched to OSM, ${m.review.length} to review`);
  }
  const matches = matchPlaces(osm, [...google.values()]);
  const byOsm = new Map(osm.map((o) => [o.id, o]));
  const googleOf = new Map<string, OsmPlace | null>(); // Google id → its OSM place (null: Google's own)
  for (const [o, gid] of matches.pairs) googleOf.set(gid, byOsm.get(o)!);
  const reviewed = new Set(matches.review.map((r) => r.google));
  // Google's own places, those that become records (not streets, not closed, in the area)
  for (const p of google.values()) {
    const at = { lat: p.location.latitude, lon: p.location.longitude };
    if (!googleOf.has(p.id) && !reviewed.has(p.id) && p.businessStatus !== 'CLOSED_PERMANENTLY' && p.displayName?.text && googleKind(p) && inside(at)) googleOf.set(p.id, null);
  }
  const recordId = (gid: string): string => {
    const o = googleOf.get(gid);
    return o ? o.id : `g${gid}`;
  };

  // Google's places in the order money is spent on them: those OSM has first, then
  // Google's own by how much a job can make of them (PLACES_IMPORT.googleOrder), nearest
  // the home district first
  const home = { lat: (MAP_AREA.home.south + MAP_AREA.home.north) / 2, lon: (MAP_AREA.home.west + MAP_AREA.home.east) / 2 };
  const rank = (gid: string): number => {
    const p = google.get(gid)!;
    const kind = googleKind(p) ?? 'place';
    const group = osmGroup(kind, 'google');
    const order = PLACES_IMPORT.googleOrder as readonly string[];
    const g = group && order.includes(group) ? order.indexOf(group) : order.length;
    return g * 100_000 + metres(home.lat, home.lon, p.location.latitude, p.location.longitude);
  };
  const theirs = [...googleOf.entries()].filter(([, o]) => !o).map(([gid]) => gid).sort((a, b) => rank(a) - rank(b));
  const ours = [...googleOf.entries()].filter(([, o]) => o).map(([gid]) => gid);

  // 3. details (hours, phone, website, rating) where OSM lacks one, for the places OSM has
  const details = new Map<string, GoogleDetails>();
  const detailsOf = async (gids: string[]): Promise<void> => {
    for (const gid of gids) {
      if (!lacksDetails(googleOf.get(gid) ?? null)) continue;
      const d = await g.details(gid, refreshDays);
      if (d) details.set(gid, d);
    }
  };
  if (opt.google) await detailsOf(ours);

  // 4. photos: Commons first where OSM names an image (free), else Google's first
  const photos = new Map<string, PlacePhoto[]>();
  const commons = new Commons(calls);
  const addPhoto = async (id: string, original: string, author: string, source: PlacePhoto['source']): Promise<void> => {
    const list = photos.get(id) ?? [];
    const n = list.length;
    const size = await resizePhoto(join(raw, original), photosDir, id, n);
    if (!size) return;
    const [small, large] = PLACES_IMPORT.photoWidths;
    list.push({ small: `/photos/${photoName(id, n, small)}`, large: `/photos/${photoName(id, n, large)}`, width: size.width, height: size.height, author, source });
    photos.set(id, list);
  };
  for (const o of osm) {
    let title = commonsFileOf(o.tags);
    if (!title && /^Q\d+$/.test(o.tags.wikidata ?? '')) title = await commons.wikidataImage(o.tags.wikidata);
    if (!title) continue;
    const p = await commons.photo(title);
    if (p) await addPhoto(o.id, p.file, p.author, 'commons');
  }
  if (opt.google) {
    for (const gid of [...ours, ...theirs]) {
      const id = recordId(gid);
      const place = google.get(gid)!;
      const want = PLACES_IMPORT.photosPerPlace - (photos.get(id)?.length ?? 0);
      for (const [n, ph] of (place.photos ?? []).slice(0, Math.max(0, want)).entries()) {
        const file = await g.photo(gid, n, ph);
        if (file) await addPhoto(id, file, ph.authorAttributions?.map((a) => a.displayName).filter(Boolean).join(', ') || 'Google', 'google');
      }
    }
    // 5. then the details of Google's own places, while the month's money lasts
    await detailsOf(theirs);
  }

  // 6. the store
  const records = buildRecords({ bbox, osm, google, matches, details, photos, updated: new Date().toISOString().slice(0, 10) });
  const db = join(opt.data, 'places', 'places.sqlite');
  const meta = {
    built: new Date().toISOString(),
    area: MAP_AREA.name,
    bbox,
    places: records.length,
    calls: calls.made,
    kept: calls.kept,
    googleMonth: calls.month,
    monthDollars: Math.round(calls.monthDollars() * 100) / 100,
    stopped: calls.stopped,
  };
  writeStore(db, records, matches.review, meta);
  writeFileSync(join(opt.data, 'places', 'review.json'), `${JSON.stringify(matches.review, null, 1)}\n`);
  log(`store: ${records.length} places in ${db}; calls ${JSON.stringify(calls.made)}, from raw/ ${JSON.stringify(calls.kept)}`);
  log(`Google this month: ${JSON.stringify(calls.month)}, about $${meta.monthDollars} above the free calls${calls.stopped ? `; stopped: ${calls.stopped}` : ''}`);
  return { places: records.length, calls: calls.made, kept: calls.kept, monthDollars: meta.monthDollars, stopped: calls.stopped, db };
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string): boolean => process.argv.includes(`--${name}`);

/** Puts the photos and raw/ (Google's originals with it) in the bucket's `photos/` and `places/raw/`. */
function upload(data: string): void {
  const bucket = `s3://${SITES.imageryBucket}`;
  const sync = (from: string, to: string): void => void execFileSync('aws', ['s3', 'sync', '--only-show-errors', from, `${bucket}/${to}`], { stdio: 'inherit' });
  sync(join(data, 'photos'), 'photos');
  sync(join(data, 'places'), 'places');
}

// run as a command (not imported by the tests); the release folder is reached through a link
const isMain = !!process.argv[1] && existsSync(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(resolve(process.argv[1]))).href;
if (isMain) {
  const data = arg('data') ?? fileURLToPath(new URL('../../server/.cache', import.meta.url));
  runImport({
    data,
    offline: flag('offline'),
    budget: Number(arg('budget') ?? PLACES_IMPORT.defaultBudget),
    dollars: Number(arg('dollars') ?? PLACES_IMPORT.monthDollars),
    refresh: flag('refresh'),
    google: !flag('no-google'),
  })
    .then((r) => {
      const out = arg('summary');
      if (out) writeFileSync(out, summary(r.db));
      if (flag('upload')) upload(data);
    })
    .catch((e: unknown) => {
      console.error(e);
      process.exit(1);
    });
}
