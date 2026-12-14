import type * as THREE from 'three';
import type { Game } from '../../Game';
import { M } from '../../core/math';
import type { RigKind, ViewDef } from '../../data/views';
import { S } from './util';

/** What a rig needs to place the camera for one frame. */
export interface RigContext {
  g: Game;
  alpha: number;
  view: ViewDef;
  camera: THREE.PerspectiveCamera;
}

/** What the scene needs back from the rig. */
export interface RigFrame {
  /** Metres, scene frame: the point the world streams and the sun's shadows centre on. */
  centreX: number;
  centreZ: number;
  /** The camera sees the horizon: sky, fog, streaming by distance, culling by view cone. */
  eyeLevel: boolean;
  /** Draw the hero's body / the ring and pointer that mark where the hero is. */
  body: boolean;
  markers: boolean;
}

export type CameraRig = (ctx: RigContext, out: RigFrame) => void;

/** The tilted top view: the camera looks down from the south at a fixed pitch. */
const TOP_PITCH = 0.98;
/** Never closer to a wall than this behind the hero (metres). */
const WALL_GAP = 0.45;

/**
 * Camera behaviours, by `ViewDef.rig`. Each places `ctx.camera` for the frame and says
 * how the scene should treat it. A new kind of camera is a new entry here plus its
 * name in `RigKind` (src/data/views.ts).
 */
export const CAMERA_RIGS: Record<RigKind, CameraRig> = {
  top({ g, camera, view }, out) {
    const cam = g.camera;
    const half = cam.viewH / (2 * cam.rzoom * M); // metres from the centre to the top edge in the flat view
    const dist = (half / Math.tan((view.fov * Math.PI) / 360)) * 1.12;
    const tx = cam.rx * S,
      tz = cam.ry * S;
    camera.position.set(tx, dist * Math.sin(TOP_PITCH), tz + dist * Math.cos(TOP_PITCH));
    camera.lookAt(tx, 0, tz);
    out.centreX = tx;
    out.centreZ = tz;
    out.eyeLevel = false;
    out.body = true;
    out.markers = true;
  },

  shoulder({ g, alpha, view, camera }, out) {
    const p = g.player;
    const car = p.vehicle;
    const place = car ? view.car : view.foot;
    const px = (car ? car.rx(alpha) : p.rx(alpha)) * S,
      pz = (car ? car.ry(alpha) : p.ry(alpha)) * S;
    const yaw = p.lookYaw,
      pitch = p.lookPitch;
    const fx = Math.cos(yaw),
      fz = Math.sin(yaw);
    // the point the camera orbits: over the right shoulder, or above the car
    const ox = px - fz * place.side,
      oz = pz + fx * place.side;
    const oy = place.up;
    const dx = Math.cos(pitch) * fx,
      dy = Math.sin(pitch),
      dz = Math.cos(pitch) * fz;
    // pull in when a wall stands between the hero and the camera
    let back = place.back;
    const hit = g.world.raycast(px * M, pz * M, (ox - dx * back) * M, (oz - dz * back) * M);
    if (hit) back = Math.max(0.3, back * hit.t - WALL_GAP);
    camera.position.set(ox - dx * back, Math.max(0.35, oy - dy * back), oz - dz * back);
    camera.lookAt(ox + dx * 20, oy + dy * 20, oz + dz * 20);
    out.centreX = px;
    out.centreZ = pz;
    out.eyeLevel = true;
    // back to a wall the camera ends up in the hero's head: look from the eyes instead
    out.body = car !== null || back > 1.1;
    out.markers = false;
  },

  eye({ g, alpha, view, camera }, out) {
    const p = g.player;
    const car = p.vehicle;
    const yaw = p.lookYaw,
      pitch = p.lookPitch;
    let x: number, y: number, z: number;
    if (car) {
      // on the roof by the windscreen, looking over the bonnet
      const a = car.rangle(alpha);
      x = car.rx(alpha) * S - Math.cos(a) * view.car.back;
      z = car.ry(alpha) * S - Math.sin(a) * view.car.back;
      y = (car.def.style.height ?? 1.5) + view.car.up;
    } else {
      x = p.rx(alpha) * S;
      z = p.ry(alpha) * S;
      // a little bob in the step
      y = p.dead ? 0.35 : view.foot.up + (p.moving ? Math.sin(p.walkPhase * 2) * 0.035 : 0);
    }
    camera.position.set(x, y, z);
    camera.lookAt(x + Math.cos(pitch) * Math.cos(yaw) * 10, y + Math.sin(pitch) * 10, z + Math.cos(pitch) * Math.sin(yaw) * 10);
    out.centreX = x;
    out.centreZ = z;
    out.eyeLevel = true;
    out.body = false;
    out.markers = false;
  },
};
