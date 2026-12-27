// The players' albums on the server (server/album.ts): only a player's own device opens
// theirs, what is put in comes out byte for byte, and an album has its limits.
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createServer, request } from 'node:http';
import type { ClientRequest, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AlbumFiles } from '../server/album';
import { deviceHash } from '../server/players';
import type { PlayerRow } from '../server/players';
import { ALBUM } from '../src/data/photo';
import { PLAYERS } from '../src/data/net';
import { nameKey } from '../src/net/names';
import type { Slot } from '../src/game/Slot';
import { Album } from '../src/render/Album';
import type { Put, Shelf } from '../src/render/albumShelf';
import type { Waiting, WaitingRoom } from '../src/render/albumWaiting';

const DAY = 24 * 3600 * 1000;
const jpeg = (n: number, fill: number): Buffer => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(n, fill)]);
const id = (n: number): string => `${1_700_000_000_000 + n}-abcdefgh`;

describe('/api/album', () => {
  let dir: string, server: Server, url: string, now: number, free: number, asked: number, album: AlbumFiles;
  const rows = new Map<string, PlayerRow>();
  const player = (name: string, device: string, more: Partial<PlayerRow> = {}): void => {
    const key = nameKey(name);
    rows.set(key, { key, name, password: 'x', save: null, made: 1, seen: now, devices: [deviceHash(device)], ...more });
  };

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'album-'));
    now = Date.now();
    free = ALBUM.keepFree * 2;
    asked = 0;
    rows.clear();
    player('Боби', 'key-b');
    player('Ани', 'key-a');
    album = new AlbumFiles({ dir, players: { get: (key) => (asked++, Promise.resolve(rows.get(key) ?? null)) }, now: () => now, free: () => Promise.resolve(free) });
    server = createServer((req, res) => void album.handle(req, res).then((mine) => mine || res.writeHead(404).end()));
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/album`;
  });
  afterEach(async () => {
    await new Promise((done) => server.close(done));
    rmSync(dir, { recursive: true, force: true });
  });

  const who = (name: string, device: string): Record<string, string> => ({ 'x-album-player': encodeURIComponent(name), 'x-album-device': device });
  const BOBI = who('Боби', 'key-b');
  const put = (as: Record<string, string>, id: string, small = jpeg(50, 1), picture = jpeg(500, 2)): Promise<Response> =>
    fetch(`${url}/${id}`, { method: 'PUT', headers: { ...as, 'x-album-small': String(small.length) }, body: new Uint8Array(Buffer.concat([small, picture])) });
  const list = async (as: Record<string, string>): Promise<{ max: number; pictures: { id: string }[] }> => (await fetch(url, { headers: as })).json() as never;

  it('keeps a picture and its small copy, lists the newest first, gives them back as they came, takes one away', async () => {
    expect(await list(BOBI)).toEqual({ max: ALBUM.max, pictures: [] });
    expect((await put(BOBI, id(1))).status).toBe(204);
    expect((await put(BOBI, id(2), jpeg(60, 3), jpeg(900, 4))).status).toBe(204);
    expect((await list(BOBI)).pictures.map((p) => p.id)).toEqual([id(2), id(1)]);
    const whole = await fetch(`${url}/${id(2)}`, { headers: BOBI });
    expect(whole.headers.get('content-type')).toBe('image/jpeg');
    // the CDN keeps answers by their address alone, and every player asks at the same ones
    expect(whole.headers.get('cache-control')).toBe('private, no-store');
    expect(Buffer.from(await whole.arrayBuffer()).equals(jpeg(900, 4))).toBe(true);
    expect(Buffer.from(await (await fetch(`${url}/${id(2)}/small`, { headers: BOBI })).arrayBuffer()).equals(jpeg(60, 3))).toBe(true);
    expect((await fetch(`${url}/${id(2)}`, { method: 'DELETE', headers: BOBI })).status).toBe(204);
    expect((await fetch(`${url}/${id(2)}`, { headers: BOBI })).status).toBe(404);
    expect((await list(BOBI)).pictures.map((p) => p.id)).toEqual([id(1)]);
  });

  it('opens an album only to a device of its player', async () => {
    await put(BOBI, id(1));
    for (const as of [{}, who('Боби', 'key-a'), who('Боби', ''), who('Никой', 'key-b'), { 'x-album-player': '%', 'x-album-device': 'key-b' }]) {
      expect((await fetch(url, { headers: as as Record<string, string> })).status).toBe(401);
      expect((await fetch(`${url}/${id(1)}`, { headers: as as Record<string, string> })).status).toBe(401);
      expect((await put(as as Record<string, string>, id(3))).status).toBe(401);
    }
    // another player sees their own, not this one
    const ANI = who('Ани', 'key-a');
    expect((await list(ANI)).pictures).toEqual([]);
    expect((await fetch(`${url}/${id(1)}`, { headers: ANI })).status).toBe(404);
    await fetch(`${url}/${id(1)}`, { method: 'DELETE', headers: ANI });
    expect((await list(BOBI)).pictures).toHaveLength(1);
  });

  it('a name made anew does not open the album of the one before', async () => {
    await put(BOBI, id(1));
    now += 60_000;
    player('Боби', 'key-new', { made: 2 });
    expect((await list(who('Боби', 'key-new'))).pictures).toEqual([]);
  });

  it('a picture sent again is kept once; what is no picture, or too big, is not', async () => {
    await put(BOBI, id(1));
    expect((await put(BOBI, id(1))).status).toBe(204);
    expect((await put(BOBI, id(2), jpeg(50, 1), Buffer.from('<html>'))).status).toBe(400);
    expect((await put(BOBI, id(2), jpeg(ALBUM.smallBytes, 1))).status).toBe(400);
    expect((await put(BOBI, id(2), jpeg(50, 1), jpeg(ALBUM.maxBytes + 1, 2))).status).toBe(413);
    for (const bad of ['..', 'x', `${id(1)}.jpg`, '%2e%2e%2fowner']) expect((await fetch(`${url}/${bad}`, { headers: BOBI })).status).not.toBe(200);
    expect((await put(BOBI, 'nonsense')).status).toBe(404);
    expect((await fetch(`${url}/${id(1)}`, { method: 'POST', headers: BOBI })).status).toBe(405);
    expect((await list(BOBI)).pictures).toHaveLength(1);
  });

  it('a full album takes no more, also of two sent at once, until one is taken away; a guest has fewer', async () => {
    player('Гост 5', 'key-g', { guest: true });
    const GUEST = who('Гост 5', 'key-g');
    for (let i = 0; i < ALBUM.guestMax - 1; i++) expect((await put(GUEST, id(i))).status).toBe(204);
    const two = await Promise.all([put(GUEST, id(100)), put(GUEST, id(101))]);
    expect(two.map((r) => r.status).sort()).toEqual([204, 409]);
    expect((await list(GUEST)).max).toBe(ALBUM.guestMax);
    await fetch(`${url}/${id(0)}`, { method: 'DELETE', headers: GUEST });
    expect((await put(GUEST, id(200))).status).toBe(204);
  });

  it('one player sends two at once at most, so others are let in; wrong keys do not each ask the store', async () => {
    const slow = (n: number): Promise<number> =>
      new Promise((done) => {
        const r = request(`${url}/${id(n)}`, { method: 'PUT', headers: { ...BOBI, 'x-album-small': '53', 'Content-Length': '600' } }, (res) => done(res.statusCode ?? 0));
        r.on('error', () => done(0));
        r.write(jpeg(50, 1));
        hung.push(r);
      });
    const hung: ClientRequest[] = [];
    void slow(1);
    void slow(2);
    await new Promise((done) => setTimeout(done, 100));
    expect((await put(BOBI, id(3))).status).toBe(503);
    expect((await put(who('Ани', 'key-a'), id(3))).status).toBe(204);
    for (const r of hung) r.destroy();
    await new Promise((done) => setTimeout(done, 50));
    expect((await put(BOBI, id(3))).status).toBe(204);
    now += 60_000;
    asked = 0;
    for (let i = 0; i < 20; i++) expect((await fetch(url, { headers: who('Боби', `wrong-${i}`) })).status).toBe(401);
    expect(asked).toBe(1);
  });

  it('takes nothing in when the disk is nearly full', async () => {
    free = ALBUM.keepFree - 1;
    expect((await put(BOBI, id(1))).status).toBe(507);
    expect((await list(BOBI)).pictures).toEqual([]);
  });

  it("a forgotten guest's album is swept away, nobody else's", async () => {
    player('Гост 5', 'key-g', { guest: true });
    player('Гост 6', 'key-h', { guest: true });
    await put(who('Гост 5', 'key-g'), id(1));
    await put(who('Гост 6', 'key-h'), id(1));
    await put(BOBI, id(1));
    expect(await album.sweep()).toBe(0);
    rows.get(nameKey('Гост 5'))!.seen = now - (PLAYERS.guest.days + 1) * DAY;
    rows.delete(nameKey('Боби'));
    expect(await album.sweep()).toBe(1);
    expect(readdirSync(dir).map((n) => n[0]).sort()).toEqual(['g', 'p']);
    expect((await list(who('Гост 6', 'key-h'))).pictures).toHaveLength(1);
  });
});

describe("the page's keeper of the album (src/render/Album.ts)", () => {
  /** A shelf whose answers the test gives when it likes. */
  class SlowShelf implements Shelf {
    readonly ids = new Set<string>();
    puts: { id: string; answer: (p: Put) => void; lose: () => void }[] = [];
    lists: (() => void)[] = [];
    list(): Promise<{ max: number; ids: string[] }> {
      return new Promise((done) => this.lists.push(() => done({ max: 20, ids: [...this.ids] })));
    }
    put(id: string): Promise<Put> {
      return new Promise((done, fail) => this.puts.push({ id, answer: done, lose: () => fail(new Error('lost')) }));
    }
    get(): Promise<Blob> {
      return Promise.resolve(blob);
    }
    remove(id: string): Promise<void> {
      this.ids.delete(id);
      return Promise.resolve();
    }
  }
  const blob = new Blob(['x']);
  const settle = (): Promise<void> => new Promise((done) => setTimeout(done, 5));
  function setUp(waiting: Waiting[] = []): { keeper: Album; shelf: SlowShelf; me: Slot; room: Map<string, Waiting>; ask: (a: object) => void; said: string[] } {
    const asks: object[] = [];
    const said: string[] = [];
    const me = {
      page: { open: 'album' },
      messages: { notify: (t: string) => said.push(t) },
      album: { pictures: [], state: 'loading', max: 0, take: () => asks.splice(0), removed: () => {} },
    } as unknown as Slot;
    const room = new Map(waiting.map((w) => [w.id, w]));
    const keep: WaitingRoom = { all: () => Promise.resolve([...room.values()]), put: (p) => (room.set(p.id, p), Promise.resolve()), remove: (id) => (room.delete(id), Promise.resolve()) };
    const keeper = new Album();
    const shelf = new SlowShelf();
    keeper.frame(me);
    keeper.use(shelf, keep);
    return { keeper, shelf, me, room, said, ask: (a) => (asks.push(a), keeper.frame(me)) };
  }
  const states = (k: Album, me: Slot): string[] => (k.frame(me), me.album.pictures.map((p) => `${p.id === id(1) ? 1 : 2} ${p.state}`));

  it('opened while a picture is on its way, and told of it before its own answer: it is kept, not taken away', async () => {
    const { keeper, shelf, me, room, ask } = setUp();
    keeper.add(me, id(1), blob, blob);
    await settle();
    expect(states(keeper, me)).toEqual(['1 sending']);
    expect(room.size).toBe(1);
    shelf.ids.add(id(1));
    ask({ do: 'open' });
    shelf.lists[0]!();
    await settle();
    shelf.puts[0]!.answer('kept');
    await settle();
    expect([...shelf.ids]).toEqual([id(1)]);
    expect(states(keeper, me)).toEqual(['1 kept']);
    expect(room.size).toBe(0);
  });

  it('a list asked for before a picture arrived does not hide it', async () => {
    const { keeper, shelf, me, ask } = setUp();
    keeper.add(me, id(1), blob, blob);
    ask({ do: 'open' });
    await settle();
    shelf.puts[0]!.answer('kept');
    await settle();
    shelf.lists[0]!();
    await settle();
    expect(states(keeper, me)).toEqual(['1 kept']);
  });

  it('a picture taken away while it is on its way is taken away on the server too', async () => {
    const { keeper, shelf, me, room, ask } = setUp();
    keeper.add(me, id(1), blob, blob);
    await settle();
    ask({ do: 'remove', id: id(1) });
    shelf.ids.add(id(1));
    shelf.puts[0]!.lose();
    await settle();
    expect([...shelf.ids]).toEqual([]);
    expect(states(keeper, me)).toEqual([]);
    expect(room.size).toBe(0);
  });

  it('a picture that waited from an earlier page is sent once the player is back', async () => {
    const { keeper, shelf, me, room } = setUp([{ id: id(2), small: blob, picture: blob }]);
    await settle();
    expect(shelf.puts.map((p) => p.id)).toEqual([id(2)]);
    shelf.puts[0]!.answer('kept');
    await settle();
    expect(states(keeper, me)).toEqual(['2 kept']);
    expect(room.size).toBe(0);
  });

  it('says how many a full album holds, as the server has it', async () => {
    const { keeper, shelf, me, said } = setUp();
    keeper.add(me, id(1), blob, blob);
    await settle();
    shelf.puts[0]!.answer('full');
    await settle();
    shelf.lists[0]!();
    await settle();
    expect(said.at(-1)).toContain('(20)');
    expect(states(keeper, me)).toEqual(['1 waiting']);
  });
});
