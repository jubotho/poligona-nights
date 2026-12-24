import './join.css';
import { TEXT } from '../../data/text';
import { NET, PLAYERS } from '../../data/net';
import { TOUCH_FIRST, enterFullscreen } from '../../core/Device';
import { isPassword, nameKey, onlyDigits, typedPassword, weakPassword } from '../../net/names';
import { nameKeyboard } from './NameKeyboard';
import { accounts, asGuest, remembered } from './known';
import type { Asked } from './known';

/** What is wrong with the last thing asked, and where it is put right. */
export interface Wrong {
  error: string;
  /** The form that puts it right (none: where the player was). */
  side?: 'login' | 'make';
  /** The name it was asked with, and the field to correct. */
  name?: string;
  at?: 'name' | 'password';
}

export interface JoinForm {
  /** What the player asks (null: back to the title screen). Asked again when that was refused, saying why. */
  ask(wrong?: Wrong): Promise<Asked | null>;
  /** The player is in (or the page goes on without them): the form goes. */
  close(): void;
}

/** Below this much visible height with no keyboard of ours (a phone's own is up) the form is one row. */
const ROW_BELOW = 300;
/** Below this much the labels over the fields go. */
const SHORT_BELOW = 345;

const EYE = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path class="join-lash" d="M4 20 20 4"/></svg>';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, ...inside: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  e.append(...inside);
  return e;
}

function button(cls: string, press: () => void, ...inside: (Node | string)[]): HTMLButtonElement {
  const b = el('button', cls, ...inside);
  b.type = 'button';
  b.addEventListener('click', press);
  return b;
}

/** A player's round badge: their first letter, in a colour of their name's own. */
function badge(name: string): HTMLElement {
  const b = el('span', 'join-badge', [...name][0]?.toLocaleUpperCase('bg') ?? '');
  let hue = 0;
  for (const ch of nameKey(name)) hue = (hue * 31 + ch.codePointAt(0)!) % 360;
  b.style.setProperty('--hue', String(hue));
  return b;
}

/**
 * Asking who plays in the shared world, over the whole page. It opens on who this device
 * knows (`known.ts`): one big ▶ ИГРАЙ, in at once as the last account played, else as its
 * guest, else as a new guest (`PLAYERS.guest`); beside it a row for every other account of
 * the device, the guest, ИМАМ АКАУНТ and НОВ АКАУНТ. Those two open the form: a name and a
 * password. A new password is typed once and shown while it is typed (the eye hides it), with
 * what it still lacks under it. The form stays up while the server is asked, so a refusal
 * is said beside what was typed.
 *
 * On a computer the fields are real (a password manager may keep the password). On a phone
 * the phone's own keyboard never comes up (lying sideways it can cover the whole page): the
 * fields are read-only and the game's own keyboard (`NameKeyboard`) stands beside them, or
 * under them on a phone held upright, writing into the one last touched.
 */
export function joinForm(): JoinForm {
  const T = TEXT.net;
  let stage: 'pick' | 'login' | 'make' = 'pick';
  let busy = false;
  let answer: ((asked: Asked | null) => void) | null = null;

  const root = el('form', 'join');
  root.autocomplete = 'on';
  root.noValidate = true;
  const title = el('h1', 'join-title');
  const back = button('join-back', () => goBack(), T.back);
  back.dataset.back = '';
  const note = el('p', 'join-note');
  note.dataset.note = '';
  note.setAttribute('role', 'status');
  /** The note: a hint, or what is wrong (`data-wrong`, which automated runs read). */
  const tell = (text: string, wrong = false): void => {
    note.textContent = text;
    note.dataset.wrong = String(wrong);
  };

  // ---- who plays
  const pick = el('section', 'join-pick');
  const row = (face: HTMLElement, name: string, about: string, press: () => void): HTMLButtonElement => button('join-row', press, face, el('span', 'join-text', el('b', '', name), el('small', '', about)));
  const icon = (sign: string): HTMLElement => el('span', 'join-badge plain', sign);
  const drawPick = (): void => {
    const [account, ...others] = accounts();
    const guest = asGuest();
    const known = account ?? (guest.device ? guest : null);
    const who = el('b', 'join-who', known ? known.name : T.newGuest);
    who.dataset.who = '';
    const about = el('small', '', account ? T.accountAbout : known ? T.guestAbout : T.newGuestAbout);
    const play = button('join-play', () => send(known ?? guest, play), el('span', 'join-me', ...(known ? [badge(known.name)] : []), el('span', 'join-text', who, about)), el('span', 'join-go', T.play));
    play.dataset.play = '';
    if (!account) play.dataset.guest = '';

    const rows = others.map((a) => {
      const r: HTMLButtonElement = row(badge(a.name), a.name, T.otherAbout, () => send(a, r));
      r.dataset.account = a.name;
      return r;
    });
    if (account) {
      const r: HTMLButtonElement = row(guest.device ? badge(guest.name) : icon('▶'), guest.device ? guest.name : T.asGuest, guest.device ? T.guestRow : T.asGuestAbout, () => send(guest, r));
      r.dataset.guest = '';
      rows.push(r);
    }
    const login = row(icon('→'), account ? T.loginOther : T.login, T.loginAbout, () => go('login'));
    login.dataset.side = 'login';
    const make = row(icon('+'), T.make, T.makeAbout, () => go('make'));
    make.dataset.side = 'make';
    if (!account) rows.push(make, login);
    pick.replaceChildren(play, el('div', 'join-side', el('div', 'join-rows', ...rows), ...(account ? [el('div', 'join-more', login, make)] : [])));
  };

  // ---- a name and a password
  const input = (name: string, max: number): HTMLInputElement => {
    const f = el('input', 'join-input');
    f.name = name;
    f.maxLength = max;
    f.enterKeyHint = 'go';
    f.autocapitalize = 'none';
    f.spellcheck = false;
    return f;
  };
  const field = input('name', NET.nameMax);
  field.type = 'text';
  field.autocomplete = 'username';
  const password = input('password', PLAYERS.password.max);
  const nameLabel = el('span', 'join-label');
  const passwordLabel = el('span', 'join-label');
  let shown = false;
  const showPassword = (on: boolean): void => {
    shown = on;
    password.type = on ? 'text' : 'password';
    eye.setAttribute('aria-label', on ? T.hidePassword : T.showPassword);
    eye.setAttribute('aria-pressed', String(on));
  };
  const eye = button('join-eye', () => {
    showPassword(!shown);
    aim(password);
  });
  eye.innerHTML = EYE;
  // the field keeps its focus (and a phone's own keyboard stays up) when the eye is pressed
  eye.addEventListener('pointerdown', (e) => e.preventDefault());
  const rules = el('ul', 'join-rules');
  const ruleTexts = [T.rules.length(PLAYERS.password.min, PLAYERS.password.max), T.rules.letters, T.rules.hard].map((text) => {
    const li = el('li', '', text);
    rules.append(li);
    return li;
  });
  const submit = el('button', 'join-submit');
  submit.type = 'submit';
  const other = button('join-other', () => go(stage === 'make' ? 'login' : 'make'));
  const fields = el('div', 'join-fields', el('label', 'join-field', nameLabel, field), el('div', 'join-field secret', el('label', '', passwordLabel, password), eye), rules, submit, other);
  const form = el('section', 'join-form', fields);

  /** The field written into: the one with the focus, or on a phone the one last touched. */
  let aimed = field;
  const pad = TOUCH_FIRST ? nameKeyboard(field, NET.nameMax, () => typed()) : null;
  const aimedAt = (f: HTMLInputElement): void => {
    aimed = f;
    for (const each of [field, password]) each.classList.toggle('aimed', each === f);
    pad?.aim(f, f === field ? NET.nameMax : PLAYERS.password.max, f === password);
    drawForm();
  };
  const aim = (f: HTMLInputElement): void => (pad ? aimedAt(f) : f.focus());
  for (const f of [field, password]) {
    f.addEventListener('input', () => typed());
    f.addEventListener('focus', () => aimedAt(f));
    if (!pad) continue;
    f.readOnly = true;
    f.inputMode = 'none';
    f.tabIndex = -1;
    f.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      aimedAt(f);
    });
  }
  if (pad) form.append(pad.el);

  /** This device is let in under the name typed, with no password. */
  const known = (): Asked | null => (stage === 'login' ? remembered(field.value.trim()) : null);
  const drawForm = (): void => {
    const make = stage === 'make';
    nameLabel.textContent = make ? T.nameNew : T.name;
    passwordLabel.textContent = make ? T.passwordNew : T.password;
    field.placeholder = T.placeholder;
    password.placeholder = known() ? T.rememberedPlaceholder : make ? T.passwordExample : T.password;
    password.autocomplete = make ? 'new-password' : 'current-password';
    const pw = password.value;
    const met = [isPassword(pw), pw !== '' && !onlyDigits(pw), isPassword(pw) && !weakPassword(pw, field.value.trim())];
    ruleTexts.forEach((li, i) => li.classList.toggle('met', met[i]!));
    // on a phone the button leads from the name to the password, then in
    submit.textContent = pad && aimed === field && !pw && !known() ? T.next : make ? T.create : T.join;
    other.textContent = make ? T.haveAccount : T.noAccount;
    other.dataset.side = make ? 'login' : 'make';
  };
  /** Something was typed: a password keeps small Latin letters and digits only, the player told when more was left out. */
  function typed(): void {
    let dropped = false;
    if (aimed === password) {
      const clean = typedPassword(password.value);
      if (password.value !== clean.password) password.value = clean.password;
      dropped = clean.dropped;
    }
    tell(dropped ? T.latinOnly : known() ? T.hintRemembered : '', dropped);
    drawForm();
    if (pad) aimed.scrollLeft = aimed.scrollWidth;
  }

  root.append(el('header', 'join-top', back, title), pick, form);

  // ---- from one to the other
  const draw = (): void => {
    root.dataset.stage = stage;
    title.textContent = stage === 'pick' ? (accounts().length || asGuest().device ? T.whoPlays : T.welcome) : stage === 'make' ? T.make : T.loginTitle;
    if (stage === 'pick') {
      drawPick();
      pick.append(note);
    } else {
      rules.before(note);
      drawForm();
    }
    fit();
  };
  const start = (): void => {
    if (stage !== 'pick') aim(field.value.trim() && !known() ? password : field);
    else if (!pad) pick.querySelector<HTMLButtonElement>('[data-play]')?.focus();
  };
  function go(to: typeof stage): void {
    if (busy) return;
    // the name goes along to the other side, a password never does
    if (stage === 'pick') field.value = '';
    password.value = '';
    stage = to;
    showPassword(to === 'make');
    tell('');
    draw();
    start();
  }
  function goBack(): void {
    if (busy) return;
    if (stage === 'pick') give(null);
    else go('pick');
  }
  const wait = (on: boolean, pressed?: HTMLElement): void => {
    busy = on;
    root.toggleAttribute('data-busy', on);
    for (const b of root.querySelectorAll('.waiting')) b.classList.remove('waiting');
    if (on) pressed?.classList.add('waiting');
  };
  const give = (asked: Asked | null): void => {
    if (!asked) close();
    answer?.(asked);
    answer = null;
  };
  /** Asks for it; the form waits for the answer (`ask` again, or `close`). */
  function send(asked: Asked, pressed: HTMLElement): void {
    if (busy) return;
    // a gesture: a phone that is not yet full screen gets there now
    if (TOUCH_FIRST) enterFullscreen();
    wait(true, pressed);
    tell(T.connecting);
    give(asked);
  }
  root.addEventListener('submit', (e) => {
    e.preventDefault();
    if (busy || stage === 'pick') return;
    const name = field.value.trim();
    const pw = password.value;
    const make = stage === 'make';
    const wrong = (text: string, at: HTMLInputElement): void => {
      aim(at);
      tell(text, true);
    };
    if (!name) return wrong(T.badName, field);
    const device = known()?.device;
    if (!pw && !device && aimed === field) return aim(password);
    if (make || pw || !device) {
      if (!isPassword(pw)) return wrong(T.badPassword, password);
      if (make && onlyDigits(pw)) return wrong(T.digitsOnly, password);
      if (make && weakPassword(pw, name)) return wrong(T.weakPassword, password);
    }
    // hidden again before it goes, so a password manager knows it for one
    showPassword(false);
    send({ name, make, ...(pw ? { password: pw } : {}), ...(device ? { device } : {}) }, submit);
  });

  // ---- on the page
  // the game listens for keys and fingers on the page: what is done here is the form's
  for (const t of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchmove', 'touchend', 'wheel']) {
    root.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
  }
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') goBack();
  });
  const vv = window.visualViewport;
  /** Keeps to the part of the page the browser shows (a phone's own keyboard may be up). */
  function fit(): void {
    const width = vv?.width ?? window.innerWidth,
      height = vv?.height ?? window.innerHeight;
    root.style.top = `${vv?.offsetTop ?? 0}px`;
    root.style.height = `${height}px`;
    root.dataset.room = !pad && height < ROW_BELOW ? 'row' : width < 600 && height > width ? 'tall' : height < SHORT_BELOW ? 'short' : 'wide';
  }
  if (pad) root.dataset.pad = '';
  const watch = (on: boolean): void => {
    const act = on ? 'addEventListener' : 'removeEventListener';
    vv?.[act]('resize', fit);
    vv?.[act]('scroll', fit);
    window[act]('resize', fit);
  };
  function close(): void {
    watch(false);
    root.remove();
  }

  return {
    close,
    ask: (wrong) =>
      new Promise((done) => {
        answer = done;
        wait(false);
        const open = root.isConnected;
        if (wrong?.side && wrong.side !== stage) go(wrong.side);
        if (wrong?.name !== undefined && stage !== 'pick') field.value = wrong.name;
        if (!open) {
          document.body.append(root);
          watch(true);
        }
        showPassword(stage === 'make');
        draw();
        if (wrong?.at === 'password' && stage === 'login') password.value = '';
        if (wrong?.at && stage !== 'pick') aim(wrong.at === 'name' ? field : password);
        else start();
        tell(wrong?.error ?? '', !!wrong);
      }),
  };
}
