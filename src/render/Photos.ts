import { TOUCH_FIRST } from '../core/Device';
import { PHOTO } from '../data/photo';
import { TEXT } from '../data/text';
import type { Slot } from '../game/Slot';
import { UI } from './hud/kit';
import type { Scene3D } from './three/Scene3D';

/** What became of a picture: downloaded, given to the share sheet, waiting for a tap to be, or not kept. */
export type PhotoFate = 'making' | 'downloaded' | 'shared' | 'waiting' | 'cancelled' | 'failed';

export interface PhotoTaken {
  /** UI seconds when it was taken (the flash and the little picture in the corner). */
  at: number;
  w: number;
  h: number;
  /** Drawn in this many tiles a side (`photoShot.ts`). */
  tiles: number;
  /** How long drawing it took, and encoding it (milliseconds). */
  drawMs: number;
  encodeMs: number;
  /** A small copy for the corner of the screen. */
  preview: HTMLCanvasElement;
  name: string;
  blob: Blob | null;
  fate: PhotoFate;
}

/**
 * Pictures (photo mode, `game/PhotoMode.ts`): the 3D view drawn again, sharper than the
 * screen (`Scene3D.shoot`), with no HUD and no on-screen controls, marked with the
 * attribution of Google's city and `PHOTO.mark`, made a JPEG, then downloaded on a
 * computer or handed to the share sheet on a phone. Nothing is sent anywhere.
 */
export class Photos {
  /** The last picture taken (the flash, the preview; read by automated checks). */
  last: PhotoTaken | null = null;
  /** A picture waiting for a tap to go to the share sheet: one at a time. */
  private waiting: { me: Slot; shot: PhotoTaken; stop: () => void } | null = null;

  /** The picture, now: this frame was just drawn. */
  take(me: Slot, scene: Scene3D, cssW: number, cssH: number): void {
    this.drop();
    const spec = TOUCH_FIRST ? PHOTO.shot.phone : PHOTO.shot.computer;
    const name = PHOTO.fileName(new Date());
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
    const shot: PhotoTaken = { at: me.g.uiTime, w: canvas.width, h: canvas.height, tiles, drawMs: t1 - t0, encodeMs: 0, preview: preview(canvas), name, blob: null, fate: 'making' };
    this.last = shot;
    canvas.toBlob(
      (blob) => {
        shot.encodeMs = performance.now() - t1;
        // the big canvas is let go at once: a phone's memory is small
        canvas.width = canvas.height = 0;
        if (!blob) {
          shot.fate = 'failed';
          me.messages.notify(TEXT.photo.failed, '#ff4d5e');
          return;
        }
        shot.blob = blob;
        this.keep(me, shot, blob);
      },
      'image/jpeg',
      PHOTO.shot.jpeg,
    );
  }

  /** A phone: the share sheet (save to the photos, send), if the browser has one for files; otherwise a download. */
  private keep(me: Slot, shot: PhotoTaken, blob: Blob): void {
    const file = new File([blob], shot.name, { type: blob.type || 'image/jpeg' });
    if (me.input.touch && typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) this.share(me, shot, file, 0);
    else this.download(me, shot, blob);
  }

  private share(me: Slot, shot: PhotoTaken, file: File, tries: number): void {
    // the share sheet opens only right after a tap; a picture can take longer than that
    const active = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation?.isActive;
    if (active === false) {
      if (tries === 0) this.atNextTap(me, shot, file);
      else this.download(me, shot, file);
      return;
    }
    navigator.share({ files: [file], title: TEXT.title }).then(
      () => {
        shot.fate = 'shared';
        me.messages.notify(TEXT.photo.shared, '#7ee081');
      },
      (err: unknown) => {
        const why = err instanceof DOMException ? err.name : '';
        if (why === 'AbortError') {
          shot.fate = 'cancelled';
          me.messages.notify(TEXT.photo.cancelled, '#ffc233');
        } else if (why === 'NotAllowedError' && tries === 0) this.atNextTap(me, shot, file);
        else this.download(me, shot, file);
      },
    );
  }

  /** The share sheet at the next lifted finger (once): a tap the browser counts as the player's own. */
  private atNextTap(me: Slot, shot: PhotoTaken, file: File): void {
    this.drop();
    shot.fate = 'waiting';
    me.messages.notify(TEXT.photo.tapToSave, '#28e0ff');
    const stop = (): void => {
      window.removeEventListener('touchend', go, true);
      window.removeEventListener('click', go, true);
    };
    const go = (): void => {
      stop();
      this.waiting = null;
      this.share(me, shot, file, 1);
    };
    window.addEventListener('touchend', go, true);
    window.addEventListener('click', go, true);
    this.waiting = { me, shot, stop };
  }

  /**
   * A picture still waiting for a tap is let go: photo mode closed back into play (the next
   * tap is play, never a share sheet in the middle of it) or another picture was taken. Over
   * a monument's card the next tap may share it.
   */
  drop(): void {
    const w = this.waiting;
    if (!w) return;
    this.waiting = null;
    w.stop();
    w.shot.fate = 'cancelled';
    w.me.messages.notify(TEXT.photo.cancelled, '#ffc233');
  }

  private download(me: Slot, shot: PhotoTaken, blob: Blob): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = shot.name;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    shot.fate = 'downloaded';
    me.messages.notify(TEXT.photo.saved(shot.name), '#7ee081');
  }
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

/** A small copy, for the corner of the screen. */
function preview(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const p = document.createElement('canvas');
  p.width = 360;
  p.height = Math.max(1, Math.round((360 * canvas.height) / canvas.width));
  const c = p.getContext('2d')!;
  c.imageSmoothingQuality = 'high';
  c.drawImage(canvas, 0, 0, p.width, p.height);
  return p;
}
