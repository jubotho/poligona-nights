import { cutSoup } from './cut';
import type { Region } from './cut';
import type { Soup } from './refine';

/** In `CutPanel.whole`: this triangle is cut as any other. */
export const CUT = -2;

/** One mesh of a body as built, to have parts cut out of it. */
export interface CutPanel {
  raw: Soup;
  /**
   * By triangle: where it goes without being cut (a region's number, -1: it stays), or
   * `CUT`. null: every triangle is cut as any other.
   */
  whole: Int16Array | null;
  /** The colour of its corners, where they have none of their own (its material's). */
  tint: readonly [number, number, number];
}

/** What cutting the parts out of a body's meshes gives. */
export interface PartCut {
  /** By panel: what is left of it; null: no region took any of it, and it stays as built. */
  rests: (Soup | null)[];
  /** By region: what it took of all the panels (position, normal and colour by corner); null: nothing. */
  pieces: (Soup | null)[];
}

/**
 * The parts of a body cut out of its meshes: all of the work a part that comes loose or off
 * asks for, and nothing in it touches the page, so the same function runs there and in the
 * dents' worker (`dentWorker.ts`). It is most of what a blast costs the view (a body's every
 * part at once), and a body that was cut has about twice its triangles.
 */
export function cutParts(panels: readonly CutPanel[], regions: readonly Region[]): PartCut {
  const rests: (Soup | null)[] = [];
  const taken: { part: Soup; tint: readonly [number, number, number] }[][] = regions.map(() => []);
  for (const p of panels) {
    const w = p.whole;
    const { rest, inside } = cutSoup(p.raw, regions, w ? (t) => (w[t] === CUT ? undefined : w[t]) : undefined);
    if (inside.every((part) => !part.get('position')!.array.length)) {
      rests.push(null);
      continue;
    }
    rests.push(rest);
    inside.forEach((part, j) => {
      if (part.get('position')!.array.length) taken[j]!.push({ part, tint: p.tint });
    });
  }
  const pieces = taken.map((list): Soup | null => {
    if (!list.length) return null;
    let n = 0;
    for (const { part } of list) n += part.get('position')!.array.length;
    const position = new Float32Array(n),
      normal = new Float32Array(n),
      color = new Float32Array(n);
    let at = 0;
    for (const { part, tint } of list) {
      const pos = part.get('position')!.array,
        nor = part.get('normal')?.array,
        col = part.get('color')?.array;
      position.set(pos, at);
      if (nor) normal.set(nor, at);
      else for (let i = at; i < at + pos.length; i += 3) normal[i + 1] = 1;
      if (col) color.set(col, at);
      else for (let i = at; i < at + pos.length; i += 3) color.set(tint, i);
      at += pos.length;
    }
    return new Map([
      ['position', { array: position, size: 3 }],
      ['normal', { array: normal, size: 3 }],
      ['color', { array: color, size: 3 }],
    ]);
  });
  return { rests, pieces };
}

/** A soup as it crosses to or from the worker: each attribute's name, numbers and size. */
export type PackedAttrs = [string, Float32Array, number][];

/** A cut as it comes back from the worker. */
export interface PackedCut {
  rests: (PackedAttrs | null)[];
  pieces: (PackedAttrs | null)[];
}

/** A copy of a soup in buffers of its own, to hand over. */
export function packSoup(soup: Soup): PackedAttrs {
  return [...soup].map(([name, a]) => [name, Float32Array.from(a.array), a.size]);
}

export function unpackSoup(p: PackedAttrs): Soup {
  return new Map(p.map(([name, array, size]) => [name, { array, size }]));
}

/** A cut whose arrays are its own already (as `cutParts` makes them), and the buffers to hand over with it. */
export function packCut(c: PartCut): { cut: PackedCut; buffers: ArrayBuffer[] } {
  const buffers: ArrayBuffer[] = [];
  const pack = (soup: Soup | null): PackedAttrs | null =>
    soup &&
    [...soup].map(([name, a]): PackedAttrs[number] => {
      const array = a.array instanceof Float32Array ? a.array : Float32Array.from(a.array);
      buffers.push(array.buffer as ArrayBuffer);
      return [name, array, a.size];
    });
  return { cut: { rests: c.rests.map(pack), pieces: c.pieces.map(pack) }, buffers };
}

export function unpackCut(p: PackedCut): PartCut {
  return { rests: p.rests.map((s) => s && unpackSoup(s)), pieces: p.pieces.map((s) => s && unpackSoup(s)) };
}
