import { clamp01 } from '../../core/math';
import { getCharacter } from '../../data/characters';
import { QUESTS } from '../../data/quests';
import { TEXT } from '../../data/text';
import type { Slot } from '../../game/Slot';
import type { Banner } from '../../game/types';
import { artImage } from '../artImage';
import { DISPLAY, UI, fit, rr } from './kit';
import type { HudKit } from './kit';

/** The button under the picture as a player comes in, in pixels; on a screen lower than `low` it stands beside the words, so the picture stays large. */
const GO = { wide: 260, tall: 50, gap: 10, low: 520, beside: 170 };

type Words = Pick<Banner, 'title' | 'subtitle' | 'color'>;

/**
 * The painted picture a banner comes with: a mission's cover on the whole screen, or its good end
 * as a card over the street (whoever ends a mission may still be driving). The picture is what
 * matters (the owner): it is shown whole, nothing is ever cut off it or written over it, and the
 * banner's words are small, in a strip under it. It fades by itself, a cover at a press too
 * (`UiState.artShut`); until the picture has come, or if it never does, the plain banner tells
 * the same words.
 *
 * As a player comes in, the cover of the mission they have come to is a page of its own, after
 * the paper (`page`): it stays until they press the button under it.
 */
export class StoryArt {
  /** How much of it is seen, 0..1, for the fade after a press. */
  private seen = 1;
  private at = 0;

  /** The picture last put out of focus (`haze`), and its dots. */
  private hazeOf: HTMLImageElement | null = null;
  private readonly dots = document.createElement('canvas');

  constructor(private readonly k: HudKit) {}

  /** False when there is nothing to draw: the banner is a plain one, or its picture has not come. */
  draw(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): boolean {
    const k = this.k,
      b = me.messages.banner;
    const dt = Math.max(0, k.t - this.at);
    this.at = k.t;
    // a mission's pictures are asked for while its giver talks, so they are here when it starts and ends
    for (const q of QUESTS) {
      const offered = me.dialog.active && q.offer === me.dialog.tree?.id;
      if (q.cover && offered) artImage(q.cover);
      if (q.finale && (offered || q.id === me.quests.active?.def.id)) artImage(q.finale);
    }
    if (!b?.art) {
      this.seen = 1;
      return false;
    }
    const img = artImage(b.art);
    if (!img) return false;
    const shut = me.ui.artShut === b.art;
    if (shut) this.seen = Math.max(0, this.seen - dt / 0.3);
    const age = k.t - b.born;
    const a = clamp01(age / 0.25) * clamp01((b.life - age) / 0.6) * this.seen;
    if (a <= 0) return shut;
    c.save();
    c.globalAlpha = a;
    if (b.show === 'cover') {
      const strip = 40 * k.u;
      const { y, iw } = this.whole(c, img, w, h, strip);
      this.words(c, b, w / 2, y, this.wordsRoom(iw, w), strip);
    }
    else this.card(c, img, b, age, w, h);
    c.restore();
    return true;
  }

  /** The mission the player has come to, before play starts: its cover, its words small under it, and the button on. */
  page(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const k = this.k,
      q = me.page.story;
    c.fillStyle = '#080514';
    c.fillRect(0, 0, w, h);
    const low = h < GO.low;
    // a phone has no room for the words on one line: they are never cut here, but stand on two
    const two = low || w < 700 * k.u;
    const strip = low ? GO.tall + 2 * GO.gap : (two ? 58 : 40) * k.u;
    const foot = low ? strip : strip + GO.tall + GO.gap;
    const img = q?.cover ? artImage(q.cover) : null;
    // until the picture has come its words and the button stand where they will be under it
    const { y, iw } = img ? this.whole(c, img, w, h, foot) : { y: h - k.inset.b - foot, iw: w };
    const goW = low ? GO.beside : Math.min(GO.wide, w - 24);
    const room = this.wordsRoom(iw, w) - (low ? goW + 2 * GO.gap : 0);
    const left = (w - room - (low ? goW + 2 * GO.gap : 0)) / 2;
    if (q) {
      const b = { title: q.title.toUpperCase(), subtitle: q.tagline, color: getCharacter(q.giver).color };
      if (two) this.twoLines(c, b, left + room / 2, y + strip / 2, room);
      else this.words(c, b, left + room / 2, y, room, strip);
    }
    k.button(c, me, 'page_back', TEXT.daily.toGame, low ? left + room + 2 * GO.gap : (w - goW) / 2, y + (low ? GO.gap : strip), goW, GO.tall, true, 20 / k.u);
  }

  /** The same words on two lines round the height `mid`, the second as small as the room asks. */
  private twoLines(c: CanvasRenderingContext2D, b: Words, x: number, mid: number, room: number): void {
    const u = this.k.u;
    this.k.text(c, b.title, x, mid - 3 * u, `${21 * u}px ${DISPLAY}`, b.color, 'center', false);
    c.font = `600 10px ${UI}`;
    const px = Math.min(14 * u, (10 * room) / c.measureText(b.subtitle).width);
    this.k.text(c, b.subtitle, x, mid + 17 * u, `600 ${px}px ${UI}`, '#e8e6f2', 'center', false);
  }

  private wordsRoom(iw: number, w: number): number {
    const k = this.k;
    return Math.min(w - k.inset.l - k.inset.r - 24, Math.max(iw, 700 * k.u));
  }

  /** The picture whole, as large as the screen lets it be with `foot` left under it. Answers where it ends and how wide it is. */
  private whole(c: CanvasRenderingContext2D, img: HTMLImageElement, w: number, h: number, foot: number): { y: number; iw: number } {
    const k = this.k;
    // what the picture leaves of the screen has its own colours, dark and out of focus
    c.imageSmoothingEnabled = true;
    c.drawImage(this.haze(img), 0, 0, w, h);
    c.fillStyle = 'rgba(8,5,20,0.72)';
    c.fillRect(0, 0, w, h);
    const s = Math.min(w / img.naturalWidth, (h - k.inset.b - foot) / img.naturalHeight);
    const iw = img.naturalWidth * s,
      ih = img.naturalHeight * s,
      y = (h - k.inset.b - foot - ih) / 2;
    c.drawImage(img, (w - iw) / 2, y, iw, ih);
    return { y: y + ih, iw };
  }

  /** A few dots of the picture: drawn large, it is out of focus at no cost. */
  private haze(img: HTMLImageElement): HTMLCanvasElement {
    if (this.hazeOf !== img) {
      this.hazeOf = img;
      this.dots.width = 24;
      this.dots.height = 14;
      this.dots.getContext('2d')!.drawImage(img, 0, 0, 24, 14);
    }
    return this.dots;
  }

  private card(c: CanvasRenderingContext2D, img: HTMLImageElement, b: Words, age: number, w: number, h: number): void {
    const k = this.k,
      u = k.u;
    const ratio = img.naturalWidth / img.naturalHeight;
    // between a phone's thumbs, over the street's middle
    const iw = Math.min(w * (k.touch ? 0.44 : 0.5), h * 0.52 * ratio),
      ih = iw / ratio;
    const pad = 6 * u,
      strip = 38 * u;
    const x = (w - iw) / 2,
      y = Math.max(k.inset.t + 12 * u, h * 0.42 - (ih + strip) / 2) + (1 - clamp01(age / 0.3)) * -40 * u;
    rr(c, x - pad, y - pad, iw + 2 * pad, ih + strip + pad, 10);
    c.fillStyle = 'rgba(10,7,22,0.94)';
    c.fill();
    c.strokeStyle = b.color;
    c.lineWidth = 2;
    c.stroke();
    c.drawImage(img, x, y, iw, ih);
    this.words(c, b, w / 2, y + ih, iw - 12 * u, strip);
  }

  /** The banner's words on one small line in the strip under the picture: its title in its colour, then the rest, cut to the room there is. */
  private words(c: CanvasRenderingContext2D, b: Words, x: number, top: number, room: number, strip: number): void {
    const u = this.k.u,
      y = top + strip * 0.66,
      gap = 12 * u;
    const name = `${21 * u}px ${DISPLAY}`,
      rest = `600 ${14 * u}px ${UI}`;
    c.font = name;
    const nameW = c.measureText(b.title).width;
    c.font = rest;
    const said = fit(c, b.subtitle, room - nameW - gap);
    const left = x - (nameW + gap + c.measureText(said).width) / 2;
    this.k.text(c, b.title, left, y, name, b.color, 'left', false);
    this.k.text(c, said, left + nameW + gap, y, rest, '#e8e6f2', 'left', false);
  }
}
