#!/usr/bin/env node
// What a player who photographs a monument is told of it (the card): the beginning of its
// article on the Bulgarian Wikipedia, baked once into src/data/sightFacts.json; what was found
// for each monument, and how: docs/sight-facts.md.
//
// The article is, in this order: the monument's own (OSM `wikipedia`, or its `wikidata` item's
// Bulgarian page), the person or event it is for (`subject:wikipedia`, `subject:wikidata`, or
// what its item says it commemorates, is about or is named after), or, for a monument OSM links
// to nothing, a page of the monument's own name, if that page is about a person. One with no
// article keeps its inscription, if it has one, and what OSM and its Wikidata item say of it
// (`about`): when it was put up, how tall, of what, by whom, a Bulgarian description, what it
// is for; the card puts that in words (`TEXT.sights.about`).
//
//   node scripts/fetch-sight-facts.mjs            asks Wikidata and Wikipedia what is not kept yet
//   node scripts/fetch-sight-facts.mjs --offline  no network: from the kept answers only
//
// Run it after scripts/fetch-sights.mjs: it reads src/data/sights.json and the tags Overpass
// gave (scripts/.cache/overpass/sights.json). Every answer is kept in scripts/.cache/wiki/ and
// never asked again; a run asks at most `BUDGET` times, one at a time.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SIGHTS = resolve(HERE, '../src/data/sights.json');
const RAW = resolve(HERE, '.cache/overpass/sights.json');
const CACHE = resolve(HERE, '.cache/wiki');
const OUT = resolve(HERE, '../src/data/sightFacts.json');
const DOC = resolve(HERE, '../docs/sight-facts.md');
const OFFLINE = process.argv.includes('--offline');
/** The most questions a run asks (the rest stay for the next run). */
const BUDGET = 400;
/** Between two questions (ms): never in a hurry. */
const GAP = 250;
/** A card's text: at most so many sentences, and characters. */
const SENTENCES = 3;
const MOST = 430;
/** Wikidata: a human. */
const HUMAN = 'Q5';
/** What a monument's item says it is for: commemorates, main subject, named after. */
const FOR = ['P547', 'P921', 'P138'];

let asked = 0;
let left = false;

/** One answer: the kept one, else asked once and kept (null: past the budget, or offline). */
async function answer(url) {
  const file = resolve(CACHE, `${createHash('sha1').update(url).digest('hex')}.json`);
  if (existsSync(file)) return JSON.parse(await readFile(file, 'utf8'));
  if (OFFLINE || asked >= BUDGET) {
    left = true;
    return null;
  }
  asked++;
  await new Promise((r) => setTimeout(r, GAP));
  const res = await fetch(url, { headers: { 'User-Agent': 'sights-bake-script/1.0', 'Api-User-Agent': 'sights-bake-script/1.0' } });
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  const data = await res.json();
  await mkdir(CACHE, { recursive: true });
  await writeFile(file, JSON.stringify(data));
  return data;
}

const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
const qids = (v) => (v ? String(v).split(/[;,\s]+/).filter((q) => /^Q\d+$/.test(q)) : []);
/** A `bg:Title` tag's title ('' when it is another language's). */
const bgTitle = (v) => {
  const m = /^bg:(.+)$/.exec(String(v ?? '').trim());
  return m ? m[1].trim() : '';
};

/** A Wikidata time as OSM writes a date (`2012`, `2012-10`, `2012-10-16`), to its precision; '' none. */
function wikiDate(v) {
  const m = /^\+(\d{4})-(\d\d)-(\d\d)/.exec(v?.time ?? '');
  if (!m) return '';
  return v.precision >= 11 ? `${m[1]}-${m[2]}-${m[3]}` : v.precision === 10 ? `${m[1]}-${m[2]}` : v.precision === 9 ? m[1] : '';
}
/** A Wikidata quantity in metres (0: none, or another unit). */
function wikiMetres(v) {
  return v && /Q11573$/.test(v.unit ?? '') ? Number(v.amount) || 0 : 0;
}

/** Wikidata items by id: their Bulgarian page, what they are (P31), what they are for. */
async function items(ids) {
  const out = new Map();
  for (const part of chunks([...new Set(ids)].sort(), 50)) {
    const data = await answer(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=sitelinks%7Cclaims&sitefilter=bgwiki&ids=${part.join('%7C')}`);
    for (const [id, e] of Object.entries(data?.entities ?? {})) {
      const claim = (p) => (e.claims?.[p] ?? []).map((c) => c.mainsnak?.datavalue?.value?.id).filter(Boolean);
      const value = (p) => e.claims?.[p]?.[0]?.mainsnak?.datavalue?.value;
      out.set(id, { bg: e.sitelinks?.bgwiki?.title ?? '', is: claim('P31'), for: FOR.flatMap(claim), opened: wikiDate(value('P571')), height: wikiMetres(value('P2048')) });
    }
  }
  return out;
}

/** Bulgarian pages by the title asked: the page it led to, its item, whether it is a disambiguation, its intro. */
async function pages(titles) {
  const out = new Map();
  for (const part of chunks([...new Set(titles)].sort(), 20)) {
    const q = part.map((t) => encodeURIComponent(t)).join('%7C');
    const data = await answer(`https://bg.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&prop=extracts%7Cpageprops%7Cdescription&exintro=1&explaintext=1&exsentences=${SENTENCES + 2}&exlimit=20&redirects=1&titles=${q}`);
    if (!data) continue;
    const to = new Map();
    for (const n of data.query?.normalized ?? []) to.set(n.from, n.to);
    for (const r of data.query?.redirects ?? []) to.set(r.from, r.to);
    const byTitle = new Map((data.query?.pages ?? []).map((p) => [p.title, p]));
    for (const t of part) {
      let at = t;
      for (let i = 0; i < 3 && to.has(at); i++) at = to.get(at);
      const p = byTitle.get(at);
      if (!p || p.missing || !p.extract) continue;
      out.set(t, { title: p.title, item: p.pageprops?.wikibase_item ?? '', ambiguous: p.pageprops && 'disambiguation' in p.pageprops, text: p.extract });
    }
  }
  return out;
}

/** The stress marks the Bulgarian Wikipedia puts on names (Алѐко Ива̀ницов): gone; the word „ѝ“ stays. */
function unstressed(s) {
  return s
    .normalize('NFC')
    .replace(/[̀́]/g, '')
    .replace(/(?<=\p{L})ѐ|ѐ(?=\p{L})/gu, 'е')
    .replace(/(?<=\p{L})ѝ|ѝ(?=\p{L})/gu, 'и');
}

/** A ')' with no '(' before it (left by an edit of the article): gone. */
function balanced(s) {
  let open = 0,
    out = '';
  for (const ch of s) {
    if (ch === '(') open++;
    else if (ch === ')') {
      if (!open) continue;
      open--;
    }
    out += ch;
  }
  return out;
}

/** The first sentences of an intro, short enough for a card. */
function shortText(intro) {
  const flat = balanced(unstressed(intro))
    // a name as another language writes it (на руски: …), in letters the card's font may not have
    .replace(/\s*\((?:[^()]*?;\s*)?на [а-я]+(?: език)?:[^()]*\)/gu, '')
    .replace(/\s*\([^()]*[^\p{Script=Cyrillic}\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}][^()]*\)/gu, '')
    .replace(/\s*\(\s*[,;–-]?\s*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  // a sentence ends at . ! ? before a capital, not after a short abbreviation (г., св., ген.)
  const parts = flat.split(/(?<=[.!?])\s+(?=[А-ЯA-Z„"«])/u);
  const sentences = [];
  for (const part of parts) {
    const last = sentences.at(-1);
    if (last && /(?:^|\s)[а-яa-z]{1,4}\.$/u.test(last)) sentences[sentences.length - 1] = `${last} ${part}`;
    else sentences.push(part);
  }
  let text = '';
  for (const s of sentences.slice(0, SENTENCES)) {
    if (text && text.length + 1 + s.length > MOST) break;
    text = text ? `${text} ${s}` : s;
  }
  return text.length > MOST ? `${text.slice(0, MOST - 1).replace(/\s+\S*$/, '')}…` : text;
}

/** A monument's name as a page might be called (`Паметник на Алеко` → `Алеко`, no quotes). */
const asTitle = (name) =>
  name
    .replace(/^[„"«]|[“"»]$/g, '')
    .replace(/^(паметник|бюст|паметна плоча|мемориал)\s+(на\s+)?/i, '')
    .trim();
/** The same without a rank or title before it (`Ген. Владимир Стойчев`, `Екзарх Антим I`): '' when there is none. */
const unranked = (title) => {
  const m = /^(?:ген\.|генерал|акад\.|академик|проф\.|професор|д-р\.?|доц\.|екзарх|патриарх|митрополит|цар|княз|св\.|свети)\s+(.+)$/iu.exec(title);
  return m ? m[1].trim() : '';
};

const sights = JSON.parse(readFileSync(SIGHTS, 'utf8')).sights.filter((s) => s.kind === 'monument');
const raw = JSON.parse(readFileSync(RAW, 'utf8')).elements;
const tagsOf = new Map(raw.map((e) => [`${e.type[0]}${e.id}`, e.tags ?? {}]));

// what OSM links each monument to
const links = sights.map((s) => {
  const t = tagsOf.get(s.id) ?? {};
  return { s, t, own: bgTitle(t.wikipedia), ownItems: qids(t.wikidata), subject: bgTitle(t['subject:wikipedia']), subjectItems: qids(t['subject:wikidata']) };
});
// their items, then what those are for
const known = await items(links.flatMap((l) => [...l.ownItems, ...l.subjectItems]));
const forIds = links.flatMap((l) => l.ownItems.flatMap((q) => (known.get(q)?.bg ? [] : (known.get(q)?.for ?? []))));
for (const [id, it] of await items(forIds.filter((q) => !known.has(q)))) known.set(id, it);

// each monument's titles to try, best first, and how each was found
for (const l of links) {
  const tries = [];
  const add = (title, how) => title && !tries.some((t) => t.title === title) && tries.push({ title, how });
  add(l.own, 'its own article');
  for (const q of l.ownItems) add(known.get(q)?.bg, 'its own article (Wikidata)');
  add(l.subject, 'what it is for');
  for (const q of l.subjectItems) add(known.get(q)?.bg, 'what it is for (Wikidata)');
  for (const q of l.ownItems) for (const f of known.get(q)?.for ?? []) add(known.get(f)?.bg, 'what its item says it is for');
  if (!tries.length) {
    add(asTitle(l.s.name), 'by its name (a person)');
    add(unranked(asTitle(l.s.name)), 'by its name (a person)');
  }
  l.tries = tries;
}
const found = await pages(links.flatMap((l) => l.tries.map((t) => t.title)));
// a page found by a name only counts if it is about a person
const byName = links.flatMap((l) => l.tries.filter((t) => t.how.startsWith('by its name')).map((t) => found.get(t.title)?.item)).filter(Boolean);
const people = await items(byName.filter((q) => !known.has(q)));
for (const [id, it] of people) known.set(id, it);

/** A date OSM writes (`1975`, `2012-10`, `2012-10-16`), or ''. */
const osmDate = (v) => (/^\d{4}(?:-\d\d){0,2}$/.test(String(v ?? '').trim()) ? String(v).trim() : '');
/** Words in Bulgarian (some Cyrillic, no Latin word): a description or a name the card may show as it is. */
const bulgarian = (v) => {
  const t = typeof v === 'string' ? unstressed(v).replace(/\s+/g, ' ').trim() : '';
  return /\p{Script=Cyrillic}/u.test(t) && !/[A-Za-z]{3}/.test(t) ? t.slice(0, MOST) : '';
};
/** What OSM and the monument's own Wikidata item say of it, for a card with no article; null: nothing. */
function aboutOf(l) {
  const t = l.t;
  const item = l.ownItems.map((q) => known.get(q)).find(Boolean);
  const height = Number.parseFloat(t.height) || item?.height || 0;
  const about = {
    opened: osmDate(t.start_date) || item?.opened || '',
    height: height > 0 && height < 200 ? Math.round(height * 10) / 10 : 0,
    material: String(t.material ?? '').split(';')[0].trim().toLowerCase(),
    artist: bulgarian(t.artist_name ?? t.author ?? t.artist ?? t.architect),
    note: bulgarian(t.description),
    subject: bulgarian(t.subject ?? t['memorial:subject']),
  };
  const kept = Object.fromEntries(Object.entries(about).filter(([, v]) => v));
  return Object.keys(kept).length ? kept : null;
}

const facts = {};
const rows = [];
for (const l of links) {
  let got = null;
  for (const t of l.tries) {
    const p = found.get(t.title);
    if (!p || p.ambiguous) continue;
    if (t.how.startsWith('by its name') && !known.get(p.item)?.is.includes(HUMAN)) continue;
    const text = shortText(p.text);
    if (text.length < 40) continue;
    got = { text, from: p.title, how: t.how };
    break;
  }
  const inscription = typeof l.t.inscription === 'string' ? unstressed(l.t.inscription).replace(/\s+/g, ' ').trim().slice(0, MOST) : '';
  const about = got ? null : aboutOf(l);
  if (got) facts[l.s.id] = { text: got.text, from: got.from };
  else if (inscription || about) facts[l.s.id] = { ...(inscription ? { inscription } : {}), ...(about ? { about } : {}) };
  const what = [inscription ? 'its inscription' : '', about ? `what is mapped (${Object.keys(about).join(', ')})` : ''].filter(Boolean).join(' and ');
  rows.push({ name: l.s.name, id: l.s.id, from: got?.from ?? '', how: got?.how ?? (what || 'nothing'), tried: l.tries.map((t) => t.title) });
}

const sorted = Object.fromEntries(Object.entries(facts).sort(([a], [b]) => (a < b ? -1 : 1)));
await writeFile(OUT, `${JSON.stringify(sorted, null, 1)}\n`);
rows.sort((a, b) => a.name.localeCompare(b.name, 'bg') || (a.id < b.id ? -1 : 1));
const count = (how) => rows.filter((r) => (how === 'what is mapped' ? r.how.includes(how) : r.how.startsWith(how))).length;
const esc = (s) => s.replace(/\|/g, '\\|');
const doc = `# What a photographed monument tells

Baked by \`node scripts/fetch-sight-facts.mjs\` into \`src/data/sightFacts.json\`: the beginning of each
monument's article on the Bulgarian Wikipedia, shown on the card a player gets when they photograph it
(\`game/Sightseeing.ts\`). Generated: do not edit by hand.

${rows.length} monuments: ${count('its own')} by their own article, ${count('what it')} by what they are for,
${count('by its name')} by their name (a person), ${count('its inscription')} by their inscription,
${count('what is mapped')} by what OSM and Wikidata say of them (when, how tall, of what, by whom),
${count('nothing')} with nothing to tell but their name and kind.

| Monument | OSM | Article | Found |
| --- | --- | --- | --- |
${rows.map((r) => `| ${esc(r.name)} | ${r.id} | ${esc(r.from) || (r.tried.length ? `(tried: ${esc(r.tried.join(', '))})` : '')} | ${r.how} |`).join('\n')}
`;
await writeFile(DOC, doc);
console.log(`${Object.keys(facts).length} of ${rows.length} monuments have something to tell (${count('its own')} own article, ${count('what it')} what for, ${count('by its name')} by name, ${count('its inscription')} inscription, ${count('what is mapped')} what is mapped); ${asked} questions asked${left ? ', some left for the next run' : ''}.`);
