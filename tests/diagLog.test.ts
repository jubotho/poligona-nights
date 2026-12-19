import { Readable } from 'node:stream';
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';
import { describe, expect, it } from 'vitest';
import { DIAG } from '../src/data/diagnostics';
import { CloudLog, type LogEvent } from '../server/cloudLog';
import { DiagLog, tidyLine, viewerOf } from '../server/diagLog';

function ask(log: DiagLog, method: string, url: string, body = '', headers: IncomingHttpHeaders = {}, remote = '10.0.0.9'): Promise<number> {
  const req = Object.assign(Readable.from(body ? [body] : []), { method, url, headers, socket: { remoteAddress: remote } }) as unknown as IncomingMessage;
  let status = 0;
  const res = {
    writeHead(code: number) {
      status = code;
      return this;
    },
    end() {},
  } as unknown as ServerResponse;
  return log.handle(req, res).then((took) => (took ? status : -1));
}

/** What CloudFront tells the machine of a phone in Sofia. */
const SOFIA: IncomingHttpHeaders = {
  'user-agent': 'Mozilla/5.0 (Linux; Android 14; SM-S911B) Chrome/131',
  'accept-language': 'bg-BG,bg;q=0.9',
  'x-forwarded-for': '130.176.0.1',
  'cloudfront-viewer-address': '94.26.1.2:51234',
  'cloudfront-viewer-country': 'BG',
  'cloudfront-viewer-country-region': '22',
  'cloudfront-viewer-city': 'Sofia',
  'cloudfront-viewer-asn': '8866',
  'cloudfront-viewer-time-zone': 'Europe/Sofia',
  'cloudfront-is-mobile-viewer': 'true',
  'cloudfront-is-tablet-viewer': 'false',
};

const LINE = JSON.stringify({ v: 1, session: 'abc', fps: 58.123, busy: 0.4567, requests: { n: 31, kinds: { tiles: 25.5 } }, device: { gpu: 'Adreno (TM) 740', cores: 8 } });

describe("a browser's line of itself (server/diagLog.ts)", () => {
  it('tells who sent it by what the CDN says, else by the line in front, else the socket', () => {
    const v = viewerOf(SOFIA, '130.176.0.1');
    expect(v).toMatchObject({ ip: '94.26.1.2', country: 'BG', region: '22', city: 'Sofia', asn: 8866, tzCdn: 'Europe/Sofia', deviceCdn: 'mobile', acceptLang: 'bg-BG,bg;q=0.9' });
    expect(v.ua).toContain('SM-S911B');
    // an IPv6 address keeps its own colons, only the port goes
    expect(viewerOf({ 'cloudfront-viewer-address': '2a01:5a8:300::1:46532' }, undefined).ip).toBe('2a01:5a8:300::1');
    // no CDN in front (mp.poligona.net): Caddy's word for the browser
    expect(viewerOf({ 'x-forwarded-for': '94.26.1.3, 10.0.0.1' }, '127.0.0.1').ip).toBe('94.26.1.3');
    expect(viewerOf({}, '127.0.0.1')).toMatchObject({ ip: '127.0.0.1', country: null, deviceCdn: null });
    // brought by CloudFront without its word for the viewer: what stands in front is its edge, so no address is told
    expect(viewerOf({ via: '1.1 3f1c.cloudfront.net (CloudFront)', 'x-forwarded-for': '130.176.0.1' }, '127.0.0.1').ip).toBeNull();
    expect(viewerOf({ 'cloudfront-is-mobile-viewer': 'false', 'cloudfront-is-tablet-viewer': 'false' }, undefined).deviceCdn).toBe('desktop');
  });

  it('keeps only what a line may hold: short names, numbers, short words, a few deep', () => {
    expect(tidyLine(JSON.parse(LINE))).toEqual({ v: 1, session: 'abc', fps: 58.12, busy: 0.46, requests: { n: 31, kinds: { tiles: 25.5 } }, device: { gpu: 'Adreno (TM) 740', cores: 8 } });
    expect(tidyLine({ 'a b': 1, '<x>': 2, list: [1, 2], deep: { a: { b: { c: 1 } } }, long: 'x'.repeat(500), n: Infinity, ok: true, none: null })).toEqual({
      deep: { a: {} },
      long: 'x'.repeat(160),
      ok: true,
      none: null,
    });
    expect(tidyLine([1, 2])).toBeNull();
    expect(tidyLine('text')).toBeNull();
    expect(Object.keys(tidyLine(Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`k${i}`, i])))!).length).toBeLessThan(250);
  });

  it('writes it with who sent it and the site; what the browser says of itself cannot stand in for that', async () => {
    const lines: Record<string, unknown>[] = [];
    const log = new DiagLog((l) => lines.push(l), 'main');
    expect(await ask(log, 'POST', '/api/diag', JSON.stringify({ ...JSON.parse(LINE), ip: '1.1.1.1', site: 'fake' }), SOFIA)).toBe(204);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ v: 1, session: 'abc', fps: 58.12, ip: '94.26.1.2', city: 'Sofia', site: 'main', device: { gpu: 'Adreno (TM) 740' } });
    expect(await ask(log, 'GET', '/api/diag')).toBe(405);
    expect(await ask(log, 'POST', '/api/gone', LINE)).toBe(-1);
    // not a line: answered, never written
    expect(await ask(log, 'POST', '/api/diag', 'not json')).toBe(204);
    expect(lines).toHaveLength(1);
    expect(log.refused).toBe(1);
  });

  it('is not a way to fill the log: a line is short, so many a minute from one address and from all', async () => {
    let t = 0;
    const lines: unknown[] = [];
    const log = new DiagLog((l) => lines.push(l), 'main', () => t);
    expect(await ask(log, 'POST', '/api/diag', `{"note":"${'x'.repeat(DIAG.report.maxBytes)}"}`)).toBe(413);
    // counted in bytes: Cyrillic is two a letter
    expect(await ask(log, 'POST', '/api/diag', `{"note":"${'щ'.repeat(DIAG.report.maxBytes / 2)}"}`)).toBe(413);
    // short enough to send, too long to keep once tidied with what the server adds
    const wide = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`k${i}`, 'ж'.repeat(80)]));
    expect(Buffer.byteLength(JSON.stringify(wide))).toBeLessThan(DIAG.report.maxBytes);
    expect(await ask(log, 'POST', '/api/diag', JSON.stringify(wide))).toBe(204);
    expect(lines).toHaveLength(0);
    // (that line counted in the minute too: the rate is checked before a line is read)
    t = 60_000;
    for (let i = 0; i < DIAG.log.perAddress + 20; i++) await ask(log, 'POST', '/api/diag', LINE, {}, '10.0.0.1');
    expect(lines).toHaveLength(DIAG.log.perAddress);
    // lines with no address known count only against everyone's
    const edge = { via: '1.1 3f1c.cloudfront.net (CloudFront)', 'x-forwarded-for': '130.176.0.1' };
    for (let i = 0; i < DIAG.log.perAddress + 20; i++) await ask(log, 'POST', '/api/diag', LINE, edge);
    expect(lines).toHaveLength(2 * DIAG.log.perAddress + 20);
    for (let i = 0; i < DIAG.log.perMinute; i++) await ask(log, 'POST', '/api/diag', LINE, {}, `10.1.${i >> 8}.${i & 255}`);
    expect(lines).toHaveLength(DIAG.log.perMinute);
    // the next minute it takes them again
    t = 120_000;
    expect(await ask(log, 'POST', '/api/diag', LINE, {}, '10.0.0.1')).toBe(204);
    expect(lines).toHaveLength(DIAG.log.perMinute + 1);
  });
});

describe('the lines written to CloudWatch (server/cloudLog.ts)', () => {
  /** A sink that takes what it is given, or fails while `down`. */
  const sink = () => {
    const s = {
      made: 0,
      batches: [] as LogEvent[][],
      down: false,
      missing: false,
      async make() {
        if (s.down) throw new Error('no line');
        s.made++;
        s.missing = false;
      },
      refuse: 0,
      invalid: false,
      async put(events: LogEvent[]) {
        if (s.down) throw new Error('no line');
        if (s.missing) throw Object.assign(new Error('gone'), { name: 'ResourceNotFoundException' });
        if (s.invalid) throw Object.assign(new Error('bad batch'), { name: 'InvalidParameterException' });
        s.batches.push(events);
        return s.refuse;
      },
    };
    return s;
  };

  it('makes its stream once, then writes what waits in order, a batch at a time', async () => {
    let t = 1000;
    const s = sink();
    const log = new CloudLog(s, { every: 3600, keep: 100, perDay: 1e9, now: () => t });
    log.push({ a: 1 });
    t = 900; // a clock set back
    log.push({ a: 2 });
    await log.flush();
    expect(s.made).toBe(1);
    expect(s.batches).toHaveLength(1);
    expect(s.batches[0]!.map((e) => JSON.parse(e.message).a)).toEqual([1, 2]);
    expect(s.batches[0]!.map((e) => e.timestamp)).toEqual([1000, 1000]);
    await log.flush();
    expect(s.batches).toHaveLength(1);
    expect(log.written).toBe(2);
    await log.close();
  });

  it('keeps the lines while CloudWatch does not answer, up to its room, and makes a stream gone missing again', async () => {
    const s = sink();
    const log = new CloudLog(s, { every: 3600, keep: 3, perDay: 1e9, now: () => 0 });
    s.down = true;
    for (let i = 0; i < 5; i++) log.push({ i });
    await log.flush();
    expect(log.failures).toBe(1);
    expect(log.waiting).toBe(3);
    expect(log.dropped).toBe(2);
    s.down = false;
    await log.flush();
    expect(log.written).toBe(3);
    s.missing = true;
    log.push({ i: 9 });
    await log.flush();
    expect(log.waiting).toBe(1);
    await log.flush();
    expect(s.made).toBe(2);
    expect(log.waiting).toBe(0);
    await log.close();
  });

  it('never runs up the bill: past the bytes of a day it drops the lines, and takes them again the next day', async () => {
    let t = 0;
    const s = sink();
    const line = { x: 'y'.repeat(100) };
    const each = JSON.stringify(line).length + 26;
    const log = new CloudLog(s, { every: 3600, keep: 1000, perDay: each * 10, now: () => t });
    for (let i = 0; i < 15; i++) log.push(line);
    expect(log.waiting).toBe(10);
    expect(log.dropped).toBe(5);
    t = 86400_000;
    log.push(line);
    expect(log.waiting).toBe(11);
    await log.close();
  });

  it('never sticks on a batch CloudWatch will not take: a day at most in one, too old dropped, one refused for good dropped', async () => {
    let t = 0;
    const s = sink();
    const log = new CloudLog(s, { every: 3600, keep: 1000, perDay: 1e9, now: () => t });
    log.push({ a: 1 });
    t = 20 * 3600_000;
    log.push({ a: 2 });
    t = 25 * 3600_000;
    log.push({ a: 3 });
    await log.flush();
    // the first and second within a day, the third in a batch of its own
    expect(s.batches.map((b) => b.length)).toEqual([2, 1]);
    // lines that waited past what CloudWatch takes (14 days) go unsent
    log.push({ a: 4 });
    t += 14 * 86400_000;
    log.push({ a: 5 });
    await log.flush();
    expect(s.batches.at(-1)!.map((e) => JSON.parse(e.message).a)).toEqual([5]);
    expect(log.dropped).toBe(1);
    // a batch it refuses for good is dropped, and the lines after it still go
    s.invalid = true;
    log.push({ a: 6 });
    await log.flush();
    expect(log.waiting).toBe(0);
    expect(log.dropped).toBe(2);
    s.invalid = false;
    // the lines it turned away inside a batch it took are counted as dropped, not written
    s.refuse = 1;
    log.push({ a: 7 });
    log.push({ a: 8 });
    const before = log.written;
    await log.flush();
    expect(log.written - before).toBe(1);
    expect(log.dropped).toBe(3);
    await log.close();
  });
});
