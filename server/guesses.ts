/**
 * Wrong passwords, counted by the address they come from, never by the name they were tried
 * on: no name is ever shut, so nobody can shut a player out of their own name by trying
 * passwords at it. An address that tried a wrong one has its next try at a password taken
 * only `PLAYERS.slow[n]` seconds after its nth wrong one (the last from then on); after
 * `PLAYERS.forgetMinutes` with no wrong one it is forgotten. Once it tried a wrong one, an
 * address tries one password at a time (many lines at once from it wait as one; a family
 * coming in together, none wrong, never waits). A device the name knows comes in with its
 * key and no password, so it is never slowed.
 *
 * The address is what the CDN says the viewer's is (`viewerOf`), an IPv6 one taken by its
 * network (`guessKey`: a home gets a whole /64 to pick from); a request sent round the CDN
 * can claim any (*Architecture debt* in CLAUDE.md).
 */
import { PLAYERS } from '../src/data/net';

/**
 * What wrong passwords are counted by: an IPv4 address as it is (one written inside IPv6 too),
 * an IPv6 one by its first 64 bits, the network a home or a phone is given (it may use any
 * address in it).
 */
export function guessKey(ip: string): string {
  const v4 = ip.match(/(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (v4) return v4[1]!;
  if (!ip.includes(':')) return ip;
  const [head = '', tail = ''] = ip.toLowerCase().split('%')[0]!.split('::');
  const front = head ? head.split(':') : [];
  const back = ip.includes('::') && tail ? tail.split(':') : [];
  const groups = [...front, ...Array(Math.max(0, 8 - front.length - back.length)).fill('0'), ...back];
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

interface Tried {
  /** Wrong ones since the address was last forgotten. */
  wrong: number;
  /** When the last wrong one was (ms). */
  at: number;
}

export class Guesses {
  private readonly by = new Map<string, Tried>();
  /** Addresses with a password being checked now, and how many. */
  private readonly asking = new Map<string, number>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Seconds before `address` may try a password again (0: now; one of an address that tried a wrong one is being checked: 1). */
  wait(address: string): number {
    const t = this.fresh(address);
    if (!t) return 0;
    if (this.asking.has(address)) return 1;
    const slow = PLAYERS.slow[Math.min(t.wrong, PLAYERS.slow.length - 1)]! * 1000;
    return Math.max(0, Math.ceil((t.at + slow - this.now()) / 1000));
  }

  /** A password from `address` is being checked: none other of its until `tried`. */
  begin(address: string): void {
    this.asking.set(address, (this.asking.get(address) ?? 0) + 1);
  }

  /** The password from `address` was checked (after `begin`): `wrong`, it slows the address down. */
  tried(address: string, wrong: boolean): void {
    const n = (this.asking.get(address) ?? 1) - 1;
    if (n > 0) this.asking.set(address, n);
    else this.asking.delete(address);
    if (wrong) this.wrong(address);
  }

  /** `address` tried a wrong password. */
  private wrong(address: string): void {
    const now = this.now();
    const t = this.fresh(address);
    this.by.set(address, { wrong: (t?.wrong ?? 0) + 1, at: now });
    // the ones long quiet, now and then: never more held than addresses that tried lately
    if (this.by.size % 64 === 0) for (const k of [...this.by.keys()]) this.fresh(k);
  }

  /** How many addresses are held (for tests and the log). */
  get size(): number {
    return this.by.size;
  }

  /** What is held of `address`, unless it is old enough to be forgotten (then it is). */
  private fresh(address: string): Tried | null {
    const t = this.by.get(address);
    if (!t) return null;
    if (this.now() - t.at < PLAYERS.forgetMinutes * 60_000) return t;
    this.by.delete(address);
    return null;
  }
}
