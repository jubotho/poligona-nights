/**
 * Loading the page again, only once it can really come back. A phone gives a page in the
 * background no network, and gives it back only a moment after the page is on screen again;
 * a page loaded again in that moment gets the browser's offline copy of itself (Chrome's
 * "Offline": a picture of the page with nothing running, black where the game was), and the
 * player had to load it again by hand. So the page waits until it is on screen, the browser
 * says it is online and our server answers (`/health`, never kept by a cache), then loads.
 */

/** The longest wait between two tries (ms); the page coming on screen or online tries at once. */
const MOST_WAIT = 5000;
/** How long the server has to answer a try (ms). */
const PATIENCE = 4000;

let going = false;

/** Load the page again (or `href`, in its place) once it is on screen and our server answers. Once. */
export function reloadWhenBack(href = ''): void {
  if (going) return;
  going = true;
  void (async () => {
    for (let tries = 1; ; tries++) {
      if (!document.hidden && navigator.onLine !== false && (await answers())) break;
      await nudge(Math.min(MOST_WAIT, 1000 * tries));
    }
    if (href) location.replace(href);
    else location.reload();
  })();
}

/** Whether our server answers now. */
async function answers(): Promise<boolean> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}health`, { cache: 'no-store', signal: AbortSignal.timeout(PATIENCE) });
    return res.ok;
  } catch {
    return false;
  }
}

/** A while, cut short by the page coming on screen or the network coming back. */
function nudge(ms: number): Promise<void> {
  return new Promise((done) => {
    const end = (): void => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', end);
      window.removeEventListener('online', end);
      done();
    };
    const timer = setTimeout(end, ms);
    document.addEventListener('visibilitychange', end);
    window.addEventListener('online', end);
  });
}
