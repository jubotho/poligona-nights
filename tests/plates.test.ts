// Number plates (carLook.ts): each number is a material of its own, and so a draw call of
// its own; a car too far off for its number to be read wears the one plate all such cars share.
import { beforeAll, describe, expect, it } from 'vitest';
import { DETAIL } from '../src/data/quality';

/** A canvas that takes every drawing call and draws nothing: a plate is painted on one. */
function blankCanvas(): unknown {
  const ctx: unknown = new Proxy(function () {}, {
    get: (_t, k) => (k === 'canvas' ? null : ctx),
    set: () => true,
    apply: () => ctx,
  });
  return { width: 0, height: 0, getContext: () => ctx, style: {} };
}

describe('number plates', () => {
  let plateFar: typeof import('../src/render/three/carLook').plateFar;
  let plateMaterial: typeof import('../src/render/three/carLook').plateMaterial;
  beforeAll(async () => {
    (globalThis as { document?: unknown }).document ??= { createElement: () => blankCanvas() };
    ({ plateFar, plateMaterial } = await import('../src/render/three/carLook'));
  });

  it('a car keeps its number, two cars have two', () => {
    expect(plateMaterial(3)).toBe(plateMaterial(3));
    expect(plateMaterial(3)).not.toBe(plateMaterial(4));
  });

  it('far off there is one plate for every car, and it is none of the numbered ones', () => {
    const far = plateFar();
    expect(plateFar()).toBe(far);
    for (let id = 0; id < 48; id++) expect(plateMaterial(id)).not.toBe(far);
    // it is a plate all the same: the white, the frame and the strip, on a picture as wide
    expect(far.map).toBeTruthy();
    // near enough to read is a few car lengths, not the whole street
    expect(DETAIL.plates).toBeGreaterThanOrEqual(15);
    expect(DETAIL.plates).toBeLessThanOrEqual(60);
  });
});
