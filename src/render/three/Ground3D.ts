import * as THREE from 'three';
import { M } from '../../core/math';
import type { AABB, Vec2 } from '../../core/math';
import type { AreaKind } from '../../world/OsmParser';
import type { Crosswalk, StopLine, WorldMap } from '../../world/WorldMap';
import type { ImageryLayer } from '../ImageryLayer';
import { roadPaint } from '../roadPaint';
import { asphaltTexture, earthTexture, textTexture } from './textures';
import { FlatMesh, S, flatMaterial, makeCanvas } from './util';

interface Chunk {
  rect: AABB;
  cx: number;
  cz: number;
  mat: THREE.MeshLambertMaterial;
  low: THREE.CanvasTexture;
  lowCv: HTMLCanvasElement;
  lowDone: boolean;
  high: THREE.CanvasTexture | null;
  highCv: HTMLCanvasElement | null;
  highDone: boolean;
}

const LOW = 256;
const HIGH = 1024;
/** Chunks closer than this (metres) to the camera target show full-resolution photos. */
const NEAR = 250;
const FAR = 400;

const AREA_COLORS: Record<AreaKind, string> = {
  grass: '#5f7d46', park: '#4f7a3f', scrub: '#6b7350', parking: '#74757a', residential: '#7d7b68', commercial: '#8c8981',
  industrial: '#86837c', military: '#7d7b68', construction: '#96825f', playground: '#c0703a', pitch: '#4f8a45',
  water: '#2f6f8f', plaza: '#9c978c',
};

/**
 * Everything flat: the aerial photos as ground (streamed in chunks, sharp near the
 * camera), tarmac ribbons with kerbs and lane paint on real streets, zebra
 * crossings, and street names lettered on the road.
 */
export class Ground3D {
  readonly group = new THREE.Group();
  private chunks: Chunk[] = [];
  private cursor = 0;
  private tick = 0;
  private labelMats: THREE.Material[] = [];

  constructor(
    private readonly world: WorldMap,
    private readonly imagery: ImageryLayer | null,
    private readonly anisotropy: number,
  ) {
    if (imagery) this.buildPhotoGround(imagery);
    else this.buildPlainGround();
    this.buildRoads();
    this.buildLabels();
  }

  // ------------------------------------------------------------------ ground
  private buildPhotoGround(imagery: ImageryLayer): void {
    // one chunk per tile of the middle level: ~220 m squares
    const grid = imagery.grid;
    const level = grid.level(17) ?? grid.levels[Math.max(0, grid.levels.length - 3)]!;
    for (let r = 0; r < level.rows; r++) {
      for (let c = 0; c < level.cols; c++) {
        const rect: AABB = { minX: level.colX[c]!, minY: level.rowY[r]!, maxX: level.colX[c + 1]!, maxY: level.rowY[r + 1]! };
        const lowCv = makeCanvas(LOW, LOW);
        const low = new THREE.CanvasTexture(lowCv);
        low.colorSpace = THREE.SRGBColorSpace;
        low.anisotropy = this.anisotropy;
        const mat = new THREE.MeshLambertMaterial({ map: low });
        const w = (rect.maxX - rect.minX) * S,
          h = (rect.maxY - rect.minY) * S;
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
        mesh.rotation.x = -Math.PI / 2;
        const cx = ((rect.minX + rect.maxX) / 2) * S,
          cz = ((rect.minY + rect.maxY) / 2) * S;
        mesh.position.set(cx, 0, cz);
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        this.group.add(mesh);
        const chunk: Chunk = { rect, cx, cz, mat, low, lowCv, lowDone: false, high: null, highCv: null, highDone: false };
        chunk.lowDone = this.paint(chunk, lowCv, LOW);
        low.needsUpdate = true;
        this.chunks.push(chunk);
      }
    }
  }

  /** Draw the photos for a chunk into its canvas; true once every tile it needs has arrived. */
  private paint(chunk: Chunk, cv: HTMLCanvasElement, size: number): boolean {
    const ctx = cv.getContext('2d')!;
    const r = chunk.rect;
    const sx = size / (r.maxX - r.minX),
      sy = size / (r.maxY - r.minY);
    ctx.setTransform(sx, 0, 0, sy, -r.minX * sx, -r.minY * sy);
    ctx.fillStyle = '#4a4b44';
    ctx.fillRect(r.minX, r.minY, r.maxX - r.minX, r.maxY - r.minY);
    this.imagery!.draw(ctx, r, sx);
    return this.imagery!.settled(r, sx);
  }

  private buildPlainGround(): void {
    const e = this.world.extent;
    const pad = 300 * M;
    const w = (e.maxX - e.minX + pad * 2) * S,
      h = (e.maxY - e.minY + pad * 2) * S;
    const tex = earthTexture('#716c5f', 11, this.anisotropy);
    tex.repeat.set(w / 12, h / 12);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tex }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(((e.minX + e.maxX) / 2) * S, 0, ((e.minY + e.maxY) / 2) * S);
    mesh.receiveShadow = true;
    this.group.add(mesh);

    // land use as flat coloured patches
    const byColor = new Map<string, FlatMesh>();
    for (const a of this.world.areas) {
      const color = AREA_COLORS[a.kind];
      let fm = byColor.get(color);
      if (!fm) byColor.set(color, (fm = new FlatMesh()));
      const contour = a.pts.map((p) => new THREE.Vector2(p.x, p.y));
      for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, [])) {
        const p = [a.pts[i!]!, a.pts[j!]!, a.pts[k!]!];
        for (const q of p) {
          fm.pos.push(q.x * S, 0.012, q.y * S);
          fm.uv.push(0, 0);
        }
      }
    }
    let layer = 0;
    for (const [color, fm] of byColor) {
      if (fm.empty) continue;
      const mesh2 = new THREE.Mesh(fm.geometry(), flatMaterial({ color }, 0));
      mesh2.receiveShadow = true;
      mesh2.renderOrder = ++layer * 0.001;
      this.group.add(mesh2);
    }
  }

  // ------------------------------------------------------------------- roads
  private buildRoads(): void {
    const world = this.world;
    const photo = this.imagery !== null;
    const kerb = new FlatMesh(),
      walk = new FlatMesh(),
      foot = new FlatMesh(),
      dirt = new FlatMesh(),
      paint = new FlatMesh();
    const tarmac = { dark: new FlatMesh(), mid: new FlatMesh(), light: new FlatMesh() };
    const uv = 1 / 9;
    for (const r of world.roads) {
      const half = r.width / 2;
      if (r.foot) {
        // footpaths are in the photos; only plain maps need them drawn
        if (!photo) foot.ribbon(r.pts, half, 0.02, uv, true);
        continue;
      }
      if (!r.drivable) continue;
      if (r.unpaved || r.construction) {
        if (!photo) dirt.ribbon(r.pts, half, 0.03, uv, true);
        continue;
      }
      // yards and car parks keep their photographed surface
      if (photo && r.rank < 4) continue;
      if (r.rank >= 4) {
        if (!photo && r.rank >= 5) walk.ribbon(r.pts, half + 2.7 * M, 0.02, uv, true);
        kerb.ribbon(r.pts, half + 0.3 * M, 0.035, 0, true);
      }
      const t = r.cls === 'trunk' || r.cls === 'primary' ? tarmac.dark : r.cls === 'service' ? tarmac.light : tarmac.mid;
      t.ribbon(r.pts, half, 0.05, uv, true);
      const p = roadPaint(world, r);
      for (const line of p.solid) paint.ribbon(line, 0.08 * M, 0.075);
      for (const line of p.dashed) paint.dashes(line, 0.08 * M, 3 * M, 8 * M, 0.075);
      for (const line of p.edge) paint.ribbon(line, 0.06 * M, 0.075);
    }
    for (const c of world.crosswalks) this.crosswalk(paint, c);
    for (const s of world.stopLines) this.stopLine(paint, s);

    const add = (fm: FlatMesh, mat: THREE.Material, order: number): void => {
      if (fm.empty) return;
      const mesh = new THREE.Mesh(fm.geometry(), mat);
      mesh.receiveShadow = true;
      mesh.renderOrder = order;
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
    };
    const a = this.anisotropy;
    add(walk, flatMaterial({ map: earthTexture('#a7a297', 5, a) }, 1), 1);
    add(foot, flatMaterial({ map: earthTexture('#9d988c', 6, a) }, 1), 1);
    add(dirt, flatMaterial({ map: earthTexture('#96825f', 7, a) }, 2), 2);
    add(kerb, flatMaterial({ color: '#c9c4b6' }, 2), 2);
    add(tarmac.light, flatMaterial({ map: asphaltTexture(96, 21, a) }, 3), 3);
    add(tarmac.mid, flatMaterial({ map: asphaltTexture(78, 22, a) }, 4), 4);
    add(tarmac.dark, flatMaterial({ map: asphaltTexture(62, 23, a) }, 5), 5);
    add(paint, flatMaterial({ color: '#e9e5d8' }, 6), 6);
  }

  private crosswalk(out: FlatMesh, c: Crosswalk): void {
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

  private stopLine(out: FlatMesh, s: StopLine): void {
    const cs = Math.cos(s.angle),
      sn = Math.sin(s.angle);
    const back = -3.4 * M,
      t = 0.45 * M;
    const corner = (dl: number, dw: number): Vec2 => ({ x: s.x + cs * dl - sn * dw, y: s.y + sn * dl + cs * dw });
    out.quad(corner(back, s.offset - s.width / 2), corner(back, s.offset + s.width / 2), corner(back - t, s.offset + s.width / 2), corner(back - t, s.offset - s.width / 2), 0.075);
  }

  /** Street names lying on the tarmac, readable from the camera side. */
  private buildLabels(): void {
    const cache = new Map<string, { tex: THREE.CanvasTexture; aspect: number }>();
    for (const l of this.world.streetLabels) {
      const text = l.text.toUpperCase();
      let t = cache.get(text);
      if (!t) cache.set(text, (t = textTexture(text, 'rgba(255,250,232,0.95)', 'rgba(12,12,18,0.55)', this.anisotropy)));
      const h = l.size * S * 1.75;
      const mat = new THREE.MeshLambertMaterial({
        map: t.tex, transparent: true, opacity: 0.86, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16,
      });
      this.labelMats.push(mat);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(h * t.aspect, h), mat);
      mesh.rotation.set(-Math.PI / 2, -l.angle, 0, 'YXZ');
      mesh.position.set(l.x * S, 0.09, l.y * S);
      mesh.renderOrder = 7;
      this.group.add(mesh);
    }
  }

  // ------------------------------------------------------------------ update
  /** Sharpen the photos around the camera target (metres) and let distant chunks go soft again. */
  update(tx: number, tz: number): void {
    if (!this.imagery || this.chunks.length === 0) return;
    this.tick++;
    // a little work per frame: at most one canvas repaint / texture upload
    for (let n = 0; n < this.chunks.length; n++) {
      const chunk = this.chunks[(this.cursor = (this.cursor + 1) % this.chunks.length)]!;
      const r = chunk.rect;
      const dx = Math.max(r.minX * S - tx, 0, tx - r.maxX * S),
        dz = Math.max(r.minY * S - tz, 0, tz - r.maxY * S);
      const d = Math.hypot(dx, dz);
      if (!chunk.lowDone) {
        chunk.lowDone = this.paint(chunk, chunk.lowCv, LOW);
        chunk.low.needsUpdate = true;
        return;
      }
      if (d < NEAR && !chunk.high) {
        chunk.highCv = makeCanvas(HIGH, HIGH);
        chunk.high = new THREE.CanvasTexture(chunk.highCv);
        chunk.high.colorSpace = THREE.SRGBColorSpace;
        chunk.high.anisotropy = this.anisotropy;
        chunk.highDone = this.paint(chunk, chunk.highCv, HIGH);
        chunk.high.needsUpdate = true;
        chunk.mat.map = chunk.high;
        return;
      }
      if (chunk.high && !chunk.highDone && d < FAR && this.tick % 6 === 0) {
        chunk.highDone = this.paint(chunk, chunk.highCv!, HIGH);
        chunk.high.needsUpdate = true;
        return;
      }
      if (chunk.high && d > FAR) {
        chunk.mat.map = chunk.low;
        chunk.high.dispose();
        chunk.high = null;
        chunk.highCv = null;
        chunk.highDone = false;
      }
    }
  }
}
