import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import * as library from '3d-tiles-renderer/three';
import { heldOnce } from '../src/render/three/tilePhoto';

/** The library's own count of a texture's bytes (not in its types). */
const { MemoryUtils } = library as unknown as { MemoryUtils: { getTextureByteLength(t: THREE.Texture): number } };

/** A tile's photo as the library hands it over: a decoded bitmap, not yet in the graphics memory. */
function photo(width: number, height: number): { texture: THREE.Texture; close: ReturnType<typeof vi.fn> } {
  const close = vi.fn();
  return { texture: new THREE.Texture({ width, height, close }), close };
}

describe('a tile’s photo', () => {
  it('keeps its bitmap until it is copied into the graphics memory, and closes it then', () => {
    const { texture, close } = photo(256, 512);
    heldOnce(texture);
    expect(close).not.toHaveBeenCalled();
    // the renderer, right after the copy
    texture.onUpdate!(texture);
    expect(close).toHaveBeenCalledTimes(1);
    expect(texture.onUpdate).toBeNull();
  });

  it('counts for as many bytes after as before (the library’s count of a tile, `GOOGLE_3D.memory`)', () => {
    const { texture } = photo(256, 512);
    const before = MemoryUtils.getTextureByteLength(texture);
    // four bytes a pixel, and a third more for the smaller copies
    expect(before).toBeCloseTo((256 * 512 * 4 * 4) / 3, 0);
    heldOnce(texture);
    texture.onUpdate!(texture);
    expect(MemoryUtils.getTextureByteLength(texture)).toBe(before);
    // and the library does not close it a second time when it lets the tile go
    expect(typeof (texture.image as { close?: unknown }).close).toBe('undefined');
  });

  it('leaves alone a photo that is not a bitmap (a browser that decodes into an image)', () => {
    const image = { width: 256, height: 256 };
    const texture = new THREE.Texture(image);
    heldOnce(texture);
    texture.onUpdate!(texture);
    expect(texture.image).toBe(image);
  });
});
