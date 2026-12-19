import { PLAYERS } from '../data/net';

/** What a name is known by, on the server and in a browser: the same player however it is written in capitals. */
export function nameKey(name: string): string {
  return name.normalize('NFC').toLocaleLowerCase('bg');
}

/** A password as a player has one: `PLAYERS.password` small Latin letters, a–z. */
export function isPassword(raw: unknown): raw is string {
  const { min, max } = PLAYERS.password;
  return typeof raw === 'string' && raw.length >= min && raw.length <= max && /^[a-z]+$/.test(raw);
}

/**
 * What is typed into a password field, as the password: capitals made small, anything but
 * a–z left out. `dropped`: something that was no Latin letter was left out (a Cyrillic
 * keyboard, a digit), so the player can be told.
 */
export function typedPassword(raw: string): { password: string; dropped: boolean } {
  const small = raw.toLowerCase();
  const password = small.replace(/[^a-z]/g, '').slice(0, PLAYERS.password.max);
  return { password, dropped: password.length < Math.min(small.length, PLAYERS.password.max) };
}

/** A name as small Latin letters only, a Cyrillic one as it would be typed for a password (`PLAYERS.latin`). */
function latinOf(name: string): string {
  const latin: Record<string, string> = PLAYERS.latin;
  return [...nameKey(name)].map((ch) => latin[ch] ?? ch).join('').replace(/[^a-z]/g, '');
}

/** The rows of keyboards and the alphabet: a run along one is the first thing anyone tries. */
const RUNS = ['abcdefghijklmnopqrstuvwxyz', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'qwertzuiop', 'yxcvbnm', 'qazwsxedcrfvtgbyhnujmikolp'];

/**
 * A password anyone would try first, never given to a new name: one letter or a short run
 * of them over and over (aaaaaa, ababab, abcabc), a run of the alphabet or of a keyboard's
 * row either way (abcdef, qwerty, lkjhgf), the name itself (in Latin letters too), or one of
 * `PLAYERS.common`.
 */
export function weakPassword(password: string, name = ''): boolean {
  for (let unit = 1; unit <= 3; unit++) {
    if (password.length % unit) continue;
    if (password === password.slice(0, unit).repeat(password.length / unit)) return true;
  }
  for (const run of RUNS) if (run.includes(password) || [...run].reverse().join('').includes(password)) return true;
  const own = latinOf(name);
  if (own && (own.includes(password) || (own.length >= 4 && password.includes(own)))) return true;
  // a common one, a little of one, or one with a letter or two after it
  return PLAYERS.common.some((c) => c.startsWith(password) || (password.startsWith(c) && password.length <= c.length + 2));
}
