import { clamp01 } from '../../core/math';
import { QUESTS } from '../../data/quests';
import type { Slot } from '../../game/Slot';
import type { Banner } from '../../game/types';
import { artImage } from '../artImage';
import { DISPLAY, UI, fit, rr } from './kit';
import type { HudKit } from './kit';

type Words = Pick<Banner, 'title' | 'subtitle' | 'color'>;

/**
 * The painted picture a banner comes with: a mission's cover on the whole screen, or its good end
 * as a card over the street (whoever ends a mission may still be driving). The picture is what
 * matters (the owner): it is shown whole, nothing is ever cut off it or written over it, and the
 * banner's words are small, in a strip under it. It fades by itself, a cover at a press too
 * (`UiState.artShut`); until the picture has come, or if it never does, the plain banner tells
 * the same words.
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
    if (b.show === 'cover') this.cover(c, img, b, w, h);
    else this.card(c, img, b, age, w, h);
    c.restore();
    return true;
  }

  private cover(c: CanvasRenderingContext2D, img: HTMLImageElement, b: Words, w: number, h: number): void {
    const k = this.k,
      strip = 40 * k.u;
    // what the picture leaves of the screen has its own colours, dark and out of focus
    c.imageSmoothingEnabled = true;
    c.drawImage(this.haze(img), 0, 0, w, h);
    c.fillStyle = 'rgba(8,5,20,0.72)';
    c.fillRect(0, 0, w, h);
    const s = Math.min(w / img.naturalWidth, (h - k.inset.b - strip) / img.naturalHeight);
    const iw = img.naturalWidth * s,
      ih = img.naturalHeight * s,
      y = (h - k.inset.b - strip - ih) / 2;
    c.drawImage(img, (w - iw) / 2, y, iw, ih);
    this.words(c, b, w / 2, y + ih, Math.min(w - k.inset.l - k.inset.r - 24, Math.max(iw, 700 * k.u)), strip);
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
