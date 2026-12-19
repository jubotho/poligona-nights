import type { ClientMsg, ServerMsg } from './protocol';

export type NetStatus = 'connecting' | 'open' | 'closed';

/**
 * The browser's line to the game server (`/ws` on the page's own site): JSON messages
 * both ways (`protocol.ts`). The only place the client touches a WebSocket.
 */
export class NetClient {
  status: NetStatus = 'connecting';
  /** Why the line closed, when the server said ('full'…), else ''. */
  reason = '';
  /** Characters heard and sent over the line since it opened (its JSON: about its bytes), for the diagnostics panel. */
  heardChars = 0;
  sentChars = 0;
  /** When the server was last heard (ms, `performance.now()`): a line that says nothing for long is dead. */
  heardAt = performance.now();
  private ws: WebSocket;
  private handlers: ((msg: ServerMsg) => void)[] = [];
  private ended: (() => void)[] = [];

  constructor(url = NetClient.defaultUrl()) {
    this.ws = new WebSocket(url);
    // a hidden page draws no frames: say now and then that it is still here
    const ping = setInterval(() => this.send({ t: 'ping' }), 5000);
    this.ws.onopen = () => (this.status = 'open');
    this.ws.onclose = () => {
      clearInterval(ping);
      this.end();
    };
    this.ws.onerror = () => this.end();
    this.ws.onmessage = (e: MessageEvent) => {
      if (typeof e.data !== 'string') return;
      this.heardAt = performance.now();
      this.heardChars += e.data.length;
      let msg: ServerMsg;
      try {
        msg = JSON.parse(e.data) as ServerMsg;
      } catch {
        return;
      }
      if (msg.t === 'refused') this.reason = msg.reason;
      for (const h of this.handlers) h(msg);
    };
  }

  /** `/ws` next to the page: wss on https, ws on http (the dev server proxies it). */
  static defaultUrl(): string {
    const u = new URL(`${import.meta.env.BASE_URL}ws`, location.href);
    u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
    return u.href;
  }

  onMessage(h: (msg: ServerMsg) => void): void {
    this.handlers.push(h);
  }

  /** Resolves once the line is open (false if it never opens). */
  opened(): Promise<boolean> {
    if (this.status !== 'connecting') return Promise.resolve(this.status === 'open');
    return new Promise((done) => {
      this.ws.addEventListener('open', () => done(true), { once: true });
      this.ws.addEventListener('close', () => done(false), { once: true });
    });
  }

  /** Resolves when the line closes or is dropped (at once if it is closed). */
  closed(): Promise<void> {
    if (this.status === 'closed') return Promise.resolve();
    return new Promise((done) => this.ended.push(done));
  }

  /**
   * Given up on: a line the browser still calls open but that says nothing (a phone's page
   * frozen in the background, its socket dropped by the server with no word that reached it).
   * Closed now, without waiting for the browser to agree.
   */
  drop(): void {
    this.ws.close();
    this.end();
  }

  private end(): void {
    if (this.status === 'closed' && !this.ended.length) return;
    this.status = 'closed';
    for (const done of this.ended.splice(0)) done();
  }

  send(msg: ClientMsg): void {
    if (this.ws.readyState !== WebSocket.OPEN) return;
    const text = JSON.stringify(msg);
    this.sentChars += text.length;
    this.ws.send(text);
  }

  close(): void {
    this.ws.close();
  }
}
