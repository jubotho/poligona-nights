/**
 * What the game runs on, decided once per page load: a phone or tablet (a finger is the
 * main pointer) or a computer. `?touch=1` / `?touch=0` overrides it, e.g. to try the
 * phone layout on a computer. The views offered (`src/data/views.ts`), the on-screen
 * controls and the lighter city on a phone all follow it.
 */
export type DeviceKind = 'computer' | 'touch';

function detect(): DeviceKind {
  if (typeof window === 'undefined' || typeof location === 'undefined') return 'computer';
  const q = new URLSearchParams(location.search).get('touch');
  if (q === '1') return 'touch';
  if (q === '0') return 'computer';
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return coarse && navigator.maxTouchPoints > 0 ? 'touch' : 'computer';
}

export const DEVICE: DeviceKind = detect();
export const TOUCH_FIRST = DEVICE === 'touch';

/**
 * How much memory the device says it has, GB (`navigator.deviceMemory`: a rounded figure,
 * and Chrome and Edge alone tell it); null where it does not say.
 */
export const DEVICE_GB: number | null = typeof navigator === 'undefined' ? null : ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null);

/**
 * An iPhone or iPad playing in a Safari tab, not from the Home Screen: Safari clears a
 * site's stored data (the 30-day tile cache too) after 7 days without a visit, and
 * gives the game only part of the screen. Added to the Home Screen it keeps both.
 */
export const IOS_TAB = ((): boolean => {
  if (typeof navigator === 'undefined' || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed =
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches;
  return ios && !installed;
})();

/** Fill the screen, lying sideways, where the browser allows it (Android; an iPhone needs the Home Screen). */
export function enterFullscreen(): void {
  if (typeof document === 'undefined' || isFullscreen()) return;
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
  const lock = (): void => {
    (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape').catch(() => {});
  };
  try {
    if (typeof el.requestFullscreen === 'function') {
      el.requestFullscreen({ navigationUI: 'hide' }).then(lock).catch(() => {
        /* not allowed here: play in the browser's window */
      });
    } else el.webkitRequestFullscreen?.(); // older Android browsers, an iPad
  } catch {
    /* not allowed here */
  }
}

/** The page fills the screen (asked for, or installed to the Home Screen as full screen). */
export function isFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const d = document as Document & { webkitFullscreenElement?: Element | null };
  return !!(d.fullscreenElement ?? d.webkitFullscreenElement);
}

let wake: WakeLockSentinel | null = null;
let waking = false;
let wanted = false;
/**
 * Keep the screen from dimming (Screen Wake Lock: Android Chrome, iPhone Safari 16.4+),
 * or let it dim again. Ask from a gesture: some browsers refuse otherwise. The browser
 * lets go by itself when the page is hidden; it is taken again when the page is back
 * (a thumb that never left the gas gives no new gesture to ask from).
 */
export function screenOn(on: boolean): void {
  if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
  wanted = on;
  if (!on) {
    if (wake && !wake.released) void wake.release().catch(() => {});
    wake = null;
    return;
  }
  if ((wake && !wake.released) || waking || document.visibilityState !== 'visible') return;
  waking = true;
  navigator.wakeLock
    .request('screen')
    .then((s) => {
      // paused while the browser was answering: let go at once
      if (wanted) wake = s;
      else void s.release().catch(() => {});
    })
    .catch(() => {
      /* not allowed here: the screen may dim */
    })
    .finally(() => (waking = false));
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (wanted && document.visibilityState === 'visible') screenOn(true);
  });
}

/** A short buzz under the thumbs, `ms` long (Android; an iPhone's browser has none). */
export function buzz(ms: number): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(ms);
  } catch {
    /* not allowed here */
  }
}

/**
 * The game's sound is the kind that plays with the phone's silent switch on (an iPhone
 * otherwise mutes Web Audio with it, and the game seems to have no sound at all).
 * Safari 17 and newer; elsewhere there is nothing to set.
 */
export function soundPastSilentSwitch(): void {
  if (typeof navigator === 'undefined') return;
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (!session) return;
  try {
    session.type = 'playback';
  } catch {
    /* an older Safari: the switch decides */
  }
}

/** The edges of the screen a notch or the home bar cover, in CSS pixels. */
export interface Insets {
  l: number;
  r: number;
  t: number;
  b: number;
}

let probe: HTMLDivElement | null = null;
/** Read from CSS `env(safe-area-inset-*)` (needs `viewport-fit=cover`); zero elsewhere. */
export function safeArea(): Insets {
  if (typeof document === 'undefined') return { l: 0, r: 0, t: 0, b: 0 };
  if (!probe) {
    probe = document.createElement('div');
    probe.style.cssText =
      'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
      'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.appendChild(probe);
  }
  const s = getComputedStyle(probe);
  return { l: parseFloat(s.paddingLeft) || 0, r: parseFloat(s.paddingRight) || 0, t: parseFloat(s.paddingTop) || 0, b: parseFloat(s.paddingBottom) || 0 };
}
