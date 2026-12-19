import { Readable } from 'node:stream';
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';
import type { DiagLog } from '../server/diagLog';

/** A browser's line posted to a `DiagLog`: what it answered (-1: not its address). */
export function ask(log: DiagLog, method: string, url: string, body = '', headers: IncomingHttpHeaders = {}, remote = '10.0.0.9'): Promise<number> {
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
export const SOFIA: IncomingHttpHeaders = {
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
