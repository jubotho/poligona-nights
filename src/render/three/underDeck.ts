import { M } from '../../core/math';
import type { Road } from '../../world/OsmParser';
import type { Ground } from './util';

/**
 * Under a bridge. Google's city is a skin seen from the air: under a bridge's deck it has
 * no ground and no underside, only a dark wall hung from the deck's edge to the ground,
 * right across the street that passes below. So the space under a deck is taken out of
 * that picture (`underImage`: an image of floors and ceilings round the player, read by
 * the city's own shader, cityCut.ts) and what belongs there is drawn by us (`spanShape`:
 * the underside, the ground, the abutments at the ends, the piers).
 *
 * A bridge on the map is its span, abutment to abutment, so all of it is open below. Pure:
 * the heights come from the terrain (TerrainMap: the street under a deck, and the deck).
 */

/** What the shapes are made with (`GOOGLE_3D.under`). */
export interface UnderCfg {
  /** The image: metres a side, texels a side, and the metres its middle moves in. */
  size: number;
  texels: number;
  step: number;
  /** The city is kept up to this far over the ground under a deck (metres): the ground itself, kerbs. */
  lift: number;
  /** …and from this far under the deck's top up: the deck, as thick as a real one. */
  slab: number;
  /** A span lower than this (metres, ground to underside) is left as it is: a bridge's ends, a culvert. */
  least: number;
  /** Texels the opening reaches past the deck's edge: a coarse tile hangs its wall a little out. */
  widen: number;
  /** Where two bridges lie over one spot and their decks are further apart than this (metres), nothing is taken out: the lower one's road is there. */
  apart: number;
  /** Metres between two cross-sections of a span's shape. */
  every: number;
  /** Piers: metres between two rows, how far in from the deck's edge they stand, how wide they are, and the least height that needs any. */
  pier: number;
  pierIn: number;
  pierWide: number;
  pierLeast: number;
}

/** A floor no height is over: where no deck is, nothing is taken out. */
export const NO_DECK = 1e9;

/** A bridge's road as the shapes need it: its middle line in scene metres, and half the deck's width. */
export interface Span {
  /** x, z pairs. */
  line: Float32Array;
  half: number;
  /** Does another bridge's road go on from its first point, and from its last (one bridge mapped as several roads)? */
  joined: [boolean, boolean];
}

/** Two bridges' roads whose ends lie this near (metres) are one bridge going on. */
const JOIN = 2;

/** The bridges a deck is measured for (deckImage.ts `packBridges`: the same roads), in scene metres. */
export function spansOf(roads: readonly Road[], out: number): Span[] {
  const spans: Span[] = [];
  for (const r of roads) {
    if (!r.bridge || !r.drivable || r.pts.length < 2) continue;
    const line = new Float32Array(r.pts.length * 2);
    r.pts.forEach((p, i) => {
      line[i * 2] = p.x / M;
      line[i * 2 + 1] = p.y / M;
    });
    spans.push({ line, half: r.width / M / 2 + out, joined: [false, false] });
  }
  // an end that meets another bridge's end is no end: no bank there, no wall
  const ends = (s: Span): [number, number][] => [
    [s.line[0]!, s.line[1]!],
    [s.line[s.line.length - 2]!, s.line[s.line.length - 1]!],
  ];
  for (const a of spans) {
    ends(a).forEach(([x, z], e) => {
      a.joined[e] = spans.some((b) => b !== a && ends(b).some(([bx, bz]) => Math.hypot(bx - x, bz - z) <= JOIN));
    });
  }
  return spans;
}

/** The lowest and the highest deck found over each texel, while an image is made (kept between images: nothing is allocated). */
let LOW = new Float32Array(0);
let HIGH = new Float32Array(0);

/**
 * The floors and ceilings of the open space under the decks, in the image whose south-west
 * corner is (x0, z0): two numbers a texel, rows from the south (low z) edge. Between a
 * texel's floor and its ceiling the city is not drawn. Only the texels round the spans are
 * looked at. Returns how many texels are open (0: no deck here, the image need not be read).
 *
 * A texel's ceiling is under the lowest deck over it. Where two bridges lie over one spot
 * with their decks `apart` or more from each other (a bridge over a bridge, a ramp beside a
 * viaduct) nothing is taken out: the lower one's road is in that space. `solid` is asked
 * only past a deck's edge: what stands there (a building beside the bridge) stays whole.
 */
export function underImage(
  out: Float32Array,
  x0: number,
  z0: number,
  cfg: UnderCfg,
  spans: readonly Span[],
  ground: Ground,
  deck: Ground,
  solid: (x: number, z: number) => boolean = () => false,
): number {
  const n = cfg.texels;
  const cell = cfg.size / n;
  if (LOW.length !== n * n) {
    LOW = new Float32Array(n * n);
    HIGH = new Float32Array(n * n);
  }
  LOW.fill(Infinity);
  HIGH.fill(-Infinity);
  for (let i = 0; i < out.length; i += 2) {
    out[i] = NO_DECK;
    out[i + 1] = -NO_DECK;
  }
  const more = cfg.widen * cell;
  // the texels any span reaches: only those are gone through at the end
  let iMin = n,
    iMax = -1,
    jMin = n,
    jMax = -1;
  for (const s of spans) {
    const reach = s.half + more;
    const last = s.line.length - 2;
    // the way the span sets out, and the way it arrives: past those two ends the bank begins
    const sx = s.line[0]!,
      sz = s.line[1]!,
      ex = s.line[last]!,
      ez = s.line[last + 1]!;
    const [sdx, sdz] = heading(s.line, 0, 1);
    const [edx, edz] = heading(s.line, last, -1);
    for (let k = 0; k + 3 < s.line.length; k += 2) {
      const ax = s.line[k]!,
        az = s.line[k + 1]!,
        bx = s.line[k + 2]!,
        bz = s.line[k + 3]!;
      const len2 = (bx - ax) ** 2 + (bz - az) ** 2;
      if (len2 < 1e-6) continue;
      // the texels round this piece of the bridge's line
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach - x0) / cell)),
        i1 = Math.min(n - 1, Math.floor((Math.max(ax, bx) + reach - x0) / cell));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - reach - z0) / cell)),
        j1 = Math.min(n - 1, Math.floor((Math.max(az, bz) + reach - z0) / cell));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const x = x0 + (i + 0.5) * cell,
            z = z0 + (j + 0.5) * cell;
          // beside the line, and round a bend of it
          const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / len2));
          const px = ax + (bx - ax) * t,
            pz = az + (bz - az) * t;
          const off = Math.hypot(x - px, z - pz);
          if (off > reach) continue;
          // never past an end of the whole span, unless the bridge goes on there as another road
          if (!s.joined[0] && (x - sx) * sdx + (z - sz) * sdz < 0 && Math.hypot(x - sx, z - sz) <= reach * 2) continue;
          if (!s.joined[1] && (x - ex) * edx + (z - ez) * edz > 0 && Math.hypot(x - ex, z - ez) <= reach * 2) continue;
          // the deck is measured as far as its edge: past it, the edge's height stands
          const edge = off > s.half - cell;
          const pull = edge ? Math.max(0, s.half - cell) / off : 1;
          const d = deck(px + (x - px) * pull, pz + (z - pz) * pull);
          if (d !== d) continue;
          const at = j * n + i;
          if (d < LOW[at]!) LOW[at] = d;
          if (d > HIGH[at]!) HIGH[at] = d;
          if (i < iMin) iMin = i;
          if (i > iMax) iMax = i;
          if (j < jMin) jMin = j;
          if (j > jMax) jMax = j;
        }
      }
    }
  }
  let open = 0;
  for (let j = jMin; j <= jMax; j++) {
    for (let i = iMin; i <= iMax; i++) {
      const at = j * n + i;
      const low = LOW[at]!;
      if (low === Infinity || HIGH[at]! - low >= cfg.apart) continue;
      const x = x0 + (i + 0.5) * cell,
        z = z0 + (j + 0.5) * cell;
      const floor = ground(x, z) + cfg.lift,
        ceil = low - cfg.slab;
      if (ceil - floor < cfg.least - cfg.lift) continue;
      // past a deck's own edge (where no deck is measured at the spot itself) a building keeps its walls
      const here = deck(x, z);
      if (here !== here && solid(x, z)) continue;
      out[at * 2] = floor;
      out[at * 2 + 1] = ceil;
      open++;
    }
  }
  return open;
}

/** The way a line runs at one of its ends: from point `at` (an index into the pairs) on, `dir` 1, or up to it, -1. */
function heading(line: Float32Array, at: number, dir: number): [number, number] {
  for (let k = at + dir * 2; k >= 0 && k < line.length; k += dir * 2) {
    const dx = (line[k]! - line[at]!) * dir,
      dz = (line[k + 1]! - line[at + 1]!) * dir;
    const len = Math.hypot(dx, dz);
    if (len > 1e-3) return [dx / len, dz / len];
  }
  return [1, 0];
}

/** A span's shape: triangles in scene metres, with what each corner is (`UNDER_PART`) for its colour. */
export interface SpanShape {
  positions: number[];
  normals: number[];
  /** Metres along and across (or up), for a texture laid in metres. */
  uvs: number[];
  parts: number[];
  indices: number[];
}

/** What a corner of a span's shape belongs to. */
export const UNDER_PART = { soffit: 0, ground: 1, wall: 2, pier: 3 } as const;

/** A cross-section of a span: its two edges on the ground and under the deck. */
interface Section {
  /** Metres along the span. */
  at: number;
  lx: number;
  lz: number;
  rx: number;
  rz: number;
  /** The middle, and the way the span runs there. */
  cx: number;
  cz: number;
  dx: number;
  dz: number;
  /** The ground at the left edge, the middle and the right edge, and the deck's underside. */
  gl: number;
  gc: number;
  gr: number;
  top: number;
  /** Open: measured, and high enough to be one. */
  open: boolean;
  /** Too far to be drawn: nothing was measured for it. */
  far: boolean;
}

/**
 * What is drawn under one span: its underside, the ground below it, a wall across each end
 * where the span stops and the bank begins, and piers in rows wherever `clear` says nothing
 * passes. Empty where the deck is not measured yet, or lies on the ground. The rows of
 * piers are counted along the whole span, so they stand where they stood however much of
 * it is drawn.
 */
export function spanShape(
  span: Span,
  cfg: UnderCfg,
  ground: Ground,
  deck: Ground,
  /** May a pier stand here: nothing passes. */
  clear: (x: number, z: number) => boolean,
  /** Is this spot near enough to be drawn (a viaduct is kilometres long; all of it by default). */
  near: (x: number, z: number) => boolean = () => true,
): SpanShape {
  const shape: SpanShape = { positions: [], normals: [], uvs: [], parts: [], indices: [] };
  const sections = sectionsOf(span, cfg, ground, deck, near);
  for (let i = 0; i + 1 < sections.length; i++) {
    const a = sections[i]!,
      b = sections[i + 1]!;
    if (!a.open || !b.open) continue;
    // the underside, seen from below; the ground, seen from above
    quad(shape, UNDER_PART.soffit, [a.lx, a.top, a.lz], [a.rx, a.top, a.rz], [b.rx, b.top, b.rz], [b.lx, b.top, b.lz], [0, -1, 0], a.at, b.at, span.half * 2);
    // in two strips, either side of the middle: what stands under the deck stands on the ground measured there
    quad(shape, UNDER_PART.ground, [a.cx, a.gc + GROUND_UP, a.cz], [a.lx, a.gl + GROUND_UP, a.lz], [b.lx, b.gl + GROUND_UP, b.lz], [b.cx, b.gc + GROUND_UP, b.cz], [0, 1, 0], PLAIN, PLAIN, PLAIN);
    quad(shape, UNDER_PART.ground, [a.rx, a.gr + GROUND_UP, a.rz], [a.cx, a.gc + GROUND_UP, a.cz], [b.cx, b.gc + GROUND_UP, b.cz], [b.rx, b.gr + GROUND_UP, b.rz], [0, 1, 0], PLAIN, PLAIN, PLAIN);
  }
  // a wall across where the open space stops: the bank the span rests on
  sections.forEach((s, i) => {
    if (!s.open) return;
    const before = sections[i - 1],
      after = sections[i + 1];
    // …at the span's own end unless the bridge goes on there, and where it comes down too low to pass under
    if (before ? !before.open && !before.far : !span.joined[0]) wall(shape, s, 1);
    if (after ? !after.open && !after.far : !span.joined[1]) wall(shape, s, -1);
  });
  // piers: a row every `pier` metres, a pair in from the edges, where nothing passes
  const length = sections.length ? sections[sections.length - 1]!.at : 0;
  const rows = Math.round(length / cfg.pier);
  for (let r = 1; r < rows; r++) {
    const at = (r * length) / rows;
    const s = sections.find((q) => q.at >= at);
    if (!s || !s.open) continue;
    for (const side of [-1, 1]) {
      const off = side * Math.max(0, span.half - cfg.pierIn);
      const x = s.cx - s.dz * off,
        z = s.cz + s.dx * off;
      const g = ground(x, z);
      if (s.top - g < cfg.pierLeast || !clear(x, z)) continue;
      pier(shape, x, z, g - PIER_DOWN, s.top, cfg.pierWide / 2, s.dx, s.dz);
    }
  }
  return shape;
}

/** Where the pattern has no joint: the ground is laid there whole, plain. */
const PLAIN = 0.6;
/** How far the drawn ground lies over the measured one, and how far a pier goes into it (metres). */
const GROUND_UP = 0.04;
const PIER_DOWN = 0.5;

/** The cross-sections of a span, `every` metres apart along its line, and one at each of its points. */
function sectionsOf(span: Span, cfg: UnderCfg, ground: Ground, deck: Ground, near: (x: number, z: number) => boolean): Section[] {
  const out: Section[] = [];
  let along = 0;
  const n = span.line.length / 2;
  for (let k = 0; k + 1 < n; k++) {
    const ax = span.line[k * 2]!,
      az = span.line[k * 2 + 1]!,
      bx = span.line[k * 2 + 2]!,
      bz = span.line[k * 2 + 3]!;
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-3) continue;
    const dx = (bx - ax) / len,
      dz = (bz - az) / len;
    const steps = Math.max(1, Math.ceil(len / cfg.every));
    for (let i = k === 0 ? 0 : 1; i <= steps; i++) {
      const t = (i / steps) * len;
      const cx = ax + dx * t,
        cz = az + dz * t;
      const lx = cx - dz * span.half,
        lz = cz + dx * span.half,
        rx = cx + dz * span.half,
        rz = cz - dx * span.half;
      if (!near(cx, cz)) {
        out.push({ at: along + t, lx, lz, rx, rz, cx, cz, dx, dz, gl: 0, gc: 0, gr: 0, top: 0, open: false, far: true });
        continue;
      }
      const d = deck(cx, cz);
      const gl = ground(lx, lz),
        gc = ground(cx, cz),
        gr = ground(rx, rz);
      const top = d - cfg.slab;
      out.push({ at: along + t, lx, lz, rx, rz, cx, cz, dx, dz, gl, gc, gr, top, open: d === d && top - Math.max(gl, gc, gr) >= cfg.least, far: false });
    }
    along += len;
  }
  return out;
}

type P3 = readonly [number, number, number];

/** Two triangles a, b, c, d (in order round it), all facing `normal`; `u0`..`u1` along, `v` across. */
function quad(shape: SpanShape, part: number, a: P3, b: P3, c: P3, d: P3, normal: P3, u0: number, u1: number, v: number): void {
  const first = shape.positions.length / 3;
  shape.positions.push(...a, ...b, ...c, ...d);
  for (let i = 0; i < 4; i++) {
    shape.normals.push(...normal);
    shape.parts.push(part);
  }
  if (part === UNDER_PART.ground) shape.uvs.push(u0, u0, u0, u0, u0, u0, u0, u0);
  else shape.uvs.push(u0, 0, u0, v, u1, v, u1, 0);
  faces(shape, first, normal);
}

/**
 * The two triangles of the four corners last added, wound so that they face `normal`: a
 * face seen from its back is lit as if from the other side.
 */
function faces(shape: SpanShape, first: number, normal: P3): void {
  const p = shape.positions;
  const a = first * 3,
    b = a + 3,
    c = a + 6;
  const ux = p[b]! - p[a]!,
    uy = p[b + 1]! - p[a + 1]!,
    uz = p[b + 2]! - p[a + 2]!;
  const vx = p[c]! - p[a]!,
    vy = p[c + 1]! - p[a + 1]!,
    vz = p[c + 2]! - p[a + 2]!;
  const facing = (uy * vz - uz * vy) * normal[0] + (uz * vx - ux * vz) * normal[1] + (ux * vy - uy * vx) * normal[2];
  if (facing >= 0) shape.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  else shape.indices.push(first, first + 2, first + 1, first, first + 3, first + 2);
}

/** A wall across a section, from the ground to the underside, facing `face` along the span (1: forward). */
function wall(shape: SpanShape, s: Section, face: number): void {
  const n: P3 = [s.dx * face, 0, s.dz * face];
  const across = Math.hypot(s.rx - s.lx, s.rz - s.lz);
  const first = shape.positions.length / 3;
  shape.positions.push(s.lx, s.gl - PIER_DOWN, s.lz, s.rx, s.gr - PIER_DOWN, s.rz, s.rx, s.top, s.rz, s.lx, s.top, s.lz);
  for (let i = 0; i < 4; i++) {
    shape.normals.push(...n);
    shape.parts.push(UNDER_PART.wall);
  }
  shape.uvs.push(0, 0, across, 0, across, s.top - s.gr, 0, s.top - s.gl);
  faces(shape, first, n);
}

/** A square pier from `y0` up to `y1`, its sides along and across the span. */
function pier(shape: SpanShape, x: number, z: number, y0: number, y1: number, r: number, dx: number, dz: number): void {
  // its four corners, round it
  const cs: [number, number][] = [
    [x - dx * r + dz * r, z - dz * r - dx * r],
    [x + dx * r + dz * r, z + dz * r - dx * r],
    [x + dx * r - dz * r, z + dz * r + dx * r],
    [x - dx * r - dz * r, z - dz * r + dx * r],
  ];
  for (let i = 0; i < 4; i++) {
    const a = cs[i]!,
      b = cs[(i + 1) % 4]!;
    const mx = (a[0] + b[0]) / 2 - x,
      mz = (a[1] + b[1]) / 2 - z;
    const len = Math.hypot(mx, mz) || 1;
    const first = shape.positions.length / 3;
    shape.positions.push(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1]);
    for (let k = 0; k < 4; k++) {
      shape.normals.push(mx / len, 0, mz / len);
      shape.parts.push(UNDER_PART.pier);
    }
    shape.uvs.push(0, 0, r * 2, 0, r * 2, y1 - y0, 0, y1 - y0);
    faces(shape, first, [mx / len, 0, mz / len]);
  }
}
