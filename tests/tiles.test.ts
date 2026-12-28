// The server's cache of Google's 3D tiles (server/tiles.ts), against a fake Google and
// a fake Cesium ion: nothing here reaches the network.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TileCache, cacheControl, stripSessions } from '../server/tiles';
import type { TilesConfig } from '../server/tiles';

const ROOT_JSON = JSON.stringify({
  asset: { version: '1.0' },
  root: { children: [{ content: { uri: '/v1/3dtiles/datasets/CgA/files/AbC_1.json?session=S1' } }] },
});
const CHILD_JSON = JSON.stringify({ root: { content: { uri: '/v1/3dtiles/datasets/CgA/files/Tile-9.glb?session=S1' } } });

interface Fake {
  calls: string[];
  fetch: typeof fetch;
  sessions: number;
  /** Tiles Google refuses once (the session went stale). */
  refuseOnce: Set<string>;
}

function fakeUpstream(): Fake {
  const f: Fake = { calls: [], sessions: 0, refuseOnce: new Set(), fetch: undefined as unknown as typeof fetch };
  f.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    f.calls.push(url.hostname + url.pathname);
    if (url.hostname === 'api.cesium.com') {
      return Response.json({ externalType: 'GOOGLE_PHOTOREALISTIC', options: { url: 'https://tile.googleapis.com/v1/3dtiles/root.json?key=GKEY' } });
    }
    if (url.searchParams.get('key') !== 'GKEY') return new Response('bad key', { status: 403 });
    if (url.pathname.endsWith('/root.json')) {
      f.sessions++;
      return new Response(ROOT_JSON.replaceAll('S1', `S${f.sessions}`));
    }
    if (url.searchParams.get('session') !== `S${f.sessions}`) return new Response('stale', { status: 400 });
    if (f.refuseOnce.delete(url.pathname)) return new Response('stale', { status: 400 });
    if (url.pathname.endsWith('AbC_1.json')) return new Response(CHILD_JSON);
    if (url.pathname.endsWith('Tile-9.glb')) return new Response(new Uint8Array([1, 2, 3]));
    return new Response('missing', { status: 404 });
  }) as typeof fetch;
  return f;
}

const dirs: string[] = [];
function cache(f: Fake, over: Partial<TilesConfig> = {}): TileCache {
  const dir = mkdtempSync(join(tmpdir(), 'tiles-'));
  dirs.push(dir);
  return new TileCache({ cacheDir: dir, ionToken: 'ION', ionAsset: 1, rootDays: 30, sessionHours: 2.5, browserDays: 30, fetch: f.fetch, ...over });
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('the server keeps Google’s tiles', () => {
  it('drops session tokens from what a tileset says', () => {
    expect(stripSessions('"/v1/3dtiles/a.json?session=X"')).toBe('"/v1/3dtiles/a.json"');
    expect(stripSessions('"/v1/3dtiles/a.json?session=X&v=2"')).toBe('"/v1/3dtiles/a.json?v=2"');
    expect(stripSessions('"https://tile.googleapis.com/v1/3dtiles/a.glb?v=2&session=X"')).toBe('"/v1/3dtiles/a.glb?v=2"');
  });

  it('opens one session for the first tiles, then serves them from disk without asking anyone', async () => {
    const f = fakeUpstream();
    const c = cache(f);
    const root = (await c.tile('root.json')).toString();
    expect(root).not.toContain('session');
    expect(root).toContain('/v1/3dtiles/datasets/CgA/files/AbC_1.json');
    expect((await c.tile('datasets/CgA/files/AbC_1.json')).toString()).not.toContain('session');
    expect([...(await c.tile('datasets/CgA/files/Tile-9.glb'))]).toEqual([1, 2, 3]);
    expect(f.sessions).toBe(1);
    const asked = f.calls.length;

    // another server on the same disk (or this one after a restart) asks Google for nothing
    const again = new TileCache({ cacheDir: dirs[0]!, ionToken: 'ION', ionAsset: 1, rootDays: 30, sessionHours: 2.5, browserDays: 30, fetch: f.fetch });
    await again.tile('root.json');
    await again.tile('datasets/CgA/files/AbC_1.json');
    await again.tile('datasets/CgA/files/Tile-9.glb');
    expect(f.calls.length).toBe(asked);
    expect(again.stats).toMatchObject({ hits: 3, misses: 0, sessions: 0 });
  });

  it('a tile not on disk opens a session only then; many asking at once fetch it once', async () => {
    const f = fakeUpstream();
    const c = cache(f);
    await c.tile('root.json');
    await c.tile('datasets/CgA/files/AbC_1.json');
    await Promise.all([1, 2, 3, 4].map(() => c.tile('datasets/CgA/files/Tile-9.glb')));
    expect(f.calls.filter((u) => u.endsWith('Tile-9.glb'))).toHaveLength(1);
    expect(f.sessions).toBe(1);
    expect(f.calls.filter((u) => u.startsWith('api.cesium.com'))).toHaveLength(1);
    expect(await readFile(join(dirs[0]!, 'datasets/CgA/files/Tile-9.glb'))).toEqual(Buffer.from([1, 2, 3]));
  });

  it('shares its session with another server on the same disk', async () => {
    const f = fakeUpstream();
    const c = cache(f);
    await c.tile('root.json');
    const other = new TileCache({ cacheDir: dirs[0]!, ionToken: 'ION', ionAsset: 1, rootDays: 30, sessionHours: 2.5, browserDays: 30, fetch: f.fetch });
    await other.tile('datasets/CgA/files/AbC_1.json');
    expect(f.sessions).toBe(1);
  });

  it('fetches only tiles a tileset of ours names', async () => {
    const f = fakeUpstream();
    const c = cache(f);
    await c.tile('root.json');
    const asked = f.calls.length;
    await expect(c.tile('datasets/CgA/files/Elsewhere.glb')).rejects.toMatchObject({ status: 404 });
    await expect(c.tile('.state/session.json')).rejects.toMatchObject({ status: 400 });
    expect(f.calls.length).toBe(asked);
  });

  it('knows after a restart what its tilesets name, and learns it from a tileset another server put on the disk', async () => {
    const f = fakeUpstream();
    const c = cache(f);
    await c.tile('root.json');
    expect(c.stats.names).toBe(1);
    // a server that keeps no names (an older one) took the tileset in: nobody here has heard of its tile
    mkdirSync(join(dirs[0]!, 'datasets/CgA/files'), { recursive: true });
    writeFileSync(join(dirs[0]!, 'datasets/CgA/files/AbC_1.json'), stripSessions(CHILD_JSON));
    await expect(c.tile('datasets/CgA/files/Tile-9.glb')).rejects.toMatchObject({ status: 404 });
    // served from the disk, it names its tiles
    await c.tile('datasets/CgA/files/AbC_1.json');
    await vi.waitFor(() => expect(c.stats.names).toBe(2));
    expect([...(await c.tile('datasets/CgA/files/Tile-9.glb'))]).toEqual([1, 2, 3]);

    // the next server reads the names from their file
    rmSync(join(dirs[0]!, 'datasets/CgA/files/Tile-9.glb'));
    const next = new TileCache({ cacheDir: dirs[0]!, ionToken: 'ION', ionAsset: 1, rootDays: 30, sessionHours: 2.5, browserDays: 30, fetch: f.fetch });
    expect([...(await next.tile('datasets/CgA/files/Tile-9.glb'))]).toEqual([1, 2, 3]);
    expect(next.stats.names).toBe(2);
  });

  it('opens a new session when Google refuses a tile as stale, once for all, at most one a minute', async () => {
    const f = fakeUpstream();
    let now = 1e12;
    const c = cache(f, { now: () => now });
    await c.tile('root.json');
    await c.tile('datasets/CgA/files/AbC_1.json');
    // refused within the minute: no new session, asked again with the same one
    f.refuseOnce.add('/v1/3dtiles/datasets/CgA/files/Tile-9.glb');
    expect([...(await c.tile('datasets/CgA/files/Tile-9.glb'))]).toEqual([1, 2, 3]);
    expect(f.sessions).toBe(1);
    // later, refused again: one new session
    now += 5 * 60e3;
    await rmTile(dirs[0]!, 'datasets/CgA/files/Tile-9.glb');
    f.refuseOnce.add('/v1/3dtiles/datasets/CgA/files/Tile-9.glb');
    expect([...(await c.tile('datasets/CgA/files/Tile-9.glb'))]).toEqual([1, 2, 3]);
    expect(f.sessions).toBe(2);
  });

  it('uses a session for its hours, then opens a new one', async () => {
    const f = fakeUpstream();
    let now = 1e12;
    const c = cache(f, { now: () => now });
    await c.tile('root.json');
    now += 2 * 3600e3;
    await c.tile('datasets/CgA/files/AbC_1.json');
    expect(f.sessions).toBe(1);
    now += 3600e3;
    await c.tile('datasets/CgA/files/Tile-9.glb');
    expect(f.sessions).toBe(2);
  });

  it('fetches root.json again after its days, and keeps the old one when Google cannot be reached', async () => {
    const f = fakeUpstream();
    let now = Date.now();
    const c = cache(f, { now: () => now });
    await c.tile('root.json');
    now += 31 * 86400e3;
    await c.tile('root.json');
    expect(f.sessions).toBe(2);
    now += 31 * 86400e3;
    const down = cache(f, { now: () => now, cacheDir: dirs[0]!, fetch: (async () => new Response('down', { status: 500 })) as typeof fetch });
    expect((await down.tile('root.json')).toString()).toContain('AbC_1.json');
  });

  it('refuses paths that leave the cache, and works without a token only from disk', async () => {
    const f = fakeUpstream();
    const c = cache(f);
    await expect(c.tile('../secret.json')).rejects.toMatchObject({ status: 400 });
    await expect(c.tile('datasets//x.glb')).rejects.toMatchObject({ status: 400 });
    const none = cache(f, { ionToken: undefined });
    await expect(none.tile('root.json')).rejects.toMatchObject({ status: 503 });
    expect(f.calls).toHaveLength(0);
  });
});

async function rmTile(dir: string, path: string): Promise<void> {
  rmSync(join(dir, path), { force: true });
}

describe('how long a browser keeps a tile', () => {
  it('keeps a model for good and a tileset only a day (it names tiles only a disk that holds it knows)', () => {
    expect(cacheControl('datasets/a/files/x.glb', 30)).toBe(`public, max-age=${30 * 86400}, immutable`);
    // a tileset: a day in the browser, never kept by a cache in between (the CDN)
    expect(cacheControl('datasets/a/files/b.json', 30)).toBe('public, max-age=86400, s-maxage=0');
    expect(cacheControl('root.json', 30)).toBe('public, max-age=86400, s-maxage=0');
  });
});
