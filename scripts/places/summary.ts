/**
 * The owner's summary of the places store (docs/places-store.md): how many places,
 * what we know of them, by kind, and what the import cost. Written by
 * `npm run fetch-places -- --summary docs/places-store.md` (or `--offline --summary …`).
 */
import type { PlaceRecord } from '../../src/world/placeRecord';
import { readStore } from './store';

const pct = (n: number, of: number): string => (of ? `${Math.round((n / of) * 100)}%` : '–');
const tbl = (head: string[], rows: (string | number)[][]): string =>
  [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.map((c) => String(c).replace(/\|/g, '/')).join(' | ')} |`)].join('\n');

function count<T>(items: T[], key: (t: T) => string | string[] | null | undefined): [string, number][] {
  const m = new Map<string, number>();
  for (const it of items) {
    const k = key(it);
    for (const v of Array.isArray(k) ? k : k ? [k] : []) m.set(v, (m.get(v) ?? 0) + 1);
  }
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function summary(db: string): string {
  const { records, review, meta } = readStore(db);
  const all = records.length;
  const places = records.filter((r) => r.kind !== 'block' && r.kind !== 'building');
  const n = places.length;
  const has = (f: (r: PlaceRecord) => unknown): number => places.filter((r) => !!f(r)).length;
  const fields: [string, (r: PlaceRecord) => unknown][] = [
    ['Bulgarian name read from the Latin', (r) => r.name !== r.nameOriginal],
    ['hours (a weekly table)', (r) => r.hours],
    ['phone', (r) => r.phone],
    ['website', (r) => r.website],
    ['e-mail', (r) => r.email],
    ['photo', (r) => r.photos.length],
    ["the chain's logo", (r) => r.logo],
    ['Google rating', (r) => r.rating],
    ['price level', (r) => r.price !== null],
    ['brand', (r) => r.brand],
    ['cuisine', (r) => r.cuisine.length],
    ['address (street and number)', (r) => r.street || r.address],
    ['wheelchair', (r) => r.tags.wheelchair],
    ['takeaway / delivery', (r) => r.tags.takeaway || r.tags.delivery],
    ['outdoor seating', (r) => r.tags.outdoor_seating],
    ['payment by card', (r) => Object.keys(r.tags).some((k) => k.startsWith('payment:'))],
    ['closed, says Google', (r) => r.closed],
  ];
  const bySource = count(places, (r) => r.sources.join(' + '));
  const kinds = count(places, (r) => r.kind);
  const word = new Map(places.map((r) => [r.kind, r.kindWord]));
  const kindRows = kinds.map(([k, c]) => {
    const of = places.filter((r) => r.kind === k);
    return [k, word.get(k) ?? '', c, of.filter((r) => r.hours).length, of.filter((r) => r.phone).length, of.filter((r) => r.photos.length).length];
  });
  const calls = (meta.calls ?? {}) as Record<string, number>;
  const month = (meta.googleMonth ?? {}) as Record<string, number>;
  return `# The places store: what we know

Generated from the store (\`places.sqlite\`, built ${String(meta.built ?? '').slice(0, 16).replace('T', ' ')} UTC by
\`npm run fetch-places\`, scripts/places/) for the area *${String(meta.area ?? '')}*. Served by our server at
\`/api/places/...\` and \`/photos/...\`. The earlier summary of the baked game map alone is
\`docs/places-inventory.md\`.

**${all} records**: ${n} places, ${records.length - n} blocks and named buildings.

## 1. Where they come from

${tbl(['sources', 'places'], bySource)}

${review.length} pairs OSM ↔ Google were unsure and are left out of the matching (the review list,
\`places/review.json\` beside the store).

## 2. What we know of the ${n} places

${tbl(['field', 'places', 'share'], fields.map(([name, f]) => [name, has(f), pct(has(f), n)]))}

## 3. Kinds (${kinds.length})

${tbl(['kind', 'word', 'places', 'hours', 'phone', 'photo'], kindRows)}

## 4. Brands, operators, cuisines

- **Brands:** ${count(places, (r) => r.brand).slice(0, 60).map(([k, c]) => `${k} (${c})`).join(', ')}
- **Operators:** ${count(places, (r) => r.operator).slice(0, 40).map(([k, c]) => `${k} (${c})`).join(', ')}
- **Cuisines:** ${count(places, (r) => r.cuisine).map(([k, c]) => `${k} (${c})`).join(', ')}

## 5. What the last run did

Calls: ${Object.entries(calls).map(([k, v]) => `${k} ${v}`).join(', ') || 'none (everything came from raw/)'}.
Google this month: ${Object.entries(month).map(([k, v]) => `${k} ${v}`).join(', ')}; about **$${String(meta.monthDollars ?? 0)}** above
Google's free monthly calls${meta.stopped ? ` (the run stopped: ${String(meta.stopped)}; the next run goes on from there)` : ''}.
`;
}
