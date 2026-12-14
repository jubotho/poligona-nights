import * as THREE from 'three';
import { hash32, pointInPolygon } from '../../core/math';
import type { TimePreset } from '../../data/timeOfDay';
import type { Tree, WorldMap } from '../../world/WorldMap';
import { glowTexture } from './textures';
import { makeCanvas, S } from './util';

/** Trees grouped into instanced cells by area. */
const TREE_CELL = 110;
const GREENS = ['#3f7d3a', '#4c8a3f', '#35702f', '#5a9648'];

/**
 * What stands in the street besides buildings: trees where the photos show trees,
 * street lamps that come on at dusk, and the floating HOME sign.
 */
export class StreetFurniture3D {
  readonly group = new THREE.Group();
  private lampGlow: THREE.Points | null = null;
  private lampPools: THREE.InstancedMesh | null = null;
  private lampHeadMat: THREE.MeshLambertMaterial | null = null;

  constructor(private readonly world: WorldMap) {
    this.buildTrees();
    this.buildLamps();
    this.buildHomeMarker();
  }

  /** Lamp heads and light pools follow the time of day. */
  applyTime(preset: TimePreset): void {
    const lit = preset.lights > 0;
    if (this.lampHeadMat) this.lampHeadMat.emissiveIntensity = lit ? 2.2 : 0;
    if (this.lampGlow) this.lampGlow.visible = lit;
    if (this.lampPools) {
      this.lampPools.visible = lit;
      (this.lampPools.material as THREE.MeshBasicMaterial).opacity = preset.id === 'night' ? 0.5 : 0.3;
    }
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
}
