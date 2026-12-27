import { TEXT } from '../../data/text';
import { PICTURE_CHOICE } from '../../game/Album';
import type { AlbumPicture } from '../../game/Album';
import type { Slot } from '../../game/Slot';
import { takenAt } from '../Album';
import type { Album } from '../Album';
import { AMBER, CYAN, DISPLAY, MONO, PINK, UI, fit, rr } from './kit';
import type { HudKit } from './kit';

/** Sizes before the HUD's scale. */
const TOP = 62;
const GAP = 10;
const WIDTH = 1040;
/** Pictures in a row, fewer where one would be narrower than this (px); rows at most. */
const COLS = 4;
const NARROWEST = 130;
const ROWS = 3;
/** A picture's place in the grid is as tall as this of its width. */
const SHAPE = 0.62;
/** Left free at the bottom, for the line of frames a second (px). */
const UNDER = 24;
/** A finger's button is never lower than this (px). */
const FINGER = 44;

/**
 * The player's album over the pause screen (pause → АЛБУМ): every picture they took, newest
 * first; one pressed opens over the whole screen, with the ones beside it, СВАЛИ (a file, a
 * phone's share sheet) and ИЗТРИЙ (pressed twice). The view only: its buttons' choices go to
 * `slot.album`, the pictures come from the page's keeper of them (`render/Album.ts`).
 */
export class AlbumPage {
  constructor(
    private readonly k: HudKit,
    private readonly album: Album,
  ) {}

  draw(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const open = me.album.pictures.findIndex((p) => p.id === me.album.open);
    if (open >= 0) this.picture(c, me, w, h, open);
    else this.grid(c, me, w, h);
  }

  private grid(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const k = this.k,
      u = k.u,
      book = me.album,
      page = me.page;
    c.fillStyle = 'rgba(6,5,16,0.94)';
    c.fillRect(0, 0, w, h);
    const left = 20 + k.inset.l,
      right = w - 20 - k.inset.r;
    const pw = Math.min(WIDTH * u, right - left);
    const x0 = (left + right) / 2 - pw / 2,
      y0 = 10 + k.inset.t;
    c.font = `${46 * u}px ${DISPLAY}`;
    c.textAlign = 'left';
    for (const [dx, dy, color] of [[-3, 2, CYAN], [3, -2, PINK], [0, 0, '#ffffff']] as const) {
      c.fillStyle = color;
      c.fillText(TEXT.album.title, x0 + dx, y0 + 44 * u + dy);
    }
    const all = book.pictures;
    if (book.state === 'here') k.text(c, TEXT.album.count(all.length, book.max), x0 + pw, y0 + 42 * u, `800 ${20 * u}px ${MONO}`, AMBER, 'right', false);

    // as many as fit, a page of them at a time; the buttons right under
    const gap = GAP * u,
      top = y0 + TOP * u,
      bh = Math.max(44 * u, k.touch ? FINGER : 0);
    const room = h - k.inset.b - UNDER - bh - gap - top;
    const cols = Math.max(1, Math.min(COLS, Math.floor((pw + gap) / (NARROWEST + gap))));
    const cw = (pw - gap * (cols - 1)) / cols;
    const rows = Math.max(1, Math.min(ROWS, Math.floor((room + gap) / (cw * SHAPE + gap) + 0.15)));
    const ch = Math.min(cw * SHAPE, (room - gap * (rows - 1)) / rows);
    page.rows = rows * cols;
    const pages = Math.max(1, Math.ceil(all.length / page.rows));
    const first = Math.min(page.first, (pages - 1) * page.rows);
    all.slice(first, first + page.rows).forEach((p, i) => this.cell(c, me, p, x0 + (i % cols) * (cw + gap), top + Math.floor(i / cols) * (ch + gap), cw, ch));
    const foot = Math.min(h - k.inset.b - UNDER - bh, top + rows * (ch + gap));
    if (!all.length) {
      const words = book.state === 'loading' ? TEXT.album.loading : book.state === 'down' ? TEXT.album.down : TEXT.album.empty(k.touch);
      k.text(c, words, x0 + pw / 2, top + (foot - top) / 2, `${17 * u}px ${UI}`, 'rgba(255,255,255,0.75)', 'center', false);
    }

    let hx = x0;
    if (pages > 1) {
      const pb = Math.max(64 * u, k.touch ? FINGER : 0);
      k.button(c, me, 'page_prev', TEXT.achievements.prev, x0, foot, pb, bh, false);
      k.text(c, TEXT.achievements.page(Math.floor(first / page.rows) + 1, pages), x0 + pb + 40 * u, foot + bh / 2 + 6 * u, `700 ${15 * u}px ${MONO}`, '#ffffff', 'center', false);
      k.button(c, me, 'page_next', TEXT.achievements.next, x0 + pb + 80 * u, foot, pb, bh, false);
      hx = x0 + pb * 2 + 96 * u;
    }
    const back = 180 * u;
    const down = all.length > 0 && book.state === 'down';
    c.font = `${13 * u}px ${UI}`;
    if (all.length) k.text(c, fit(c, down ? TEXT.album.down : TEXT.album.hint(k.touch), x0 + pw - back - 14 * u - hx), hx, foot + bh / 2 + 5 * u, c.font, down ? AMBER : 'rgba(255,255,255,0.6)', 'left', false);
    k.button(c, me, 'page_back', TEXT.stats.back, x0 + pw - back, foot, back, bh, true);
  }

  /** A picture in the grid, filling its place, with when it was taken. */
  private cell(c: CanvasRenderingContext2D, me: Slot, p: AlbumPicture, x: number, y: number, w: number, h: number): void {
    const k = this.k,
      u = k.u,
      m = me.input.mouse;
    const hover = !k.touch && m.x >= x && m.x <= x + w && m.y >= y && m.y <= y + h;
    const image = this.album.small(p.id);
    c.save();
    rr(c, x, y, w, h, 8 * u);
    c.fillStyle = 'rgba(255,255,255,0.07)';
    c.fill();
    c.clip();
    if (image) {
      const s = Math.max(w / image.width, h / image.height);
      c.drawImage(image, x + (w - image.width * s) / 2, y + (h - image.height * s) / 2, image.width * s, image.height * s);
    }
    const strip = 22 * u;
    c.fillStyle = 'rgba(6,5,16,0.6)';
    c.fillRect(x, y + h - strip, w, strip);
    const words = p.state === 'kept' ? TEXT.album.when(takenAt(p.id)) : TEXT.album[p.state];
    c.font = `600 ${11.5 * u}px ${UI}`;
    k.text(c, fit(c, words, w - 12 * u), x + 7 * u, y + h - 7 * u, c.font, p.state === 'kept' ? 'rgba(255,255,255,0.9)' : AMBER, 'left', false);
    c.restore();
    rr(c, x, y, w, h, 8 * u);
    c.strokeStyle = hover ? '#ffffff' : 'rgba(255,255,255,0.25)';
    c.lineWidth = hover ? 2.5 : 1.2;
    c.stroke();
    me.ui.buttons.push({ id: PICTURE_CHOICE + p.id, rect: { x, y, w, h } });
  }

  /** One picture over the whole screen, and its buttons under it. */
  private picture(c: CanvasRenderingContext2D, me: Slot, w: number, h: number, i: number): void {
    const k = this.k,
      u = k.u,
      book = me.album,
      all = book.pictures,
      p = all[i]!;
    c.fillStyle = '#07060f';
    c.fillRect(0, 0, w, h);
    const left = 14 + k.inset.l,
      right = w - 14 - k.inset.r,
      top = 10 + k.inset.t;
    const bh = Math.max(44 * u, k.touch ? FINGER : 0),
      foot = h - k.inset.b - UNDER - bh;
    const { image, lost } = this.album.whole(p.id);
    const rw = right - left,
      rh = foot - 10 - top;
    if (image) {
      const s = Math.min(rw / image.width, rh / image.height);
      c.imageSmoothingQuality = 'high';
      c.drawImage(image, left + (rw - image.width * s) / 2, top + (rh - image.height * s) / 2, image.width * s, image.height * s);
    }
    if (lost) k.text(c, TEXT.album.notLoaded, w / 2, top + rh / 2, `600 ${15 * u}px ${UI}`, AMBER, 'center');

    const gap = 8 * u,
      narrow = Math.max(56 * u, k.touch ? FINGER : 0),
      wide = Math.min(150 * u, (rw - narrow * 2 - gap * 4) / 3.6);
    if (i > 0) k.button(c, me, 'picture_prev', TEXT.achievements.prev, left, foot, narrow, bh, false);
    if (i < all.length - 1) k.button(c, me, 'picture_next', TEXT.achievements.next, left + narrow + gap, foot, narrow, bh, false);
    const bx = right - wide * 3 - gap * 2,
      tx = left + narrow * 2 + gap * 2.5;
    c.font = `600 ${13 * u}px ${UI}`;
    const words = `${TEXT.album.when(takenAt(p.id))}${p.state === 'kept' ? '' : ` · ${TEXT.album[p.state]}`}`;
    k.text(c, fit(c, words, bx - tx - gap), tx, foot + bh / 2 + 5 * u, c.font, 'rgba(255,255,255,0.8)', 'left', false);
    k.button(c, me, 'picture_remove', book.sure ? TEXT.album.sure : TEXT.album.remove, bx, foot, wide, bh, false, 14);
    k.button(c, me, 'picture_save', TEXT.album.save, bx + wide + gap, foot, wide, bh, true);
    k.button(c, me, 'page_back', TEXT.stats.back, bx + (wide + gap) * 2, foot, wide, bh, false);
  }
}
