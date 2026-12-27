import * as THREE from 'three';
import { GARMENT_BY_ID, wearWord } from '../../data/clothes';
import type { Wear } from '../../data/clothes';
import { Tailor } from './Tailor';
import { clothOf, planOf, sewn, under } from './clothes';
import type { BodyPlan, Garment } from './clothes';

/** A mesh as others see it, and its arms alone, for the hero's own eyes (made the first time they look through them). */
interface Seen {
  whole: THREE.BufferGeometry;
  arms?: THREE.BufferGeometry;
}

/** A body in certain clothes: what is left to draw of it, and the garments over it. */
export interface Look {
  body: Seen;
  clothes: { seen: Seen; cloth: THREE.Material }[];
}

/** What was made to fit one body: its garments (null: being cut) and the looks put together of them, by what is worn. */
export class Fitting {
  readonly garments = new Map<string, Garment | null>();
  readonly looks = new Map<string, Look>();
  /** The meshes the looks draw: what each set of garments leaves of the body, and each garment. One in another colour is the same mesh. */
  readonly bodies = new Map<string, Seen>();
  readonly sewn = new Map<string, Seen>();
  plan: BodyPlan | null = null;

  constructor(
    readonly skin: THREE.SkinnedMesh,
    readonly body: THREE.BufferGeometry,
  ) {}

  dispose(): void {
    for (const s of [...this.bodies.values(), ...this.sewn.values()]) {
      if (s.whole !== this.body) s.whole.dispose();
      s.arms?.dispose();
    }
    for (const g of this.garments.values()) g?.geometry.dispose();
    this.bodies.clear();
    this.sewn.clear();
    this.looks.clear();
    this.garments.clear();
  }
}

/** What is kept under `key`, made the first time it is asked for. */
function kept<T>(map: Map<string, T>, key: string, make: () => T): T {
  let v = map.get(key);
  if (v === undefined) map.set(key, (v = make()));
  return v;
}

/**
 * Finds what a body looks like in the clothes someone wears: has each garment cut to it
 * once (`Tailor`, in a worker) and keeps every look put together, so a change of clothes
 * and everyone else in the same ones cost nothing.
 */
export class Dresser {
  private readonly tailor = new Tailor();
  /** One material for each garment in each colour, whoever wears it. */
  private readonly cloths = new Map<string, THREE.Material>();

  /** The look, or null while something of it is still being cut. */
  look(f: Fitting, wears: readonly Wear[]): Look | null {
    const key = wears.map(wearWord).join();
    const had = f.looks.get(key);
    if (had) return had;
    const on: Garment[] = [];
    let missing = false;
    for (const w of wears) {
      const g = f.garments.get(w.id);
      if (g) on.push(g);
      else missing = true;
      if (g !== undefined) continue;
      f.garments.set(w.id, null);
      this.tailor.cut((f.plan ??= planOf(f.skin, f.body)), GARMENT_BY_ID.get(w.id)!, (cut) => f.garments.set(w.id, sewn(cut)));
    }
    // cut on the page itself, it is there already: the next frame puts it on
    if (missing) return null;
    const look: Look = {
      body: kept(f.bodies, wears.map((w) => w.id).join(), () => ({ whole: on.length ? under(f.body, on) : f.body })),
      clothes: on.map((g, i) => ({ seen: kept(f.sewn, wears[i]!.id, () => ({ whole: g.geometry })), cloth: this.cloth(wears[i]!) })),
    };
    f.looks.set(key, look);
    return look;
  }

  private cloth(w: Wear): THREE.Material {
    return kept(this.cloths, wearWord(w), () => clothOf(GARMENT_BY_ID.get(w.id)!, w.color));
  }
}

/** Clothes on one person: a mesh each, on their body's own bones. */
export class Worn {
  private look: Look | null = null;
  private meshes: THREE.SkinnedMesh[] = [];
  /** The list last put on (the same list: nothing to do). */
  wears: readonly Wear[] | null = null;

  constructor(private readonly skin: THREE.SkinnedMesh) {}

  put(look: Look, wears: readonly Wear[]): void {
    this.wears = wears;
    if (look === this.look) return;
    this.look = look;
    for (const m of this.meshes) m.removeFromParent();
    const s = this.skin;
    this.meshes = look.clothes.map((c) => {
      const m = new THREE.SkinnedMesh(c.seen.whole, c.cloth);
      m.position.copy(s.position);
      m.quaternion.copy(s.quaternion);
      m.scale.copy(s.scale);
      m.frustumCulled = s.frustumCulled;
      m.bind(s.skeleton, s.bindMatrix);
      s.parent!.add(m);
      return m;
    });
  }

  /** Draw all of them, or the arms alone (the hero through their own eyes). */
  show(armsOnly: boolean): void {
    const l = this.look;
    if (!l) return;
    this.part(this.skin, l.body, armsOnly);
    l.clothes.forEach((c, i) => {
      const m = this.meshes[i]!;
      this.part(m, c.seen, armsOnly);
      // in the picture whenever the body is: the ball three.js would keep round a glove is where the hand was when first drawn
      m.boundingSphere = this.skin.boundingSphere;
    });
  }

  private part(mesh: THREE.SkinnedMesh, s: Seen, armsOnly: boolean): void {
    const geo = armsOnly ? (s.arms ??= armsOf(this.skin, s.whole)) : s.whole;
    if (mesh.geometry !== geo) mesh.geometry = geo;
  }
}

/** The arms alone of a body or a garment: the triangles its arm and hand bones carry, over the same points. */
function armsOf(skin: THREE.SkinnedMesh, whole: THREE.BufferGeometry): THREE.BufferGeometry {
  const arm = skin.skeleton.bones.map((b) => /_(UpperArm|Forearm|Hand)$/.test(b.name));
  const joints = whole.getAttribute('skinIndex'),
    weights = whole.getAttribute('skinWeight'),
    index = whole.getIndex()!;
  const carried = (i: number): boolean => {
    let w = 0;
    for (let k = 0; k < 4; k++) if (arm[joints.getComponent(i, k)]) w += weights.getComponent(i, k);
    return w > 0.5;
  };
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (t.every(carried)) kept.push(...t);
  }
  const geo = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(whole.attributes)) geo.setAttribute(name, a);
  geo.setIndex(kept);
  return geo;
}
