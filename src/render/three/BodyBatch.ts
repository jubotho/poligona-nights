import * as THREE from 'three';
import { BODIES } from '../../data/quality';
import { carSurface } from './carLook';
import { rests } from './Stage';

/**
 * The bodies of all cars, drawn together. A body is a mesh of its own shape (its car's:
 * `mergeStatic.ts`) and all of them have the one material (`carSurface`), so what a body
 * cost the page was never its triangles but being a draw call: its own buffers bound, its
 * place sent, the renderer's list of things to draw one longer. Here the bodies lie one
 * after the other in a few long buffers, pages (three's `BatchedMesh`: each body's place
 * in a texture, all that are in sight drawn at once), and a page is one draw call however
 * many of its bodies are shown. How long a page is: `BODIES` in `src/data/quality.ts`.
 *
 * A model is `adopt`ed once it is built: its bodies stay in the model, placed by it as
 * before, but are no longer drawn by it (they are on no layer). Each frame, after the
 * scene's matrices are worked out, `draw` shows the bodies of the models that are shown
 * and writes the place of those that moved: a model that rests (`Stage`) costs nothing.
 *
 * Only a body as it was built is drawn here. A crash makes a car's body its own again
 * (dents pressed into it, parts cut out of it, seen from both sides: `DentedBody.ts`), so
 * a car is taken back before its first damage is shown (`release` with `keep`) and draws
 * its body itself from then on, as every car did.
 *
 * While a body is in a page its geometry's arrays are the page's own (views of its
 * stretch): the page's copy is the only one, and a hundred bodies are not kept twice.
 * Nothing may write through them; a body taken back has arrays of its own again.
 *
 * The pages stand near the camera (`BODIES.anchor`) and each body's place is written from
 * there, not from the scene's origin: the graphics card works a place out in single
 * precision, which far from the origin is millimetres, and a body would be seen to swim.
 */

/** Bodies drawn together unless the page says `?bodies=off`: then every car draws its own, as before (to measure the one against the other, on a phone too). */
export function wantsBodyBatch(): boolean {
  return typeof location === 'undefined' || new URLSearchParams(location.search).get('bodies') !== 'off';
}

/** What a body's corners carry, and how many numbers each: a page is laid out so. */
const LAYOUT: Readonly<Record<string, number>> = { position: 3, normal: 3, color: 3, surface: 4, glow: 1 };
const NAMES = Object.keys(LAYOUT);
/** A stretch left by a body gone is given to a body up to this much smaller (the rest of it is not drawn). */
const LOOSE = 1.125;

const attr = (g: THREE.BufferGeometry, name: string): THREE.BufferAttribute => g.getAttribute(name) as THREE.BufferAttribute;

/** Whether a mesh is a body that can lie in a page: as `mergeStatic` built it, its geometry its model's own. */
function fits(mesh: THREE.Mesh): boolean {
  if (mesh.material !== carSurface() || mesh.renderOrder !== 0) return false;
  const g = mesh.geometry;
  if (g.index || !g.userData.merged || Object.keys(g.attributes).length !== NAMES.length) return false;
  for (const name of NAMES) {
    const a = g.getAttribute(name) as THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined;
    if (!a || 'isInterleavedBufferAttribute' in a || a.itemSize !== LAYOUT[name] || a.normalized || !(a.array instanceof Float32Array)) return false;
  }
  const n = attr(g, 'position').count;
  return n > 0 && n <= BODIES.page;
}

/** One long buffer of bodies: one draw call. */
class Page {
  readonly mesh: THREE.BatchedMesh;
  /** Each stretch of the page: the corner it starts at and how many it holds. */
  private readonly starts: number[] = [];
  private readonly sizes: number[] = [];
  /** The stretches no body lies in, by how many corners they hold. */
  private readonly free = new Map<number, number[]>();
  /** The corners given out so far, from the page's start. */
  private used = 0;
  /** The bodies in it, those of them in sight this frame, and the frames it has stood empty. */
  held = 0;
  shown = 0;
  idle = 0;

  constructor() {
    const m = new THREE.BatchedMesh(BODIES.most, BODIES.page, 0, carSurface(false, true));
    // which bodies are in sight is their models' to say (`Sight`), and nothing see-through is here to be sorted
    m.perObjectFrustumCulled = false;
    m.sortObjects = false;
    m.frustumCulled = false;
    // never looked at, as nothing culls the page: without one three goes through every corner to make it
    m.boundingSphere = new THREE.Sphere();
    // it stands at the scene's origin for good: every body brings its own place
    m.matrixAutoUpdate = false;
    m.visible = false;
    this.mesh = m;
  }

  /** A stretch with this shape copied into it, and a place among the page's bodies (not shown yet); null: no room here. */
  take(g: THREE.BufferGeometry): { slot: number; id: number } | null {
    if (this.held >= BODIES.most) return null;
    const n = attr(g, 'position').count;
    let slot = this.left(n);
    if (slot !== undefined) this.mesh.setGeometryAt(slot, g);
    else {
      if (this.used + n > BODIES.page) return null;
      slot = this.mesh.addGeometry(g);
      if (!this.sizes.length) {
        for (const name of NAMES) {
          const a = attr(this.mesh.geometry, name);
          // a page's numbers are sent again a stretch at a time, as bodies come
          a.setUsage(THREE.DynamicDrawUsage);
          // sent whole the first time: the stretches noted till then are not sent once more with the next body
          a.onUpload(() => a.clearUpdateRanges());
        }
      }
      this.starts[slot] = this.used;
      this.sizes[slot] = n;
      this.used += n;
    }
    const id = this.mesh.addInstance(slot);
    this.mesh.setVisibleAt(id, false);
    this.held++;
    this.idle = 0;
    return { slot, id };
  }

  /** A stretch left by a body gone that holds `n` corners: one of just that many, else the smallest not much longer. */
  private left(n: number): number | undefined {
    const same = this.free.get(n)?.pop();
    if (same !== undefined) return same;
    let best = Infinity;
    for (const [size, list] of this.free) if (list.length && size > n && size <= n * LOOSE && size < best) best = size;
    return this.free.get(best)?.pop();
  }

  /** The body is gone from the page: its stretch waits for the next one of its size. */
  give(slot: number, id: number): void {
    this.mesh.deleteInstance(id);
    const n = this.sizes[slot]!;
    let list = this.free.get(n);
    if (!list) this.free.set(n, (list = []));
    list.push(slot);
    this.held--;
  }

  /** The body's arrays from now on: the page's own numbers of its stretch, nothing copied. */
  lend(slot: number, g: THREE.BufferGeometry): void {
    const from = this.starts[slot]!,
      n = attr(g, 'position').count;
    for (const name of NAMES) {
      const a = attr(g, name);
      a.array = (attr(this.mesh.geometry, name).array as Float32Array).subarray(from * a.itemSize, (from + n) * a.itemSize);
    }
  }
}

interface Body {
  mesh: THREE.Mesh;
  page: Page;
  /** Its stretch of the page, and its place among the page's bodies. */
  slot: number;
  id: number;
  /** Drawn in the last frame. */
  on: boolean;
  /** Where the pages stood (which time they were stood) when its place was last written. */
  stood: number;
  /** It hangs deeper in its model than right under the root: what is between may be hidden. */
  deep: boolean;
}

interface Owner {
  bodies: Body[];
  /** The model was shown in the last frame. */
  seen: boolean;
}

export class BodyBatch {
  readonly group = new THREE.Group();
  private readonly pages: Page[] = [];
  private readonly owners = new Map<THREE.Object3D, Owner>();
  /** The last frame: the bodies drawn here, the draw calls they were (pages with a body in sight), and the pages there are. */
  stats = { bodies: 0, calls: 0, pages: 0 };
  /** How many times the pages were stood anew near the camera. */
  private stood = 0;
  private readonly place = new THREE.Matrix4();

  /** From now on the model's bodies are drawn here, not by the model. */
  adopt(root: THREE.Object3D): void {
    const bodies: Body[] = [];
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !fits(mesh)) return;
      const at = this.take(mesh.geometry);
      at.page.lend(at.slot, mesh.geometry);
      mesh.layers.disableAll();
      bodies.push({ mesh, ...at, on: false, stood: -1, deep: mesh.parent !== root });
    });
    if (bodies.length) this.owners.set(root, { bodies, seen: false });
  }

  /** Room for a shape in the first page that has any, or in a new one. */
  private take(g: THREE.BufferGeometry): { page: Page; slot: number; id: number } {
    for (const page of this.pages) {
      const at = page.take(g);
      if (at) return { page, ...at };
    }
    // a page that stands empty is cut into the stretches of bodies gone: the new one takes its place, not a place beside it
    const empty = this.pages.findIndex((p) => !p.held);
    if (empty >= 0) this.drop(empty);
    const page = new Page();
    this.pages.push(page);
    this.group.add(page.mesh);
    return { page, ...page.take(g)! };
  }

  private drop(at: number): void {
    const [page] = this.pages.splice(at, 1);
    this.group.remove(page!.mesh);
    page!.mesh.dispose();
  }

  /**
   * A body drawn by its own car (a damaged one) has another program than the pages have, and
   * no car needs it before the first crash: it is made ready here, before the play begins,
   * or that crash's frame would wait for it. `scene`: its lights, fog and surroundings say which program.
   */
  warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    const g = new THREE.BufferGeometry();
    for (const name of NAMES) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(3 * LAYOUT[name]!), LAYOUT[name]!));
    renderer.compile(new THREE.Mesh(g, carSurface()), camera, scene);
    g.dispose();
  }

  /**
   * The model's bodies are no longer drawn here: the model is gone, or (`keep`) it draws
   * them itself from now on, each with arrays of its own again.
   */
  release(root: THREE.Object3D, keep = false): void {
    const o = this.owners.get(root);
    if (!o) return;
    this.owners.delete(root);
    for (const b of o.bodies) {
      if (keep) {
        for (const name of NAMES) {
          const a = attr(b.mesh.geometry, name);
          a.array = (a.array as Float32Array).slice();
        }
        b.mesh.layers.set(0);
      }
      b.page.give(b.slot, b.id);
    }
  }

  /** After the models are posed and the scene's matrices worked out: the bodies of the models that are shown, where they are now. */
  draw(camera: THREE.Camera): void {
    // the pages stand near the camera; when it has gone far from them they are stood anew, and every place is written again
    const eye = camera.matrixWorld.elements,
      at = this.group.position;
    if (!this.stood || Math.abs(eye[12]! - at.x) > BODIES.anchor || Math.abs(eye[14]! - at.z) > BODIES.anchor) {
      at.set(Math.round(eye[12]!), 0, Math.round(eye[14]!));
      this.group.updateMatrixWorld(true);
      this.stood++;
    }
    for (const p of this.pages) p.shown = 0;
    let bodies = 0;
    for (const [root, o] of this.owners) {
      const seen = shown(root, null);
      if (!seen && !o.seen) continue;
      // one that rests is where it was when its place was last written
      const moved = seen && (!o.seen || !rests(root));
      for (const b of o.bodies) {
        const on = seen && b.mesh.visible && (!b.deep || shown(b.mesh.parent, root));
        const batch = b.page.mesh;
        if (on !== b.on) batch.setVisibleAt(b.id, on);
        if (on && (moved || !b.on || b.stood !== this.stood)) {
          const m = this.place.copy(b.mesh.matrixWorld).elements;
          m[12]! -= at.x;
          m[14]! -= at.z;
          batch.setMatrixAt(b.id, this.place);
          b.stood = this.stood;
        }
        b.on = on;
        if (!on) continue;
        b.page.shown++;
        bodies++;
      }
      o.seen = seen;
    }
    let calls = 0;
    for (let i = this.pages.length - 1; i >= 0; i--) {
      const p = this.pages[i]!;
      p.mesh.visible = p.shown > 0;
      if (p.shown) calls++;
      if (p.held) p.idle = 0;
      // long empty: its memory back
      else if (++p.idle > BODIES.idle) this.drop(i);
    }
    this.stats.bodies = bodies;
    this.stats.calls = calls;
    this.stats.pages = this.pages.length;
  }
}

/** The object and everything above it, up to `root` (not `root` itself; null: all the way up), are visible. */
function shown(o: THREE.Object3D | null, root: THREE.Object3D | null): boolean {
  for (; o && o !== root; o = o.parent) if (!o.visible) return false;
  return true;
}
