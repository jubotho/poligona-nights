import { describe, expect, it } from 'vitest';
import { EARLIER, WHATS_NEW, latestVersions } from '../src/data/whatsNew';
import { parseLog, readVersions } from '../scripts/whatsnew/log';

const rec = (id: string, at: string, body: string): string => `${id}\x1f${at}\x1f${body}\x1e`;

describe("what's new on the start screen", () => {
  it('reads each commit\'s "Ново:" lines out of git\'s log, and skips those with nothing to tell', () => {
    const log =
      rec('aaa', '2026-12-18T10:00:00+02:00', 'Faster cars\n\nWhy.\n\nНово: Колите са по-бързи.\nНово: И по-шумни.\n\nCo-Authored-By: x') +
      '\n' + rec('bbb', '2026-12-18T09:00:00+02:00', 'Docs only\n\nНово: -\n') +
      '\n' + rec('ccc', '2026-12-18T08:00:00+02:00', 'Merge pull request #1\n');
    expect(parseLog(log)).toEqual([{ id: 'aaa', at: '2026-12-18T10:00:00+02:00', items: ['Колите са по-бързи.', 'И по-шумни.'] }]);
  });

  it('lists the newest versions first, from git and from before, each once', () => {
    const fromGit = [{ id: 'new1', at: '2027-01-01T10:00:00+02:00', items: ['Едно.'] }, { ...EARLIER[0]! }];
    const shown = latestVersions(fromGit);
    expect(shown).toHaveLength(WHATS_NEW.shown);
    expect(shown[0]!.id).toBe('new1');
    expect(new Set(shown.map((v) => v.id)).size).toBe(shown.length);
    for (let i = 1; i < shown.length; i++) expect(Date.parse(shown[i]!.at)).toBeLessThanOrEqual(Date.parse(shown[i - 1]!.at));
  });

  it('keeps every line short, in Bulgarian', () => {
    for (const v of [...EARLIER, ...readVersions(process.cwd(), 60)]) {
      for (const s of v.items) {
        expect(s.length, s).toBeLessThanOrEqual(WHATS_NEW.maxLine);
        expect(s, s).toMatch(/[а-яА-Я]/);
      }
    }
  });
});
