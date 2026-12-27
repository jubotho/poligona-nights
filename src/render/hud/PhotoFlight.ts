import { clamp } from '../../core/math';
import { PHOTO } from '../../data/photo';
import { TEXT } from '../../data/text';
import type { Slot } from '../../game/Slot';
import type { PhotoTaken, Photos } from '../Photos';
import { DISPLAY } from './kit';
import type { HudKit } from './kit';

/** A frame moves the flight on by no more than this (s): the frame that drew the big picture was long, and would have swallowed it. */
const TICK = 0.1;
/** Not drawn for so long (s): something else was on screen, and the flight is over. */
const GONE = 0.6;

const smooth = (t: number): number => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * What tells the player that the picture was taken, and where it went: a white flash, the
 * view drawing in to a print in the middle of the screen, then the print off to the album's
 * mark in the top-right corner (`PHOTO.kept`). Over whatever is on screen: the card of a
 * monument opens meanwhile. At its end photo mode is told (`PhotoMode.seen`), and leaves.
 */
export class PhotoFlight {
  private shot: PhotoTaken | null = null;
  /** The last picture that was shown whole. */
  private done: PhotoTaken | null = null;
  private age = 0;
  private at = 0;

  constructor(
    private readonly k: HudKit,
    private readonly photos: Photos,
  ) {}

  /** A picture is on its way: photo mode's own controls give way to it. */
  get on(): boolean {
    return this.photos.last !== null && this.photos.last !== this.done;
  }

  draw(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const shot = this.photos.last;
    if (!shot || shot === this.done) return;
    const k = this.k;
    const t = PHOTO.kept;
    if (this.shot !== shot) {
      this.shot = shot;
      this.age = 0;
    } else {
      const since = k.t - this.at;
      this.age += since > GONE ? Infinity : Math.min(TICK, Math.max(0, since));
    }
    this.at = k.t;
    const age = this.age;
    const landed = t.print + t.hold + t.fly;
    if (age >= landed + t.land) {
      this.done = shot;
      me.photo.seen();
      return;
    }

    const u = k.u;
    const inTo = smooth(clamp(age / t.print, 0, 1)),
      off = clamp((age - t.print - t.hold) / t.fly, 0, 1),
      away = off * off;
    c.save();
    // the view behind it goes dark a little, and comes back as it leaves
    c.fillStyle = `rgba(6,5,16,${(0.45 * inTo * (1 - off)).toFixed(3)})`;
    c.fillRect(0, 0, w, h);

    // the album's mark, there before the print comes to it; it swells as it takes it in
    const s = 40 * u;
    const ax = w - k.inset.r - 24 * u - s / 2,
      ay = k.inset.t + 24 * u + s / 2;
    const taking = age >= landed ? Math.sin(((age - landed) / t.land) * Math.PI) : 0;
    c.globalAlpha = clamp((age - t.print) / 0.2, 0, 1);
    k.album(c, ax, ay, s * (1 + 0.35 * taking), '#ffffff');
    c.globalAlpha = 1;

    if (age < landed) {
      // the print: the whole screen at first, then a picture with a white edge, its words under it
      const shape = shot.print.height / shot.print.width;
      const pw = Math.min(w * 0.5, (h * 0.5) / shape);
      const width = mix(mix(w, pw, inTo), s * 0.7, away),
        height = width * shape;
      const x = mix(w / 2, ax, away),
        y = mix(mix(h / 2, h * 0.42, inTo), ay, away) - Math.sin(off * Math.PI) * h * 0.05;
      const edge = width * 0.026 * inTo,
        foot = width * 0.1 * inTo;
      c.translate(x, y);
      c.rotate(-0.045 * inTo + 0.3 * away);
      c.shadowColor = 'rgba(0,0,0,0.5)';
      c.shadowBlur = 24 * u * inTo;
      c.fillStyle = '#fbfaf6';
      c.fillRect(-width / 2 - edge, -height / 2 - edge, width + edge * 2, height + edge + foot);
      c.shadowBlur = 0;
      c.drawImage(shot.print, -width / 2, -height / 2, width, height);
      c.globalAlpha = clamp((age - t.print * 0.7) / 0.2, 0, 1);
      k.text(c, TEXT.album.into, 0, height / 2 + foot * 0.74, `${foot * 0.62}px ${DISPLAY}`, '#1d1a26', 'center', false);
    }
    c.restore();
    if (age < t.flash) {
      c.fillStyle = `rgba(255,255,255,${(0.95 * (1 - age / t.flash)).toFixed(3)})`;
      c.fillRect(0, 0, w, h);
    }
  }
}
