import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';
import { DIAG } from '../src/data/diagnostics';

/**
 * What every browser tells of itself every few seconds (`render/DiagReport.ts`: its frames,
 * GPU, memory, requests, tiles, line, device and player), with who asked as this server sees
 * them: the address, the browser, and where the CDN in front says the line comes from
 * (CloudFront's `CloudFront-Viewer-*` headers, which the managed policy the site's CDN asks
 * the machine with passes on: server/deploy/cdnConfig.mjs). Each line
 * goes, as one JSON event, to `write` (CloudWatch Logs on the machine: server/cloudLog.ts;
 * nowhere in development). A line is checked for shape and size before it is kept; so many
 * a minute at most from everyone together, and from one address.
 */
const PATH = DIAG.report.to;

/** Where a line comes from, as the request says: the address, the browser and what the CDN knows of them. */
export function viewerOf(h: IncomingHttpHeaders, remote: string | undefined): Record<string, string | number | null> {
  const one = (name: string, n = 80): string | null => {
    const v = h[name];
    const s = Array.isArray(v) ? v[0] : v;
    return s ? s.slice(0, n) : null;
  };
  // CloudFront's own word for the viewer, "address:port" (an IPv6 address has colons of its own); a
  // request it brought without that word has only its edge's address in front (Caddy's): none is told
  const cdn = one('cloudfront-viewer-address');
  const viaCdn = /cloudfront/i.test(one('via', 200) ?? '');
  const ip = cdn ? cdn.slice(0, cdn.lastIndexOf(':')) || null : viaCdn ? null : one('x-forwarded-for')?.split(',')[0]?.trim() || remote || null;
  const is = (name: string): boolean => one(`cloudfront-is-${name}-viewer`) === 'true';
  const asn = Number(one('cloudfront-viewer-asn'));
  return {
    ip,
    ua: one('user-agent', 400),
    acceptLang: one('accept-language', 60),
    country: one('cloudfront-viewer-country', 4),
    region: one('cloudfront-viewer-country-region', 8),
    city: one('cloudfront-viewer-city', 60),
    asn: Number.isFinite(asn) && asn > 0 ? asn : null,
    tzCdn: one('cloudfront-viewer-time-zone', 40),
    // what the CDN makes of the browser
    deviceCdn: one('cloudfront-is-mobile-viewer') === null ? null : is('mobile') ? 'mobile' : is('tablet') ? 'tablet' : 'desktop',
  };
}

const KEY = /^[A-Za-z][A-Za-z0-9]{0,23}$/;
/** How deep a line may nest, and how many values it may hold in all. */
const DEPTH = 3;
const VALUES = 200;

/**
 * Only what a line is meant to hold: short names, numbers, short words, yes/no, null, and
 * objects of them a few deep; anything else is left out. Null when it is no object at all.
 */
export function tidyLine(said: unknown): Record<string, unknown> | null {
  let left = VALUES;
  const tidy = (v: unknown, depth: number): unknown => {
    if (left-- <= 0) return undefined;
    if (v === null || typeof v === 'boolean') return v;
    if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 100) / 100 : undefined;
    if (typeof v === 'string') return v.slice(0, 160);
    if (typeof v !== 'object' || Array.isArray(v) || depth >= DEPTH) return undefined;
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      if (!KEY.test(k)) continue;
      const t = tidy(x, depth + 1);
      if (t !== undefined) out[k] = t;
    }
    return out;
  };
  if (!said || typeof said !== 'object' || Array.isArray(said)) return null;
  return tidy(said, 0) as Record<string, unknown>;
}

/** A body past this is not read on (bytes): the line is refused all the same. */
const DRAIN = 65536;

/** The line as it is kept: what the browser said, tidied, then who sent it and the site; null when it is no line or too long. */
function lineOf(body: string, from: Record<string, unknown>, site: string): Record<string, unknown> | null {
  let said: unknown = null;
  try {
    said = JSON.parse(body);
  } catch {
    return null;
  }
  const tidy = tidyLine(said);
  if (!tidy) return null;
  // what the browser says of itself cannot stand in for what the server sees
  const line = { ...tidy, ...from, site };
  return Buffer.byteLength(JSON.stringify(line)) <= DIAG.log.maxLine ? line : null;
}

export class DiagLog {
  private minute = 0;
  private count = 0;
  private readonly byAddress = new Map<string, number>();
  /** Lines taken, and those turned away (too many, or not a line), since the server started. */
  taken = 0;
  refused = 0;

  /**
   * `write`: where a line goes (null: nowhere, only counted). `site`: the site it is (the
   * branch), on every line.
   */
  constructor(
    private readonly write: ((line: Record<string, unknown>) => void) | null,
    private readonly site: string,
    private readonly now: () => number = Date.now,
  ) {}

  async handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    if (new URL(req.url ?? '/', 'http://x').pathname !== PATH) return false;
    if (req.method !== 'POST') {
      res.writeHead(405).end();
      return true;
    }
    // the body read whole (a line too long is answered once it has come), in bytes; one far too long is cut off
    const chunks: Buffer[] = [];
    let bytes = 0;
    for await (const chunk of req as AsyncIterable<Buffer | string>) {
      const b = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      bytes += b.length;
      if (bytes <= DIAG.report.maxBytes) chunks.push(b);
      else if (bytes > DRAIN) break;
    }
    if (bytes > DIAG.report.maxBytes) {
      this.refused++;
      res.writeHead(413).end();
      return true;
    }
    const from = viewerOf(req.headers, req.socket.remoteAddress);
    const line = this.room(typeof from.ip === 'string' ? from.ip : null) ? lineOf(Buffer.concat(chunks).toString('utf8'), from, this.site) : null;
    if (line) {
      this.taken++;
      this.write?.(line);
    } else this.refused++;
    res.writeHead(204, { 'Cache-Control': 'no-store' }).end();
    return true;
  }

  /** Room for one more line this minute, from everyone and from this address (none known: only everyone's). */
  private room(ip: string | null): boolean {
    const minute = Math.floor(this.now() / 60000);
    if (minute !== this.minute) {
      this.minute = minute;
      this.count = 0;
      this.byAddress.clear();
    }
    const mine = ip === null ? 0 : (this.byAddress.get(ip) ?? 0);
    if (this.count >= DIAG.log.perMinute || mine >= DIAG.log.perAddress) return false;
    this.count++;
    if (ip !== null) this.byAddress.set(ip, mine + 1);
    return true;
  }
}
