import { TEXT } from '../data/text';
import { NET, PLAYERS } from '../data/net';
import { TOUCH_FIRST, enterFullscreen } from '../core/Device';
import { isPassword, nameKey, onlyDigits, typedPassword, weakPassword } from '../net/names';
import { nameKeyboard } from './NameKeyboard';

const NAME_KEY = 'poligona-nights-name';
/**
 * Each name this browser was let in under, and the key the server gave this device for it:
 * with it the device comes in again without the password. The password itself is never kept.
 */
const DEVICES_KEY = 'poligona-nights-devices';
/** The guest this browser plays as (ИГРАЙ КАТО ГОСТ: the name the server gave it), its key with the others. */
const GUEST_KEY = 'poligona-nights-guest';
/** Where the PINs of before were kept, as typed: let go of. */
const OLD_PINS_KEY = 'poligona-nights-pins';

function devices(): Record<string, string> {
  try {
    localStorage.removeItem(OLD_PINS_KEY);
    const raw = JSON.parse(localStorage.getItem(DEVICES_KEY) ?? '{}') as unknown;
    if (!raw || typeof raw !== 'object') return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (typeof v === 'string' && v) out[k] = v;
    return out;
  } catch {
    return {};
  }
}

function keep(all: Record<string, string>): void {
  try {
    localStorage.setItem(DEVICES_KEY, JSON.stringify(all));
  } catch {
    /* storage blocked */
  }
}

/**
 * The server let `name` in (as it writes the name) and gave this device `device` for it:
 * brought next time here, in place of the password; the form opens with the name as it is.
 */
export function rememberDevice(name: string, device: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    /* storage blocked */
  }
  if (!device) return;
  const all = devices();
  all[nameKey(name)] = device;
  keep(all);
}

/**
 * The server let this browser in as the guest `name` (ИГРАЙ КАТО ГОСТ) and gave it `device`
 * for it: the guest's button goes back in as it. The form's own name stays the last one of a
 * player's own, never a guest's.
 */
export function rememberGuest(name: string, device: string): void {
  try {
    localStorage.setItem(GUEST_KEY, name);
  } catch {
    /* storage blocked */
  }
  if (!device) return;
  const all = devices();
  all[nameKey(name)] = device;
  keep(all);
}

/** The guest this browser plays as, if any. */
function guestName(): string {
  try {
    return localStorage.getItem(GUEST_KEY) ?? '';
  } catch {
    return '';
  }
}

/** What ИГРАЙ КАТО ГОСТ asks: back in as this browser's guest, or in as a new one. */
function asGuest(): Asked {
  const name = guestName();
  const device = name ? devices()[nameKey(name)] : undefined;
  return { name: device ? name : '', make: false, guest: true, ...(device ? { device } : {}) };
}

/** The server no longer knows this device for `name`: its password is asked next time. */
export function forgetDevice(name: string): void {
  const all = devices();
  delete all[nameKey(name)];
  keep(all);
}

/** What this device is let in under `name` with, unasked (null: the password must be typed). */
export function remembered(name: string): Asked | null {
  const device = devices()[nameKey(name)];
  if (!device) return null;
  return nameKey(name) === nameKey(guestName()) ? { name, make: false, guest: true, device } : { name, make: false, device };
}

/** What the form gives: a new player (НОВ ИГРАЧ, with a password) or in under a name (ВХОД), with the password typed or this device's key for it. */
export interface Asked {
  name: string;
  make: boolean;
  /** ИГРАЙ КАТО ГОСТ: `name` and `device` are this browser's guest's, or empty for a new guest. */
  guest?: boolean;
  password?: string;
  device?: string;
}

/** Where the form opens: on which side, with which name, saying what went wrong last time. */
export interface FormState {
  make: boolean;
  name: string;
  error: string;
}

/** Below this much visible height the form is one row at the top. */
const COMPACT_BELOW = 300;
/** Below this much the phone's own keyboard is up (a name is being typed): the guest's button makes room. */
const GUEST_BELOW = 170;
const CYAN = '#28e0ff';
const LINE = 'rgba(255,255,255,0.25)';

/**
 * Asking who plays in the shared world: first, big, ИГРАЙ КАТО ГОСТ (no name, no password:
 * the server gives one and keeps the progress by this device, `PLAYERS.guest`; ПРОДЪЛЖИ КАТО
 * its name once this browser has a guest); under it two sides, ВХОД (a name and its password) and НОВ
 * ИГРАЧ (a name, and a password typed twice, `PLAYERS.password`: small Latin letters and digits,
 * capitals typed made small). A small form over the game. Remembers the last name let in, and opens on
 * ВХОД when there is one; a name this device was let in under needs no password (`remembered`).
 * Resolves with what was asked, or null when the player goes back.
 *
 * On a computer the fields are real (a password manager may keep the password). On a phone
 * the phone's own keyboard never comes up (lying sideways it can cover the whole page, field
 * and all): the fields are read-only and the game's own keyboard (`NameKeyboard`) sits under
 * them, writing into the one last touched (digits and small Latin letters for a password), the form at
 * the top. It keeps to the part of the page the browser shows (`visualViewport`), and is as
 * small there too whenever that is short.
 */
export function askName(state: Partial<FormState> = {}): Promise<Asked | null> {
  return new Promise((done) => {
    let lastName = '';
    try {
      lastName = localStorage.getItem(NAME_KEY) ?? '';
    } catch {
      /* storage blocked */
    }
    let make = state.make ?? !lastName;
    const wrap = document.createElement('div');
    wrap.style.cssText =
      'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(4,6,14,0.72);z-index:50;font-family:"Avenir Next","Segoe UI",Arial,sans-serif;';
    const box = document.createElement('form');
    box.style.cssText =
      'background:#141826;border:1px solid rgba(255,255,255,0.14);border-radius:14px;padding:22px 22px 18px;width:min(380px,88vw);color:#fff;box-shadow:0 12px 40px rgba(0,0,0,0.5);';
    box.autocomplete = 'on';
    const title = document.createElement('div');
    title.textContent = TEXT.net.title;
    title.style.cssText = 'font-weight:800;letter-spacing:0.12em;color:#28e0ff;margin-bottom:10px;';

    // the guest's button, over everything: in with one press
    const guestBox = document.createElement('div');
    guestBox.style.cssText = 'margin-bottom:12px;';
    const guest = document.createElement('button');
    guest.type = 'button';
    guest.dataset.guest = '';
    const mine = asGuest();
    guest.textContent = mine.device ? TEXT.net.guestAgain(mine.name) : TEXT.net.guest;
    guest.style.cssText = `width:100%;font-weight:800;letter-spacing:0.08em;padding:14px 12px;border-radius:10px;border:0;cursor:pointer;font-size:17px;font-family:inherit;background:${CYAN};color:#04101a;`;
    const guestNote = document.createElement('div');
    guestNote.textContent = TEXT.net.guestNote;
    guestNote.style.cssText = 'font-size:12px;opacity:0.6;margin-top:6px;line-height:1.35;';
    const or = document.createElement('div');
    or.textContent = TEXT.net.guestOr;
    or.style.cssText = 'font-size:12px;letter-spacing:0.08em;opacity:0.5;text-align:center;margin-top:12px;';
    guestBox.append(guest, guestNote, or);

    // the two sides, as tabs
    const tabs = document.createElement('div');
    tabs.style.cssText = 'display:flex;gap:6px;margin-bottom:10px;';
    const tab = (label: string, side: 'login' | 'make'): HTMLButtonElement => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.dataset.side = side;
      b.style.cssText = 'flex:1 1 0;font-weight:800;letter-spacing:0.08em;padding:8px 10px;border-radius:8px;cursor:pointer;font-size:14px;font-family:inherit;';
      return b;
    };
    const loginTab = tab(TEXT.net.login, 'login');
    const makeTab = tab(TEXT.net.make, 'make');
    tabs.append(loginTab, makeTab);

    const ask = document.createElement('div');
    ask.style.cssText = 'opacity:0.85;margin-bottom:12px;';
    const input = (name: string, placeholder: string, max: number): HTMLInputElement => {
      const f = document.createElement('input');
      f.name = name;
      f.placeholder = placeholder;
      f.maxLength = max;
      f.enterKeyHint = 'go';
      f.style.cssText = `width:100%;box-sizing:border-box;font-size:18px;padding:10px 12px;border-radius:8px;border:1px solid ${LINE};background:#0b0e18;color:#fff;outline:none;font-family:inherit;`;
      return f;
    };
    const field = input('name', TEXT.net.placeholder, NET.nameMax);
    field.type = 'text';
    field.autocomplete = 'username';
    field.value = state.name ?? lastName;
    const password = input('password', TEXT.net.passwordPlaceholder, PLAYERS.password.max);
    const repeat = input('repeat', TEXT.net.repeatPlaceholder, PLAYERS.password.max);
    for (const f of [password, repeat]) {
      f.type = 'password';
      f.autocapitalize = 'none';
      f.spellcheck = false;
      f.style.letterSpacing = '0.15em';
    }
    const note = document.createElement('div');
    note.dataset.note = '';
    note.style.cssText = 'min-height:18px;font-size:13px;margin:8px 0 6px;line-height:1.35;';
    /** The note under the fields: a hint, or what is wrong (`data-wrong`, which automated runs read). */
    const tell = (text: string, wrong: boolean): void => {
      note.textContent = text;
      note.dataset.wrong = String(wrong);
      note.style.color = wrong ? '#ffc233' : 'rgba(255,255,255,0.6)';
    };
    const back = document.createElement('button');
    back.type = 'button';
    back.textContent = TEXT.net.back;
    const join = document.createElement('button');
    join.type = 'submit';
    for (const b of [back, join]) b.style.cssText = 'font-weight:800;letter-spacing:0.08em;padding:10px 18px;border-radius:8px;border:0;cursor:pointer;font-size:15px;font-family:inherit;';
    back.style.background = 'rgba(255,255,255,0.12)';
    back.style.color = '#fff';
    join.style.background = CYAN;
    join.style.color = '#04101a';
    // one fixed layout, restyled when the side or the room changes: a field is never moved in
    // the page, which would take its focus and so put the phone's keyboard away at once
    const line = document.createElement('div');
    line.append(field, password, repeat, back, join);
    box.append(title, guestBox, tabs, ask, line, note);

    /** This device is let in under the name typed, with no password. */
    const known = (): boolean => !make && !!remembered(field.value.trim());
    /** What the note says when nothing is wrong. */
    const hint = (): void => {
      const name = field.value.trim();
      tell(make ? TEXT.net.hintMake : known() ? TEXT.net.hintRemembered(name) : TEXT.net.hintLogin, false);
    };
    const show = (): void => {
      for (const [b, on] of [[loginTab, !make], [makeTab, make]] as const) {
        b.style.background = on ? 'rgba(40,224,255,0.18)' : 'rgba(255,255,255,0.06)';
        b.style.color = on ? CYAN : 'rgba(255,255,255,0.7)';
        b.style.border = `1px solid ${on ? CYAN : 'rgba(255,255,255,0.14)'}`;
        b.setAttribute('aria-pressed', String(on));
      }
      ask.textContent = make ? TEXT.net.askMake : TEXT.net.askLogin;
      repeat.style.display = make ? '' : 'none';
      join.textContent = make ? TEXT.net.create : TEXT.net.join;
      password.autocomplete = make ? 'new-password' : 'current-password';
      repeat.autocomplete = 'new-password';
      password.placeholder = known() ? TEXT.net.rememberedPlaceholder : TEXT.net.passwordPlaceholder;
    };
    const side = (toMake: boolean): void => {
      if (toMake === make) return;
      make = toMake;
      password.value = repeat.value = '';
      show();
      hint();
      first();
    };
    loginTab.addEventListener('click', () => side(false));
    makeTab.addEventListener('click', () => side(true));

    /** A password field as typed: small letters and digits only, the player told when something else was left out. */
    const clean = (f: HTMLInputElement): void => {
      const { password: pw, dropped } = typedPassword(f.value);
      if (f.value !== pw) f.value = pw;
      if (dropped) tell(TEXT.net.latinOnly, true);
      else hint();
    };
    field.addEventListener('input', () => {
      show();
      hint();
    });
    for (const f of [password, repeat]) f.addEventListener('input', () => clean(f));

    const pad = TOUCH_FIRST
      ? nameKeyboard(field, NET.nameMax, () => {
          if (aimed !== field) return clean(aimed);
          show();
          hint();
        })
      : null;
    /** The field the phone's keyboard writes into, lit. */
    let aimed = field;
    const aim = (to: HTMLInputElement): void => {
      aimed = to;
      pad?.aim(to, to === field ? NET.nameMax : PLAYERS.password.max, to !== field);
      for (const f of [field, password, repeat]) f.style.borderColor = f === to ? CYAN : LINE;
    };
    const focus = (to: HTMLInputElement): void => {
      if (pad) aim(to);
      else to.focus();
    };
    /** The first field left to fill. */
    const first = (): void => focus(!field.value.trim() ? field : known() ? field : !password.value ? password : make && !repeat.value ? repeat : field);
    if (pad) {
      for (const f of [field, password, repeat]) {
        f.readOnly = true;
        f.inputMode = 'none';
        f.tabIndex = -1;
        f.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          aim(f);
        });
      }
      box.append(pad.el);
    }
    show();
    if (state.error) tell(state.error, true);
    else hint();
    wrap.append(box);
    document.body.append(wrap);
    // the game listens for keys on the page: what is typed here is the form's
    const stop = (e: Event): void => e.stopPropagation();
    for (const t of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'wheel']) box.addEventListener(t, stop);

    const vv = window.visualViewport;
    let compact: boolean | null = null;
    const fit = (): void => {
      const top = vv?.offsetTop ?? 0,
        height = vv?.height ?? window.innerHeight;
      wrap.style.top = `${top}px`;
      wrap.style.height = `${height}px`;
      wrap.style.bottom = 'auto';
      guest.style.display = height < GUEST_BELOW ? 'none' : '';
      const small = !!pad || height < COMPACT_BELOW;
      if (small === compact) return;
      // little room (a phone and its keyboard): the guest's button is the first of the tabs' row, no row of its own
      if (small) tabs.prepend(guest);
      else guestBox.prepend(guest);
      guestBox.style.display = small ? 'none' : '';
      guest.style.flex = small ? '1.5 1 0' : '';
      guest.style.width = small ? 'auto' : '100%';
      compact = small;
      title.style.display = ask.style.display = small ? 'none' : '';
      guest.style.padding = small ? '5px 8px' : '14px 12px';
      // one line in the tabs' row, however narrow the phone
      guest.textContent = mine.device ? (small ? TEXT.net.guestAgainShort : TEXT.net.guestAgain)(mine.name) : TEXT.net.guest;
      guest.style.whiteSpace = small ? 'nowrap' : '';
      guest.style.fontSize = small ? '14px' : '17px';
      guest.style.borderRadius = small ? '8px' : '10px';
      wrap.style.alignItems = small ? 'flex-start' : 'center';
      box.style.padding = small ? '6px 8px' : '22px 22px 18px';
      box.style.width = pad ? 'min(760px,98vw)' : small ? 'min(620px,96vw)' : 'min(380px,88vw)';
      box.style.boxSizing = 'border-box';
      box.style.marginTop = small ? '4px' : '0';
      tabs.style.marginBottom = small ? '6px' : '10px';
      for (const b of [loginTab, makeTab]) b.style.padding = small ? '5px 8px' : '8px 10px';
      note.style.margin = small ? '2px 0 0' : '8px 0 0';
      note.style.minHeight = small ? '0' : '18px';
      // a phone, or little room: [name][password][again][СЪЗДАЙ][НАЗАД] in a row (wrapping on a
      // narrow one); else each field a row over [НАЗАД][ВЛЕЗ]
      line.style.cssText = `display:flex;gap:${small ? 6 : 10}px;align-items:center;flex-wrap:wrap;justify-content:flex-end;`;
      for (const f of [field, password, repeat]) {
        f.style.padding = small ? '6px 10px' : '10px 12px';
        f.style.minWidth = '0';
        f.style.marginBottom = small ? '0' : '4px';
      }
      field.style.flex = small ? '1 1 9em' : '1 1 100%';
      password.style.flex = repeat.style.flex = small ? '1 1 6.5em' : '1 1 100%';
      join.style.order = small ? '1' : '2';
      back.style.order = small ? '2' : '1';
      for (const b of [back, join]) b.style.padding = small ? '8px 12px' : '10px 18px';
    };
    fit();
    vv?.addEventListener('resize', fit);
    vv?.addEventListener('scroll', fit);
    window.addEventListener('resize', fit);
    // once in the page, so the phone's keyboard measures the room left under the form
    setTimeout(first, 0);

    const close = (asked: Asked | null): void => {
      pad?.dispose();
      vv?.removeEventListener('resize', fit);
      vv?.removeEventListener('scroll', fit);
      window.removeEventListener('resize', fit);
      wrap.remove();
      done(asked);
    };
    back.addEventListener('click', () => close(null));
    guest.addEventListener('click', () => {
      // a gesture, as ВЛЕЗ is: a phone that is not yet full screen gets there now
      if (TOUCH_FIRST) enterFullscreen();
      close(asGuest());
    });
    box.addEventListener('submit', (e) => {
      e.preventDefault();
      // pressing ВЛЕЗ is a gesture: a phone that is not yet full screen gets there now
      if (TOUCH_FIRST) enterFullscreen();
      const name = field.value.trim();
      const wrong = (text: string, at: HTMLInputElement): void => {
        tell(text, true);
        focus(at);
      };
      if (!name) return wrong(TEXT.net.badName, field);
      const pw = password.value;
      const device = remembered(name)?.device;
      if (make) {
        if (!isPassword(pw)) return wrong(TEXT.net.badPassword, password);
        if (onlyDigits(pw)) return wrong(TEXT.net.digitsOnly, password);
        if (weakPassword(pw, name)) return wrong(TEXT.net.weakPassword, password);
        if (repeat.value !== pw) {
          repeat.value = '';
          return wrong(TEXT.net.mismatch, repeat);
        }
      } else if (pw || !device) {
        if (!isPassword(pw)) return wrong(TEXT.net.badPassword, password);
      }
      // the name is kept only once the server lets it in (`rememberDevice`): never one taken or no player's
      close({ name, make, ...(pw ? { password: pw } : {}), ...(device ? { device } : {}) });
    });
  });
}
