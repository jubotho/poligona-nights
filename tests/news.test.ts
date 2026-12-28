import { mkdtempSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import jpeg from 'jpeg-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseLog } from '../scripts/whatsnew/log';
import type { Version } from '../scripts/whatsnew/log';
import { STYLE, draw, light } from '../scripts/whatsnew/picture';
import { toDiscord, toViber } from '../scripts/whatsnew/places';
import { NewsPictures } from '../server/newsPictures';
import { DAILY_ISSUES } from '../src/data/daily';
import { STYLES, newsMessages, paperMessages, untold } from '../scripts/whatsnew/news';

const NOW = Date.parse('2026-12-28T17:00:00Z');
const v = (id: string, at: string, ...items: string[]): Version => ({ id, at, items });

describe('what is new, in Discord and Viber', () => {
  const versions = [v('aaaaaaa1', '2026-12-28T12:00:00+02:00', 'Едно.'), v('bbbbbbb', '2026-12-20T12:00:00+02:00', 'Две.')];

  it('tells each version once, whatever length git writes its hash in, however old it is when it lands', () => {
    expect(untold(versions, ['aaaaaaa'], NOW).map((x) => x.id)).toEqual(['bbbbbbb']);
    expect(untold(versions, ['aaaaaaa', 'bbbbbbb'], NOW)).toEqual([]);
  });

  it('begins with the last day alone, not the whole history', () => {
    expect(untold(versions, null, NOW).map((x) => x.id)).toEqual(['aaaaaaa1']);
  });

  it('is one message: the day, each new thing once and told whole where more was said, where to play; nothing for no news', () => {
    const news = [{ ...v('a', '', 'Колите са *по-бързи*.', 'И по-шумни.'), more: ['Пробвай ги на <шосето>.', ''] }, v('b', '', 'И по-шумни.')];
    expect(newsMessages(news, NOW, 'https://example.test', STYLES.discord)).toEqual([
      '**Ново в играта · 28 декември**\n\n**Колите са \\*по-бързи\\*.**\nПробвай ги на \\<шосето\\>.\n\n• И по-шумни.\n\nИграй: <https://example.test>',
    ]);
    expect(newsMessages(news, NOW, 'https://example.test', STYLES.viber)).toEqual([
      '*Ново в играта · 28 декември*\n\n*Колите са по-бързи.*\nПробвай ги на <шосето>.\n\n• И по-шумни.\n\nИграй: https://example.test',
    ]);
    expect(newsMessages([], NOW, 'https://example.test', STYLES.discord)).toEqual([]);
  });

  it('is cut between two things into messages each place takes, with nothing lost', () => {
    const items = Array.from({ length: 120 }, (_, i) => `Ред ${i} ${'а'.repeat(55)}`);
    for (const style of [STYLES.discord, STYLES.viber]) {
      const said = newsMessages([{ ...v('a', '', ...items), more: items.map((_, i) => (i % 2 ? `Повече ${'б'.repeat(400)}` : '')) }], NOW, 'https://example.test', style);
      expect(said.length).toBeGreaterThan(1);
      for (const m of said) expect(m.length).toBeLessThanOrEqual(style.longest);
      expect(said.join('\n').match(/Ред \d+/g)).toHaveLength(120);
      expect(said.join('\n').match(/Повече/g)).toHaveLength(60);
    }
  });

  it('takes the line that tells a thing whole from under its own line', () => {
    const log = 'aaa\x1f2026-12-28T10:00:00+02:00\x1fTwo\n\nНово: Едно.\nНово: Две.\nПодробно: Две, цялото.\nКартинка: A cat.\n\x1e';
    expect(parseLog(log)).toEqual([{ id: 'aaa', at: '2026-12-28T10:00:00+02:00', items: ['Едно.', 'Две.'], more: ['', 'Две, цялото.'], scene: 'A cat.' }]);
  });
});

describe('what is told when', () => {
  it('says a restart is coming only when it is', () => {
    const news = [v('a', '', 'Едно.')];
    expect(newsMessages(news, NOW, 'https://example.test', STYLES.viber, 3)[0]).toContain('рестарт на сървъра след около 3 минути');
    expect(newsMessages(news, NOW, 'https://example.test', STYLES.viber)[0]).not.toContain('рестарт');
  });

  it("tells the paper's missions in a post of their own: each by its name, what it asks and what it was made up from", () => {
    const issue = DAILY_ISSUES.at(-1)!;
    for (const style of [STYLES.discord, STYLES.viber]) {
      const said = paperMessages(issue, 'https://example.test', style);
      const all = said.join('\n\n');
      for (const m of said) expect(m.length).toBeLessThanOrEqual(style.longest);
      expect(all).toContain('Мисиите на деня · ');
      expect(all).not.toContain('Ново в играта');
      for (const m of issue.missions) for (const s of [m.quest.title, m.quest.tagline, m.headline]) expect(all).toContain(style.plain(s));
    }
  });
});

describe('posting to Viber', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A Viber that answers `post` with each status of `said` in turn; what it was asked. */
  function viber(...said: number[]): { what: string; body: Record<string, unknown> }[] {
    const asked: { what: string; body: Record<string, unknown> }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
      const what = url.split('/').at(-1)!;
      asked.push({ what, body: JSON.parse(init.body) as Record<string, unknown> });
      const answer = what === 'get_account_info' ? { status: 0, members: [{ id: 'x', role: 'admin' }, { id: 'me', role: 'superadmin' }] } : { status: what === 'post' ? (said.shift() ?? 0) : 0, status_message: 'said' };
      return new Response(JSON.stringify(answer));
    });
    return asked;
  }

  it("posts in the owner's name, and sets the channel's webhook the first time it is missed", async () => {
    const asked = viber(10, 0, 0);
    await toViber('token', 'https://example.test/api/viber', ['едно', 'две']);
    expect(asked.map((a) => a.what)).toEqual(['get_account_info', 'post', 'set_webhook', 'post', 'post']);
    expect(asked[2]!.body).toEqual({ url: 'https://example.test/api/viber' });
    expect(asked[4]!.body).toEqual({ from: 'me', type: 'text', text: 'две' });
  });

  it('puts a short message under the picture, and a long one after it', async () => {
    const picture = { file: Buffer.from('x'), url: 'https://example.test/api/news/a.jpeg' };
    let asked = viber();
    await toViber('token', 'https://example.test/api/viber', ['едно'], picture, 768);
    expect(asked.slice(1).map((a) => a.body)).toEqual([{ from: 'me', type: 'picture', text: 'едно', media: picture.url }]);
    asked = viber();
    await toViber('token', 'https://example.test/api/viber', ['е'.repeat(800)], picture, 768);
    expect(asked.slice(1).map((a) => a.body.type)).toEqual(['picture', 'text']);
  });

  it('gives Discord the picture itself, once', async () => {
    const bodies: unknown[] = [];
    vi.stubGlobal('fetch', async (_: string, init: { body: unknown }) => (bodies.push(init.body), new Response('{}')));
    await toDiscord('https://example.test/hook', ['едно', 'две'], { file: Buffer.from('x'), url: '' });
    expect(bodies[0]).toBeInstanceOf(FormData);
    expect(typeof bodies[1]).toBe('string');
  });

  it('says so when Viber refuses, though it answers 200, and never tells the token', async () => {
    viber(2);
    await expect(toViber('token', 'https://example.test/api/viber', ['едно'])).rejects.toThrow('Viber answered 2 said');
  });
});

describe('the picture of the news', () => {
  it('is always of the one style and palette, and calls for a scene of its own', () => {
    for (const s of ['bold confident black outlines', 'cel shading', 'neon magenta', 'cyan from the other', 'HOUR AND SEASON', 'no badge', 'black hoodie', 'new every time', 'no weapons', 'No text']) expect(STYLE).toContain(s);
  });

  it('is drawn again when a car has a badge, goes out with it at the last, and never when it is bad', async () => {
    const run = async (...looks: object[]) => {
      let drawings = 0;
      vi.stubGlobal('fetch', async (url: string) => {
        const part = url.includes('image') ? { inlineData: { mimeType: 'image/jpeg', data: Buffer.from(`${++drawings}`).toString('base64') } } : { text: JSON.stringify(looks[drawings - 1]) };
        return new Response(JSON.stringify({ candidates: [{ content: { parts: [part] } }] }));
      });
      return (await draw('key', 'a scene')).toString();
    };
    const [badge, bad] = [{ badge: true }, { bad: true }];
    expect(await run(badge, {})).toBe('2');
    expect(await run(bad, badge, badge)).toBe('2');
    await expect(run(bad, bad, bad)).rejects.toThrow('no picture');
  });

  it('is made light enough for every place', () => {
    const data = Buffer.alloc(256 * 256 * 4, 255);
    for (let i = 0; i < data.length; i++) if (i % 4 < 3) data[i] = (i * 7919) % 251;
    const heavy = Buffer.from(jpeg.encode({ data, width: 256, height: 256 }, 100).data);
    expect(light(heavy, heavy.length)).toBe(heavy);
    expect(light(heavy, Math.round(heavy.length * 0.7)).length).toBeLessThanOrEqual(heavy.length * 0.7);
  });

  it('is shown by our server under its name alone', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'news-'));
    writeFileSync(join(dir, 'abc1234.jpeg'), 'picture');
    const ask = async (url: string): Promise<number> => {
      let status = -1;
      const res = { writeHead: (s: number) => ((status = s), res), end: () => res } as unknown as ServerResponse;
      await new NewsPictures(dir).handle({ url, method: 'GET' } as IncomingMessage, res);
      return status;
    };
    expect(await ask('/api/news/abc1234.jpeg')).toBe(200);
    expect(await ask('/api/news/other.jpeg')).toBe(404);
    expect(await ask('/api/news/../told.json')).toBe(-1);
    expect(await ask('/api/news/%2e%2e%2ftold.jpeg')).toBe(-1);
  });
});
