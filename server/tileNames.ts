/**
 * Which tiles the tilesets on our disk name: the only ones ever fetched from Google
 * (server/tiles.ts), so nobody walks the planet through our sessions with paths of their own.
 *
 * A city's worth of tilesets is hundreds of thousands of files and gigabytes of text, naming
 * millions of tiles. So a name is kept as 64 bits of its hash, never as its text, and the
 * names are kept in a file beside the tiles (`.state/names-1.bin`, eight bytes a name):
 * - a server starting reads that file, a moment's work, and nothing else;
 * - only a disk with no such file is gone through, once, by the first server that needs it;
 * - a tileset coming in, or served from the disk, adds the names it has that are new, to
 *   the memory and to the end of the file;
 * - the servers on one disk share the file: a name one of them does not know is looked for
 *   in what the others have added since, before the tile is refused.
 *
 * The file is only ever added to, in whole names. Should a write be cut short, the next
 * one fills the broken name up first, so every name after it still lies where it is read.
 */
import { constants } from 'node:fs';
import { link, mkdir, open, opendir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** The names' file, under the cache folder. The number is the hash's: another hash, another file. */
export const NAMES_FILE = '.state/names-1.bin';
/** Tilesets read at a time while a disk is gone through. */
const READS = 16;
/** Bytes of the file taken in at a time (a hundred thousand names): a server reading it never stands still for longer. */
const SLICE = 1 << 20;

/** The tile paths a tileset names (relative to `/v1/3dtiles/`, without their query). */
export function refsIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\/v1\/3dtiles\/([A-Za-z0-9._~=\-/]+)/g)) out.push(m[1]!);
  return out;
}

/** The two halves of the last name hashed (`hash`): read them before anything else hashes. */
let HI = 0;
let LO = 0;

/** 64 bits of a path, in `HI` and `LO`; never both zero (that is an empty place in the set). */
function hash(path: string): void {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < path.length; i++) {
    const c = path.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  HI = a >>> 0;
  LO = b >>> 0 || (HI === 0 ? 1 : 0);
}

/** A set of 64-bit numbers, eight bytes a place: millions of names in tens of megabytes. */
export class HashSet64 {
  /** Places, a power of two; a place is two numbers, both zero while it is empty. */
  private cap = 1 << 10;
  private at = new Uint32Array(this.cap * 2);
  size = 0;

  has(hi: number, lo: number): boolean {
    const mask = this.cap - 1;
    for (let i = (hi ^ lo) & mask; ; i = (i + 1) & mask) {
      const h = this.at[i * 2]!;
      const l = this.at[i * 2 + 1]!;
      if (h === hi && l === lo) return true;
      if (h === 0 && l === 0) return false;
    }
  }

  /** True when it was not in the set. */
  add(hi: number, lo: number): boolean {
    if (!this.put(hi, lo)) return false;
    this.size++;
    this.room(this.size);
    return true;
  }

  /** Room for this many more, made at once. */
  reserve(more: number): void {
    this.room(this.size + more);
  }

  /** Places for this many numbers, never more than seven in ten taken: a full set is a slow one. */
  private room(n: number): void {
    let cap = this.cap;
    while (n * 10 > cap * 7) cap *= 2;
    if (cap === this.cap) return;
    const old = this.at;
    this.cap = cap;
    this.at = new Uint32Array(cap * 2);
    for (let i = 0; i < old.length; i += 2) if (old[i] !== 0 || old[i + 1] !== 0) this.put(old[i]!, old[i + 1]!);
  }

  private put(hi: number, lo: number): boolean {
    const mask = this.cap - 1;
    for (let i = (hi ^ lo) & mask; ; i = (i + 1) & mask) {
      const h = this.at[i * 2]!;
      const l = this.at[i * 2 + 1]!;
      if (h === hi && l === lo) return false;
      if (h === 0 && l === 0) {
        this.at[i * 2] = hi;
        this.at[i * 2 + 1] = lo;
        return true;
      }
    }
  }

  /** The numbers as they lie in a file: eight bytes each, little end first; those `skip` has are left out. */
  bytes(skip?: HashSet64): Buffer {
    const out = Buffer.allocUnsafe(this.size * 8);
    let n = 0;
    for (let i = 0; i < this.at.length; i += 2) {
      const h = this.at[i]!;
      const l = this.at[i + 1]!;
      if ((h === 0 && l === 0) || skip?.has(h, l)) continue;
      out.writeUInt32LE(h, n);
      out.writeUInt32LE(l, n + 4);
      n += 8;
    }
    return out.subarray(0, n);
  }

  /**
   * Takes in the whole numbers of a file's bytes. Room for all of them is made first: they
   * lie in the order of the set that wrote them, and put in that order into a smaller set
   * that grows on the way they pile up in its first places, a minute's work for a city.
   */
  take(bytes: Buffer): void {
    this.room(this.size + Math.floor(bytes.length / 8));
    for (let i = 0; i + 8 <= bytes.length; i += 8) this.add(bytes.readUInt32LE(i), bytes.readUInt32LE(i + 4));
  }
}

/** Gone meanwhile: a tile or a folder that is no longer there is no failure of the disk. */
const gone = (err: unknown): boolean => (err as NodeJS.ErrnoException | null)?.code === 'ENOENT';

/**
 * Every tileset under a folder, its text handed over and let go of, a few read at a time.
 * False when some of it could not be read: what was found is then not all there is.
 */
async function eachTileset(dir: string, each: (text: string) => void): Promise<boolean> {
  let whole = true;
  let reads: Promise<void>[] = [];
  const failed = (err: unknown): void => {
    if (!gone(err)) whole = false;
  };
  try {
    // a folder of half a million tiles is gone through as it is read, never held as one list
    for await (const d of await opendir(dir)) {
      if (d.name.startsWith('.')) continue;
      const full = join(dir, d.name);
      if (d.isDirectory()) whole = (await eachTileset(full, each)) && whole;
      else if (d.name.endsWith('.json')) {
        reads.push(readFile(full, 'utf8').then(each, failed));
        if (reads.length >= READS) {
          await Promise.all(reads);
          reads = [];
        }
      }
    }
  } catch (err) {
    // no such folder: no tiles yet
    failed(err);
  }
  await Promise.all(reads);
  return whole;
}

export class TileNames {
  private readonly file: string;
  private set: HashSet64 | null = null;
  private loading: Promise<HashSet64> | null = null;
  /** How far into the file its names are in the set (bytes). */
  private seen = 0;
  private catching: Promise<void> | null = null;
  /** Disks gone through by this server: one at the most, and none when the file was there. */
  walks = 0;

  constructor(private readonly dir: string) {
    this.file = join(dir, NAMES_FILE);
  }

  /** Names known to this server (none before the first one is asked for). */
  get size(): number {
    return this.set?.size ?? 0;
  }

  /** Does a tileset on the disk name this tile? */
  async has(path: string): Promise<boolean> {
    const set = await this.ready();
    hash(path);
    const hi = HI;
    const lo = LO;
    if (set.has(hi, lo)) return true;
    // another server on this disk may have taken in the tileset that names it
    await this.catchUp(set);
    return set.has(hi, lo);
  }

  /** The tiles a tileset's text names are known from now on, to every server on the disk. */
  async add(text: string): Promise<void> {
    // hashed before any wait: a name cut out of the text holds all of the text
    const named: number[] = [];
    for (const r of refsIn(text)) {
      hash(r);
      named.push(HI, LO);
    }
    if (!named.length) return;
    const set = await this.ready();
    const fresh: number[] = [];
    for (let i = 0; i < named.length; i += 2) if (set.add(named[i]!, named[i + 1]!)) fresh.push(named[i]!, named[i + 1]!);
    if (!fresh.length) return;
    const bytes = Buffer.allocUnsafe(fresh.length * 4);
    for (let i = 0; i < fresh.length; i++) bytes.writeUInt32LE(fresh[i]!, i * 4);
    await this.append(bytes);
  }

  /** The set: from the file, or from the disk itself when there is none. Once, however many ask. */
  private ready(): Promise<HashSet64> {
    if (this.set) return Promise.resolve(this.set);
    this.loading ??= (async () => {
      const set = new HashSet64();
      const kept = await this.kept();
      if (kept) {
        const whole = kept.length - (kept.length % 8);
        set.reserve(whole / 8);
        // a city's names are millions: taken in a piece at a time, whatever else the server does goes on between
        for (let at = 0; at < whole; at += SLICE) {
          if (at) await new Promise<void>((done) => setImmediate(done));
          set.take(kept.subarray(at, Math.min(at + SLICE, whole)));
        }
        this.seen = whole;
      } else {
        this.walks++;
        const whole = await eachTileset(this.dir, (text) => {
          for (const r of refsIn(text)) {
            hash(r);
            set.add(HI, LO);
          }
        });
        // a disk that could not all be read leaves no file: the next server goes through it again
        if (whole) await this.keep(set).catch(() => {});
      }
      return (this.set = set);
    })().finally(() => (this.loading = null));
    return this.loading;
  }

  /** The file's bytes; null when there is none, or nothing in it (a file the machine lost the inside of). */
  private async kept(): Promise<Buffer | null> {
    try {
      const bytes = await readFile(this.file);
      return bytes.length ? bytes : null;
    } catch {
      return null;
    }
  }

  /**
   * Writes the set as the disk's file, unless another server has written one meanwhile:
   * then its names are taken in, and ours that it lacks are added to its end.
   */
  private async keep(set: HashSet64): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    const bytes = set.bytes();
    // on the disk before it is the disk's file: a machine that stops must not leave it empty
    await writeFile(tmp, bytes, { flush: true });
    try {
      // a link, not a move: it never takes the place of a file that is there
      await link(tmp, this.file);
      this.seen = bytes.length;
    } catch {
      const theirs = new HashSet64();
      const other = await readFile(this.file);
      theirs.take(other);
      this.seen = other.length - (other.length % 8);
      await this.append(set.bytes(theirs));
      set.take(other);
    } finally {
      await unlink(tmp).catch(() => {});
    }
  }

  /** Adds names to the end of the file. Only a disk gone through has one: none is made here. */
  private async append(bytes: Buffer): Promise<void> {
    if (!bytes.length) return;
    try {
      const f = await open(this.file, constants.O_WRONLY | constants.O_APPEND);
      try {
        // a name cut short before these (a write the disk had no room for) is filled up first
        const torn = (await f.stat()).size % 8;
        const all = torn ? Buffer.concat([Buffer.alloc(8 - torn), bytes]) : bytes;
        for (let at = 0; at < all.length; ) {
          const { bytesWritten } = await f.write(all, at);
          if (!bytesWritten) break;
          at += bytesWritten;
        }
      } finally {
        await f.close();
      }
    } catch {
      // no file (the disk could not be written): the names stay in this server's memory
    }
  }

  /** Takes in what was added to the file since it was last read. */
  private async catchUp(set: HashSet64): Promise<void> {
    // one already on its way may have looked before the name was added: another after it
    while (this.catching) await this.catching;
    this.catching = (async () => {
      try {
        const size = (await stat(this.file)).size;
        // shorter than what was read: it was made again, so all of it is new
        if (size < this.seen) this.seen = 0;
        const n = size - this.seen - ((size - this.seen) % 8);
        if (n <= 0) return;
        const f = await open(this.file, constants.O_RDONLY);
        try {
          const bytes = Buffer.allocUnsafe(n);
          const { bytesRead } = await f.read(bytes, 0, n, this.seen);
          const whole = bytesRead - (bytesRead % 8);
          set.take(bytes.subarray(0, whole));
          this.seen += whole;
        } finally {
          await f.close();
        }
      } catch {
        // no file: nothing was added
      }
    })().finally(() => (this.catching = null));
    return this.catching;
  }
}
