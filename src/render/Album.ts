import { ALBUM, PHOTO } from '../data/photo';
import { TEXT } from '../data/text';
import type { Slot } from '../game/Slot';
import { PageShelf, ServerShelf } from './albumShelf';
import type { Shelf } from './albumShelf';
import { BrowserRoom, NO_ROOM } from './albumWaiting';
import type { WaitingRoom } from './albumWaiting';
import { savePicture } from './savePicture';
import type { Saved } from './savePicture';

/** An open picture is unpacked this long on its long side (px), as long as a phone's own: its memory is small. */
const OPEN_LONG = 2400;

/** A picture to draw, once it has come. */
interface Shown {
  image: ImageBitmap | null;
  /** It did not come: not asked for again until the album is opened anew. */
  lost: boolean;
}

/** When a picture of the album was taken: its id begins with it. */
export function takenAt(id: string): Date {
  return new Date(Number(id.slice(0, 13)));
}

/** An id for a picture taken now (`ALBUM.id`). */
export function newPictureId(): string {
  let own = '';
  while (own.length < 8) own += Math.floor(Math.random() * 36).toString(36);
  return `${String(Date.now()).padStart(13, '0')}-${own}`;
}

/**
 * The keeper of the player's album on this page: gives each picture taken to the shelf
 * (the game server's once `sign`ed for the player who came in), again and again until it is
 * taken in, brings the pictures its page shows, and does what the page asks (`AlbumBook.take`).
 */
export class Album {
  private shelf: Shelf = new PageShelf();
  /** On the shelf, newest first, as last told. */
  private ids: string[] = [];
  private max: number = ALBUM.max;
  /** Pictures the shelf has not taken in: held here meanwhile, on their way or waiting. */
  private readonly held = new Map<string, { small: Blob; picture: Blob; sending: boolean }>();
  /** One picture is sent at a time. */
  private line: Promise<unknown> = Promise.resolve();
  /** Taken away by the player: an answer still on its way does not bring one back. */
  private readonly gone = new Set<string>();
  /** Keeps `held` over a page that loads itself again. */
  private room: WaitingRoom = NO_ROOM;
  private readonly smalls = new Map<string, Shown>();
  /** The one picture open, whole, and its file for saving. */
  private large: (Shown & { id: string; blob: Promise<Blob> }) | null = null;
  /** The player whose page it is, and whether their book is behind what is known here. */
  private me: Slot | null = null;
  private stale = false;
  /** What became of the last picture asked for (read by automated checks). */
  saved: Saved | null = null;

  /** Whose album it is: `name`, let in on this device with the key `device`. */
  sign(name: string, device: string): void {
    this.use(new ServerShelf(name, device), new BrowserRoom(name));
  }

  /** The album is on this shelf; what waited for it from an earlier page is sent. */
  use(shelf: Shelf, room: WaitingRoom): void {
    this.shelf = shelf;
    this.room = room;
    this.ids = [];
    this.forget();
    void room.all().then((waiting) => {
      if (shelf !== this.shelf) return;
      for (const p of waiting) if (!this.held.has(p.id) && !this.gone.has(p.id)) this.held.set(p.id, { small: p.small, picture: p.picture, sending: false });
      this.stale = true;
      if (this.me && waiting.length) this.sendWaiting(this.me);
    });
  }

  /** Once a rendered frame: what the page asked, and what it is told. */
  frame(me: Slot): void {
    if (this.me !== me) this.stale = true;
    this.me = me;
    for (const ask of me.album.take()) {
      if (ask.do === 'open') this.open(me);
      else if (ask.do === 'save') void this.save(me, ask.id);
      else void this.remove(me, ask.id);
    }
    // unpacked pictures are held only while they are looked at: a phone's memory is small
    if (me.page.open !== 'album' && (this.smalls.size || this.large)) this.forget();
    if (this.stale) this.tell(me);
  }

  /** A picture just taken goes in. */
  add(me: Slot, id: string, small: Blob, picture: Blob): void {
    this.held.set(id, { small, picture, sending: true });
    void this.room.put({ id, small, picture });
    this.stale = true;
    this.send(me, id, 0);
  }

  /** The small copy of a picture, for the grid; null until it has come. */
  small(id: string): ImageBitmap | null {
    let s = this.smalls.get(id);
    if (!s) {
      s = { image: null, lost: false };
      // (the longest held goes)
      if (this.smalls.size >= ALBUM.hold) this.drop(this.smalls.keys().next().value!);
      this.smalls.set(id, s);
      void this.unpack(s, this.held.get(id)?.small ?? this.shelf.get(id, true));
    }
    return s.image;
  }

  /** The picture whole; its small copy stands in for it until it has come. */
  whole(id: string): { image: ImageBitmap | null; lost: boolean } {
    if (this.large?.id !== id) {
      this.large?.image?.close();
      const blob = Promise.resolve(this.held.get(id)?.picture ?? this.shelf.get(id, false));
      const large: Shown & { id: string; blob: Promise<Blob> } = { id, blob, image: null, lost: false };
      this.large = large;
      const small = this.small(id);
      const size: ImageBitmapOptions = small && small.width < small.height ? { resizeHeight: OPEN_LONG } : { resizeWidth: OPEN_LONG };
      void this.unpack(large, blob, { ...size, resizeQuality: 'high' }).then(() => {
        // turned over while it was coming
        if (this.large !== large) large.image?.close();
      });
    }
    return { image: this.large!.image ?? this.small(id), lost: this.large!.lost };
  }

  private async unpack(into: Shown, blob: Blob | Promise<Blob>, how: ImageBitmapOptions = {}): Promise<void> {
    try {
      into.image = await createImageBitmap(await blob, how);
    } catch (err) {
      console.warn('[album] a picture did not come:', err);
      into.lost = true;
    }
  }

  private drop(id: string): void {
    this.smalls.get(id)?.image?.close();
    this.smalls.delete(id);
  }

  /** Nothing unpacked is held: another player's album, or the page opened anew. */
  private forget(): void {
    for (const id of [...this.smalls.keys()]) this.drop(id);
    this.large?.image?.close();
    this.large = null;
    this.stale = true;
  }

  private open(me: Slot): void {
    for (const [id, s] of this.smalls) if (s.lost) this.drop(id);
    this.large?.image?.close();
    this.large = null;
    this.list().then(
      () => {
        me.album.state = 'here';
        this.stale = true;
        this.sendWaiting(me);
      },
      (err: unknown) => {
        console.warn('[album] the server did not answer:', err);
        me.album.state = 'down';
        this.stale = true;
      },
    );
  }

  /** Asks the shelf what it holds. What was sent or taken away while it was answering counts over the answer. */
  private async list(): Promise<void> {
    const shelf = this.shelf;
    const before = new Set(this.ids);
    const { max, ids } = await shelf.list();
    if (shelf !== this.shelf) return;
    this.max = max;
    const since = this.ids.filter((id) => !before.has(id) && !ids.includes(id));
    this.ids = [...ids.filter((id) => !this.gone.has(id)), ...since].sort().reverse();
    // one whose answer was lost on the way is there
    for (const id of ids) this.letGo(id);
  }

  /** A picture the shelf has, or nobody wants, is held here no more. */
  private letGo(id: string): boolean {
    if (!this.held.delete(id)) return false;
    void this.room.remove(id);
    return true;
  }

  private send(me: Slot, id: string, tried: number): void {
    const shelf = this.shelf;
    this.line = this.line.then(async () => {
      const p = this.held.get(id);
      if (!p) return;
      const put = await shelf.put(id, p.small, p.picture).catch(() => 'later' as const);
      if (put === 'kept') {
        this.letGo(id);
        // (one taken away meanwhile: `remove` has the shelf let it go next in line)
        if (!this.ids.includes(id) && !this.gone.has(id)) this.ids = [id, ...this.ids].sort().reverse();
        this.stale = true;
        return;
      }
      if (put === 'full') {
        // how many it holds is known only once it was asked
        await this.list().catch(() => {});
        p.sending = false;
        this.stale = true;
        if (this.held.has(id)) me.messages.notify(TEXT.album.full(this.max), '#ffc233');
        return;
      }
      // again and again, told once
      if (tried === ALBUM.retry.length - 1) me.messages.notify(TEXT.album.later, '#ffc233');
      setTimeout(() => this.send(me, id, tried + 1), ALBUM.retry[Math.min(tried, ALBUM.retry.length - 1)]! * 1000);
    });
  }

  /** The pictures that wait are sent again: as many as there is room for, the oldest first. */
  private sendWaiting(me: Slot): void {
    let room = this.max - this.ids.length;
    for (const [id, p] of this.held) {
      if (p.sending || room-- <= 0) continue;
      p.sending = true;
      this.send(me, id, 0);
    }
  }

  private async save(me: Slot, id: string): Promise<void> {
    this.whole(id);
    const name = PHOTO.fileName(takenAt(id));
    let blob: Blob;
    try {
      blob = await this.large!.blob;
    } catch {
      me.messages.notify(TEXT.album.notLoaded, '#ff4d5e');
      return;
    }
    this.saved = await savePicture(blob, name);
    // it came too late for the press that asked for it; the next one has it at once
    if (this.saved === 'press') me.messages.notify(TEXT.album.pressAgain, '#ffc233');
    if (this.saved === 'downloaded') me.messages.notify(TEXT.album.saved(name), '#7ee081');
  }

  private async remove(me: Slot, id: string): Promise<void> {
    const shelf = this.shelf;
    this.gone.add(id);
    // one on its way may be there already, its answer lost: once it is sent, it is taken away there too
    if (this.letGo(id)) this.line = this.line.then(() => shelf.remove(id).catch(() => {}));
    else {
      try {
        await shelf.remove(id);
      } catch {
        this.gone.delete(id);
        me.messages.notify(TEXT.album.notRemoved, '#ff4d5e');
        return;
      }
    }
    this.ids = this.ids.filter((o) => o !== id);
    this.drop(id);
    me.album.removed(id);
    this.stale = true;
    me.messages.notify(TEXT.album.removed, '#28e0ff');
    this.sendWaiting(me);
  }

  private tell(me: Slot): void {
    this.stale = false;
    const held = [...this.held].map(([id, p]) => ({ id, state: p.sending ? ('sending' as const) : ('waiting' as const) }));
    me.album.max = this.max;
    me.album.pictures = [...held, ...this.ids.filter((id) => !this.held.has(id)).map((id) => ({ id, state: 'kept' as const }))].sort((a, b) => (a.id < b.id ? 1 : -1));
  }
}
