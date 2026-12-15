import type { DeviceKind } from '../core/Device';
import { VIEWS } from '../data/views';
import type { ViewDef } from '../data/views';

// v2: games used to start in first person and every browser had remembered it;
// a new key lets everyone start in third person once, then remembers their V again
const KEY = 'poligona-nights-view-v2';

/** Which view the player picked (V switches, the choice is remembered). The renderer reads it. */
export class Views {
  /** The views this device offers, in V order. */
  readonly list: ViewDef[];
  current: ViewDef;

  constructor(device: DeviceKind = 'computer') {
    const list = VIEWS.filter((v) => !v.devices || v.devices.includes(device));
    this.list = list.length ? list : VIEWS;
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {
      /* private mode / no storage (tests) */
    }
    this.current = this.list.find((v) => v.id === saved) ?? this.list[0]!;
  }

  /** Step to the next view (or a given one) and remember it. */
  next(id?: string): ViewDef {
    const i = this.list.indexOf(this.current);
    this.current = (id ? this.list.find((v) => v.id === id) : undefined) ?? this.list[(i + 1) % this.list.length]!;
    try {
      localStorage.setItem(KEY, this.current.id);
    } catch {
      /* private mode */
    }
    return this.current;
  }
}
