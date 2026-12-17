import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Pages that ended without a word (src/core/Breadcrumb.ts): a phone killed the tab while
 * its player was in the game. The next page of that browser says so here, once, and the
 * server writes a line in its log: which browser, how long it had played, what the view
 * was drawn at. Nothing is kept but the log line, and nothing says who the player was.
 */
const PATH = '/api/gone';
/** The most a page may say (bytes), and the most lines a minute from everyone together. */
const MAX_BYTES = 1024;
const PER_MINUTE = 30;

export class GoneLog {
  private minute = 0;
  private count = 0;
  /** Lines written since the server started. */
  total = 0;

  constructor(private readonly write: (line: string) => void = (line) => console.log(line)) {}

  async handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    if (new URL(req.url ?? '/', 'http://x').pathname !== PATH) return false;
    if (req.method !== 'POST') {
      res.writeHead(405).end();
      return true;
    }
    let body = '';
    for await (const chunk of req) {
      body += String(chunk);
      if (body.length > MAX_BYTES) {
        res.writeHead(413).end();
        return true;
      }
    }
    const said = tidy(body);
    const minute = Math.floor(Date.now() / 60000);
    if (minute !== this.minute) [this.minute, this.count] = [minute, 0];
    if (said && this.count++ < PER_MINUTE) {
      this.total++;
      this.write(`[gone] ${JSON.stringify({ ...said, browser: String(req.headers['user-agent'] ?? '').slice(0, 160) })}`);
    }
    res.writeHead(204, { 'Cache-Control': 'no-store' }).end();
    return true;
  }
}

/** Only short numbers, words and yes/no get into the log, under short names. */
export function tidy(body: string): Record<string, number | string | boolean> | null {
  let said: unknown;
  try {
    said = JSON.parse(body);
  } catch {
    return null;
  }
  if (!said || typeof said !== 'object' || Array.isArray(said)) return null;
  const out: Record<string, number | string | boolean> = {};
  for (const [k, v] of Object.entries(said).slice(0, 12)) {
    if (!/^[a-z]{1,12}$/i.test(k)) continue;
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.round(v * 10) / 10;
    else if (typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'string' && /^[\w .-]{0,24}$/.test(v)) out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}
