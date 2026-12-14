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
  dialogRect: Rect | null;
  buttons: { id: string; rect: Rect }[];
  /** Tactical map view: world point at the centre + pixels per world px. */
  mapCx: number;
  mapCy: number;
  mapZoom: number;
  mapDrag: { x: number; y: number; moved: number } | null;
}

export interface Toast {
  text: string;
  color: string;
  born: number;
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
  color: string;
  born: number;
  life: number;
}

/** Where the police, crews and the camera aim: the player's body, on foot or in a car. */
export interface PlayerTarget {
  x: number;
  y: number;
  vx: number;
  vy: number;
  inVehicle: boolean;
}
