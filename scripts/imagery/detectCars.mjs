// Finds parked cars in the aerial photos, so the game can park its own cars where real
// ones stand. Only where cars park: OSM car parks and a strip along minor streets.
//
// Per chunk of tiles: pixels that stand out from the local tarmac (white, dark or
// coloured paint, not leaves) are grouped into blobs; a blob the size of a car is a car,
// a long blob is a row of cars (side by side when it is a car long, nose to tail when
// it is a car wide) and is cut into cars at the usual spacing.
//
// Output: [lat, lon, heading] per car, heading in degrees clockwise from north (a car
// and its reverse are the same box; the game picks the way it faces).
import jpeg from 'jpeg-js';
import { readFile } from 'node:fs/promises';

const DEG = Math.PI / 180;
const TILE = 256;
const lon2x = (lon, z) => ((lon + 180) / 360) * 2 ** z;
const lat2y = (lat, z) => ((1 - Math.log(Math.tan(lat * DEG) + 1 / Math.cos(lat * DEG)) / Math.PI) / 2) * 2 ** z;
const x2lon = (x, z) => (x / 2 ** z) * 360 - 180;
const y2lat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) / DEG;

/** Streets cars park along, and how far from the centreline they stand (metres). */
const KERB_ROADS = new Set(['residential', 'service', 'unclassified', 'living_street', 'tertiary']);
const KERB_REACH = 7.5;
/** Service ways run through yard car parks: rows of cars on both sides of the aisle. */
const AISLE_REACH = 10.5;
/** Tiles per chunk side, and the overlap that keeps blobs on a seam whole. */
const CHUNK = 6;
const PAD = 40;

/** A car's footprint (metres) and the spacing of cars in a row. */
const CAR = { lMin: 3.3, lMax: 5.6, wMin: 1.45, wMax: 2.5, side: 2.55, nose: 5.4 };

/**
 * @param {{ x0: number, x1: number, y0: number, y1: number }} range tiles at zoom z
 * @param {(z: number, x: number, y: number) => string} tilePath
 * @param {{ elements: any[] }} map baked OSM data
 * @param {{ debugAt?: [number, number], debugOut?: string, onProgress?: (done: number, of: number, found: number) => void }} [opts]
 *   write a preview around a lat/lon; say how far it is
 */
export async function detectCars(range, z, tilePath, map, opts = {}) {
  const midLat = y2lat((range.y0 + range.y1) / 2 + 0.5, z);
  const mpp = (156543.03392 * Math.cos(midLat * DEG)) / 2 ** z;
  const shapes = bucketShapes(collectShapes(map, z));
  const cars = [];
  const of = Math.ceil((range.y1 - range.y0 + 1) / CHUNK) * Math.ceil((range.x1 - range.x0 + 1) / CHUNK);
  let done = 0;
  for (let cy = range.y0; cy <= range.y1; cy += CHUNK) {
    for (let cx = range.x0; cx <= range.x1; cx += CHUNK) {
      const tx1 = Math.min(range.x1, cx + CHUNK - 1),
        ty1 = Math.min(range.y1, cy + CHUNK - 1);
      const ox = cx * TILE - PAD,
        oy = cy * TILE - PAD;
      const W = (tx1 - cx + 1) * TILE + 2 * PAD,
        H = (ty1 - cy + 1) * TILE + 2 * PAD;
      const found = await scanChunk({ ox, oy, W, H, z, mpp, range, tilePath, shapes, opts });
      // keep each car in the chunk that owns its centre
      for (const c of found) {
        if (c.gx < cx * TILE || c.gx >= (tx1 + 1) * TILE || c.gy < cy * TILE || c.gy >= (ty1 + 1) * TILE) continue;
        cars.push([+y2lat(c.gy / TILE, z).toFixed(7), +x2lon(c.gx / TILE, z).toFixed(7), Math.round(c.heading)]);
      }
      opts.onProgress?.(++done, of, cars.length);
    }
  }
  return cars;
}

/** Global pixels a bucket of shapes spans: a chunk asks only the buckets it overlaps (a city has 100,000 buildings). */
const BUCKET = 2048;

/** The shapes, each in the buckets its bounding box (with the chunk's 400 px of slack) touches. */
function bucketShapes({ parks, kerbs, blocks }) {
  const index = (list, ptsOf) => {
    const map = new Map();
    for (const s of list) {
      let x0 = Infinity,
        y0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity;
      for (const [x, y] of ptsOf(s)) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
      for (let by = Math.floor((y0 - 400) / BUCKET); by <= Math.floor((y1 + 400) / BUCKET); by++) {
        for (let bx = Math.floor((x0 - 400) / BUCKET); bx <= Math.floor((x1 + 400) / BUCKET); bx++) {
          const k = `${bx}:${by}`;
          if (!map.has(k)) map.set(k, []);
          map.get(k).push(s);
        }
      }
    }
    return map;
  };
  const rank = new Map();
  for (const s of [...parks, ...kerbs, ...blocks]) rank.set(s, rank.size);
  return { parks: index(parks, (p) => p), kerbs: index(kerbs, (k) => k.pts), blocks: index(blocks, (b) => b), rank };
}

/** The shapes of one kind near a rectangle of global pixels, each once. */
function near(buckets, ox, oy, W, H) {
  const out = new Set();
  for (let by = Math.floor(oy / BUCKET); by <= Math.floor((oy + H) / BUCKET); by++) {
    for (let bx = Math.floor(ox / BUCKET); bx <= Math.floor((ox + W) / BUCKET); bx++) for (const s of buckets.get(`${bx}:${by}`) ?? []) out.add(s);
  }
  return out;
}

/** OSM car parks (polygons), kerb strips (segments) and building footprints, in global pixels. */
function collectShapes(map, z) {
  const px = (g) => [lon2x(g.lon, z) * TILE, lat2y(g.lat, z) * TILE];
  const parks = [],
    kerbs = [],
    blocks = [];
  for (const el of map.elements) {
    if (!el.geometry || !el.tags) continue;
    const t = el.tags;
    const pts = el.geometry.map(px);
    if (el.type === 'way' && KERB_ROADS.has(t.highway) && t.area !== 'yes') kerbs.push({ pts, reach: t.highway === 'service' ? AISLE_REACH : KERB_REACH });
    else if (t.amenity === 'parking' && t.parking !== 'underground' && t.parking !== 'multi-storey' && pts.length > 2) parks.push(pts);
    else if (t.building && pts.length > 2) blocks.push(pts);
  }
  return { parks, kerbs, blocks };
}

function fillPolygon(mask, W, H, ox, oy, pts, value) {
  let minY = Infinity,
    maxY = -Infinity;
  for (const [, y] of pts) {
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const y0 = Math.max(0, Math.floor(minY - oy)),
    y1 = Math.min(H - 1, Math.ceil(maxY - oy));
  const xs = [];
  for (let y = y0; y <= y1; y++) {
    const gy = y + oy + 0.5;
    xs.length = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i],
        [xj, yj] = pts[j];
      if (yi > gy !== yj > gy) xs.push(xi + ((gy - yi) / (yj - yi)) * (xj - xi));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const a = Math.max(0, Math.ceil(xs[k] - ox)),
        b = Math.min(W - 1, Math.floor(xs[k + 1] - ox));
      for (let x = a; x <= b; x++) mask[y * W + x] = value;
    }
  }
}

function strokeSegments(mask, W, H, ox, oy, pts, reach) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay] = pts[i],
      [bx, by] = pts[i + 1];
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - reach - ox)),
      x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx) + reach - ox));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - reach - oy)),
      y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by) + reach - oy));
    if (x0 > x1 || y0 > y1) continue;
    const dx = bx - ax,
      dy = by - ay,
      l2 = dx * dx + dy * dy || 1;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const gx = x + ox,
          gy = y + oy;
        const t = Math.max(0, Math.min(1, ((gx - ax) * dx + (gy - ay) * dy) / l2));
        const ex = ax + dx * t - gx,
          ey = ay + dy * t - gy;
        if (ex * ex + ey * ey <= reach * reach) mask[y * W + x] = 1;
      }
    }
  }
}

async function scanChunk({ ox, oy, W, H, z, mpp, range, tilePath, shapes, opts }) {
  // where cars may stand
  const zone = new Uint8Array(W * H);
  const inChunk = (pts) => pts.some(([x, y]) => x > ox - 400 && x < ox + W + 400 && y > oy - 400 && y < oy + H + 400);
  // in the order they were mapped, as before the buckets (a later shape paints over an earlier)
  const order = (set, all) => [...set].sort((a, b) => all.get(a) - all.get(b));
  const parks = near(shapes.parks, ox, oy, W, H),
    kerbs = near(shapes.kerbs, ox, oy, W, H),
    blocks = near(shapes.blocks, ox, oy, W, H);
  for (const p of order(parks, shapes.rank)) if (inChunk(p)) fillPolygon(zone, W, H, ox, oy, p, 1);
  for (const k of order(kerbs, shapes.rank)) if (inChunk(k.pts)) strokeSegments(zone, W, H, ox, oy, k.pts, k.reach / mpp);
  for (const b of order(blocks, shapes.rank)) if (inChunk(b)) fillPolygon(zone, W, H, ox, oy, b, 0);
  let any = false;
  for (let i = 0; i < zone.length && !any; i++) any = zone[i] === 1;
  if (!any) return [];

  // the photo
  const rgb = new Uint8Array(W * H * 3);
  const have = new Uint8Array(W * H);
  const tx0 = Math.floor(ox / TILE),
    tx1 = Math.floor((ox + W - 1) / TILE),
    ty0 = Math.floor(oy / TILE),
    ty1 = Math.floor((oy + H - 1) / TILE);
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      if (tx < range.x0 || tx > range.x1 || ty < range.y0 || ty > range.y1) continue;
      let img;
      try {
        img = jpeg.decode(await readFile(tilePath(z, tx, ty)), { useTArray: true, formatAsRGBA: true });
      } catch {
        continue;
      }
      if (img.width !== TILE) continue;
      for (let py = 0; py < TILE; py++) {
        const y = ty * TILE + py - oy;
        if (y < 0 || y >= H) continue;
        for (let px = 0; px < TILE; px++) {
          const x = tx * TILE + px - ox;
          if (x < 0 || x >= W) continue;
          const s = (py * TILE + px) * 4,
            o = y * W + x;
          rgb[o * 3] = img.data[s];
          rgb[o * 3 + 1] = img.data[s + 1];
          rgb[o * 3 + 2] = img.data[s + 2];
          have[o] = 1;
        }
      }
    }
  }

  // local tarmac: mean brightness of zone pixels in a window ~9 m across (summed-area table)
  const lum = new Float32Array(W * H);
  for (let o = 0; o < W * H; o++) lum[o] = 0.3 * rgb[o * 3] + 0.59 * rgb[o * 3 + 1] + 0.11 * rgb[o * 3 + 2];
  const S = new Float64Array((W + 1) * (H + 1)),
    N = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let rs = 0,
      rn = 0;
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      if (zone[o] && have[o]) {
        rs += lum[o];
        rn++;
      }
      S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + rs;
      N[(y + 1) * (W + 1) + x + 1] = N[y * (W + 1) + x + 1] + rn;
    }
  }
  const R = Math.round(4.5 / mpp);
  const box = (T, x0, y0, x1, y1) => T[(y1 + 1) * (W + 1) + x1 + 1] - T[y0 * (W + 1) + x1 + 1] - T[(y1 + 1) * (W + 1) + x0] + T[y0 * (W + 1) + x0];

  // car paint: brighter or darker than the tarmac around it, or clearly coloured; not leaves
  const hit = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      if (!zone[o] || !have[o]) continue;
      const x0 = Math.max(0, x - R),
        x1 = Math.min(W - 1, x + R),
        y0 = Math.max(0, y - R),
        y1 = Math.min(H - 1, y + R);
      const n = box(N, x0, y0, x1, y1);
      if (n < 20) continue;
      const bg = box(S, x0, y0, x1, y1) / n;
      const r = rgb[o * 3],
        g = rgb[o * 3 + 1],
        b = rgb[o * 3 + 2];
      const l = lum[o];
      const mx = Math.max(r, g, b),
        mn = Math.min(r, g, b);
      const leafy = g > r * 1.08 && g > b * 1.12 && g - Math.max(r, b) > 12;
      if (leafy) continue;
      const sat = (mx - mn) / Math.max(1, mx);
      // shade in these photos is blue-grey and soft; dark paint is neutral and much darker
      const shade = b > r + 4;
      if (l > bg + 34 || (l < bg - 45 && l < 75 && !shade) || (sat > 0.4 && mx > 80 && !shade)) hit[o] = 1;
    }
  }
  // open: drop specks and thin lines (painted bays, kerbs), then close small gaps
  const morph = (src, keepIfAll) => {
    const out = new Uint8Array(W * H);
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const o = y * W + x;
        const n = src[o] + src[o - 1] + src[o + 1] + src[o - W] + src[o + W];
        out[o] = keepIfAll ? (n === 5 ? 1 : 0) : n > 0 ? 1 : 0;
      }
    }
    return out;
  };
  let m = morph(hit, true);
  m = morph(m, false);
  m = morph(m, false);
  m = morph(m, true);

  // blobs
  const label = new Int32Array(W * H);
  const stack = [];
  const cars = [];
  let next = 0;
  for (let s = 0; s < W * H; s++) {
    if (!m[s] || label[s]) continue;
    next++;
    stack.push(s);
    label[s] = next;
    let n = 0,
      sx = 0,
      sy = 0,
      sxx = 0,
      syy = 0,
      sxy = 0;
    const pix = [];
    while (stack.length) {
      const o = stack.pop();
      const x = o % W,
        y = (o - x) / W;
      n++;
      sx += x;
      sy += y;
      sxx += x * x;
      syy += y * y;
      sxy += x * y;
      pix.push(o);
      for (const q of [o - 1, o + 1, o - W, o + W]) {
        if (q >= 0 && q < W * H && m[q] && !label[q]) {
          label[q] = next;
          stack.push(q);
        }
      }
    }
    const areaM = n * mpp * mpp;
    if (areaM < 3 || areaM > 160) continue;
    const mx = sx / n,
      my = sy / n;
    const cxx = sxx / n - mx * mx,
      cyy = syy / n - my * my,
      cxy = sxy / n - mx * my;
    const ang = 0.5 * Math.atan2(2 * cxy, cxx - cyy); // major axis, radians from +x (east), y down
    const ux = Math.cos(ang),
      uy = Math.sin(ang);
    let a0 = Infinity,
      a1 = -Infinity,
      b0 = Infinity,
      b1 = -Infinity;
    for (const o of pix) {
      const x = (o % W) - mx,
        y = Math.floor(o / W) - my;
      const a = x * ux + y * uy,
        b = -x * uy + y * ux;
      a0 = Math.min(a0, a);
      a1 = Math.max(a1, a);
      b0 = Math.min(b0, b);
      b1 = Math.max(b1, b);
    }
    const L = (a1 - a0 + 1) * mpp,
      Wd = (b1 - b0 + 1) * mpp;
    if (areaM / (L * Wd) < 0.45) continue;
    const ca = (a0 + a1) / 2,
      cb = (b0 + b1) / 2;
    const centre = { x: mx + ux * ca - uy * cb, y: my + uy * ca + ux * cb };
    const at = (along, carAng) => {
      const x = centre.x + ux * (along / mpp),
        y = centre.y + uy * (along / mpp);
      // heading: clockwise from north of the car's long axis
      cars.push({ gx: x + ox, gy: y + oy, heading: (((carAng / DEG + 90) % 180) + 180) % 180 });
    };
    if (L >= CAR.lMin && L <= CAR.lMax && Wd >= CAR.wMin && Wd <= CAR.wMax) at(0, ang);
    else if (Wd >= CAR.lMin && Wd <= CAR.lMax + 0.6 && L > CAR.side * 1.5) {
      // side by side: the blob is one car long
      const k = Math.round(L / CAR.side);
      for (let i = 0; i < k; i++) at((i - (k - 1) / 2) * (L / k), ang + Math.PI / 2);
    } else if (Wd >= CAR.wMin && Wd <= CAR.wMax + 0.4 && L > CAR.nose * 1.4) {
      // nose to tail along a kerb
      const k = Math.round(L / CAR.nose);
      for (let i = 0; i < k; i++) at((i - (k - 1) / 2) * (L / k), ang);
    }
  }

  if (opts.debugAt && opts.debugOut) {
    const gx = lon2x(opts.debugAt[1], z) * TILE - ox,
      gy = lat2y(opts.debugAt[0], z) * TILE - oy;
    if (gx >= 0 && gy >= 0 && gx < W && gy < H) await preview(opts.debugOut, rgb, zone, m, W, H, ox, oy, cars, mpp);
  }
  return cars;
}

async function preview(path, rgb, zone, m, W, H, ox, oy, cars, mpp) {
  const { writeFile } = await import('node:fs/promises');
  const data = Buffer.alloc(W * H * 4);
  for (let o = 0; o < W * H; o++) {
    let r = rgb[o * 3],
      g = rgb[o * 3 + 1],
      b = rgb[o * 3 + 2];
    if (!zone[o]) {
      r >>= 2;
      g >>= 2;
      b >>= 2;
    }
    if (m[o]) b = 255;
    data[o * 4] = r;
    data[o * 4 + 1] = g;
    data[o * 4 + 2] = b;
    data[o * 4 + 3] = 255;
  }
  for (const c of cars) {
    const h = c.heading * DEG;
    const fx = Math.sin(h),
      fy = -Math.cos(h);
    const hl = 2.2 / mpp,
      hw = 0.9 / mpp;
    for (let a = -hl; a <= hl; a += 0.5) {
      for (const s of [-hw, hw]) {
        const x = Math.round(c.gx - ox + fx * a - fy * s),
          y = Math.round(c.gy - oy + fy * a + fx * s);
        if (x >= 0 && y >= 0 && x < W && y < H) data.writeUInt32BE(0xff2020ff, (y * W + x) * 4);
      }
    }
    for (let s = -hw; s <= hw; s += 0.5) {
      for (const a of [-hl, hl]) {
        const x = Math.round(c.gx - ox + fx * a - fy * s),
          y = Math.round(c.gy - oy + fy * a + fx * s);
        if (x >= 0 && y >= 0 && x < W && y < H) data.writeUInt32BE(0xff2020ff, (y * W + x) * 4);
      }
    }
  }
  await writeFile(path, jpeg.encode({ data, width: W, height: H }, 80).data);
  console.log(`cars preview → ${path}`);
}
