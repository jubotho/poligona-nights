/**
 * A page that ends without a word. A phone short of memory kills the tab with no event
 * and no error, and the player only sees the page load again: nobody ever learns it
 * happened. So the page notes in the browser, every few seconds, that it is alive and
 * what it was doing; a page that says goodbye (closed, reloaded, left) marks the note.
 * The next page finds a note with no goodbye from a page that was on screen and playing,
 * and tells our server once (`/api/gone`, server/gone.ts: a line in its log).
 */

/** What the page was doing, as the server's log line reads it: short numbers and words only. */
export type CrumbNote = Record<string, number | string | boolean>;

interface Crumb {
  /** When the page started and when it last wrote (ms). */
  since: number;
  at: number;
  /** On screen then (a hidden page may be dropped by the browser: that is no news). */
  shown: boolean;
  playing: boolean;
  bye: boolean;
  note: CrumbNote;
}

const KEY = 'poligona.crumb';
/** Seconds between notes. */
const EVERY = 10;

function read(): Crumb | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Crumb | null;
    return c && typeof c.at === 'number' && typeof c.since === 'number' ? c : null;
  } catch {
    return null;
  }
}

/**
 * Start noting; `note()` says what the page is doing now (`playing`: in the game, not in
 * a menu). Tells the server about the page before this one if it ended without a word.
 */
export function leaveCrumbs(note: () => CrumbNote & { playing: boolean }): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  const last = read();
  if (last && !last.bye && last.shown && last.playing) {
    const body = JSON.stringify({ ...last.note, played: Math.round((last.at - last.since) / 1000), ago: Math.round((Date.now() - last.at) / 1000) });
    void fetch(`${import.meta.env.BASE_URL}api/gone`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
  }
  const since = Date.now();
  let bye = false;
  const write = (): void => {
    const { playing, ...rest } = note();
    const c: Crumb = { since, at: Date.now(), shown: !document.hidden, playing, bye, note: rest };
    try {
      localStorage.setItem(KEY, JSON.stringify(c));
    } catch {
      /* storage is off or full: no note */
    }
  };
  write();
  setInterval(() => {
    if (!document.hidden) write();
  }, EVERY * 1000);
  document.addEventListener('visibilitychange', write);
  window.addEventListener('pagehide', () => {
    bye = true;
    write();
  });
  // back from the browser's kept copy of the page: alive again
  window.addEventListener('pageshow', () => {
    bye = false;
    write();
  });
}
