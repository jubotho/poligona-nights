/** How a photographed tree is found in a height image (src/data/trees.ts, `OWN_TREES.find`). */
export interface TreeFind {
  /** Metres above the ground a crown found in the photos must stand to start a tree. */
  seed: number;
  /** Metres above the ground the tree keeps growing over. */
  grow: number;
  /** Texels it may grow away from the crown at most. */
  reach: number;
}

/**
 * Which texels of a height image are a photographed tree. `above` is how high Google's
 * surface stands over the ground (NaN where nothing was seen); `seeds` the texels covered
 * by crowns found in the aerial photos. A tree starts where a seed stands taller than
 * `seed` and grows over every neighbour taller than `grow`, never into a `blocked` texel
 * (a building and its walls) and at most `reach` texels away; then one texel wider, so
 * its lower edges go too. Rows in any order, n × n.
 */
export function growTrees(above: Float32Array, seeds: Uint8Array, blocked: Uint8Array, n: number, find: TreeFind): Uint8Array {
  const tree = new Uint8Array(n * n);
  const depth = new Uint8Array(n * n);
  const queue = new Int32Array(n * n);
  let head = 0,
    tail = 0;
  for (let k = 0; k < n * n; k++) {
    if (seeds[k] && !blocked[k] && above[k]! > find.seed) {
      tree[k] = 1;
      queue[tail++] = k;
    }
  }
  while (head < tail) {
    const k = queue[head++]!;
    const d = depth[k]!;
    if (d >= find.reach) continue;
    const i = k % n,
      j = (k - i) / n;
    for (const m of [i > 0 ? k - 1 : -1, i < n - 1 ? k + 1 : -1, j > 0 ? k - n : -1, j < n - 1 ? k + n : -1]) {
      if (m < 0 || tree[m] || blocked[m] || !(above[m]! > find.grow)) continue;
      tree[m] = 1;
      depth[m] = d + 1;
      queue[tail++] = m;
    }
  }
  const out = tree.slice();
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      if (!tree[j * n + i]) continue;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const a = i + di,
            b = j + dj;
          if (a >= 0 && b >= 0 && a < n && b < n && !blocked[b * n + a]) out[b * n + a] = 1;
        }
      }
    }
  }
  return out;
}
