import { VIEWS } from '../data/views';
import type { ViewDef } from '../data/views';

const KEY = 'poligona-nights-view';

/** Which view the player picked (V switches, the choice is remembered). The renderer reads it. */
export class Views {
  current: ViewDef;

  constructor() {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {
      /* private mode / no storage (tests) */
    }
    this.current = VIEWS.find((v) => v.id === saved) ?? VIEWS[0]!;
  }

  /** Step to the next view (or a given one) and remember it. */
  next(id?: string): ViewDef {
    const i = VIEWS.indexOf(this.current);
    this.current = (id ? VIEWS.find((v) => v.id === id) : undefined) ?? VIEWS[(i + 1) % VIEWS.length]!;
    try {
      localStorage.setItem(KEY, this.current.id);
    } catch {
      /* private mode */
    }
    return this.current;
  }
}
