import { NAME_KEYBOARD } from '../data/phone';
import { TEXT } from '../data/text';

/**
 * The game's own keyboard for a name, on a phone: rows of keys under the form instead of
 * the phone's keyboard, which lying sideways can cover the whole page. It writes into
 * `field` (kept read-only, so the phone's keyboard never comes up). A name starts with a
 * capital, and so does each word after a space; ⇧ makes the next letter the other case.
 * `aim` turns it to another field (a password: digits and small Latin letters, no capitals,
 * no space). Layouts and sizes: `NAME_KEYBOARD` (`src/data/phone.ts`).
 */
export function nameKeyboard(first: HTMLInputElement, maxLength: number, onChange: () => void): { el: HTMLElement; dispose: () => void; aim: (field: HTMLInputElement, maxLength: number, password: boolean) => void } {
  let field = first,
    max = maxLength,
    password = false;
  const pad = document.createElement('div');
  pad.style.cssText = 'display:flex;flex-direction:column;gap:5px;width:100%;box-sizing:border-box;margin-top:8px;user-select:none;-webkit-user-select:none;touch-action:manipulation;';
  let layout = 0;
  /** ⇧ pressed for the next letter (it turns the automatic capital off too). */
  let shift = false;
  const capital = (): boolean => {
    if (password) return false;
    const auto = field.value === '' || field.value.endsWith(' ');
    return auto !== shift;
  };
  const keyH = (): number => {
    const rows = password ? NAME_KEYBOARD.password.length : NAME_KEYBOARD.layouts[layout]!.rows.length + 1;
    // the room under the form: from where the keys start, once they are in the page
    const above = pad.isConnected ? pad.getBoundingClientRect().top - (window.visualViewport?.offsetTop ?? 0) : 90;
    const room = (window.visualViewport?.height ?? window.innerHeight) - above - 6;
    return Math.max(30, Math.min(NAME_KEYBOARD.keyHeight, Math.floor(room / rows) - 5));
  };
  const key = (label: string, id: string, grow: number, press: () => void, dark = false): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.dataset.key = id;
    b.style.cssText =
      `flex:${grow} 1 0;min-width:0;height:${keyH()}px;border:0;border-radius:7px;font-size:19px;font-weight:600;padding:0;cursor:pointer;` +
      `color:#fff;background:${dark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.18)'};font-family:inherit;`;
    // on the finger's touch, not the click after it: typing fast must not lose letters
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      press();
      draw();
    });
    return b;
  };
  const type = (ch: string): void => {
    if ([...field.value].length >= max) return;
    field.value += capital() ? ch.toLocaleUpperCase('bg') : ch;
    shift = false;
    onChange();
  };
  const erase = (): HTMLButtonElement =>
    key(TEXT.net.keys.erase, 'erase', 1.5, () => {
      field.value = [...field.value].slice(0, -1).join('');
      shift = false;
      onChange();
    }, true);
  const draw = (): void => {
    const def = NAME_KEYBOARD.layouts[layout]!;
    const up = capital();
    pad.replaceChildren();
    if (password) {
      // the digits and the letters only, ⌫ at the end of the last row
      NAME_KEYBOARD.password.forEach((row, i) => {
        const line = document.createElement('div');
        line.style.cssText = 'display:flex;gap:5px;justify-content:center;';
        for (const ch of row) line.append(key(ch, ch, 1, () => type(ch)));
        if (i === NAME_KEYBOARD.password.length - 1) line.append(erase());
        pad.append(line);
      });
      return;
    }
    for (const row of def.rows) {
      const line = document.createElement('div');
      line.style.cssText = 'display:flex;gap:5px;justify-content:center;';
      for (const ch of row) line.append(key(up ? ch.toLocaleUpperCase('bg') : ch, ch, 1, () => type(ch)));
      pad.append(line);
    }
    const next = NAME_KEYBOARD.layouts[(layout + 1) % NAME_KEYBOARD.layouts.length]!;
    const last = document.createElement('div');
    last.style.cssText = 'display:flex;gap:5px;';
    const sh = key(TEXT.net.keys.shift, 'shift', 1.5, () => (shift = !shift), true);
    if (up) sh.style.background = 'rgba(40,224,255,0.45)';
    last.append(
      sh,
      key(next.label, 'layout', 1.5, () => (layout = (layout + 1) % NAME_KEYBOARD.layouts.length), true),
      key(TEXT.net.keys.space, 'space', 5, () => {
        if (field.value !== '' && !field.value.endsWith(' ')) type(' ');
      }),
      erase(),
    );
    pad.append(last);
  };
  draw();
  window.visualViewport?.addEventListener('resize', draw);
  window.addEventListener('resize', draw);
  return {
    el: pad,
    aim: (to, most, secret) => {
      field = to;
      max = most;
      password = secret;
      shift = false;
      draw();
    },
    dispose: () => {
      window.visualViewport?.removeEventListener('resize', draw);
      window.removeEventListener('resize', draw);
    },
  };
}
