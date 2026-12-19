import { TEXT } from '../data/text';
import { NET, PLAYERS } from '../data/net';
import { TOUCH_FIRST, enterFullscreen } from '../core/Device';
import { isPin, nameKey } from '../net/names';
import { nameKeyboard } from './NameKeyboard';

const NAME_KEY = 'poligona-nights-name';
/**
 * Each name this browser came in under: its PIN, so it need not be typed again here, and
 * the key the server gave this device for it (a name shut by others' wrong PINs stays open
 * to it).
 */
const PINS_KEY = 'poligona-nights-pins';

interface Known {
  pin: string;
  device: string;
}

function pins(): Record<string, Known> {
  try {
    const raw = JSON.parse(localStorage.getItem(PINS_KEY) ?? '{}') as unknown;
    if (!raw || typeof raw !== 'object') return {};
    const out: Record<string, Known> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const e = v as Partial<Known> | null;
      if (e && typeof e === 'object' && typeof e.pin === 'string') out[k] = { pin: e.pin, device: typeof e.device === 'string' ? e.device : '' };
    }
    return out;
  } catch {
    return {};
  }
}

function keep(all: Record<string, Known>): void {
  try {
    localStorage.setItem(PINS_KEY, JSON.stringify(all));
  } catch {
    /* storage blocked */
  }
}

/** The server let `name` in with `pin`, and gave this device `device` for it: both brought next time here. */
export function rememberPin(name: string, pin: string, device: string): void {
  const all = pins();
  all[nameKey(name)] = { pin, device: device || all[nameKey(name)]?.device || '' };
  keep(all);
}

/** The PIN and device key remembered here for `name` (null: none, or its PIN was forgotten). */
export function remembered(name: string): { name: string; pin: string; device: string } | null {
  const e = pins()[nameKey(name)];
  return e?.pin ? { name, pin: e.pin, device: e.device } : null;
}

/** The server said `pin` is wrong for `name`: forgotten, if it was the one remembered (the device's key stays). */
export function forgetPin(name: string, pin: string): void {
  const all = pins();
  const e = all[nameKey(name)];
  if (!e || e.pin !== pin) return;
  e.pin = '';
  keep(all);
}
/** Below this much visible height the form is one row at the top. */
const COMPACT_BELOW = 300;

/**
 * Asking the name to play under in the shared world, and its PIN (`PLAYERS.pinDigits`
 * digits, the player's own: a name new to the server is theirs with it): a small form over
 * the game. Remembers the last name, and the PIN of each name let in here. Resolves with
 * them, or null when the player goes back.
 *
 * On a computer it is a real text field (any alphabet). On a phone the phone's own
 * keyboard never comes up (lying sideways it can cover the whole page, field and all):
 * the fields are read-only and the game's own keyboard (`NameKeyboard`) sits under them,
 * writing into the one last touched (digits for the PIN), the form one row at the top. It keeps to the part of the page the browser shows
 * (`visualViewport`), and is one row there too whenever that is short.
 */
export function askName(error = ''): Promise<{ name: string; pin: string; device: string } | null> {
  return new Promise((done) => {
    const wrap = document.createElement('div');
    wrap.style.cssText =
      'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(4,6,14,0.72);z-index:50;font-family:"Avenir Next","Segoe UI",Arial,sans-serif;';
    const box = document.createElement('form');
    box.style.cssText =
      'background:#141826;border:1px solid rgba(255,255,255,0.14);border-radius:14px;padding:22px 22px 18px;width:min(360px,88vw);color:#fff;box-shadow:0 12px 40px rgba(0,0,0,0.5);';
    const title = document.createElement('div');
    title.textContent = TEXT.net.title;
    title.style.cssText = 'font-weight:800;letter-spacing:0.12em;color:#28e0ff;margin-bottom:8px;';
    const ask = document.createElement('div');
    ask.textContent = TEXT.net.ask;
    ask.style.cssText = 'opacity:0.85;margin-bottom:12px;';
    const field = document.createElement('input');
    field.type = 'text';
    field.maxLength = NET.nameMax;
    field.placeholder = TEXT.net.placeholder;
    field.autocomplete = 'off';
    field.enterKeyHint = 'go';
    field.style.cssText =
      'width:100%;box-sizing:border-box;font-size:18px;padding:10px 12px;border-radius:8px;border:1px solid rgba(255,255,255,0.25);background:#0b0e18;color:#fff;outline:none;';
    try {
      field.value = localStorage.getItem(NAME_KEY) ?? '';
    } catch {
      /* storage blocked */
    }
    const pin = document.createElement('input');
    pin.type = 'text';
    pin.maxLength = PLAYERS.pinDigits;
    pin.placeholder = TEXT.net.pinPlaceholder;
    pin.autocomplete = 'off';
    pin.inputMode = 'numeric';
    pin.enterKeyHint = 'go';
    pin.name = 'pin';
    pin.style.cssText = field.style.cssText + 'letter-spacing:0.3em;text-align:center;';
    // hidden as it is typed, a dot a digit; where the browser can, without being a password
    // field, so no password manager offers to keep it (the game remembers it itself)
    if (CSS.supports('-webkit-text-security', 'disc')) pin.style.setProperty('-webkit-text-security', 'disc');
    else pin.type = 'password';
    field.name = 'name';
    /** The PIN shown was this browser's for the name: another name takes it away. */
    let known = false;
    const fill = (): void => {
      const kept = pins()[nameKey(field.value.trim())]?.pin;
      if (kept) pin.value = kept;
      else if (known) pin.value = '';
      known = !!kept;
    };
    fill();
    // the hint, until something is wrong
    const note = document.createElement('div');
    const tell = (text: string, wrong: boolean): void => {
      note.textContent = text;
      note.style.color = wrong ? '#ffc233' : 'rgba(255,255,255,0.6)';
    };
    tell(error || TEXT.net.pinHint, !!error);
    note.style.cssText += 'min-height:18px;font-size:13px;margin:8px 0 6px;';
    const back = document.createElement('button');
    back.type = 'button';
    back.textContent = TEXT.net.back;
    const join = document.createElement('button');
    join.type = 'submit';
    join.textContent = TEXT.net.join;
    for (const b of [back, join]) b.style.cssText = 'font-weight:800;letter-spacing:0.08em;padding:10px 18px;border-radius:8px;border:0;cursor:pointer;font-size:15px;';
    back.style.background = 'rgba(255,255,255,0.12)';
    back.style.color = '#fff';
    join.style.background = '#28e0ff';
    join.style.color = '#04101a';
    // one fixed layout, restyled when the room changes: the field is never moved in the
    // page, which would take its focus and so put the phone's keyboard away at once
    const line = document.createElement('div');
    line.append(field, pin, back, join);
    box.append(title, ask, line, note);
    const typed = (): void => tell(TEXT.net.pinHint, false);
    field.addEventListener('input', () => {
      fill();
      typed();
    });
    pin.addEventListener('input', () => {
      pin.value = pin.value.replace(/[^0-9]/g, '');
      known = false;
      typed();
    });
    const pad = TOUCH_FIRST
      ? nameKeyboard(field, NET.nameMax, () => {
          if (aimed === field) fill();
          else known = false;
          typed();
        })
      : null;
    /** The field the phone's keyboard writes into, lit. */
    let aimed = field;
    const aim = (to: HTMLInputElement): void => {
      aimed = to;
      pad?.aim(to, to === pin ? PLAYERS.pinDigits : NET.nameMax, to === pin);
      for (const f of [field, pin]) f.style.borderColor = f === to ? '#28e0ff' : 'rgba(255,255,255,0.25)';
    };
    if (pad) {
      for (const f of [field, pin]) {
        f.readOnly = true;
        f.inputMode = 'none';
        f.tabIndex = -1;
        f.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          aim(f);
        });
      }
      box.append(pad.el);
      // a name already there: the PIN is what is left to type
      aim(field.value && !pin.value ? pin : field);
    }
    wrap.append(box);
    document.body.append(wrap);
    // the game listens for keys on the page: what is typed here is the form's
    const keep = (e: Event): void => e.stopPropagation();
    for (const t of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'wheel']) box.addEventListener(t, keep);
    if (!pad) setTimeout(() => (field.value && !pin.value ? pin : field).focus(), 0);

    const vv = window.visualViewport;
    let compact: boolean | null = null;
    const fit = (): void => {
      const top = vv?.offsetTop ?? 0,
        height = vv?.height ?? window.innerHeight;
      wrap.style.top = `${top}px`;
      wrap.style.height = `${height}px`;
      wrap.style.bottom = 'auto';
      const small = !!pad || height < COMPACT_BELOW;
      if (small === compact) return;
      compact = small;
      title.style.display = ask.style.display = small ? 'none' : '';
      wrap.style.alignItems = small ? 'flex-start' : 'center';
      box.style.padding = small ? '6px 8px' : '22px 22px 18px';
      box.style.width = pad ? 'min(760px,98vw)' : small ? 'min(560px,96vw)' : 'min(360px,88vw)';
      box.style.boxSizing = 'border-box';
      box.style.marginTop = small ? '4px' : '0';
      field.style.padding = small ? '6px 10px' : '10px 12px';
      note.style.margin = small ? '2px 0 0' : '8px 0 0';
      note.style.minHeight = small ? '0' : '18px';
      // a phone, or little room: [field][ВЛЕЗ][НАЗАД] in one row; else the field over [НАЗАД][ВЛЕЗ]
      line.style.cssText = `display:flex;gap:${small ? 8 : 10}px;align-items:center;flex-wrap:${small ? 'nowrap' : 'wrap'};justify-content:flex-end;`;
      field.style.flex = small ? '1 1 0' : '1 1 100%';
      field.style.minWidth = '0';
      field.style.marginBottom = small ? '0' : '4px';
      // [name] then [PIN] beside the buttons; in one row the PIN is narrow
      pin.style.flex = small ? '0 0 4.6em' : '1 1 0';
      pin.style.minWidth = '0';
      pin.style.padding = field.style.padding;
      pin.style.order = '0';
      join.style.order = small ? '1' : '2';
      back.style.order = small ? '2' : '1';
      for (const b of [back, join]) b.style.padding = small ? '8px 12px' : '10px 18px';
    };
    fit();
    vv?.addEventListener('resize', fit);
    vv?.addEventListener('scroll', fit);
    window.addEventListener('resize', fit);

    const close = (name: { name: string; pin: string; device: string } | null): void => {
      pad?.dispose();
      vv?.removeEventListener('resize', fit);
      vv?.removeEventListener('scroll', fit);
      window.removeEventListener('resize', fit);
      wrap.remove();
      done(name);
    };
    back.addEventListener('click', () => close(null));
    box.addEventListener('submit', (e) => {
      e.preventDefault();
      // pressing ВЛЕЗ is a gesture: a phone that is not yet full screen gets there now
      if (TOUCH_FIRST) enterFullscreen();
      const name = field.value.trim();
      if (!name) {
        tell(TEXT.net.badName, true);
        if (pad) aim(field);
        else field.focus();
        return;
      }
      if (!isPin(pin.value)) {
        tell(TEXT.net.badPin, true);
        if (pad) aim(pin);
        else pin.focus();
        return;
      }
      try {
        localStorage.setItem(NAME_KEY, name);
      } catch {
        /* storage blocked */
      }
      close({ name, pin: pin.value, device: pins()[nameKey(name)]?.device ?? '' });
    });
  });
}
