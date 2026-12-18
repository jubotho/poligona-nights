// Finds tree crowns in the aerial photos: dark, clearly green, rough-textured pixels are
// grouped on a coarse grid, and crowns are placed greedily at the centres of the green
// masses. Used by fetch-imagery.mjs to write public/imagery/canopy.json.
import { readFile } from 'node:fs/promises';

const TILE = 256;
const DEG = Math.PI / 180;
const x2lon = (x, z) => (x / 2 ** z) * 360 - 180;
const y2lat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) / DEG;

/** Tiles a side of one piece, and the tiles of photo read round it (crowns near its edge see their neighbours). */
const PIECE = 16;
const PAD = 2;

/**
 * The crowns of the whole range, a piece at a time (a city does not fit in memory at
 * once): each piece is read with a border and keeps the crowns whose centre is its own.
 * @param {(done: number, of: number) => void} [onProgress]
 * @returns {Promise<[number, number, number][]>} crowns as [lat, lon, radius m]
 */
export async function detectCanopy(range, z, tilePath, bbox, onProgress) {
  const metresPerPx = (156543.03392 * Math.cos(((bbox.south + bbox.north) / 2) * DEG)) / 2 ** z;
  const pieces = [];
  for (let y = range.y0; y <= range.y1; y += PIECE) for (let x = range.x0; x <= range.x1; x += PIECE) pieces.push([x, y]);
  const trees = [];
  for (const [i, [x, y]] of pieces.entries()) {
    const own = { x0: x, x1: Math.min(range.x1, x + PIECE - 1), y0: y, y1: Math.min(range.y1, y + PIECE - 1) };
    const read = { x0: Math.max(range.x0, x - PAD), x1: Math.min(range.x1, own.x1 + PAD), y0: Math.max(range.y0, y - PAD), y1: Math.min(range.y1, own.y1 + PAD) };
    for (const t of await crownsIn(read, z, tilePath, metresPerPx)) {
      if (t.gx < own.x0 || t.gx >= own.x1 + 1 || t.gy < own.y0 || t.gy >= own.y1 + 1) continue;
      trees.push([+y2lat(t.gy, z).toFixed(6), +x2lon(t.gx, z).toFixed(6), +t.r.toFixed(1)]);
    }
    onProgress?.(i + 1, pieces.length);
  }
  return trees;
}

/** The crowns in one rectangle of tiles, with their centres in tile units (`gx`, `gy`). */
async function crownsIn(range, z, tilePath, metresPerPx) {
  const { default: jpeg } = await import('jpeg-js');
  const cols = range.x1 - range.x0 + 1,
    rows = range.y1 - range.y0 + 1;
  const W = cols * TILE,
    H = rows * TILE;
  const mask = new Uint8Array(W * H);
  const lumMap = new Uint8Array(W * H);
  for (let ty = 0; ty < rows; ty++) {
    for (let tx = 0; tx < cols; tx++) {
      let img;
      try {
        img = jpeg.decode(await readFile(tilePath(z, range.x0 + tx, range.y0 + ty)), { useTArray: true, formatAsRGBA: true });
      } catch {
        continue;
      }
      if (img.width !== TILE || img.height !== TILE) continue;
      const d = img.data;
      for (let py = 0; py < TILE; py++) {
        for (let px = 0; px < TILE; px++) {
          const i = (py * TILE + px) * 4;
          const r = d[i],
            g = d[i + 1],
            b = d[i + 2];
          const o = (ty * TILE + py) * W + tx * TILE + px;
          const lum = 0.3 * r + 0.59 * g + 0.11 * b;
          // leafy crowns: green clearly leads red and blue; darker than lawns, brighter than shadow
          lumMap[o] = lum;
          if (lum >= 24 && lum <= 82 && g >= r * 1.2 && g >= b * 1.35 && 2 * g - r - b >= 26) mask[o] = 1;
        }
      }
    }
  }

  // coarse grid: a cell is canopy when most of its pixels are, and the texture is rough
  // (lit leaves next to their own shade); lawns are smooth
  const C = 4;
  const gw = Math.floor(W / C),
    gh = Math.floor(H / C);
  const cell = new Uint8Array(gw * gh);
  for (let cy = 0; cy < gh; cy++) {
    for (let cx = 0; cx < gw; cx++) {
      let n = 0;
      for (let dy = 0; dy < C; dy++) for (let dx = 0; dx < C; dx++) n += mask[(cy * C + dy) * W + cx * C + dx];
      if (n < 10) continue;
      let sum = 0,
        sq = 0,
        cnt = 0;
      for (let dy = -2; dy < C + 2; dy++) {
        for (let dx = -2; dx < C + 2; dx++) {
          const x = cx * C + dx,
            y = cy * C + dy;
          if (x < 0 || y < 0 || x >= W || y >= H) continue;
          const l = lumMap[y * W + x];
          sum += l;
          sq += l * l;
          cnt++;
        }
      }
      const mean = sum / cnt;
      if (Math.sqrt(Math.max(0, sq / cnt - mean * mean)) >= 6.5) cell[cy * gw + cx] = 1;
    }
  }
  // drop specks: a canopy cell needs a few canopy neighbours
  const kept = new Uint8Array(gw * gh);
  for (let cy = 1; cy < gh - 1; cy++) {
    for (let cx = 1; cx < gw - 1; cx++) {
      if (!cell[cy * gw + cx]) continue;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) n += cell[(cy + dy) * gw + cx + dx];
      if (n >= 4) kept[cy * gw + cx] = 1;
    }
  }

  // chamfer distance (in cells) from every canopy cell to the nearest open cell
  const INF = 1e9;
  const dist = new Float32Array(gw * gh);
  for (let i = 0; i < dist.length; i++) dist[i] = kept[i] ? INF : 0;
  const relax = (i, j, w) => {
    if (dist[j] + w < dist[i]) dist[i] = dist[j] + w;
  };
  for (let cy = 1; cy < gh - 1; cy++) {
    for (let cx = 1; cx < gw - 1; cx++) {
      const i = cy * gw + cx;
      if (!kept[i]) continue;
      relax(i, i - 1, 1);
      relax(i, i - gw, 1);
      relax(i, i - gw - 1, 1.414);
      relax(i, i - gw + 1, 1.414);
    }
  }
  for (let cy = gh - 2; cy >= 1; cy--) {
    for (let cx = gw - 2; cx >= 1; cx--) {
      const i = cy * gw + cx;
      if (!kept[i]) continue;
      relax(i, i + 1, 1);
      relax(i, i + gw, 1);
      relax(i, i + gw + 1, 1.414);
      relax(i, i + gw - 1, 1.414);
    }
  }

  // greedy crowns, biggest first; crowns in a wood overlap a little, lone trees stand alone
  const cellM = C * metresPerPx;
  const order = [];
  for (let i = 0; i < dist.length; i++) if (kept[i] && dist[i] < INF) order.push(i);
  order.sort((a, b) => dist[b] - dist[a] || a - b);
  const taken = new Uint8Array(gw * gh);
  const trees = [];
  for (const i of order) {
    if (taken[i]) continue;
    const cx = i % gw,
      cy = (i - cx) / gw;
    const r = Math.min(6.2, Math.max(1.9, (dist[i] + 0.35) * cellM * 0.95));
    const reach = Math.max(1, Math.round((r * 0.95) / cellM));
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        if (dx * dx + dy * dy > reach * reach + 1) continue;
        const x = cx + dx,
          y = cy + dy;
        if (x >= 0 && y >= 0 && x < gw && y < gh) taken[y * gw + x] = 1;
      }
    }
    const gx = (range.x0 * TILE + (cx + 0.5) * C) / TILE,
      gy = (range.y0 * TILE + (cy + 0.5) * C) / TILE;
    trees.push({ gx, gy, r });
  }
  return trees;
}
