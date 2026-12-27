import type { DeviceKind } from '../core/Device';

/**
 * The ways to look at the game. V switches between the views of the device in this
 * order; the choice is remembered. A game starts in the device's first view (third
 * person, owner 2026-12-15). Each view names a camera rig: a behaviour
 * registered in `CAMERA_RIGS` (render/three/CameraRigs.ts). A new view of an
 * existing kind is a new entry here. The mouse (or a finger) turns the view and
 * W (or the stick) walks where you look.
 */

/** Camera behaviours the 3D renderer knows (`orbit`: photo mode's, src/data/photo.ts). */
export type RigKind = 'shoulder' | 'eye' | 'orbit';

export interface ViewDef {
  id: string;
  /** Shown when the view is picked. */
  label: string;
  /** How the camera follows the player. */
  rig: RigKind;
  /** Vertical field of view, degrees. */
  fov: number;
  /** How far the street is drawn (metres); fog closes the gap. */
  drawDistance: number;
  /** Rig placement on foot / in a car / on a motorbike (metres): behind, above the ground, to the right. */
  foot: { back: number; up: number; side: number };
  car: { back: number; up: number; side: number };
  /**
   * Behind a van or a lorry (the shoulder rig): for each metre its body stands above an
   * ordinary car's 1.5 m, the camera rises `rise` m and looks down by `drop` m at 20 m
   * ahead, so the load is seen from above at a shallow angle.
   */
  tall?: { rise: number; drop: number };
  /** On a motorbike (the car's when left out); the eye rig puts the camera in the rider's eyes (`MOTORBIKES.eyes`). */
  bike?: { back: number; up: number; side: number };
  /** Offered only on these devices (src/core/Device.ts); all when left out. */
  devices?: DeviceKind[];
}

export const VIEWS: ViewDef[] = [
  {
    id: 'shoulder', label: 'Трето лице', rig: 'shoulder', fov: 62, drawDistance: 420, devices: ['computer'],
    foot: { back: 3.7, up: 2.05, side: 0.85 }, car: { back: 7.2, up: 2.7, side: 0 }, tall: { rise: 2, drop: 1.3 }, bike: { back: 4.9, up: 2.0, side: 0 },
  },
  {
    id: 'eye', label: 'Първо лице', rig: 'eye', fov: 72, drawDistance: 420, devices: ['computer'],
    // on foot: eye height; in a car: just above the bonnet, by the windscreen
    foot: { back: 0, up: 1.62, side: 0 }, car: { back: -0.6, up: 0.15, side: 0 },
  },
  {
    // a phone's small screen: a little further back and wider, the hero in the middle
    id: 'phone', label: 'Трето лице', rig: 'shoulder', fov: 68, drawDistance: 380, devices: ['touch'],
    foot: { back: 4.4, up: 2.3, side: 0 }, car: { back: 8.2, up: 3.1, side: 0 }, tall: { rise: 2, drop: 1.3 }, bike: { back: 5.6, up: 2.3, side: 0 },
  },
];

/** Mouse-look sensitivity: radians per pixel of mouse movement. */
export const LOOK_SENSITIVITY = 0.0024;
/** How far up / down you can look, radians. */
export const LOOK_PITCH_LIMIT = 1.25;
/**
 * The point aimed at is what the middle of the screen covers, taken only this far off (metres):
 * nearer (looking at your feet) it is `near` ahead, further or at the sky `far` ahead.
 */
export const AIM = { near: 3, far: 90 };
