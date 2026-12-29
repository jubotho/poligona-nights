import { HOME } from '../data/home';
import { TEXT } from '../data/text';
import type { Action } from '../data/actions';
import type { DialogChoice, DialogTree } from '../data/dialogs';
import type { Slot } from './Slot';

/** A player's home as the save keeps it. */
export interface SavedHome {
  /** The money in its safe ($). */
  safe: number;
}

/** The safe's card, as a conversation. */
const SAFE = 'home_safe';
/** A sum that is all there is, whatever that is when the press comes (it is cut to what there is). */
const ALL = Number.MAX_SAFE_INTEGER;

/** Whole dollars of `amount`, no more than the `most` there is and never less than none. */
function whole(amount: number, most: number): number {
  return Number.isFinite(amount) ? Math.max(0, Math.min(Math.floor(amount), Math.floor(most))) : 0;
}

/**
 * One player's home (data/home.ts): the money in its safe. The room itself is a room like
 * any other (`own` in data/interiors.ts, game/Indoors.ts); the safe in it is used with the
 * interact key (`use` on the prop) and opens as a card: what is in the pocket, what is in the
 * safe, a press to move money either way (the verbs `safePut` and `safeTake`).
 */
export class Home {
  /** The money in the safe: out of the pocket, so no fine and no bill takes it. */
  safe = 0;
  /** The card, laid out anew whenever the money changes: its one node is replaced, the tree stays. */
  private readonly tree: DialogTree = { id: SAFE, start: 'open', nodes: {} };
  /** The money the card was laid out for. */
  private laid = { cash: -1, safe: -1 };

  constructor(private readonly s: Slot) {}

  reset(): void {
    this.safe = 0;
  }

  restore(saved: SavedHome | undefined): void {
    this.safe = saved ? Math.max(0, Math.round(saved.safe)) : 0;
  }

  /** For the save; nothing while there is nothing to keep. */
  snapshot(): SavedHome | null {
    return this.safe > 0 ? { safe: this.safe } : null;
  }

  /** From the pocket into the safe: as much of `amount` as they hold. Returns what went in. */
  put(amount: number): number {
    const n = whole(amount, this.s.player.cash);
    if (n) this.move(n);
    return n;
  }

  /** Out of the safe into the pocket: as much of `amount` as is in it. Returns what came out. */
  take(amount: number): number {
    const n = whole(amount, this.safe);
    if (n) this.move(-n);
    return n;
  }

  /** `n` from the pocket into the safe (negative: out of it). Money moved is neither earned nor lost: nothing is counted. */
  private move(n: number): void {
    const s = this.s;
    s.player.cash -= n;
    this.safe += n;
    s.audio.cash();
    this.lay();
  }

  /** The interact key at the safe: its card. */
  openSafe(): void {
    const d = this.s.dialog;
    if (d.active) return;
    this.lay();
    d.add(this.tree);
    d.start(SAFE);
  }

  /**
   * Each step, while the card is open (where the world is stepped: a browser of the shared world
   * is shown the server's): it keeps up with the money (what comes by itself, a payment), and it
   * closes when its player is carried off, knocked out or arrested.
   */
  update(): void {
    const s = this.s;
    const d = s.dialog;
    if (d.tree !== this.tree) return;
    if (s.player.dead || s.life.downKind || !s.indoors.here) {
      d.end();
      return;
    }
    if (Math.floor(s.player.cash) === this.laid.cash && this.safe === this.laid.safe) return;
    this.lay();
    d.refresh();
  }

  /**
   * The card as the money stands now. Every row keeps its place whatever the money is, so that a
   * second press of the same row, or a press that comes late over the network, never means
   * something else: a row that cannot be done now is there, greyed, and does nothing.
   */
  private lay(): void {
    const T = TEXT.home.safe;
    const cash = Math.floor(this.s.player.cash);
    const safe = this.safe;
    const row = (label: string, can: boolean, tone: DialogChoice['tone'], effect: Action): DialogChoice => ({
      label, next: 'open', ...(can ? { tone, effects: [effect] } : { tone: 'decline' }),
    });
    this.laid = { cash, safe };
    this.tree.nodes.open = {
      speaker: '',
      text: T.holds(cash, safe),
      still: true,
      card: { title: T.title, kind: T.kind, from: '', picture: 'safe', color: HOME.safe.color },
      choices: [
        row(T.putAll(cash), cash > 0, 'accept', { do: 'safePut', amount: ALL }),
        ...HOME.safe.put.map((n) => row(T.put(n), cash >= n, 'accept', { do: 'safePut', amount: n })),
        ...HOME.safe.take.map((n) => row(T.take(n), safe >= n, 'push', { do: 'safeTake', amount: n })),
        row(T.takeAll(safe), safe > 0, 'push', { do: 'safeTake', amount: ALL }),
        { label: T.close, tone: 'decline' },
      ],
    };
  }
}
