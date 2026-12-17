import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { describe, expect, it } from 'vitest';
import { GoneLog, tidy } from '../server/gone';

function ask(log: GoneLog, method: string, url: string, body = ''): Promise<number> {
  const req = Object.assign(Readable.from(body ? [body] : []), { method, url, headers: { 'user-agent': 'TestPhone/1' } }) as unknown as IncomingMessage;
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

describe('a page that ended without a word (server/gone.ts)', () => {
  it('keeps only short numbers, words and yes/no', () => {
    expect(tidy('{"step":2,"fps":31.26,"touch":true,"played":412,"note":"ok"}')).toEqual({ step: 2, fps: 31.3, touch: true, played: 412, note: 'ok' });
    expect(tidy('{"name":"<script>","deep":{"a":1},"a b":1,"n":1e999}')).toBeNull();
    expect(tidy('not json')).toBeNull();
    expect(tidy('[1,2]')).toBeNull();
  });

  it('writes one line for it, with the browser, and answers nothing else', async () => {
    const lines: string[] = [];
    const log = new GoneLog((l) => lines.push(l));
    expect(await ask(log, 'POST', '/api/gone', '{"step":3,"played":95}')).toBe(204);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('[gone]');
    expect(JSON.parse(lines[0]!.slice(7))).toEqual({ step: 3, played: 95, browser: 'TestPhone/1' });
    expect(await ask(log, 'GET', '/api/gone')).toBe(405);
    expect(await ask(log, 'GET', '/api/places/near')).toBe(-1);
  });

  it('is not a way to fill the log', async () => {
    const lines: string[] = [];
    const log = new GoneLog((l) => lines.push(l));
    expect(await ask(log, 'POST', '/api/gone', `{"note":"${'x'.repeat(2000)}"}`)).toBe(413);
    for (let i = 0; i < 100; i++) await ask(log, 'POST', '/api/gone', '{"step":1}');
    expect(lines.length).toBeLessThanOrEqual(30);
    expect(lines.length).toBeGreaterThan(0);
  });
});
