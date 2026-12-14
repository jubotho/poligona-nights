import * as THREE from 'three';
import { hash32, pointInPolygon } from '../../core/math';
import type { TimePreset } from '../../data/timeOfDay';
import type { AABB } from '../../core/math';
import type { Lamp, Tree, WorldMap } from '../../world/WorldMap';
import { bucketByCell, CellStreamer, disposeGeometry } from './CellStreamer';
import { glowTexture } from './textures';
import { makeCanvas, S } from './util';

const LAMP_HEIGHT = 8.4;
const GREENS = ['#3f7d3a', '#4c8a3f', '#35702f', '#5a9648'];

/**
 * What stands in the street besides buildings: trees where the photos show trees,
 * street lamps that come on at dusk, and the floating HOME sign. Trees and lamps are
 * built only in the cells around the view (`CellStreamer`).
 */
export class StreetFurniture3D {
  readonly group = new THREE.Group();
  private trees: Map<number, Tree[]>;
  private lamps: Map<number, Lamp[]>;
  private streamer: CellStreamer;
  /** Shared by every cell; a cell's own meshes only hold instance data. */
  private readonly geo = {
    crown: shared(new THREE.IcosahedronGeometry(1, 1)),
    trunk: shared(new THREE.CylinderGeometry(0.16, 0.24, 1, 5)),
    pole: shared(new THREE.CylinderGeometry(0.06, 0.1, 1, 5)),
    arm: shared(new THREE.BoxGeometry(1, 0.1, 0.12)),
    head: shared(new THREE.BoxGeometry(0.7, 0.12, 0.3)),
    pool: shared(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)),
  };
  private readonly mat = {
    crown: new THREE.MeshLambertMaterial({ flatShading: true }),
    trunk: new THREE.MeshLambertMaterial({ color: '#5a4632' }),
    metal: new THREE.MeshLambertMaterial({ color: '#3a3d44' }),
    head: new THREE.MeshLambertMaterial({ color: '#c9ccd2', emissive: '#ffe2a0', emissiveIntensity: 0 }),
    pool: new THREE.MeshBasicMaterial({
      map: glowTexture(), color: '#ffc880', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -20,
    }),
    glow: new THREE.PointsMaterial({
      map: glowTexture(), color: '#ffd9a0', size: 4.2, sizeAttenuation: true, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }),
  };
  /** Light pools and glows of the built cells, switched with the time of day. */
  private lit = false;
  private nightParts = new Set<THREE.Object3D>();

  constructor(private readonly world: WorldMap) {
    this.trees = bucketByCell(world.trees, (t) => t);
    this.lamps = bucketByCell(world.lamps, (l) => l);
    this.streamer = new CellStreamer(this.group, (k) => this.buildCell(k), (_k, o) => {
      o.traverse((c) => this.nightParts.delete(c));
      o.traverse((c) => {
        if (c instanceof THREE.InstancedMesh) c.dispose();
      });
      disposeGeometry(o);
    });
    this.buildHomeMarker();
  }

  /** Lamp heads and light pools follow the time of day. */
  applyTime(preset: TimePreset): void {
    this.lit = preset.lights > 0;
    this.mat.head.emissiveIntensity = this.lit ? 2.2 : 0;
    this.mat.pool.opacity = preset.id === 'night' ? 0.5 : 0.3;
    for (const p of this.nightParts) p.visible = this.lit;
  }

  /** `view`: the ground on screen, in metres. */
  update(view: AABB): void {
    this.streamer.update(view);
  }

  private buildCell(k: number): THREE.Object3D | null {
    const trees = this.trees.get(k),
      lamps = this.lamps.get(k);
    if (!trees && !lamps) return null;
    const g = new THREE.Group();
    if (trees) this.buildTrees(g, trees);
    if (lamps) this.buildLamps(g, lamps);
    return g;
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

  private buildTrees(g: THREE.Group, list: Tree[]): void {
    const m4 = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      pos = new THREE.Vector3(),
      scl = new THREE.Vector3(),
      up = new THREE.Vector3(0, 1, 0),
      col = new THREE.Color();
    const crowns = new THREE.InstancedMesh(this.geo.crown, this.mat.crown, list.length);
    const trunks = new THREE.InstancedMesh(this.geo.trunk, this.mat.trunk, list.length);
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
      g.add(mesh);
    }
  }

  // ------------------------------------------------------------------- lamps
  private buildLamps(g: THREE.Group, lamps: Lamp[]): void {
    const poles = new THREE.InstancedMesh(this.geo.pole, this.mat.metal, lamps.length);
    const arms = new THREE.InstancedMesh(this.geo.arm, this.mat.metal, lamps.length);
    const heads = new THREE.InstancedMesh(this.geo.head, this.mat.head, lamps.length);
    const pools = new THREE.InstancedMesh(this.geo.pool, this.mat.pool, lamps.length);
    const glowPos = new Float32Array(lamps.length * 3);
    const m4 = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      pos = new THREE.Vector3(),
      scl = new THREE.Vector3(),
      up = new THREE.Vector3(0, 1, 0);
    const H = LAMP_HEIGHT;
    lamps.forEach((l, i) => {
      const x = l.x * S,
        z = l.y * S,
        hx = l.hx * S,
        hz = l.hy * S;
      const reach = Math.hypot(hx - x, hz - z);
      q.identity();
      m4.compose(pos.set(x, H / 2, z), q, scl.set(1, H, 1));
      poles.setMatrixAt(i, m4);
      q.setFromAxisAngle(up, -Math.atan2(hz - z, hx - x));
      m4.compose(pos.set((x + hx) / 2, H, (z + hz) / 2), q, scl.set(reach, 1, 1));
      arms.setMatrixAt(i, m4);
      m4.compose(pos.set(hx, H - 0.08, hz), q, scl.set(1, 1, 1));
      heads.setMatrixAt(i, m4);
      q.identity();
      m4.compose(pos.set(hx, 0.11, hz), q, scl.set(26, 1, 26));
      pools.setMatrixAt(i, m4);
      glowPos[i * 3] = hx;
      glowPos[i * 3 + 1] = H - 0.25;
      glowPos[i * 3 + 2] = hz;
    });
    for (const mesh of [poles, arms, heads, pools]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.matrixAutoUpdate = false;
      g.add(mesh);
    }
    poles.castShadow = true;
    pools.renderOrder = 9;
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.BufferAttribute(glowPos, 3));
    const glow = new THREE.Points(gg, this.mat.glow);
    glow.renderOrder = 40;
    g.add(glow);
    for (const p of [pools, glow]) {
      p.visible = this.lit;
      this.nightParts.add(p);
    }
  }
}

function shared<T extends THREE.BufferGeometry>(g: T): T {
  g.userData.shared = true;
  return g;
}
