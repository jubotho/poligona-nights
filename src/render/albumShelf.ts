import { ALBUM } from '../data/photo';

/** What a shelf said of a picture given to it: kept, no room in the album, or not now (try again). */
export type Put = 'kept' | 'full' | 'later';

/** Where an album's pictures are kept. A call that gets no answer throws. */
export interface Shelf {
  list(): Promise<{ max: number; ids: string[] }>;
  put(id: string, small: Blob, picture: Blob): Promise<Put>;
  get(id: string, small: boolean): Promise<Blob>;
  remove(id: string): Promise<void>;
}

/** The game server's (`server/album.ts`), for the player `name` on this device (`device`: the key it was given for that name). */
export class ServerShelf implements Shelf {
  private readonly headers: Record<string, string>;

  constructor(name: string, device: string) {
    this.headers = { 'x-album-player': encodeURIComponent(name), 'x-album-device': device };
  }

  async list(): Promise<{ max: number; ids: string[] }> {
    const r = await this.ask('GET', '');
    const said = (await r.json()) as { max: number; pictures: { id: string }[] };
    return { max: said.max, ids: said.pictures.map((p) => p.id) };
  }

  async put(id: string, small: Blob, picture: Blob): Promise<Put> {
    const r = await fetch(`/api/album/${id}`, {
      method: 'PUT', cache: 'no-store', signal: AbortSignal.timeout(120_000),
      headers: { ...this.headers, 'x-album-small': String(small.size), 'Content-Type': 'application/octet-stream' },
      body: new Blob([small, picture]),
    });
    return r.ok ? 'kept' : r.status === 409 ? 'full' : 'later';
  }

  async get(id: string, small: boolean): Promise<Blob> {
    return (await this.ask('GET', `/${id}${small ? '/small' : ''}`)).blob();
  }

  async remove(id: string): Promise<void> {
    await this.ask('DELETE', `/${id}`);
  }

  private async ask(method: string, rest: string): Promise<Response> {
    const r = await fetch(`/api/album${rest}`, { method, headers: this.headers, cache: 'no-store', signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error(`album: ${method} answered ${r.status}`);
    return r;
  }
}

/** The page's own, for a game with no server behind it (automated runs, `?solo=1`): gone with the page. */
export class PageShelf implements Shelf {
  private readonly kept = new Map<string, { small: Blob; picture: Blob }>();

  list(): Promise<{ max: number; ids: string[] }> {
    return Promise.resolve({ max: ALBUM.max, ids: [...this.kept.keys()].sort().reverse() });
  }

  put(id: string, small: Blob, picture: Blob): Promise<Put> {
    if (this.kept.size >= ALBUM.max) return Promise.resolve('full');
    this.kept.set(id, { small, picture });
    return Promise.resolve('kept');
  }

  get(id: string, small: boolean): Promise<Blob> {
    const p = this.kept.get(id);
    return p ? Promise.resolve(small ? p.small : p.picture) : Promise.reject(new Error(`album: no picture ${id}`));
  }

  remove(id: string): Promise<void> {
    this.kept.delete(id);
    return Promise.resolve();
  }
}
