import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain script of the deploy, shared with scripts/cdn.mjs and caddyfile.mjs
import { addressesOf, cachePolicy, commentOf, distribution, maxSeconds, viewerPolicy } from '../server/deploy/cdnConfig.mjs';

interface Site {
  host: string;
  origin?: string;
  aliases?: string[];
}
const cfg = JSON.parse(readFileSync(new URL('../server/deploy/sites.json', import.meta.url), 'utf8')) as { sites: Site[]; cdn?: { maxDays: number; priceClass: string } };

describe('the CDN in front of a site (server/deploy/cdnConfig.mjs)', () => {
  const cdn = { maxDays: 7, priceClass: 'PriceClass_100' };
  const site = { host: 'game.example', origin: 'origin.game.example', aliases: ['game.example'] };
  const ids = { keep: 'KEEP', through: 'THROUGH', forward: 'FORWARD', viewer: 'VIEWER', certificate: 'arn:cert' };

  it('lets the origin decide how long an answer is kept, never longer than the days in sites.json', () => {
    const p = cachePolicy(cdn);
    expect(maxSeconds(cdn)).toBe(7 * 86400);
    expect(p.MaxTTL).toBe(7 * 86400);
    // an answer that says nothing is checked with the machine every time: a build's files have no version in their names
    expect(p.MinTTL).toBe(0);
    expect(p.DefaultTTL).toBe(0);
    // a piece of the map is another piece under another bake's id
    expect(p.ParametersInCacheKeyAndForwardedToOrigin.QueryStringsConfig.QueryStringBehavior).toBe('all');
  });

  it("answers on the site's host, asks the machine on its own name, and passes the line to the world straight through", () => {
    const d = distribution(site, cdn, ids);
    expect(d.Aliases.Items).toEqual(['game.example']);
    expect(d.Origins.Items[0].DomainName).toBe('origin.game.example');
    expect(d.Origins.Items[0].CustomOriginConfig.OriginProtocolPolicy).toBe('https-only');
    expect(d.DefaultCacheBehavior.CachePolicyId).toBe('KEEP');
    expect(d.CacheBehaviors.Items.map((b: { PathPattern: string; CachePolicyId: string; OriginRequestPolicyId: string }) => [b.PathPattern, b.CachePolicyId, b.OriginRequestPolicyId])).toEqual([
      ['/ws*', 'THROUGH', 'FORWARD'],
      ['/api/diag', 'THROUGH', 'VIEWER'],
    ]);
    // a save, a note that the tab was killed: the page posts too
    expect(d.DefaultCacheBehavior.AllowedMethods.Items).toContain('POST');
    // a server starting again is never remembered as down
    expect(d.CustomErrorResponses.Items.every((e: { ErrorCachingMinTTL: number }) => e.ErrorCachingMinTTL === 0)).toBe(true);
    expect(d.Comment).toBe(commentOf(site));
  });

  it("tells the machine who sent a browser's line of itself (their address and place), never the Host", () => {
    const p = viewerPolicy();
    const headers: string[] = p.HeadersConfig.Headers.Items;
    expect(p.HeadersConfig.HeaderBehavior).toBe('whitelist');
    expect(headers).toContain('CloudFront-Viewer-Address');
    expect(headers).toContain('User-Agent');
    expect(headers.map((h) => h.toLowerCase())).not.toContain('host');
    // CloudFront takes ten headers in a policy at most
    expect(headers.length).toBeLessThanOrEqual(10);
    expect(p.HeadersConfig.Headers.Quantity).toBe(headers.length);
  });

  it('keeps what is not ours to say when a distribution is brought up to date', () => {
    const d = distribution(site, cdn, ids, { CallerReference: 'first', Logging: { Enabled: false }, DefaultCacheBehavior: { TrustedKeyGroups: { Enabled: false, Quantity: 0 } } });
    expect(d.CallerReference).toBe('first');
    expect(d.Logging).toEqual({ Enabled: false });
    expect(d.DefaultCacheBehavior.TrustedKeyGroups).toEqual({ Enabled: false, Quantity: 0 });
    expect(d.DefaultCacheBehavior.CachePolicyId).toBe('KEEP');
  });

  it('the machine answers on its origin in place of the host a CDN took over, and on its aliases', () => {
    expect(addressesOf({ host: 'a.example' })).toEqual(['a.example']);
    expect(addressesOf({ host: 'a.example', aliases: ['b.example'] })).toEqual(['a.example', 'b.example']);
    expect(addressesOf({ host: 'a.example', origin: 'origin.a.example' })).toEqual(['origin.a.example']);
    expect(addressesOf(site)).toEqual(['origin.game.example', 'game.example']);
  });

  it('sites.json: a site behind the CDN has the days to keep, and an origin that is not its host', () => {
    for (const s of cfg.sites.filter((x) => x.origin)) {
      expect(cfg.cdn?.maxDays, s.host).toBeGreaterThan(0);
      expect(s.origin, s.host).not.toBe(s.host);
    }
  });
});
