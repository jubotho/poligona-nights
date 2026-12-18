import { groundImage, offGround } from './groundImage';
import type { Footprints, GroundCfg } from './groundImage';

/**
 * The terrain worker: turns each height image of Google's city into ground
 * (groundImage.ts) off the page's thread, so the game never waits for it. Gets the
 * footprints, crowns and bridges (again when the map's cells change), then one image at a time; hands the image's buffer back
 * with the result, so the page reuses it.
 */

export type TerrainRequest =
  | { kind: 'init'; cfg: GroundCfg; fp: Footprints }
  | { kind: 'run'; px: Float32Array; cx: number; cz: number };

export interface TerrainReply {
  px: Float32Array;
  cx: number;
  cz: number;
  h: Float32Array | null;
  e: Float32Array | null;
  /** The bridges' decks (null: none in the image). */
  dh: Float32Array | null;
  de: Float32Array | null;
}

interface WorkerScope {
  onmessage: ((ev: MessageEvent<TerrainRequest>) => void) | null;
  postMessage(msg: TerrainReply, transfer: Transferable[]): void;
}

const scope = self as unknown as WorkerScope;
let cfg: GroundCfg | null = null;
let fp: Footprints | null = null;
let ctx: OffscreenCanvasRenderingContext2D | null = null;

scope.onmessage = (ev) => {
  const m = ev.data;
  if (m.kind === 'init') {
    cfg = m.cfg;
    fp = m.fp;
    // the footprints come again whenever the map's cells change: the canvas stays
    ctx ??= new OffscreenCanvas(cfg.texels, cfg.texels).getContext('2d', { willReadFrequently: true });
    return;
  }
  const r = cfg && fp && ctx ? groundImage(m.px, offGround(ctx, cfg, fp, m.cx, m.cz), cfg, fp, m.cx, m.cz) : null;
  const transfer: Transferable[] = [m.px.buffer];
  if (r) transfer.push(r.h.buffer, r.e.buffer);
  if (r?.deck) transfer.push(r.deck.h.buffer, r.deck.e.buffer);
  scope.postMessage({ px: m.px, cx: m.cx, cz: m.cz, h: r?.h ?? null, e: r?.e ?? null, dh: r?.deck?.h ?? null, de: r?.deck?.e ?? null }, transfer);
};
