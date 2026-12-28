import type * as THREE from 'three';

/**
 * A tile's photo is held once: in the graphics memory, where it is drawn from.
 *
 * The tile library decodes each photo into a bitmap, and the renderer copies it into the
 * graphics memory the first time the tile is drawn. The bitmap then stayed in the page's own
 * memory for as long as the tile did, never read again: for every gigabyte of tiles the
 * library counted, the page held 1.1 GB beside the 1.2 GB of the graphics process (measured
 * on Google's 256 × 512 photos; 0.45 GB with the bitmap closed). So once a photo is copied
 * its bitmap is closed. What stands in for it keeps its size, which is all that is read of
 * it afterwards (the library's count of a tile's bytes, `GOOGLE_3D.memory`).
 *
 * A photo can be copied only that once: should the graphics be taken away, the page loads
 * itself again (`Scene3D.onContextLost`), and its tiles with it.
 */
export function heldOnce(photo: THREE.Texture): void {
  photo.onUpdate = () => {
    photo.onUpdate = null;
    const image = photo.image as { width: number; height: number; close?: () => void } | null;
    if (typeof image?.close !== 'function') return;
    photo.image = { width: image.width, height: image.height };
    image.close();
  };
}
