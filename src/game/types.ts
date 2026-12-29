import type { Insets } from '../core/Device';
import type { TouchButtonDef, TouchMode } from '../data/phone';

/** Shared shapes of the game layer (state read by the HUD, layout written by it). */
export type GameState = 'menu' | 'playing' | 'paused';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const hitRect = (r: Rect, x: number, y: number): boolean => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

/** Layout produced by the HUD each frame so input can hit-test it. */
export interface UiState {
  choiceRects: Rect[];
  /** More places on screen whose press is an answer of the conversation: `i` among its choices (a booth on the line's map). */
  choiceMarks: { rect: Rect; i: number }[];
  dialogRect: Rect | null;
  buttons: { id: string; rect: Rect }[];
  /** Tactical map view: world point at the centre + pixels per world px. */
  mapCx: number;
  mapCy: number;
  mapZoom: number;
  mapDrag: { x: number; y: number; moved: number } | null;
  /** Where the minimap is on screen (a tap on a phone opens the map). */
  minimapRect: Rect | null;
  /** The on-screen controls of a phone this frame (game/TouchControls.ts), null on a computer. */
  touch: TouchLayout | null;
  /**
   * The line to the game server, in the shared world (`net/SharedClient.ts`), for the faint
   * line on screen: seconds from a command to the server's answer to it, and the longest
   * wait between two snapshots of late (30 a second come: 0.033); the characters heard and
   * sent over it since it opened (the diagnostics panel's speed of the line).
   */
  line: { answer: number; gap: number; heard: number; sent: number } | null;
  /**
   * The diagnostics panel (`DIAG`) is shown; null until the view tells what the browser kept
   * (`render/Diagnostics.ts`), which keeps it when the player switches it.
   */
  diag: boolean | null;
  /**
   * Frames are capped (`FRAME_CAP`); null until the page's loop tells how this browser has
   * it (`main.ts`), which keeps it when the player switches it.
   */
  cap: boolean | null;
  /** The banner's picture the player has shut with a press (its name); '' when none. */
  artShut: string;
}

/** A button of the on-screen controls where it is this frame (CSS pixels). */
export interface TouchButton {
  def: TouchButtonDef;
  rect: Rect;
  label: string;
  /** A finger is on it. */
  down: boolean;
}

export interface TouchLayout {
  mode: TouchMode;
  buttons: TouchButton[];
  /** The walking stick: its centre, the thumb, its reach; `active` while a thumb is on it. */
  stick: { x: number; y: number; kx: number; ky: number; r: number; active: boolean } | null;
  /** Held upright: the game waits for the phone to turn sideways. */
  portrait: boolean;
  /** The edges a notch or the home bar cover: the HUD keeps clear of them. */
  inset: Insets;
}

export interface Toast {
  text: string;
  color: string;
  born: number;
  /** Told by the game server (the shared world): replaced by its next word, unlike this page's own. */
  told?: boolean;
}

export interface PagerMessage {
  from: string;
  text: string;
  born: number;
  life: number;
}

export interface Banner {
  title: string;
  subtitle: string;
  /** A smaller line under the subtitle saying what was done (an achievement's `text`); '' for none. */
  detail: string;
  color: string;
  born: number;
  life: number;
  /** A painted picture it comes with (`src/data/art.ts`), and how that is shown; '' for none. */
  art: string;
  show: '' | 'cover' | 'card';
}

/** Where the police, crews and the camera aim: the player's body, on foot or in a car. */
export interface PlayerTarget {
  x: number;
  y: number;
  vx: number;
  vy: number;
  inVehicle: boolean;
  /** The level they are on (a bridge's deck: `Entity.level`). */
  level: number;
}
