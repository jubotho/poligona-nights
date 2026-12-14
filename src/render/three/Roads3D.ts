import * as THREE from 'three';
import { M } from '../../core/math';
import type { AABB, Vec2 } from '../../core/math';
import type { Crosswalk, StopLine, WorldMap } from '../../world/WorldMap';
import { roadPaint } from '../roadPaint';
import { bucketByCell, CellStreamer, splitByCell } from './CellStreamer';
import { asphaltTexture, SURFACE_TILE_M, surfaceTexture, textTexture } from './textures';
import { FlatMesh, S, flatMaterial } from './util';

/** Surfaces drawn on the ground, bottom to top. */
const LAYERS = ['walk', 'foot', 'dirt', 'kerb', 'light', 'mid', 'dark', 'paint'] as const;
type Layer = (typeof LAYERS)[number];
/** Draw order of the layers (and their polygon offset): kerbs under tarmac under paint. */
const ORDER: Record<Layer, number> = { walk: 1, foot: 1, dirt: 2, kerb: 2, light: 3, mid: 4, dark: 5, paint: 6 };

/** One ribbon to draw in a cell: a piece of a road surface or of its paint. */
interface Strip {
  layer: Layer;
  pts: Vec2[];
  half: number;
  y: number;
  uv: number;
  caps: boolean;
  /** Dash length and period, for dashed lane lines. */
  dash?: [number, number];
}

interface Cell {
  strips: Strip[];
  crosswalks: Crosswalk[];
  stopLines: StopLine[];
}

/**
 * The streets in 3D: tarmac ribbons with kerbs and lane paint on real streets,
 * zebra crossings, stop lines and street names lettered on the road. The street
 * data is cut into cells once; meshes are built only for cells near the camera
 * (`CellStreamer`), so the size of the map does not decide the cost of a frame.
 */
export class Roads3D {
  readonly group = new THREE.Group();
  private cells = new Map<number, Cell>();
  private labels;
  private mats: Record<Layer, THREE.Material>;
  private labelTex = new Map<string, { mat: THREE.MeshLambertMaterial; aspect: number }>();
  private streamer: CellStreamer;

  constructor(
    private readonly world: WorldMap,
    photo: boolean,
    private readonly anisotropy: number,
  ) {
    const a = anisotropy;
    this.mats = {
      // the same pavement, paving and dirt the 2D view draws
      walk: flatMaterial({ map: surfaceTexture('sidewalk', a) }, ORDER.walk),
      foot: flatMaterial({ map: surfaceTexture('paving', a) }, ORDER.foot),
      dirt: flatMaterial({ map: surfaceTexture('dirt', a) }, ORDER.dirt),
      kerb: flatMaterial({ color: '#c9c4b6' }, ORDER.kerb),
      light: flatMaterial({ map: asphaltTexture(96, 21, a) }, ORDER.light),
      mid: flatMaterial({ map: asphaltTexture(78, 22, a) }, ORDER.mid),
      dark: flatMaterial({ map: asphaltTexture(62, 23, a) }, ORDER.dark),
      paint: flatMaterial({ color: '#e9e5d8' }, ORDER.paint),
    };
    this.cut(photo);
    this.labels = bucketByCell(world.streetLabels, (l) => l);
    this.streamer = new CellStreamer(this.group, (k) => this.buildCell(k));
  }

  private cell(k: number): Cell {
    let c = this.cells.get(k);
    if (!c) this.cells.set(k, (c = { strips: [], crosswalks: [], stopLines: [] }));
    return c;
  }

  /** Every road as ribbons, cut at cell borders. */
  private cut(photo: boolean): void {
    const add = (s: Omit<Strip, 'pts'>, pts: readonly Vec2[]): void => splitByCell(pts, (k, piece) => this.cell(k).strips.push({ ...s, pts: piece }));
    const uv = 1 / SURFACE_TILE_M;
    for (const r of this.world.roads) {
      const half = r.width / 2;
      if (r.foot) {
        // footpaths are in the photos; only plain maps need them drawn
        if (!photo) add({ layer: 'foot', half, y: 0.02, uv, caps: true }, r.pts);
        continue;
      }
      if (!r.drivable) continue;
      if (r.unpaved || r.construction) {
        if (!photo) add({ layer: 'dirt', half, y: 0.03, uv, caps: true }, r.pts);
        continue;
      }
      // yards and car parks keep their photographed surface
      if (photo && r.rank < 4) continue;
      if (r.rank >= 4) {
        if (!photo && r.rank >= 5) add({ layer: 'walk', half: half + 2.7 * M, y: 0.02, uv, caps: true }, r.pts);
        add({ layer: 'kerb', half: half + 0.3 * M, y: 0.035, uv: 0, caps: true }, r.pts);
      }
      const layer: Layer = r.cls === 'trunk' || r.cls === 'primary' ? 'dark' : r.cls === 'service' ? 'light' : 'mid';
      add({ layer, half, y: 0.05, uv, caps: true }, r.pts);
      const p = roadPaint(this.world, r);
      for (const line of p.solid) add({ layer: 'paint', half: 0.08 * M, y: 0.075, uv: 0, caps: false }, line);
      for (const line of p.dashed) add({ layer: 'paint', half: 0.08 * M, y: 0.075, uv: 0, caps: false, dash: [3 * M, 8 * M] }, line);
      for (const line of p.edge) add({ layer: 'paint', half: 0.06 * M, y: 0.075, uv: 0, caps: false }, line);
    }
    for (const [k, list] of bucketByCell(this.world.crosswalks, (c) => c)) this.cell(k).crosswalks.push(...list);
    for (const [k, list] of bucketByCell(this.world.stopLines, (s) => s)) this.cell(k).stopLines.push(...list);
  }

  private buildCell(k: number): THREE.Object3D | null {
    const c = this.cells.get(k);
    const labels = this.labels.get(k);
    if (!c && !labels) return null;
    const g = new THREE.Group();
    if (c) {
      const fm = new Map<Layer, FlatMesh>();
      const out = (l: Layer): FlatMesh => {
        let m = fm.get(l);
        if (!m) fm.set(l, (m = new FlatMesh()));
        return m;
      };
      for (const s of c.strips) {
        if (s.dash) out(s.layer).dashes(s.pts, s.half, s.dash[0], s.dash[1], s.y);
        else out(s.layer).ribbon(s.pts, s.half, s.y, s.uv, s.caps);
      }
      for (const cw of c.crosswalks) crosswalk(out('paint'), cw);
      for (const sl of c.stopLines) stopLine(out('paint'), sl);
      for (const l of LAYERS) {
        const m = fm.get(l);
        if (!m || m.empty) continue;
        const mesh = new THREE.Mesh(m.geometry(), this.mats[l]);
        mesh.receiveShadow = true;
        mesh.renderOrder = ORDER[l];
        mesh.matrixAutoUpdate = false;
        g.add(mesh);
      }
    }
    for (const l of labels ?? []) g.add(this.label(l.text, l.size, l.x, l.y, l.angle));
    return g;
  }

  /** A street name lying on the tarmac, readable from the camera side. */
  private label(text: string, size: number, x: number, y: number, angle: number): THREE.Mesh {
    const t = text.toUpperCase();
    let lt = this.labelTex.get(t);
    if (!lt) {
      const tex = textTexture(t, 'rgba(255,250,232,0.95)', 'rgba(12,12,18,0.55)', this.anisotropy);
      const mat = new THREE.MeshLambertMaterial({
        map: tex.tex, transparent: true, opacity: 0.86, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16,
      });
      this.labelTex.set(t, (lt = { mat, aspect: tex.aspect }));
    }
    const h = size * S * 1.75;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(h * lt.aspect, h), lt.mat);
    mesh.rotation.set(-Math.PI / 2, -angle, 0, 'YXZ');
    mesh.position.set(x * S, 0.09, y * S);
    mesh.renderOrder = 7;
    return mesh;
  }

  get loadedCells(): number {
    return this.streamer.count;
  }

  /** `view`: the ground the camera sees, in metres. */
  update(view: AABB): void {
    this.streamer.update(view);
  }
}

function crosswalk(out: FlatMesh, c: Crosswalk): void {
  const cs = Math.cos(c.angle),
    sn = Math.sin(c.angle);
  const stripe = 0.55 * M,
    pitch = 1.1 * M;
  const n = Math.max(2, Math.floor((c.width - 0.6 * M) / pitch));
  const start = (-(n - 1) * pitch) / 2;
  for (let i = 0; i < n; i++) {
    const lat = start + i * pitch;
    const corner = (dl: number, dw: number): Vec2 => ({ x: c.x + cs * dl - sn * (lat + dw), y: c.y + sn * dl + cs * (lat + dw) });
    out.quad(corner(-c.depth / 2, -stripe / 2), corner(c.depth / 2, -stripe / 2), corner(c.depth / 2, stripe / 2), corner(-c.depth / 2, stripe / 2), 0.075);
  }
}

function stopLine(out: FlatMesh, s: StopLine): void {
  const cs = Math.cos(s.angle),
    sn = Math.sin(s.angle);
  const back = -3.4 * M,
    t = 0.45 * M;
  const corner = (dl: number, dw: number): Vec2 => ({ x: s.x + cs * dl - sn * dw, y: s.y + sn * dl + cs * dw });
  out.quad(corner(back, s.offset - s.width / 2), corner(back, s.offset + s.width / 2), corner(back - t, s.offset + s.width / 2), corner(back - t, s.offset - s.width / 2), 0.075);
}
