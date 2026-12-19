import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

/** The browser's tile cache (public/google-tiles-sw.js), run against a fake service-worker world. */
function worker(answer: (url: string) => number, asked: { url: string; cache?: string }[] = []) {
  const stores = new Map<string, Map<string, Response>>();
  const open = (name: string): Map<string, Response> => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name)!;
  };
  const cacheOf = (m: Map<string, Response>) => ({
    match: async (k: string | Request) => m.get(typeof k === 'string' ? k : k.url)?.clone(),
    put: async (k: string, r: Response) => void m.set(new URL(k, 'https://poligona.net').href, r),
    delete: async (k: string | Request) => m.delete(typeof k === 'string' ? k : k.url),
    keys: async () => [...m.keys()].map((u) => new Request(u)),
  });
  const listeners: Record<string, (e: unknown) => void> = {};
  const self = {
    location: { href: 'https://poligona.net/google-tiles-sw.js?days=30' },
    registration: { scope: 'https://poligona.net/' },
    clients: { claim: async () => {} },
    skipWaiting: () => {},
    addEventListener: (type: string, f: (e: unknown) => void) => (listeners[type] = f),
  };
  const caches = {
    open: async (name: string) => cacheOf(open(name)),
    delete: async (name: string) => stores.delete(name),
  };
  const fetch = async (req: Request, init?: RequestInit) => {
    asked.push({ url: new URL(req.url).pathname, cache: init?.cache });
    return new Response(`tile ${req.url}`, { status: answer(req.url) });
  };
  runInNewContext(readFileSync('public/google-tiles-sw.js', 'utf8'), { self, caches, fetch, URL, Headers, Response, Request, Date, Number, String });

  /** One request through the worker, and everything it set off. */
  const get = async (path: string): Promise<number> => {
    const waits: Promise<unknown>[] = [];
    let answered: Promise<Response> | null = null;
    listeners.fetch({ request: new Request(`https://poligona.net${path}`), respondWith: (p: Promise<Response>) => (answered = p), waitUntil: (p: Promise<unknown>) => waits.push(p) });
    const res = await answered!;
    await Promise.all(waits);
    await Promise.all(waits); // what the first ones queued
    return res.status;
  };
  const kept = () => [...(stores.values().next().value ?? new Map()).keys()].map((u) => new URL(u).pathname).filter((p) => !p.startsWith('/__'));
  /** What the worker tells the diagnostics panel. */
  const counts = (): { hits: number; misses: number; bytes: number } => {
    let out = { hits: -1, misses: -1, bytes: -1 };
    listeners.message({ data: 'diag', ports: [{ postMessage: (m: typeof out) => (out = m) }] });
    return out;
  };
  return { get, kept, counts };
}

describe('the browser tile cache', () => {
  it('tells the diagnostics panel the tiles it answered itself and the ones it asked our server for', async () => {
    const w = worker(() => 200);
    await w.get('/v1/3dtiles/datasets/a/files/x.glb');
    await w.get('/v1/3dtiles/datasets/a/files/x.glb');
    await w.get('/v1/3dtiles/datasets/a/files/y.glb');
    expect(w.counts()).toMatchObject({ hits: 1, misses: 2 });
  });

  it('keeps what our server gave', async () => {
    const w = worker(() => 200);
    await w.get('/v1/3dtiles/root.json');
    await w.get('/v1/3dtiles/datasets/a/files/x.glb');
    expect(w.kept().sort()).toEqual(['/v1/3dtiles/datasets/a/files/x.glb', '/v1/3dtiles/root.json']);
  });

  it('forgets its tilesets when our server does not know a tile they name (a new disk)', async () => {
    let known = true;
    const w = worker(() => (known ? 200 : 404));
    await w.get('/v1/3dtiles/root.json');
    await w.get('/v1/3dtiles/datasets/a/files/b.json');
    await w.get('/v1/3dtiles/datasets/a/files/x.glb');
    known = false;
    expect(await w.get('/v1/3dtiles/datasets/a/files/y.glb')).toBe(404);
    // the tiles stay (they are what they are); the tilesets that named the unknown tile go
    expect(w.kept()).toEqual(['/v1/3dtiles/datasets/a/files/x.glb']);
  });

  it('asks our server itself for a tileset, past the HTTP cache an old machine filled', async () => {
    const asked: { url: string; cache?: string }[] = [];
    const w = worker(() => 200, asked);
    await w.get('/v1/3dtiles/datasets/a/files/b.json');
    await w.get('/v1/3dtiles/datasets/a/files/x.glb');
    expect(asked).toEqual([
      { url: '/v1/3dtiles/datasets/a/files/b.json', cache: 'no-store' },
      { url: '/v1/3dtiles/datasets/a/files/x.glb', cache: undefined },
    ]);
  });
});
