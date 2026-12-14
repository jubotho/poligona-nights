import { DEFAULT_VIEW, MENU_VIEW, VIEWS } from '../data/views';
import type { ViewDef } from '../data/views';

const KEY = 'poligona-nights-view';

/**
 * Which view the player picked (V cycles, the choice is remembered). The simulation
 * only needs to know whether the mouse turns the view (then W walks where you look);
 * the renderers read the rest.
 */
export class Views {
  current: ViewDef;

  constructor() {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {
      /* private mode / no storage (tests) */
    }
    // older builds saved '3d' on every start, so it says nothing about what the player chose
    if (saved === '3d') saved = null;
    this.current = VIEWS.find((v) => v.id === (saved ?? DEFAULT_VIEW)) ?? VIEWS[0]!;
  }

  /** What to draw: the menu always flies over the district from above. */
  shown(inMenu: boolean): ViewDef {
    return inMenu && this.current.renderer === '3d' ? (VIEWS.find((v) => v.id === MENU_VIEW) ?? this.current) : this.current;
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

  /** The renderer could not do 3D: fall back to the flat view and stay there. */
  forceFlat(): void {
    if (this.current.renderer === '3d') this.current = VIEWS.find((v) => v.renderer === '2d') ?? this.current;
  }
}
