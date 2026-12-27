import { describe, expect, it } from 'vitest';
import type { Version } from '../scripts/whatsnew/log';
import { newsMessages, untold } from '../scripts/whatsnew/news';

const NOW = Date.parse('2026-12-28T17:00:00Z');
const v = (id: string, at: string, ...items: string[]): Version => ({ id, at, items });

describe("the day's news in Discord", () => {
  const versions = [v('aaaaaaa1', '2026-12-28T12:00:00+02:00', 'Едно.'), v('bbbbbbb', '2026-12-20T12:00:00+02:00', 'Две.')];

  it('tells each version once, whatever length git writes its hash in, however old it is when it lands', () => {
    expect(untold(versions, ['aaaaaaa'], NOW).map((x) => x.id)).toEqual(['bbbbbbb']);
    expect(untold(versions, ['aaaaaaa', 'bbbbbbb'], NOW)).toEqual([]);
  });

  it('begins with the last day alone, not the whole history', () => {
    expect(untold(versions, null, NOW).map((x) => x.id)).toEqual(['aaaaaaa1']);
  });

  it('is one message: the day, a line each (the same line once), where to play; nothing for no news', () => {
    const said = newsMessages([v('a', '', 'Колите са *по-бързи*.', 'И по-шумни.'), v('b', '', 'И по-шумни.')], NOW, 'https://example.test');
    expect(said).toEqual(['**Ново в играта · 28 декември**\n• Колите са \\*по-бързи\\*.\n• И по-шумни.\n\nИграй: <https://example.test>']);
    expect(newsMessages([], NOW, 'https://example.test')).toEqual([]);
  });

  it('is cut between lines into messages Discord takes, with nothing lost', () => {
    const items = Array.from({ length: 120 }, (_, i) => `Ред ${i} ${'а'.repeat(55)}`);
    const said = newsMessages([v('a', '', ...items)], NOW, 'https://example.test');
    expect(said.length).toBeGreaterThan(1);
    for (const m of said) expect(m.length).toBeLessThanOrEqual(2000);
    expect(said.join('\n').split('\n').filter((l) => l.startsWith('• '))).toHaveLength(120);
  });
});
