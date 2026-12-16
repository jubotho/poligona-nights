import type * as THREE from 'three';
import type { Slot } from '../../game/Slot';
import { M } from '../../core/math';
import type { RigKind, ViewDef } from '../../data/views';
import { Hitches } from '../../systems/Hitches';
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
  /** How far along a → b (scene metres) the photographed city stands in the way, 0..1; null: nothing, or no city. */
  obstacle: (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => number | null;
}

/** What the scene needs back from the rig. */
export interface RigFrame {
  /** Draw the hero's body (not when the camera is inside the hero's head). */
  body: boolean;
}

export type CameraRig = (ctx: RigContext, out: RigFrame) => void;

/** Never closer to a wall than this behind the hero (metres). */
const WALL_GAP = 0.45;
/** Kept this far in front of anything of the photographed city (metres): the lens is not a point. */
const CITY_GAP = 0.6;

/**
 * Camera behaviours, by `ViewDef.rig`. Each places `ctx.camera` for the frame and says
 * how the scene should treat it. A new kind of camera is a new entry here plus its
 * name in `RigKind` (src/data/views.ts).
 */
export const CAMERA_RIGS: Record<RigKind, CameraRig> = {
  shoulder({ me, alpha, view, camera, ground, obstacle }, out) {
    const p = me.player;
    const car = p.vehicle;
    const place = car ? view.car : view.foot;
    const px = (car ? car.rx(alpha) : p.rx(alpha)) * S,
      pz = (car ? car.ry(alpha) : p.ry(alpha)) * S;
    const yaw = p.lookYaw + me.camera.shakeYaw,
      pitch = p.lookPitch + me.camera.shakePitch;
    const fx = Math.cos(yaw),
      fz = Math.sin(yaw);
    // the point the camera orbits: over the right shoulder, or above the car
    const ox = px - fz * place.side,
      oz = pz + fx * place.side;
    // a van, a lorry and its trailer: the camera rises over the roof and stands back past the load
    const tall = car ? Math.max(0, (car.def.style.height ?? 1.5) - 1.5) * 1.2 : 0;
    const long = car ? Math.max(0, Hitches.reachBehind(car.def) - 2.4) : 0;
    const oy = ground(px, pz) + place.up + tall + (car ? 0 : p.rz(alpha) * S);
    const dx = Math.cos(pitch) * fx,
      dy = Math.sin(pitch),
      dz = Math.cos(pitch) * fz;
    // pull in when a wall stands between the hero and the camera
    let back = place.back + long;
    const hit = me.g.world.raycast(px * M, pz * M, (ox - dx * back) * M, (oz - dz * back) * M);
    if (hit) back = Math.max(0.3, back * hit.t - WALL_GAP);
    // and when the photographed city does (its walls, eaves, trees are not the map's):
    // a camera inside them sees the city's skin from within, see-through and smeared
    const want = (t: number): [number, number, number] => {
      const x = ox - dx * t,
        z = oz - dz * t;
      return [x, Math.max(ground(x, z) + 0.35, oy - dy * t), z];
    };
    const [ex, ey, ez] = want(back + CITY_GAP);
    const hitT = obstacle(px, oy, pz, ex, ey, ez);
    if (hitT !== null) back = Math.min(back, Math.max(0.3, (back + CITY_GAP) * hitT - CITY_GAP));
    const [cx, cy, cz] = want(back);
    camera.position.set(cx, cy, cz);
    camera.lookAt(ox + dx * 20, oy + dy * 20, oz + dz * 20);
    // back to a wall the camera ends up in the hero's head: look from the eyes instead
    out.body = car !== null || back > 1.1;
  },

  eye({ me, alpha, view, camera, ground }, out) {
    const p = me.player;
    const car = p.vehicle;
    const yaw = p.lookYaw + me.camera.shakeYaw,
      pitch = p.lookPitch + me.camera.shakePitch;
    let x: number, y: number, z: number;
    const cab = car?.def.style.shape?.cab;
    if (car && cab) {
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
};
