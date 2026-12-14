import * as THREE from 'three';
import type { Game } from '../../Game';
import { clamp, clamp01 } from '../../core/math';
import type { VehicleDef } from '../../data/vehicles';
import type { WeaponDef } from '../../data/weapons';
import { WORLD_CONFIG } from '../../data/world';
import type { PickupDef } from '../../data/world';
import type { Payphone, Pickup } from '../../entities/Entity';
import type { Npc } from '../../entities/Npc';
import type { Vehicle } from '../../entities/Vehicle';
import { glowTexture } from './textures';
import { S, parseColor } from './util';

/** People are drawn a little larger than life so they read from the camera's height. */
export const PERSON_SCALE_3D = 1.28;

const BOX = new THREE.BoxGeometry(1, 1, 1);
const WHEEL = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 12).rotateX(Math.PI / 2);

const mats = new Map<string, THREE.MeshLambertMaterial>();
/** Shared flat-colour material (optionally self-lit). */
function mat(color: string, glow = 0): THREE.MeshLambertMaterial {
  const key = `${color}|${glow}`;
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color: parseColor(color) });
    if (glow > 0) {
      m.emissive = parseColor(color).clone();
      m.emissiveIntensity = glow;
    }
    mats.set(key, m);
  }
  return m;
}

function box(parent: THREE.Object3D, m: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number, shadow = false): THREE.Mesh {
  const mesh = new THREE.Mesh(BOX, m);
  mesh.scale.set(sx, sy, sz);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  parent.add(mesh);
  return mesh;
}

// ------------------------------------------------------------------ vehicles
interface FeatureCtx {
  group: THREE.Group;
  def: VehicleDef;
  L: number;
  W: number;
  /** Height of the roof above the road. */
  roofY: number;
  /** Centre of the cabin along the body. */
  cabinX: number;
  /** How much taller than a saloon the body stands (1 for ordinary cars). */
  tall: number;
  view: VehicleView;
}

/**
 * 3D VEHICLE PARTS — the counterpart of `VEHICLE_FEATURES` in EntityRenderer.
 * A vehicle's `features` list names entries here; unknown names are ignored.
 */
export const VEHICLE_FEATURES_3D: Record<string, (c: FeatureCtx) => void> = {
  taxiSign: (c) => {
    box(c.group, mat('#ffd84a', 0.8), 0.28, 0.16, 0.5, c.cabinX, c.roofY + 0.1, 0);
  },
  checker: (c) => {
    for (const side of [-1, 1]) box(c.group, mat('#18181a'), c.L * 0.6, 0.1, 0.02, 0, 0.66, side * (c.W / 2 + 0.005));
  },
  lightbar: (c) => {
    box(c.group, mat('#22252b'), 0.3, 0.06, c.W * 0.62, c.cabinX, c.roofY + 0.04, 0);
    c.view.barRed = box(c.group, new THREE.MeshLambertMaterial({ color: '#ff2b3a', emissive: '#ff2b3a', emissiveIntensity: 0.15 }), 0.26, 0.12, c.W * 0.28, c.cabinX, c.roofY + 0.12, -c.W * 0.16);
    c.view.barBlue = box(c.group, new THREE.MeshLambertMaterial({ color: '#2f6bff', emissive: '#2f6bff', emissiveIntensity: 0.15 }), 0.26, 0.12, c.W * 0.28, c.cabinX, c.roofY + 0.12, c.W * 0.16);
  },
  bullbar: (c) => {
    box(c.group, mat('#16181c'), 0.1, 0.42, c.W * 0.8, c.L / 2 + 0.1, 0.52, 0);
  },
  policeLivery: (c) => {
    for (const side of [-1, 1]) box(c.group, mat(c.def.style.trim), c.L * 0.82, 0.16, 0.02, 0, 0.6, side * (c.W / 2 + 0.005));
  },
  swatLivery: (c) => {
    for (const side of [-1, 1]) box(c.group, mat('#d8dde4'), c.L * 0.5, 0.1, 0.02, -c.L * 0.12, 1.3, side * (c.W / 2 + 0.005));
  },
  spoiler: (c) => {
    box(c.group, mat('#15161a'), 0.22, 0.05, c.W * 0.9, -c.L / 2 + 0.16, 1.06, 0);
    for (const side of [-1, 1]) box(c.group, mat('#15161a'), 0.08, 0.18, 0.06, -c.L / 2 + 0.16, 0.96, side * c.W * 0.36);
  },
  stripe: (c) => {
    for (const side of [-1, 1]) box(c.group, mat('#f3f1ea'), c.L * 0.99, 0.012, 0.16, 0, 0.887, side * 0.17);
  },
  chromeBumpers: (c) => {
    for (const end of [-1, 1]) box(c.group, mat('#c9ccd0'), 0.07, 0.07, c.W * 0.96, end * (c.L / 2 + 0.05), 0.5, 0);
  },
  /** Unpainted sills and wheel arches of a crossover. */
  cladding: (c) => {
    const m = mat(c.def.style.trim);
    for (const side of [-1, 1]) {
      box(c.group, m, c.L * 0.99, 0.17 * c.tall, 0.03, 0, 0.345 * c.tall, side * (c.W / 2 + 0.008));
      for (const fx of [-1, 1]) box(c.group, m, 1.02, 0.36 * c.tall, 0.03, fx * c.L * 0.3, 0.44 * c.tall, side * (c.W / 2 + 0.01));
    }
  },
  grille: (c) => {
    box(c.group, mat('#0e0f11'), 0.05, 0.2 * c.tall, c.W * 0.44, c.L / 2 + 0.015, 0.7 * c.tall, 0);
    box(c.group, mat('#d3d6da'), 0.05, 0.035, c.W * 0.38, c.L / 2 + 0.03, 0.61 * c.tall, 0);
    for (const side of [-1, 1]) box(c.group, mat('#d3d6da'), 0.05, 0.19 * c.tall, 0.035, c.L / 2 + 0.03, 0.7 * c.tall, side * c.W * 0.2);
  },
  roofRails: (c) => {
    const len = (c.def.style.cabinEnd - c.def.style.cabinStart) * c.L * 0.74;
    for (const side of [-1, 1]) box(c.group, mat('#c9ccd0'), len, 0.05, 0.05, c.cabinX, c.roofY + 0.04, side * c.W * 0.36);
  },
};

interface VehicleView {
  group: THREE.Group;
  bodyMat: THREE.MeshLambertMaterial;
  steer: THREE.Object3D[];
  heads: THREE.Mesh[];
  tails: THREE.Mesh[];
  barRed: THREE.Mesh | null;
  barBlue: THREE.Mesh | null;
  wreck: boolean;
  color: string;
}

const HEAD_OFF = new THREE.MeshLambertMaterial({ color: '#d9d6c8' });
const HEAD_ON = new THREE.MeshLambertMaterial({ color: '#fff6d8', emissive: '#fff1c4', emissiveIntensity: 2.4 });
const TAIL_OFF = new THREE.MeshLambertMaterial({ color: '#6a1512' });
const TAIL_ON = new THREE.MeshLambertMaterial({ color: '#c2211c', emissive: '#ff2a20', emissiveIntensity: 1.1 });
const TAIL_BRAKE = new THREE.MeshLambertMaterial({ color: '#ff3a30', emissive: '#ff2a20', emissiveIntensity: 3.2 });
const TYRE = new THREE.MeshLambertMaterial({ color: '#111214' });

function buildVehicle(v: Vehicle): VehicleView {
  const def = v.def;
  const L = def.length,
    W = def.width;
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshLambertMaterial({ color: parseColor(v.color) });
  const view: VehicleView = { group, bodyMat, steer: [], heads: [], tails: [], barRed: null, barBlue: null, wreck: false, color: v.color };
  const st = def.style;
  const glass = mat(st.glass);
  const roofMat = st.roof === 'body' ? bodyMat : mat(st.roof);
  const xs = -L / 2 + st.cabinStart * L,
    xe = -L / 2 + st.cabinEnd * L;
  const van = st.cabinStart > 0.6;
  // everything above the road stretches for bodies taller than a saloon (crossovers, 4x4s)
  const tall = van ? 1 : (st.height ?? 1.4) / 1.4;
  // lower body
  box(group, bodyMat, L, 0.62 * tall, W, 0, 0.57 * tall, 0, true);
  let roofY: number;
  let cabinX = (xs + xe) / 2;
  if (van) {
    // tall cargo box behind a short glazed cab
    roofY = 1.98;
    box(group, bodyMat, xs + L / 2 - 0.05, 1.14, W * 0.98, (xs - L / 2) / 2, 1.44, 0, true);
    box(group, glass, xe - xs, 0.62, W * 0.92, cabinX, 1.19, 0);
    box(group, roofMat, xe - xs + 0.06, 0.08, W * 0.94, cabinX, 1.54, 0);
    cabinX = xs - 0.5;
  } else {
    roofY = 1.4 * tall;
    box(group, glass, xe - xs, 0.5 * tall, W * 0.86, cabinX, 1.13 * tall, 0, true);
    box(group, roofMat, (xe - xs) * 0.8, 0.07, W * 0.8, cabinX, roofY, 0);
    // pillars so the glasshouse does not read as a black box
    for (const side of [-1, 1]) {
      for (const px of [xs + 0.04, cabinX, xe - 0.04]) box(group, roofMat, 0.07, 0.5 * tall, 0.05, px, 1.13 * tall, side * W * 0.435);
    }
  }
  // bumpers in the trim colour
  for (const end of [-1, 1]) box(group, mat(st.trim), 0.12, 0.2 * tall, W * 0.98, end * (L / 2), 0.4 * tall, 0);
  // wheels: the front pair sits on pivots that follow the steering; taller bodies ride on bigger ones
  const wheelScale = Math.sqrt(tall);
  for (const fx of [-1, 1]) {
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(fx * L * 0.3, 0.34 * wheelScale, side * (W / 2 - 0.1));
      const wheel = new THREE.Mesh(WHEEL, TYRE);
      wheel.scale.set(wheelScale, wheelScale, 1);
      pivot.add(wheel);
      group.add(pivot);
      if (fx > 0) view.steer.push(pivot);
    }
  }
  for (const side of [-1, 1]) {
    view.heads.push(box(group, HEAD_OFF, 0.06, 0.14, W * 0.24, L / 2 + 0.01, 0.66 * tall, side * W * 0.32));
    view.tails.push(box(group, TAIL_OFF, 0.06, 0.13, W * 0.24, -L / 2 - 0.01, 0.7 * tall, side * W * 0.32));
  }
  const ctx: FeatureCtx = { group, def, L, W, roofY: roofY + 0.04, cabinX, tall, view };
  for (const f of def.features) VEHICLE_FEATURES_3D[f]?.(ctx);
  return view;
}

// -------------------------------------------------------------------- people
interface PersonLook {
  shirt: string;
  pants: string;
  skin: string;
  hair: string;
  hat: string;
  hatColor: string;
  build: number;
}
interface PersonView {
  group: THREE.Group;
  inner: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  gun: THREE.Mesh;
}

function buildPerson(look: PersonLook): PersonView {
  const group = new THREE.Group();
  const inner = new THREE.Group();
  group.add(inner);
  inner.scale.setScalar(PERSON_SCALE_3D);
  const b = look.build;
  const shirt = mat(look.shirt),
    pants = mat(look.pants),
    skin = mat(look.skin);
  const limb = (m: THREE.Material, len: number, thick: number, x: number, y: number, z: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    box(pivot, m, thick, len, thick, 0, -len / 2, 0, true);
    inner.add(pivot);
    return pivot;
  };
  const legL = limb(pants, 0.82, 0.18, 0, 0.82, -0.11),
    legR = limb(pants, 0.82, 0.18, 0, 0.82, 0.11);
  box(inner, shirt, 0.28, 0.6, 0.44 * b, 0, 1.12, 0, true);
  const armL = limb(shirt, 0.56, 0.13, 0, 1.4, -(0.22 * b + 0.075)),
    armR = limb(shirt, 0.56, 0.13, 0, 1.4, 0.22 * b + 0.075);
  box(armL, skin, 0.12, 0.1, 0.12, 0, -0.6, 0);
  box(armR, skin, 0.12, 0.1, 0.12, 0, -0.6, 0);
  box(inner, skin, 0.24, 0.25, 0.22, 0.01, 1.57, 0, true);
  if (look.hat === 'helmet') box(inner, mat(look.hatColor), 0.3, 0.2, 0.28, 0, 1.69, 0);
  else if (look.hat === 'cap') {
    box(inner, mat(look.hatColor), 0.26, 0.09, 0.24, 0, 1.73, 0);
    box(inner, mat(look.hatColor), 0.14, 0.03, 0.2, 0.18, 1.7, 0);
  } else if (look.hat === 'beanie') box(inner, mat(look.hatColor), 0.26, 0.13, 0.24, 0, 1.72, 0);
  else {
    box(inner, mat(look.hair), 0.26, 0.09, 0.24, -0.01, 1.72, 0);
    box(inner, mat(look.hair), 0.07, 0.2, 0.24, -0.11, 1.62, 0);
  }
  // held along the right forearm; only shown when a gun is drawn
  const gun = box(armR, mat('#17181b'), 0.09, 0.46, 0.07, 0.05, -0.78, 0);
  gun.visible = false;
  return { group, inner, legL, legR, armL, armR, gun };
}

interface Pose {
  walkPhase: number;
  moving: boolean;
  weapon: WeaponDef | null;
  punch: number;
  recoil: number;
  lying: boolean;
  fade: number;
  rolling: number;
}

function posePerson(v: PersonView, x: number, y: number, angle: number, p: Pose): void {
  v.group.position.set(x * S, 0, y * S);
  v.group.rotation.y = -angle;
  if (p.lying) {
    v.inner.rotation.z = Math.PI / 2;
    v.inner.position.set(0.85 * PERSON_SCALE_3D, 0.2 - (1 - p.fade) * 0.5, 0);
    v.legL.rotation.z = 0.25;
    v.legR.rotation.z = -0.15;
    v.armL.rotation.z = 1.2;
    v.armR.rotation.z = -0.6;
    v.gun.visible = false;
    return;
  }
  v.inner.rotation.z = 0;
  v.inner.position.set(0, 0, 0);
  v.inner.scale.set(PERSON_SCALE_3D, PERSON_SCALE_3D * (p.rolling > 0 ? 0.62 : 1), PERSON_SCALE_3D);
  const swing = p.moving ? Math.sin(p.walkPhase) * 0.62 : 0;
  v.legL.rotation.z = swing;
  v.legR.rotation.z = -swing;
  const gun = p.weapon !== null && p.weapon.kind !== 'melee';
  v.gun.visible = gun;
  if (gun) {
    // both arms forward on the weapon, kicking back with the recoil
    v.armR.rotation.z = Math.PI / 2 - p.recoil * 0.3;
    v.armL.rotation.z = Math.PI / 2 - 0.12 - p.recoil * 0.2;
    v.armL.rotation.y = -0.32;
  } else {
    v.armL.rotation.y = 0;
    v.armL.rotation.z = -swing * 0.8;
    v.armR.rotation.z = swing * 0.8 + clamp01(p.punch) * 1.7;
  }
}

// ------------------------------------------------------------------ pickups
function buildPickup(def: PickupDef): THREE.Group {
  const g = new THREE.Group();
  const spin = new THREE.Group();
  spin.name = 'spin';
  g.add(spin);
  const m = mat(def.color, 0.7);
  switch (def.glyph) {
    case 'cross':
      box(spin, mat('#f4f1ea', 0.25), 0.62, 0.62, 0.16, 0, 0, 0);
      box(spin, m, 0.46, 0.15, 0.2, 0, 0, 0);
      box(spin, m, 0.15, 0.46, 0.2, 0, 0, 0);
      break;
    case 'shield':
      box(spin, m, 0.56, 0.62, 0.14, 0, 0.04, 0);
      box(spin, mat('#dfe8ff', 0.3), 0.3, 0.34, 0.17, 0, 0.06, 0);
      break;
    case 'cash':
      box(spin, m, 0.6, 0.32, 0.08, 0, 0, 0);
      box(spin, mat('#eaffea', 0.3), 0.2, 0.2, 0.1, 0, 0, 0);
      break;
    case 'gun':
      box(spin, mat('#2a2c31'), 0.7, 0.13, 0.09, 0.05, 0.08, 0);
      box(spin, mat('#2a2c31'), 0.15, 0.3, 0.09, -0.18, -0.1, 0);
      box(spin, m, 0.12, 0.05, 0.1, 0.3, 0.17, 0);
      break;
    default:
      box(spin, m, 0.5, 0.42, 0.34, 0, 0, 0);
      box(spin, mat('#2a1420'), 0.3, 0.1, 0.2, 0, 0.26, 0);
  }
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: glowTexture(), color: parseColor(def.color), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  halo.position.y = 0.12;
  halo.renderOrder = 10;
  g.add(halo);
  return g;
}

function buildPayphone(): { group: THREE.Group; lampMat: THREE.MeshLambertMaterial; halo: THREE.Mesh } {
  const group = new THREE.Group();
  box(group, mat('#3c4654'), 0.12, 2.0, 0.12, 0, 1.0, 0, true);
  box(group, mat('#2f6fbd'), 0.5, 0.78, 0.62, 0.06, 1.55, 0, true);
  box(group, mat('#16181c'), 0.1, 0.4, 0.34, 0.32, 1.5, 0);
  const lampMat = new THREE.MeshLambertMaterial({ color: '#8fb8ff', emissive: '#6fa8ff', emissiveIntensity: 0.4 });
  box(group, lampMat, 0.56, 0.1, 0.68, 0.06, 1.99, 0);
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: glowTexture(), color: '#ff2e88', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  halo.position.y = 0.13;
  halo.renderOrder = 10;
  group.add(halo);
  return { group, lampMat, halo };
}

const PINK = '#ff2e88';
const CYAN = '#28e0ff';
const MAX_SHOTS = 128;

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
        view3.bodyMat.color.copy(parseColor(v.wreck ? '#1c1a19' : v.color));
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
    for (const [v, view3] of this.vehicles) {
      if (v.alive) continue;
      this.group.remove(view3.group);
      view3.bodyMat.dispose();
      this.vehicles.delete(v);
    }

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
    for (const [n, pv] of this.people) {
      if (n.alive) continue;
      this.group.remove(pv.group);
      this.people.delete(n);
    }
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
      this.player.group.visible = !blink;
      posePerson(this.player, fx, fy, p.rangle(alpha), {
        walkPhase: p.walkPhase, moving: p.moving, weapon: p.current.def, punch: p.punchAnim, recoil: p.recoilAnim,
        lying: p.dead, fade: 1, rolling: p.dashTime,
      });
    }
    this.playerRing.visible = playing && !p.dead;
    this.playerRing.position.set(fx * S, 0.1, fy * S);
    this.playerRing.scale.setScalar(car ? Math.max(car.def.length, car.def.width) * 0.78 : 1);
    this.pointer.visible = playing && !p.dead;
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
    if (this.pickups.size > g.pickups.length + 24) {
      const live = new Set(g.pickups);
      for (const [pk, pg] of this.pickups) {
        if (live.has(pk)) continue;
        this.group.remove(pg);
        this.pickups.delete(pk);
      }
    }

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
