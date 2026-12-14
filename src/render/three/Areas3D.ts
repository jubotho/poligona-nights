import * as THREE from 'three';
import { M } from '../../core/math';
import type { AABB } from '../../core/math';
import type { WorldMap } from '../../world/WorldMap';
import type { TextureName } from '../TextureCache';
import { AREA_STYLE } from '../map2d/style';
import { CellStreamer, cellKeyAt } from './CellStreamer';
import { SURFACE_TILE_M, surfaceTexture } from './textures';
import { FlatMesh, S } from './util';

interface Cell {
  /** Triangles (x, y in world px) per surface, in the order areas are drawn. */
  surfaces: Map<string, { tex: TextureName; order: number; pts: number[] }>;
  bays: FlatMesh | null;
}

/**
 * Land use on the ground when there are no aerial photos: lawns, parks, car parks
 * with their bays, playgrounds, pitches, yards, each with the same texture the
 * 2D view uses (AREA_STYLE). Areas are triangulated once and sorted into cells;
 * meshes exist only for cells near the view.
 */
export class Areas3D {
  readonly group = new THREE.Group();
  private cells = new Map<number, Cell>();
  private mats = new Map<string, THREE.MeshLambertMaterial>();
  private bayMat = new THREE.MeshLambertMaterial({ color: '#dedbd0', depthWrite: false });
  private streamer: CellStreamer;

  constructor(
    world: WorldMap,
    private readonly anisotropy: number,
  ) {
    const cell = (k: number): Cell => {
      let c = this.cells.get(k);
      if (!c) this.cells.set(k, (c = { surfaces: new Map(), bays: null }));
      return c;
    };
    // big zones first (parse order), smaller features on top: the order the 2D view paints them
    const areas = [...world.areas].sort((a, b) => a.rank - b.rank || a.id - b.id);
    areas.forEach((a, order) => {
      const tex = AREA_STYLE[a.kind].tex;
      const contour = a.pts.map((p) => new THREE.Vector2(p.x, p.y));
      for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, [])) {
        const p = a.pts[i!]!,
          q = a.pts[j!]!,
          r = a.pts[k!]!;
        const c = cell(cellKeyAt((p.x + q.x + r.x) / 3, (p.y + q.y + r.y) / 3));
        const key = `${a.rank}|${tex}`;
        let s = c.surfaces.get(key);
        if (!s) c.surfaces.set(key, (s = { tex, order: a.rank * 1000 + order, pts: [] }));
        s.pts.push(p.x, p.y, q.x, q.y, r.x, r.y);
      }
    });
    // painted bays in car parks, as the 2D view draws them
    const parking = new Set(world.areas.filter((a) => a.kind === 'parking').map((a) => a.id));
    const half = 2.5 * M,
      w = 1.3 * M,
      t = 0.06 * M;
    for (const sp of world.parkingSpots) {
      if (!parking.has(sp.area)) continue;
      const c = cell(cellKeyAt(sp.x, sp.y));
      const fm = (c.bays ??= new FlatMesh());
      const cs = Math.cos(sp.angle),
        sn = Math.sin(sp.angle);
      for (const side of [-1, 1]) {
        const at = (l: number, d: number): { x: number; y: number } => ({ x: sp.x + cs * l - sn * (w * side + d), y: sp.y + sn * l + cs * (w * side + d) });
        fm.quad(at(-half, -t), at(half, -t), at(half, t), at(-half, t), 0.03);
      }
    }
    this.streamer = new CellStreamer(this.group, (k) => this.build(k));
  }

  private material(tex: TextureName): THREE.MeshLambertMaterial {
    let m = this.mats.get(tex);
    // drawn before the streets in area order, never fighting them for depth
    if (!m) this.mats.set(tex, (m = new THREE.MeshLambertMaterial({ map: surfaceTexture(tex, this.anisotropy), depthWrite: false })));
    return m;
  }

  private build(k: number): THREE.Object3D | null {
    const c = this.cells.get(k);
    if (!c) return null;
    const g = new THREE.Group();
    const uv = 1 / SURFACE_TILE_M;
    for (const s of c.surfaces.values()) {
      const fm = new FlatMesh();
      for (let i = 0; i < s.pts.length; i += 2) fm.v(s.pts[i]! * S, 0.01, s.pts[i + 1]! * S, s.pts[i]! * S * uv, s.pts[i + 1]! * S * uv);
      const mesh = new THREE.Mesh(fm.geometry(), this.material(s.tex));
      mesh.receiveShadow = true;
      mesh.renderOrder = -10 + s.order / 1e6;
      mesh.matrixAutoUpdate = false;
      g.add(mesh);
    }
    if (c.bays && !c.bays.empty) {
      const mesh = new THREE.Mesh(c.bays.geometry(), this.bayMat);
      mesh.renderOrder = -2;
      mesh.matrixAutoUpdate = false;
      g.add(mesh);
    }
    return g;
  }

  /** `view`: the ground the camera sees, in metres. */
  update(view: AABB): void {
    this.streamer.update(view);
  }
}
