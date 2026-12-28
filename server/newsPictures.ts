import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';

/**
 * The pictures of the news (`/api/news/<name>.jpeg`), for Viber, which takes a picture only by
 * its address. The news program draws them into this folder (scripts/whatsnew/picture.ts).
 */
const PATH = /^\/api\/news\/([a-z0-9-]{1,40}\.jpeg)$/;

export class NewsPictures {
  constructor(private readonly dir: string | undefined) {}

  async handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const name = PATH.exec(new URL(req.url ?? '/', 'http://x').pathname)?.[1];
    if (!name) return false;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405).end();
      return true;
    }
    const picture = this.dir ? await readFile(join(this.dir, name)).catch(() => null) : null;
    if (!picture) {
      res.writeHead(404, { 'Cache-Control': 'no-store' }).end();
      return true;
    }
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': picture.length, 'Cache-Control': 'public, max-age=604800' }).end(req.method === 'HEAD' ? undefined : picture);
    return true;
  }
}
