import { press, unpack } from './dentPress';
import type { PressReply, PressRequest } from './dentPress';
import type { Welded } from './refine';

/**
 * The dents' worker: makes a dented mesh finer and presses it (`dentPress.ts`) off the
 * page's thread, so a crash never holds a frame up. It keeps the soups the page sent (a
 * car's body is sent once, pressed many times) until told to forget them, and hands each
 * pressed mesh's buffers back to the page.
 */

interface WorkerScope {
  onmessage: ((ev: MessageEvent<PressRequest>) => void) | null;
  postMessage(msg: PressReply, transfer: Transferable[]): void;
}

const scope = self as unknown as WorkerScope;
const soups = new Map<number, Welded>();

scope.onmessage = (ev) => {
  const m = ev.data;
  if (m.kind === 'keep') soups.set(m.soup, unpack(m.packed));
  else if (m.kind === 'forget') soups.delete(m.soup);
  else {
    const soup = soups.get(m.soup);
    const done = soup ? press(soup, m.dents, m.fit, m.maxTris) : null;
    const attrs = done?.attrs ? [...done.attrs] : null;
    scope.postMessage({ job: m.job, attrs, moved: done?.moved ?? 0, most: done?.most ?? 0 }, attrs ? attrs.map(([, a]) => a.buffer as ArrayBuffer) : []);
  }
};
