import * as THREE from 'three';

/**
 * A picture of the 3D view, sharper than the screen: the frame just drawn is drawn again
 * at `w` × `h` pixels, in tiles the size of the screen's drawing buffer (the lens shifted
 * for each, `setViewOffset`), each copied into a 2D canvas as it is drawn: no buffer the
 * size of the picture is ever on the GPU, which a phone could not hold. Each tile is drawn
 * `samples` times a fraction of a pixel apart and averaged, so edges come out smooth.
 * The screen's own drawing (tone mapping, colours, its anti-aliasing) is used as it is.
 * A pass drawn after the scene (post-processing) must be drawn here too, per tile, and
 * anything sized in screen pixels must grow n times as points do (`scalePoints`).
 *
 * Call it right after the frame was drawn: the camera, the matrices and the batches are
 * that frame's (batches culled for the whole view hold everything a tile can see). Returns
 * the picture and how many tiles a side it was drawn in (smoke checks every edge between them).
 */
export function drawShot(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  w: number,
  h: number,
  samples: number,
): { canvas: HTMLCanvasElement; tiles: number } {
  const canvas = renderer.domElement;
  const bw = canvas.width,
    bh = canvas.height;
  // as many tiles a side as the picture is larger than the screen (the same shape)
  const n = Math.max(1, Math.ceil(Math.max(w / bw, h / bh) - 1e-6));
  const tw = Math.floor(w / n),
    th = Math.floor(h / n);
  const out = document.createElement('canvas');
  out.width = tw * n;
  out.height = th * n;
  const ctx = out.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('no 2D canvas for the picture');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // points keep their size in pixels: a tile magnifies the view n times, so they grow with it
  const points = scalePoints(scene, n);
  const offsets = jitter(Math.max(1, Math.round(samples)));
  renderer.setRenderTarget(null);
  try {
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < offsets.length; k++) {
          const [jx, jy] = offsets[k]!;
          camera.setViewOffset(out.width, out.height, i * tw + jx, j * th + jy, tw, th);
          renderer.render(scene, camera);
          // a running mean: the k-th frame weighs 1 / (k + 1)
          ctx.globalAlpha = 1 / (k + 1);
          ctx.drawImage(canvas, 0, 0, bw, bh, i * tw, j * th, tw, th);
        }
      }
    }
  } finally {
    ctx.globalAlpha = 1;
    camera.clearViewOffset();
    for (const [m, size] of points) m.size = size;
    // the live view back on screen (the last tile is there now)
    renderer.render(scene, camera);
  }
  return { canvas: out, tiles: n };
}

/** Sub-pixel offsets, centred: a Halton (2, 3) sequence; one frame is not moved. */
function jitter(count: number): [number, number][] {
  if (count === 1) return [[0, 0]];
  const halton = (i: number, b: number): number => {
    let f = 1,
      r = 0;
    for (; i > 0; i = Math.floor(i / b)) {
      f /= b;
      r += f * (i % b);
    }
    return r;
  };
  const out: [number, number][] = [];
  for (let i = 1; i <= count; i++) out.push([halton(i, 2) - 0.5, halton(i, 3) - 0.5]);
  return out;
}

/** Every points material of the scene `k` times larger; returns their sizes to put back. */
function scalePoints(scene: THREE.Scene, k: number): [THREE.PointsMaterial, number][] {
  const out: [THREE.PointsMaterial, number][] = [];
  if (k === 1) return out;
  const seen = new Set<THREE.Material>();
  scene.traverse((o) => {
    if (!(o instanceof THREE.Points)) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!(m instanceof THREE.PointsMaterial) || seen.has(m)) continue;
      seen.add(m);
      out.push([m, m.size]);
      m.size *= k;
    }
  });
  return out;
}
