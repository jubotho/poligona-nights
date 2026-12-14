#!/usr/bin/env node
// Bakes aerial imagery of Poligona, Sofia into public/imagery/ (tiles + manifest),
// and derives three things from it: where the trees stand (public/imagery/canopy.json),
// which streets are really dirt tracks (public/imagery/surfaces.json) and where cars
// are parked (public/imagery/cars.json, scripts/imagery/detectCars.mjs).
//
// Run once during setup (`npm run fetch-imagery`). The game only reads the baked files.
// Downloads are kept in scripts/.cache/imagery and never requested again, so re-running
// is cheap; the tiles in public/imagery are colour-balanced copies of them.
//
//   node scripts/fetch-imagery.mjs              download missing tiles, then rebuild everything
//   node scripts/fetch-imagery.mjs --offline    no network: rebuild everything from the cache
//   node scripts/fetch-imagery.mjs --debug      also write a canopy preview into scripts/.cache
//
// The imagery is third-party and licensed by its provider: keep it for personal use,
// keep the attribution, and do not redistribute the tiles (public/imagery is git-ignored).
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { detectCars } from './imagery/detectCars.mjs';

/** Extra ground around the playable rectangle, in metres (the camera sees past the border). */
const MARGIN_M = 230;
const ZOOMS = [15, 16, 17, 18, 19];
/** Zoom used for tree detection (0.44 m per pixel at this latitude). */
const CANOPY_ZOOM = 18;
/** Zoom used for parked cars (0.22 m per pixel: a car is about 20 × 8 pixels). */
const CARS_ZOOM = 19;
const TILE = 256;
const SOURCE = {
  name: 'Esri World Imagery',
  attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
  url: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
};
const CONCURRENCY = 4;
/** Anything smaller than this is the provider's "no data" placeholder, not a photo. */
const MIN_BYTES = 3600;

/** Levels the camera gets close to: their tiles are colour-balanced against their neighbours. */
const BALANCE_FROM_ZOOM = 17;

const HERE = dirname(fileURLToPath(import.meta.url));
/** The area to bake: src/data/mapArea.json, shared with the game. */
const { bbox: BBOX } = JSON.parse(readFileSync(resolve(HERE, '../src/data/mapArea.json'), 'utf8'));
const OUT = resolve(HERE, '../public/imagery');
/** Untouched downloads. */
const RAW = resolve(HERE, '.cache/imagery');
const args = new Set(process.argv.slice(2));
const OFFLINE = args.has('--offline');
const DEBUG = args.has('--debug');

const DEG = Math.PI / 180;
const lon2x = (lon, z) => ((lon + 180) / 360) * 2 ** z;
const lat2y = (lat, z) => ((1 - Math.log(Math.tan(lat * DEG) + 1 / Math.cos(lat * DEG)) / Math.PI) / 2) * 2 ** z;
const x2lon = (x, z) => (x / 2 ** z) * 360 - 180;
const y2lat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) / DEG;

function tileRange(z) {
  const dLat = MARGIN_M / 111320;
  const dLon = MARGIN_M / (111320 * Math.cos(((BBOX.south + BBOX.north) / 2) * DEG));
  return {
    x0: Math.floor(lon2x(BBOX.west - dLon, z)),
    x1: Math.floor(lon2x(BBOX.east + dLon, z)),
    y0: Math.floor(lat2y(BBOX.north + dLat, z)),
    y1: Math.floor(lat2y(BBOX.south - dLat, z)),
  };
}

const tilePath = (z, x, y) => resolve(RAW, String(z), `${x}_${y}.jpg`);
const outPath = (z, x, y) => resolve(OUT, String(z), `${x}_${y}.jpg`);
const exists = async (p) => {
  try {
    return (await stat(p)).size >= MIN_BYTES;
  } catch {
    return false;
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchTile(z, x, y) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(SOURCE.url(z, x, y), {
        headers: { 'User-Agent': 'map-imagery-bake-script/1.0' },
        signal: AbortSignal.timeout(30_000),
      });
      if (res.status === 404) return 'missing';
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < MIN_BYTES) return 'missing';
      await writeFile(tilePath(z, x, y), buf);
      return 'ok';
    } catch (err) {
      if (attempt === 4) {
        console.warn(`  tile ${z}/${x}/${y} failed: ${err.message}`);
        return 'failed';
      }
      await sleep(1500 * attempt);
    }
  }
  return 'failed';
}

async function download() {
  const levels = {};
  for (const z of ZOOMS) {
    const r = tileRange(z);
    await mkdir(resolve(RAW, String(z)), { recursive: true });
    await mkdir(resolve(OUT, String(z)), { recursive: true });
    const todo = [];
    let have = 0;
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        if (await exists(tilePath(z, x, y))) have++;
        else todo.push([x, y]);
      }
    }
    const total = (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1);
    let missing = 0;
    if (todo.length && !OFFLINE) {
      console.log(`z${z}: ${have}/${total} on disk, fetching ${todo.length}…`);
      let next = 0;
      const worker = async () => {
        while (next < todo.length) {
          const [x, y] = todo[next++];
          const res = await fetchTile(z, x, y);
          if (res === 'ok') have++;
          else missing++;
          await sleep(40);
        }
      };
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    } else {
      missing = todo.length;
    }
    console.log(`z${z}: ${have}/${total} tiles${missing ? `, ${missing} unavailable` : ''}`);
    // a level is only useful when it is (nearly) complete
    if (have / total >= 0.97) levels[z] = r;
  }
  return levels;
}

// ----------------------------------------------------------------- balance
/**
 * The provider encodes every tile on its own, and neighbours come out with slightly
 * different brightness and contrast: invisible on a web map, a patchwork of squares
 * when you stand on it. Compare the pixel strips on both sides of every shared tile
 * edge, solve for one gain and one offset per tile and channel that make the strips
 * agree, and write the corrected tiles.
 */
async function balanceLevel(z, range) {
  const { default: jpeg } = await import('jpeg-js');
  const cols = range.x1 - range.x0 + 1,
    rows = range.y1 - range.y0 + 1;
  const STRIP = 6;
  const n = cols * rows;
  // Work in brightness (Y) and two colour axes (Cb = B − Y, Cr = R − Y).
  // Per tile: mean brightness; per edge (L, R, T, B): mean Y, Cb, Cr, contrast of Y, mean colourfulness.
  const meanY = new Float64Array(n),
    edge = new Float64Array(n * 4 * 5);
  const ok = new Uint8Array(n);
  const decode = async (i) => {
    const x = range.x0 + (i % cols),
      y = range.y0 + Math.floor(i / cols);
    try {
      const img = jpeg.decode(await readFile(tilePath(z, x, y)), { useTArray: true, formatAsRGBA: true });
      return img.width === TILE && img.height === TILE ? img.data : null;
    } catch {
      return null;
    }
  };
  const luma = (d, p) => 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
  for (let i = 0; i < n; i++) {
    const d = await decode(i);
    if (!d) continue;
    ok[i] = 1;
    let sum = 0;
    for (let p = 0; p < d.length; p += 4) sum += luma(d, p);
    meanY[i] = sum / (TILE * TILE);
    const strip = (e, at) => {
      let sy = 0,
        qy = 0,
        sb = 0,
        sr = 0,
        ss = 0;
      for (let a = 0; a < TILE; a++) {
        for (let k = 0; k < STRIP; k++) {
          const p = (e < 2 ? a * TILE + at + k : (at + k) * TILE + a) * 4;
          const y = luma(d, p),
            cb = d[p + 2] - y,
            cr = d[p] - y;
          sy += y;
          qy += y * y;
          sb += cb;
          sr += cr;
          ss += Math.hypot(cb, cr);
        }
      }
      const m = TILE * STRIP,
        o = (i * 4 + e) * 5;
      edge[o] = sy / m;
      edge[o + 1] = sb / m;
      edge[o + 2] = sr / m;
      edge[o + 3] = Math.sqrt(Math.max(0, qy / m - (sy / m) ** 2));
      edge[o + 4] = ss / m;
    };
    strip(0, 0);
    strip(1, TILE - STRIP);
    strip(2, 0);
    strip(3, TILE - STRIP);
  }
  // neighbours as [other tile, my edge, its edge]
  const links = (i) => {
    const cx = i % cols,
      cy = Math.floor(i / cols);
    const out = [];
    if (cx > 0 && ok[i - 1]) out.push([i - 1, 0, 1]);
    if (cx < cols - 1 && ok[i + 1]) out.push([i + 1, 1, 0]);
    if (cy > 0 && ok[i - cols]) out.push([i - cols, 2, 3]);
    if (cy < rows - 1 && ok[i + cols]) out.push([i + cols, 3, 2]);
    return out;
  };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const E = (i, e, k) => edge[(i * 4 + e) * 5 + k];
  /** Least squares over all shared edges: one value per tile, pulled gently towards zero. */
  const solve = (want, pull, rounds) => {
    const v = new Float64Array(n);
    for (let it = 0; it < rounds; it++) {
      for (let i = 0; i < n; i++) {
        if (!ok[i]) continue;
        let acc = 0,
          deg = 0;
        for (const [j, mine, theirs] of links(i)) {
          const w = want(i, mine, j, theirs);
          if (w === null) continue;
          acc += v[j] + w;
          deg++;
        }
        if (deg) v[i] = acc / (deg + pull);
      }
    }
    return v;
  };
  // gains first (contrast of brightness, strength of colour), then the offsets that remain
  const contrast = solve((i, a, j, b) => (E(i, a, 3) < 4 || E(j, b, 3) < 4 ? null : clamp(Math.log(E(j, b, 3) / E(i, a, 3)), -0.3, 0.3)), 0.2, 80);
  const colour = solve((i, a, j, b) => (E(i, a, 4) < 3 || E(j, b, 4) < 3 ? null : clamp(Math.log(E(j, b, 4) / E(i, a, 4)), -0.4, 0.4)), 0.12, 80);
  const gY = (i) => Math.exp(clamp(contrast[i], -0.22, 0.22)),
    gC = (i) => Math.exp(clamp(colour[i], -0.35, 0.35));
  const adjY = (i, e) => (E(i, e, 0) - meanY[i]) * gY(i) + meanY[i];
  const oY = solve((i, a, j, b) => clamp(adjY(j, b) - adjY(i, a), -24, 24), 0.06, 120);
  const oCb = solve((i, a, j, b) => clamp(E(j, b, 1) * gC(j) - E(i, a, 1) * gC(i), -14, 14), 0.06, 120);
  const oCr = solve((i, a, j, b) => clamp(E(j, b, 2) * gC(j) - E(i, a, 2) * gC(i), -14, 14), 0.06, 120);

  let changed = 0;
  for (let i = 0; i < n; i++) {
    const x = range.x0 + (i % cols),
      y = range.y0 + Math.floor(i / cols);
    const d = ok[i] ? await decode(i) : null;
    if (!d) continue;
    const gy = gY(i),
      gc = gC(i),
      my = meanY[i];
    for (let p = 0; p < d.length; p += 4) {
      const y0 = luma(d, p);
      const yy = (y0 - my) * gy + my + oY[i],
        cb = (d[p + 2] - y0) * gc + oCb[i],
        cr = (d[p] - y0) * gc + oCr[i];
      const r = yy + cr,
        bl = yy + cb;
      d[p] = clamp(Math.round(r), 0, 255);
      d[p + 2] = clamp(Math.round(bl), 0, 255);
      d[p + 1] = clamp(Math.round((yy - 0.299 * r - 0.114 * bl) / 0.587), 0, 255);
    }
    await writeFile(outPath(z, x, y), jpeg.encode({ data: d, width: TILE, height: TILE }, 90).data);
    changed++;
  }
  return changed;
}

/** Colour-balance the close-up levels into public/imagery; copy the overview levels as they are. */
async function publishTiles(levels) {
  for (const [key, range] of Object.entries(levels)) {
    const z = Number(key);
    if (z >= BALANCE_FROM_ZOOM) {
      console.log(`z${z}: balanced ${await balanceLevel(z, range)} tiles`);
      continue;
    }
    for (let y = range.y0; y <= range.y1; y++) {
      for (let x = range.x0; x <= range.x1; x++) {
        try {
          await copyFile(tilePath(z, x, y), outPath(z, x, y));
        } catch {
          /* missing tile */
        }
      }
    }
  }
}

// ------------------------------------------------------------------ canopy
/**
 * Finds tree crowns in the imagery: dark, clearly green pixels are grouped on a
 * coarse grid, and crowns are placed greedily at the centres of the green masses.
 */
async function detectCanopy(range) {
  const { default: jpeg } = await import('jpeg-js');
  const z = CANOPY_ZOOM;
  const cols = range.x1 - range.x0 + 1,
    rows = range.y1 - range.y0 + 1;
  const W = cols * TILE,
    H = rows * TILE;
  const mask = new Uint8Array(W * H);
  const lumMap = new Uint8Array(W * H);
  const rgb = DEBUG ? new Uint8Array(W * H * 3) : null;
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
          if (rgb) {
            rgb[o * 3] = r;
            rgb[o * 3 + 1] = g;
            rgb[o * 3 + 2] = b;
          }
        }
      }
    }
  }

  // coarse grid: a cell is canopy when most of its pixels are
  const C = 4;
  const gw = Math.floor(W / C),
    gh = Math.floor(H / C);
  let cell = new Uint8Array(gw * gh);
  for (let cy = 0; cy < gh; cy++) {
    for (let cx = 0; cx < gw; cx++) {
      let n = 0;
      for (let dy = 0; dy < C; dy++) for (let dx = 0; dx < C; dx++) n += mask[(cy * C + dy) * W + cx * C + dx];
      if (n < 10) continue;
      // crowns are rough (lit leaves next to their own shade); lawns are smooth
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
  const cleaned = new Uint8Array(gw * gh);
  for (let cy = 1; cy < gh - 1; cy++) {
    for (let cx = 1; cx < gw - 1; cx++) {
      if (!cell[cy * gw + cx]) continue;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) n += cell[(cy + dy) * gw + cx + dx];
      if (n >= 4) cleaned[cy * gw + cx] = 1;
    }
  }
  cell = cleaned;

  // chamfer distance (in cells) from every canopy cell to the nearest open cell
  const INF = 1e9;
  const dist = new Float32Array(gw * gh);
  for (let i = 0; i < dist.length; i++) dist[i] = cell[i] ? INF : 0;
  const relax = (i, j, w) => {
    if (dist[j] + w < dist[i]) dist[i] = dist[j] + w;
  };
  for (let cy = 1; cy < gh - 1; cy++) {
    for (let cx = 1; cx < gw - 1; cx++) {
      const i = cy * gw + cx;
      if (!cell[i]) continue;
      relax(i, i - 1, 1);
      relax(i, i - gw, 1);
      relax(i, i - gw - 1, 1.414);
      relax(i, i - gw + 1, 1.414);
    }
  }
  for (let cy = gh - 2; cy >= 1; cy--) {
    for (let cx = gw - 2; cx >= 1; cx--) {
      const i = cy * gw + cx;
      if (!cell[i]) continue;
      relax(i, i + 1, 1);
      relax(i, i + gw, 1);
      relax(i, i + gw + 1, 1.414);
      relax(i, i + gw - 1, 1.414);
    }
  }

  // greedy crowns, biggest first
  const metresPerPx = (156543.03392 * Math.cos(((BBOX.south + BBOX.north) / 2) * DEG)) / 2 ** z;
  const cellM = C * metresPerPx;
  const order = [];
  for (let i = 0; i < dist.length; i++) if (cell[i] && dist[i] < INF) order.push(i);
  order.sort((a, b) => dist[b] - dist[a] || a - b);
  const taken = new Uint8Array(gw * gh);
  const trees = [];
  for (const i of order) {
    if (taken[i]) continue;
    const cx = i % gw,
      cy = (i - cx) / gw;
    const r = Math.min(6.2, Math.max(1.9, (dist[i] + 0.35) * cellM * 0.95));
    // crowns in a wood overlap a little, lone trees stand alone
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
    trees.push([+y2lat(gy, z).toFixed(6), +x2lon(gx, z).toFixed(6), +r.toFixed(1)]);
  }

  if (rgb) {
    // preview: imagery with detected canopy tinted magenta (24-bit BMP, bottom-up rows)
    const rowBytes = Math.ceil((W * 3) / 4) * 4;
    const bmp = Buffer.alloc(54 + rowBytes * H);
    bmp.write('BM');
    bmp.writeUInt32LE(bmp.length, 2);
    bmp.writeUInt32LE(54, 10);
    bmp.writeUInt32LE(40, 14);
    bmp.writeInt32LE(W, 18);
    bmp.writeInt32LE(H, 22);
    bmp.writeUInt16LE(1, 26);
    bmp.writeUInt16LE(24, 28);
    bmp.writeUInt32LE(rowBytes * H, 34);
    for (let y = 0; y < H; y++) {
      const row = 54 + (H - 1 - y) * rowBytes;
      for (let x = 0; x < W; x++) {
        const o = y * W + x;
        const on = cell[Math.min(gh - 1, Math.floor(y / C)) * gw + Math.min(gw - 1, Math.floor(x / C))];
        let r = rgb[o * 3],
          g = rgb[o * 3 + 1],
          b = rgb[o * 3 + 2];
        if (on) {
          r = (r + 255) >> 1;
          b = (b + 255) >> 1;
        }
        bmp[row + x * 3] = b;
        bmp[row + x * 3 + 1] = g;
        bmp[row + x * 3 + 2] = r;
      }
    }
    const preview = resolve(HERE, '.cache/canopy_preview.bmp');
    await mkdir(dirname(preview), { recursive: true });
    await writeFile(preview, bmp);
    console.log(`canopy preview → ${preview}`);
  }
  return trees;
}

// ---------------------------------------------------------------- surfaces
const MINOR_ROADS = new Set(['residential', 'service', 'unclassified', 'living_street', 'track']);

/**
 * Street data often calls a dirt track "asphalt". Look at the photo under every minor
 * street: warm, sandy pixels mean bare ground, grey ones mean tarmac. Shade and tree
 * cover say nothing and are skipped.
 */
async function detectUnpaved(range) {
  const { default: jpeg } = await import('jpeg-js');
  let map;
  try {
    map = JSON.parse(await readFile(resolve(HERE, '../public/poligona_map.json'), 'utf8'));
  } catch {
    console.warn('surfaces: public/poligona_map.json is missing (run fetch-map first), skipped');
    return [];
  }
  const z = Math.max(...Object.keys(range).map(Number));
  const tiles = new Map();
  const tile = async (x, y) => {
    const key = `${x}_${y}`;
    if (!tiles.has(key)) {
      let img = null;
      try {
        img = jpeg.decode(await readFile(tilePath(z, x, y)), { useTArray: true, formatAsRGBA: true });
      } catch {
        /* outside the baked area */
      }
      tiles.set(key, img);
      if (tiles.size > 80) tiles.delete(tiles.keys().next().value);
    }
    return tiles.get(key);
  };
  const sample = async (lat, lon) => {
    const gx = Math.floor(lon2x(lon, z) * TILE),
      gy = Math.floor(lat2y(lat, z) * TILE);
    let r = 0,
      g = 0,
      b = 0,
      n = 0;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const X = gx + dx,
          Y = gy + dy;
        const t = await tile(Math.floor(X / TILE), Math.floor(Y / TILE));
        if (!t) continue;
        const i = ((Y % TILE) * TILE + (X % TILE)) * 4;
        r += t.data[i];
        g += t.data[i + 1];
        b += t.data[i + 2];
        n++;
      }
    }
    return n ? [r / n, g / n, b / n] : null;
  };
  const unpaved = [];
  for (const el of map.elements) {
    if (el.type !== 'way' || !el.geometry || !el.tags || !MINOR_ROADS.has(el.tags.highway)) continue;
    let warm = 0,
      grey = 0;
    for (let i = 0; i + 1 < el.geometry.length; i++) {
      const a = el.geometry[i],
        b = el.geometry[i + 1];
      const len = Math.hypot((b.lat - a.lat) * 111320, (b.lon - a.lon) * 111320 * Math.cos(a.lat * DEG));
      for (let d = 0; d < len; d += 3) {
        const t = d / len;
        const p = await sample(a.lat + (b.lat - a.lat) * t, a.lon + (b.lon - a.lon) * t);
        if (!p) continue;
        const [r, g, bl] = p;
        const lum = 0.3 * r + 0.59 * g + 0.11 * bl;
        const sat = (Math.max(r, g, bl) - Math.min(r, g, bl)) / Math.max(1, r, g, bl);
        if (lum >= 110 && r / Math.max(1, bl) >= 1.22 && r >= g) warm++;
        else if (lum >= 70 && sat < 0.2) grey++;
      }
    }
    if (warm + grey >= 6 && warm / (warm + grey) >= 0.6) unpaved.push(el.id);
  }
  return unpaved;
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const levels = await download();
  const zooms = Object.keys(levels).map(Number);
  if (zooms.length === 0) {
    console.error('No complete imagery level is available; nothing written.');
    process.exit(1);
  }

  // keep hand-tuned calibration (offset / lean) from an existing manifest
  let previous = {};
  try {
    previous = JSON.parse(await readFile(resolve(OUT, 'manifest.json'), 'utf8'));
  } catch {
    /* first bake */
  }
  const manifest = {
    version: 1,
    source: SOURCE.name,
    attribution: SOURCE.attribution,
    license: 'Third-party imagery: personal use only, keep the attribution, do not redistribute.',
    fetched: previous.fetched && OFFLINE ? previous.fetched : new Date().toISOString(),
    bbox: BBOX,
    tileSize: TILE,
    levels,
    // metres to shift the imagery east / south so it lines up with the street data
    offset: previous.offset ?? [0, 0],
    // metres the imagery shows a rooftop displaced east / south per metre of building height
    lean: previous.lean ?? [0, 0],
  };
  await publishTiles(levels);
  await writeFile(resolve(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`manifest: levels ${zooms.join(', ')}`);

  if (levels[CANOPY_ZOOM]) {
    const trees = await detectCanopy(levels[CANOPY_ZOOM]);
    await writeFile(resolve(OUT, 'canopy.json'), JSON.stringify({ version: 1, source: SOURCE.name, zoom: CANOPY_ZOOM, trees }));
    console.log(`canopy: ${trees.length} tree crowns`);
  } else {
    console.warn(`canopy: zoom ${CANOPY_ZOOM} is not available, skipped`);
  }
  const unpaved = await detectUnpaved(levels);
  await writeFile(resolve(OUT, 'surfaces.json'), JSON.stringify({ version: 1, source: SOURCE.name, unpaved }));
  console.log(`surfaces: ${unpaved.length} streets look unpaved in the photos`);
  if (levels[CARS_ZOOM]) {
    try {
      const map = JSON.parse(await readFile(resolve(HERE, '../public/poligona_map.json'), 'utf8'));
      const { center } = JSON.parse(readFileSync(resolve(HERE, '../src/data/mapArea.json'), 'utf8'));
      const debug = DEBUG ? { debugAt: [center.lat, center.lon], debugOut: resolve(HERE, '.cache/cars_preview.jpg') } : {};
      const cars = await detectCars(levels[CARS_ZOOM], CARS_ZOOM, tilePath, map, debug);
      await writeFile(resolve(OUT, 'cars.json'), JSON.stringify({ version: 1, source: SOURCE.name, zoom: CARS_ZOOM, cars }));
      console.log(`cars: ${cars.length} parked cars`);
    } catch (err) {
      console.warn(`cars: skipped (${err.message})`);
    }
  }
  console.log(`Done → ${OUT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
