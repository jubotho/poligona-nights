import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ImageryLayer, MAX_PARALLEL, PREFETCH_MAX } from '../src/render/ImageryLayer';
import type { ImageryManifest, TileRange } from '../src/world/Imagery';

/** A manifest with the given levels (z → tile range), round the map's centre. */
function manifest(levels: Record<string, TileRange>): ImageryManifest {
  return { version: 1, source: 'test', attribution: 'test', tileSize: 256, levels };
}

/** The district's photos: about a hundred tiles in their two coarsest levels. */
const DISTRICT = manifest({
  '15': { x0: 18510, x1: 18514, y0: 12080, y1: 12084 },
  '16': { x0: 37020, x1: 37028, y0: 24160, y1: 24168 },
  '17': { x0: 74041, x1: 74057, y0: 48321, y1: 48336 },
});
/** All of Sofia's: 480 and 1794 tiles in the two coarsest (they were all asked for at once). */
const CITY = manifest({
  '15': { x0: 18497, x1: 18520, y0: 12069, y1: 12088 },
  '16': { x0: 36995, x1: 37040, y0: 24139, y1: 24177 },
  '17': { x0: 73990, x1: 74080, y0: 48278, y1: 48354 },
});

type Answer = 'ok' | 404 | 'drop';

/** A fetch whose answers come only when the test says, and what it was asked for. */
function fakeFetch(answer: (url: string) => Answer) {
  const asked: string[] = [];
  const open: (() => void)[] = [];
  vi.stubGlobal('fetch', (url: string) => {
    asked.push(url);
    return new Promise((resolve, reject) => {
      open.push(() => {
        const a = answer(url);
        if (a === 'drop') reject(new TypeError('Failed to fetch'));
        else resolve({ ok: a === 'ok', status: a === 'ok' ? 200 : a, blob: async () => new Blob() });
      });
    });
  });
  vi.stubGlobal('createImageBitmap', async () => ({ close() {} }));
  return {
    asked,
    /** Answer every request on its way, and let the answers be read. */
    async answerAll() {
      for (const done of open.splice(0)) done();
      for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
    },
  };
}

describe('ImageryLayer: never more than a few tiles on their way', () => {
  beforeEach(() => vi.unstubAllGlobals());
  afterEach(() => vi.unstubAllGlobals());

  it("loads a district's coarse levels up front, a few at a time", async () => {
    const net = fakeFetch(() => 'ok');
    const layer = new ImageryLayer(DISTRICT, '/');
    expect(net.asked).toHaveLength(0); // nothing before the first frame
    let most = 0;
    for (let f = 0; f < 200; f++) {
      layer.beginFrame();
      most = Math.max(most, layer.inFlight);
      await net.answerAll();
    }
    expect(most).toBeLessThanOrEqual(MAX_PARALLEL);
    expect(net.asked).toHaveLength(25 + 81); // the two coarsest, not the third
    expect(net.asked[0]).toMatch(/imagery\/15\//); // coarsest first
  });

  it("asks for none of a city's thousands up front, and only a few of what a view wants at once", async () => {
    expect(480).toBeGreaterThan(PREFETCH_MAX);
    const net = fakeFetch(() => 'ok');
    const layer = new ImageryLayer(CITY, '/');
    layer.beginFrame();
    expect(net.asked).toHaveLength(0);
    // a view that wants a lot of tiles at once
    for (let x = 37000; x < 37040; x++) for (let y = 24140; y < 24150; y++) layer.request(16, x, y);
    let most = 0;
    for (let f = 0; f < 10; f++) {
      for (let x = 37000; x < 37040; x++) for (let y = 24140; y < 24150; y++) layer.request(16, x, y);
      layer.beginFrame();
      most = Math.max(most, layer.inFlight);
      await net.answerAll();
    }
    expect(most).toBeLessThanOrEqual(MAX_PARALLEL);
    expect(net.asked.length).toBe(10 * MAX_PARALLEL);
  });

  it('asks again later for a tile that failed on the way, never for one the server does not have', async () => {
    let drop = true;
    const net = fakeFetch((url) => (url.includes('16/37001_') ? 404 : drop ? 'drop' : 'ok'));
    const layer = new ImageryLayer(CITY, '/');
    const ask = async () => {
      layer.request(16, 37000, 24140);
      layer.request(16, 37001, 24140);
      layer.beginFrame();
      await net.answerAll();
    };
    await ask();
    expect([...net.asked].sort()).toEqual(['/imagery/16/37000_24140.jpg', '/imagery/16/37001_24140.jpg']);
    drop = false;
    for (let f = 0; f < 60; f++) await ask();
    expect(net.asked).toHaveLength(2); // waits before asking again
    for (let f = 0; f < 120; f++) await ask();
    expect(net.asked.filter((u) => u.includes('37000_'))).toHaveLength(2);
    expect(net.asked.filter((u) => u.includes('37001_'))).toHaveLength(1);
    expect(layer.request(16, 37000, 24140)).not.toBeNull();
  });
});
