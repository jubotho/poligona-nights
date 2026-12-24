import { TEXT } from '../../data/text';
import type { Slot } from '../../game/Slot';
import { arrestBand } from './ArrestBar';
import { UI } from './kit';
import type { HudKit } from './kit';

const DISPATCH = '#7fc8ff';
const OFFICER = '#ffd166';

/**
 * What is being said over the police radio, low in the middle under the action, small: who
 * speaks (the dispatcher, an officer) by its colour. On a phone over the speed and the
 * radio's plate.
 */
export class PoliceWords {
  constructor(private readonly k: HudKit) {}

  draw(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const said = me.policeRadio.words;
    if (!said) return;
    const k = this.k;
    const u = k.u;
    const color = said.officer ? OFFICER : DISPATCH;
    const font = `600 ${13 * u}px ${UI}`;
    c.font = font;
    const room = Math.min(k.touch ? 340 * u : 460 * u, w - 40);
    const lines = k.wrap(c, said.text, room - 28 * u);
    const wide = Math.max(...lines.map((l) => c.measureText(l).width), 90 * u) + 28 * u;
    const high = (22 + 17 * lines.length + 5) * u;
    const x = w / 2 - wide / 2,
      // the arrest bar takes their place on a phone: then they go under it
      y = !k.touch ? h - 34 * u - high : me.wanted.bustProgress > 0.02 ? arrestBand(h, u).bottom + 8 * u : h * 0.7 - 52 * u - high;
    k.panel(c, x, y, wide, high, color);
    k.text(c, said.officer ? TEXT.policeRadio.officer : TEXT.policeRadio.dispatch, x + 14 * u, y + 16 * u, `800 ${10 * u}px ${UI}`, color, 'left', false);
    lines.forEach((l, i) => k.text(c, l, x + 14 * u, y + (33 + 17 * i) * u, font, '#ffffff', 'left', false));
  }
}
