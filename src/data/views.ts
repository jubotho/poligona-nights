/**
 * The ways to look at the game. V steps through them in this order; the choice is
 * remembered. Each view names a renderer (the 2D canvas or the 3D scene) and, in 3D,
 * a camera rig: a behaviour registered in `CAMERA_RIGS` (render/three/CameraRigs.ts).
 * A new view of an existing kind is a new entry here.
 */

/** Camera behaviours the 3D renderer knows. */
export type RigKind = 'top' | 'shoulder' | 'eye';

export interface ViewDef {
  id: string;
  /** Shown when the view is picked. */
  label: string;
  renderer: '2d' | '3d';
  /** 3D only: how the camera follows the player. */
  rig: RigKind;
  /**
   * The mouse turns the view (pointer lock) and W walks where you look; otherwise the
   * mouse points at the spot to aim at and W walks north on the screen.
   */
  mouseLook: boolean;
  /** Vertical field of view, degrees. */
  fov: number;
  /** How far the street is drawn (metres); fog closes the gap. Eye-level views only. */
  drawDistance: number;
  /** Rig placement on foot / in a car (metres): behind, above the ground, to the right. */
  foot: { back: number; up: number; side: number };
  car: { back: number; up: number; side: number };
}

export const VIEWS: ViewDef[] = [
  {
    id: 'top3d', label: '3D view', renderer: '3d', rig: 'top', mouseLook: false, fov: 36, drawDistance: 0,
    foot: { back: 0, up: 0, side: 0 }, car: { back: 0, up: 0, side: 0 },
  },
  {
    id: 'shoulder', label: 'Behind the hero', renderer: '3d', rig: 'shoulder', mouseLook: true, fov: 62, drawDistance: 420,
    foot: { back: 3.7, up: 2.05, side: 0.85 }, car: { back: 7.2, up: 2.7, side: 0 },
  },
  {
    id: 'eye', label: 'First person', renderer: '3d', rig: 'eye', mouseLook: true, fov: 72, drawDistance: 420,
    // on foot: eye height; in a car: just above the bonnet, by the windscreen
    foot: { back: 0, up: 1.62, side: 0 }, car: { back: -0.6, up: 0.15, side: 0 },
  },
  {
    id: '2d', label: 'Top-down view', renderer: '2d', rig: 'top', mouseLook: false, fov: 36, drawDistance: 0,
    foot: { back: 0, up: 0, side: 0 }, car: { back: 0, up: 0, side: 0 },
  },
];

/** The view a new player starts in (V changes it, the choice is remembered). */
export const DEFAULT_VIEW = 'eye';
/** The menu always shows the district from above, whatever the view. */
export const MENU_VIEW = 'top3d';

/** Mouse-look sensitivity: radians per pixel of mouse movement. */
export const LOOK_SENSITIVITY = 0.0024;
/** How far up / down you can look, radians. */
export const LOOK_PITCH_LIMIT = 1.25;
