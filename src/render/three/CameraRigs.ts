import type * as THREE from 'three';
import type { Slot } from '../../game/Slot';
import { M } from '../../core/math';
import { PHOTO } from '../../data/photo';
import type { RigKind, ViewDef } from '../../data/views';
import { Hitches } from '../../systems/Hitches';
import { MOTORBIKES } from '../../data/bikes';
import { bikeLean } from '../../entities/bikeRide';
import { airborne, noseUp, shownBank, shownHeight } from '../../entities/flight';
import type { Vehicle } from '../../entities/Vehicle';
import { PLANE_GROUND } from './planeModel';
import { S } from './util';
import type { Ground } from './util';

/** What a rig needs to place the camera for one frame. */
export interface RigContext {
  me: Slot;
  alpha: number;
  view: ViewDef;
  camera: THREE.PerspectiveCamera;
  /** The real ground: heights in the rig's placement are above it. */
  ground: Ground;
}

/** What the scene needs back from the rig. */
export interface RigFrame {
  /** Draw the hero's body (not when the camera is inside the hero's head). */
  body: boolean;
}

export type CameraRig = (ctx: RigContext, out: RigFrame) => void;

/** Where a plane is drawn up and down: the ground under it (smoothed in flight) plus its height (m). */
function planeBase(car: Vehicle, alpha: number, ground: Ground, x: number, z: number): number {
  return (PLANE_GROUND.get(car) ?? ground(x, z)) + shownHeight(car, alpha) * S;
}

/** Never closer to a wall than this behind the hero (metres). */
const WALL_GAP = 0.45;

/**
 * Camera behaviours, by `ViewDef.rig`. Each places `ctx.camera` for the frame and says
 * how the scene should treat it. A new kind of camera is a new entry here plus its
 * name in `RigKind` (src/data/views.ts).
 */
export const CAMERA_RIGS: Record<RigKind, CameraRig> = {
  shoulder({ me, alpha, view, camera, ground }, out) {
    const p = me.player;
    const car = p.vehicle;
    camera.up.set(0, 1, 0);
    const plane = car?.def.plane;
    // behind a plane as far as it is long, over its fin
    const place = plane
      ? { back: car!.def.length * 0.85 + 6, up: (car!.def.style.height ?? 3) * 0.5 + 2, side: 0 }
      : car ? ((car.def.bike && view.bike) || view.car) : view.foot;
    const px = (car ? car.rx(alpha) : p.rx(alpha)) * S,
      pz = (car ? car.ry(alpha) : p.ry(alpha)) * S;
    const yaw = p.lookYaw + me.camera.shakeYaw,
      pitch = p.lookPitch + me.camera.shakePitch;
    const fx = Math.cos(yaw),
      fz = Math.sin(yaw);
    // the point the camera orbits: over the right shoulder, or above the car
    const ox = px - fz * place.side,
      oz = pz + fx * place.side;
    // a van, a lorry and its trailer: the camera rises over the roof, stands back past the
    // load and looks down on it a little
    const above = car && !plane ? Math.max(0, (car.def.style.height ?? 1.5) - 1.5) : 0;
    const tall = above * (view.tall?.rise ?? 1.2);
    const drop = above * (view.tall?.drop ?? 0);
    const long = car ? Math.max(0, Hitches.reachBehind(car.def) - 2.4) : 0;
    const oy = (plane ? planeBase(car!, alpha, ground, px, pz) : ground(px, pz)) + place.up + tall + (car ? 0 : p.rz(alpha) * S);
    const dx = Math.cos(pitch) * fx,
      dy = Math.sin(pitch),
      dz = Math.cos(pitch) * fz;
    // pull in when a wall of the map stands between the hero and the camera. Only the map's
    // walls: the photographed city (its trees, lamps, the barriers down a boulevard) never
    // moves the camera, or it would jump in and out as you drive past them
    let back = place.back + long;
    // in the air the map's walls are below: they never pull the camera in
    const hit = car && airborne(car) ? null : me.g.world.raycast(px * M, pz * M, (ox - dx * back) * M, (oz - dz * back) * M);
    if (hit) back = Math.max(0.3, back * hit.t - WALL_GAP);
    const cx = ox - dx * back,
      cz = oz - dz * back;
    camera.position.set(cx, Math.max(ground(cx, cz) + 0.35, oy - dy * back), cz);
    const ahead = plane ? Math.max(20, car!.def.length) : 20;
    camera.lookAt(ox + dx * ahead, oy + dy * ahead - drop, oz + dz * ahead);
    // back to a wall the camera ends up in the hero's head: look from the eyes instead
    out.body = car !== null || back > 1.1;
  },

  eye({ me, alpha, view, camera, ground }, out) {
    const p = me.player;
    const car = p.vehicle;
    const yaw = p.lookYaw + me.camera.shakeYaw,
      pitch = p.lookPitch + me.camera.shakePitch;
    let x: number, y: number, z: number;
    camera.up.set(0, 1, 0);
    const cab = car?.def.style.shape?.cab;
    const bike = car?.def.bike;
    if (car && bike) {
      // the rider's eyes: over the seat, lower the more they tuck, leaning with the bike
      const a = car.rangle(alpha);
      const lean = bikeLean(car.def, car.speed, car.steerAngle);
      const eyes = MOTORBIKES.eyes.upright + (MOTORBIKES.eyes.tucked - MOTORBIKES.eyes.upright) * bike.tuck;
      const ahead = 0.05 + bike.tuck * 0.25;
      const h = bike.seat + eyes;
      x = car.rx(alpha) * S + Math.cos(a) * ahead - Math.sin(a) * Math.sin(lean) * h;
      z = car.ry(alpha) * S + Math.sin(a) * ahead + Math.cos(a) * Math.sin(lean) * h;
      y = ground(x, z) + Math.cos(lean) * h;
      // the horizon tilts as the bike leans
      camera.up.set(-Math.sin(a) * Math.sin(lean), Math.cos(lean), Math.cos(a) * Math.sin(lean));
    } else if (car?.def.plane) {
      // the pilot's seat: behind the windscreen, the horizon tilting as the plane banks
      // the seat's place in the plane, turned as the model is (heading, then nose, then bank: Actors3D)
      const P = car.def.plane;
      const a = car.rangle(alpha);
      const bank = shownBank(car, alpha),
        nose = noseUp(car);
      const ahead = P.windows === 'cabin' ? car.def.length * 0.12 : car.def.length * 0.45;
      const up = P.belly + P.body * 0.78;
      const turn = (lx: number, ly: number): [number, number, number] => {
        // bank about the length, then the nose up, then the heading
        const by = ly * Math.cos(bank),
          bz = ly * Math.sin(bank);
        const px2 = lx * Math.cos(nose) - by * Math.sin(nose),
          py2 = lx * Math.sin(nose) + by * Math.cos(nose);
        return [px2 * Math.cos(a) - bz * Math.sin(a), py2, px2 * Math.sin(a) + bz * Math.cos(a)];
      };
      const [ex, ey, ez] = turn(ahead, up);
      x = car.rx(alpha) * S + ex;
      z = car.ry(alpha) * S + ez;
      y = planeBase(car, alpha, ground, car.rx(alpha) * S, car.ry(alpha) * S) + ey;
      const [ux, uy, uz] = turn(0, 1);
      camera.up.set(ux, uy, uz);
    } else if (car && cab) {
      // a van's or a lorry's cab: in the driver's seat, behind the windscreen
      const a = car.rangle(alpha);
      const ahead = car.def.length / 2 - cab.windows * 0.55;
      x = car.rx(alpha) * S + Math.cos(a) * ahead;
      z = car.ry(alpha) * S + Math.sin(a) * ahead;
      y = ground(x, z) + car.def.style.shape!.belt + 0.7;
    } else if (car) {
      // on the roof by the windscreen, looking over the bonnet
      const a = car.rangle(alpha);
      x = car.rx(alpha) * S - Math.cos(a) * view.car.back;
      z = car.ry(alpha) * S - Math.sin(a) * view.car.back;
      y = ground(x, z) + (car.def.style.height ?? 1.5) + view.car.up;
    } else {
      x = p.rx(alpha) * S;
      z = p.ry(alpha) * S;
      // a little bob in the step
      y = ground(x, z) + p.rz(alpha) * S + (p.dead ? 0.35 : view.foot.up + (p.moving && !p.airborne ? Math.sin(p.walkPhase * 2) * 0.035 : 0));
    }
    camera.position.set(x, y, z);
    camera.lookAt(x + Math.cos(pitch) * Math.cos(yaw) * 10, y + Math.sin(pitch) * 10, z + Math.cos(pitch) * Math.sin(yaw) * 10);
    out.body = false;
  },

  /**
   * Photo mode (game/PhotoMode.ts): round the hero or their car (a lorry: the middle of it
   * and its trailer), looking at it from `yaw` / `pitch`, `dist` metres away; on the real
   * ground, pulled in only by the map's walls (what of Google's city comes up to the lens
   * fades out), never shaken.
   */
  orbit({ me, alpha, view, camera, ground }, out) {
    camera.up.set(0, 1, 0);
    const p = me.player;
    const car = p.vehicle;
    const ph = me.photo;
    let tx = (car ? car.rx(alpha) : p.rx(alpha)) * S,
      tz = (car ? car.ry(alpha) : p.ry(alpha)) * S;
    if (car) {
      const a = car.rangle(alpha),
        mid = (car.def.length / 2 - Hitches.reachBehind(car.def)) / 2;
      tx += Math.cos(a) * mid;
      tz += Math.sin(a) * mid;
    }
    const ty = (car?.def.plane ? planeBase(car, alpha, ground, tx, tz) : ground(tx, tz)) + (car ? Math.max(view.car.up, (car.def.style.height ?? 1.5) * 0.5) : view.foot.up + p.rz(alpha) * S);
    const dx = Math.cos(ph.pitch) * Math.cos(ph.yaw),
      dy = Math.sin(ph.pitch),
      dz = Math.cos(ph.pitch) * Math.sin(ph.yaw);
    let back = ph.dist;
    const hit = me.g.world.raycast(tx * M, tz * M, (tx - dx * back) * M, (tz - dz * back) * M);
    if (hit) back = Math.max(0.5, back * hit.t - WALL_GAP);
    const cx = tx - dx * back,
      cz = tz - dz * back;
    camera.position.set(cx, Math.max(ground(cx, cz) + PHOTO.orbit.clearance, ty - dy * back), cz);
    camera.lookAt(tx, ty, tz);
    // pulled into the hero's head by a wall: not the inside of it
    out.body = car !== null || back > 1.1;
  },
};
