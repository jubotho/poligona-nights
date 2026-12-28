// What a site lets its players do: read by the server from the site list (server/site.ts).
import { describe, expect, it } from 'vitest';
import SITES from '../server/deploy/sites.json';
import { siteRules } from '../server/site';

describe("a site's rules", () => {
  it('players skip the hour only on a site to try things on, never on the game\'s own address', () => {
    const main = SITES.sites.find((s) => s.branch === 'main')!;
    expect(siteRules(main.port).freeHour).toBe(false);
    expect(SITES.sites.filter((s) => siteRules(s.port).freeHour).map((s) => s.branch)).toEqual(['multiplayer']);
    // a server that is no site: a developer's, a test's
    expect(siteRules(1).freeHour).toBe(false);
  });
});
