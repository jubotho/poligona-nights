// What the CDN in front of a site (CloudFront) is told, as plain objects: built here, where
// it can be tested (tests/cdn.test.ts), and sent by scripts/cdn.mjs.
//
// One rule for everything a site answers: the origin's own Cache-Control decides how long
// the CDN keeps an answer, and never longer than `cdn.maxDays` (sites.json). So what is
// kept and for how long is said in one place, by the machine: Caddy's headers
// (caddyfile.mjs) and the game server's (server/tiles.ts, mapFiles.ts, places.ts). An
// answer that says nothing is checked with the machine every time it is asked for (the
// CDN still hands out the bytes it holds when the machine says they have not changed).
// Only the line to the world (`/ws`) goes straight through, and so do the browsers' lines of
// themselves (`/api/diag`, server/diagLog.ts), with who sent them as only the CDN knows: the
// address, the country and city, the network (`viewerPolicy`).

/** The cache policy's name in the account: one for all sites. */
export const POLICY_NAME = 'poligona-origin-decides';
/** The distribution of a site is found again by this comment. */
export const commentOf = (site) => `poligona: ${site.host}`;
/** The longest the CDN keeps anything, seconds. */
export const maxSeconds = (cdn) => Math.round(cdn.maxDays * 86400);

export function cachePolicy(cdn) {
  return {
    Name: POLICY_NAME,
    Comment: `The origin's Cache-Control decides, at most ${cdn.maxDays} days; an answer that says nothing is checked every time`,
    MinTTL: 0,
    DefaultTTL: 0,
    MaxTTL: maxSeconds(cdn),
    ParametersInCacheKeyAndForwardedToOrigin: {
      EnableAcceptEncodingGzip: true,
      EnableAcceptEncodingBrotli: true,
      HeadersConfig: { HeaderBehavior: 'none' },
      CookiesConfig: { CookieBehavior: 'none' },
      // a piece of the map is asked for under its bake's id (`?v=`): part of what is kept
      QueryStringsConfig: { QueryStringBehavior: 'all' },
    },
  };
}

/** The policy that passes the viewer on to the machine (`/api/diag`): its name in the account, one for all sites. */
export const VIEWER_POLICY_NAME = 'poligona-viewer';
/**
 * What the machine hears of the viewer on `/api/diag`, behind the CDN: their browser, and what
 * the CDN knows of them (ten at most). Not Host: the machine answers on its own name.
 */
export const VIEWER_HEADERS = [
  'User-Agent',
  'Accept-Language',
  'CloudFront-Viewer-Address',
  'CloudFront-Viewer-Country',
  'CloudFront-Viewer-Country-Region',
  'CloudFront-Viewer-City',
  'CloudFront-Viewer-ASN',
  'CloudFront-Viewer-Time-Zone',
  'CloudFront-Is-Mobile-Viewer',
  'CloudFront-Is-Tablet-Viewer',
];

export function viewerPolicy() {
  return {
    Name: VIEWER_POLICY_NAME,
    Comment: "The viewer's browser and what CloudFront knows of them (address, place, network), for the browsers' lines of themselves",
    HeadersConfig: { HeaderBehavior: 'whitelist', Headers: { Quantity: VIEWER_HEADERS.length, Items: VIEWER_HEADERS } },
    CookiesConfig: { CookieBehavior: 'none' },
    QueryStringsConfig: { QueryStringBehavior: 'none' },
  };
}

const METHODS = ['GET', 'HEAD', 'OPTIONS', 'PUT', 'POST', 'PATCH', 'DELETE'];
/** Answers of the machine that are never kept as errors: a server starting again is back in seconds. */
const NEVER_KEPT = [404, 500, 502, 503, 504];

/**
 * A site's distribution. `ids`: `keep` (the cache policy above), `through` (the managed
 * policy that keeps nothing), `forward` (the managed policy that passes the viewer's
 * headers on, all but Host: the machine answers on its own name), `viewer` (the policy
 * above), `certificate` (the host's, in us-east-1). `base`: the distribution as it stands, when there is one; what is
 * not ours to say stays as it is.
 */
export function distribution(site, cdn, ids, base = {}) {
  const behaviour = (policy, request = ids.forward) => ({
    TargetOriginId: 'machine',
    ViewerProtocolPolicy: 'redirect-to-https',
    AllowedMethods: { Quantity: METHODS.length, Items: METHODS, CachedMethods: { Quantity: 2, Items: ['GET', 'HEAD'] } },
    Compress: true,
    CachePolicyId: policy,
    OriginRequestPolicyId: request,
  });
  return {
    ...base,
    CallerReference: base.CallerReference ?? `poligona-${site.host}`,
    Comment: commentOf(site),
    Enabled: true,
    Aliases: { Quantity: 1, Items: [site.host] },
    PriceClass: cdn.priceClass,
    HttpVersion: 'http2and3',
    IsIPV6Enabled: true,
    Origins: {
      Quantity: 1,
      Items: [
        {
          Id: 'machine',
          DomainName: site.origin,
          OriginPath: '',
          CustomHeaders: { Quantity: 0 },
          CustomOriginConfig: {
            HTTPPort: 80,
            HTTPSPort: 443,
            OriginProtocolPolicy: 'https-only',
            OriginSslProtocols: { Quantity: 1, Items: ['TLSv1.2'] },
            // a tile the machine does not hold yet is fetched from Google first (server/tiles.ts: 20 s at most)
            OriginReadTimeout: 30,
            OriginKeepaliveTimeout: 60,
          },
          ConnectionAttempts: 3,
          ConnectionTimeout: 10,
        },
      ],
    },
    DefaultCacheBehavior: { ...base.DefaultCacheBehavior, ...behaviour(ids.keep) },
    CacheBehaviors: {
      Quantity: 2,
      Items: [
        { PathPattern: '/ws*', ...behaviour(ids.through) },
        { PathPattern: '/api/diag', ...behaviour(ids.through, ids.viewer) },
      ],
    },
    CustomErrorResponses: {
      Quantity: NEVER_KEPT.length,
      Items: NEVER_KEPT.map((code) => ({ ErrorCode: code, ResponsePagePath: '', ResponseCode: '', ErrorCachingMinTTL: 0 })),
    },
    ViewerCertificate: {
      ACMCertificateArn: ids.certificate,
      SSLSupportMethod: 'sni-only',
      MinimumProtocolVersion: 'TLSv1.2_2021',
      CloudFrontDefaultCertificate: false,
    },
  };
}

/** The names a site's machine answers on itself: its origin when a CDN stands in front, else its host; and its aliases. */
export const addressesOf = (site) => [...new Set([site.origin ?? site.host, ...(site.aliases ?? [])])];
