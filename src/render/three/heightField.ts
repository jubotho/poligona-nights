/**
 * Square height images (row-major, n × n), pure maths: used by TerrainMap to turn
 * Google's city seen from above into the ground under it.
 */

/**
 * Removes everything narrower than a (2r+1)² window that stands above its
 * surroundings (parked cars, lamp posts, small crowns): the lowest value round each
 * texel, then the highest of those. Slopes, steps and hollows are kept. Only known
 * texels are read and written.
 */
export function planeBumps(h: Float32Array, known: Uint8Array, n: number, r: number): void {
  window2(h, known, n, r, Math.min);
  window2(h, known, n, r, Math.max);
}

/** Separable min / max over a (2r+1)² window, over known texels only. */
function window2(h: Float32Array, known: Uint8Array, n: number, r: number, pick: (a: number, b: number) => number): void {
  const tmp = new Float32Array(h);
  for (let pass = 0; pass < 2; pass++) {
    const src = pass === 0 ? h : tmp;
    const dst = pass === 0 ? tmp : h;
    const step = pass === 0 ? 1 : n;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        if (!known[k]) continue;
        const along = pass === 0 ? i : j;
        const lo = Math.max(-r, -along),
          hi = Math.min(r, n - 1 - along);
        let v = src[k]!;
        for (let d = lo; d <= hi; d++) {
          const kk = k + d * step;
          if (known[kk]) v = pick(v, src[kk]!);
        }
        dst[k] = v;
      }
    }
  }
}

/** Fills unknown texels smoothly from the known ones round them (pull-push over a pyramid). */
export function fillHoles(h: Float32Array, known: Uint8Array, n: number): void {
  if (n <= 1) return;
  const m = n >> 1;
  const sh = new Float32Array(m * m);
  const sk = new Uint8Array(m * m);
  let all = true;
  for (let j = 0; j < m; j++) {
    for (let i = 0; i < m; i++) {
      let sum = 0,
        cnt = 0;
      for (let dj = 0; dj < 2; dj++) {
        for (let di = 0; di < 2; di++) {
          const k = (j * 2 + dj) * n + i * 2 + di;
          if (known[k]) {
            sum += h[k]!;
            cnt++;
          }
        }
      }
      if (cnt) {
        sh[j * m + i] = sum / cnt;
        sk[j * m + i] = 1;
      } else all = false;
    }
  }
  if (!all) fillHoles(sh, sk, m);
  // unknown texels take the coarser level, blended between its four nearest cells
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (known[k]) continue;
      const fi = Math.min(m - 1, Math.max(0, (i - 0.5) / 2)),
        fj = Math.min(m - 1, Math.max(0, (j - 0.5) / 2));
      h[k] = bilinear(sh, m, fi, fj);
    }
  }
}

/** Value at fractional texel coordinates (column, row), clamped to the edges. */
export function bilinear(h: Float32Array, n: number, fi: number, fj: number): number {
  const x = Math.min(n - 1, Math.max(0, fi)),
    y = Math.min(n - 1, Math.max(0, fj));
  const i = Math.floor(x),
    j = Math.floor(y);
  const i1 = Math.min(n - 1, i + 1),
    j1 = Math.min(n - 1, j + 1);
  const u = x - i,
    v = y - j;
  return (h[j * n + i]! * (1 - u) + h[j * n + i1]! * u) * (1 - v) + (h[j1 * n + i]! * (1 - u) + h[j1 * n + i1]! * u) * v;
}

/** Box blur of radius r, twice (close to a Gaussian), edges clamped: the ground without its photographed ripples. */
export function smooth(h: Float32Array, n: number, r: number): void {
  if (r <= 0) return;
  const tmp = new Float32Array(n * n);
  for (let round = 0; round < 2; round++) {
    for (let pass = 0; pass < 2; pass++) {
      const src = pass === 0 ? h : tmp;
      const dst = pass === 0 ? tmp : h;
      for (let a = 0; a < n; a++) {
        for (let b = 0; b < n; b++) {
          let sum = 0;
          for (let d = -r; d <= r; d++) {
            const c = Math.min(n - 1, Math.max(0, b + d));
            sum += pass === 0 ? src[a * n + c]! : src[c * n + a]!;
          }
          if (pass === 0) dst[a * n + b] = sum / (2 * r + 1);
          else dst[b * n + a] = sum / (2 * r + 1);
        }
      }
    }
  }
}
