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
const CYAN = '#28e0ff';
const LINE = 'rgba(255,255,255,0.25)';

/**
 * Asking who plays in the shared world, in two steps. First one big ▶ ИГРАЙ (in at once: as
 * the account this device is let in with, else as this browser's guest, or a new guest the
 * server names, `PLAYERS.guest`), and under it two plain buttons, ИМАМ АКАУНТ and НОВ АКАУНТ
 * (and КАТО ГОСТ when ▶ ИГРАЙ is an account's). Either opens the form on its side: a name and its
 * password, or a name and a password typed twice (`PLAYERS.password`: small Latin letters and
 * digits, capitals typed made small), the two buttons now its tabs; НАЗАД goes back to the first
 * step. The form opens straight on the form when it is told a name (a refusal to put right).
 * Remembers the last name let in; a name this device was let in under needs no password
 * (`remembered`). Resolves with what was asked, or null when the player goes back.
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
    let stage: 'pick' | 'form' = state.name ? 'form' : 'pick';
    const wrap = document.createElement('div');
    wrap.style.cssText =
      'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(4,6,14,0.72);z-index:50;font-family:"Avenir Next","Segoe UI",Arial,sans-serif;';
    const box = document.createElement('form');
    box.style.cssText =
      'background:#141826;border:1px solid rgba(255,255,255,0.14);border-radius:14px;padding:22px 22px 18px;width:min(380px,88vw);color:#fff;box-shadow:0 12px 40px rgba(0,0,0,0.5);box-sizing:border-box;';
    box.autocomplete = 'on';
    const title = document.createElement('div');
    title.textContent = TEXT.net.title;
    title.style.cssText = 'font-weight:800;letter-spacing:0.12em;color:#28e0ff;margin-bottom:14px;text-align:center;';

    // the first step: ▶ ИГРАЙ, as this device's account or this browser's guest
    const known0 = lastName ? remembered(lastName) : null;
    const account = known0 && !known0.guest ? known0 : null;
    const mine = asGuest();
    const pick = document.createElement('div');
    const play = document.createElement('button');
    play.type = 'button';
    play.dataset.play = '';
    if (!account) play.dataset.guest = '';
    play.textContent = TEXT.net.play;
    play.style.cssText = `width:100%;font-weight:800;letter-spacing:0.1em;padding:16px 12px;border-radius:12px;border:0;cursor:pointer;font-size:20px;font-family:inherit;background:${CYAN};color:#04101a;`;
    const who = document.createElement('div');
    who.dataset.who = '';
    who.textContent = account ? TEXT.net.playAs(account.name) : mine.device ? TEXT.net.playAsGuest(mine.name) : TEXT.net.playNewGuest;
    who.style.cssText = 'font-size:13px;color:rgba(255,255,255,0.65);margin:8px 0 16px;line-height:1.35;text-align:center;';
    pick.append(play, who);

    // ИМАМ АКАУНТ / НОВ АКАУНТ: plain buttons on the first step, the form's tabs on the second
    const choices = document.createElement('div');
    choices.style.cssText = 'display:flex;gap:8px;';
    const choice = (label: string): HTMLButtonElement => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText = 'flex:1 1 0;min-width:0;font-weight:800;letter-spacing:0.06em;border-radius:10px;cursor:pointer;font-family:inherit;white-space:nowrap;';
      return b;
    };
    const loginTab = choice(TEXT.net.login);
    loginTab.dataset.side = 'login';
    const makeTab = choice(TEXT.net.make);
    makeTab.dataset.side = 'make';
    choices.append(loginTab, makeTab);
    // ▶ ИГРАЙ is an account's: the guest is a third button
    const guest = account ? choice(TEXT.net.asGuest) : null;
    if (guest) {
      guest.dataset.guest = '';
      choices.append(guest);
    }
    const leave = document.createElement('button');
    leave.type = 'button';
    leave.textContent = TEXT.net.back;
    leave.style.cssText = 'display:block;margin:14px auto 0;background:none;border:0;color:rgba(255,255,255,0.55);font-size:13px;letter-spacing:0.08em;font-weight:700;cursor:pointer;font-family:inherit;padding:6px 12px;';

    // the second step: the form
    const formPart = document.createElement('div');
    const ask = document.createElement('div');
    ask.style.cssText = 'opacity:0.85;margin:12px 0;';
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
    const back = document.createElement('button');
    back.type = 'button';
    back.textContent = TEXT.net.back;
    back.dataset.back = '';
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
    formPart.append(ask, line);

    const note = document.createElement('div');
    note.dataset.note = '';
    note.style.cssText = 'font-size:13px;line-height:1.35;';
    /** The note under the fields: a hint, or what is wrong (`data-wrong`, which automated runs read). */
    const tell = (text: string, wrong: boolean): void => {
      note.textContent = text;
      note.dataset.wrong = String(wrong);
      note.style.color = wrong ? '#ffc233' : 'rgba(255,255,255,0.6)';
    };
    box.append(title, pick, choices, formPart, note, leave);

    /** This device is let in under the name typed, with no password. */
    const known = (): boolean => !make && !!remembered(field.value.trim());
    /** What the note says when nothing is wrong. */
    const hint = (): void => {
      const name = field.value.trim();
      tell(stage === 'pick' ? '' : make ? TEXT.net.hintMake : known() ? TEXT.net.hintRemembered(name) : '', false);
    };
    const show = (): void => {
      const form = stage === 'form';
      pick.style.display = form ? 'none' : '';
      leave.style.display = form ? 'none' : 'block';
      formPart.style.display = form ? '' : 'none';
      for (const [b, on] of [[loginTab, form && !make], [makeTab, form && make], [guest, false]] as const) {
        if (!b) continue;
        // a button on either step: a filled face and a clear edge
        b.style.background = on ? 'rgba(40,224,255,0.18)' : 'rgba(255,255,255,0.10)';
        b.style.color = on ? CYAN : '#fff';
        b.style.border = `1px solid ${on ? CYAN : 'rgba(255,255,255,0.35)'}`;
        b.style.opacity = form && !on ? '0.7' : '1';
        if (b !== guest) b.setAttribute('aria-pressed', String(on));
      }
      if (guest) guest.style.display = form ? 'none' : '';
      ask.textContent = make ? TEXT.net.askMake : TEXT.net.askLogin;
      repeat.style.display = make ? '' : 'none';
      join.textContent = make ? TEXT.net.create : TEXT.net.join;
      password.autocomplete = make ? 'new-password' : 'current-password';
      repeat.autocomplete = 'new-password';
      password.placeholder = known() ? TEXT.net.rememberedPlaceholder : TEXT.net.passwordPlaceholder;
    };
    /** To the form, on the side asked (or back to the first step). */
    const go = (to: 'pick' | 'form', toMake = make): void => {
      if (to === stage && toMake === make) return;
      if (toMake !== make) password.value = repeat.value = '';
      stage = to;
      make = toMake;
      show();
      hint();
      compact = null;
      fit();
      first();
    };
    loginTab.addEventListener('click', () => go('form', false));
    makeTab.addEventListener('click', () => go('form', true));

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
    /** The first field left to fill; on the first step, ▶ ИГРАЙ (Enter plays). */
    const first = (): void => {
      if (stage === 'pick') {
        if (!pad) play.focus();
        return;
      }
      focus(!field.value.trim() ? field : known() ? field : !password.value ? password : make && !repeat.value ? repeat : field);
    };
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
      formPart.append(pad.el);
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
    function fit(): void {
      const top = vv?.offsetTop ?? 0,
        height = vv?.height ?? window.innerHeight;
      wrap.style.top = `${top}px`;
      wrap.style.height = `${height}px`;
      wrap.style.bottom = 'auto';
      // the form on a phone, or with little room: one row at the top, the keys under it
      const small = stage === 'form' && (!!pad || height < COMPACT_BELOW);
      if (small === compact) return;
      compact = small;
      const form = stage === 'form';
      title.style.display = ask.style.display = small ? 'none' : '';
      wrap.style.alignItems = small ? 'flex-start' : 'center';
      box.style.padding = small ? '6px 8px' : '22px 22px 18px';
      box.style.width = small ? (pad ? 'min(760px,98vw)' : 'min(620px,96vw)') : form ? 'min(380px,88vw)' : 'min(420px,90vw)';
      box.style.marginTop = small ? '4px' : '0';
      for (const b of [loginTab, makeTab, guest]) {
        if (!b) continue;
        b.style.padding = small ? '6px 8px' : form ? '9px 10px' : '13px 10px';
        b.style.fontSize = small ? '13px' : form ? '14px' : '15px';
      }
      choices.style.marginBottom = small ? '6px' : '0';
      note.style.margin = small ? '2px 0 0' : '8px 0 0';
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
    }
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
    /** In at once: as the account (▶ ИГРАЙ of a device let in), or as the guest. */
    const playNow = (asGuestToo: boolean): void => {
      // a gesture, as ВЛЕЗ is: a phone that is not yet full screen gets there now
      if (TOUCH_FIRST) enterFullscreen();
      close(account && !asGuestToo ? account : asGuest());
    };
    leave.addEventListener('click', () => close(null));
    back.addEventListener('click', () => {
      tell('', false);
      go('pick');
    });
    play.addEventListener('click', () => playNow(false));
    guest?.addEventListener('click', () => playNow(true));
    box.addEventListener('submit', (e) => {
      e.preventDefault();
      if (stage === 'pick') return playNow(false);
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
