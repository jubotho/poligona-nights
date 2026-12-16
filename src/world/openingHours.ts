/**
 * A place's opening hours as a weekly table: for each day, Monday first, the minutes
 * from that day's midnight when it opens and closes. A close past 1440 runs into the
 * next morning (a bar open 20:00-02:00 is [1200, 1560] on its day). So "is it open at
 * 23:40 on a Sunday" is one lookup (`isOpenAt`), for the game clock as for a real one.
 *
 * Read from OSM's `opening_hours` (the common forms: `24/7`, `Mo-Fr 09:00-20:00;
 * Sa 10:00-14:00`, `off`, several spans a day, past midnight) and from Google's
 * `regularOpeningHours.periods`. What cannot be read whole gives null, never a guess.
 */

export type WeekHours = [number, number][][];

const DAYS = ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'];
const DAY_MIN = 1440;

/** Is the place open on `day` (0 = Monday) at `minute` past midnight? */
export function isOpenAt(hours: WeekHours, day: number, minute: number): boolean {
  const d = ((day % 7) + 7) % 7;
  if (hours[d].some(([a, b]) => minute >= a && minute < b)) return true;
  const prev = hours[(d + 6) % 7];
  return prev.some(([, b]) => b > DAY_MIN && minute + DAY_MIN < b);
}

const empty = (): WeekHours => DAYS.map(() => []);

function minutes(t: string): number | null {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(t);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h > 24 || min > 59 ? null : h * 60 + min;
}

/** `Mo-Fr,Su` → the days it names, or null. */
function days(sel: string): number[] | null {
  const out = new Set<number>();
  for (const part of sel.split(',')) {
    const m = /^([a-z]{2})(?:-([a-z]{2}))?$/.exec(part.trim());
    if (!m) return null;
    const a = DAYS.indexOf(m[1]);
    const b = m[2] ? DAYS.indexOf(m[2]) : a;
    if (a < 0 || b < 0) return null;
    for (let d = a; ; d = (d + 1) % 7) {
      out.add(d);
      if (d === b) break;
    }
  }
  return [...out];
}

/** `09:00-13:00,14:00-18:00` → spans, or null. */
function spans(sel: string): [number, number][] | null {
  const out: [number, number][] = [];
  for (const part of sel.split(',')) {
    const m = /^(\d{1,2}[:.]\d{2})\s*-\s*(\d{1,2}[:.]\d{2})(\+)?$/.exec(part.trim());
    if (!m) return null;
    const a = minutes(m[1]);
    let b = minutes(m[2]);
    if (a === null || b === null) return null;
    if (b <= a) b += DAY_MIN;
    out.push([a, b]);
  }
  return out;
}

/** OSM's `opening_hours`, or null when it says something we do not read whole. */
export function parseOsmHours(text: string | undefined | null): WeekHours | null {
  if (!text) return null;
  const src = text.trim().toLowerCase().replace(/\s+/g, ' ');
  if (src === '24/7' || src === 'mo-su 00:00-24:00') return DAYS.map(() => [[0, DAY_MIN]]);
  const week = empty();
  // rules split by ';' (and by ', ' before a day, a common slip)
  const rules = src.split(/\s*(?:;|\|\||,\s(?=(?:mo|tu|we|th|fr|sa|su|ph)\b))\s*/).filter(Boolean);
  let any = false;
  for (const raw of rules) {
    if (/^(ph|sh)\b/.test(raw)) continue; // public and school holidays: not in a weekly table
    const rule = raw.replace(/,\s*ph\b|\bph\s*,/g, '');
    const m = /^((?:(?:mo|tu|we|th|fr|sa|su)(?:-(?:mo|tu|we|th|fr|sa|su))?,?)+)?\s*(.*)$/.exec(rule);
    if (!m) return null;
    const ds = m[1] ? days(m[1].replace(/,$/, '')) : DAYS.map((_, i) => i);
    if (!ds) return null;
    const what = m[2].trim().replace(/^"[^"]*"$/, '');
    let sp: [number, number][];
    if (what === 'off' || what === 'closed') sp = [];
    else if (what === '24/7' || what === '00:00-24:00') sp = [[0, DAY_MIN]];
    else {
      const s = spans(what.replace(/\s*"[^"]*"\s*$/, ''));
      if (!s) return null;
      sp = s;
    }
    for (const d of ds) week[d] = sp.map((x) => [x[0], x[1]]);
    any = true;
  }
  return any ? week : null;
}

/** Google's `regularOpeningHours`: periods with a day 0 = Sunday. */
export interface GooglePeriod {
  open: { day: number; hour: number; minute: number };
  close?: { day: number; hour: number; minute: number };
}

export function fromGooglePeriods(periods: GooglePeriod[] | undefined | null): WeekHours | null {
  if (!periods?.length) return null;
  // one period that opens on Sunday at midnight and never closes: always open
  if (periods.length === 1 && !periods[0].close) return DAYS.map(() => [[0, DAY_MIN]]);
  const week = empty();
  for (const p of periods) {
    if (!p.close) return null;
    const d = (p.open.day + 6) % 7;
    const a = p.open.hour * 60 + p.open.minute;
    const spill = (p.close.day - p.open.day + 7) % 7;
    let b = spill * DAY_MIN + p.close.hour * 60 + p.close.minute;
    if (b <= a) b += 7 * DAY_MIN;
    week[d].push([a, Math.min(b, a + DAY_MIN * 2)]);
  }
  for (const d of week) d.sort((x, y) => x[0] - y[0]);
  return week;
}

/** The table back as OSM writes it (for people reading the store). */
export function formatHours(h: WeekHours): string {
  const fmt = (m: number): string => `${String(Math.floor(m / 60) % 25).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const said = h.map((d) => (d.length ? d.map(([a, b]) => `${fmt(a)}-${fmt(b > DAY_MIN ? b - DAY_MIN : b)}`).join(',') : 'off'));
  if (said.every((s) => s === '00:00-24:00')) return '24/7';
  const out: string[] = [];
  for (let i = 0; i < 7; ) {
    let j = i;
    while (j + 1 < 7 && said[j + 1] === said[i]) j++;
    const name = (k: number): string => DAYS[k][0].toUpperCase() + DAYS[k][1];
    out.push(`${i === j ? name(i) : `${name(i)}-${name(j)}`} ${said[i]}`);
    i = j + 1;
  }
  return out.join('; ');
}
