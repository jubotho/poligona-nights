import * as THREE from 'three';
import { M, Rng, clamp, hash32, pointInPolygon } from '../../core/math';
import type { TimePreset } from '../../data/timeOfDay';
import type { Building } from '../../world/OsmParser';
import type { Tree, WorldMap } from '../../world/WorldMap';
import type { ImageryLayer } from '../ImageryLayer';
import { ROOFS, WALLS } from '../../data/buildingLook';
import { FACADE_GRID, facade, glowTexture, textTexture } from './textures';
import { S, makeCanvas } from './util';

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
const TREE_CELL = 110;
const GREENS = ['#3f7d3a', '#4c8a3f', '#35702f', '#5a9648'];
/** Ground offsets (metres) around the player whose sight lines must stay clear. */
const SIGHT_RING: [number, number][] = [[0, 0], [-7, 0], [7, 0], [0, -6], [-5, 5], [5, 5], [0, 7], [-11, 3], [11, 3]];

/**
 * Everything that stands up: buildings extruded from their real footprints with
 * glazed facades and photographed roofs, trees where the photos show trees, and
 * street lamps that come on at dusk.
 */
export class City3D {
  readonly group = new THREE.Group();
  private views: BuildingView[] = [];
  private fadedTwins = new Map<THREE.Material, THREE.MeshLambertMaterial>();
  private wallMats = new Map<string, THREE.MeshLambertMaterial>();
  private labelMats: THREE.MeshBasicMaterial[] = [];
  private lampGlow: THREE.Points | null = null;
  private lampPools: THREE.InstancedMesh | null = null;
  private lampHeadMat: THREE.MeshLambertMaterial | null = null;
  private cursor = 0;
  private tmp: Building[] = [];
  private wantFade = new Set<Building>();
  private wireMat = new THREE.LineBasicMaterial({ color: '#bfe9ff', transparent: true, opacity: 0.55, depthWrite: false });
  drawnBuildings = 0;

  constructor(
    private readonly world: WorldMap,
    private readonly imagery: ImageryLayer | null,
    private readonly anisotropy: number,
  ) {
    for (const b of world.buildings) this.views[b.id] = this.buildBuilding(b);
    this.buildTrees();
    this.buildLamps();
    this.buildHomeMarker();
  }

  /** A floating sign over the block the player calls home; it shows through anything in front of it. */
  private buildHomeMarker(): void {
    const home = this.world.home;
    if (!home) return;
    let height = 12;
    for (const b of this.world.buildingGrid.query(home.x, home.y, home.x, home.y)) {
      if (pointInPolygon(home.x, home.y, b.pts)) height = b.height;
    }
    const cv = makeCanvas(384, 128);
    const c = cv.getContext('2d')!;
    c.fillStyle = 'rgba(12,40,24,0.88)';
    c.beginPath();
    c.roundRect(4, 14, 376, 100, 50);
    c.fill();
    c.strokeStyle = '#7ee081';
    c.lineWidth = 6;
    c.stroke();
    c.fillStyle = '#7ee081';
    // house glyph
    c.beginPath();
    c.moveTo(70, 34);
    c.lineTo(108, 64);
    c.lineTo(97, 64);
    c.lineTo(97, 94);
    c.lineTo(43, 94);
    c.lineTo(43, 64);
    c.lineTo(32, 64);
    c.closePath();
    c.fill();
    c.fillStyle = 'rgba(12,40,24,1)';
    c.fillRect(62, 70, 16, 24);
    c.fillStyle = '#eaffea';
    c.font = '900 60px "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText(home.label, 128, 66);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
    sprite.scale.set(9.6, 3.2, 1);
    sprite.position.set(home.x * S, height + 3.2, home.y * S);
    sprite.renderOrder = 70;
    this.group.add(sprite);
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

  private buildBuilding(b: Building): BuildingView {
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
      this.group.add(walls);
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
    this.group.add(roof);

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
      this.labelMats.push(mat);
      label = new THREE.Mesh(new THREE.PlaneGeometry(h * t.aspect, h), mat);
      label.rotation.set(-Math.PI / 2, -axis, 0, 'YXZ');
      label.position.set(b.center.x * S, H + PARAPET + 0.15, b.center.y * S);
      label.renderOrder = 20;
      label.matrixAutoUpdate = false;
      label.updateMatrix();
      this.group.add(label);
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
      this.group.add(v.wire);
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

  // ------------------------------------------------------------------- trees
  private buildTrees(): void {
    const cells = new Map<string, Tree[]>();
    for (const t of this.world.trees) {
      const key = `${Math.floor((t.x * S) / TREE_CELL)}_${Math.floor((t.y * S) / TREE_CELL)}`;
      let list = cells.get(key);
      if (!list) cells.set(key, (list = []));
      list.push(t);
    }
    const crownGeo = new THREE.IcosahedronGeometry(1, 1);
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 1, 5);
    const crownMat = new THREE.MeshLambertMaterial({ flatShading: true });
    const trunkMat = new THREE.MeshLambertMaterial({ color: '#5a4632' });
    const m4 = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      pos = new THREE.Vector3(),
      scl = new THREE.Vector3(),
      up = new THREE.Vector3(0, 1, 0),
      col = new THREE.Color();
    for (const list of cells.values()) {
      const crowns = new THREE.InstancedMesh(crownGeo, crownMat, list.length);
      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, list.length);
      list.forEach((t, i) => {
        const r = t.r * S;
        const seed = hash32(Math.round(t.x * 7 + t.y * 13));
        const trunkH = Math.max(1.4, t.height - r * 1.25);
        q.setFromAxisAngle(up, (seed % 628) / 100);
        m4.compose(pos.set(t.x * S, trunkH + r * 0.5, t.y * S), q, scl.set(r, r * 0.84, r));
        crowns.setMatrixAt(i, m4);
        col.set(GREENS[t.variant % GREENS.length]!).offsetHSL(0, 0, ((seed >>> 8) % 100) / 1000 - 0.05);
        crowns.setColorAt(i, col);
        q.identity();
        m4.compose(pos.set(t.x * S, trunkH / 2, t.y * S), q, scl.set(1 + r * 0.12, trunkH, 1 + r * 0.12));
        trunks.setMatrixAt(i, m4);
      });
      crowns.castShadow = true;
      crowns.receiveShadow = true;
      trunks.castShadow = true;
      for (const mesh of [crowns, trunks]) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
      }
    }
  }

  // ------------------------------------------------------------------- lamps
  private buildLamps(): void {
    const lamps = this.world.lamps;
    if (lamps.length === 0) return;
    const poleGeo = new THREE.CylinderGeometry(0.06, 0.1, 1, 5);
    const armGeo = new THREE.BoxGeometry(1, 0.1, 0.12);
    const headGeo = new THREE.BoxGeometry(0.7, 0.12, 0.3);
    const metal = new THREE.MeshLambertMaterial({ color: '#3a3d44' });
    this.lampHeadMat = new THREE.MeshLambertMaterial({ color: '#c9ccd2', emissive: '#ffe2a0', emissiveIntensity: 0 });
    const poles = new THREE.InstancedMesh(poleGeo, metal, lamps.length);
    const arms = new THREE.InstancedMesh(armGeo, metal, lamps.length);
    const heads = new THREE.InstancedMesh(headGeo, this.lampHeadMat, lamps.length);
    const poolGeo = new THREE.PlaneGeometry(1, 1);
    poolGeo.rotateX(-Math.PI / 2);
    const poolMat = new THREE.MeshBasicMaterial({
      map: glowTexture(), color: '#ffc880', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -20,
    });
    const pools = new THREE.InstancedMesh(poolGeo, poolMat, lamps.length);
    const glowPos = new Float32Array(lamps.length * 3);
    const m4 = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      pos = new THREE.Vector3(),
      scl = new THREE.Vector3(),
      up = new THREE.Vector3(0, 1, 0);
    const HEIGHT = 8.4;
    lamps.forEach((l, i) => {
      const x = l.x * S,
        z = l.y * S,
        hx = l.hx * S,
        hz = l.hy * S;
      const reach = Math.hypot(hx - x, hz - z);
      q.identity();
      m4.compose(pos.set(x, HEIGHT / 2, z), q, scl.set(1, HEIGHT, 1));
      poles.setMatrixAt(i, m4);
      q.setFromAxisAngle(up, -Math.atan2(hz - z, hx - x));
      m4.compose(pos.set((x + hx) / 2, HEIGHT, (z + hz) / 2), q, scl.set(reach, 1, 1));
      arms.setMatrixAt(i, m4);
      m4.compose(pos.set(hx, HEIGHT - 0.08, hz), q, scl.set(1, 1, 1));
      heads.setMatrixAt(i, m4);
      q.identity();
      m4.compose(pos.set(hx, 0.11, hz), q, scl.set(26, 1, 26));
      pools.setMatrixAt(i, m4);
      glowPos[i * 3] = hx;
      glowPos[i * 3 + 1] = HEIGHT - 0.25;
      glowPos[i * 3 + 2] = hz;
    });
    for (const mesh of [poles, arms, heads, pools]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
    }
    poles.castShadow = true;
    pools.renderOrder = 9;
    pools.visible = false;
    this.lampPools = pools;
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.BufferAttribute(glowPos, 3));
    this.lampGlow = new THREE.Points(
      gg,
      new THREE.PointsMaterial({
        map: glowTexture(), color: '#ffd9a0', size: 4.2, sizeAttenuation: true, transparent: true, opacity: 0.95,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    this.lampGlow.visible = false;
    this.lampGlow.renderOrder = 40;
    this.group.add(this.lampGlow);
  }

  // ------------------------------------------------------------------ update
  /** Lit windows, lamp heads and light pools follow the time of day. */
  applyTime(preset: TimePreset): void {
    const lit = preset.lights > 0;
    for (const m of this.wallMats.values()) m.emissiveIntensity = lit ? 0.35 + preset.windowsLit * 1.5 : 0;
    for (const m of this.fadedTwins.values()) m.emissiveIntensity = 0;
    if (this.lampHeadMat) this.lampHeadMat.emissiveIntensity = lit ? 2.2 : 0;
    if (this.lampGlow) this.lampGlow.visible = lit;
    if (this.lampPools) {
      this.lampPools.visible = lit;
      (this.lampPools.material as THREE.MeshBasicMaterial).opacity = preset.id === 'night' ? 0.5 : 0.3;
    }
    const dim = preset.id === 'night' ? 0.55 : preset.id === 'dusk' ? 0.8 : 1;
    for (const m of this.labelMats) m.color.setScalar(dim);
  }

  /**
   * Per frame: stream roof photos around the camera target and make every
   * building that stands between the camera and the player see-through.
   * All positions in metres; (camX, camY, camZ) is the camera, (fx, fz) the player.
   */
  update(tx: number, tz: number, camX: number, camY: number, camZ: number, fx: number, fz: number): void {
    // ---- roofs: a few per frame
    if (this.imagery) {
      const n = this.views.length;
      let work = 0;
      for (let k = 0; k < 40 && work < 2; k++) {
        const v = this.views[(this.cursor = (this.cursor + 1) % n)];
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
    for (const v of this.views) {
      if (!v) continue;
      this.setFaded(v, want.has(v.b));
      if (Math.hypot(v.cx - tx, v.cz - tz) < 160) drawn++;
    }
    this.drawnBuildings = drawn;
  }
}
