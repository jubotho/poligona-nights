/** A picture the server has not taken in yet. */
export interface Waiting {
  id: string;
  small: Blob;
  picture: Blob;
}

/** Where such pictures are kept meanwhile. None of it throws: a browser that keeps nothing (a private window) only forgets them with the page. */
export interface WaitingRoom {
  all(): Promise<Waiting[]>;
  put(p: Waiting): Promise<void>;
  remove(id: string): Promise<void>;
}

const STORE = 'pictures';
/** One left for so long (ms) by a player who never came back on this browser is let go. */
const OLD = 30 * 24 * 3600 * 1000;

/**
 * The browser's own store (IndexedDB), for the pictures of the player `name`: the page loads
 * itself again whenever its line to the server is lost, which is just when a picture could not be sent.
 */
export class BrowserRoom implements WaitingRoom {
  private db: Promise<IDBDatabase> | null = null;

  constructor(private readonly name: string) {}

  async all(): Promise<Waiting[]> {
    const rows = (await this.run('readonly', (s) => s.getAll() as IDBRequest<(Waiting & { name: string })[]>)) ?? [];
    for (const r of rows) if (Date.now() - Number(r.id.slice(0, 13)) > OLD) void this.run('readwrite', (s) => s.delete([r.name, r.id]));
    return rows.filter((r) => r.name === this.name);
  }

  async put(p: Waiting): Promise<void> {
    await this.run('readwrite', (s) => s.put({ name: this.name, id: p.id, small: p.small, picture: p.picture }));
  }

  async remove(id: string): Promise<void> {
    await this.run('readwrite', (s) => s.delete([this.name, id]));
  }

  private open(): Promise<IDBDatabase> {
    return (this.db ??= new Promise((done, fail) => {
      const r = indexedDB.open('poligona.album', 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: ['name', 'id'] });
      r.onsuccess = () => done(r.result);
      r.onerror = () => fail(r.error ?? new Error('no store'));
    }));
  }

  private async run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
    try {
      const db = await this.open();
      return await new Promise<T>((done, fail) => {
        const r = work(db.transaction(STORE, mode).objectStore(STORE));
        r.onsuccess = () => done(r.result);
        r.onerror = () => fail(r.error ?? new Error('not done'));
      });
    } catch (err) {
      console.warn('[album] the browser keeps nothing:', err);
      return null;
    }
  }
}

/** For a game with no server: its album goes with the page, and nothing waits. */
export const NO_ROOM: WaitingRoom = { all: () => Promise.resolve([]), put: () => Promise.resolve(), remove: () => Promise.resolve() };
