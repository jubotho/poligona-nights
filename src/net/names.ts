import { PLAYERS } from '../data/net';
import { TEXT } from '../data/text';

/** What a name is known by, on the server and in a browser: the same player however it is written in capitals. */
export function nameKey(name: string): string {
  return name.normalize('NFC').toLocaleLowerCase('bg');
}

/**
 * A guest's name (`PLAYERS.guest`): `TEXT.net.guestPrefix` and digits, however written (spaced or not, in look-alike Latin letters). Only
 * the server gives one; НОВ ИГРАЧ never makes one, so nobody passes for a guest.
 */
export function isGuestName(name: string): boolean {
  const bare = nameKey(name).replace(/\s+/g, '');
  const prefix = nameKey(TEXT.net.guestPrefix);
  // Latin letters (or a nought) that look like Cyrillic ones are read as them: „Гoст“ is no other name over a head
  const alike: Record<string, string> = PLAYERS.lookAlike;
  const head = [...bare.slice(0, prefix.length)].map((ch) => alike[ch] ?? ch).join('');
  return head === prefix && /^[0-9]+$/.test(bare.slice(prefix.length));
}

/** A password as a player has one: `PLAYERS.password` small Latin letters and digits, a–z and 0–9. */
export function isPassword(raw: unknown): raw is string {
  const { min, max } = PLAYERS.password;
  return typeof raw === 'string' && raw.length >= min && raw.length <= max && /^[a-z0-9]+$/.test(raw);
}

/**
 * What is typed into a password field, as the password: capitals made small, anything but
 * a–z and 0–9 left out. `dropped`: something that was neither a Latin letter nor a digit was
 * left out (a Cyrillic keyboard, a space), so the player can be told.
 */
export function typedPassword(raw: string): { password: string; dropped: boolean } {
  const small = raw.toLowerCase();
  const password = small.replace(/[^a-z0-9]/g, '').slice(0, PLAYERS.password.max);
  return { password, dropped: password.length < Math.min(small.length, PLAYERS.password.max) };
}

/** A name as small Latin letters only, a Cyrillic one as it would be typed for a password (`PLAYERS.latin`). */
function latinOf(name: string): string {
  const latin: Record<string, string> = PLAYERS.latin;
  return [...nameKey(name)].map((ch) => latin[ch] ?? ch).join('').replace(/[^a-z]/g, '');
}

/** The rows of keyboards, the alphabet and the digits: a run along one is the first thing anyone tries. */
const RUNS = ['abcdefghijklmnopqrstuvwxyz', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'qwertzuiop', 'yxcvbnm', 'qazwsxedcrfvtgbyhnujmikolp', '01234567890'];

/** A password of digits alone: a date, a phone number, a PIN, so the first thing anyone tries. */
export function onlyDigits(password: string): boolean {
  return /^[0-9]+$/.test(password);
}

/**
 * Letters or digits anyone would try first: one or a short run of them over and over (aaaaaa,
 * ababab, 121212), a run of the alphabet, of the digits or of a keyboard's row either way
 * (abcdef, qwerty, lkjhgf, 123456), the name itself (in Latin letters too, or four letters
 * of it), or one of `PLAYERS.common` (five letters of one, or one with a letter or two after
 * it). A whole password is always long enough for each; a few letters before digits are
 * held to the name and the common ones only as far (pol8273 is no poligona).
 */
function easy(part: string, own: string): boolean {
  for (let unit = 1; unit <= 3 && unit < part.length; unit++) {
    if (part.length % unit) continue;
    if (part === part.slice(0, unit).repeat(part.length / unit)) return true;
  }
  for (const run of RUNS) if (run.includes(part) || [...run].reverse().join('').includes(part)) return true;
  if (own && ((own.includes(part) && (part.length >= 4 || part === own)) || (own.length >= 4 && part.includes(own)))) return true;
  return PLAYERS.common.some((c) => (part.length >= 5 && c.startsWith(part)) || (part.startsWith(c) && part.length <= c.length + 2));
}

/**
 * A password anyone would try first, never given to a new name: digits alone (`onlyDigits`),
 * one that is easy as a whole (`easy`), or easy letters with digits before or after them
 * (qwerty123, 2010sveto, password1), or one or two letters with easy digits (a12345).
 */
export function weakPassword(password: string, name = ''): boolean {
  if (onlyDigits(password)) return true;
  const own = latinOf(name);
  if (easy(password, own)) return true;
  const split = /^([a-z]+)([0-9]+)$/.exec(password) ?? /^([0-9]+)([a-z]+)$/.exec(password);
  if (!split) return false;
  const [letters, digits] = /[a-z]/.test(split[1]!) ? [split[1]!, split[2]!] : [split[2]!, split[1]!];
  return letters.length >= 3 ? easy(letters, own) : easy(digits, '');
}
