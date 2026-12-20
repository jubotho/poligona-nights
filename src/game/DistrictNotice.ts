import type { Vec2 } from '../core/math';
import { districts } from '../world/Districts';

/** What it needs of its player: where they are, and a line to tell them. */
interface DistrictHost {
  focus(): Vec2;
  readonly messages: { notify(text: string, color: string): void };
}

/** Seconds a player must stay in a new neighbourhood before it is named (no flicker along a border). */
const HOLD = 1.5;
/** The colour its name is told in. */
const COLOR = '#ffd36b';

/**
 * Naming the neighbourhood a player comes into (ж.к. Младост 1, кв. Дружба…), from its
 * real borders (`world/Districts.ts`): a line in the corner once they have been there a
 * moment. Not the one they start in.
 */
export class DistrictNotice {
  /** The one they are in ('' outside them all, and before they have been anywhere a moment), and the one they seem to be coming into and for how long. */
  here = '';
  private next = '';
  private held = 0;

  constructor(private readonly s: DistrictHost) {}

  reset(): void {
    this.here = this.next = '';
    this.held = 0;
  }

  update(dt: number): void {
    const f = this.s.focus();
    const d = districts().at(f.x, f.y);
    const id = d?.id ?? '';
    if (id === this.here) {
      this.next = '';
      return;
    }
    if (id !== this.next) {
      this.next = id;
      this.held = 0;
    }
    this.held += dt;
    if (this.held < HOLD) return;
    const first = this.here === '';
    this.here = id;
    this.next = '';
    if (d && !first) this.s.messages.notify(d.name, COLOR);
  }
}
