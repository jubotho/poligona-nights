import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { PEOPLE_MODELS, REAL_PEOPLE } from '../../data/people';
import type { BodyId, ClipId, Gait } from '../../data/people';
import { riderBones, seatRider } from './riderPose';
import type { Ride, RiderBones } from './riderPose';
import { rest, Stage } from './Stage';
import { inPalm, poseThrow, putBack, throwBones } from './throwBody';
import type { ThrowBones } from './throwBody';
import type { Held } from './Throwers3D';
import { clothOf, makeGarment, under } from './clothes';
import type { Garment } from './clothes';
import { GARMENT_BY_ID } from '../../data/clothes';
import { MOTORBIKES } from '../../data/bikes';
import type { FlingPhase } from '../../entities/Fling';

/**
 * Real people: rigged bodies with recorded animation for the
 * people nearest the camera; everyone further stays a box (Batches.ts). Each person is one
 * skinned mesh with one material (its textures are one atlas): one draw call each. All
 * bodies share one skeleton, so one set of clips drives every body; a clip's hip height
 * is fitted to the body (a child's legs are shorter). View only: the simulation gives the
 * position, heading and speed, and this picks and blends the gait from the speed.
 */

/** Real people unless the page asks for boxes only (`?people=0`, to compare or on a weak device). */
export function wantsRealPeople(): boolean {
  return typeof location === 'undefined' || new URLSearchParams(location.search).get('people') !== '0';
}

const GAITS: Gait[] = ['idle', 'walk', 'run', 'talk'];

interface Body {
  scene: THREE.Object3D;
  clips: Record<Gait, THREE.AnimationClip>;
  /** The clip speeds (m/s) of walking and running. */
  walkSpeed: number;
  runSpeed: number;
  /** The body's own heading in the scene's x/z plane (radians, atan2(z, x)). */
  facing: number;
  /** Its arms alone, for the hero's own eyes (made the first time they look through them). */
  arms?: THREE.BufferGeometry;
  /** The clothes made to fit it so far, by id. */
  garments: Map<string, Garment>;
}

/** A piece of clothing someone wears (`CLOTHES`), in its own colour or another. */
export interface Wear {
  id: string;
  color?: string;
}

/** Where a person is and how they move, this frame. */
export interface Motion {
  /** Scene metres; `y` is the ground under the feet (plus a jump). */
  x: number;
  y: number;
  z: number;
  /** The simulation's heading (0 = east, clockwise on the map). */
  angle: number;
  /** m/s over the ground. */
  speed: number;
  talking: boolean;
  /** In the air: the pose holds. */
  air: boolean;
  indoor: boolean;
  /** Riding a motorbike: sat on it (riderPose.ts) in place of standing where `x / y / z` say. */
  ride: Ride | null;
  /** Thrown off one (entities/Fling.ts): the phase, and how long it has lasted (s). */
  fling: { phase: FlingPhase; t: number } | null;
  /** What they hold and how (Throwers3D.ts); through the hero's own eyes only the arms are drawn, on the camera. */
  held: Held | null;
}

/** One person wanting to be drawn real this frame (reused from frame to frame). */
export interface Candidate {
  key: object;
  body: BodyId;
  /** Metres from the player. */
  dist: number;
  m: Motion;
  /** In the camera's sight this frame, all of them or a part (set by whoever offers them). */
  seen: boolean;
  /** Set by `draw`: drawn real this frame (so not as boxes). */
  real: boolean;
}

export class RealPerson {
  readonly root: THREE.Object3D;
  readonly mixer: THREE.AnimationMixer;
  readonly actions: Record<Gait, THREE.AnimationAction>;
  readonly weights: Record<Gait, number> = { idle: 1, walk: 0, run: 0, talk: 0 };
  /** Time since the mixer last ran (skipped frames far away). */
  acc = 0;
  used = 0;
  /** Frames posed (spread by `n`, so those animated every 2nd or 3rd frame take turns). */
  ticks: number;
  /** The bones holding and throwing turn, found the first time something is held (null: not this skeleton). */
  throws: ThrowBones | null | undefined;
  private readonly skin: THREE.SkinnedMesh;
  private readonly whole: THREE.BufferGeometry;
  /** What is drawn of the body: all of it, or what its clothes leave. */
  private seen: THREE.BufferGeometry;
  /** The clothes on it: a mesh each, on the same bones. */
  private clothes: THREE.SkinnedMesh[] = [];
  private worn = '';
  /**
   * Its mixer has posed it for whoever wears it now. One that has not been (new, back from
   * the pool or from out of sight) is posed in its first frame whatever its turn, in the
   * air and frozen too: it would stand in its bind pose, or as someone else stood.
   */
  posed = false;
  /** The bones a rider's pose turns, found the first time they ride (null: not this skeleton). */
  bones: RiderBones | null | undefined;
  constructor(
    readonly body: BodyId,
    b: Body,
    readonly n: number,
  ) {
    this.ticks = n;
    this.root = cloneSkinned(b.scene);
    let skin: THREE.SkinnedMesh | undefined;
    this.root.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) skin = o as THREE.SkinnedMesh;
    });
    this.skin = skin!;
    this.whole = this.seen = this.skin.geometry;
    this.mixer = new THREE.AnimationMixer(this.root);
    const a = {} as Record<Gait, THREE.AnimationAction>;
    for (const g of GAITS) {
      a[g] = this.mixer.clipAction(b.clips[g]);
      a[g].play();
      a[g].setEffectiveWeight(g === 'idle' ? 1 : 0);
    }
    // people standing about do not breathe in step
    a.idle.time = (n * 2.371) % b.clips.idle.duration;
    a.talk.time = (n * 5.13) % b.clips.talk.duration;
    this.actions = a;
  }

  /** Draw all of it, or its arms alone (the hero through their own eyes). */
  show(b: Body, armsOnly: boolean): void {
    const geo = armsOnly ? (b.arms ??= armsOf(this.skin, this.whole)) : this.seen;
    if (this.skin.geometry !== geo) this.skin.geometry = geo;
    for (const c of this.clothes) c.visible = !armsOnly;
  }

  /** Put these clothes on it, and take off any others. */
  dress(b: Body, wears: Wear[]): void {
    const key = wears.map((w) => `${w.id} ${w.color ?? ''}`).join();
    if (key === this.worn) return;
    this.worn = key;
    for (const c of this.clothes) {
      c.removeFromParent();
      (c.material as THREE.Material).dispose();
    }
    if (this.seen !== this.whole) this.seen.dispose();
    const on = wears.map((w) => {
      let g = b.garments.get(w.id);
      if (!g) b.garments.set(w.id, (g = makeGarment(this.skin, this.whole, GARMENT_BY_ID.get(w.id)!)));
      return g;
    });
    this.seen = on.length ? under(this.whole, on) : this.whole;
    this.clothes = on.map((g, i) => {
      const mesh = new THREE.SkinnedMesh(g.geometry, clothOf(g.def, wears[i]!.color));
      mesh.position.copy(this.skin.position);
      mesh.quaternion.copy(this.skin.quaternion);
      mesh.scale.copy(this.skin.scale);
      mesh.frustumCulled = this.skin.frustumCulled;
      mesh.bind(this.skin.skeleton, this.skin.bindMatrix);
      this.skin.parent!.add(mesh);
      return mesh;
    });
  }
}

export class RealPeople {
  /** The bodies hang here. A `Stage`: one that is not drawn (out of sight, waiting for its turn) costs the frame nothing. */
  readonly group: THREE.Group = new Stage();
  private bodies = new Map<BodyId, Body>();
  private views = new Map<object, RealPerson>();
  private free = new Map<BodyId, RealPerson[]>();
  /** People of each body made and not yet thrown away (a body in use is never unloaded). */
  private live = new Map<BodyId, number>();
  private loading = new Set<BodyId>();
  private wanted = new Map<BodyId, number>();
  private readonly loader = new GLTFLoader();
  private readonly textures = new THREE.TextureLoader();
  private readonly clips = new Map<ClipId, Promise<THREE.AnimationClip>>();
  /** The atlas of the hero's body and of everyone else's. */
  private readonly heroSize: number;
  private readonly crowdSize: number;
  /** A body that would not load: when to try again (seconds, `now()`), and how many tries failed. */
  private broken = new Map<BodyId, { at: number; tries: number }>();
  /** The clips: being loaded, and if they would not load, when to try again and how many tries failed. */
  private clipsLoading = false;
  private clipsBroken = { at: 0, tries: 0 };
  private made = 0;
  private frame = 0;
  /** The clips are in: bodies can come. */
  ready = false;
  failed = '';
  readonly near: number;
  readonly max: number;
  private readonly minEvery: number;
  private readonly maxLoaded: number;
  /** The crowd wears the light meshes. */
  private readonly light: boolean;
  /** Drawn real / animated this frame; bodies loaded now; bytes those take. */
  stats = { shown: 0, animated: 0, bodies: 0, bytes: 0, loadMs: 0 };

  /** `sharp`: every body with the hero's atlas (the people lab). `light`: the crowd in its light meshes (as the device has it, unless said). */
  constructor(phone: boolean, sharp = false, light = phone ? REAL_PEOPLE.light.phone : REAL_PEOPLE.light.computer) {
    this.light = light;
    this.near = phone ? REAL_PEOPLE.near.phone : REAL_PEOPLE.near.computer;
    this.max = phone ? REAL_PEOPLE.max.phone : REAL_PEOPLE.max.computer;
    this.minEvery = phone ? REAL_PEOPLE.minEvery.phone : REAL_PEOPLE.minEvery.computer;
    this.maxLoaded = phone ? REAL_PEOPLE.loaded.phone : REAL_PEOPLE.loaded.computer;
    this.heroSize = phone ? REAL_PEOPLE.atlas.phone : REAL_PEOPLE.atlas.computer;
    // the lab looks closely at every body: all at the hero's sharpness
    this.crowdSize = sharp ? this.heroSize : Math.min(this.heroSize, REAL_PEOPLE.atlas.crowd);
    this.loadClips();
  }

  /**
   * The clips first (every body plays them), then the hero; every other body when someone
   * near needs it. Asked again each frame until they are in: one that would not load is
   * tried again later (`REAL_PEOPLE.retry`), or one bad moment would leave everyone a box.
   */
  private loadClips(): void {
    if (this.ready || this.clipsLoading || now() < this.clipsBroken.at) return;
    this.clipsLoading = true;
    const t0 = performance.now();
    const ids = [...new Set(Object.values(REAL_PEOPLE.clips).flatMap((set) => Object.values(set)))];
    Promise.all(ids.map((id) => this.clip(id)))
      .then(() => {
        for (const id of ids) this.stats.bytes += PEOPLE_MODELS.clips[id].bytes;
        this.stats.loadMs = Math.round(performance.now() - t0);
        this.ready = true;
        this.failed = '';
        this.want(REAL_PEOPLE.hero);
      })
      .catch((e: unknown) => {
        const tries = ++this.clipsBroken.tries;
        this.clipsBroken.at = now() + retryAfter(tries);
        this.fail(e);
      })
      .finally(() => (this.clipsLoading = false));
  }

  private fail(e: unknown): void {
    this.failed = String(e);
    console.warn('real people:', e);
  }

  /** A clip, loaded once; one that would not load is forgotten, so the next ask loads it again. */
  private clip(id: ClipId): Promise<THREE.AnimationClip> {
    let c = this.clips.get(id);
    if (!c) {
      const p = (c = this.loader.loadAsync(REAL_PEOPLE.dir + PEOPLE_MODELS.clips[id].file).then((g) => g.animations[0]!));
      this.clips.set(id, p);
      p.catch(() => {
        if (this.clips.get(id) === p) this.clips.delete(id);
      });
    }
    return c;
  }

  /** The body if it is loaded; if not, it starts loading (a few at a time) and its people stay boxes meanwhile. */
  private want(id: BodyId): Body | null {
    this.wanted.set(id, this.frame);
    const b = this.bodies.get(id);
    if (b || !this.ready || this.loading.has(id) || this.loading.size >= 4) return b ?? null;
    // one that failed waits longer each time (a missing file, a phone out of signal), and is never given up on
    const broken = this.broken.get(id);
    if (broken && now() < broken.at) return null;
    this.loading.add(id);
    const size = this.sizeOf(id);
    loadBody(id, size, this.lightOf(id), this.loader, this.textures, (c) => this.clip(c))
      .then((body) => {
        this.bodies.set(id, body);
        this.broken.delete(id);
        this.failed = '';
        this.stats.bytes += this.bytesOf(id);
        this.unloadSome();
      })
      .catch((e: unknown) => {
        const tries = (broken?.tries ?? 0) + 1;
        this.broken.set(id, { at: now() + retryAfter(tries), tries });
        this.fail(e);
      })
      .finally(() => this.loading.delete(id));
    return null;
  }

  private sizeOf(id: BodyId): number {
    return id === REAL_PEOPLE.hero ? this.heroSize : this.crowdSize;
  }

  /** Whether this body is worn as its light mesh: the crowd's where the device has it so, never the hero's. */
  private lightOf(id: BodyId): boolean {
    return this.light && id !== REAL_PEOPLE.hero;
  }

  /** What a loaded body took to download. */
  private bytesOf(id: BodyId): number {
    const m = PEOPLE_MODELS.bodies[id];
    return (this.lightOf(id) ? m.light.bytes : m.bytes.glb) + m.bytes.atlas[atlasOf(this.sizeOf(id))];
  }

  /** One frame passed: for a page that poses people itself and never calls `draw` (the people lab). */
  tick(): void {
    this.frame++;
    this.loadClips();
  }

  /** Over the limit: the bodies nobody has needed for longest, and nobody wears, are let go. */
  private unloadSome(): void {
    const idle = [...this.bodies.keys()]
      .filter((id) => !this.live.get(id) && this.frame - (this.wanted.get(id) ?? 0) > 60)
      .sort((a, b) => (this.wanted.get(a) ?? 0) - (this.wanted.get(b) ?? 0));
    while (this.bodies.size > this.maxLoaded && idle.length) {
      const id = idle.shift()!;
      const b = this.bodies.get(id)!;
      b.scene.traverse((o) => {
        const s = o as THREE.SkinnedMesh;
        if (!s.isSkinnedMesh) return;
        s.geometry.dispose();
        b.arms?.dispose();
        for (const g of b.garments.values()) g.geometry.dispose();
        const mat = s.material as THREE.MeshLambertMaterial;
        mat.map?.dispose();
        mat.dispose();
      });
      this.bodies.delete(id);
      for (const p of this.free.get(id) ?? []) {
        this.group.remove(p.root);
        p.root.traverse((o) => (o as THREE.SkinnedMesh).skeleton?.dispose());
      }
      this.free.delete(id);
      this.stats.bytes -= this.bytesOf(id);
    }
    this.stats.bodies = this.bodies.size;
  }

  /**
   * The people of this frame: the nearest `max` within `near` are drawn real (and marked
   * `real`), everyone else is left to the boxes, as is anyone whose body is still loading.
   * One of the nearest whom the camera does not see keeps their place among them, and their
   * body loaded, but is neither posed nor drawn: turning round costs nothing, and the people
   * behind one's back cost nothing either. `dt` is the view's time since last frame.
   */
  draw(cands: Candidate[], count: number, dt: number): void {
    this.frame++;
    this.stats.shown = this.stats.animated = 0;
    this.stats.bodies = this.bodies.size;
    this.loadClips();
    if (!this.ready) return;
    const list = cands.slice(0, count).sort((a, b) => a.dist - b.dist);
    let n = 0,
      shown = 0;
    for (const c of list) {
      c.real = false;
      if (n >= this.max || c.dist >= this.near || this.want(c.body) === null) continue;
      n++;
      if (!c.seen) continue;
      c.real = true;
      shown++;
      let p = this.views.get(c.key);
      if (p && p.body !== c.body) {
        this.giveBack(p);
        p = undefined;
      }
      if (!p) this.views.set(c.key, (p = this.take(c.body)));
      // not drawn last frame (new, back in sight, worn by someone else before): posed now, whatever its turn
      if (p.used !== this.frame - 1) p.posed = false;
      p.used = this.frame;
      this.pose(p, c, dt);
    }
    this.stats.shown = shown;
    // those not drawn this frame wait hidden for a while, then go back to the pool
    for (const [key, p] of this.views) {
      if (p.used === this.frame) continue;
      hide(p.root);
      if (this.frame - p.used > 120) {
        this.views.delete(key);
        this.giveBack(p);
      }
    }
  }

  /** One body and how it moves, and what it holds. Also used by the people lab (peopleLab.ts). */
  pose(p: RealPerson, c: Candidate, dt: number): void {
    const b = this.bodies.get(p.body)!;
    const m = c.m,
      h = m.held;
    if (p.throws) putBack(p.throws);
    p.show(b, !!h?.eyes);
    this.poseClip(p, b, c, dt);
    if (!h || m.ride || m.fling) return;
    if (p.throws === undefined) p.throws = throwBones(p.root);
    if (!p.throws) return;
    const r = p.root,
      f = h.frame;
    if (h.eyes) {
      r.quaternion.setFromRotationMatrix(basis.makeBasis(f.fwd, f.up, f.right)).multiply(tq.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, b.facing));
      r.position.copy(f.feet);
      r.scale.setScalar(f.size);
    }
    poseThrow(r, p.throws, f, h.motion.pose, !h.eyes && !m.air && m.speed < REAL_PEOPLE.still);
  }

  private poseClip(p: RealPerson, b: Body, c: Candidate, dt: number): void {
    const m = c.m;
    const r = p.root;
    r.visible = true;
    rest(r, false);
    if (m.ride) {
      // on a motorbike: standing still underneath, sat on it every frame (it leans and steers)
      for (const g of GAITS) p.actions[g].setEffectiveWeight((p.weights[g] = g === 'idle' ? 1 : 0));
      p.mixer.update(dt);
      p.acc = 0;
      p.posed = true;
      if (p.bones === undefined) p.bones = riderBones(r);
      if (p.bones) seatRider(r, p.bones, b.facing, m.ride);
      this.stats.animated++;
      return;
    }
    r.position.set(m.x, m.y, m.z);
    // upright (a rider's pose tilts the whole body with the bike)
    r.rotation.set(0, b.facing - m.angle, 0);
    const size = REAL_PEOPLE.scale * (m.indoor ? REAL_PEOPLE.indoorScale : 1);
    r.scale.setScalar(size);
    if (m.fling) tumble(r, m, size);
    if (m.air) {
      // the pose holds in a jump (or frozen in ice), and goes on from there on landing
      p.acc = 0;
      if (!p.posed) {
        p.mixer.update(0);
        p.posed = true;
      }
      return;
    }
    p.acc += dt;
    // further away, the pose is worked out less often (but at once for a body that has none of its own yet)
    const every = Math.max(this.minEvery, c.dist < REAL_PEOPLE.fullRate ? 1 : c.dist < REAL_PEOPLE.fullRate * 2 ? 2 : 3);
    if (++p.ticks % every !== 0 && p.posed) return;
    const step = p.acc;
    p.acc = 0;
    this.stats.animated++;
    const s = m.speed;
    // the gait from the speed: standing, walking and running blend into each other
    const run = Math.min(1, Math.max(0, (s - REAL_PEOPLE.runFrom) / REAL_PEOPLE.blend + 0.5));
    const target: Record<Gait, number> = m.talking
      ? { idle: 0, walk: 0, run: 0, talk: 1 }
      : s < REAL_PEOPLE.still
        ? { idle: 1, walk: 0, run: 0, talk: 0 }
        : { idle: 0, walk: 1 - run, run, talk: 0 };
    const k = Math.min(1, step / REAL_PEOPLE.fade);
    for (const g of GAITS) {
      p.weights[g] += (target[g] - p.weights[g]) * k;
      p.actions[g].setEffectiveWeight(p.weights[g]);
    }
    // walking and running share one step cycle, so their feet stay in step while they blend
    const clamp = (x: number): number => Math.min(REAL_PEOPLE.maxRate, Math.max(REAL_PEOPLE.minRate, x));
    const wd = b.clips.walk.duration,
      rd = b.clips.run.duration;
    // a bigger body takes longer strides: its feet keep to the ground at its own speed
    const cycles = (1 - run) * (clamp(s / (b.walkSpeed * size)) / wd) + run * (clamp(s / (b.runSpeed * size)) / rd);
    p.actions.walk.timeScale = cycles * wd;
    p.actions.run.timeScale = cycles * rd;
    p.mixer.update(step);
    p.posed = true;
  }

  /** The middle of a ball `r` m in radius in the right palm of `key`'s real body this frame (into `out`), null when it is not drawn real. */
  hand(key: object, r: number, out: THREE.Vector3): THREE.Vector3 | null {
    const p = this.views.get(key);
    if (!p?.throws || p.used !== this.frame || !p.root.visible) return null;
    return inPalm(p.throws.arms[1]![2], r, out);
  }

  /** A new person of this body for the lab, not tied to anyone in the game (null while it loads). */
  make(body: BodyId): RealPerson | null {
    return this.want(body) ? this.take(body) : null;
  }

  /** Dress a person of the lab. */
  dress(p: RealPerson, wears: Wear[]): void {
    p.dress(this.bodies.get(p.body)!, wears);
  }

  /** The lab is done with this person. */
  release(p: RealPerson): void {
    this.giveBack(p);
  }

  private take(body: BodyId): RealPerson {
    const p = this.free.get(body)?.pop() ?? new RealPerson(body, this.bodies.get(body)!, this.made++);
    if (!p.root.parent) this.group.add(p.root);
    this.live.set(body, (this.live.get(body) ?? 0) + 1);
    return p;
  }

  private giveBack(p: RealPerson): void {
    hide(p.root);
    this.live.set(p.body, (this.live.get(p.body) ?? 1) - 1);
    let list = this.free.get(p.body);
    if (!list) this.free.set(p.body, (list = []));
    if (list.length < 4 && this.bodies.has(p.body)) {
      list.push(p);
      return;
    }
    this.group.remove(p.root);
    p.mixer.stopAllAction();
    p.root.traverse((o) => (o as THREE.SkinnedMesh).skeleton?.dispose());
  }
}

/** Not drawn, and its bones left as they are until it is posed again. */
function hide(root: THREE.Object3D): void {
  root.visible = false;
  rest(root, true);
}

/** A body's arms alone: the triangles its arm and hand bones carry, over the same points. */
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

const basis = new THREE.Matrix4();
const fwdV = new THREE.Vector3(),
  sideV = new THREE.Vector3(),
  hipV = new THREE.Vector3(),
  tq = new THREE.Quaternion();

/**
 * Thrown off a motorbike: head over heels through the air, about the hips; on the road on
 * their back, feet first, sliding and lying; then up again, about the feet.
 */
function tumble(r: THREE.Object3D, m: Motion, size: number): void {
  const f = m.fling!;
  const T = MOTORBIKES.throw;
  const lying = Math.PI / 2;
  const tilt = f.phase === 'air' ? -f.t * 7 : f.phase === 'up' ? lying * (1 - Math.min(1, f.t / T.getUp)) : lying;
  // across the way they face, to their right
  fwdV.set(Math.cos(m.angle), 0, Math.sin(m.angle));
  sideV.set(-fwdV.z, 0, fwdV.x);
  tq.setFromAxisAngle(sideV, tilt);
  r.quaternion.premultiply(tq);
  if (f.phase === 'air') {
    // turned about the hips: the feet go round them
    const h = 0.9 * size;
    hipV.set(0, h, 0).applyQuaternion(tq);
    r.position.y += h - hipV.y;
    r.position.x -= hipV.x;
    r.position.z -= hipV.z;
  } else r.position.y += 0.14 * Math.sin(tilt);
}

/** The view's clock, seconds. */
const now = (): number => performance.now() / 1000;

/** Which of a body's atlases is `size` pixels wide: the computer's, or the phone's (the crowd's too). */
const atlasOf = (size: number): 'computer' | 'phone' => (size === REAL_PEOPLE.atlas.computer ? 'computer' : 'phone');

/** Seconds to wait before asking again for a file that would not load `tries` times. */
function retryAfter(tries: number): number {
  return Math.min(REAL_PEOPLE.retry.most, REAL_PEOPLE.retry.first * 2 ** (tries - 1));
}

async function loadBody(
  id: BodyId,
  size: number,
  light: boolean,
  loader: GLTFLoader,
  textures: THREE.TextureLoader,
  clip: (id: ClipId) => Promise<THREE.AnimationClip>,
): Promise<Body> {
  const m = PEOPLE_MODELS.bodies[id];
  const set = REAL_PEOPLE.clips[m.set]!;
  const [gltf, map, ...loaded] = await Promise.all([
    loader.loadAsync(REAL_PEOPLE.dir + (light ? m.light.file : m.files.glb)),
    textures.loadAsync(REAL_PEOPLE.dir + m.files.atlas[atlasOf(size)]),
    ...GAITS.map((g) => clip(set[g])),
  ]);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  // lit like the boxes were; the hair and lashes are cut out of the atlas's alpha
  const mat = new THREE.MeshLambertMaterial({ map, alphaTest: 0.5 });
  gltf.scene.traverse((o) => {
    const s = o as THREE.SkinnedMesh;
    if (s.isSkinnedMesh) s.material = mat;
  });
  // one measure for every gait (the set's standing hip height), so walking hips sit lower
  // than standing ones as recorded, and a gait change does not lift them
  const k = m.hips / PEOPLE_MODELS.clips[set.idle].rootY;
  const clips = {} as Record<Gait, THREE.AnimationClip>;
  GAITS.forEach((g, i) => (clips[g] = fitHips(loaded[i]!, k)));
  return {
    scene: gltf.scene,
    clips,
    // the clip's own speed, for this body's stride
    walkSpeed: PEOPLE_MODELS.clips[set.walk].speed * k,
    runSpeed: PEOPLE_MODELS.clips[set.run].speed * k,
    facing: m.facing,
    garments: new Map(),
  };
}

/** The clip with its hips lifted or lowered to this body's (a child's are lower). */
function fitHips(clip: THREE.AnimationClip, k: number): THREE.AnimationClip {
  if (Math.abs(k - 1) < 0.01) return clip;
  const c = clip.clone();
  for (const t of c.tracks) if (t.name.endsWith('.position')) for (let i = 0; i < t.values.length; i++) t.values[i]! *= k;
  return c;
}
