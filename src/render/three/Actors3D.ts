import { TEXT } from '../../data/text';
import * as THREE from 'three';
import type { Slot } from '../../game/Slot';
import { JOB_MARK } from '../../data/jobs';
import { WORLD_CONFIG } from '../../data/world';
import type { Payphone, Pickup } from '../../entities/Entity';
import type { Npc } from '../../entities/Npc';
import type { Vehicle } from '../../entities/Vehicle';
import { buildPerson, posePerson } from './personModel';
import type { PersonView } from './personModel';
import { buildPayphone, buildPickup } from './propModels';
import { Batches } from './Batches';
import { S } from './util';
import type { Ground } from './util';
import { burnPaint } from './carLook';
import { disposeMerged } from './mergeStatic';
import { buildVehicle, CODE_LAMPS } from './vehicleModel';
import type { VehicleView } from './vehicleModel';
import { buildModelVehicle, hasModel } from './modelCars';
import { M } from '../../core/math';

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
  /** Cars near the player drawn from their ready-made model (modelCars.ts), kept while they stay near. */
  private models = new Map<Vehicle, VehicleView>();
  /** Metres from the player within which a car with a ready-made model is drawn from it (`carModels` in QUALITY). */
  modelNear = 0;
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
  /** The parts all people and cars share, drawn together. */
  readonly batches = new Batches();

  /** Draw the viewer's own hero (not when the camera is in the hero's eyes). */
  showBody = true;
  /** The room the camera is in ('' = the street): only what is there is drawn. */
  space = '';

  constructor() {
    this.group.add(this.batches.group);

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

  private adoptVehicle(view3: VehicleView, v: Vehicle): VehicleView {
    // heading, then nose up / down, then leaning to a side
    view3.group.rotation.order = 'YZX';
    this.group.add(view3.group);
    this.batches.adopt(view3.group, v.def.length * 0.6 + 1);
    return view3;
  }

  private dropVehicle(view3: VehicleView): void {
    this.group.remove(view3.group);
    this.batches.release(view3.group);
    view3.bodyMat.dispose();
    disposeMerged(view3.group);
  }

  /** `lights` = headlights and tail lights are on (dusk and night); everything stands on `ground`. */
  sync(me: Slot, alpha: number, time: number, lights: boolean, ground: Ground): void {
    const view = me.camera.viewBounds(40 * 14);
    const vis = (x: number, y: number): boolean => x > view.minX && x < view.maxX && y > view.minY && y < view.maxY;

    // ---- vehicles: near the player a car with a ready-made model is drawn from it, further away in code
    let nv = 0;
    const me3 = me.player.vehicle ?? me.player;
    const fx = me3.rx(alpha),
      fy = me3.ry(alpha);
    for (const v of me.g.vehicles) {
      if (!v.alive) continue;
      let code = this.vehicles.get(v);
      if (!code) this.vehicles.set(v, (code = this.adoptVehicle(buildVehicle(v), v)));
      let model = this.models.get(v);
      const x = v.rx(alpha),
        y = v.ry(alpha);
      const on = !this.space && vis(x, y);
      let useModel = false;
      if (on && this.modelNear > 0 && hasModel(v.def.id)) {
        const d = Math.hypot(x - fx, y - fy) / M;
        // a little further to let go of it than to take it, so a car at the edge does not flicker
        if (d < (model?.group.visible ? this.modelNear * 1.15 : this.modelNear)) {
          const built = model ?? buildModelVehicle(v);
          if (built && !model) this.models.set(v, (model = this.adoptVehicle(built, v)));
          useModel = !!model;
        } else if (model && d > this.modelNear * 2) {
          this.dropVehicle(model);
          this.models.delete(v);
          model = undefined;
        }
      }
      code.group.visible = on && !useModel;
      if (model) model.group.visible = on && useModel;
      if (!on) continue;
      nv++;
      const view3 = useModel ? model! : code;
      this.standOnSlope(view3.group, x * S, y * S, v.rangle(alpha), v.def.length, v.def.width, ground);
      for (const p of view3.steer) p.rotation.y = -v.steerAngle;
      if (v.wreck !== view3.wreck || v.color !== view3.color) {
        view3.wreck = v.wreck;
        view3.color = v.color;
        burnPaint(view3.bodyMat, v.wreck, v.color);
      }
      const lit = lights && !v.wreck && !v.onFire && v.occupied;
      const lamps = view3.lamps ?? CODE_LAMPS;
      for (const h of view3.heads) h.material = lit ? lamps.headOn : lamps.headOff;
      for (const t of view3.tails) t.material = v.wreck ? lamps.tailOff : v.braking && v.occupied ? lamps.tailBrake : lit ? lamps.tailOn : lamps.tailOff;
      if (view3.barRed && view3.barBlue) {
        const phase = v.sirenOn ? Math.floor(time * 7) % 2 : -1;
        (view3.barRed.material as THREE.MeshLambertMaterial).emissiveIntensity = phase === 0 ? 4 : 0.15;
        (view3.barBlue.material as THREE.MeshLambertMaterial).emissiveIntensity = phase === 1 ? 4 : 0.15;
      }
    }
    this.listed.clear();
    for (const v of me.g.vehicles) if (v.alive) this.listed.add(v);
    sweep(this.vehicles, this.listed, (view3) => this.dropVehicle(view3));
    sweep(this.models, this.listed, (view3) => this.dropVehicle(view3));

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
