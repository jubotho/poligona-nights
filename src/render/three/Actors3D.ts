import { openTo } from '../../entities/ownership';
import { TEXT } from '../../data/text';
import * as THREE from 'three';
import type { Slot } from '../../game/Slot';
import { JOB_MARK } from '../../data/jobs';
import { BOOTH } from '../../data/booths';
import { WORLD_CONFIG } from '../../data/world';
import type { Booth, Pickup } from '../../entities/Entity';
import type { Npc } from '../../entities/Npc';
import type { Vehicle } from '../../entities/Vehicle';
import { M, clamp01, damp } from '../../core/math';
import { MOTORBIKES } from '../../data/bikes';
import { bikeLean, wheelieOf } from '../../entities/bikeRide';
import type { FlingPhase } from '../../entities/Fling';
import type { BikeView } from './bikeModel';
import { poseBumper } from './bumperModel';
import type { BumperView } from './bumperModel';
import { PLANE_GROUND } from './planeModel';
import type { PlaneView } from './planeModel';
import { PLANES } from '../../data/planes';
import { airborne, noseUp, shownBank, shownHeight } from '../../entities/flight';
import { TOUCH_FIRST } from '../../core/Device';
import { ON_FOOT } from '../../data/onFoot';
import { BEACON } from '../../data/quests';
import { GOOGLE_3D } from '../../data/google3d';
import { aloft, canopyOpen } from '../../entities/parachute';
import { buildCanopy } from './canopy';
import { CITY_CUT } from './cityCut';
import { GARMENT_BY_ID, placeOf } from '../../data/clothes';
import type { Wear } from '../../data/clothes';
import { REAL_PEOPLE, bodiesFor, bodyOf } from '../../data/people';
import { BUILD, DETAIL } from '../../data/quality';
import { Hitches } from '../../systems/Hitches';
import { buildPerson, posePerson } from './personModel';
import { RealPeople, wantsRealPeople } from './RealPeople';
import type { Candidate } from './RealPeople';
import type { PersonView } from './personModel';
import { Throwers3D } from './Throwers3D';
import type { Held, Holder } from './Throwers3D';
import { buildBooth, buildPickup } from './propModels';
import type { BoothModel } from './propModels';
import { Batches } from './Batches';
import { BuildPace, rest, Sight, Stage } from './Stage';
import { plateFar, plateMaterial } from './carLook';
import { S } from './util';
import type { Ground, LevelGround, Stand } from './util';
import { DentPresser } from './DentPresser';
import type { Beam } from './HeadLights3D';
import { DentedBody } from './DentedBody';
import { Debris3D } from './Debris3D';
import type { Kicker } from './Debris3D';
import { CAR_PARTS } from '../../data/carParts';
import { disposeMerged } from './mergeStatic';
import { poseHose } from './fireParts';
import { poseBellows } from './busParts';
import { buildVehicle, HEAD_OFF, HEAD_ON, TAIL_BRAKE, TAIL_OFF, TAIL_ON } from './vehicleModel';
import type { VehicleView } from './vehicleModel';

/** In a room people are drawn nearly life size: there is a ceiling to measure them against. */
const INDOOR_SCALE = 0.82;
/** Metres round a person's feet that hold all of them, lying down included. */
const PERSON_RADIUS = 2.6;

/** A rider is drawn life size: the bike is. */
const RIDER_SCALE = 1;
/** How far a bike that went down lies over (radians, onto its left side). */
const FALLEN = 1.22;

/** Metres round a vehicle's middle that hold all of it. */
const reachOf = (v: Vehicle): number => Math.max(v.def.length, v.def.plane?.span ?? 0) * 0.6 + 1;

const PINK = '#ff2e88';
const CYAN = '#28e0ff';

/**
 * Drops the views of entities the simulation no longer lists. An entity can leave
 * without being marked dead: a new game, a loaded save (and later a network
 * snapshot) replaces the whole list, so "not listed" is what counts as gone.
 */
function sweep<K, V>(views: Map<K, V>, listed: Set<K>, drop: (view: V) => void): void {
  for (const [k, view] of views) {
    if (listed.has(k)) continue;
    drop(view);
    views.delete(k);
  }
}

const NO_CLOTHES: readonly Wear[] = [];

/** What the player at the wheel of an open vehicle wears (anyone else: their body's own clothes). */
const driverWears = (v: Vehicle, me: Slot): readonly Wear[] => (v.driver === 'player' && me.g.slot(v.driverSlot)?.wardrobe.on) || NO_CLOTHES;

/** The shirt of a player's boxes, far off: in the colour of what they wear over it. */
function boxShirt(wears: readonly Wear[]): string {
  for (const w of wears) if (placeOf(w.id) === 'torso') return w.color ?? GARMENT_BY_ID.get(w.id)!.color;
  return WORLD_CONFIG.playerLook.shirt;
}

/** The real body at the wheel of an open vehicle: the hero's for a player, one of its driver's kind otherwise. */
function driverBody(v: Vehicle): Candidate['body'] {
  if (v.driver === 'player') return REAL_PEOPLE.hero;
  const list = bodiesFor(v.driverType || v.def.driver);
  return list[v.id % list.length]!;
}

/**
 * Everything that moves: vehicles, people, the players, pickups, booths and
 * the mission beacon. Views are created when an entity
 * first shows up and dropped when it is gone.
 */
export class Actors3D {
  readonly group = new Stage();
  /** What the camera sees this frame: a model out of it is hidden and left as it is. */
  private readonly sight = new Sight();
  private vehicles = new Map<Vehicle, VehicleView>();
  private people = new Map<Npc, PersonView>();
  private pickups = new Map<Pickup, THREE.Group>();
  private phones = new Map<Booth, BoothModel>();
  /** Entities seen this frame, reused to sweep stale views. */
  private listed = new Set<object>();
  /** Every player's hero, by their slot. */
  private heroes = new Map<Slot, PersonView>();
  /** The shirt each hero's boxes were built in. */
  private readonly shirts = new WeakMap<PersonView, string>();
  private beaconColumn: THREE.Mesh;
  private beaconRing: THREE.Mesh;
  private beaconCone: THREE.Mesh;
  private beaconMats: THREE.MeshBasicMaterial[];
  /** The parachutes open over players coming down from a plane. */
  private canopies = new Map<Slot, THREE.Mesh>();
  /** The mark over someone who has a job for you (game/Encounters.ts): one for each of them. */
  private marks = new Map<Npc, THREE.Mesh>();
  private readonly markGeo = new THREE.OctahedronGeometry(0.24, 0).scale(1, 1.5, 1);
  private readonly markMat = new THREE.MeshBasicMaterial({ color: JOB_MARK.color, transparent: true, opacity: 0.95, depthWrite: false });
  stats = { vehicles: 0, npcs: 0 };
  /** The cars in sight with their headlights on this frame (the first `beamCount` of the list; `HeadLights3D` lights the city with them). */
  readonly beams: Beam[] = [];
  beamCount = 0;
  /** Presses the dented bodies off the page's thread. */
  private readonly presser = new DentPresser();
  /** Views made ready beside the scene: each comes into it when the parts its car lacks are cut out of it. */
  private readonly coming = new Map<Vehicle, VehicleView>();
  /** The parts knocked off cars, lying on the road. */
  readonly debris = new Debris3D(TOUCH_FIRST ? CAR_PARTS.debris.most.phone : CAR_PARTS.debris.most.computer);
  /** The cars in sight this frame that may kick them along (the first `nkick` of the list). */
  private readonly kickers: Kicker[] = [];
  /** The parts all people and cars share, drawn together. */
  readonly batches = new Batches();
  /** Real animated people near the camera; null: boxes only (`?people=0`). */
  readonly real = wantsRealPeople() ? new RealPeople(TOUCH_FIRST) : null;
  /** This frame's people who may be drawn real, and their box views (reused). */
  private cands: Candidate[] = [];
  /** What each candidate is drawn as while not drawn real (its boxes). */
  private candViews: THREE.Object3D[] = [];
  /** This frame's riders who may be drawn real (by their candidate's place), for their helmets. */
  private riders: { bike: BikeView; at: number }[] = [];
  private nriders = 0;
  /** When each thrown person's phase began (view time), to tumble and get up by. */
  private flings = new WeakMap<object, { phase: FlingPhase; since: number; seen: { phase: FlingPhase; t: number } }>();
  private headAt = new THREE.Vector3();
  private ncand = 0;
  private lastTime = -1;

  /** Draw the viewer's own hero (not when the camera is in the hero's eyes). */
  showBody = true;
  /** The camera, while it is in the eyes of the viewer's own hero: their arms are drawn on it. */
  eyes: THREE.Camera | null = null;
  /** What the players hold and how they throw it. */
  readonly throwers = new Throwers3D();
  /** The room the camera is in ('' = the street): only what is there is drawn. */
  space = '';
  /** How deep into the view the fog lets anything be told, metres (its far end; the scene says). Past it nothing of ours is posed or drawn. */
  seenTo = Infinity;
  private readonly eyeAt = new THREE.Vector3();
  /** The time a frame gives to building cars' models (`mayBuild`). */
  private readonly building = new BuildPace(BUILD.ms);

  constructor() {
    this.group.add(this.batches.group);
    this.group.add(this.debris.group);
    if (this.real) this.group.add(this.real.group);

    const add = (geo: THREE.BufferGeometry, opacity: number, order: number, depthTest = true): THREE.Mesh => {
      const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({ color: PINK, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, depthTest }),
      );
      mesh.visible = false;
      mesh.renderOrder = order;
      this.group.add(mesh);
      return mesh;
    };
    this.beaconColumn = add(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).translate(0, 0.5, 0), 0.26, 45);
    this.beaconRing = add(new THREE.RingGeometry(0.88, 1, 48).rotateX(-Math.PI / 2), 0.95, 12);
    this.beaconCone = add(new THREE.ConeGeometry(0.55, 1.0, 4).rotateX(Math.PI), 0.95, 61, false);
    this.beaconMats = [this.beaconColumn, this.beaconRing, this.beaconCone].map((m) => m.material as THREE.MeshBasicMaterial);
  }

  /**
   * `lights` = headlights and tail lights are on (dusk and night); everything stands on `ground`, cars and people on
   * what `stand` says (a bridge's deck or the street under it). `camera` is placed already: what it does not see is
   * hidden, and costs the frame no more than finding that out.
   */
  sync(me: Slot, alpha: number, time: number, lights: boolean, ground: Ground, stand: Stand, on: LevelGround, camera: THREE.Camera): void {
    const sight = this.sight.from(camera, this.seenTo);
    const eye = camera.getWorldPosition(this.eyeAt);
    const view = me.camera.viewBounds(40 * 14);
    const vis = (x: number, y: number): boolean => x > view.minX && x < view.maxX && y > view.minY && y < view.maxY;
    const dt = this.lastTime < 0 ? 0 : Math.min(0.1, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    this.ncand = 0;
    this.nriders = 0;
    const p0 = me.player.vehicle ?? me.player;
    const cx = p0.rx(alpha),
      cy = p0.ry(alpha);

    // ---- vehicles
    let nv = 0;
    this.beamCount = 0;
    // one car's damage is shown in a frame: a pile-up spreads over a few frames
    let pressed = false;
    let nkick = 0;
    this.building.frame();
    for (const v of me.g.vehicles) {
      if (!v.alive) continue;
      const x = v.rx(alpha),
        y = v.ry(alpha);
      const away = !!this.space || !vis(x, y);
      let view3 = this.vehicles.get(v);
      let coming = this.coming.get(v);
      // one made for what the car no longer is (burnt and mended, painted twice) is not wanted
      if (coming && (coming.wreck !== v.wreck || coming.color !== v.color)) {
        this.coming.delete(v);
        this.discard(coming);
        coming = undefined;
      }
      if (!view3) {
        // A model is built when its car first comes near, and of those that come together only as many as a frame has
        // time for. One with parts off comes into the scene when they are cut out of it, a few frames later
        // (`DentedBody.busy`): never whole first.
        if (!coming) {
          if (away || !this.mayBuild(v, me)) continue;
          this.coming.set(v, (coming = this.makeVehicle(v)));
        }
        // a car someone sits in is never left out
        if (!this.ready(v, coming) && !this.sat(v, me)) continue;
        view3 = this.enter(v, coming);
        coming = undefined;
      }
      if (away) {
        view3.group.visible = false;
        rest(view3.group, true);
        // what it loses far off is not seen to fall when it comes back
        if (v.dentRev !== view3.dentRev) view3.sheds = false;
        continue;
      }
      // Its colour and its burnt shell are in its body's corners: a car near that has burnt or was repainted is built
      // again, beside the model that is drawn. Not before what the blast took off it has flown off the car as it was
      // (the damage below shows that first), and only in a frame that can press its dents into the new body at once.
      // The new model takes the old one's place when the parts are cut out of both, a few frames later
      // (`DentedBody.busy`): what the blast took has left the old one, and the burnt shell is never seen whole.
      if (v.wreck !== view3.wreck || v.color !== view3.color) {
        if (!coming && (v.dentRev === view3.dentRev || !view3.sheds) && !(pressed && (v.dents.length > 0 || v.parts !== 0))) {
          this.coming.set(v, (coming = this.makeVehicle(v)));
          if (coming.dented) pressed = true;
        }
        // the old one has shown, and dropped, all its car lost before it goes
        if (coming && (v.dentRev === view3.dentRev || !view3.sheds) && !view3.dented?.busy && this.ready(v, coming)) view3 = this.rebuildVehicle(v, view3, coming);
      }
      // ---- what a car near is and where, in the camera's sight or not: its lights reach into sight, what falls
      // off it lies on the road when the player turns round
      let under = stand(v);
      // a car a tow truck lifts or carries is up in the air, or on its bed
      const truck = v.towedById && !v.def.towed ? me.g.vehicles.find((o) => o.id === v.towedById) : undefined;
      if (truck) {
        const road = under,
          up = Hitches.raised(truck, v);
        under = (gx, gz) => road(gx, gz) + up;
      }
      if (this.standOnSlope(view3.group, x * S, y * S, v.rangle(alpha), v.def.length, v.def.width, under)) view3.fresh = false;
      // what moves in itself, and whose rider may be drawn real
      if (view3.bike) this.ride(view3, view3.bike, v, me, dt, cx, cy, x, y);
      if (view3.bumper) this.sitIn(view3, view3.bumper, v, me, dt, cx, cy, x, y);
      if (view3.plane) this.fly(view3.group, view3.plane, v, alpha, dt, under);
      if (view3.bike || view3.bumper || view3.plane) view3.fresh = false;
      if (v.dentRev !== view3.dentRev && !pressed) {
        // shown once each time its dents or its parts change (made at the first), never every frame
        view3.dentRev = v.dentRev;
        if (v.dents.length || v.parts || view3.dented) {
          pressed = true;
          view3.dented ??= this.dentable(view3, v);
          // a part that goes while the car is near falls on the road; a car first met without it drops nothing
          for (const shed of view3.dented.show(v.dents, v.parts, view3.sheds)) this.debris.add(shed, view3.group, v.vx * S, v.vy * S, v.level);
          // its lamps and plates went with the metal under them
          view3.fresh = false;
        }
      }
      if (v.dentRev === view3.dentRev) view3.sheds = true;
      if (this.debris.count && (v.vx !== 0 || v.vy !== 0) && !airborne(v)) {
        const k = (this.kickers[nkick++] ??= { x: 0, z: 0, vx: 0, vz: 0, r: 0, level: 0 });
        k.level = v.level;
        k.x = x * S;
        k.z = y * S;
        k.vx = v.vx * S;
        k.vz = v.vy * S;
        k.r = v.def.width * 0.5 + 0.35;
      }
      const lit = lights && !v.wreck && !v.onFire && v.occupied;
      const at = view3.group.position;
      if (lit && !v.def.towed && !airborne(v)) {
        const a = v.rangle(alpha);
        const b = (this.beams[this.beamCount++] ??= { x: 0, y: 0, z: 0, dx: 1, dz: 0, halfWidth: 1, over: 0 });
        b.dx = Math.cos(a);
        b.dz = Math.sin(a);
        b.x = at.x + b.dx * v.def.length * 0.5;
        b.z = at.z + b.dz * v.def.length * 0.5;
        b.y = at.y;
        b.halfWidth = v.def.width * 0.5;
        b.over = at.y - ground(at.x, at.z);
      }
      // ---- what only the camera needs: out of its sight the car is hidden, and left as it is
      const seen = sight.sees(at.x, at.y, at.z, reachOf(v), !!v.def.plane);
      view3.group.visible = seen;
      if (!seen) {
        rest(view3.group, true);
        continue;
      }
      nv++;
      // its own number only where it can be read: every number is a draw call of its own
      const plate = Math.hypot(at.x - eye.x, at.z - eye.z) < DETAIL.plates ? plateMaterial(v.id) : plateFar();
      if (view3.plates.length > 0 && view3.plates[0]!.material !== plate) for (const p of view3.plates) p.material = plate;
      const turned = -v.steerAngle;
      for (const p of view3.steer) {
        if (p.rotation.y === turned) continue;
        p.rotation.y = turned;
        view3.fresh = false;
      }
      if (view3.hose) {
        poseHose(view3.hose, v, alpha);
        view3.fresh = false;
      }
      if (view3.working) {
        const load = v.trailerId ? me.g.hitches.trailerOf(v) : null;
        for (const part of view3.working) if (part(v, time, load)) view3.fresh = false;
      }
      if (view3.bellows) {
        const half = me.g.hitches.trailerOf(v);
        if (poseBellows(view3.bellows, half ? half.rangle(alpha) - v.rangle(alpha) : 0)) view3.fresh = false;
      }
      for (const h of view3.heads) h.material = lit ? HEAD_ON : HEAD_OFF;
      for (const t of view3.tails) t.material = v.wreck ? TAIL_OFF : v.braking && v.occupied ? TAIL_BRAKE : lit ? TAIL_ON : TAIL_OFF;
      if (view3.barRed && view3.barBlue) {
        const phase = v.sirenOn ? Math.floor(time * 7) % 2 : -1;
        (view3.barRed.material as THREE.MeshLambertMaterial).emissiveIntensity = phase === 0 ? 4 : 0.15;
        (view3.barBlue.material as THREE.MeshLambertMaterial).emissiveIntensity = phase === 1 ? 4 : 0.15;
      }
      // one that stands as it stood (a parked car) is left as it is; one that moved has its matrices worked out with the scene's
      rest(view3.group, view3.fresh);
      view3.fresh = true;
    }
    this.debris.group.visible = !this.space;
    this.debris.update(dt, on, this.kickers, nkick);
    this.listed.clear();
    for (const v of me.g.vehicles) if (v.alive) this.listed.add(v);
    sweep(this.vehicles, this.listed, (view3) => this.dropVehicle(view3));
    sweep(this.coming, this.listed, (view3) => this.discard(view3));

    this.throwers.begin(me, dt);
    // ---- people
    let nn = 0;
    for (const n of me.g.npcs) {
      if (!n.alive || n.vehicle) {
        const gone = this.people.get(n);
        if (gone) gone.group.visible = false;
        continue;
      }
      let pv = this.people.get(n);
      if (!pv) {
        const l = n.type.look;
        this.people.set(n, (pv = buildPerson({ ...n.look, hat: l.hat, hatColor: l.hatColor, build: l.build, height: l.height })));
        this.group.add(pv.group);
        this.batches.adopt(pv.group, PERSON_RADIUS);
      }
      const x = n.rx(alpha),
        y = n.ry(alpha);
      const on = n.indoor === this.space && vis(x, y);
      pv.group.visible = on;
      if (!on) continue;
      nn++;
      // thrown off a motorbike: flying, then down on the road, then up again
      const fl = this.flung(n, n.fling?.phase, time);
      const down = fl?.phase === 'slide' || fl?.phase === 'lie';
      // frozen: an ice statue, the pose held as it was
      const iced = n.frost.frozen > 0;
      const feet = stand(n)(x * S, y * S) + n.z * S;
      // an officer's frost in their hand
      const held = !fl && this.throwers.busy(n) ? this.arms(n, me, x, y, feet, n.rangle(alpha), REAL_PEOPLE.scale, null) : null;
      posePerson(pv, x, y, n.rangle(alpha), { walkPhase: n.walkPhase, moving: !fl && !iced && Math.hypot(n.vx, n.vy) > 6, lying: down, air: n.z > 0 || iced, ...(held ? { arms: held.motion.pose } : {}) });
      if (this.space) pv.inner.scale.multiplyScalar(INDOOR_SCALE);
      pv.group.position.y = feet;
      if (this.real) {
        const d = Math.hypot(x - me.player.x, y - me.player.y) / M;
        const talking = me.dialog.active && !!(n.talk || n.character) && d < 4;
        const c = this.candidate(n, bodyOf(n.type.id, n.id, n.character), pv.group, x, y, pv.group.position.y, n.rangle(alpha), fl || iced ? 0 : Math.hypot(n.vx, n.vy) / M, cx, cy, talking, fl?.phase === 'air' || iced);
        c.m.fling = fl;
        c.m.held = held;
      }
      if (n.hails === me.id) {
        let mark = this.marks.get(n);
        if (!mark) {
          this.marks.set(n, (mark = new THREE.Mesh(this.markGeo, this.markMat)));
          mark.renderOrder = 60;
          this.group.add(mark);
        }
        mark.position.set(x * S, pv.group.position.y + 3.05 + Math.sin(time * 3.2) * 0.14, y * S);
        mark.rotation.y = time * 2.4;
      }
    }
    // marks follow the people who still have a job to offer, and are seen
    for (const [n, mark] of this.marks) {
      const hails = n.alive && n.hails === me.id;
      mark.visible = hails && !n.vehicle && (this.people.get(n)?.group.visible ?? false);
      if (hails && this.people.has(n)) continue;
      this.group.remove(mark);
      this.marks.delete(n);
    }
    this.listed.clear();
    for (const n of me.g.npcs) if (n.alive) this.listed.add(n);
    sweep(this.people, this.listed, (pv) => {
      this.group.remove(pv.group);
      this.batches.release(pv.group);
    });
    this.stats.vehicles = nv;
    this.stats.npcs = nn;

    // ---- the players: every hero in the world, the viewer's own only when the camera is not in its eyes
    for (const s of me.g.slots) {
      const p = s.player;
      const wears = s.wardrobe.on,
        shirt = boxShirt(wears);
      let pv = this.heroes.get(s);
      if (pv && this.shirts.get(pv) !== shirt) {
        this.group.remove(pv.group);
        this.batches.release(pv.group);
        pv = undefined;
      }
      if (!pv) {
        this.heroes.set(s, (pv = buildPerson({ ...WORLD_CONFIG.playerLook, shirt })));
        this.shirts.set(pv, shirt);
        this.group.add(pv.group);
        this.batches.adopt(pv.group, PERSON_RADIUS);
      }
      const x = p.rx(alpha),
        y = p.ry(alpha);
      const blink = p.invuln > 0 && Math.floor(time * 14) % 2 === 0;
      // (down the line between phone booths they are letters for a while: `Line.unseen`)
      pv.group.visible = !p.vehicle && !blink && !s.line.unseen(time) && (s === me ? this.showBody : p.indoor === this.space && vis(x, y));
      // coming down from a plane: the canopy over them
      let chute = this.canopies.get(s);
      const open = pv.group.visible && canopyOpen(p);
      if (open && !chute) {
        this.canopies.set(s, (chute = buildCanopy()));
        this.group.add(chute);
      }
      if (chute) chute.visible = open;
      const armed = !p.vehicle && !p.dead && !p.fling && !aloft(p);
      if (!pv.group.visible) {
        // through their own eyes: the arms alone, and what is in the hand even while the real body is not there to have any
        if (s !== me || !this.eyes || !armed) continue;
        const held = this.arms(s, me, x, y, 0, p.rangle(alpha), REAL_PEOPLE.scale, this.eyes);
        const speed = Math.hypot(p.vx, p.vy) / M;
        const c = this.candidate(s, REAL_PEOPLE.hero, pv.group, x, y, 0, p.rangle(alpha), speed, cx, cy, false, p.airborne || p.frost.frozen > 0);
        c.wears = wears;
        c.m.held = held;
        // the arms are before the camera wherever it looks (they are placed by the eyes, not by where the body stands)
        c.seen = true;
        continue;
      }
      const fl = this.flung(s, p.fling?.phase, time);
      const feet = stand(p)(x * S, y * S) + p.rz(alpha) * S;
      const held = armed ? this.arms(s, me, x, y, feet, p.rangle(alpha), REAL_PEOPLE.scale, null) : null;
      posePerson(pv, x, y, p.rangle(alpha), { walkPhase: p.walkPhase, moving: p.moving, lying: p.dead || fl?.phase === 'slide' || fl?.phase === 'lie', air: p.airborne, ...(held ? { arms: held.motion.pose } : {}) });
      if (this.space) pv.inner.scale.multiplyScalar(INDOOR_SCALE);
      pv.group.position.y = feet;
      if (chute && open) {
        // it sways a little, each one in its own time
        chute.position.set(x * S, pv.group.position.y, y * S);
        chute.rotation.set(Math.sin(time * 1.3 + s.id) * 0.06, p.rangle(alpha) * -1, Math.cos(time * 1.1 + s.id) * 0.06);
      }
      // knocked out: the boxes lie down, the real body has no such pose yet
      if (this.real && !p.dead) {
        // another player's hero in the shared world carries only whether it walks or runs (net/Mirror.ts)
        const speed = Math.hypot(p.vx, p.vy) / M || (p.moving ? (p.wantRun ? ON_FOOT.run : ON_FOOT.walk) : 0);
        const iced = p.frost.frozen > 0;
        const c = this.candidate(s, REAL_PEOPLE.hero, pv.group, x, y, pv.group.position.y, p.rangle(alpha), fl || iced ? 0 : speed, cx, cy, false, p.airborne || iced);
        c.wears = wears;
        c.m.fling = fl;
        c.m.held = held;
      }
    }
    // the nearest people drawn real, in place of their boxes
    if (this.real) {
      this.real.draw(this.cands, this.ncand, dt);
      for (let i = 0; i < this.ncand; i++) if (this.cands[i]!.real) this.candViews[i]!.visible = false;
    }
    // a rider's helmet on their real head, or on their boxes
    for (let i = 0; i < this.nriders; i++) {
      const { bike, at } = this.riders[i]!;
      const c = this.cands[at]!;
      if (c.real && bike.ride) bike.helmet.position.copy(bike.body.worldToLocal(this.headAt.copy(bike.ride.head)));
      else bike.helmet.position.copy(bike.helmetAt);
    }
    this.listed.clear();
    for (const s of me.g.slots) this.listed.add(s);
    sweep(this.heroes, this.listed, (pv) => {
      this.group.remove(pv.group);
      this.batches.release(pv.group);
    });
    sweep(this.canopies, this.listed, (chute) => this.group.remove(chute));
    // people's boxes the camera does not see, or a real body stands in for: hidden, and left as they are
    for (const pv of this.people.values()) this.restUnseen(pv.group, sight);
    for (const pv of this.heroes.values()) this.restUnseen(pv.group, sight);
    const playing = me.state === 'playing';

    // ---- pickups
    for (const pk of me.g.pickups) {
      let pg = this.pickups.get(pk);
      if (!pg) {
        this.pickups.set(pk, (pg = buildPickup(pk.def)));
        this.group.add(pg);
      }
      // another player's quest pickups are theirs to see
      pg.visible = !this.space && pk.active && openTo(pk, me) && vis(pk.x, pk.y);
      if (!pg.visible) continue;
      pg.position.set(pk.x * S, ground(pk.x * S, pk.y * S), pk.y * S);
      const spin = pg.children[0]!;
      spin.position.y = 0.95 + Math.sin(time * 3 + pk.x * 0.01) * 0.14;
      spin.rotation.y = time * 2 + pk.x;
    }
    this.listed.clear();
    for (const pk of me.g.pickups) this.listed.add(pk);
    sweep(this.pickups, this.listed, (pg) => this.group.remove(pg));

    // ---- phone booths: pink and pulsing while one rings, the line's green once it is the player's own
    for (const ph of me.g.booths) {
      let pv = this.phones.get(ph);
      if (!pv) {
        this.phones.set(ph, (pv = buildBooth()));
        pv.group.rotation.y = -ph.angle;
        this.group.add(pv.group);
      }
      pv.group.visible = !this.space;
      pv.group.position.set(ph.x * S, ground(ph.x * S, ph.y * S), ph.y * S);
      const pulse = 0.5 + 0.5 * Math.sin(time * 9);
      const look = me.interaction.look(ph);
      const ringing = look === 'rings';
      const own = look === 'own';
      const lamp = ringing ? PINK : own ? BOOTH.green : '#8fb8ff';
      pv.lampMat.color.set(lamp);
      pv.lampMat.emissive.set(lamp);
      pv.lampMat.emissiveIntensity = ringing ? 1.5 + pulse * 3 : own ? (lights ? 1.1 : 0.8) : lights ? 1.2 : 0.3;
      pv.halo.visible = ringing || (own && lights);
      pv.haloMat.color.set(ringing ? PINK : BOOTH.green);
      pv.haloMat.opacity = ringing ? 0.8 : 0.35;
      pv.halo.scale.setScalar(ringing ? 4 + pulse * 3 : 3.4);
    }
    this.listed.clear();
    for (const ph of me.g.booths) this.listed.add(ph);
    sweep(this.phones, this.listed, (pv) => this.group.remove(pv.group));

    // ---- mission beacon
    const marker = playing && !this.space ? me.gps.target() : null;
    this.beaconColumn.visible = this.beaconRing.visible = this.beaconCone.visible = false;
    const clear = CITY_CUT.uniforms.uClear.value;
    clear.w = 0;
    if (marker) {
      const color = marker.line !== 'main' ? JOB_MARK[marker.line] : marker.label === TEXT.gps.waypoint ? CYAN : PINK;
      for (const m of this.beaconMats) m.color.set(color);
      const mx = marker.x * S,
        mz = marker.y * S;
      const my = ground(mx, mz);
      const pulse = (time * 0.8) % 1;
      if (marker.kind === 'place') {
        const r = Math.max(marker.radius * S, 1.6);
        this.beaconColumn.visible = this.beaconRing.visible = true;
        // seen from a plane or under a parachute it is a tower, or it would be a speck
        const air = !!me.player.vehicle?.def.plane || aloft(me.player);
        const size = air ? BEACON.air : BEACON;
        const cr = (air ? size.wide : Math.min(r, size.wide)) * (0.55 + 0.08 * Math.sin(time * 4));
        this.beaconColumn.position.set(mx, my, mz);
        this.beaconColumn.scale.set(cr, size.tall, cr);
        this.beaconRing.position.set(mx, my + 0.14, mz);
        this.beaconRing.scale.setScalar(r * (0.55 + pulse * 0.45));
      } else {
        const tall = marker.kind === 'vehicle' ? 3.4 : 3.1;
        this.beaconCone.visible = this.beaconRing.visible = true;
        this.beaconCone.position.set(mx, my + tall + Math.sin(time * 6) * 0.2, mz);
        this.beaconCone.rotation.y = time * 3;
        this.beaconRing.position.set(mx, my + 0.14, mz);
        this.beaconRing.scale.setScalar((marker.kind === 'vehicle' ? 3 : 1.1) * (0.8 + pulse * 0.3));
        // a vehicle waiting empty: the photographed city's own cars and planes there step aside (cityCut.ts)
        if (marker.kind === 'vehicle') {
          const T = GOOGLE_3D.targetPocket;
          for (const v of me.g.vehicles) {
            if (!v.alive || v.occupied || Math.hypot(v.x - marker.x, v.y - marker.y) > M || Math.hypot(v.vx, v.vy) > M) continue;
            clear.set(mx, my, mz, v.radius * S * T.grow + T.margin);
            break;
          }
        }
      }
    }
  }

  /**
   * A motorbike's lean, its front wheel up or its back, its wheels rolling, its side stand,
   * and its rider: a real body sat on it near the camera, boxes further off.
   */
  private ride(view3: VehicleView, bv: BikeView, v: Vehicle, me: Slot, dt: number, cx: number, cy: number, x: number, y: number): void {
    const d = v.def;
    const ridden = v.occupied && !v.wreck;
    // ridden it leans as its speed and front wheel say; left, it stands on its side stand, or lies where it went down
    const lean = ridden ? bikeLean(d, v.speed, v.steerAngle) : v.fallen ? -FALLEN : -MOTORBIKES.stand;
    bv.shownLean = damp(bv.shownLean, lean, ridden ? 14 : 6, dt);
    bv.lean.rotation.x = bv.shownLean;
    bv.lean.position.y = 0.2 * clamp01((Math.abs(bv.shownLean) - 0.9) / 0.32);
    bv.shownPitch = damp(bv.shownPitch, ridden ? wheelieOf(d, v.input.throttle, v.speed, v.braking) * 0.5 : 0, 5, dt);
    bv.rear.rotation.z = Math.max(0, bv.shownPitch);
    bv.front.rotation.z = Math.min(0, bv.shownPitch);
    bv.rolled += (v.speed * S * dt) % 1000;
    bv.wheels[0].rotation.z = (bv.wheels[0].userData.upright as number) - bv.rolled / bv.radii[0];
    bv.wheels[1].rotation.z = -bv.rolled / bv.radii[1];
    bv.stand.visible = !ridden && !v.fallen;
    // the viewer's own rider is not drawn with the camera in their eyes
    const shown = ridden && (v !== me.player.vehicle || this.showBody);
    bv.boxes.visible = bv.helmet.visible = shown;
    if (!shown || !this.real) return;
    view3.group.updateMatrixWorld(true);
    const c = this.candidate(v, driverBody(v), bv.boxes, x, y, view3.group.position.y, v.rangle(0), 0, cx, cy, false, false);
    c.wears = driverWears(v, me);
    c.m.ride = bv.ride ??= { frame: bv.body, seat: bv.seat, pegs: bv.pegs, grips: bv.grips, tuck: bv.style.tuck, scale: RIDER_SCALE, head: new THREE.Vector3() };
    const r = (this.riders[this.nriders++] ??= { bike: bv, at: 0 });
    r.bike = bv;
    r.at = this.ncand - 1;
  }

  /** A bumper car's wheels rolling, and its driver in the open: a real body near the camera, boxes further off. */
  private sitIn(view3: VehicleView, b: BumperView, v: Vehicle, me: Slot, dt: number, cx: number, cy: number, x: number, y: number): void {
    poseBumper(b, v, dt);
    const shown = v.occupied && !v.wreck && (v !== me.player.vehicle || this.showBody);
    b.boxes.visible = shown;
    if (!shown || !this.real) return;
    view3.group.updateMatrixWorld(true);
    const c = this.candidate(v, driverBody(v), b.boxes, x, y, view3.group.position.y, v.rangle(0), 0, cx, cy, false, false);
    c.wears = driverWears(v, me);
    c.m.ride = b.ride;
  }

  /**
   * A plane's height, bank and nose over the ground, its propeller turning, its wheels
   * down near the ground: up high it is drawn over a smoothed ground, as the one measured
   * under a fast plane comes in jumps.
   */
  private fly(o: THREE.Object3D, pv: PlaneView, v: Vehicle, alpha: number, dt: number, ground: Ground): void {
    const h = shownHeight(v, alpha) * S;
    const under = ground(o.position.x, o.position.z);
    pv.ground = pv.ground === null || h < 3 ? under : damp(pv.ground, under, 1.5, dt);
    PLANE_GROUND.set(v, pv.ground);
    if (h > 3) {
      // up in the air the ground's slope says nothing
      o.position.y = pv.ground + h;
      o.rotation.x = shownBank(v, alpha);
      o.rotation.z = noseUp(v);
    } else {
      o.position.y += h;
      o.rotation.x += shownBank(v, alpha);
      o.rotation.z += noseUp(v);
    }
    pv.gear.visible = h < PLANES.gearDown;
    // drawn in a batch: hidden there by `off`, never by its own `visible`
    pv.shadow.userData.off = h >= 2;
    if (pv.prop) {
      pv.spin += (v.rpm > 0.05 ? 18 + v.rpm * 70 : 0) * dt;
      pv.prop.rotation.x = pv.spin % (Math.PI * 2);
      if (pv.disc) pv.disc.visible = v.rpm > 0.3;
    }
  }

  private readonly feet = new THREE.Vector3();
  private arms(s: Holder, me: Slot, x: number, y: number, feet: number, yaw: number, size: number, eyes: THREE.Camera | null): Held {
    return this.throwers.arms(s, me, this.feet.set(x * S, feet, y * S), yaw, size, eyes);
  }

  /** The middle of a ball `r` m in radius in the hand of someone who holds something (into `out`): the real body's palm, else about there. */
  readonly palm = (h: Held, s: Holder, r: number, out: THREE.Vector3): THREE.Vector3 => this.real?.hand(s, r, out) ?? Throwers3D.hand(h, out);

  /** How long a thrown person has been in their throw's phase (the view's own clock), or null. */
  private flung(key: object, phase: FlingPhase | undefined, time: number): { phase: FlingPhase; t: number } | null {
    if (!phase) {
      this.flings.delete(key);
      return null;
    }
    let f = this.flings.get(key);
    if (!f) this.flings.set(key, (f = { phase, since: time, seen: { phase, t: 0 } }));
    else if (f.phase !== phase) {
      f.phase = phase;
      f.since = time;
    }
    f.seen.phase = phase;
    f.seen.t = time - f.since;
    return f.seen;
  }

  /** Someone who may be drawn real this frame (positions in world units, `gy` in scene metres). */
  private candidate(
    key: object,
    body: Candidate['body'],
    hide: THREE.Object3D,
    x: number,
    y: number,
    gy: number,
    angle: number,
    speed: number,
    cx: number,
    cy: number,
    talking: boolean,
    air: boolean,
  ): Candidate {
    let c = this.cands[this.ncand];
    if (!c) {
      c = { key, body, dist: 0, seen: true, real: false, m: { x: 0, y: 0, z: 0, angle: 0, speed: 0, talking: false, air: false, indoor: false, ride: null, fling: null, held: null } };
      this.cands.push(c);
    }
    c.key = key;
    c.body = body;
    c.wears = NO_CLOTHES;
    c.real = false;
    c.dist = Math.hypot(x - cx, y - cy) / M;
    const m = c.m;
    m.x = x * S;
    m.y = gy;
    m.z = y * S;
    m.angle = angle;
    m.speed = speed;
    m.talking = talking;
    m.air = air;
    m.indoor = !!this.space;
    m.ride = null;
    m.fling = null;
    m.held = null;
    // the ball their boxes are hidden by (`restUnseen`): where the one says unseen, so does the other, and nobody is left undrawn
    c.seen = this.sight.sees(m.x, gy, m.z, PERSON_RADIUS);
    this.candViews[this.ncand] = hide;
    this.ncand++;
    return c;
  }

  /**
   * A vehicle's view built as the vehicle is now, its damage shown, not in the scene yet: it comes in (`enter`) when the
   * parts it lacks are cut out of it.
   */
  private makeVehicle(v: Vehicle): VehicleView {
    const from = performance.now();
    const view3 = buildVehicle(v);
    // heading, then nose up / down, then leaning to a side
    view3.group.rotation.order = 'YZX';
    // a car first met without a part, or built again without it, drops nothing
    if (v.dents.length || v.parts) (view3.dented = this.dentable(view3, v)).show(v.dents, v.parts, false);
    view3.dentRev = v.dentRev;
    this.building.took(performance.now() - from);
    return view3;
  }

  /**
   * Whether a view made beside the scene may come into it: it shows its car's damage as that is now (a part may have
   * gone while it waited) and none of its parts is still to be cut out, or it has waited long enough (`BUILD.wait`:
   * a worker that never answers must not keep a car out of sight).
   */
  private ready(v: Vehicle, view3: VehicleView): boolean {
    if (view3.dentRev !== v.dentRev) {
      view3.dentRev = v.dentRev;
      if (v.dents.length || v.parts || view3.dented) (view3.dented ??= this.dentable(view3, v)).show(v.dents, v.parts, false);
    }
    return !view3.dented?.busy || ++view3.waited >= BUILD.wait;
  }

  /** A view that was made ready is the vehicle's from now, and in the scene. */
  private enter(v: Vehicle, view3: VehicleView): VehicleView {
    this.coming.delete(v);
    this.group.add(view3.group);
    this.batches.adopt(view3.group, reachOf(v));
    this.vehicles.set(v, view3);
    return view3;
  }

  /**
   * Whether a car that has no model yet gets one in this frame (`BuildPace`): of the cars
   * that come near together, as many as the frame has time for, and for a few frames a car
   * far off is not there yet. A car someone sits in is never left out, and before the play
   * begins nobody waits.
   */
  private mayBuild(v: Vehicle, me: Slot): boolean {
    return this.building.may(me.state !== 'playing') || this.sat(v, me);
  }

  /** Whether a player sits in the car. */
  private sat(v: Vehicle, me: Slot): boolean {
    for (const s of me.g.slots) if (s.player.vehicle === v) return true;
    return false;
  }

  /** A person's boxes: hidden when out of the camera's sight, and while hidden their matrices are left as they are. */
  private restUnseen(boxes: THREE.Object3D, sight: Sight): void {
    const p = boxes.position;
    if (boxes.visible && !sight.sees(p.x, p.y, p.z, PERSON_RADIUS)) boxes.visible = false;
    rest(boxes, !boxes.visible);
  }

  /** A view built again as the vehicle is now (burnt, repainted) takes the place of the old one, shown as that was. */
  private rebuildVehicle(v: Vehicle, old: VehicleView, view3: VehicleView): VehicleView {
    this.dropVehicle(old);
    this.enter(v, view3);
    // a bike lying on the road stays down
    if (old.bike && view3.bike) {
      view3.bike.shownLean = old.bike.shownLean;
      view3.bike.shownPitch = old.bike.shownPitch;
      view3.bike.rolled = old.bike.rolled;
    }
    return view3;
  }

  /** A vehicle's view is no longer drawn: its own shapes and paint go with it. */
  private dropVehicle(view3: VehicleView): void {
    this.group.remove(view3.group);
    this.batches.release(view3.group);
    this.discard(view3);
  }

  /** A view's own shapes and paint go: one that was drawn, or one that never came into the scene. */
  private discard(view3: VehicleView): void {
    view3.bodyMat.dispose();
    view3.dented?.dispose();
    disposeMerged(view3.group);
  }

  /** The damage of a car's body: its static meshes (not the flashing beacons), the lamps and plates moved with them, its parts. */
  private dentable(view3: VehicleView, v: Vehicle): DentedBody {
    const beacons = new Set<THREE.Object3D>([view3.barRed, view3.barBlue].filter((b) => !!b));
    const parts = view3.fit && { fit: view3.fit, flip: v.id % 2 ? 1 : -1 };
    return new DentedBody(view3.group, beacons, [...view3.heads, ...view3.tails, ...view3.plates], view3.dentFit, parts, this.presser, (fell) => {
      // its parts were cut out after the frame of the knock: what fell is the road's now, and the lamps and plates on it went with it
      for (const shed of fell) this.debris.add(shed, view3.group, v.vx * S, v.vy * S, v.level);
      view3.fresh = false;
    });
  }

  /** A car on the real ground: at the mean height under its corners, tilted along the slope. Whether that moved it. */
  private standOnSlope(o: THREE.Object3D, x: number, z: number, angle: number, length: number, width: number, ground: Ground): boolean {
    const fx = Math.cos(angle) * (length / 2),
      fz = Math.sin(angle) * (length / 2);
    // to the right of the heading (z is south)
    const rx = -Math.sin(angle) * (width / 2),
      rz = Math.cos(angle) * (width / 2);
    const front = ground(x + fx, z + fz),
      back = ground(x - fx, z - fz),
      right = ground(x + rx, z + rz),
      left = ground(x - rx, z - rz);
    const y = (front + back + right + left) / 4,
      roll = Math.atan2(left - right, width),
      pitch = Math.atan2(front - back, length);
    const p = o.position,
      r = o.rotation;
    if (p.x === x && p.y === y && p.z === z && r.x === roll && r.y === -angle && r.z === pitch) return false;
    p.set(x, y, z);
    r.set(roll, -angle, pitch);
    return true;
  }
}
