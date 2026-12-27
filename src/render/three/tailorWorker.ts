import type { GarmentDef } from '../../data/clothes';
import { makeGarment } from './clothes';
import type { BodyPlan, GarmentCut } from './clothes';

/** The tailor's worker: cuts a garment from a body (`clothes.ts`) off the page's thread, so getting dressed never holds a frame up. */
export interface TailorAsk {
  job: number;
  plan: BodyPlan;
  def: GarmentDef;
}
export interface TailorReply {
  job: number;
  cut: GarmentCut;
}

interface WorkerScope {
  onmessage: ((ev: MessageEvent<TailorAsk>) => void) | null;
  postMessage(msg: TailorReply, transfer: Transferable[]): void;
}
const scope = self as unknown as WorkerScope;
scope.onmessage = (ev) => {
  const { job, plan, def } = ev.data;
  const cut = makeGarment(plan, def);
  scope.postMessage({ job, cut }, Object.values(cut).map((a) => a.buffer as ArrayBuffer));
};
