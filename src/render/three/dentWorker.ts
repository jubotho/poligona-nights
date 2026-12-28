import { press, unpack } from './dentPress';
import type { PressRequest, WorkerReply } from './dentPress';
import { cutParts, packCut, unpackSoup } from './partCut';
import type { CutPanel } from './partCut';
import type { Soup, Welded } from './refine';

/**
 * The dents' worker: makes a dented mesh finer and presses it (`dentPress.ts`), and cuts
 * the parts a crash knocks off out of a body (`partCut.ts`), off the page's thread, so a
 * crash never holds a frame up. It keeps the soups the page sent (a car's body is sent
 * once, pressed and cut many times) until told to forget them, and hands each answer's
 * buffers back to the page.
 */

interface WorkerScope {
  onmessage: ((ev: MessageEvent<PressRequest>) => void) | null;
  postMessage(msg: WorkerReply, transfer: Transferable[]): void;
}

const scope = self as unknown as WorkerScope;
const soups = new Map<number, Welded>();
const raws = new Map<number, Soup>();

scope.onmessage = (ev) => {
  const m = ev.data;
  if (m.kind === 'keep') soups.set(m.soup, unpack(m.packed));
  else if (m.kind === 'raw') raws.set(m.soup, unpackSoup(m.attrs));
  else if (m.kind === 'forget') {
    soups.delete(m.soup);
    raws.delete(m.soup);
  } else if (m.kind === 'cut') {
    const panels: CutPanel[] = [];
    for (const p of m.panels) {
      const raw = raws.get(p.soup);
      if (raw) panels.push({ raw, whole: p.whole, tint: p.tint });
    }
    // a mesh forgotten meanwhile: its car is gone, and nobody waits for this answer
    const done = panels.length === m.panels.length ? cutParts(panels, m.regions) : { rests: m.panels.map(() => null), pieces: m.regions.map(() => null) };
    const { cut, buffers } = packCut(done);
    scope.postMessage({ job: m.job, cut }, buffers);
  } else {
    const soup = soups.get(m.soup);
    const done = soup ? press(soup, m.dents, m.fit, m.maxTris) : null;
    const attrs = done?.attrs ? [...done.attrs] : null;
    scope.postMessage({ job: m.job, attrs, moved: done?.moved ?? 0, most: done?.most ?? 0 }, attrs ? attrs.map(([, a]) => a.buffer as ArrayBuffer) : []);
  }
};
