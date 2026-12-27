import type { GarmentDef } from '../../data/clothes';
import { makeGarment } from './clothes';
import type { BodyPlan, GarmentCut } from './clothes';
import type { TailorAsk, TailorReply } from './tailorWorker';

interface Order {
  plan: BodyPlan;
  def: GarmentDef;
  then: (cut: GarmentCut) => void;
}

/**
 * Has garments cut in a worker (`tailorWorker.ts`): the page asks once for each garment on
 * each body and draws the person as they were until it is told. The worker starts with the
 * first order (most pages of the first minutes need none); where there is none, or it
 * fails, the page cuts them itself.
 */
export class Tailor {
  private worker: Worker | null = null;
  private failed = typeof Worker === 'undefined';
  private readonly orders = new Map<number, Order>();
  private asked = 0;

  cut(plan: BodyPlan, def: GarmentDef, then: (cut: GarmentCut) => void): void {
    if (!this.failed && !this.worker) this.start();
    if (!this.worker) return then(makeGarment(plan, def));
    const job = ++this.asked;
    this.orders.set(job, { plan, def, then });
    this.worker.postMessage({ job, plan, def } satisfies TailorAsk);
  }

  private start(): void {
    try {
      const w = new Worker(new URL('./tailorWorker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (ev: MessageEvent<TailorReply>) => {
        const order = this.orders.get(ev.data.job);
        this.orders.delete(ev.data.job);
        order?.then(ev.data.cut);
      };
      w.onerror = (ev) => {
        console.warn('[clothes] worker failed, cutting on the page:', ev.message);
        ev.preventDefault();
        this.onPage();
      };
      w.onmessageerror = () => this.onPage();
      this.worker = w;
    } catch (err) {
      console.warn('[clothes] no worker, cutting on the page:', err);
      this.failed = true;
    }
  }

  private onPage(): void {
    this.worker?.terminate();
    this.worker = null;
    this.failed = true;
    const waiting = [...this.orders.values()];
    this.orders.clear();
    for (const o of waiting) {
      // one that cannot be cut is not worn; the others still are
      try {
        o.then(makeGarment(o.plan, o.def));
      } catch (err) {
        console.warn(`[clothes] ${o.def.id} cannot be cut:`, err);
      }
    }
  }
}
