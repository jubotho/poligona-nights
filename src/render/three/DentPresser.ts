import type { Dent } from '../../entities/Vehicle';
import { pack, press } from './dentPress';
import type { PressReply, PressRequest, Pressed } from './dentPress';
import type { DentFit } from './dentShape';
import type { Welded } from './refine';

interface Ask {
  soup: Welded;
  dents: Dent[];
  fit: DentFit;
  maxTris: number;
  then: (done: Pressed) => void;
}

/** One mesh's asks: the one the worker is at, and the newest that came meanwhile. */
interface Line {
  job: number;
  at: Ask | null;
  next: Ask | null;
}

/** What presses a mesh: `then` is told the result, at once or later. */
export interface Presser {
  press(mesh: object, soup: Welded, dents: readonly Dent[], fit: DentFit, maxTris: number, then: (done: Pressed) => void): void;
  /** A soup that will not be pressed again. */
  forget(soup: Welded): void;
}

/** Presses on the page, at once: where there is no worker (the tests), and whenever the answer must not wait. */
export const PRESS_NOW: Presser = {
  press: (_mesh, soup, dents, fit, maxTris, then) => then(press(soup, dents, fit, maxTris)),
  forget: () => {},
};

/**
 * Presses dented meshes in the dents' worker (`dentWorker.ts`): the page asks and goes on
 * drawing, and is told the pressed mesh a few frames later. A mesh has one ask with the
 * worker at a time; of those that come meanwhile only the newest is kept (a car scraping
 * along a wall is not pressed for every dent it had on the way). A soup is sent to the
 * worker once, the first time it is pressed. Where a worker cannot be had, or fails, the
 * work is done on the page as it always was.
 */
export class DentPresser implements Presser {
  private worker: Worker | null = null;
  private readonly lines = new Map<object, Line>();
  private readonly jobs = new Map<number, object>();
  private readonly kept = new WeakMap<Welded, number>();
  private soups = 0;
  private asked = 0;

  constructor(make: (() => Worker) | null = typeof Worker === 'undefined' ? null : () => new Worker(new URL('./dentWorker.ts', import.meta.url), { type: 'module' })) {
    if (!make) return;
    try {
      const w = make();
      w.onmessage = (ev: MessageEvent<PressReply>) => this.done(ev.data);
      w.onerror = (ev) => {
        console.warn('[dents] worker failed, pressing on the page:', ev.message);
        ev.preventDefault();
        this.onPage();
      };
      // an answer that cannot be read leaves its mesh waiting for good: the same way out
      w.onmessageerror = () => this.onPage();
      this.worker = w;
    } catch (err) {
      console.warn('[dents] no worker, pressing on the page:', err);
    }
  }

  press(mesh: object, soup: Welded, dents: readonly Dent[], fit: DentFit, maxTris: number, then: (done: Pressed) => void): void {
    if (!this.worker) return then(press(soup, dents, fit, maxTris));
    const ask: Ask = { soup, dents: dents.map((d) => ({ ...d })), fit, maxTris, then };
    let line = this.lines.get(mesh);
    if (!line) this.lines.set(mesh, (line = { job: 0, at: null, next: null }));
    if (line.at) line.next = ask;
    else this.send(mesh, line, ask);
  }

  forget(soup: Welded): void {
    // an ask of it still waiting its turn is never sent: nobody wants its answer, and the worker would be sent the soup again and keep it for good
    for (const line of this.lines.values()) if (line.next?.soup === soup) line.next = null;
    const id = this.kept.get(soup);
    if (id === undefined) return;
    this.kept.delete(soup);
    this.worker?.postMessage({ kind: 'forget', soup: id } satisfies PressRequest);
  }

  private send(mesh: object, line: Line, ask: Ask): void {
    const w = this.worker!;
    let id = this.kept.get(ask.soup);
    if (id === undefined) {
      this.kept.set(ask.soup, (id = ++this.soups));
      const { soup, buffers } = pack(ask.soup);
      w.postMessage({ kind: 'keep', soup: id, packed: soup } satisfies PressRequest, buffers);
    }
    line.at = ask;
    line.job = ++this.asked;
    this.jobs.set(line.job, mesh);
    w.postMessage({ kind: 'press', job: line.job, soup: id, dents: ask.dents, fit: ask.fit, maxTris: ask.maxTris } satisfies PressRequest);
  }

  private done(r: PressReply): void {
    const mesh = this.jobs.get(r.job);
    this.jobs.delete(r.job);
    const line = mesh && this.lines.get(mesh);
    if (!mesh || !line?.at || line.job !== r.job) return;
    const ask = line.at;
    line.at = null;
    // the newest ask that came meanwhile goes to the worker before the page is told: it may ask again
    const next = line.next;
    line.next = null;
    if (next) this.send(mesh, line, next);
    else this.lines.delete(mesh);
    ask.then({ attrs: r.attrs && new Map(r.attrs), moved: r.moved, most: r.most });
  }

  /** The worker is gone: everything it was asked, and all that is asked from now on, is pressed on the page. */
  private onPage(): void {
    this.worker?.terminate();
    this.worker = null;
    const waiting = [...this.lines.values()];
    this.lines.clear();
    this.jobs.clear();
    for (const line of waiting) {
      const ask = line.next ?? line.at;
      if (ask) ask.then(press(ask.soup, ask.dents, ask.fit, ask.maxTris));
    }
  }
}
