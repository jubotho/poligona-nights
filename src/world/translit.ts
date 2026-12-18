/**
 * A Bulgarian reading of a Latin name: the official Bulgarian transliteration run
 * backwards (`sht → щ`, `zh → ж`, `ts → ц`, `yu → ю`, `ia` at a word's end → `ия`, …),
 * with English habits on top (`c` before e/i → ц, `w` → у, `j` → дж). Names read
 * otherwise (brands) come from an override table (`BRAND_NAMES`, src/data/places.ts),
 * looked up for the whole name, then for runs of its words; a word neither knows is
 * looked up in `WORD_READINGS` (src/data/wordReadings.ts: English and other words of
 * Sofia's names, as Bulgarian writes them: "Tech" → Тех), and only then read letter by
 * letter. Cyrillic is kept as it is.
 */

import { BRAND_NAMES, READING } from '../data/places';
import { WORD_READINGS } from '../data/wordReadings';

const LATIN = /[A-Za-zÀ-žḀ-ỿ]/;
const CYRILLIC = /[\u0400-\u04ff]/;
const { rules: RULES, lookalike: LOOKALIKE, legalForms: LEGAL } = READING;
const VOWELS = 'aeiouy';

/** Letters with marks that Bulgarian writes as one letter of its own. */
const MARKED: Record<string, string> = { č: 'ch', ć: 'ch', ç: 'ch', š: 'sh', ş: 'sh', ž: 'zh', đ: 'dj', ł: 'l', ß: 'ss', ı: 'i', ğ: 'g' };

function plain(word: string): string {
  return [...word.toLowerCase()]
    .map((c) => MARKED[c] ?? c)
    .join('')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

/** One Latin word, letter by letter. */
export function transliterateWord(word: string): string {
  // doubled consonants are said once ("Billa" → Била)
  const w = plain(word).replace(/([bcdfghjklmnpqrstvwxz])\1/g, '$1');
  let out = '';
  for (let i = 0; i < w.length; ) {
    const c = w[i];
    if (c === "'" || c === '’') {
      i++;
      continue;
    }
    if (c === 'c' && !w.startsWith('ck', i) && !w.startsWith('ch', i)) {
      // English and French habit: c before e, i, y is с ("Celio" → Селио), else к
      const next = w[i + 1] ?? '';
      out += next && 'eiy'.includes(next) ? READING.softC : READING.hardC;
      i++;
      continue;
    }
    if (c === 'i' && w[i + 1] === 'a' && i + 2 === w.length) {
      out += READING.finalIa;
      i += 2;
      continue;
    }
    if (c === 'y' && !'auo'.includes(w[i + 1] ?? '_')) {
      // y: й after a vowel or at the start, и after a consonant
      const prev = w[i - 1];
      const next = w[i + 1] ?? '';
      out += prev === undefined ? (next && VOWELS.includes(next) ? READING.yGlide : READING.yVowel) : VOWELS.includes(prev) ? READING.yGlide : READING.yVowel;
      i++;
      continue;
    }
    const rule = RULES.find(([from]) => w.startsWith(from, i));
    if (rule) {
      out += rule[1];
      i += rule[0].length;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

function caseLike(source: string, word: string): string {
  const letters = source.replace(/[^A-Za-zÀ-ž]/g, '');
  if (letters.length > 1 && letters === letters.toUpperCase()) return word.toUpperCase();
  if (/^[A-ZÀ-Þ]/.test(source)) return word.charAt(0).toUpperCase() + word.slice(1);
  return word;
}

/** One Latin word: a brand's reading, a known word's (a capital on each of its words: "EasyCredit" → Изи Кредит), or letter by letter. */
function readWord(w: string, overrides: Record<string, string>): string {
  const key = w.toLowerCase();
  const brand = overrides[key];
  if (brand !== undefined) return caseLike(w, brand);
  const known = WORD_READINGS[key];
  if (known === undefined) return caseLike(w, transliterateWord(w));
  // initials said as words keep a capital each, not all ("SDI" → Ес Ди Ай)
  const said = known.includes(' ') ? known : caseLike(w, known);
  return /^[A-ZÀ-Þ]/.test(w) ? said.replace(/(^|\s)(\S)/g, (_, gap: string, c: string) => gap + c.toUpperCase()) : said;
}

const ROMAN = /^(?=[IVXLC])M{0,3}(C[MD]|D?C{0,3})(X[CL]|L?X{0,3})(I[XV]|V?I{0,3})$/;
/** A web address said as written ("toner.bg"). */
const DOMAIN = /\.(bg|com|net|org|eu|club|info|io)$/i;

/** True when the text has a Latin letter. */
export const hasLatin = (s: string): boolean => LATIN.test(s);
/** True when the text has a Cyrillic letter. */
export const hasCyrillic = (s: string): boolean => CYRILLIC.test(s);

/**
 * The name as a Bulgarian reads it. `overrides` maps lower-case Latin names (or runs of
 * their words) to their reading.
 */
export function toBulgarian(name: string, overrides: Record<string, string> = BRAND_NAMES): string {
  const text = name.trim();
  if (!hasLatin(text)) return text;
  const whole = overrides[text.toLowerCase()];
  // as the table says it, with a capital where the name has one ("Sport" → Спорт, "dm" → дм)
  if (whole) return /^[A-ZÀ-Þ]/.test(text) && whole[0] !== whole[0].toUpperCase() ? whole[0].toUpperCase() + whole.slice(1) : whole;
  // words (Latin letters, apostrophes, inner dots and hyphens) and what lies between them
  const mixed = hasCyrillic(text);
  const parts = text.split(/([A-Za-zÀ-žḀ-ỿ][A-Za-zÀ-žḀ-ỿ'’]*(?:[.-][A-Za-zÀ-žḀ-ỿ]+)*\.?)/);
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 0) {
      out.push(parts[i]);
      continue;
    }
    // the longest run of up to three words (with what joins them) that the table knows
    let done = false;
    for (let n = 3; n >= 1 && !done; n--) {
      if (i + 2 * (n - 1) >= parts.length) continue;
      const joins = parts.slice(i + 1, i + 2 * (n - 1)).filter((_, k) => k % 2 === 0);
      if (joins.some((j) => !/^[\s&-]*$/.test(j))) continue;
      const run = parts.slice(i, i + 2 * (n - 1) + 1).join('');
      const said = overrides[run.toLowerCase()] ?? overrides[run.toLowerCase().replace(/\.$/, '')];
      if (said !== undefined) {
        out.push(caseLike(run, said));
        i += 2 * (n - 1);
        done = true;
      }
    }
    if (!done) {
      const word = parts[i];
      if (DOMAIN.test(word) || (mixed && ROMAN.test(word))) {
        out.push(word);
        continue;
      }
      // a Latin look-alike typed into a Cyrillic word ("Oптика")
      const glued = CYRILLIC.test((parts[i - 1] ?? '').slice(-1)) || CYRILLIC.test((parts[i + 1] ?? '').charAt(0));
      if (glued && [...word].every((ch) => LOOKALIKE[ch])) {
        out.push([...word].map((ch) => LOOKALIKE[ch]).join(''));
        continue;
      }
      out.push(
        word
          .split(/([.-])/)
          .map((w) => (hasLatin(w) ? readWord(w, overrides) : w))
          .join(''),
      );
    }
  }
  return out.join('');
}

/** A name boiled down for comparing two sources: Bulgarian, lower case, no quotes or legal forms. */
export function normalName(name: string, overrides: Record<string, string> = BRAND_NAMES): string {
  return toBulgarian(name, overrides)
    .toLowerCase()
    .replace(/[„“”"'’«»`.,:;!?()[\]{}/\\|*+_–—-]/g, ' ')
    .split(' ')
    .filter((w) => !LEGAL.includes(w))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}
