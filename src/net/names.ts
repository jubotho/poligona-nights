import { PLAYERS } from '../data/net';

/** What a name is known by, on the server and in a browser: the same player however it is written in capitals. */
export function nameKey(name: string): string {
  return name.normalize('NFC').toLocaleLowerCase('bg');
}

/** A PIN as a player has one: `PLAYERS.pinDigits` digits. */
export function isPin(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.length === PLAYERS.pinDigits && /^[0-9]+$/.test(raw);
}

/** A PIN anyone would try first (the same digit, a run up or down, a common one): never given to a new name. */
export function weakPin(pin: string): boolean {
  const d = [...pin].map(Number);
  const step = (k: number): boolean => d.every((x, i) => i === 0 || x === d[i - 1]! + k);
  return step(0) || step(1) || step(-1) || PLAYERS.common.includes(pin);
}
