import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * The address Viber wants of a channel before anything can be posted there by a program
 * (`set_webhook`, scripts/whatsnew/places.ts): it asks once whether the address is there, and has
 * to hear 200. Nothing it says is read or kept.
 */
const PATH = '/api/viber';

export function viberHook(req: IncomingMessage, res: ServerResponse): boolean {
  if (new URL(req.url ?? '/', 'http://x').pathname !== PATH) return false;
  // what it sends is let run out unread
  req.resume();
  res.writeHead(req.method === 'POST' ? 200 : 405, { 'Cache-Control': 'no-store' }).end();
  return true;
}
