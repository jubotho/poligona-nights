import { M, Rng, TAU, clamp, clamp01, dist, hash32, lerp, pointInPolygon, shade } from '../core/math';
import type { AABB, Vec2 } from '../core/math';
import type { TimePreset } from '../data/timeOfDay';
import { TIME_PRESETS } from '../data/timeOfDay';
import type { AreaKind, Building, LandArea, Road } from '../world/OsmParser';
import type { Crosswalk, Lamp, StopLine, Tree, WorldMap } from '../world/WorldMap';
import type { ImageryLayer } from './ImageryLayer';
import { roadPaint, slicePolyline } from './roadPaint';
import type { TextureCache, TextureName } from './TextureCache';

interface RoadGfx {
  path: Path2D;
  solid: Path2D | null;
  dashed: Path2D | null;
  edge: Path2D | null;
  patches: Path2D | null;
  manholes: Path2D | null;
  order: number;
}
interface RoofDetail {
  kind: 'hvac' | 'skylight' | 'vent' | 'stair' | 'tank' | 'helipad' | 'solar';
  x: number; y: number; w: number; h: number; rot: number;
}
interface BuildingGfx {
  path: Path2D;
  /** Parallax scale − 1: how far the roof slides away from the camera centre. */
  hf: number;
  wall: string;
  roof: string;
  rim: string;
  tex: 'roofNoise' | 'roofMetal' | 'roofTile';
  axis: number;
  normals: Float32Array;
  wallColors: (string[] | null)[];
  details: RoofDetail[];
  label: string;
  labelSize: number;
  glass: string;
  pitched: boolean;
}
interface AreaGfx {
  path: Path2D;
  bays: Path2D | null;
}

const SIDEWALK = 2.7 * M;
const CANOPY_FASCIA = ['#d9342b', '#e0b81e', '#2f6fbd', '#d9342b', '#3a8f4c'];
const MARK = 'rgba(238,234,222,0.8)';

const AREA_STYLE: Record<AreaKind, { tex: TextureName; edge: string }> = {
  grass: { tex: 'grass', edge: 'rgba(24,44,18,0.4)' },
  park: { tex: 'park', edge: 'rgba(24,44,18,0.45)' },
  scrub: { tex: 'scrub', edge: '' },
  parking: { tex: 'lot', edge: 'rgba(206,202,190,0.55)' },
  residential: { tex: 'yard', edge: '' },
  commercial: { tex: 'concrete', edge: '' },
  industrial: { tex: 'concrete', edge: '' },
  military: { tex: 'yard', edge: '' },
  construction: { tex: 'dirt', edge: 'rgba(70,50,24,0.4)' },
  playground: { tex: 'rubber', edge: 'rgba(250,240,220,0.6)' },
  pitch: { tex: 'park', edge: 'rgba(245,245,235,0.8)' },
  water: { tex: 'water', edge: 'rgba(20,50,70,0.5)' },
  plaza: { tex: 'paving', edge: '' },
};

export const WALLS: Record<Building['kind'], string[]> = {
  residential: ['#d9ceb5', '#cfc6b4', '#dac3a8', '#c9c5bc', '#d7b999', '#c2cacc', '#d4bfae'],
  office: ['#7f97ab', '#8ea4b3', '#6c8799', '#a3b3bd', '#788c9c'],
  retail: ['#cbc3b6', '#bcab99', '#d3cdc2'],
  industrial: ['#9aa0a3', '#a49b8d', '#8d9089', '#a8a39a'],
  civic: ['#dccba9', '#d5c7b0'],
  house: ['#e4d8c1', '#dac8af', '#e0d2c4'],
  utility: ['#8d8b85', '#99948a'],
  canopy: ['#e6e4de'],
  generic: ['#c5bdae', '#b3ada2', '#cdbfa6', '#a9adb0'],
};
export const ROOFS: Record<Building['kind'], string[]> = {
  residential: ['#5d6067', '#6a665f', '#73767c', '#807a70'],
  office: ['#5f646c', '#4f545c', '#6b7078'],
  retail: ['#aba89f', '#9d9a92', '#b4b0a6'],
  industrial: ['#7c8893', '#8b7262', '#6f7a84', '#8a8d8f'],
  civic: ['#9c4f38', '#857f76'],
  house: ['#a4553a', '#8f4a35', '#7c5a48', '#9a5f44'],
  utility: ['#5c5e62', '#6b6964'],
  canopy: ['#ecebe6', '#e4e2da', '#f1efe8'],
  generic: ['#74777c', '#84807a', '#666a70', '#8c8478'],
};

/** Window grid per building kind: pane pitch (m), band thickness and pier width as fractions. */
export const WINDOW_STYLE: Record<string, { pitch: number; band: number; pier: number }> = {
  residential: { pitch: 2.9, band: 0.46, pier: 0.46 },
  house: { pitch: 3.2, band: 0.4, pier: 0.55 },
  office: { pitch: 2.4, band: 0.7, pier: 0.12 },
  retail: { pitch: 5.5, band: 0.5, pier: 0.3 },
  industrial: { pitch: 7, band: 0.26, pier: 0.5 },
  civic: { pitch: 3.2, band: 0.5, pier: 0.4 },
  generic: { pitch: 3.2, band: 0.44, pier: 0.46 },
};

/** Parallax amount for a height in metres (saturates for towers). */
export const heightFactor = (metres: number): number => 0.62 * (1 - Math.exp(-metres / 75));

function tracePoly(path: Path2D | CanvasRenderingContext2D, pts: readonly Vec2[], close: boolean): void {
  path.moveTo(pts[0]!.x, pts[0]!.y);
  for (let i = 1; i < pts.length; i++) path.lineTo(pts[i]!.x, pts[i]!.y);
  if (close) path.closePath();
}

/**
 * Draws the static city: textured ground, kerbed multi-lane roads with paint,
 * crosswalks, parking bays, drop shadows, and true 2.5D buildings whose roofs
 * slide away from the camera centre with their height.
 */
export class MapRenderer {
  private roads: RoadGfx[] = [];
  private buildings: BuildingGfx[] = [];
  private areas: AreaGfx[] = [];
  private crosswalkPaths = new Map<Crosswalk, Path2D>();
  private stopLinePaths = new Map<StopLine, Path2D>();
  private tmpRoads: Road[] = [];
  private tmpAreas: LandArea[] = [];
  private tmpBuildings: Building[] = [];
  private tmpTrees: Tree[] = [];
  private tmpLamps: Lamp[] = [];
  private drawn: Building[] = [];
  /** How many roads / buildings the last frame actually drew (after culling). */
  drawnRoads = 0;
  drawnBuildings = 0;
  private edgeBuf = new Float64Array(9 * 64);
  private edgeOrder: number[] = [];
  /** Lit-window strokes gathered while drawing buildings, painted after the lighting pass. */
  litWindows: Path2D[] = [];

  private roofView: AABB = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  /** Screen px per world px of the frame being drawn (picks the imagery level of detail). */
  private scale = 1;

  constructor(
    private readonly world: WorldMap,
    private readonly tex: TextureCache,
    /** Aerial photos of the district, when they have been baked: real ground and real rooftops. */
    readonly imagery: ImageryLayer | null = null,
  ) {
    for (const r of world.roads) this.roads[r.id] = this.buildRoad(r);
    for (const a of world.areas) this.areas[a.id] = this.buildArea(a);
    for (const b of world.buildings) this.buildings[b.id] = this.buildBuilding(b);
    for (const c of world.crosswalks) this.crosswalkPaths.set(c, this.buildCrosswalk(c));
    for (const s of world.stopLines) this.stopLinePaths.set(s, this.buildStopLine(s));
  }

  // ------------------------------------------------------------ precompute
  private buildRoad(r: Road): RoadGfx {
    const path = new Path2D();
    tracePoly(path, r.pts, false);
    const g: RoadGfx = { path, solid: null, dashed: null, edge: null, patches: null, manholes: null, order: r.rank * 100000 + (r.bridge ? 50000 : 0) + r.id };
    if (!r.drivable || r.construction || r.unpaved || r.rank < 4) return g;

    const paint = roadPaint(this.world, r);
    const toPath = (lines: Vec2[][]): Path2D | null => {
      if (lines.length === 0) return null;
      const p = new Path2D();
      for (const line of lines) tracePoly(p, line, false);
      return p;
    };
    g.solid = toPath(paint.solid);
    g.dashed = toPath(paint.dashed);
    g.edge = toPath(paint.edge);

    // weathering: tar repairs and manhole covers
    if (r.rank >= 5 && r.length > 20 * M) {
      const rng = new Rng(hash32(r.osmId + 17));
      const patches = new Path2D(),
        manholes = new Path2D();
      let any = false,
        anyHole = false;
      for (let d = rng.range(8, 30) * M; d < r.length - 6 * M; d += rng.range(18, 46) * M) {
        const seg = slicePolyline(r.pts, d, d + 1);
        if (seg.length < 2) continue;
        const a = Math.atan2(seg[1]!.y - seg[0]!.y, seg[1]!.x - seg[0]!.x);
        const off = rng.range(-0.32, 0.32) * r.width;
        const x = seg[0]!.x - Math.sin(a) * off,
          y = seg[0]!.y + Math.cos(a) * off;
        if (rng.chance(0.3)) {
          manholes.moveTo(x + 0.42 * M, y);
          manholes.arc(x, y, 0.42 * M, 0, TAU);
          anyHole = true;
        } else {
          const w = rng.range(1.5, 5) * M,
            h = rng.range(0.9, 2.2) * M;
          const c = Math.cos(a),
            s = Math.sin(a);
          patches.moveTo(x - c * w / 2 + s * h / 2, y - s * w / 2 - c * h / 2);
          patches.lineTo(x + c * w / 2 + s * h / 2, y + s * w / 2 - c * h / 2);
          patches.lineTo(x + c * w / 2 - s * h / 2, y + s * w / 2 + c * h / 2);
          patches.lineTo(x - c * w / 2 - s * h / 2, y - s * w / 2 + c * h / 2);
          patches.closePath();
          any = true;
        }
      }
      if (any) g.patches = patches;
      if (anyHole) g.manholes = manholes;
    }
    return g;
  }

  private buildArea(a: LandArea): AreaGfx {
    const path = new Path2D();
    tracePoly(path, a.pts, true);
    let bays: Path2D | null = null;
    if (a.kind === 'parking') {
      const half = 2.5 * M,
        w = 1.3 * M;
      for (const s of this.world.parkingSpots) {
        if (s.area !== a.id) continue;
        bays ??= new Path2D();
        const c = Math.cos(s.angle),
          sn = Math.sin(s.angle);
        for (const side of [-1, 1]) {
          bays.moveTo(s.x - c * half - sn * w * side, s.y - sn * half + c * w * side);
          bays.lineTo(s.x + c * half - sn * w * side, s.y + sn * half + c * w * side);
        }
      }
    }
    return { path, bays };
  }

  private buildCrosswalk(c: Crosswalk): Path2D {
    const p = new Path2D();
    const cs = Math.cos(c.angle),
      sn = Math.sin(c.angle);
    const stripe = 0.55 * M,
      pitch = 1.1 * M;
    const n = Math.max(2, Math.floor((c.width - 0.6 * M) / pitch));
    const start = (-(n - 1) * pitch) / 2;
    for (let i = 0; i < n; i++) {
      const lat = start + i * pitch;
      // stripe: long side along the road, short side across it
      const corner = (dl: number, dw: number): [number, number] => [c.x + cs * dl - sn * (lat + dw), c.y + sn * dl + cs * (lat + dw)];
      const [x0, y0] = corner(-c.depth / 2, -stripe / 2);
      const [x1, y1] = corner(c.depth / 2, -stripe / 2);
      const [x2, y2] = corner(c.depth / 2, stripe / 2);
      const [x3, y3] = corner(-c.depth / 2, stripe / 2);
      p.moveTo(x0, y0);
      p.lineTo(x1, y1);
      p.lineTo(x2, y2);
      p.lineTo(x3, y3);
      p.closePath();
    }
    return p;
  }

  private buildStopLine(s: StopLine): Path2D {
    const p = new Path2D();
    const cs = Math.cos(s.angle),
      sn = Math.sin(s.angle);
    const back = -3.4 * M,
      t = 0.45 * M;
    const corner = (dl: number, dw: number): [number, number] => [s.x + cs * dl - sn * dw, s.y + sn * dl + cs * dw];
    const [x0, y0] = corner(back, s.offset - s.width / 2);
    const [x1, y1] = corner(back, s.offset + s.width / 2);
    const [x2, y2] = corner(back - t, s.offset + s.width / 2);
    const [x3, y3] = corner(back - t, s.offset - s.width / 2);
    p.moveTo(x0, y0);
    p.lineTo(x1, y1);
    p.lineTo(x2, y2);
    p.lineTo(x3, y3);
    p.closePath();
    return p;
  }

  private buildBuilding(b: Building): BuildingGfx {
    const rng = new Rng(b.seed);
    const path = new Path2D();
    tracePoly(path, b.pts, true);
    const n = b.pts.length;
    const normals = new Float32Array(n * 2);
    let axis = 0,
      longest = 0;
    for (let i = 0; i < n; i++) {
      const a = b.pts[i]!,
        c = b.pts[(i + 1) % n]!;
      const ex = c.x - a.x,
        ey = c.y - a.y;
      const l = Math.hypot(ex, ey) || 1;
      // polygons are clockwise on screen, so (ey, -ex) points outward
      normals[i * 2] = ey / l;
      normals[i * 2 + 1] = -ex / l;
      if (l > longest) {
        longest = l;
        axis = Math.atan2(ey, ex);
      }
    }
    const generated = rng.pick(WALLS[b.kind]);
    const wall = b.wallColor ?? generated;
    const pitched = b.kind === 'house' || (b.kind === 'civic' && rng.chance(0.5));
    let roof = rng.pick(ROOFS[b.kind]);
    let tex: BuildingGfx['tex'] = 'roofNoise';
    if (pitched) {
      roof = rng.pick(ROOFS.house);
      tex = 'roofTile';
    } else if (b.kind === 'industrial' || (b.kind === 'generic' && b.area > 1500 && rng.chance(0.45))) {
      tex = 'roofMetal';
      if (b.kind !== 'industrial') roof = rng.pick(ROOFS.industrial);
    }
    const g: BuildingGfx = {
      path, hf: heightFactor(b.height), wall, roof, rim: shade(roof, 0.28), tex, axis, normals,
      wallColors: [], details: [], label: '', labelSize: 0,
      glass: b.kind === 'office' ? 'rgba(18,40,66,0.62)' : 'rgba(22,30,46,0.5)', pitched,
    };
    if (!b.canopy && !pitched) g.details = this.roofDetails(b, rng);
    if (b.name && b.area > 700 && !b.canopy) {
      g.label = b.name.toUpperCase();
      g.labelSize = clamp((Math.sqrt(b.area) * M) / Math.max(4, g.label.length) * 1.05, 13, 64);
    } else if ((b.label || b.houseNumber) && b.area > 90 && !b.canopy) {
      // block / house number, the way residents know the building
      g.label = (b.label || b.houseNumber).toUpperCase();
      g.labelSize = clamp((Math.sqrt(b.area) * M) / Math.max(4, g.label.length) * 0.8, 12, 44);
    }
    return g;
  }

  private roofDetails(b: Building, rng: Rng): RoofDetail[] {
    const out: RoofDetail[] = [];
    const want = Math.round(clamp(b.area / 130, 1, 36));
    const bb = b.bbox;
    const kinds: RoofDetail['kind'][] =
      b.kind === 'retail' ? ['hvac', 'hvac', 'skylight', 'skylight', 'vent']
        : b.kind === 'office' ? ['hvac', 'hvac', 'vent', 'stair', 'solar']
          : b.kind === 'industrial' ? ['vent', 'vent', 'hvac', 'skylight']
            : b.kind === 'residential' ? ['stair', 'vent', 'vent', 'tank', 'hvac']
              : ['vent', 'hvac', 'stair'];
    if (b.kind === 'office' && b.levels >= 16 && b.area > 500) {
      out.push({ kind: 'helipad', x: b.center.x, y: b.center.y, w: 5.5 * M, h: 5.5 * M, rot: 0 });
    }
    const fits = (x: number, y: number, r: number): boolean => {
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU;
        if (!pointInPolygon(x + Math.cos(a) * r, y + Math.sin(a) * r, b.pts)) return false;
      }
      for (const o of out) if (dist(o.x, o.y, x, y) < r + Math.max(o.w, o.h) * 0.7) return false;
      return true;
    };
    const axis = this.axisOf(b);
    for (let tries = 0; out.length < want && tries < want * 9; tries++) {
      const kind = rng.pick(kinds);
      const size = kind === 'hvac' ? [rng.range(1.6, 2.8), rng.range(1.4, 2.2)]
        : kind === 'skylight' ? [rng.range(2.2, 4.4), rng.range(1.2, 2)]
          : kind === 'vent' ? [0.9, 0.9]
            : kind === 'stair' ? [rng.range(2.6, 3.6), rng.range(2.2, 3)]
              : kind === 'tank' ? [1.9, 1.9]
                : [rng.range(3, 5.5), rng.range(2, 3.2)];
      const w = size[0]! * M,
        h = size[1]! * M;
      const x = rng.range(bb.minX, bb.maxX),
        y = rng.range(bb.minY, bb.maxY);
      if (fits(x, y, Math.max(w, h) * 0.75 + 0.7 * M)) out.push({ kind, x, y, w, h, rot: axis });
    }
    return out;
  }

  private axisOf(b: Building): number {
    let axis = 0,
      longest = 0;
    for (let i = 0; i < b.pts.length; i++) {
      const a = b.pts[i]!,
        c = b.pts[(i + 1) % b.pts.length]!;
      const l = dist(a.x, a.y, c.x, c.y);
      if (l > longest) {
        longest = l;
        axis = Math.atan2(c.y - a.y, c.x - a.x);
      }
    }
    return axis;
  }

  private wallColorsFor(b: Building, g: BuildingGfx, presetIndex: number): string[] {
    let colors = g.wallColors[presetIndex];
    if (!colors) {
      const preset = TIME_PRESETS[presetIndex]!;
      const sl = Math.hypot(preset.shadowDir[0], preset.shadowDir[1]) || 1;
      const sx = -preset.shadowDir[0] / sl,
        sy = -preset.shadowDir[1] / sl; // direction toward the sun
      colors = [];
      for (let i = 0; i < b.pts.length; i++) {
        const lit = clamp01(0.5 + 0.62 * (g.normals[i * 2]! * sx + g.normals[i * 2 + 1]! * sy));
        colors.push(shade(g.wall, lerp(preset.wallShade, preset.wallLit, lit)));
      }
      g.wallColors[presetIndex] = colors;
    }
    return colors;
  }

  // ------------------------------------------------------------------ ground
  drawGround(ctx: CanvasRenderingContext2D, view: AABB, scale = 1): void {
    this.scale = scale;
    if (this.imagery) return this.drawPhotoGround(ctx, view, scale);
    const tex = this.tex;
    const world = this.world;
    ctx.fillStyle = tex.pattern('ground');
    ctx.fillRect(view.minX, view.minY, view.maxX - view.minX, view.maxY - view.minY);

    const areas = world.areaGrid.query(view.minX, view.minY, view.maxX, view.maxY, (this.tmpAreas.length = 0, this.tmpAreas));
    areas.sort((a, b) => a.id - b.id); // parse order = big zones first
    ctx.lineJoin = 'round';
    for (const a of areas) {
      const style = AREA_STYLE[a.kind];
      const g = this.areas[a.id]!;
      ctx.fillStyle = tex.pattern(style.tex);
      ctx.fill(g.path);
      if (style.edge) {
        ctx.strokeStyle = style.edge;
        ctx.lineWidth = a.kind === 'pitch' || a.kind === 'playground' ? 3 : 2;
        ctx.stroke(g.path);
      }
      if (g.bays) {
        ctx.strokeStyle = 'rgba(226,222,208,0.62)';
        ctx.lineWidth = 1.7;
        ctx.stroke(g.bays);
      }
    }

    const margin = 8 * M;
    const roads = world.roadGrid.query(view.minX - margin, view.minY - margin, view.maxX + margin, view.maxY + margin, (this.tmpRoads.length = 0, this.tmpRoads));
    roads.sort((a, b) => this.roads[a.id]!.order - this.roads[b.id]!.order);
    this.drawnRoads = roads.length;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // footways
    ctx.strokeStyle = 'rgba(52,48,40,0.38)';
    for (const r of roads) {
      if (!r.foot) continue;
      ctx.lineWidth = r.width + 2.4;
      ctx.stroke(this.roads[r.id]!.path);
    }
    ctx.strokeStyle = tex.pattern('paving');
    for (const r of roads) {
      if (!r.foot) continue;
      ctx.lineWidth = r.width;
      ctx.stroke(this.roads[r.id]!.path);
    }
    // pavements: drawn for every street first so they merge at corners
    ctx.strokeStyle = 'rgba(40,36,30,0.4)';
    for (const r of roads) {
      if (r.rank < 5 || r.construction || r.unpaved || r.bridge) continue;
      ctx.lineWidth = r.width + SIDEWALK * 2 + 3;
      ctx.stroke(this.roads[r.id]!.path);
    }
    ctx.strokeStyle = tex.pattern('sidewalk');
    for (const r of roads) {
      if (r.rank < 5 || r.construction || r.unpaved || r.bridge) continue;
      ctx.lineWidth = r.width + SIDEWALK * 2;
      ctx.stroke(this.roads[r.id]!.path);
    }
    // raised kerbs
    ctx.strokeStyle = '#cdc8ba';
    for (const r of roads) {
      if (r.rank < 4 || r.construction || r.unpaved || r.bridge) continue;
      ctx.lineWidth = r.width + 0.7 * M;
      ctx.stroke(this.roads[r.id]!.path);
    }
    ctx.strokeStyle = 'rgba(22,22,26,0.6)';
    for (const r of roads) {
      if (!r.drivable || (r.rank >= 4 && !r.construction) || r.bridge) continue;
      ctx.lineWidth = r.width + 2.6;
      ctx.stroke(this.roads[r.id]!.path);
    }
    // carriageways, small roads first
    for (const r of roads) {
      if (!r.drivable || r.bridge) continue;
      ctx.strokeStyle = this.surface(r);
      ctx.lineWidth = r.width;
      ctx.stroke(this.roads[r.id]!.path);
    }
    this.paint(ctx, roads, view, false);

    // overpasses ride above everything else on the ground
    let bridges = false;
    for (const r of roads) if (r.bridge && r.drivable) bridges = true;
    if (bridges) {
      ctx.lineCap = 'butt';
      ctx.strokeStyle = 'rgba(10,8,24,0.3)';
      for (const r of roads) {
        if (!r.bridge || !r.drivable) continue;
        ctx.lineWidth = r.width + 3.4 * M;
        ctx.stroke(this.roads[r.id]!.path);
      }
      ctx.strokeStyle = '#b9b5aa';
      for (const r of roads) {
        if (!r.bridge || !r.drivable) continue;
        ctx.lineWidth = r.width + 1.3 * M;
        ctx.stroke(this.roads[r.id]!.path);
      }
      for (const r of roads) {
        if (!r.bridge || !r.drivable) continue;
        ctx.strokeStyle = this.surface(r);
        ctx.lineWidth = r.width;
        ctx.stroke(this.roads[r.id]!.path);
      }
      this.paint(ctx, roads, view, true);
    }
    this.drawStreetLabels(ctx, view);
  }

  /**
   * Ground from the aerial photos: the real car parks, paths and lawns. Streets
   * get a light tarmac wash and their paint so they still read as drivable.
   */
  private drawPhotoGround(ctx: CanvasRenderingContext2D, view: AABB, scale: number): void {
    const world = this.world;
    const img = this.imagery!;
    const w = view.maxX - view.minX,
      h = view.maxY - view.minY;
    ctx.fillStyle = '#4a4b44';
    ctx.fillRect(view.minX, view.minY, w, h);
    img.draw(ctx, view, scale);
    if (scale > 0.45) {
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = Math.min(0.62, (scale - 0.45) * 0.6);
      ctx.fillStyle = this.tex.pattern('grain');
      ctx.fillRect(view.minX, view.minY, w, h);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    const margin = 8 * M;
    const roads = world.roadGrid.query(view.minX - margin, view.minY - margin, view.maxX + margin, view.maxY + margin, (this.tmpRoads.length = 0, this.tmpRoads));
    roads.sort((a, b) => this.roads[a.id]!.order - this.roads[b.id]!.order);
    this.drawnRoads = roads.length;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // crisp kerbs and tarmac on real streets (this also hides the cars frozen in the photo);
    // yards, car parks and tracks keep their photographed surface under a light wash
    ctx.strokeStyle = 'rgba(206,200,186,0.6)';
    for (const r of roads) {
      if (!r.drivable || r.rank < 4 || r.construction || r.unpaved) continue;
      ctx.lineWidth = r.width + 0.55 * M;
      ctx.stroke(this.roads[r.id]!.path);
    }
    for (const r of roads) {
      if (!r.drivable) continue;
      // dirt tracks stay exactly as photographed
      if (r.unpaved) continue;
      ctx.globalAlpha = r.construction || r.cls === 'track' ? 0.14 : r.rank >= 4 ? 0.8 : 0.3;
      ctx.strokeStyle = this.surface(r);
      ctx.lineWidth = r.width;
      ctx.stroke(this.roads[r.id]!.path);
    }
    ctx.globalAlpha = 1;
    this.paint(ctx, roads, view, false);
    this.paint(ctx, roads, view, true);
    this.drawStreetLabels(ctx, view);
  }

  /** Street names lettered on the carriageway. */
  drawStreetLabels(ctx: CanvasRenderingContext2D, view: AABB): void {
    const pad = 40 * M;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const l of this.world.streetLabels) {
      if (l.x < view.minX - pad || l.x > view.maxX + pad || l.y < view.minY - pad || l.y > view.maxY + pad) continue;
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.rotate(l.angle);
      ctx.font = `800 ${l.size}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`;
      const text = l.text.toUpperCase();
      ctx.strokeStyle = 'rgba(12,12,18,0.5)';
      ctx.lineWidth = l.size * 0.16;
      ctx.strokeText(text, 0, 0);
      ctx.fillStyle = 'rgba(255,250,232,0.78)';
      ctx.fillText(text, 0, 0);
      ctx.restore();
    }
  }

  private surface(r: Road): CanvasPattern | string {
    if (r.construction || r.unpaved) return this.tex.pattern('dirt');
    if (r.cls === 'track') return '#7c6f58';
    if (r.cls === 'trunk' || r.cls === 'primary') return this.tex.pattern('asphaltDark');
    if (r.cls === 'service') return this.tex.pattern('asphaltLight');
    return this.tex.pattern('asphalt');
  }

  /** Lane paint, weathering, crosswalks and stop lines. */
  private paint(ctx: CanvasRenderingContext2D, roads: Road[], view: AABB, bridges: boolean): void {
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    ctx.fillStyle = 'rgba(0,0,0,0.13)';
    for (const r of roads) {
      const g = this.roads[r.id]!;
      if (r.bridge === bridges && g.patches) ctx.fill(g.patches);
    }
    ctx.fillStyle = 'rgba(16,16,20,0.55)';
    ctx.strokeStyle = 'rgba(120,120,128,0.5)';
    ctx.lineWidth = 1;
    for (const r of roads) {
      const g = this.roads[r.id]!;
      if (r.bridge !== bridges || !g.manholes) continue;
      ctx.fill(g.manholes);
      ctx.stroke(g.manholes);
    }
    ctx.strokeStyle = MARK;
    ctx.lineWidth = 0.16 * M;
    for (const r of roads) {
      const g = this.roads[r.id]!;
      if (r.bridge === bridges && g.solid) ctx.stroke(g.solid);
    }
    ctx.setLineDash([3 * M, 5 * M]);
    for (const r of roads) {
      const g = this.roads[r.id]!;
      if (r.bridge !== bridges || !g.dashed) continue;
      ctx.globalAlpha = r.rank >= 6 ? 1 : 0.6;
      ctx.stroke(g.dashed);
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 0.13 * M;
    for (const r of roads) {
      const g = this.roads[r.id]!;
      if (r.bridge === bridges && g.edge) ctx.stroke(g.edge);
    }
    ctx.globalAlpha = 1;
    if (bridges) return;
    const pad = 12 * M;
    ctx.fillStyle = 'rgba(240,236,224,0.86)';
    for (const [c, path] of this.crosswalkPaths) {
      if (c.x < view.minX - pad || c.x > view.maxX + pad || c.y < view.minY - pad || c.y > view.maxY + pad) continue;
      ctx.fill(path);
    }
    for (const [s, path] of this.stopLinePaths) {
      if (s.x < view.minX - pad || s.x > view.maxX + pad || s.y < view.minY - pad || s.y > view.maxY + pad) continue;
      ctx.fill(path);
    }
  }

  // ----------------------------------------------------------------- shadows
  /** One union path for every building shadow, so overlapping shadows never double up. */
  drawShadows(ctx: CanvasRenderingContext2D, view: AABB, preset: TimePreset): void {
    const world = this.world;
    const [sx, sy] = preset.shadowDir;
    const len = preset.shadowLen;
    const pad = 90 * len;
    const list = world.buildingGrid.query(view.minX - pad, view.minY - pad, view.maxX + pad, view.maxY + pad, (this.tmpBuildings.length = 0, this.tmpBuildings));
    const img = this.imagery;
    if (img && (img.grid.leanX !== 0 || img.grid.leanY !== 0)) {
      // aerial photos show tall buildings leaning: shade the strip where the photographed
      // rooftop spills past the footprint, so it reads as shadow instead of a second roof
      this.sweep(ctx, list, img.grid.leanX, img.grid.leanY, 200);
      ctx.fillStyle = 'rgba(14,16,24,0.62)';
      ctx.fill();
    }
    this.sweep(ctx, list, sx * len, sy * len, 70);
    // photographed shadows are already on the ground under the daytime ones
    ctx.globalAlpha = img && preset.lights === 0 ? 0.45 : 1;
    ctx.fillStyle = preset.shadowColor;
    ctx.fill();
    ctx.globalAlpha = 1;

    // trees and lamp posts
    const blob = this.tex.shadowBlob();
    const trees = world.treeGrid.query(view.minX - pad, view.minY - pad, view.maxX + pad, view.maxY + pad, (this.tmpTrees.length = 0, this.tmpTrees));
    ctx.globalAlpha = preset.id === 'night' ? 0.3 : 0.5;
    for (const t of trees) {
      const d = t.height * len * 0.55;
      const r = t.r * 1.15;
      ctx.drawImage(blob, t.x + sx * d - r, t.y + sy * d - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
  }

  /**
   * Trace (without filling) the area swept by every footprint when it slides
   * (perM × height). All quads are wound the same way, so one fill unions them.
   */
  private sweep(ctx: CanvasRenderingContext2D, list: Building[], perMX: number, perMY: number, maxHeight: number): void {
    ctx.beginPath();
    for (const b of list) {
      const h = Math.min(b.height, maxHeight);
      const dx = perMX * h,
        dy = perMY * h;
      const pts = b.pts,
        n = pts.length;
      if (b.canopy) {
        // a canopy floats: its shadow is just the shifted outline
        ctx.moveTo(pts[0]!.x + dx, pts[0]!.y + dy);
        for (let i = 1; i < n; i++) ctx.lineTo(pts[i]!.x + dx, pts[i]!.y + dy);
        ctx.closePath();
        continue;
      }
      ctx.moveTo(pts[0]!.x + dx, pts[0]!.y + dy);
      for (let i = 1; i < n; i++) ctx.lineTo(pts[i]!.x + dx, pts[i]!.y + dy);
      ctx.closePath();
      for (let i = 0; i < n; i++) {
        const a = pts[i]!,
          c = pts[(i + 1) % n]!;
        // keep every quad clockwise so the non-zero fill rule unions them
        const cross = (c.x - a.x) * dy - (c.y - a.y) * dx;
        if (cross > 0) {
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(c.x, c.y);
          ctx.lineTo(c.x + dx, c.y + dy);
          ctx.lineTo(a.x + dx, a.y + dy);
        } else {
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(a.x + dx, a.y + dy);
          ctx.lineTo(c.x + dx, c.y + dy);
          ctx.lineTo(c.x, c.y);
        }
        ctx.closePath();
      }
    }
  }

  // --------------------------------------------------------- trees and lamps
  drawTrees(ctx: CanvasRenderingContext2D, view: AABB, camX: number, camY: number, focusX: number, focusY: number): void {
    const pad = 5 * M;
    const trees = this.world.treeGrid.query(view.minX - pad, view.minY - pad, view.maxX + pad, view.maxY + pad, (this.tmpTrees.length = 0, this.tmpTrees));
    for (const t of trees) {
      const s = heightFactor(t.height);
      const x = t.x + (t.x - camX) * s,
        y = t.y + (t.y - camY) * s;
      // trunk
      ctx.fillStyle = '#4a3a2a';
      ctx.beginPath();
      ctx.arc(t.x, t.y, 0.26 * M, 0, TAU);
      ctx.fill();
      // fade the canopy when the player is underneath
      const under = dist(focusX, focusY, x, y) < t.r * 1.1;
      ctx.globalAlpha = under ? 0.45 : 1;
      ctx.drawImage(this.tex.tree(t.variant), x - t.r * 1.25, y - t.r * 1.25, t.r * 2.5, t.r * 2.5);
    }
    ctx.globalAlpha = 1;
  }

  drawLamps(ctx: CanvasRenderingContext2D, view: AABB, camX: number, camY: number, lit: boolean): void {
    const pad = 4 * M;
    const lamps = this.world.lampGrid.query(view.minX - pad, view.minY - pad, view.maxX + pad, view.maxY + pad, (this.tmpLamps.length = 0, this.tmpLamps));
    const s = heightFactor(8.5);
    ctx.lineCap = 'round';
    for (const l of lamps) {
      const hx = l.hx + (l.hx - camX) * s,
        hy = l.hy + (l.hy - camY) * s;
      ctx.strokeStyle = '#3a3d44';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(l.x, l.y);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.fillStyle = '#2b2d33';
      ctx.beginPath();
      ctx.arc(l.x, l.y, 2.4, 0, TAU);
      ctx.fill();
      ctx.fillStyle = lit ? '#fff3c4' : '#c9ccd2';
      ctx.beginPath();
      ctx.arc(hx, hy, 3, 0, TAU);
      ctx.fill();
    }
  }

  /** Visible lamp heads (for the lighting pass). */
  visibleLamps(view: AABB, out: Lamp[]): Lamp[] {
    out.length = 0;
    return this.world.lampGrid.query(view.minX - 12 * M, view.minY - 12 * M, view.maxX + 12 * M, view.maxY + 12 * M, out);
  }

  // --------------------------------------------------------------- buildings
  /**
   * 2.5D extrusion: the roof is the footprint scaled away from the camera centre
   * by (1 + heightFactor). Buildings are painted far → near and, inside each one,
   * camera-facing walls far → near, then the roof on top.
   */
  drawBuildings(ctx: CanvasRenderingContext2D, view: AABB, camX: number, camY: number, presetIndex: number, focusX: number, focusY: number): void {
    const preset = TIME_PRESETS[presetIndex]!;
    const padX = (view.maxX - view.minX) * 0.32,
      padY = (view.maxY - view.minY) * 0.32;
    const list = this.world.buildingGrid.query(view.minX - padX, view.minY - padY, view.maxX + padX, view.maxY + padY, (this.tmpBuildings.length = 0, this.tmpBuildings));
    const key = (b: Building): number => {
      const dx = Math.max(b.bbox.minX - camX, 0, camX - b.bbox.maxX),
        dy = Math.max(b.bbox.minY - camY, 0, camY - b.bbox.maxY);
      return dx * dx + dy * dy;
    };
    list.sort((a, b) => key(b) - key(a) || b.id - a.id);
    this.litWindows = [new Path2D(), new Path2D(), new Path2D(), new Path2D(), new Path2D(), new Path2D()];
    this.drawn.length = 0;
    const litFrac = preset.lights > 0 ? preset.windowsLit : 0;

    for (const b of list) {
      const g = this.buildings[b.id]!;
      const s = 1 + g.hf;
      // roof bbox on screen: skip when it cannot reach the view
      const rMinX = camX + (b.bbox.minX - camX) * s,
        rMaxX = camX + (b.bbox.maxX - camX) * s,
        rMinY = camY + (b.bbox.minY - camY) * s,
        rMaxY = camY + (b.bbox.maxY - camY) * s;
      if (Math.min(b.bbox.minX, rMinX) > view.maxX || Math.max(b.bbox.maxX, rMaxX) < view.minX) continue;
      if (Math.min(b.bbox.minY, rMinY) > view.maxY || Math.max(b.bbox.maxY, rMaxY) < view.minY) continue;

      this.drawn.push(b);
      if (!b.canopy) this.drawWalls(ctx, b, g, camX, camY, presetIndex, litFrac);
      this.drawRoof(ctx, b, g, camX, camY, s, preset, focusX, focusY);
    }
    this.drawnBuildings = this.drawn.length;
  }

  /**
   * Night lighting helper: street-level lights (headlights, lamp pools) must not
   * spill onto rooftops, so roofs are reset to the ambient colour in the light layer.
   */
  maskRoofs(l: CanvasRenderingContext2D, camX: number, camY: number, color: string): void {
    l.fillStyle = color;
    for (const b of this.drawn) {
      if (b.canopy) continue;
      const g = this.buildings[b.id]!;
      if (g.hf < 0.03) continue;
      const s = 1 + g.hf;
      l.save();
      l.transform(s, 0, 0, s, camX * (1 - s), camY * (1 - s));
      l.fill(g.path);
      l.restore();
    }
  }

  private drawWalls(ctx: CanvasRenderingContext2D, b: Building, g: BuildingGfx, camX: number, camY: number, presetIndex: number, litFrac: number): void {
    const pts = b.pts,
      n = pts.length;
    const hf = g.hf;
    if (this.edgeBuf.length < n * 9) this.edgeBuf = new Float64Array(n * 9 * 2);
    const buf = this.edgeBuf;
    const order = this.edgeOrder;
    order.length = 0;
    let tallest = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[i]!,
        c = pts[(i + 1) % n]!;
      // only walls whose outside faces the camera centre are visible
      const facing = (camX - a.x) * g.normals[i * 2]! + (camY - a.y) * g.normals[i * 2 + 1]!;
      if (facing <= 0) continue;
      const ax2 = a.x + (a.x - camX) * hf,
        ay2 = a.y + (a.y - camY) * hf,
        cx2 = c.x + (c.x - camX) * hf,
        cy2 = c.y + (c.y - camY) * hf;
      const h = (Math.hypot(ax2 - a.x, ay2 - a.y) + Math.hypot(cx2 - c.x, cy2 - c.y)) / 2;
      if (h < 1.2) continue;
      const o = i * 9;
      buf[o] = a.x;
      buf[o + 1] = a.y;
      buf[o + 2] = c.x;
      buf[o + 3] = c.y;
      buf[o + 4] = ax2;
      buf[o + 5] = ay2;
      buf[o + 6] = cx2;
      buf[o + 7] = cy2;
      const mx = (a.x + c.x) / 2 - camX,
        my = (a.y + c.y) / 2 - camY;
      buf[o + 8] = mx * mx + my * my;
      order.push(i);
      if (h > tallest) tallest = h;
    }
    if (order.length === 0) return;
    order.sort((p, q) => buf[q * 9 + 8]! - buf[p * 9 + 8]!);
    const colors = this.wallColorsFor(b, g, presetIndex);
    for (const i of order) {
      const o = i * 9;
      ctx.fillStyle = colors[i]!;
      ctx.beginPath();
      ctx.moveTo(buf[o]!, buf[o + 1]!);
      ctx.lineTo(buf[o + 2]!, buf[o + 3]!);
      ctx.lineTo(buf[o + 6]!, buf[o + 7]!);
      ctx.lineTo(buf[o + 4]!, buf[o + 5]!);
      ctx.closePath();
      ctx.fill();
    }
    // windows: glass bands per storey, cut into panes by wall-coloured piers.
    // Both sets of lines are interpolated between the footprint and the roof edge,
    // so the grid stays aligned in perspective.
    if (b.kind === 'utility') return this.eaves(ctx, order, buf);
    const levels = Math.min(b.levels, 14);
    const style = WINDOW_STYLE[b.kind] ?? WINDOW_STYLE.generic!;
    const pitch = style.pitch * M;
    ctx.lineCap = 'butt';
    for (const i of order) {
      const o = i * 9;
      const ax = buf[o]!, ay = buf[o + 1]!, cx = buf[o + 2]!, cy = buf[o + 3]!;
      const ax2 = buf[o + 4]!, ay2 = buf[o + 5]!, cx2 = buf[o + 6]!, cy2 = buf[o + 7]!;
      const len = Math.hypot(cx - ax, cy - ay);
      const per = (Math.hypot(ax2 - ax, ay2 - ay) + Math.hypot(cx2 - cx, cy2 - cy)) / 2 / levels;
      if (len < 3.2 * M || per < 2.4) continue;
      const m = Math.min(0.4, (0.7 * M) / len); // blank wall at each corner
      const nW = Math.max(1, Math.round((len * (1 - 2 * m)) / pitch));
      // glass bands
      ctx.beginPath();
      for (let k = 0; k < levels; k++) {
        const t = (k + 0.5) / levels;
        const lx = lerp(ax, ax2, t), ly = lerp(ay, ay2, t), rx = lerp(cx, cx2, t), ry = lerp(cy, cy2, t);
        ctx.moveTo(lerp(lx, rx, m), lerp(ly, ry, m));
        ctx.lineTo(lerp(lx, rx, 1 - m), lerp(ly, ry, 1 - m));
      }
      ctx.strokeStyle = g.glass;
      const thick = clamp(per * style.band, 1, 9);
      ctx.lineWidth = thick;
      ctx.stroke();
      // piers between panes (skip when they would be sub-pixel noise)
      const pierW = (len * (1 - 2 * m) / nW) * style.pier;
      if (nW > 1 && pierW > 1.2 && nW <= 80) {
        ctx.beginPath();
        for (let j = 1; j < nW; j++) {
          const u = m + ((1 - 2 * m) * j) / nW;
          const bx = lerp(ax, cx, u), by = lerp(ay, cy, u), tx = lerp(ax2, cx2, u), ty = lerp(ay2, cy2, u);
          ctx.moveTo(bx, by);
          ctx.lineTo(tx, ty);
        }
        ctx.strokeStyle = colors[i]!;
        ctx.lineWidth = pierW;
        ctx.stroke();
      }
      // lit panes for dusk / night (painted later, above the darkness layer)
      if (litFrac > 0 && per > 3) {
        const bucket = thick > 3.4 ? 3 : 0;
        for (let k = 0; k < levels; k++) {
          const t = (k + 0.5) / levels;
          const lx = lerp(ax, ax2, t), ly = lerp(ay, ay2, t), rx = lerp(cx, cx2, t), ry = lerp(cy, cy2, t);
          for (let j = 0; j < nW; j++) {
            const h = hash32(b.seed + i * 7919 + k * 131 + j * 17);
            if ((h % 1000) / 1000 >= litFrac) continue;
            const u0 = m + ((1 - 2 * m) * (j + style.pier * 0.5)) / nW,
              u1 = m + ((1 - 2 * m) * (j + 1 - style.pier * 0.5)) / nW;
            const lp = this.litWindows[bucket + ((h >>> 10) % 3)]!;
            lp.moveTo(lerp(lx, rx, u0), lerp(ly, ry, u0));
            lp.lineTo(lerp(lx, rx, u1), lerp(ly, ry, u1));
          }
        }
      }
    }
    this.eaves(ctx, order, buf);
  }

  /** Crisp ground line where each visible wall meets the street. */
  private eaves(ctx: CanvasRenderingContext2D, order: number[], buf: Float64Array): void {
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const i of order) {
      const o = i * 9;
      ctx.moveTo(buf[o]!, buf[o + 1]!);
      ctx.lineTo(buf[o + 2]!, buf[o + 3]!);
    }
    ctx.stroke();
  }

  private drawRoof(
    ctx: CanvasRenderingContext2D, b: Building, g: BuildingGfx, camX: number, camY: number, s: number,
    preset: TimePreset, focusX: number, focusY: number,
  ): void {
    ctx.save();
    ctx.transform(s, 0, 0, s, camX * (1 - s), camY * (1 - s));
    if (b.canopy) {
      // open shelter: see-through when the player walks under it
      const under = pointInPolygon(focusX, focusY, b.pts);
      ctx.globalAlpha = under ? 0.35 : 0.92;
      ctx.fillStyle = g.roof;
      ctx.fill(g.path);
      ctx.save();
      ctx.clip(g.path);
      ctx.strokeStyle = CANOPY_FASCIA[b.seed % CANOPY_FASCIA.length]!;
      ctx.lineWidth = 2.2 * M;
      ctx.stroke(g.path);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 0.5 * M;
      ctx.stroke(g.path);
      ctx.restore();
      ctx.strokeStyle = 'rgba(20,16,30,0.6)';
      ctx.lineWidth = 1.4;
      ctx.stroke(g.path);
      ctx.restore();
      return;
    }
    ctx.fillStyle = g.roof;
    ctx.fill(g.path);
    ctx.save();
    ctx.clip(g.path);
    const img = this.imagery;
    if (img) {
      // the real rooftop: the photo, slid back by how far this building leans in it
      const rv = this.roofView;
      rv.minX = b.bbox.minX;
      rv.minY = b.bbox.minY;
      rv.maxX = b.bbox.maxX;
      rv.maxY = b.bbox.maxY;
      img.draw(ctx, rv, this.scale * s, -img.grid.leanX * b.height, -img.grid.leanY * b.height);
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 0.7 * M;
      ctx.stroke(g.path);
    } else {
      ctx.fillStyle = this.tex.pattern(g.tex, g.axis);
      ctx.fill(g.path);
    }
    if (img) {
      // nothing procedural on a photographed roof
    } else if (g.pitched) {
      // two slopes: darken the half facing away from the sun, then draw the ridge
      const c = Math.cos(g.axis),
        sn = Math.sin(g.axis);
      const side = -sn * -preset.shadowDir[0] + c * -preset.shadowDir[1] > 0 ? -1 : 1;
      const far = 4000;
      ctx.fillStyle = 'rgba(0,0,0,0.24)';
      ctx.beginPath();
      ctx.moveTo(b.center.x - c * far, b.center.y - sn * far);
      ctx.lineTo(b.center.x + c * far, b.center.y + sn * far);
      ctx.lineTo(b.center.x + c * far - sn * far * side, b.center.y + sn * far + c * far * side);
      ctx.lineTo(b.center.x - c * far - sn * far * side, b.center.y - sn * far + c * far * side);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,235,210,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(b.center.x - c * far, b.center.y - sn * far);
      ctx.lineTo(b.center.x + c * far, b.center.y + sn * far);
      ctx.stroke();
    } else {
      // parapet: light rim just inside the roof edge, darker gutter inside that
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 0.95 * M;
      ctx.stroke(g.path);
      ctx.strokeStyle = g.rim;
      ctx.lineWidth = 0.6 * M;
      ctx.stroke(g.path);
    }
    if (!img) for (const d of g.details) this.drawDetail(ctx, d, preset);
    if (g.label) {
      ctx.translate(b.center.x, b.center.y);
      let a = g.axis;
      if (a > Math.PI / 2) a -= Math.PI;
      if (a < -Math.PI / 2) a += Math.PI;
      ctx.rotate(a);
      ctx.font = `800 ${g.labelSize}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (img) {
        // photos are busy: letter the name on a dark plate so it stays readable
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(10,10,16,0.62)';
        ctx.lineWidth = g.labelSize * 0.22;
        ctx.strokeText(g.label, 0, 0);
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.fillText(g.label, 2, 3);
        ctx.fillStyle = 'rgba(255,255,255,0.62)';
      }
      ctx.fillText(g.label, 0, 0);
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(12,10,18,0.55)';
    ctx.lineWidth = 1.3;
    ctx.lineJoin = 'round';
    ctx.stroke(g.path);
    ctx.restore();
  }

  private drawDetail(ctx: CanvasRenderingContext2D, d: RoofDetail, preset: TimePreset): void {
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.rot);
    const w = d.w,
      h = d.h;
    const sh = (): void => {
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(-w / 2 + 3, -h / 2 + 3, w, h);
    };
    switch (d.kind) {
      case 'hvac':
        sh();
        ctx.fillStyle = '#c3c7cc';
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.strokeStyle = '#7d8288';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(-w / 2, -h / 2, w, h);
        ctx.fillStyle = '#4c5158';
        ctx.beginPath();
        ctx.arc(0, 0, Math.min(w, h) * 0.32, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#9aa0a8';
        ctx.beginPath();
        ctx.moveTo(-Math.min(w, h) * 0.3, 0);
        ctx.lineTo(Math.min(w, h) * 0.3, 0);
        ctx.moveTo(0, -Math.min(w, h) * 0.3);
        ctx.lineTo(0, Math.min(w, h) * 0.3);
        ctx.stroke();
        break;
      case 'skylight':
        ctx.fillStyle = '#e4e6e8';
        ctx.fillRect(-w / 2 - 1.5, -h / 2 - 1.5, w + 3, h + 3);
        ctx.fillStyle = preset.lights > 0 ? '#ffe7a6' : '#8fbdd4';
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, -h / 2);
        ctx.lineTo(0, h / 2);
        ctx.stroke();
        break;
      case 'vent':
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.arc(2, 2, w / 2, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#9da2a8';
        ctx.beginPath();
        ctx.arc(0, 0, w / 2, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#33363b';
        ctx.beginPath();
        ctx.arc(0, 0, w * 0.26, 0, TAU);
        ctx.fill();
        break;
      case 'stair':
        sh();
        ctx.fillStyle = '#8f8b84';
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.fillRect(-w / 2, -h / 2, w, h * 0.3);
        ctx.fillStyle = '#3b3d42';
        ctx.fillRect(w / 2 - 5, -h * 0.2, 4, h * 0.4);
        break;
      case 'tank':
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.arc(3, 3, w / 2, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#7d8a94';
        ctx.beginPath();
        ctx.arc(0, 0, w / 2, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#aab4bc';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, w * 0.3, 0, TAU);
        ctx.stroke();
        break;
      case 'solar':
        ctx.fillStyle = '#1d2b4a';
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.strokeStyle = 'rgba(140,170,230,0.6)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        for (let i = 1; i < 4; i++) {
          ctx.moveTo(-w / 2 + (w * i) / 4, -h / 2);
          ctx.lineTo(-w / 2 + (w * i) / 4, h / 2);
        }
        ctx.moveTo(-w / 2, 0);
        ctx.lineTo(w / 2, 0);
        ctx.stroke();
        break;
      case 'helipad':
        ctx.fillStyle = 'rgba(40,44,50,0.85)';
        ctx.beginPath();
        ctx.arc(0, 0, w / 2, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#f2c21a';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, w / 2 - 3, 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = '#f4f4f0';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-w * 0.16, -w * 0.2);
        ctx.lineTo(-w * 0.16, w * 0.2);
        ctx.moveTo(w * 0.16, -w * 0.2);
        ctx.lineTo(w * 0.16, w * 0.2);
        ctx.moveTo(-w * 0.16, 0);
        ctx.lineTo(w * 0.16, 0);
        ctx.stroke();
        break;
    }
    ctx.restore();
  }

  /** Warm glowing windows, painted after the darkness layer so they stay bright. */
  drawLitWindows(ctx: CanvasRenderingContext2D): void {
    if (this.litWindows.length < 6) return;
    ctx.lineCap = 'butt';
    const colors = ['rgba(255,208,120,0.95)', 'rgba(255,236,186,0.92)', 'rgba(150,210,255,0.85)'];
    for (let i = 0; i < 6; i++) {
      ctx.strokeStyle = colors[i % 3]!;
      ctx.lineWidth = i < 3 ? 2.3 : 4.2;
      ctx.stroke(this.litWindows[i]!);
    }
  }

  // ---------------------------------------------------------------- tactical
  /**
   * Blueprint-style vector map used by the minimap and the full-screen map.
   * The caller sets up the world→screen transform; `scale` is px per world px.
   */
  drawTactical(ctx: CanvasRenderingContext2D, view: AABB, scale: number, detailed: boolean): void {
    const world = this.world;
    if (this.imagery) return this.drawPhotoMap(ctx, view, scale, detailed);
    const areas = world.areaGrid.query(view.minX, view.minY, view.maxX, view.maxY, (this.tmpAreas.length = 0, this.tmpAreas));
    areas.sort((a, b) => a.id - b.id);
    for (const a of areas) {
      const fill = a.kind === 'grass' || a.kind === 'park' || a.kind === 'scrub' || a.kind === 'pitch' ? '#12331f'
        : a.kind === 'parking' ? '#19213a' : a.kind === 'construction' ? '#2a2418' : a.kind === 'water' ? '#143a55' : '';
      if (!fill) continue;
      ctx.fillStyle = fill;
      ctx.fill(this.areas[a.id]!.path);
    }
    const roads = world.roadGrid.query(view.minX, view.minY, view.maxX, view.maxY, (this.tmpRoads.length = 0, this.tmpRoads));
    roads.sort((a, b) => this.roads[a.id]!.order - this.roads[b.id]!.order);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const colors: Record<string, string> = {
      trunk: '#ffb347', primary: '#ffd27a', secondary: '#b9c8ea', tertiary: '#8b9cc4', residential: '#5c6b90',
      link: '#b98a45', service: '#2e3a58', track: '#2e3a58', foot: '#1f2a44',
    };
    for (const r of roads) {
      if (r.foot && (!detailed || scale < 0.09)) continue;
      if ((r.cls === 'service' || r.cls === 'track') && scale < 0.045) continue;
      ctx.strokeStyle = colors[r.cls] ?? '#5c6b90';
      ctx.lineWidth = Math.max(r.foot ? r.width * 0.6 : r.width, (r.rank >= 7 ? 2.6 : r.rank >= 5 ? 1.6 : 1) / scale);
      ctx.stroke(this.roads[r.id]!.path);
    }
    const buildings = world.buildingGrid.query(view.minX, view.minY, view.maxX, view.maxY, (this.tmpBuildings.length = 0, this.tmpBuildings));
    ctx.fillStyle = '#232d4d';
    ctx.strokeStyle = '#4558a0';
    ctx.lineWidth = 1 / scale;
    for (const b of buildings) {
      if (b.canopy) continue;
      const g = this.buildings[b.id]!;
      ctx.fill(g.path);
      if (detailed) ctx.stroke(g.path);
    }
  }
  /** Satellite-style map: the aerial photos with the street network traced over them. */
  private drawPhotoMap(ctx: CanvasRenderingContext2D, view: AABB, scale: number, detailed: boolean): void {
    const world = this.world;
    this.imagery!.draw(ctx, view, scale);
    // calm the photo down a little so routes and markers stand out
    ctx.fillStyle = 'rgba(6,9,20,0.3)';
    ctx.fillRect(view.minX, view.minY, view.maxX - view.minX, view.maxY - view.minY);
    const roads = world.roadGrid.query(view.minX, view.minY, view.maxX, view.maxY, (this.tmpRoads.length = 0, this.tmpRoads));
    roads.sort((a, b) => this.roads[a.id]!.order - this.roads[b.id]!.order);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const colors: Record<string, string> = {
      trunk: 'rgba(255,190,90,0.85)', primary: 'rgba(255,214,130,0.8)', secondary: 'rgba(255,255,255,0.72)',
      tertiary: 'rgba(255,255,255,0.62)', residential: 'rgba(255,255,255,0.5)', link: 'rgba(255,200,120,0.6)',
      service: 'rgba(255,255,255,0.22)', track: 'rgba(255,255,255,0.2)',
    };
    for (const r of roads) {
      if (r.foot || !r.drivable) continue;
      if ((r.cls === 'service' || r.cls === 'track') && (!detailed || scale < 0.09)) continue;
      ctx.strokeStyle = colors[r.cls] ?? 'rgba(255,255,255,0.5)';
      // a thin trace down the middle of the photographed street, never hiding it
      ctx.lineWidth = Math.max(r.width * (r.rank >= 6 ? 0.34 : 0.22), (r.rank >= 7 ? 2.4 : r.rank >= 5 ? 1.5 : 1) / scale);
      ctx.stroke(this.roads[r.id]!.path);
    }
    if (!detailed || scale < 0.12) return;
    const buildings = world.buildingGrid.query(view.minX, view.minY, view.maxX, view.maxY, (this.tmpBuildings.length = 0, this.tmpBuildings));
    ctx.strokeStyle = 'rgba(120,220,255,0.5)';
    ctx.lineWidth = 1.2 / scale;
    for (const b of buildings) if (!b.canopy) ctx.stroke(this.buildings[b.id]!.path);
  }
}
