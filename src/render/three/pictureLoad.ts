import * as THREE from 'three';
import { heldOnce } from './tilePhoto';

/**
 * A picture for the graphics memory, decoded off the page's own thread.
 *
 * A picture loaded as an element (`THREE.TextureLoader`) is decoded by the browser when the
 * renderer first copies it into the graphics memory: in the frame that first draws it, on
 * the thread that draws. A body's 1024-pixel atlas took 17 to 39 ms of that frame with the
 * processor slowed four times, and a street brings a new body every two or three seconds.
 * As a bitmap it is decoded by the browser's own threads before it is handed over, and the
 * frame only copies it.
 *
 * The bitmap is made as the renderer would have unpacked the element: turned over (a bitmap
 * cannot be told that when it is copied), its alpha not multiplied in, its colours as the
 * file has them. Until it is first drawn the bitmap is the page's, four megabytes of a
 * 1024-pixel picture; once copied it is closed (`heldOnce`), and `dropPicture` closes one
 * that was never drawn. So a bitmap is never shared or kept by address: each call makes its
 * own.
 *
 * A browser that does not make a bitmap as asked gets the element, as before.
 */
export async function loadPicture(url: string): Promise<THREE.Texture> {
  if (!bitmapsAsAsked()) return (elements ??= new THREE.TextureLoader()).loadAsync(url);
  const got = await fetch(url);
  if (!got.ok) throw new Error(`${url}: ${got.status}`);
  const picture = new THREE.Texture(await createImageBitmap(await got.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
  // turned over already
  picture.flipY = false;
  picture.needsUpdate = true;
  heldOnce(picture);
  return picture;
}

/** A picture is no longer drawn: out of the graphics memory, and its bitmap closed if nothing ever copied it. */
export function dropPicture(picture: THREE.Texture): void {
  (picture.image as { close?: () => void } | null)?.close?.();
  picture.dispose();
}

let elements: THREE.TextureLoader | null = null;

/**
 * Whether this browser makes a bitmap as it is asked to: the list three.js's own
 * `GLTFLoader` keeps (Safari before 17 and Firefox before 98 do not turn it over).
 */
function bitmapsAsAsked(): boolean {
  if (typeof createImageBitmap === 'undefined') return false;
  const ua = navigator.userAgent;
  if (/^((?!chrome|android).)*safari/i.test(ua) && Number(/Version\/(\d+)/.exec(ua)?.[1] ?? -1) < 17) return false;
  const firefox = /Firefox\/(\d+)\./.exec(ua);
  return !firefox || Number(firefox[1]) >= 98;
}
