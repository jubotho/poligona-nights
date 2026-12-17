import { TEXT } from '../../data/text';
import * as THREE from 'three';
import type { Slot } from '../../game/Slot';
import { JOB_MARK } from '../../data/jobs';
import { WORLD_CONFIG } from '../../data/world';
import type { Payphone, Pickup } from '../../entities/Entity';
import type { Npc } from '../../entities/Npc';
import type { Vehicle } from '../../entities/Vehicle';
import { M } from '../../core/math';
import { TOUCH_FIRST } from '../../core/Device';
import { ON_FOOT } from '../../data/onFoot';
import { REAL_PEOPLE, bodiesFor } from '../../data/people';
import { buildPerson, posePerson } from './personModel';
import { RealPeople, wantsRealPeople } from './RealPeople';
import type { Candidate } from './RealPeople';
import type { PersonView } from './personModel';
import { buildPayphone, buildPickup } from './propModels';
import { Batches } from './Batches';
import { S } from './util';
import type { Ground } from './util';
import { burnPaint } from './carLook';
import type { Beam } from './HeadLights3D';
import { DentedBody } from './DentedBody';
import { Debris3D } from './Debris3D';
import type { Kicker } from './Debris3D';
import { CAR_PARTS } from '../../data/carParts';
import { disposeMerged } from './mergeStatic';
import { buildVehicle, HEAD_OFF, HEAD_ON, TAIL_BRAKE, TAIL_OFF, TAIL_ON } from './vehicleModel';
import type { VehicleView } from './vehicleModel';

/** People are drawn a little larger than life so they read from the camera's height. */
export const PERSON_SCALE_3D = 1.28;
/** In a room people are drawn nearly life size: there is a ceiling to measure them against. */
const INDOOR_SCALE = 0.82;
/** Metres round a person's feet that hold all of them, lying down included. */
const PERSON_RADIUS = 2.6;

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

/**
 * Everything that moves: vehicles, people, the players, pickups, payphones and
 * the mission beacon. Views are created when an entity
 * first shows up and dropped when it is gone.
 */
export class Actors3D {
  readonly group = new THREE.Group();
  private vehicles = new Map<Vehicle, VehicleView>();
  private people = new Map<Npc, PersonView>();
  private pickups = new Map<Pickup, THREE.Group>();
  private phones = new Map<Payphone, ReturnType<typeof buildPayphone>>();
  /** Entities seen this frame, reused to sweep stale views. */
  private listed = new Set<object>();
  /** Every player's hero, by their slot. */
  private heroes = new Map<Slot, PersonView>();
  private beaconColumn: THREE.Mesh;
  private beaconRing: THREE.Mesh;
  private beaconCone: THREE.Mesh;
  private beaconMats: THREE.MeshBasicMaterial[];
  /** The mark over someone who has a job for you (game/Encounters.ts): one for each of them. */
  private marks = new Map<Npc, THREE.Mesh>();
  private readonly markGeo = new THREE.OctahedronGeometry(0.24, 0).scale(1, 1.5, 1);
  private readonly markMat = new THREE.MeshBasicMaterial({ color: JOB_MARK.color, transparent: true, opacity: 0.95, depthWrite: false });
  stats = { vehicles: 0, npcs: 0 };
  /** The cars in sight with their headlights on this frame (the first `beamCount` of the list; `HeadLights3D` lights the city with the nearest). */
  readonly beams: Beam[] = [];
  beamCount = 0;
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
  private candViews: PersonView[] = [];
  private ncand = 0;
  private lastTime = -1;

  /** Draw the viewer's own hero (not when the camera is in the hero's eyes). */
  showBody = true;
  /** The room the camera is in ('' = the street): only what is there is drawn. */
  space = '';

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

  /** `lights` = headlights and tail lights are on (dusk and night); everything stands on `ground`. */
  sync(me: Slot, alpha: number, time: number, lights: boolean, ground: Ground): void {
    const view = me.camera.viewBounds(40 * 14);
    const vis = (x: number, y: number): boolean => x > view.minX && x < view.maxX && y > view.minY && y < view.maxY;
    const dt = this.lastTime < 0 ? 0 : Math.min(0.1, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    this.ncand = 0;
    const p0 = me.player.vehicle ?? me.player;
    const cx = p0.rx(alpha),
      cy = p0.ry(alpha);

    // ---- vehicles
    let nv = 0;
    this.beamCount = 0;
    // one car's damage is shown in a frame: a pile-up spreads over a few frames
    let pressed = false;
    let nkick = 0;
    for (const v of me.g.vehicles) {
      if (!v.alive) continue;
      let view3 = this.vehicles.get(v);
      if (!view3) {
        this.vehicles.set(v, (view3 = buildVehicle(v)));
        // heading, then nose up / down, then leaning to a side
        view3.group.rotation.order = 'YZX';
        this.group.add(view3.group);
        this.batches.adopt(view3.group, v.def.length * 0.6 + 1);
      }
      const x = v.rx(alpha),
        y = v.ry(alpha);
      const on = !this.space && vis(x, y);
      view3.group.visible = on;
      if (!on) {
        // what it loses out of sight is not seen to fall when it comes back
        if (v.dentRev !== view3.dentRev) view3.sheds = false;
        continue;
      }
      nv++;
      this.standOnSlope(view3.group, x * S, y * S, v.rangle(alpha), v.def.length, v.def.width, ground);
      for (const p of view3.steer) p.rotation.y = -v.steerAngle;
      if (v.dentRev !== view3.dentRev && !pressed) {
        // shown once each time its dents or its parts change (made at the first), never every frame
        view3.dentRev = v.dentRev;
        if (v.dents.length || v.parts || view3.dented) {
          pressed = true;
          view3.dented ??= this.dentable(view3, v);
          // a part that goes while the car is in sight falls on the road; a car first seen without it drops nothing
          for (const shed of view3.dented.show(v.dents, v.parts, view3.sheds)) this.debris.add(shed, view3.group, v.vx * S, v.vy * S);
        }
      }
      if (v.dentRev === view3.dentRev) view3.sheds = true;
      if (this.debris.count && (v.vx !== 0 || v.vy !== 0)) {
        const k = (this.kickers[nkick++] ??= { x: 0, z: 0, vx: 0, vz: 0, r: 0 });
        k.x = x * S;
        k.z = y * S;
        k.vx = v.vx * S;
        k.vz = v.vy * S;
        k.r = v.def.width * 0.5 + 0.35;
      }
      if (v.wreck !== view3.wreck || v.color !== view3.color) {
        view3.wreck = v.wreck;
        view3.color = v.color;
        burnPaint(view3.bodyMat, v.wreck, v.color);
      }
      const lit = lights && !v.wreck && !v.onFire && v.occupied;
      if (lit && !v.def.towed) {
        const a = v.rangle(alpha),
          g = view3.group.position;
        const b = (this.beams[this.beamCount++] ??= { x: 0, y: 0, z: 0, dx: 1, dz: 0, halfWidth: 1, d: 0 });
        b.dx = Math.cos(a);
        b.dz = Math.sin(a);
        b.x = g.x + b.dx * v.def.length * 0.5;
        b.z = g.z + b.dz * v.def.length * 0.5;
        b.y = g.y;
        b.halfWidth = v.def.width * 0.5;
        b.d = Math.hypot(x - cx, y - cy) * S;
      }
      for (const h of view3.heads) h.material = lit ? HEAD_ON : HEAD_OFF;
      for (const t of view3.tails) t.material = v.wreck ? TAIL_OFF : v.braking && v.occupied ? TAIL_BRAKE : lit ? TAIL_ON : TAIL_OFF;
      if (view3.barRed && view3.barBlue) {
        const phase = v.sirenOn ? Math.floor(time * 7) % 2 : -1;
        (view3.barRed.material as THREE.MeshLambertMaterial).emissiveIntensity = phase === 0 ? 4 : 0.15;
        (view3.barBlue.material as THREE.MeshLambertMaterial).emissiveIntensity = phase === 1 ? 4 : 0.15;
      }
    }
    this.debris.group.visible = !this.space;
    this.debris.update(dt, ground, this.kickers, nkick);
    this.listed.clear();
    for (const v of me.g.vehicles) if (v.alive) this.listed.add(v);
    sweep(this.vehicles, this.listed, (view3) => {
      this.group.remove(view3.group);
      this.batches.release(view3.group);
      view3.bodyMat.dispose();
      view3.dented?.dispose();
      disposeMerged(view3.group);
    });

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
      posePerson(pv, x, y, n.rangle(alpha), { walkPhase: n.walkPhase, moving: Math.hypot(n.vx, n.vy) > 6, lying: false, air: false });
      if (this.space) pv.inner.scale.multiplyScalar(INDOOR_SCALE);
      pv.group.position.y = ground(x * S, y * S);
      if (this.real) {
        const list = bodiesFor(n.type.id);
        const d = Math.hypot(x - me.player.x, y - me.player.y) / M;
        const talking = me.dialog.active && !!(n.talk || n.character) && d < 4;
        this.candidate(n, list[n.id % list.length]!, pv, x, y, pv.group.position.y, n.rangle(alpha), Math.hypot(n.vx, n.vy) / M, cx, cy, talking, false);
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
      let pv = this.heroes.get(s);
      if (!pv) {
        this.heroes.set(s, (pv = buildPerson(WORLD_CONFIG.playerLook)));
        this.group.add(pv.group);
        this.batches.adopt(pv.group, PERSON_RADIUS);
      }
      const x = p.rx(alpha),
        y = p.ry(alpha);
      const blink = p.invuln > 0 && Math.floor(time * 14) % 2 === 0;
      pv.group.visible = !p.vehicle && !blink && (s === me ? this.showBody : p.indoor === this.space && vis(x, y));
      if (!pv.group.visible) continue;
      posePerson(pv, x, y, p.rangle(alpha), { walkPhase: p.walkPhase, moving: p.moving, lying: p.dead, air: p.airborne });
      if (this.space) pv.inner.scale.multiplyScalar(INDOOR_SCALE);
      pv.group.position.y = ground(x * S, y * S) + p.rz(alpha) * S;
      // knocked out: the boxes lie down, the real body has no such pose yet
      if (this.real && !p.dead) {
        // another player's hero in the shared world carries only whether it walks or runs (net/Mirror.ts)
        const speed = Math.hypot(p.vx, p.vy) / M || (p.moving ? (p.wantRun ? ON_FOOT.run : ON_FOOT.walk) : 0);
        this.candidate(s, REAL_PEOPLE.hero, pv, x, y, pv.group.position.y, p.rangle(alpha), speed, cx, cy, false, p.airborne);
      }
    }
    // the nearest people drawn real, in place of their boxes
    if (this.real) {
      this.real.draw(this.cands, this.ncand, dt);
      for (let i = 0; i < this.ncand; i++) if (this.cands[i]!.real) this.candViews[i]!.group.visible = false;
    }
    this.listed.clear();
    for (const s of me.g.slots) this.listed.add(s);
    sweep(this.heroes, this.listed, (pv) => {
      this.group.remove(pv.group);
      this.batches.release(pv.group);
    });
    const playing = me.state === 'playing';

    // ---- pickups
    for (const pk of me.g.pickups) {
      let pg = this.pickups.get(pk);
      if (!pg) {
        this.pickups.set(pk, (pg = buildPickup(pk.def)));
        this.group.add(pg);
      }
      // another player's quest pickups are theirs to see
      pg.visible = !this.space && pk.active && (!pk.owner || pk.owner === me.id) && vis(pk.x, pk.y);
      if (!pg.visible) continue;
      pg.position.set(pk.x * S, ground(pk.x * S, pk.y * S), pk.y * S);
      const spin = pg.children[0]!;
      spin.position.y = 0.95 + Math.sin(time * 3 + pk.x * 0.01) * 0.14;
      spin.rotation.y = time * 2 + pk.x;
    }
    this.listed.clear();
    for (const pk of me.g.pickups) this.listed.add(pk);
    sweep(this.pickups, this.listed, (pg) => this.group.remove(pg));

    // ---- payphones
    for (const ph of me.g.payphones) {
      let pv = this.phones.get(ph);
      if (!pv) {
        this.phones.set(ph, (pv = buildPayphone()));
        pv.group.rotation.y = -ph.angle;
        this.group.add(pv.group);
      }
      pv.group.visible = !this.space;
      pv.group.position.set(ph.x * S, ground(ph.x * S, ph.y * S), ph.y * S);
      const pulse = 0.5 + 0.5 * Math.sin(time * 9);
      const ringing = me.interaction.rings.has(ph.id);
      pv.lampMat.emissive.set(ringing ? PINK : '#6fa8ff');
      pv.lampMat.emissiveIntensity = ringing ? 1.5 + pulse * 3 : lights ? 1.2 : 0.3;
      pv.halo.visible = ringing;
      pv.halo.scale.setScalar(4 + pulse * 3);
    }
    this.listed.clear();
    for (const ph of me.g.payphones) this.listed.add(ph);
    sweep(this.phones, this.listed, (pv) => this.group.remove(pv.group));

    // ---- mission beacon
    const marker = playing && !this.space ? me.gps.target() : null;
    this.beaconColumn.visible = this.beaconRing.visible = this.beaconCone.visible = false;
    if (marker) {
      const color = marker.side ? JOB_MARK.side : marker.label === TEXT.gps.waypoint ? CYAN : PINK;
      for (const m of this.beaconMats) m.color.set(color);
      const mx = marker.x * S,
        mz = marker.y * S;
      const my = ground(mx, mz);
      const pulse = (time * 0.8) % 1;
      if (marker.kind === 'place') {
        const r = Math.max(marker.radius * S, 1.6);
        this.beaconColumn.visible = this.beaconRing.visible = true;
        const cr = Math.min(r, 2.6) * (0.55 + 0.08 * Math.sin(time * 4));
        this.beaconColumn.position.set(mx, my, mz);
        this.beaconColumn.scale.set(cr, 34, cr);
        this.beaconRing.position.set(mx, my + 0.14, mz);
        this.beaconRing.scale.setScalar(r * (0.55 + pulse * 0.45));
      } else {
        const tall = marker.kind === 'vehicle' ? 3.4 : 3.1;
        this.beaconCone.visible = this.beaconRing.visible = true;
        this.beaconCone.position.set(mx, my + tall + Math.sin(time * 6) * 0.2, mz);
        this.beaconCone.rotation.y = time * 3;
        this.beaconRing.position.set(mx, my + 0.14, mz);
        this.beaconRing.scale.setScalar((marker.kind === 'vehicle' ? 3 : 1.1) * (0.8 + pulse * 0.3));
      }
    }
  }

  /** Someone who may be drawn real this frame (positions in world units, `gy` in scene metres). */
  private candidate(
    key: object,
    body: Candidate['body'],
    pv: PersonView,
    x: number,
    y: number,
    gy: number,
    angle: number,
    speed: number,
    cx: number,
    cy: number,
    talking: boolean,
    air: boolean,
  ): void {
    let c = this.cands[this.ncand];
    if (!c) {
      c = { key, body, dist: 0, real: false, m: { x: 0, y: 0, z: 0, angle: 0, speed: 0, talking: false, air: false, indoor: false } };
      this.cands.push(c);
    }
    c.key = key;
    c.body = body;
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
    this.candViews[this.ncand] = pv;
    this.ncand++;
  }

  /** The damage of a car's body: its static meshes (not the flashing beacons), the lamps and plates moved with them, its parts. */
  private dentable(view3: VehicleView, v: Vehicle): DentedBody {
    const beacons = new Set<THREE.Object3D>([view3.barRed, view3.barBlue].filter((b) => !!b));
    const parts = view3.fit && { fit: view3.fit, flip: v.id % 2 ? 1 : -1, paint: view3.bodyMat };
    return new DentedBody(view3.group, beacons, [...view3.heads, ...view3.tails, ...view3.plates], view3.dentFit, parts);
  }

  /** A car on the real ground: at the mean height under its corners, tilted along the slope. */
  private standOnSlope(o: THREE.Object3D, x: number, z: number, angle: number, length: number, width: number, ground: Ground): void {
    const fx = Math.cos(angle) * (length / 2),
      fz = Math.sin(angle) * (length / 2);
    // to the right of the heading (z is south)
    const rx = -Math.sin(angle) * (width / 2),
      rz = Math.cos(angle) * (width / 2);
    const front = ground(x + fx, z + fz),
      back = ground(x - fx, z - fz),
      right = ground(x + rx, z + rz),
      left = ground(x - rx, z - rz);
    o.position.set(x, (front + back + right + left) / 4, z);
    o.rotation.set(Math.atan2(left - right, width), -angle, Math.atan2(front - back, length));
  }
}
