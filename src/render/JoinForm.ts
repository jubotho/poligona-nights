import { TEXT } from '../data/text';
import { NET } from '../data/net';

const NAME_KEY = 'poligona-nights-name';

/**
 * Asking the name to play under in the shared world: a small form over the game (a real
 * text field, so a phone shows its keyboard and any alphabet can be typed). Remembers the
 * last name. Resolves with the name, or null when the player goes back.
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
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:10px;justify-content:flex-end;';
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
    row.append(back, join);
    box.append(title, ask, field, note, row);
    wrap.append(box);
    document.body.append(wrap);
    // the game listens for keys on the page: what is typed here is the form's
    const keep = (e: Event): void => e.stopPropagation();
    for (const t of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'wheel']) box.addEventListener(t, keep);
    setTimeout(() => field.focus(), 0);

    const close = (name: string | null): void => {
      wrap.remove();
      done(name);
    };
    back.addEventListener('click', () => close(null));
    box.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = field.value.trim();
      if (!name) {
        note.textContent = TEXT.net.badName;
        field.focus();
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
