import type { Slot } from './Slot';

/** A picture of the album, as its page shows it. */
export interface AlbumPicture {
  /** `ALBUM.id`: begins with when it was taken. */
  id: string;
  /** With the server, on its way there, or not taken in (yet). */
  state: 'kept' | 'sending' | 'waiting';
}

/** What the page asks of the album's keeper (`render/Album.ts`). */
export type AlbumAsk = { do: 'open' } | { do: 'save'; id: string } | { do: 'remove'; id: string };

/** A picture in the grid is a button. */
export const PICTURE_CHOICE = 'picture:';

/**
 * The player's album over the pause screen (pause → АЛБУМ, `render/hud/AlbumPage.ts`): which
 * picture is open, and what its buttons ask. The view only, like the rest of `PausePage`: the
 * pictures are fetched, sent, saved and taken away by the page's keeper of them
 * (`render/Album.ts`), which tells `pictures` and `state` and takes the `asks`.
 */
export class AlbumBook {
  /** Newest first. */
  pictures: AlbumPicture[] = [];
  /** The list is being asked for, is here, or the server did not answer. */
  state: 'loading' | 'here' | 'down' = 'loading';
  /** The most it holds. */
  max = 0;
  /** The picture open over the whole screen (`''`: the grid). */
  open = '';
  /** ИЗТРИЙ was pressed once: once more takes the picture away. */
  sure = false;
  private asked: AlbumAsk[] = [];

  constructor(private readonly s: Slot) {}

  /** The page was opened: the list is asked for anew. */
  enter(): void {
    this.close();
    if (this.state === 'down') this.state = 'loading';
    this.asked.push({ do: 'open' });
  }

  /** From the open picture back to the grid; false when none was open. */
  close(): boolean {
    const was = this.open !== '';
    this.open = '';
    this.sure = false;
    return was;
  }

  /** A button's choice; false when it is none of the album's. */
  choose(choice: string): boolean {
    if (choice.startsWith(PICTURE_CHOICE)) this.show(choice.slice(PICTURE_CHOICE.length));
    else if (choice === 'picture_prev') this.turn(-1);
    else if (choice === 'picture_next') this.turn(1);
    else if (choice === 'picture_save') {
      if (this.open) this.asked.push({ do: 'save', id: this.open });
      this.sure = false;
    } else if (choice === 'picture_remove') {
      if (this.open && this.sure) this.asked.push({ do: 'remove', id: this.open });
      this.sure = this.open !== '' && !this.sure;
    } else return false;
    return true;
  }

  /** A picture is gone: the one that came after it is open in its place, or the grid. */
  removed(id: string): void {
    const i = this.pictures.findIndex((p) => p.id === id);
    if (i < 0) return;
    this.pictures.splice(i, 1);
    if (this.open === id) this.show(this.pictures[Math.min(i, this.pictures.length - 1)]?.id ?? '');
  }

  /** What was asked since last time, once. */
  take(): AlbumAsk[] {
    if (!this.asked.length) return NONE;
    const asked = this.asked;
    this.asked = [];
    return asked;
  }

  private show(id: string): void {
    this.open = this.pictures.some((p) => p.id === id) ? id : '';
    this.sure = false;
    // the grid comes back at the page this one is on
    const i = this.pictures.findIndex((p) => p.id === this.open);
    const page = this.s.page;
    if (i >= 0) page.first = Math.floor(i / page.rows) * page.rows;
  }

  private turn(by: number): void {
    const i = this.pictures.findIndex((p) => p.id === this.open);
    const next = this.pictures[i + by];
    if (i >= 0 && next) this.show(next.id);
  }
}

const NONE: AlbumAsk[] = [];
