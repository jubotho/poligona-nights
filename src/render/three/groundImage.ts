import { M } from '../../core/math';
import type { Building } from '../../world/OsmParser';
import type { Crown } from '../../world/WorldMap';
import { fillHoles, planeBumps, smooth } from './heightField';

/**
 * Google's city seen from above, in heights, turned into the ground under it: the work
 * of TerrainMap that needs no GPU. Pure: it runs in the terrain worker
 * (terrainWorker.ts), or on the page where there is no worker.
 */

/** The terrain settings it reads (`GOOGLE_3D.terrain`). */
export interface GroundCfg {
  size: number;
  texels: number;
  bump: number;
  smooth: number;
  edge: number;
  wallMargin: number;
  crownMargin: number;
}

/**
 * Building footprints and tree crowns, flat, to be sent to a worker once: `boxes` holds
 * minX, minY, maxX, maxY, first point, point count per building (world px), `pts` the
 * points as x, y pairs, `crowns` x, y, r (r in metres).
 */
export interface Footprints {
  boxes: Float64Array;
  pts: Float32Array;
  crowns: Float32Array;
}

export function packFootprints(buildings: readonly Building[], crowns: readonly Crown[]): Footprints {
  let count = 0;
  for (const b of buildings) count += b.pts.length;
  const boxes = new Float64Array(buildings.length * 6);
  const pts = new Float32Array(count * 2);
  let p = 0;
  buildings.forEach((b, i) => {
    boxes.set([b.bbox.minX, b.bbox.minY, b.bbox.maxX, b.bbox.maxY, p, b.pts.length], i * 6);
    for (const q of b.pts) {
      pts[p * 2] = q.x;
      pts[p * 2 + 1] = q.y;
      p++;
    }
  });
  const cr = new Float32Array(crowns.length * 3);
  crowns.forEach((c, i) => cr.set([c.x, c.y, c.r], i * 3));
  return { boxes, pts, crowns: cr };
}

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Texels that are not ground (alpha > 0): building footprints and tree crowns, with a margin. */
export function offGround(c: Ctx2D, cfg: GroundCfg, fp: Footprints, cx: number, cz: number): Uint8ClampedArray {
  const { size, texels: n } = cfg;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, n, n);
  // world px → texel (column, row); rows run from the south edge like the height image
  const k = n / (size * M);
  c.setTransform(k, 0, 0, -k, -(cx - size / 2) * (n / size), (cz + size / 2) * (n / size));
  const minX = (cx - size / 2) * M,
    maxX = (cx + size / 2) * M,
    minY = (cz - size / 2) * M,
    maxY = (cz + size / 2) * M;
  c.fillStyle = c.strokeStyle = '#000';
  c.lineWidth = cfg.wallMargin * 2 * M;
  c.lineJoin = 'round';
  const { boxes, pts, crowns } = fp;
  // one path per building: overlapping footprints drawn as one would cancel out
  for (let b = 0; b < boxes.length; b += 6) {
    if (boxes[b]! > maxX || boxes[b + 2]! < minX || boxes[b + 1]! > maxY || boxes[b + 3]! < minY) continue;
    const first = boxes[b + 4]!,
      count = boxes[b + 5]!;
    c.beginPath();
    for (let i = 0; i < count; i++) {
      const x = pts[(first + i) * 2]!,
        y = pts[(first + i) * 2 + 1]!;
      if (i) c.lineTo(x, y);
      else c.moveTo(x, y);
    }
    c.closePath();
    c.fill();
    c.stroke();
  }
  c.beginPath();
  for (let t = 0; t < crowns.length; t += 3) {
    const x = crowns[t]!,
      y = crowns[t + 1]!,
      r = (crowns[t + 2]! + cfg.crownMargin) * M;
    if (x + r < minX || x - r > maxX || y + r < minY || y - r > maxY) continue;
    c.moveTo(x + r, y);
    c.arc(x, y, r, 0, Math.PI * 2);
  }
  c.fill();
  return c.getImageData(0, 0, n, n).data;
}

/**
 * Height image (red: height, green: something drawn, blue: how coarse its tile is) and
 * the off-ground mask → ground heights and their errors, rows from north to south as
 * GroundGrid.merge takes them; null while too little of the city has come in.
 */
export function groundImage(px: Float32Array, off: Uint8ClampedArray, cfg: GroundCfg): { h: Float32Array; e: Float32Array } | null {
  const n = cfg.texels;
  const h = new Float32Array(n * n);
  const e = new Float32Array(n * n);
  const known = new Uint8Array(n * n);
  let count = 0;
  for (let k = 0; k < n * n; k++) {
    h[k] = px[k * 4]!;
    e[k] = px[k * 4 + 2]!;
    if (px[k * 4 + 1]! > 0.5 && off[k * 4 + 3] === 0) {
      known[k] = 1;
      count++;
    }
  }
  if (count < n * n * 0.05) return null; // the tiles have not come in yet
  planeBumps(h, known, n, cfg.bump);
  fillHoles(h, known, n);
  fillHoles(e, known, n);
  smooth(h, n, cfg.smooth);
  // near the image's edge there is less round a cell to go by: worth less than the same cell seen further in
  const edge = cfg.edge;
  // rows of the image run from the south edge; the grid's from north to south
  const gh = new Float32Array(n * n),
    ge = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const d = Math.min(i, j, n - 1 - i, n - 1 - j);
      const k = (n - 1 - j) * n + i;
      gh[k] = h[j * n + i]!;
      ge[k] = e[j * n + i]! + (d < edge ? (edge - d) * 100 : 0);
    }
  }
  return { h: gh, e: ge };
}
