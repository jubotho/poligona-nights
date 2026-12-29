import type { Banner, GameState, PagerMessage, Toast } from './types';

/** What they need of their player: the clock, whether they can read a message now, and the pager's sound. */
interface MessagesHost {
  readonly g: { readonly uiTime: number };
  readonly state: GameState;
  readonly halted: boolean;
  readonly dialog: { readonly active: boolean };
  readonly audio: { pager(): void };
}

/** Longer than this between two updates (seconds), the game stood still. */
const STOOD = 0.5;

/** Everything the game tells the player in text: toasts, pager messages, big banners. */
export class Messages {
  toasts: Toast[] = [];
  pager: PagerMessage | null = null;
  banner: Banner | null = null;
  private queue: { from: string; text: string }[] = [];
  /** The clock at the last `update`. */
  private at = 0;

  constructor(private readonly s: MessagesHost) {}

  clear(): void {
    this.toasts = [];
    this.pager = null;
    this.queue = [];
    this.banner = null;
  }

  /** A short line in the corner; repeating the last one only refreshes it. */
  notify(text: string, color = '#ffffff'): void {
    const last = this.toasts[this.toasts.length - 1];
    if (last && last.text === text) {
      last.born = this.s.g.uiTime;
      return;
    }
    this.toasts.push({ text, color, born: this.s.g.uiTime });
    if (this.toasts.length > 4) this.toasts.shift();
  }

  /** Queue a message from a character (see characters.ts); shown one at a time. */
  page(from: string, text: string): void {
    this.queue.push({ from, text });
  }

  dismissPager(): void {
    this.pager = null;
  }

  /** A big banner across the screen; `detail`, a smaller line under the subtitle; `art`, a painted picture it comes with. */
  showBanner(title: string, subtitle: string, color: string, life = 4.2, detail = '', art: Pick<Banner, 'art' | 'show'> = { art: '', show: '' }): void {
    this.banner = { title, subtitle, detail, color, born: this.s.g.uiTime, life, ...art };
  }

  update(): void {
    const s = this.s;
    // a page over the game covers them (the paper as they come in): they wait, and are read after it.
    // Alone in the world nothing steps meanwhile, so there a gap since the last update says it
    const gap = s.g.uiTime - this.at;
    const wait = s.halted || gap > STOOD ? gap : 0;
    this.at = s.g.uiTime;
    if (wait > 0) for (const m of [...this.toasts, this.pager, this.banner]) if (m) m.born = Math.min(s.g.uiTime, m.born + wait);
    if (this.pager && s.g.uiTime - this.pager.born > this.pager.life) this.pager = null;
    // taken down here too, not only when drawn: the game server draws nothing, and the next banner waits for this one
    if (this.banner && s.g.uiTime - this.banner.born > this.banner.life) this.banner = null;
    // a painted picture has the screen: what a character says is read after it
    if (!this.pager && this.queue.length && !this.banner?.art && !s.dialog.active && s.state === 'playing') {
      const next = this.queue.shift()!;
      this.pager = { ...next, born: s.g.uiTime, life: 3.2 + next.text.length * 0.05 };
      s.audio.pager();
    }
  }
}
