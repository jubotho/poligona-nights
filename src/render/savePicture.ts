import { TOUCH_FIRST } from '../core/Device';
import { TEXT } from '../data/text';

/** What became of a picture asked for: a file of this device, given to the share sheet, let go there, or not yet: the browser wants a press of its own for the sheet. */
export type Saved = 'downloaded' | 'shared' | 'cancelled' | 'press';

/** The finger that pressed the button is still down: its lift, which the browser counts as the player's own, comes within so long (ms). */
const LIFT_MS = 1500;

/**
 * A picture out of the album onto the player's device: a download on a computer; on a phone the
 * share sheet (to its photos, to someone), where its browser has one for files.
 */
export async function savePicture(blob: Blob, name: string): Promise<Saved> {
  const file = new File([blob], name, { type: blob.type || 'image/jpeg' });
  if (!TOUCH_FIRST || typeof navigator.share !== 'function' || !navigator.canShare?.({ files: [file] })) return download(blob, name);
  await lifted();
  try {
    await navigator.share({ files: [file], title: TEXT.title });
    return 'shared';
  } catch (err) {
    const why = err instanceof DOMException ? err.name : '';
    // (InvalidStateError: the sheet is open already, from the press before)
    if (why === 'AbortError' || why === 'InvalidStateError') return 'cancelled';
    if (why === 'NotAllowedError') return 'press';
    return download(blob, name);
  }
}

/** Once the browser lets a share sheet open: at once, or when the finger is lifted (a button is pressed as it lands). */
function lifted(): Promise<void> {
  const active = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation?.isActive;
  if (active) return Promise.resolve();
  return new Promise((done) => {
    const go = (): void => {
      clearTimeout(late);
      window.removeEventListener('touchend', go, true);
      window.removeEventListener('click', go, true);
      done();
    };
    const late = setTimeout(go, LIFT_MS);
    window.addEventListener('touchend', go, true);
    window.addEventListener('click', go, true);
  });
}

function download(blob: Blob, name: string): Saved {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return 'downloaded';
}
