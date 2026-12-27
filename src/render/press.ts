/**
 * What a browser lets a page do only at the player's own press: a share sheet, another page
 * opened beside the game. The HUD's buttons act in the frame after a finger lands, which the
 * browser does not count yet; its lift it does.
 */

/** The finger that pressed the button is still down: its lift comes within so long (ms). */
const LIFT_MS = 1500;

/** Once the browser counts the press as the player's own: at once, or when the finger is lifted (a button is pressed as it lands). */
export function lifted(): Promise<void> {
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

/** A page of someone else's, opened beside the game at a button's press; in its place only where the browser opens none beside it. */
export async function openBeside(url: string): Promise<void> {
  await lifted();
  const page = window.open(url, '_blank');
  // it may not reach back into the game
  if (page) page.opener = null;
  else location.assign(url);
}
