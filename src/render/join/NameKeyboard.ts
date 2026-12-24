import { NAME_KEYBOARD } from '../../data/phone';
import { TEXT } from '../../data/text';
import { buzz } from '../../core/Device';

export interface NameKeyboard {
  el: HTMLElement;
  /** Turns it to another field (a password: digits and small Latin letters, no capitals, no space). */
  aim(field: HTMLInputElement, maxLength: number, password: boolean): void;
}

/**
 * The game's own keyboard for a name, on a phone: keys beside the form instead of the
 * phone's keyboard, which lying sideways can cover the whole page. It writes into the field
 * it is aimed at (kept read-only, so the phone's keyboard never comes up). A name starts
 * with a capital, and so does each word after a space; ⇧ makes the next letter the other
 * case. The keys fill the room they are given, all of one width, as on any phone. Layouts
 * and sizes: `NAME_KEYBOARD` (`src/data/phone.ts`); its looks: `join.css`.
 */
export function nameKeyboard(first: HTMLInputElement, maxLength: number, onChange: () => void): NameKeyboard {
  let field = first,
    max = maxLength,
    password = false,
    layout = 0;
  /** ⇧ pressed for the next letter (it turns the automatic capital off too). */
  let shift = false;
  const pad = document.createElement('div');
  pad.className = 'join-pad';

  const capital = (): boolean => !password && (field.value === '' || field.value.endsWith(' ')) !== shift;
  const key = (label: string, id: string, press: () => void, kind = ''): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.tabIndex = -1;
    b.textContent = label;
    b.dataset.key = id;
    b.className = `join-key ${kind}`;
    // on the finger's touch, not the click after it: typing fast must not lose letters
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      buzz(8);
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
  const erase = (): void => {
    field.value = [...field.value].slice(0, -1).join('');
    shift = false;
    onChange();
  };
  const line = (...keys: HTMLElement[]): HTMLElement => {
    const row = document.createElement('div');
    row.className = 'join-keys';
    row.append(...keys);
    return row;
  };

  /** What the keys now show: they are made again only when it changes, so a pressed one stays lit. */
  let drawn = '';
  const draw = (): void => {
    const up = capital();
    const now = [password, layout, up].join();
    if (now === drawn) return;
    drawn = now;
    const rows = password ? NAME_KEYBOARD.password : NAME_KEYBOARD.layouts[layout]!.rows;
    // a password's fewer rows are as tall together as a name's: the keyboard stays where it is
    const named = NAME_KEYBOARD.layouts[layout]!.rows.length + 1;
    pad.style.setProperty('--key-height', `${(NAME_KEYBOARD.keyHeight * named) / (password ? rows.length : named)}px`);
    pad.style.setProperty('--columns', String(Math.max(...rows.map((r) => r.length))));
    const lines = rows.map((row, i) => {
      const keys: HTMLElement[] = [...row].map((ch) => key(up ? ch.toLocaleUpperCase('bg') : ch, ch, () => type(ch)));
      // ⇧ and ⌫ at the two ends of the last row of letters
      if (i === rows.length - 1) {
        const left = password ? document.createElement('span') : key(TEXT.net.keys.shift, 'shift', () => (shift = !shift), up ? 'side on' : 'side');
        if (password) left.className = 'join-key side none';
        keys.unshift(left);
        keys.push(key(TEXT.net.keys.erase, 'erase', erase, 'side'));
      }
      return line(...keys);
    });
    if (!password) {
      const next = (layout + 1) % NAME_KEYBOARD.layouts.length;
      const space = (): void => {
        if (field.value !== '' && !field.value.endsWith(' ')) type(' ');
      };
      lines.push(line(key(NAME_KEYBOARD.layouts[next]!.label, 'layout', () => (layout = next), 'word'), key(TEXT.net.keys.space, 'space', space, 'space')));
    }
    pad.replaceChildren(...lines);
  };
  draw();
  return {
    el: pad,
    aim: (to, most, secret) => {
      field = to;
      max = most;
      password = secret;
      shift = false;
      draw();
    },
  };
}
