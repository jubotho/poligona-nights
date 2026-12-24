import { isGuestName, nameKey } from '../../net/names';

/**
 * Who this browser knows: each name it was let in under, with the key the server gave this
 * device for it (with it the device comes in again without the password, which is never
 * kept), and the guest it plays as. The join form (`JoinForm.ts`) offers them as they are.
 */

/** The name of the last account let in: offered first. */
const NAME_KEY = 'poligona-nights-name';
/** The device's key for each name, by `nameKey`. */
const DEVICES_KEY = 'poligona-nights-devices';
/** Each of those names as the server writes it, the last let in last. */
const NAMES_KEY = 'poligona-nights-names';
/** The guest this browser plays as (the name the server gave it), its key with the others. */
const GUEST_KEY = 'poligona-nights-guest';
/** Where the PINs of before were kept, as typed: let go of. */
const OLD_PINS_KEY = 'poligona-nights-pins';

/** What the form gives: a new player (with a password), in under a name (with the password typed or this device's key for it), or a guest. */
export interface Asked {
  name: string;
  make: boolean;
  /** As a guest: `name` and `device` are this browser's guest's, or empty for a new guest. */
  guest?: boolean;
  password?: string;
  device?: string;
}

function read(key: string): string {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage blocked */
  }
}

/** A kept object of strings (empty when there is none, or it cannot be read). */
function strings(key: string): Record<string, string> {
  try {
    const raw = JSON.parse(read(key) || '{}') as unknown;
    if (!raw || typeof raw !== 'object') return {};
    return Object.fromEntries(Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1] !== ''));
  } catch {
    return {};
  }
}

function keep(name: string, device: string): void {
  try {
    localStorage.removeItem(OLD_PINS_KEY);
  } catch {
    /* storage blocked */
  }
  if (!device) return;
  const key = nameKey(name);
  write(DEVICES_KEY, JSON.stringify({ ...strings(DEVICES_KEY), [key]: device }));
  const { [key]: _, ...others } = strings(NAMES_KEY);
  write(NAMES_KEY, JSON.stringify({ ...others, [key]: name }));
}

/** The server let `name` in (as it writes the name) and gave this device `device` for it: offered first next time, with no password. */
export function rememberDevice(name: string, device: string): void {
  write(NAME_KEY, name);
  keep(name, device);
}

/** The server let this browser in as the guest `name` and gave it `device` for it. */
export function rememberGuest(name: string, device: string): void {
  write(GUEST_KEY, name);
  keep(name, device);
}

/** The server no longer knows this device for `name`: its password is asked next time. */
export function forgetDevice(name: string): void {
  const { [nameKey(name)]: _, ...others } = strings(DEVICES_KEY);
  write(DEVICES_KEY, JSON.stringify(others));
}

/** What this device is let in under `name` with, unasked (null: the password must be typed). */
export function remembered(name: string): Asked | null {
  const device = strings(DEVICES_KEY)[nameKey(name)];
  if (!device) return null;
  return nameKey(name) === nameKey(read(GUEST_KEY)) ? { name, make: false, guest: true, device } : { name, make: false, device };
}

/** Playing as a guest: back in as this browser's (`name` and `device` set), or in as a new one. */
export function asGuest(): Asked {
  const name = read(GUEST_KEY);
  return (name && remembered(name)) || { name: '', make: false, guest: true };
}

/** The accounts this device comes in under with no password, the last one played first. */
export function accounts(): Asked[] {
  const names = strings(NAMES_KEY);
  const last = read(NAME_KEY);
  // before the names were kept a key had only `nameKey`: the last one is known as written, the others get a capital
  const written = (key: string): string => names[key] ?? (key === nameKey(last) ? last : key.charAt(0).toLocaleUpperCase('bg') + key.slice(1));
  const order = Object.keys(names).reverse();
  const rank = (key: string): number => (key === nameKey(last) ? -1 : order.includes(key) ? order.indexOf(key) : order.length);
  return Object.keys(strings(DEVICES_KEY))
    .filter((key) => !isGuestName(key))
    .sort((a, b) => rank(a) - rank(b))
    .map((key) => remembered(written(key))!);
}
