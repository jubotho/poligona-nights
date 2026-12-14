import type { Game } from '../Game';
import type { Banner, PagerMessage, Toast } from './types';

/** Everything the game tells the player in text: toasts, pager messages, big banners. */
export class Messages {
  toasts: Toast[] = [];
  pager: PagerMessage | null = null;
  banner: Banner | null = null;
  private queue: { from: string; text: string }[] = [];

  constructor(private readonly g: Game) {}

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
      last.born = this.g.uiTime;
      return;
    }
    this.toasts.push({ text, color, born: this.g.uiTime });
    if (this.toasts.length > 4) this.toasts.shift();
  }

  /** Queue a message from a character (see characters.ts); shown one at a time. */
  page(from: string, text: string): void {
    this.queue.push({ from, text });
  }

  dismissPager(): void {
    this.pager = null;
  }

  showBanner(title: string, subtitle: string, color: string, life = 4.2): void {
    this.banner = { title, subtitle, color, born: this.g.uiTime, life };
  }

  update(): void {
    const g = this.g;
    if (this.pager && g.uiTime - this.pager.born > this.pager.life) this.pager = null;
    if (!this.pager && this.queue.length && !g.dialog.active && g.state === 'playing') {
      const next = this.queue.shift()!;
      this.pager = { ...next, born: g.uiTime, life: 3.2 + next.text.length * 0.05 };
      g.audio.pager();
    }
  }
}
