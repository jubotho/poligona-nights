import type { Dent } from '../../entities/Vehicle';
import type { Region } from './cut';
import { DentField } from './dentShape';
import type { DentFit } from './dentShape';
import type { PackedAttrs, PackedCut } from './partCut';
import { refine, unrefined } from './refine';
import type { Welded } from './refine';

/**
 * The work of one dented mesh: made finer round the dents (`refine.ts`), then pressed
 * (`dentShape.ts`). It is most of what a crash costs the view, and nothing in it touches
 * the page: the same function runs on the page and in the dents' worker (`dentWorker.ts`).
 */
export interface Pressed {
  /** The mesh's attributes by corner; null: no dent moves it. */
  attrs: Map<string, Float32Array> | null;
  /** How many points moved, and the most one did (m). */
  moved: number;
  most: number;
}

const UNMOVED: Pressed = { attrs: null, moved: 0, most: 0 };

/** `soup` made no finer than `maxTris` triangles round `dents` and pressed. */
export function press(soup: Welded, dents: readonly Dent[], fit: DentFit, maxTris: number): Pressed {
  const field = new DentField(dents, fit);
  const fine = refine(soup, (ax, ay, az, bx, by, bz) => field.split(ax, ay, az, bx, by, bz), maxTris);
  const done = field.press(fine);
  return done.moved ? { attrs: fine.attrs, moved: done.moved, most: done.most } : UNMOVED;
}

/** `soup` pressed as it is, no finer: rough, and quick enough for the page in the frame of a crash. */
export function pressRough(soup: Welded, dents: readonly Dent[], fit: DentFit): Pressed {
  const fine = unrefined(soup);
  const done = new DentField(dents, fit).press(fine);
  return done.moved ? { attrs: fine.attrs, moved: done.moved, most: done.most } : UNMOVED;
}

/** A welded soup as it crosses to the worker: in buffers, which are handed over, not copied number by number. */
export interface PackedSoup {
  points: Float64Array;
  corners: Uint32Array;
  attrs: [string, Float32Array, number][];
}

/** A copy of a soup, packed (its own arrays stay the page's), and the buffers to hand over with it. */
export function pack(w: Welded): { soup: PackedSoup; buffers: ArrayBuffer[] } {
  const soup: PackedSoup = { points: Float64Array.from(w.points), corners: Uint32Array.from(w.corners), attrs: [...w.attrs].map(([name, a]) => [name, Float32Array.from(a.array), a.size]) };
  return { soup, buffers: [soup.points.buffer, soup.corners.buffer, ...soup.attrs.map(([, a]) => a.buffer)] as ArrayBuffer[] };
}

export function unpack(p: PackedSoup): Welded {
  return { points: Array.from(p.points), corners: Array.from(p.corners), attrs: new Map(p.attrs.map(([name, array, size]) => [name, { array, size }])) };
}

/**
 * What the page tells the dents' worker: a welded soup to keep, a mesh as built to keep
 * (`raw`), one of either to forget, a soup it keeps to press, meshes it keeps to cut the
 * parts out of (`partCut.ts`).
 */
export type PressRequest =
  | { kind: 'keep'; soup: number; packed: PackedSoup }
  | { kind: 'raw'; soup: number; attrs: PackedAttrs }
  | { kind: 'forget'; soup: number }
  | { kind: 'press'; job: number; soup: number; dents: Dent[]; fit: DentFit; maxTris: number }
  | { kind: 'cut'; job: number; panels: { soup: number; whole: Int16Array | null; tint: readonly [number, number, number] }[]; regions: Region[] };

export interface PressReply {
  job: number;
  attrs: [string, Float32Array][] | null;
  moved: number;
  most: number;
}

/** The worker's answer to a `cut`. */
export interface CutReply {
  job: number;
  cut: PackedCut;
}

export type WorkerReply = PressReply | CutReply;
