/**
 * New guests (ИГРАЙ КАТО ГОСТ), counted by the address they come from: a guest is a row in
 * the players' store, made with no name or password, so one address makes at most
 * `PLAYERS.guest.perAddress.count` in `minutes` (a school's Wi-Fi is one address, a family
 * coming in together well under it). A guest coming back by its device's key is no new one,
 * and is never counted. The address is as `Guesses` takes it (`guessKey`), and as unsure.
 */
import { PLAYERS } from '../src/data/net';
import { guessKey } from './guesses';

export class NewGuests {
  /** When each address made its recent guests (ms), oldest first. */
  private readonly made = new Map<string, number[]>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Seconds until `address` may make another guest (0: now). */
  wait(address: string): number {
    const { count, minutes } = PLAYERS.guest.perAddress;
    const recent = this.recent(guessKey(address));
    if (recent.length < count) return 0;
    return Math.max(1, Math.ceil((recent[0]! + minutes * 60_000 - this.now()) / 1000));
  }

  /** `address` may make a guest now (held as made, at once: many lines from it at a time are counted each). */
  add(address: string): void {
    const key = guessKey(address);
    const recent = this.recent(key);
    recent.push(this.now());
    this.made.set(key, recent);
  }

  /** A guest held for `address` by `add` was not made after all (it came back as one it had). */
  release(address: string): void {
    const key = guessKey(address);
    const recent = this.recent(key);
    recent.pop();
    if (recent.length) this.made.set(key, recent);
    else this.made.delete(key);
  }

  /** The address's guests within the window, the older ones let go (and an address with none forgotten). */
  private recent(key: string): number[] {
    const since = this.now() - PLAYERS.guest.perAddress.minutes * 60_000;
    const kept = (this.made.get(key) ?? []).filter((t) => t > since);
    if (kept.length) this.made.set(key, kept);
    else this.made.delete(key);
    return kept;
  }
}
