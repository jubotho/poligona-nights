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
  private ws: WebSocket;
  private handlers: ((msg: ServerMsg) => void)[] = [];

  constructor(url = NetClient.defaultUrl()) {
    this.ws = new WebSocket(url);
    // a hidden page draws no frames: say now and then that it is still here
    const ping = setInterval(() => this.send({ t: 'ping' }), 5000);
    this.ws.onopen = () => (this.status = 'open');
    this.ws.onclose = () => {
      this.status = 'closed';
      clearInterval(ping);
    };
    this.ws.onerror = () => (this.status = 'closed');
    this.ws.onmessage = (e: MessageEvent) => {
      if (typeof e.data !== 'string') return;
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

  /** Resolves when the line closes (at once if it is closed). */
  closed(): Promise<void> {
    if (this.status === 'closed') return Promise.resolve();
    return new Promise((done) => this.ws.addEventListener('close', () => done(), { once: true }));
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
