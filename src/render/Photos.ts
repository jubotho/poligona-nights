import { TOUCH_FIRST } from '../core/Device';
import { ALBUM, PHOTO } from '../data/photo';
import { TEXT } from '../data/text';
import type { Slot } from '../game/Slot';
import { Album, newPictureId } from './Album';
import { UI } from './hud/kit';
import type { Scene3D } from './three/Scene3D';

export interface PhotoTaken {
  /** Its id in the album. */
  id: string;
  w: number;
  h: number;
  /** Drawn in this many tiles a side (`photoShot.ts`). */
  tiles: number;
  /** How long drawing it took, and encoding it (milliseconds). */
  drawMs: number;
  encodeMs: number;
  /** A copy the size it is seen flying to the album at (`hud/PhotoFlight.ts`). */
  print: HTMLCanvasElement;
  /** Being made a JPEG, given to the album, or it could not be made. */
  fate: 'making' | 'album' | 'failed';
}

/** A picture too heavy for the server is made again a little less fine: the JPEG qualities tried after `PHOTO.shot.jpeg`. */
const LIGHTER = [0.8, 0.65, 0.5];

/**
 * Pictures (photo mode, `game/PhotoMode.ts`): the 3D view drawn again, sharper than the
 * screen (`Scene3D.shoot`), with no HUD and no on-screen controls, marked with the
 * attribution of Google's city and `PHOTO.mark`, made a JPEG and put in the player's album.
 */
export class Photos {
  /** The last picture taken (it is seen flying to the album; read by automated checks). */
  last: PhotoTaken | null = null;
  readonly album = new Album();

  /** The picture, now: this frame was just drawn. */
  take(me: Slot, scene: Scene3D, cssW: number, cssH: number): void {
    const spec = TOUCH_FIRST ? PHOTO.shot.phone : PHOTO.shot.computer;
    const t0 = performance.now();
    let canvas: HTMLCanvasElement, tiles: number;
    try {
      const { w, h } = shotSize(cssW, cssH, spec.long, spec.maxPixels);
      ({ canvas, tiles } = scene.shoot(w, h, spec.samples));
      mark(canvas, scene.credit);
    } catch (err) {
      console.warn('[photo] not taken:', err);
      me.messages.notify(TEXT.photo.failed, '#ff4d5e');
      return;
    }
    const t1 = performance.now();
    const shot: PhotoTaken = { id: newPictureId(), w: canvas.width, h: canvas.height, tiles, drawMs: t1 - t0, encodeMs: 0, print: copy(canvas, PHOTO.copy.print), fate: 'making' };
    this.last = shot;
    me.photo.taken();
    void this.keep(me, shot, canvas, t1);
  }

  /** Makes the picture and its small copy JPEGs, and gives them to the album. */
  private async keep(me: Slot, shot: PhotoTaken, canvas: HTMLCanvasElement, from: number): Promise<void> {
    let picture = await jpeg(canvas, PHOTO.shot.jpeg);
    for (const q of LIGHTER) if (picture && picture.size > ALBUM.maxBytes) picture = await jpeg(canvas, q);
    // the big canvas is let go at once: a phone's memory is small
    canvas.width = canvas.height = 0;
    const small = await jpeg(copy(shot.print, PHOTO.copy.small), ALBUM.jpeg);
    shot.encodeMs = performance.now() - from;
    if (!picture || !small) {
      shot.fate = 'failed';
      me.messages.notify(TEXT.photo.failed, '#ff4d5e');
      return;
    }
    shot.fate = 'album';
    this.album.add(me, shot.id, small, picture);
  }
}

function jpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((done) => canvas.toBlob(done, 'image/jpeg', quality));
}

/** The picture's size: the screen's shape, `long` pixels on its long side, at most `maxPixels`. */
export function shotSize(cssW: number, cssH: number, long: number, maxPixels: number): { w: number; h: number } {
  const wide = cssW >= cssH;
  let w = wide ? long : (long * cssW) / cssH,
    h = wide ? (long * cssH) / cssW : long;
  const k = Math.min(1, Math.sqrt(maxPixels / (w * h)));
  w *= k;
  h *= k;
  return { w: Math.round(w), h: Math.round(h) };
}

/** `PHOTO.mark` small in the bottom-left corner, the attribution of Google's city in the bottom-right. */
function mark(canvas: HTMLCanvasElement, credit: string): void {
  const c = canvas.getContext('2d')!;
  const u = canvas.height / 1000;
  const pad = 22 * u;
  c.save();
  c.textBaseline = 'alphabetic';
  c.shadowColor = 'rgba(0,0,0,0.7)';
  c.shadowBlur = 6 * u;
  c.shadowOffsetY = 1.5 * u;
  c.fillStyle = 'rgba(255,255,255,0.92)';
  c.textAlign = 'left';
  c.font = `800 ${26 * u}px ${UI}`;
  c.fillText(PHOTO.mark, pad, canvas.height - pad);
  if (credit) {
    c.textAlign = 'right';
    c.font = `600 ${15 * u}px Arial, sans-serif`;
    c.fillText(credit, canvas.width - pad, canvas.height - pad, canvas.width * 0.6);
  }
  c.restore();
}

/** A copy `long` pixels on its long side (never larger than it is). */
function copy(canvas: HTMLCanvasElement, long: number): HTMLCanvasElement {
  const k = Math.min(1, long / Math.max(canvas.width, canvas.height));
  const p = document.createElement('canvas');
  p.width = Math.max(1, Math.round(canvas.width * k));
  p.height = Math.max(1, Math.round(canvas.height * k));
  const c = p.getContext('2d')!;
  c.imageSmoothingQuality = 'high';
  c.drawImage(canvas, 0, 0, p.width, p.height);
  return p;
}
