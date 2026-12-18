import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runImport } from '../scripts/places/main';
import { readStore } from '../scripts/places/store';
import { PlaceStore } from '../server/places';
import { fakeSources, NO_GAP } from './placesFixture';

describe('/api/places', () => {
  const dir = mkdtempSync(join(tmpdir(), 'places-api-'));
  const db = join(dir, 'places', 'places.sqlite');
  beforeAll(async () => {
    process.env.GOOGLE_PLACES_KEY = 'test-key';
    await runImport({ data: dir, offline: false, budget: 1000, dollars: 20, refresh: false, google: true, fetch: fakeSources().fetch, log: () => {}, gapMs: NO_GAP });
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('serves the store read-only: nearby, one place, the area in pages', async () => {
    const store = new PlaceStore({ db });
    const ask = async (url: string): Promise<{ status: number; body: Record<string, unknown> }> => {
      let status = 0;
      let text = '';
      const res = {
        writeHead: (s: number) => {
          status = s;
          return res;
        },
        end: (b?: string) => {
          text = b ?? '';
        },
      };
      const handled = await store.handle({ url, method: 'GET' } as never, res as never);
      expect(handled).toBe(true);
      return { status, body: text ? (JSON.parse(text) as Record<string, unknown>) : {} };
    };
    const n1 = readStore(db).records.find((p) => p.id === 'n1')!;
    const nearBy = await ask(`/api/places/near?x=${n1.x}&y=${n1.y}&r=250&kind=pharmacy,supermarket`);
    expect(nearBy.status).toBe(200);
    expect((nearBy.body.places as { id: string }[]).map((p) => p.id)).toEqual(['n1', 'n2']);
    expect((nearBy.body.places as { metres: number }[])[0].metres).toBe(0);
    const open = await ask(`/api/places/near?x=${n1.x}&y=${n1.y}&r=2000&group=food`);
    expect((open.body.places as { id: string }[]).map((p) => p.id)).toEqual(['gGC']);
    const one = await ask('/api/places/place/n2');
    expect((one.body as { name: string }).name).toBe('Лидл');
    expect((await ask('/api/places/place/n999')).status).toBe(404);
    const page = await ask('/api/places/all?page=1&size=4');
    expect(page.body.total).toBe(6);
    expect((page.body.places as unknown[]).length).toBe(2);
    expect((await ask('/api/places/near?x=abc&y=0')).status).toBe(400);
    expect((await ask('/api/places/meta')).body.places).toBe(6);
    const progress = await ask('/api/places/progress');
    expect(progress.status).toBe(200);
    expect(progress.body.finished).toBeTruthy();
    expect((progress.body.counts as { places: number }).places).toBe(6);
    expect(await store.handle({ url: '/v1/3dtiles/root.json', method: 'GET' } as never, {} as never)).toBe(false);
    store.close();
  });


  it('answers 503 without a store, so the game falls back to its baked map', async () => {
    const store = new PlaceStore({ db: join(dir, 'none.sqlite') });
    let status = 0;
    const res = { writeHead: (s: number) => ((status = s), res), end: () => {} };
    expect(await store.handle({ url: '/api/places/meta', method: 'GET' } as never, res as never)).toBe(true);
    expect(status).toBe(503);
    expect(store.available).toBe(false);
  });
});
