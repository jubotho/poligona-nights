import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { PEOPLE_MODELS, REAL_PEOPLE } from '../../data/people';
import type { BodyId, ClipId, Gait } from '../../data/people';

/**
 * Real people (prototype, `?people=1`): rigged bodies with recorded animation for the
 * people nearest the camera; everyone further stays a box (Batches.ts). Each person is one
 * skinned mesh with one material (its textures are one atlas): one draw call each. All
 * bodies share one skeleton, so one set of clips drives every body; a clip's hip height
 * is fitted to the body (a child's legs are shorter). View only: the simulation gives the
 * position, heading and speed, and this picks and blends the gait from the speed.
 */

/** `?people=1` on the page. */
export function wantsRealPeople(): boolean {
  return typeof location !== 'undefined' && new URLSearchParams(location.search).get('people') === '1';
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
}

/** One person wanting to be drawn real this frame (reused from frame to frame). */
export interface Candidate {
  key: object;
  body: BodyId;
  /** Metres from the player. */
  dist: number;
  m: Motion;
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
  constructor(
    readonly body: BodyId,
    b: Body,
    readonly n: number,
  ) {
    this.ticks = n;
    this.root = cloneSkinned(b.scene);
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
}

export class RealPeople {
  readonly group = new THREE.Group();
  private bodies = new Map<BodyId, Body>();
  private views = new Map<object, RealPerson>();
  private free = new Map<BodyId, RealPerson[]>();
  private made = 0;
  private frame = 0;
  ready = false;
  failed = '';
  readonly near: number;
  readonly max: number;
  private readonly minEvery: number;
  /** Drawn real / animated this frame; bytes loaded. */
  stats = { shown: 0, animated: 0, bytes: 0, loadMs: 0 };

  /** `ids`: the bodies to load (default: those the game's people and heroes use). */
  constructor(phone: boolean, ids?: BodyId[]) {
    this.near = phone ? REAL_PEOPLE.near.phone : REAL_PEOPLE.near.computer;
    this.max = phone ? REAL_PEOPLE.max.phone : REAL_PEOPLE.max.computer;
    this.minEvery = phone ? REAL_PEOPLE.minEvery.phone : REAL_PEOPLE.minEvery.computer;
    const used = new Set<BodyId>([REAL_PEOPLE.hero, ...REAL_PEOPLE.crowd, ...Object.values(REAL_PEOPLE.bodies).flat()]);
    this.load(ids ?? [...used], phone).catch((e: unknown) => {
      this.failed = String(e);
      console.warn('real people:', e);
    });
  }

  /** Loads the bodies (and the clips they use) from our own site. */
  async load(ids: BodyId[], phone: boolean): Promise<void> {
    const t0 = performance.now();
    const loader = new GLTFLoader();
    const textures = new THREE.TextureLoader();
    const size = phone ? REAL_PEOPLE.atlas.phone : REAL_PEOPLE.atlas.computer;
    const clips = new Map<ClipId, Promise<THREE.AnimationClip>>();
    const clip = (id: ClipId): Promise<THREE.AnimationClip> => {
      let c = clips.get(id);
      if (!c) clips.set(id, (c = loader.loadAsync(`${REAL_PEOPLE.dir}${id}.glb`).then((g) => g.animations[0]!)));
      return c;
    };
    await Promise.all(ids.map(async (id) => this.bodies.set(id, await loadBody(id, size, loader, textures, clip))));
    let bytes = 0;
    for (const id of ids) {
      const m = PEOPLE_MODELS.bodies[id];
      bytes += m.bytes.glb + (phone ? m.bytes.atlas.phone : m.bytes.atlas.computer);
    }
    for (const id of clips.keys()) bytes += PEOPLE_MODELS.clips[id].bytes;
    this.stats.bytes = bytes;
    this.stats.loadMs = Math.round(performance.now() - t0);
    this.ready = true;
  }

  /**
   * The people of this frame: the nearest `max` within `near` are drawn real (and marked
   * `real`), everyone else is left to the boxes. `dt` is the view's time since last frame.
   */
  draw(cands: Candidate[], count: number, dt: number): void {
    this.frame++;
    this.stats.shown = this.stats.animated = 0;
    if (!this.ready) return;
    const list = cands.slice(0, count).sort((a, b) => a.dist - b.dist);
    let n = 0;
    for (const c of list) {
      c.real = n < this.max && c.dist < this.near;
      if (!c.real) continue;
      n++;
      let p = this.views.get(c.key);
      if (p && p.body !== c.body) {
        this.giveBack(p);
        p = undefined;
      }
      if (!p) this.views.set(c.key, (p = this.take(c.body)));
      p.used = this.frame;
      this.pose(p, c, dt);
    }
    this.stats.shown = n;
    // those not drawn this frame wait hidden for a while, then go back to the pool
    for (const [key, p] of this.views) {
      if (p.used === this.frame) continue;
      p.root.visible = false;
      if (this.frame - p.used > 120) {
        this.views.delete(key);
        this.giveBack(p);
      }
    }
  }

  /** One body and how it moves. Also used by the people lab (peopleLab.ts). */
  pose(p: RealPerson, c: Candidate, dt: number): void {
    const b = this.bodies.get(p.body)!;
    const m = c.m;
    const r = p.root;
    r.visible = true;
    r.position.set(m.x, m.y, m.z);
    r.rotation.y = b.facing - m.angle;
    const size = REAL_PEOPLE.scale * (m.indoor ? REAL_PEOPLE.indoorScale : 1);
    r.scale.setScalar(size);
    if (m.air) {
      // the pose holds in a jump, and goes on from there on landing
      p.acc = 0;
      return;
    }
    p.acc += dt;
    // further away, the pose is worked out less often
    const every = Math.max(this.minEvery, c.dist < REAL_PEOPLE.fullRate ? 1 : c.dist < REAL_PEOPLE.fullRate * 2 ? 2 : 3);
    if (++p.ticks % every !== 0) return;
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
  }

  /** A new person of this body for the lab, not tied to anyone in the game. */
  make(body: BodyId): RealPerson | null {
    return this.ready ? this.take(body) : null;
  }

  private take(body: BodyId): RealPerson {
    const p = this.free.get(body)?.pop() ?? new RealPerson(body, this.bodies.get(body)!, this.made++);
    if (!p.root.parent) this.group.add(p.root);
    return p;
  }

  private giveBack(p: RealPerson): void {
    p.root.visible = false;
    let list = this.free.get(p.body);
    if (!list) this.free.set(p.body, (list = []));
    if (list.length < 8) {
      list.push(p);
      return;
    }
    this.group.remove(p.root);
    p.mixer.stopAllAction();
    p.root.traverse((o) => (o as THREE.SkinnedMesh).skeleton?.dispose());
  }
}

async function loadBody(
  id: BodyId,
  size: number,
  loader: GLTFLoader,
  textures: THREE.TextureLoader,
  clip: (id: ClipId) => Promise<THREE.AnimationClip>,
): Promise<Body> {
  const m = PEOPLE_MODELS.bodies[id];
  const set = REAL_PEOPLE.clips[m.set]!;
  const [gltf, map, ...loaded] = await Promise.all([
    loader.loadAsync(`${REAL_PEOPLE.dir}${id}.glb`),
    textures.loadAsync(`${REAL_PEOPLE.dir}${id}.${size}.webp`),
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
  };
}

/** The clip with its hips lifted or lowered to this body's (a child's are lower). */
function fitHips(clip: THREE.AnimationClip, k: number): THREE.AnimationClip {
  if (Math.abs(k - 1) < 0.01) return clip;
  const c = clip.clone();
  for (const t of c.tracks) if (t.name.endsWith('.position')) for (let i = 0; i < t.values.length; i++) t.values[i]! *= k;
  return c;
}
