/**
 * The players' own albums (`/api/album`, the page's side: src/render/Album.ts): the pictures
 * they took in photo mode, kept on this machine's disk, seen by nobody but them.
 *
 *   GET    /api/album              { max, pictures: [{ id }] }, the newest first
 *   GET    /api/album/<id>         the picture; /small: a small copy, for the page's grid
 *   PUT    /api/album/<id>         keeps one: the small copy (`x-album-small` bytes of it), then the picture
 *   DELETE /api/album/<id>         takes one away
 *
 * Who asks is told as they come into the world: the player's name and the key the server gave
 * their device for it (`server/players.ts`), in headers, never in an address, which logs and
 * the CDN keep. An answer is `private, no-store`: every player asks at the same addresses, so
 * nothing between here and the page may keep one.
 *
 * An album is a folder with two files a picture and no list beside them, so any process may
 * answer. The folder is named by the player's row, name and when it was made: a name that is
 * free again and made anew never opens the album of the one before. A guest's goes when the
 * guest is forgotten (`sweep`).
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, statfs, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { ALBUM } from '../src/data/photo';
import { nameKey } from '../src/net/names';
import { forgottenGuest, knowsDevice } from './players';
import type { PlayerRow, PlayerStore } from './players';

const PATH = '/api/album';
/** A player's row is asked of the store again after so long (ms): a page of the album is a dozen requests. */
const TRUST_MS = 60_000;
/** What the store answered of a name is asked again after so long (ms), whatever keys are tried with it. */
const ROW_MS = 5000;
/** Pictures being taken in at once, from everyone (each is held in memory whole) and from one player, and how long one may take to come (ms). */
const AT_ONCE = 12;
const EACH_AT_ONCE = 2;
const COME_MS = 90_000;
const SWEEP_MS = 24 * 3600 * 1000;
/** Whose a guest's folder is, kept in it for `sweep`. */
const OWNER = 'owner.json';

interface Owner {
  dir: string;
  row: Pick<PlayerRow, 'key' | 'made' | 'guest'>;
}

export interface AlbumOptions {
  dir: string;
  players: Pick<PlayerStore, 'get'>;
  now?: () => number;
  /** Bytes free on the disk the albums are on. */
  free?: (dir: string) => Promise<number>;
}

const freeOn = async (dir: string): Promise<number> => {
  const s = await statfs(dir);
  return s.bavail * s.bsize;
};

const isJpeg = (b: Buffer): boolean => b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

export class AlbumFiles {
  private readonly now: () => number;
  private readonly free: (dir: string) => Promise<number>;
  private readonly trusted = new Map<string, { owner: Owner; until: number }>();
  /** The last write of each folder, so two at once cannot both be the last that fits. */
  private readonly writes = new Map<string, Promise<unknown>>();
  private readonly rows = new Map<string, { row: Promise<PlayerRow | null>; until: number }>();
  /** How many pictures each folder is being sent now. */
  private readonly coming = new Map<string, number>();
  private taking = 0;

  constructor(private readonly o: AlbumOptions) {
    this.now = o.now ?? Date.now;
    this.free = o.free ?? freeOn;
  }

  async handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    if (path !== PATH && !path.startsWith(`${PATH}/`)) return false;
    try {
      await this.answer(req, res, path.slice(PATH.length + 1));
    } catch (err) {
      console.error('album:', err);
      if (!res.headersSent) say(res, 503);
      else res.end();
    }
    return true;
  }

  private async answer(req: IncomingMessage, res: ServerResponse, rest: string): Promise<void> {
    const owner = await this.ownerOf(req);
    if (!owner) return refuse(req, res, 401);
    const [id = '', size, more] = rest.split('/');
    if (!rest) {
      if (req.method !== 'GET') return refuse(req, res, 405);
      return json(res, { max: limitOf(owner), pictures: (await idsIn(owner.dir)).reverse().map((id) => ({ id })) });
    }
    if (!ALBUM.id.test(id) || more !== undefined || (size !== undefined && size !== 'small')) return refuse(req, res, 404);
    if (req.method === 'GET') return this.give(res, join(owner.dir, size ? `${id}.small.jpg` : `${id}.jpg`));
    if (size) return refuse(req, res, 405);
    if (req.method === 'PUT') return this.take(req, res, owner, id);
    if (req.method === 'DELETE') {
      await Promise.all([rm(join(owner.dir, `${id}.jpg`), { force: true }), rm(join(owner.dir, `${id}.small.jpg`), { force: true })]);
      return say(res, 204);
    }
    return refuse(req, res, 405);
  }

  /** The player the request is from, if the key it brings is one of their devices'. */
  private async ownerOf(req: IncomingMessage): Promise<Owner | null> {
    const device = String(req.headers['x-album-device'] ?? '');
    const key = nameKey(decoded(String(req.headers['x-album-player'] ?? '')));
    if (!key || key.length > 80 || !device || device.length > 64) return null;
    const by = createHash('sha256').update(`${key}\n${device}`).digest('base64');
    const now = this.now();
    const had = this.trusted.get(by);
    if (had && had.until > now) return had.owner;
    this.trusted.delete(by);
    const row = await this.rowOf(key, now);
    if (!row?.password || !knowsDevice(row, device) || forgottenGuest(row, now)) return null;
    const owner: Owner = { dir: this.folder(row), row: { key: row.key, made: row.made, ...(row.guest ? { guest: true } : {}) } };
    for (const [k, t] of this.trusted) if (t.until <= now) this.trusted.delete(k);
    this.trusted.set(by, { owner, until: now + TRUST_MS });
    return owner;
  }

  private rowOf(key: string, now: number): Promise<PlayerRow | null> {
    const had = this.rows.get(key);
    if (had && had.until > now) return had.row;
    for (const [k, r] of this.rows) if (r.until <= now) this.rows.delete(k);
    const row = this.o.players.get(key);
    this.rows.set(key, { row, until: now + ROW_MS });
    row.catch(() => this.rows.delete(key));
    return row;
  }

  private folder(row: Pick<PlayerRow, 'key' | 'made' | 'guest'>): string {
    return join(this.o.dir, `${row.guest ? 'g' : 'p'}-${createHash('sha1').update(`${row.key}\n${row.made}`).digest('hex')}`);
  }

  private async give(res: ServerResponse, file: string): Promise<void> {
    let bytes: Buffer;
    try {
      bytes = await readFile(file);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return say(res, 404);
      throw err;
    }
    res.writeHead(200, { ...PRIVATE, 'Content-Type': 'image/jpeg', 'Content-Length': bytes.length, 'X-Content-Type-Options': 'nosniff' });
    res.end(bytes);
  }

  private async take(req: IncomingMessage, res: ServerResponse, owner: Owner, id: string): Promise<void> {
    const small = Number(req.headers['x-album-small']);
    if (!Number.isInteger(small) || small <= 0 || small > ALBUM.smallBytes) return refuse(req, res, 400);
    const mine = this.coming.get(owner.dir) ?? 0;
    if (this.taking >= AT_ONCE || mine >= EACH_AT_ONCE) return refuse(req, res, 503);
    this.taking++;
    this.coming.set(owner.dir, mine + 1);
    const late = setTimeout(() => req.destroy(new Error('a picture came too slowly')), COME_MS);
    try {
      const body = await bodyOf(req, ALBUM.maxBytes + small);
      clearTimeout(late);
      if (!body) return refuse(req, res, 413);
      const parts = [body.subarray(0, small), body.subarray(small)] as const;
      if (!parts.every(isJpeg)) return say(res, 400);
      say(res, await this.inTurn(owner.dir, () => this.keep(owner, id, parts)));
    } finally {
      clearTimeout(late);
      this.taking--;
      const left = (this.coming.get(owner.dir) ?? 1) - 1;
      if (left) this.coming.set(owner.dir, left);
      else this.coming.delete(owner.dir);
    }
  }

  /** Writes a picture: 204 kept (one sent twice, its answer lost on the way, is kept once), 409 the album is full, 507 the disk nearly is. */
  private async keep(owner: Owner, id: string, [small, picture]: readonly [Buffer, Buffer]): Promise<number> {
    const { dir, row } = owner;
    const ids = await idsIn(dir);
    if (ids.includes(id)) return 204;
    if (ids.length >= limitOf(owner)) return 409;
    await mkdir(dir, { recursive: true });
    if ((await this.free(dir)) < (row.guest ? ALBUM.guestKeepFree : ALBUM.keepFree)) {
      console.error('album: the disk is nearly full: no picture is taken in');
      return 507;
    }
    if (row.guest && !ids.length) await writeFile(join(dir, OWNER), JSON.stringify(row));
    // the small one first: a picture is in the album once its own file is there, whole
    for (const [name, bytes] of [[`${id}.small.jpg`, small], [`${id}.jpg`, picture]] as const) {
      const tmp = join(dir, `${name}.new`);
      await writeFile(tmp, bytes);
      await rename(tmp, join(dir, name));
    }
    return 204;
  }

  private async inTurn<T>(dir: string, work: () => Promise<T>): Promise<T> {
    const run = (this.writes.get(dir) ?? Promise.resolve()).then(work, work);
    const tail = run.then(() => undefined, () => undefined);
    this.writes.set(dir, tail);
    void tail.then(() => {
      if (this.writes.get(dir) === tail) this.writes.delete(dir);
    });
    return run;
  }

  /** Clears the forgotten guests' albums now and once a day (the process that answers the albums alone does). */
  start(): void {
    const go = (): void => void this.sweep().catch((err: unknown) => console.error('album: not swept:', err));
    go();
    setInterval(go, SWEEP_MS).unref();
  }

  /**
   * Takes away the albums of guests the server has forgotten; how many. Only a guest's, and
   * only when the store answers that the guest is no more: a player's album is never swept.
   */
  async sweep(): Promise<number> {
    let gone = 0;
    for (const name of await namesIn(this.o.dir)) {
      if (!name.startsWith('g-')) continue;
      const dir = join(this.o.dir, name);
      let owner: Owner['row'];
      try {
        owner = JSON.parse(await readFile(join(dir, OWNER), 'utf8')) as Owner['row'];
      } catch {
        continue;
      }
      // a folder that is not the one this owner's would be is left alone
      if (this.folder(owner) !== dir) continue;
      const row = await this.o.players.get(owner.key);
      if (row && row.made === owner.made && !forgottenGuest(row, this.now())) continue;
      await rm(dir, { recursive: true, force: true });
      gone++;
    }
    if (gone) console.log(`album: ${gone} forgotten guests' albums taken away`);
    return gone;
  }
}

const limitOf = (owner: Owner): number => (owner.row.guest ? ALBUM.guestMax : ALBUM.max);

async function namesIn(dir: string): Promise<string[]> {
  try {
    return await readdir(dir);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw err;
  }
}

/** The pictures of a folder, the oldest first (an id begins with when it was taken). */
async function idsIn(dir: string): Promise<string[]> {
  return (await namesIn(dir)).filter((n) => n.endsWith('.jpg') && ALBUM.id.test(n.slice(0, -4))).map((n) => n.slice(0, -4)).sort();
}

/** The body, or null when it is longer than `most`. */
async function bodyOf(req: IncomingMessage, most: number): Promise<Buffer | null> {
  if (Number(req.headers['content-length'] ?? 0) > most) return null;
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    bytes += chunk.length;
    if (bytes > most) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function decoded(name: string): string {
  try {
    return decodeURIComponent(name);
  } catch {
    return '';
  }
}

const PRIVATE = { 'Cache-Control': 'private, no-store', Vary: 'x-album-player, x-album-device' };

function say(res: ServerResponse, status: number): void {
  res.writeHead(status, PRIVATE).end();
}

function json(res: ServerResponse, body: unknown): void {
  res.writeHead(200, { ...PRIVATE, 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

/** No, before a body that may still be coming was read: it is let run out unread, up to a point, so that the answer arrives. */
function refuse(req: IncomingMessage, res: ServerResponse, status: number): void {
  if (!req.readableEnded && req.method === 'PUT') {
    let left = ALBUM.maxBytes * 2;
    req.on('data', (b: Buffer) => {
      left -= b.length;
      if (left < 0) req.destroy();
    });
    req.on('error', () => {});
    req.resume();
  }
  say(res, status);
}
