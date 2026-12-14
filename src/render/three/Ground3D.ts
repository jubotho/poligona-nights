import * as THREE from 'three';
import { M } from '../../core/math';
import type { AABB } from '../../core/math';
import type { AreaKind } from '../../world/OsmParser';
import type { WorldMap } from '../../world/WorldMap';
import type { ImageryLayer } from '../ImageryLayer';
import { Roads3D } from './Roads3D';
import { earthTexture } from './textures';
import { FlatMesh, S, flatMaterial, makeCanvas } from './util';

interface Chunk {
  rect: AABB;
  cx: number;
  cz: number;
  /** Built only while the chunk is near the view. */
  mesh: THREE.Mesh | null;
  mat: THREE.MeshLambertMaterial | null;
  low: THREE.CanvasTexture | null;
  lowCv: HTMLCanvasElement | null;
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
/** Chunks within this many metres of the view exist at all; past UNLOAD they are freed. */
const LOAD = 180;
const UNLOAD = 380;

const AREA_COLORS: Record<AreaKind, string> = {
  grass: '#5f7d46', park: '#4f7a3f', scrub: '#6b7350', parking: '#74757a', residential: '#7d7b68', commercial: '#8c8981',
  industrial: '#86837c', military: '#7d7b68', construction: '#96825f', playground: '#c0703a', pitch: '#4f8a45',
  water: '#2f6f8f', plaza: '#9c978c',
};

/**
 * Everything flat: the aerial photos as ground, streamed in chunks (built only near
 * the view, sharp close to the camera), and the streets on top (`Roads3D`).
 */
export class Ground3D {
  readonly group = new THREE.Group();
  readonly roads: Roads3D;
  private chunks: Chunk[] = [];
  private cursor = 0;
  private tick = 0;

  constructor(
    private readonly world: WorldMap,
    private readonly imagery: ImageryLayer | null,
    private readonly anisotropy: number,
  ) {
    if (imagery) this.buildPhotoGround(imagery);
    else this.buildPlainGround();
    this.roads = new Roads3D(world, imagery !== null, anisotropy);
    this.group.add(this.roads.group);
  }

  // ------------------------------------------------------------------ ground
  private buildPhotoGround(imagery: ImageryLayer): void {
    // one chunk per tile of the middle level: ~220 m squares
    const grid = imagery.grid;
    const level = grid.level(17) ?? grid.levels[Math.max(0, grid.levels.length - 3)]!;
    for (let r = 0; r < level.rows; r++) {
      for (let c = 0; c < level.cols; c++) {
        const rect: AABB = { minX: level.colX[c]!, minY: level.rowY[r]!, maxX: level.colX[c + 1]!, maxY: level.rowY[r + 1]! };
        const cx = ((rect.minX + rect.maxX) / 2) * S,
          cz = ((rect.minY + rect.maxY) / 2) * S;
        this.chunks.push({ rect, cx, cz, mesh: null, mat: null, low: null, lowCv: null, lowDone: false, high: null, highCv: null, highDone: false });
      }
    }
  }

  private load(chunk: Chunk): void {
    const rect = chunk.rect;
    const lowCv = (chunk.lowCv = makeCanvas(LOW, LOW));
    const low = (chunk.low = new THREE.CanvasTexture(lowCv));
    low.colorSpace = THREE.SRGBColorSpace;
    low.anisotropy = this.anisotropy;
    const mat = (chunk.mat = new THREE.MeshLambertMaterial({ map: low }));
    const mesh = (chunk.mesh = new THREE.Mesh(new THREE.PlaneGeometry((rect.maxX - rect.minX) * S, (rect.maxY - rect.minY) * S), mat));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(chunk.cx, 0, chunk.cz);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.group.add(mesh);
    chunk.lowDone = this.paint(chunk, lowCv, LOW);
    low.needsUpdate = true;
  }

  private unload(chunk: Chunk): void {
    if (!chunk.mesh) return;
    this.group.remove(chunk.mesh);
    chunk.mesh.geometry.dispose();
    chunk.mat!.dispose();
    chunk.low!.dispose();
    chunk.high?.dispose();
    chunk.mesh = chunk.mat = chunk.low = chunk.lowCv = chunk.high = chunk.highCv = null;
    chunk.lowDone = chunk.highDone = false;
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

  // ------------------------------------------------------------------ update
  /**
   * Build the photo chunks the view needs (all of those on screen at once, one ahead per
   * frame), sharpen the ones near the camera target, soften and free distant ones.
   * (tx, tz): camera target in metres; view: the ground on screen, in metres.
   */
  update(tx: number, tz: number, view: AABB): void {
    this.roads.update(view);
    if (!this.imagery || this.chunks.length === 0) return;
    this.tick++;
    const gap = (c: Chunk): number => {
      const r = c.rect;
      const dx = Math.max(r.minX * S - view.maxX, 0, view.minX - r.maxX * S),
        dz = Math.max(r.minY * S - view.maxY, 0, view.minY - r.maxY * S);
      return Math.hypot(dx, dz);
    };
    // on screen first, nearest first, two per frame: a jump across the map fills in over a few frames
    let built = 0;
    for (const c of this.chunks) if (!c.mesh && gap(c) === 0 && built < 2) (this.load(c), built++);
    for (const c of this.chunks) {
      const d = gap(c);
      if (!c.mesh && d > 0 && d < LOAD && built < 2) (this.load(c), built++);
      else if (c.mesh && d > UNLOAD) this.unload(c);
    }
    // a little work per frame: at most one canvas repaint / texture upload
    for (let n = 0; n < this.chunks.length; n++) {
      const chunk = this.chunks[(this.cursor = (this.cursor + 1) % this.chunks.length)]!;
      if (!chunk.mesh) continue;
      const r = chunk.rect;
      const dx = Math.max(r.minX * S - tx, 0, tx - r.maxX * S),
        dz = Math.max(r.minY * S - tz, 0, tz - r.maxY * S);
      const d = Math.hypot(dx, dz);
      if (!chunk.lowDone) {
        chunk.lowDone = this.paint(chunk, chunk.lowCv!, LOW);
        chunk.low!.needsUpdate = true;
        return;
      }
      if (d < NEAR && !chunk.high) {
        chunk.highCv = makeCanvas(HIGH, HIGH);
        chunk.high = new THREE.CanvasTexture(chunk.highCv);
        chunk.high.colorSpace = THREE.SRGBColorSpace;
        chunk.high.anisotropy = this.anisotropy;
        chunk.highDone = this.paint(chunk, chunk.highCv, HIGH);
        chunk.high.needsUpdate = true;
        chunk.mat!.map = chunk.high;
        return;
      }
      if (chunk.high && !chunk.highDone && d < FAR && this.tick % 6 === 0) {
        chunk.highDone = this.paint(chunk, chunk.highCv!, HIGH);
        chunk.high.needsUpdate = true;
        return;
      }
      if (chunk.high && d > FAR) {
        chunk.mat!.map = chunk.low;
        chunk.high.dispose();
        chunk.high = null;
        chunk.highCv = null;
        chunk.highDone = false;
      }
    }
  }
}
