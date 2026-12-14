import * as THREE from 'three';
import { clamp, hash32, M, pointInPolygon, Rng } from '../../core/math';
import type { AABB } from '../../core/math';
import { ROOFS, WALLS } from '../../data/buildingLook';
import type { TimePreset } from '../../data/timeOfDay';
import type { Building } from '../../world/OsmParser';
import type { WorldMap } from '../../world/WorldMap';
import type { ImageryLayer } from '../ImageryLayer';
import { bucketByCell, CellStreamer, disposeGeometry } from './CellStreamer';
import { StreetFurniture3D } from './StreetFurniture3D';
import { facade, FACADE_GRID, textTexture } from './textures';
import { makeCanvas, S } from './util';

interface BuildingView {
  b: Building;
  walls: THREE.Mesh | null;
  wallMat: THREE.MeshLambertMaterial | null;
  roof: THREE.Mesh;
  roofMat: THREE.MeshLambertMaterial;
  label: THREE.Mesh | null;
  roofCv: HTMLCanvasElement | null;
  roofTex: THREE.CanvasTexture | null;
  roofDone: boolean;
  /** Outline shown while the building is see-through, so its walls can still be read. */
  wire: THREE.LineSegments | null;
  faded: boolean;
  cx: number;
  cz: number;
}

/** Roof photos are kept for buildings within this many metres of the camera target. */
const ROOF_NEAR = 300;
const ROOF_FAR = 460;
const PARAPET = 0.55;
/** Ground offsets (metres) around the player whose sight lines must stay clear. */
const SIGHT_RING: [number, number][] = [[0, 0], [-7, 0], [7, 0], [0, -6], [-5, 5], [5, 5], [0, 7], [-11, 3], [11, 3]];

/**
 * Everything that stands up: buildings extruded from their real footprints with
 * glazed facades and photographed roofs, built only in the cells around the view, plus the street furniture
 * (`StreetFurniture3D`: trees, lamps, the HOME sign).
 */
export class City3D {
  readonly group = new THREE.Group();
  /** Buildings whose cell is built, by building id. */
  private views = new Map<number, BuildingView>();
  private list: BuildingView[] = [];
  private byCell: Map<number, Building[]>;
  private streamer: CellStreamer;
  private labelDim = 1;
  private fadedTwins = new Map<THREE.Material, THREE.MeshLambertMaterial>();
  private wallMats = new Map<string, THREE.MeshLambertMaterial>();
  private labelMats = new Set<THREE.MeshBasicMaterial>();
  private readonly furniture: StreetFurniture3D;
  private cursor = 0;
  private tmp: Building[] = [];
  private wantFade = new Set<Building>();
  private wireMat = new THREE.LineBasicMaterial({ color: '#bfe9ff', transparent: true, opacity: 0.55, depthWrite: false });
  drawnBuildings = 0;

  /** Buildings whose cell is currently built. */
  get builtBuildings(): number {
    return this.views.size;
  }

  constructor(
    private readonly world: WorldMap,
    private readonly imagery: ImageryLayer | null,
    private readonly anisotropy: number,
  ) {
    // buildings are built cell by cell around the view (CellStreamer), not all at once
    this.byCell = bucketByCell(world.buildings, (b) => b.center);
    this.streamer = new CellStreamer(this.group, (k) => this.buildCell(k), (k, o) => this.dropCell(k, o));
    this.furniture = new StreetFurniture3D(world);
    this.group.add(this.furniture.group);
  }

  // --------------------------------------------------------------- buildings
  private wallMaterial(b: Building, wall: string): THREE.MeshLambertMaterial {
    const key = `${b.kind}|${wall}|${b.trimColor ?? ''}`;
    let m = this.wallMats.get(key);
    if (!m) {
      const f = facade(b.kind, wall, b.trimColor, this.anisotropy);
      m = new THREE.MeshLambertMaterial({ map: f.map, emissiveMap: f.glow, emissive: 0xffffff, emissiveIntensity: 0, side: THREE.DoubleSide });
      this.wallMats.set(key, m);
    }
    return m;
  }

  private buildCell(k: number): THREE.Object3D | null {
    const list = this.byCell.get(k);
    if (!list) return null;
    const g = new THREE.Group();
    for (const b of list) this.views.set(b.id, this.buildBuilding(b, g));
    this.list = [...this.views.values()];
    return g;
  }

  private dropCell(k: number, o: THREE.Object3D): void {
    for (const b of this.byCell.get(k) ?? []) {
      const v = this.views.get(b.id);
      if (!v) continue;
      v.roofMat.dispose();
      v.roofTex?.dispose();
      if (v.label) {
        const m = v.label.material as THREE.MeshBasicMaterial;
        m.map?.dispose();
        m.dispose();
        this.labelMats.delete(m);
      }
      this.views.delete(b.id);
    }
    disposeGeometry(o);
    this.list = [...this.views.values()];
  }

  private buildBuilding(b: Building, parent: THREE.Group): BuildingView {
    const rng = new Rng(b.seed);
    const wall = b.wallColor ?? rng.pick(WALLS[b.kind]); // same pick as the 2D renderer
    const H = b.height;
    const n = b.pts.length;
    let walls: THREE.Mesh | null = null;
    let wallMat: THREE.MeshLambertMaterial | null = null;

    // ---- walls: one quad per footprint edge, glazed in whole bays and storeys
    const top = b.canopy ? H : H + PARAPET;
    const bottom = b.canopy ? H - 0.45 : 0;
    const pos: number[] = [],
      uv: number[] = [],
      nor: number[] = [];
    let style = { bay: 3, storey: 3 };
    if (!b.canopy) {
      wallMat = this.wallMaterial(b, wall);
      style = facade(b.kind, wall, b.trimColor, this.anisotropy).style;
    }
    const levels = Math.max(1, b.levels);
    for (let i = 0; i < n; i++) {
      const a = b.pts[i]!,
        c = b.pts[(i + 1) % n]!;
      const ex = c.x - a.x,
        ey = c.y - a.y;
      const len = Math.hypot(ex, ey);
      if (len < 1e-3) continue;
      const nx = ey / len,
        nz = -ex / len; // footprints run clockwise on screen: this points outward
      const bays = Math.max(1, Math.round(len / M / style.bay));
      const u0 = (hash32(b.seed + i * 31) % FACADE_GRID) / FACADE_GRID,
        u1 = u0 + bays / FACADE_GRID;
      const v0 = 0,
        v1 = ((top - bottom) / H) * (levels / FACADE_GRID);
      const ax = a.x * S,
        az = a.y * S,
        cx = c.x * S,
        cz = c.y * S;
      pos.push(ax, bottom, az, cx, bottom, cz, cx, top, cz, ax, bottom, az, cx, top, cz, ax, top, az);
      uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
      for (let k = 0; k < 6; k++) nor.push(nx, 0, nz);
    }
    if (pos.length > 0) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.computeBoundingSphere();
      const mat = wallMat ?? new THREE.MeshLambertMaterial({ color: ['#d9342b', '#e0b81e', '#2f6fbd', '#3a8f4c'][b.seed % 4]!, side: THREE.DoubleSide });
      walls = new THREE.Mesh(g, mat);
      walls.castShadow = true;
      walls.receiveShadow = true;
      walls.matrixAutoUpdate = false;
      parent.add(walls);
    }

    // ---- roof: the footprint triangulated, textured with its own piece of the aerial photo
    const contour = b.pts.map((p) => new THREE.Vector2(p.x, p.y));
    const rpos: number[] = [],
      ruv: number[] = [],
      rnor: number[] = [];
    const bw = b.bbox.maxX - b.bbox.minX || 1,
      bh = b.bbox.maxY - b.bbox.minY || 1;
    for (const tri of THREE.ShapeUtils.triangulateShape(contour, [])) {
      for (const idx of tri) {
        const p = b.pts[idx]!;
        rpos.push(p.x * S, H, p.y * S);
        ruv.push((p.x - b.bbox.minX) / bw, 1 - (p.y - b.bbox.minY) / bh);
        rnor.push(0, 1, 0);
      }
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(rpos, 3));
    rg.setAttribute('uv', new THREE.Float32BufferAttribute(ruv, 2));
    rg.setAttribute('normal', new THREE.Float32BufferAttribute(rnor, 3));
    rg.computeBoundingSphere();
    const roofMat = new THREE.MeshLambertMaterial({ color: this.imagery ? '#8d8f8c' : new Rng(b.seed + 1).pick(ROOFS[b.kind]), side: THREE.DoubleSide });
    const roof = new THREE.Mesh(rg, roofMat);
    roof.castShadow = true;
    roof.receiveShadow = true;
    roof.matrixAutoUpdate = false;
    parent.add(roof);

    // ---- name or block number lettered on the roof
    let label: THREE.Mesh | null = null;
    const text = b.name && b.area > 700 ? b.name : b.label || b.houseNumber;
    if (text && b.area > 90 && !b.canopy) {
      const t = textTexture(text.toUpperCase(), '#ffffff', 'rgba(10,10,16,0.72)', this.anisotropy);
      let axis = 0,
        longest = 0;
      for (let i = 0; i < n; i++) {
        const a = b.pts[i]!,
          c = b.pts[(i + 1) % n]!;
        const l = Math.hypot(c.x - a.x, c.y - a.y);
        if (l > longest) {
          longest = l;
          axis = Math.atan2(c.y - a.y, c.x - a.x);
        }
      }
      if (axis > Math.PI / 2) axis -= Math.PI;
      if (axis <= -Math.PI / 2) axis += Math.PI;
      const h = clamp(Math.min(Math.sqrt(b.area) * 0.2, ((longest * S) / t.aspect) * 0.8), 1.5, 7);
      const mat = new THREE.MeshBasicMaterial({ map: t.tex, transparent: true, depthWrite: false });
      mat.color.setScalar(this.labelDim);
      this.labelMats.add(mat);
      label = new THREE.Mesh(new THREE.PlaneGeometry(h * t.aspect, h), mat);
      label.rotation.set(-Math.PI / 2, -axis, 0, 'YXZ');
      label.position.set(b.center.x * S, H + PARAPET + 0.15, b.center.y * S);
      label.renderOrder = 20;
      label.matrixAutoUpdate = false;
      label.updateMatrix();
      parent.add(label);
    }
    return {
      b, walls, wallMat, roof, roofMat, label, roofCv: null, roofTex: null, roofDone: false, wire: null, faded: false,
      cx: b.center.x * S, cz: b.center.y * S,
    };
  }

  /** Paint this roof's piece of the photo, pulled back by how far the building leans in it. */
  private paintRoof(v: BuildingView): boolean {
    const img = this.imagery!;
    const b = v.b;
    const bw = b.bbox.maxX - b.bbox.minX,
      bh = b.bbox.maxY - b.bbox.minY;
    if (!v.roofCv) {
      const pxPerM = 4.6;
      const k = Math.min(1, 512 / Math.max(bw * S * pxPerM, bh * S * pxPerM));
      v.roofCv = makeCanvas(Math.max(8, Math.round(bw * S * pxPerM * k)), Math.max(8, Math.round(bh * S * pxPerM * k)));
    }
    const cv = v.roofCv;
    const ctx = cv.getContext('2d')!;
    const sx = cv.width / bw,
      sy = cv.height / bh;
    ctx.setTransform(sx, 0, 0, sy, -b.bbox.minX * sx, -b.bbox.minY * sy);
    const dx = -img.grid.leanX * b.height,
      dy = -img.grid.leanY * b.height;
    img.draw(ctx, b.bbox, sx, dx, dy);
    const src = { minX: b.bbox.minX - dx, minY: b.bbox.minY - dy, maxX: b.bbox.maxX - dx, maxY: b.bbox.maxY - dy };
    return img.settled(src, sx);
  }

  private fadedTwin(m: THREE.MeshLambertMaterial): THREE.MeshLambertMaterial {
    let t = this.fadedTwins.get(m);
    if (!t) {
      t = m.clone();
      t.transparent = true;
      t.opacity = 0.1;
      t.depthWrite = false;
      this.fadedTwins.set(m, t);
    }
    return t;
  }

  /** Footprint at street and roof level plus the corner edges, as thin lines. */
  private outline(b: Building): THREE.LineSegments {
    const pos: number[] = [];
    const n = b.pts.length;
    const top = b.height + PARAPET;
    for (let i = 0; i < n; i++) {
      const a = b.pts[i]!,
        c = b.pts[(i + 1) % n]!;
      pos.push(a.x * S, 0.15, a.y * S, c.x * S, 0.15, c.y * S);
      pos.push(a.x * S, top, a.y * S, c.x * S, top, c.y * S);
      pos.push(a.x * S, 0.15, a.y * S, a.x * S, top, a.y * S);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const lines = new THREE.LineSegments(g, this.wireMat);
    lines.renderOrder = 31;
    lines.matrixAutoUpdate = false;
    return lines;
  }

  private setFaded(v: BuildingView, on: boolean): void {
    if (v.faded === on) return;
    v.faded = on;
    if (on && !v.wire && !v.b.canopy) {
      v.wire = this.outline(v.b);
      v.roof.parent?.add(v.wire);
    }
    if (v.wire) v.wire.visible = on;
    if (v.walls && v.wallMat) v.walls.material = on ? this.fadedTwin(v.wallMat) : v.wallMat;
    v.roofMat.transparent = on;
    v.roofMat.opacity = on ? 0.2 : 1;
    v.roofMat.depthWrite = !on;
    v.roofMat.needsUpdate = true;
    if (v.walls) v.walls.castShadow = !on;
    if (v.label) v.label.visible = !on;
    v.roof.renderOrder = on ? 30 : 0;
    if (v.walls) v.walls.renderOrder = on ? 30 : 0;
  }


  // ------------------------------------------------------------------ update
  /** Lit windows, lamp heads and light pools follow the time of day. */
  applyTime(preset: TimePreset): void {
    const lit = preset.lights > 0;
    for (const m of this.wallMats.values()) m.emissiveIntensity = lit ? 0.35 + preset.windowsLit * 1.5 : 0;
    for (const m of this.fadedTwins.values()) m.emissiveIntensity = 0;
    this.furniture.applyTime(preset);
    this.labelDim = preset.id === 'night' ? 0.55 : preset.id === 'dusk' ? 0.8 : 1;
    for (const m of this.labelMats) m.color.setScalar(this.labelDim);
  }

  /**
   * Per frame: stream roof photos around the camera target and make every
   * building that stands between the camera and the player see-through.
   * All positions in metres; (camX, camY, camZ) is the camera, (fx, fz) the player.
   */
  update(tx: number, tz: number, view: AABB, camX: number, camY: number, camZ: number, fx: number, fz: number): void {
    this.streamer.update(view);
    this.furniture.update(view);
    // ---- roofs: a few per frame
    const n = this.list.length;
    if (this.imagery && n > 0) {
      let work = 0;
      for (let k = 0; k < 40 && work < 2; k++) {
        const v = this.list[(this.cursor = (this.cursor + 1) % n)];
        if (!v) continue;
        const d = Math.hypot(v.cx - tx, v.cz - tz);
        if (d < ROOF_NEAR && !v.roofDone) {
          const first = !v.roofTex;
          v.roofDone = this.paintRoof(v);
          if (first) {
            v.roofTex = new THREE.CanvasTexture(v.roofCv!);
            v.roofTex.colorSpace = THREE.SRGBColorSpace;
            v.roofTex.anisotropy = this.anisotropy;
            v.roofMat.map = v.roofTex;
            v.roofMat.color.set('#ffffff');
            v.roofMat.needsUpdate = true;
          }
          v.roofTex!.needsUpdate = true;
          work++;
        } else if (d > ROOF_FAR && v.roofTex) {
          v.roofMat.map = null;
          v.roofMat.color.set('#8d8f8c');
          v.roofMat.needsUpdate = true;
          v.roofTex.dispose();
          v.roofTex = null;
          v.roofCv = null;
          v.roofDone = false;
        }
      }
    }

    // ---- see-through buildings: walk sight lines from the camera to the player and to a
    // ring of points around them, so there is always a clear patch to move and aim in
    const want = this.wantFade;
    want.clear();
    const steps = 24;
    for (const [ox, oz] of SIGHT_RING) {
      const gx = fx + ox,
        gz = fz + oz;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const y = camY * t + 1.2;
        if (y > 140) break;
        const wx = (gx + (camX - gx) * t) / S,
          wy = (gz + (camZ - gz) * t) / S;
        const list = this.world.buildingGrid.query(wx, wy, wx, wy, (this.tmp.length = 0, this.tmp));
        for (const b of list) {
          if (want.has(b) || b.canopy || b.height + PARAPET < y - 0.4) continue;
          if (wx < b.bbox.minX || wx > b.bbox.maxX || wy < b.bbox.minY || wy > b.bbox.maxY) continue;
          if (pointInPolygon(wx, wy, b.pts)) want.add(b);
        }
      }
    }
    let drawn = 0;
    for (const v of this.list) {
      this.setFaded(v, want.has(v.b));
      if (Math.hypot(v.cx - tx, v.cz - tz) < 160) drawn++;
    }
    this.drawnBuildings = drawn;
  }
}
