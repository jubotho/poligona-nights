import { TEXT } from '../data/text';
import { NET } from '../data/net';
import { TOUCH_FIRST, enterFullscreen } from '../core/Device';
import { nameKeyboard } from './NameKeyboard';

const NAME_KEY = 'poligona-nights-name';
/** Below this much visible height the form is one row at the top. */
const COMPACT_BELOW = 300;

/**
 * Asking the name to play under in the shared world: a small form over the game.
 * Remembers the last name. Resolves with the name, or null when the player goes back.
 *
 * On a computer it is a real text field (any alphabet). On a phone the phone's own
 * keyboard never comes up (lying sideways it can cover the whole page, field and all):
 * the field is read-only and the game's own keyboard (`NameKeyboard`) sits under it, the
 * form one row at the top. It keeps to the part of the page the browser shows
 * (`visualViewport`), and is one row there too whenever that is short.
 */
export function askName(error = ''): Promise<string | null> {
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
    const note = document.createElement('div');
    note.textContent = error;
    note.style.cssText = 'min-height:18px;color:#ffc233;font-size:13px;margin:8px 0 6px;';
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
    line.append(field, back, join);
    box.append(title, ask, line, note);
    const pad = TOUCH_FIRST ? nameKeyboard(field, NET.nameMax, () => (note.textContent = '')) : null;
    if (pad) {
      field.readOnly = true;
      field.inputMode = 'none';
      field.tabIndex = -1;
      box.append(pad.el);
    }
    wrap.append(box);
    document.body.append(wrap);
    // the game listens for keys on the page: what is typed here is the form's
    const keep = (e: Event): void => e.stopPropagation();
    for (const t of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'wheel']) box.addEventListener(t, keep);
    if (!pad) setTimeout(() => field.focus(), 0);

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
      join.style.order = small ? '1' : '2';
      back.style.order = small ? '2' : '1';
      for (const b of [back, join]) b.style.padding = small ? '8px 12px' : '10px 18px';
    };
    fit();
    vv?.addEventListener('resize', fit);
    vv?.addEventListener('scroll', fit);
    window.addEventListener('resize', fit);

    const close = (name: string | null): void => {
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
        note.textContent = TEXT.net.badName;
        if (!pad) field.focus();
        return;
      }
      try {
        localStorage.setItem(NAME_KEY, name);
      } catch {
        /* storage blocked */
      }
      close(name);
    });
  });
}
