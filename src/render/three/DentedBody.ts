import * as THREE from 'three';
import type { Dent } from '../../entities/Vehicle';
import { DentField } from './dentShape';
import type { DentFit } from './dentShape';
import { refine, weld } from './refine';
import type { Soup, Welded } from './refine';

/** A part is made no finer than this many times its triangles as built (at least `MIN_TRIS`): a badly dented car stays cheap. */
const BUDGET = 4;
const MIN_TRIS = 1500;

interface Part {
  mesh: THREE.Mesh;
  /** As built, undented: kept for every next set of dents, and for a repair. */
  base: THREE.BufferGeometry;
  soup: Welded;
  /** How many numbers a corner has, by attribute. */
  sizes: Map<string, number>;
  min: THREE.Vector3;
  max: THREE.Vector3;
  /** What it shows now, when dented. */
  shown: THREE.BufferGeometry | null;
}

/**
 * The dents of one car, pressed into its body. Made at the car's first dent: until then a
 * car costs nothing more. Every static part of the car (the merged meshes of
 * `mergeStatic`: paint, trim, chrome, glass) keeps its undented shape; whenever the car's
 * dents change (`Vehicle.dentRev`, never every frame) each part a dent reaches is made finer
 * round the dents (`refine.ts`), pressed (`dentShape.ts`) and shown in its place, the same
 * mesh, so the draw calls stay as they were. Parts drawn in batches (wheels, lamps, plates)
 * keep their shape; the lamps and plates are only moved with the metal they sit on.
 */
export class DentedBody {
  private readonly parts: Part[] = [];
  /** Parts moved whole: where they were built, and the corners of their box there. */
  private readonly rigid: { o: THREE.Object3D; at: THREE.Vector3; corners: THREE.Vector3[] }[] = [];
  private readonly fit: DentFit;
  /** What the last dents cost: vertices drawn by the dented parts (and as built), how many points moved, the most one moved (m), the time it took (ms). */
  readonly stats = { vertices: 0, base: 0, moved: 0, most: 0, ms: 0 };

  /** `skip`: parts left as they are; `rigid`: parts that keep their shape and are moved whole. */
  constructor(group: THREE.Object3D, skip: ReadonlySet<THREE.Object3D>, rigid: readonly THREE.Object3D[], fit: Omit<DentFit, 'floor'>) {
    let floor = Infinity;
    for (const child of group.children) {
      const m = child as THREE.Mesh;
      if (!m.isMesh || skip.has(m) || m.userData.batch || Array.isArray(m.material) || m.children.length > 0) continue;
      let base = m.geometry;
      if (!base.userData.merged) {
        // a part drawn on its own shares its shape with other cars: this car gets its own copy
        m.updateMatrix();
        base = (base.index ? base.toNonIndexed() : base.clone()).applyMatrix4(m.matrix);
        base.userData.merged = true;
        m.position.set(0, 0, 0);
        m.rotation.set(0, 0, 0);
        m.scale.set(1, 1, 1);
        m.geometry = base;
      }
      if (base.index) continue;
      const soup: Soup = new Map();
      const attrs = Object.entries(base.attributes) as [string, THREE.BufferAttribute | THREE.InterleavedBufferAttribute][];
      // only plain numbers can be cut in between: a part with anything else keeps its shape
      if (attrs.some(([, a]) => 'isInterleavedBufferAttribute' in a || a.normalized || !(a.array instanceof Float32Array))) continue;
      for (const [name, a] of attrs) soup.set(name, { array: a.array, size: a.itemSize });
      if (soup.get('position')?.size !== 3) continue;
      base.computeBoundingBox();
      const box = base.boundingBox!;
      floor = Math.min(floor, box.min.y);
      const sizes = new Map([...soup].map(([name, a]) => [name, a.size]));
      this.parts.push({ mesh: m, base, soup: weld(soup), sizes, min: box.min.clone(), max: box.max.clone(), shown: null });
    }
    for (const o of rigid) {
      const g = (o as THREE.Mesh).geometry;
      g.computeBoundingBox();
      const b = g.boundingBox!;
      o.updateMatrix();
      const corners: THREE.Vector3[] = [];
      for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) corners.push(new THREE.Vector3(x, y, z).applyMatrix4(o.matrix));
      this.rigid.push({ o, at: o.position.clone(), corners });
    }
    this.fit = { ...fit, floor: Number.isFinite(floor) ? floor : 0 };
  }

  /** Shows these dents (none: the body as built). */
  show(dents: readonly Dent[]): void {
    const t0 = performance.now();
    const field = dents.length ? new DentField(dents, this.fit) : null;
    const s = this.stats;
    s.vertices = s.base = s.moved = s.most = 0;
    for (const p of this.parts) {
      p.shown?.dispose();
      p.shown = null;
      p.mesh.geometry = p.base;
      const count = p.base.getAttribute('position').count;
      s.base += count;
      if (!field || !field.touches(p.min, p.max)) {
        s.vertices += count;
        continue;
      }
      const budget = Math.max(MIN_TRIS, (BUDGET * count) / 3);
      const fine = refine(p.soup, (ax, ay, az, bx, by, bz) => field.split(ax, ay, az, bx, by, bz), budget);
      const pressed = field.press(fine);
      if (!pressed.moved) {
        s.vertices += count;
        continue;
      }
      const pos = fine.attrs.get('position')!;
      const g = new THREE.BufferGeometry();
      for (const [name, array] of fine.attrs) g.setAttribute(name, new THREE.BufferAttribute(array, p.sizes.get(name)!));
      g.userData.merged = true;
      g.computeBoundingSphere();
      p.mesh.geometry = g;
      p.shown = g;
      s.vertices += pos.length / 3;
      s.moved += pressed.moved;
      s.most = Math.max(s.most, pressed.most);
    }
    // lamps and plates keep their shape and go with the metal under them, as far as the
    // least pushed of their corners went: never into the dent, at worst a little proud of it
    for (const r of this.rigid) {
      r.o.position.copy(r.at);
      if (!field) continue;
      let best: { x: number; y: number; z: number } | null = null,
        least = Infinity;
      for (const c of [r.at, ...r.corners]) {
        const m = field.move(c.x, c.y, c.z);
        const len = Math.hypot(m.x, m.y, m.z);
        if (len < least) {
          least = len;
          best = { x: m.x, y: m.y, z: m.z };
        }
      }
      r.o.position.x += best!.x;
      r.o.position.y += best!.y;
      r.o.position.z += best!.z;
    }
    s.ms = performance.now() - t0;
  }

  /** The car is gone: its shapes go with it. */
  dispose(): void {
    for (const p of this.parts) {
      p.shown?.dispose();
      p.base.dispose();
    }
  }
}
