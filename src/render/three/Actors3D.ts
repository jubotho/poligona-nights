import * as THREE from 'three';
import type { Game } from '../../Game';
import { clamp, clamp01 } from '../../core/math';
import { WORLD_CONFIG } from '../../data/world';
import type { Payphone, Pickup } from '../../entities/Entity';
import type { Npc } from '../../entities/Npc';
import type { Vehicle } from '../../entities/Vehicle';
import { BOX } from './parts';
import { buildPerson, posePerson } from './personModel';
import type { PersonView } from './personModel';
import { buildPayphone, buildPickup } from './propModels';
import { S } from './util';
import { burnPaint } from './carLook';
import { disposeMerged } from './mergeStatic';
import { buildVehicle, HEAD_OFF, HEAD_ON, TAIL_BRAKE, TAIL_OFF, TAIL_ON } from './vehicleModel';
import type { VehicleView } from './vehicleModel';

/** People are drawn a little larger than life so they read from the camera's height. */
export const PERSON_SCALE_3D = 1.28;

const PINK = '#ff2e88';
const CYAN = '#28e0ff';
const MAX_SHOTS = 128;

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
 * Everything that moves: vehicles, people, the player, pickups, payphones,
 * bullets and rockets, and the mission beacon. Views are created when an entity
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
  private player: PersonView;
  private playerRing: THREE.Mesh;
  private pointer: THREE.Mesh;
  private shots: THREE.InstancedMesh;
  private beaconColumn: THREE.Mesh;
  private beaconRing: THREE.Mesh;
  private beaconCone: THREE.Mesh;
  private beaconMats: THREE.MeshBasicMaterial[];
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v3 = new THREE.Vector3();
  private s3 = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private white = new THREE.Color('#fff3cf');
  private olive = new THREE.Color('#5a6148');
  stats = { vehicles: 0, npcs: 0 };

  /** What of the hero the current camera shows: the body (not from the eyes) and the ring / pointer. */
  private showBody = true;
  private showMarkers = true;
  showPlayer(body: boolean, markers: boolean): void {
    this.showBody = body;
    this.showMarkers = markers;
  }

  /** Draw the player's ring over everything (used where buildings cannot be faded). */
  showThrough(on: boolean): void {
    const m = this.playerRing.material as THREE.MeshBasicMaterial;
    m.depthTest = !on;
    m.opacity = on ? 0.9 : 0.7;
    this.playerRing.renderOrder = on ? 59 : 11;
  }

  constructor() {
    this.player = buildPerson(WORLD_CONFIG.playerLook);
    this.group.add(this.player.group);
    // a ring under the feet and a marker that shows through anything, so you never lose yourself
    this.playerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.74, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -12, polygonOffsetUnits: -24 }),
    );
    this.playerRing.renderOrder = 11;
    this.group.add(this.playerRing);
    this.pointer = new THREE.Mesh(
      new THREE.ConeGeometry(0.34, 0.6, 4).rotateX(Math.PI),
      new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false }),
    );
    this.pointer.renderOrder = 60;
    this.group.add(this.pointer);

    this.shots = new THREE.InstancedMesh(BOX, new THREE.MeshBasicMaterial({ color: 0xffffff }), MAX_SHOTS);
    this.shots.count = 0;
    this.shots.frustumCulled = false;
    this.group.add(this.shots);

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

  /** `lights` = headlights and tail lights are on (dusk and night). */
  sync(g: Game, alpha: number, time: number, lights: boolean): void {
    const view = g.camera.viewBounds(40 * 14);
    const vis = (x: number, y: number): boolean => x > view.minX && x < view.maxX && y > view.minY && y < view.maxY;

    // ---- vehicles
    let nv = 0;
    for (const v of g.vehicles) {
      if (!v.alive) continue;
      let view3 = this.vehicles.get(v);
      if (!view3) {
        this.vehicles.set(v, (view3 = buildVehicle(v)));
        this.group.add(view3.group);
      }
      const x = v.rx(alpha),
        y = v.ry(alpha);
      const on = vis(x, y);
      view3.group.visible = on;
      if (!on) continue;
      nv++;
      view3.group.position.set(x * S, 0, y * S);
      view3.group.rotation.y = -v.rangle(alpha);
      for (const p of view3.steer) p.rotation.y = -v.steerAngle;
      if (v.wreck !== view3.wreck || v.color !== view3.color) {
        view3.wreck = v.wreck;
        view3.color = v.color;
        burnPaint(view3.bodyMat, v.wreck, v.color);
      }
      const lit = lights && !v.wreck && !v.onFire && v.occupied;
      for (const h of view3.heads) h.material = lit ? HEAD_ON : HEAD_OFF;
      for (const t of view3.tails) t.material = v.wreck ? TAIL_OFF : v.braking && v.occupied ? TAIL_BRAKE : lit ? TAIL_ON : TAIL_OFF;
      if (view3.barRed && view3.barBlue) {
        const phase = v.sirenOn ? Math.floor(time * 7) % 2 : -1;
        (view3.barRed.material as THREE.MeshLambertMaterial).emissiveIntensity = phase === 0 ? 4 : 0.15;
        (view3.barBlue.material as THREE.MeshLambertMaterial).emissiveIntensity = phase === 1 ? 4 : 0.15;
      }
    }
    this.listed.clear();
    for (const v of g.vehicles) if (v.alive) this.listed.add(v);
    sweep(this.vehicles, this.listed, (view3) => {
      this.group.remove(view3.group);
      view3.bodyMat.dispose();
      disposeMerged(view3.group);
    });

    // ---- people
    let nn = 0;
    for (const n of g.npcs) {
      if (!n.alive || n.vehicle) {
        const gone = this.people.get(n);
        if (gone) gone.group.visible = false;
        continue;
      }
      let pv = this.people.get(n);
      if (!pv) {
        const l = n.type.look;
        this.people.set(n, (pv = buildPerson({ ...n.look, hat: l.hat, hatColor: l.hatColor, build: l.build })));
        this.group.add(pv.group);
      }
      const x = n.rx(alpha),
        y = n.ry(alpha);
      const on = vis(x, y);
      pv.group.visible = on;
      if (!on) continue;
      if (!n.dead) nn++;
      posePerson(pv, x, y, n.rangle(alpha), {
        walkPhase: n.walkPhase, moving: Math.hypot(n.vx, n.vy) > 6, weapon: n.state === 'combat' || n.hostile ? n.weapon : null,
        punch: n.punchAnim, recoil: n.recoilAnim, lying: n.dead || n.state === 'down',
        fade: n.dead ? clamp01(1 - (n.deadTime - 18) / 6) : 1, rolling: 0,
      });
    }
    this.listed.clear();
    for (const n of g.npcs) if (n.alive) this.listed.add(n);
    sweep(this.people, this.listed, (pv) => this.group.remove(pv.group));
    this.stats.vehicles = nv;
    this.stats.npcs = nn;

    // ---- the player
    const p = g.player;
    const car = p.vehicle;
    const fx = car ? car.rx(alpha) : p.rx(alpha),
      fy = car ? car.ry(alpha) : p.ry(alpha);
    this.player.group.visible = !car;
    const playing = g.state === 'playing';
    if (!car) {
      const blink = p.invuln > 0 && p.dashTime <= 0 && Math.floor(time * 14) % 2 === 0;
      this.player.group.visible = !blink && this.showBody;
      posePerson(this.player, fx, fy, p.rangle(alpha), {
        walkPhase: p.walkPhase, moving: p.moving, weapon: p.current.def, punch: p.punchAnim, recoil: p.recoilAnim,
        lying: p.dead, fade: 1, rolling: p.dashTime,
      });
    }
    this.playerRing.visible = playing && !p.dead && this.showMarkers;
    this.playerRing.position.set(fx * S, 0.1, fy * S);
    this.playerRing.scale.setScalar(car ? Math.max(car.def.length, car.def.width) * 0.78 : 1);
    this.pointer.visible = playing && !p.dead && this.showMarkers;
    this.pointer.position.set(fx * S, (car ? 3.3 : 3.0) + Math.sin(time * 5) * 0.12, fy * S);
    this.pointer.rotation.y = time * 2;

    // ---- pickups
    for (const pk of g.pickups) {
      let pg = this.pickups.get(pk);
      if (!pg) {
        this.pickups.set(pk, (pg = buildPickup(pk.def)));
        this.group.add(pg);
      }
      pg.visible = pk.active && vis(pk.x, pk.y);
      if (!pg.visible) continue;
      pg.position.set(pk.x * S, 0, pk.y * S);
      const spin = pg.children[0]!;
      spin.position.y = 0.95 + Math.sin(time * 3 + pk.x * 0.01) * 0.14;
      spin.rotation.y = time * 2 + pk.x;
    }
    this.listed.clear();
    for (const pk of g.pickups) this.listed.add(pk);
    sweep(this.pickups, this.listed, (pg) => this.group.remove(pg));

    // ---- payphones
    for (const ph of g.payphones) {
      let pv = this.phones.get(ph);
      if (!pv) {
        this.phones.set(ph, (pv = buildPayphone()));
        pv.group.position.set(ph.x * S, 0, ph.y * S);
        pv.group.rotation.y = -ph.angle;
        this.group.add(pv.group);
      }
      const pulse = 0.5 + 0.5 * Math.sin(time * 9);
      pv.lampMat.emissive.set(ph.ringing ? PINK : '#6fa8ff');
      pv.lampMat.emissiveIntensity = ph.ringing ? 1.5 + pulse * 3 : lights ? 1.2 : 0.3;
      pv.halo.visible = ph.ringing;
      pv.halo.scale.setScalar(4 + pulse * 3);
    }
    this.listed.clear();
    for (const ph of g.payphones) this.listed.add(ph);
    sweep(this.phones, this.listed, (pv) => this.group.remove(pv.group));

    // ---- bullets and rockets
    let ns = 0;
    for (const pr of g.projectiles) {
      if (ns >= MAX_SHOTS) break;
      const x = pr.rx(alpha),
        y = pr.ry(alpha);
      const sp = Math.hypot(pr.vx, pr.vy) || 1;
      this.q.setFromAxisAngle(this.up, -Math.atan2(pr.vy, pr.vx));
      if (pr.isRocket) this.s3.set(0.9, 0.18, 0.18);
      else this.s3.set(clamp(pr.age * sp * S, 0.3, pr.weapon.projectile === 'pellet' ? 0.8 : 1.5), 0.05, 0.05);
      this.m4.compose(this.v3.set(x * S, 1.25, y * S), this.q, this.s3);
      this.shots.setMatrixAt(ns, this.m4);
      this.shots.setColorAt(ns, pr.isRocket ? this.olive : this.white);
      ns++;
    }
    this.shots.count = ns;
    if (ns > 0) {
      this.shots.instanceMatrix.needsUpdate = true;
      if (this.shots.instanceColor) this.shots.instanceColor.needsUpdate = true;
    }

    // ---- mission beacon
    const marker = playing ? g.gps.target() : null;
    this.beaconColumn.visible = this.beaconRing.visible = this.beaconCone.visible = false;
    if (marker) {
      const color = marker.label === 'WAYPOINT' ? CYAN : PINK;
      for (const m of this.beaconMats) m.color.set(color);
      const mx = marker.x * S,
        mz = marker.y * S;
      const pulse = (time * 0.8) % 1;
      if (marker.kind === 'place') {
        const r = Math.max(marker.radius * S, 1.6);
        this.beaconColumn.visible = this.beaconRing.visible = true;
        const cr = Math.min(r, 2.6) * (0.55 + 0.08 * Math.sin(time * 4));
        this.beaconColumn.position.set(mx, 0, mz);
        this.beaconColumn.scale.set(cr, 34, cr);
        this.beaconRing.position.set(mx, 0.14, mz);
        this.beaconRing.scale.setScalar(r * (0.55 + pulse * 0.45));
      } else {
        const tall = marker.kind === 'vehicle' ? 3.4 : 3.1;
        this.beaconCone.visible = this.beaconRing.visible = true;
        this.beaconCone.position.set(mx, tall + Math.sin(time * 6) * 0.2, mz);
        this.beaconCone.rotation.y = time * 3;
        this.beaconRing.position.set(mx, 0.14, mz);
        this.beaconRing.scale.setScalar((marker.kind === 'vehicle' ? 3 : 1.1) * (0.8 + pulse * 0.3));
      }
    }
  }

  /** Vehicles whose headlights should throw real light, nearest first. */
  headlightSources(g: Game, alpha: number, fx: number, fy: number, out: { x: number; y: number; angle: number; d: number }[]): void {
    out.length = 0;
    for (const v of g.vehicles) {
      if (!v.alive || v.wreck || v.onFire || !v.occupied) continue;
      const x = v.rx(alpha),
        y = v.ry(alpha);
      const d = Math.hypot(x - fx, y - fy) - (v.driver === 'player' ? 1e6 : 0);
      if (d > 90 * 14) continue;
      const a = v.rangle(alpha);
      out.push({ x: x + Math.cos(a) * v.halfL, y: y + Math.sin(a) * v.halfL, angle: a, d });
    }
    out.sort((a, b) => a.d - b.d);
  }
}
