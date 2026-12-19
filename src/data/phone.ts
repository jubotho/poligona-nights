import type { Action } from '../core/InputManager';

/**
 * The phone and tablet version (src/core/Device.ts): the on-screen controls, how big
 * the HUD is drawn and the help shown in the menus. Each button is one entry: the
 * command it gives, when it shows and where it sits. Positions and sizes are in short
 * screen sides (a landscape phone's height), measured from a corner, inside the notch
 * and the home bar. The left thumb steers or walks, the right one drives or acts, and
 * a drag anywhere else turns the view.
 */

/** Which controls are on screen: driving, on foot, the map, photo mode, or none (menus, talking). */
/** What the player is doing: driving, flying a plane, riding along, on foot, on the map, taking a photo. */
export type TouchMode = 'car' | 'plane' | 'ride' | 'foot' | 'map' | 'photo' | 'none';
export type TouchIcon = 'left' | 'right' | 'door' | 'pause' | 'close' | 'camera' | 'shutter';
/** A choice the phone keeps for itself (it is no command to the game): steering by tilting. */
export type TouchSetting = 'tilt';

export interface TouchButtonDef {
  id: string;
  /** The command it gives (none: it only `toggles` a setting). */
  action?: Action;
  /** Pressing it turns this setting on or off; it is filled while the setting is on, and shown only where the phone can do it. */
  toggles?: TouchSetting;
  /** Not shown while this setting is on (the ◀ ▶ buttons while the phone itself is the wheel). */
  unless?: TouchSetting;
  /** Shown only while driving a vehicle that has this (a fire engine's water cannon). */
  needs?: 'hose';
  /** Held while a finger is on it (gas, steering); otherwise pressed once when touched. */
  hold?: boolean;
  modes: TouchMode[];
  /** Shown only when there is something to do here; it then reads what (the [F] prompt). */
  context?: boolean;
  label: string;
  icon?: TouchIcon;
  /** The corner it is placed from, its centre from that corner, its size. */
  from: 'bl' | 'br' | 'tl' | 'tr';
  x: number;
  y: number;
  w: number;
  h: number;
  /** Buttons of one group hand over as the finger slides between them (◀ ▶, gas and brake). */
  group?: string;
  color: string;
  /** Filled with its colour, to be found at a glance. */
  solid?: boolean;
  /** Glows, filled in the columns' red, while this is near to do: a monument to photograph (`game/SightHint.ts`). */
  glows?: 'sight';
}

export const TOUCH_BUTTONS: TouchButtonDef[] = [
  // ---- driving: steer with the left thumb, gas and brake with the right
  { id: 'steer_left', action: 'left', hold: true, modes: ['car', 'plane'], unless: 'tilt', label: '', icon: 'left', from: 'bl', x: 0.17, y: 0.2, w: 0.27, h: 0.3, group: 'steer', color: '#28e0ff' },
  { id: 'steer_right', action: 'right', hold: true, modes: ['car', 'plane'], unless: 'tilt', label: '', icon: 'right', from: 'bl', x: 0.47, y: 0.2, w: 0.27, h: 0.3, group: 'steer', color: '#28e0ff' },
  // ... or the phone itself is the wheel (TOUCH_TILT): just over the ◀ ▶ it stands in for
  { id: 'tilt', toggles: 'tilt', modes: ['car', 'plane'], label: 'НАКЛОН', from: 'bl', x: 0.17, y: 0.43, w: 0.27, h: 0.1, color: '#28e0ff' },
  { id: 'gas', action: 'up', hold: true, modes: ['car', 'plane'], label: 'ГАЗ', from: 'br', x: 0.14, y: 0.26, w: 0.22, h: 0.42, group: 'pedals', color: '#7ee081' },
  { id: 'brake', action: 'down', hold: true, modes: ['car', 'plane'], label: 'СПРИ', from: 'br', x: 0.39, y: 0.16, w: 0.24, h: 0.24, group: 'pedals', color: '#ff5468' },
  { id: 'drift', action: 'action', hold: true, modes: ['car'], label: 'ДРИФТ', from: 'br', x: 0.39, y: 0.41, w: 0.22, h: 0.14, color: '#ff2e88' },
  { id: 'horn', action: 'horn', modes: ['car'], label: 'БИБИТКА', from: 'br', x: 0.62, y: 0.12, w: 0.17, h: 0.15, color: '#ffc233' },
  // a fire engine: the water goes where the view looks (a drag turns it)
  { id: 'spray', action: 'spray', hold: true, modes: ['car'], needs: 'hose', label: 'ВОДА', from: 'br', x: 0.64, y: 0.36, w: 0.2, h: 0.17, color: '#28e0ff', solid: true },
  // a plane: the nose up and down, where a car has its drift and its horn
  { id: 'climb', action: 'action', hold: true, modes: ['plane'], label: 'НАГОРЕ', from: 'br', x: 0.39, y: 0.41, w: 0.22, h: 0.14, color: '#28e0ff' },
  { id: 'dive', action: 'run', hold: true, modes: ['plane'], label: 'НАДОЛУ', from: 'br', x: 0.64, y: 0.14, w: 0.2, h: 0.16, color: '#ffc233' },
  // getting out has to be obvious: big, filled, with a door, away from the pedals
  { id: 'get_out', action: 'interact', modes: ['car', 'plane', 'ride'], label: 'СЛЕЗ', icon: 'door', from: 'tr', x: 0.24, y: 0.36, w: 0.4, h: 0.17, color: '#ff9a2e', solid: true },

  // ---- on foot: the stick under the left thumb (TOUCH_STICK), the right one acts
  { id: 'act', action: 'interact', modes: ['foot'], context: true, label: '', from: 'br', x: 0.33, y: 0.44, w: 0.6, h: 0.17, color: '#28e0ff', solid: true },
  { id: 'jump', action: 'action', modes: ['foot'], label: 'СКОК', from: 'br', x: 0.15, y: 0.17, w: 0.21, h: 0.21, color: '#ff2e88' },

  // ---- everywhere in play; the minimap opens the map, the small camera under ❚❚ photo mode
  { id: 'pause', action: 'pause', modes: ['car', 'plane', 'ride', 'foot'], label: '', icon: 'pause', from: 'tr', x: 0.075, y: 0.075, w: 0.12, h: 0.12, color: '#ffffff' },
  { id: 'photo', action: 'photo', modes: ['car', 'plane', 'ride', 'foot'], label: '', icon: 'camera', from: 'tr', x: 0.075, y: 0.2, w: 0.1, h: 0.1, color: '#ffffff', glows: 'sight' },
  { id: 'close_map', action: 'map', modes: ['map'], label: '', icon: 'close', from: 'tr', x: 0.08, y: 0.08, w: 0.13, h: 0.13, color: '#ffffff' },

  // ---- photo mode: a drag turns the camera, two fingers pinch it nearer; the shutter by the right thumb, ✕ leaves
  { id: 'shutter', action: 'shutter', modes: ['photo'], label: '', icon: 'shutter', from: 'tr', x: 0.17, y: 0.5, w: 0.24, h: 0.24, color: '#ffffff' },
  { id: 'close_photo', action: 'photo', modes: ['photo'], label: '', icon: 'close', from: 'tr', x: 0.08, y: 0.08, w: 0.13, h: 0.13, color: '#ffffff' },
];

/** The walking stick: it rests here (from the bottom-left corner) until a thumb lands. */
export const TOUCH_STICK = {
  x: 0.27,
  y: 0.29,
  /** How far the thumb pushes it for full speed, short sides. */
  radius: 0.13,
  /** A thumb landing in this part of the screen takes it: fractions of the width and height, from the bottom-left. */
  zoneW: 0.45,
  zoneH: 0.78,
  /** Pushes shorter than this part of the radius are ignored. */
  dead: 0.12,
};

/** Steering by turning the phone like a wheel (the НАКЛОН button; core/Tilt.ts). */
export const TOUCH_TILT = {
  /** Degrees the phone is turned for full lock, and the degrees round level that steer nothing. */
  lock: 30,
  dead: 2,
  /** How much of each new reading is taken (1 = at once, jittery; lower = smoother, later). */
  smooth: 0.5,
  /** Lying flatter than this (the part of gravity left in the screen's plane, 0–1) there is no wheel to read: straight on. */
  flat: 0.3,
  /** Seconds without a word from the sensor before the buttons are given back. */
  silentAfter: 2,
};

export const TOUCH = {
  /** Radians the view turns per CSS pixel a finger drags. */
  look: 0.0065,
  /** A finger landing this far outside a button (short sides) still presses it. */
  slack: 0.03,
  /** HUD size on a phone: screen height / refHeight, within min..max (a computer uses 900, 0.78..1.35). */
  hud: { refHeight: 480, min: 0.7, max: 1.2 },
  /** The minimap on a phone, as a part of its size on a computer. */
  minimap: 0.72,
  /**
   * How much of the notch's side inset the controls in the bottom corners keep (0..1).
   * The notch sits mid-side and a thumb at the corner never meets it; iOS reports the
   * inset on both sides, which pushed the steering and the pedals far from the edges.
   */
  thumbInset: 0,
  /**
   * The buzz under the thumbs (ms; a phone that can): a button pressed, and a knock that
   * shakes the view by more than `jolt` (0–1) at once, longer the harder it is.
   */
  buzz: { press: 8, jolt: 0.12, knock: 25, knockMore: 70 },
  /**
   * The sharpest the HUD is drawn (device pixels per CSS pixel; a computer allows 2).
   * The 3D view's own sharpness follows the device's speed: QUALITY in src/data/quality.ts.
   */
  pixelRatio: 1.5,
};

/** Shown on the title screen of an iPhone playing in a Safari tab (core/Device.ts `IOS_TAB`). */
export const IOS_HOME_SCREEN_HINT = 'iPhone: Сподели → Добави към началния екран. На цял екран, а градът остава запазен 30 дни.';

/** The controls, as the menus explain them on a phone. */
export const TOUCH_HELP: [string, string][] = [
  ['◀ ▶', 'Волан'],
  ['НАКЛОН', 'Волан с въртене на телефона'],
  ['ГАЗ · СПРИ', 'Карай · спри, после назад'],
  ['ДРИФТ · БИБИТКА', 'Ръчна спирачка · поздрави'],
  ['ВОДА', 'Пожарната пръска натам, накъдето гледаш'],
  ['СЛЕЗ', 'Оранжевият бутон вдясно'],
  ['Ляв палец', 'Ходене пеша · до края: тичане'],
  ['СКОК', 'Подскок'],
  ['Влачене', 'Оглеждане'],
  ['Малката карта', 'Докосни: картата (влачи, щипни, докосни = точка)'],
  ['❚❚ · 📷', 'Пауза · фото режим: снимай'],
];

/**
 * The game's own keyboard for typing a name on a phone (`render/NameKeyboard.ts`): a
 * phone's own keyboard lying sideways can cover the whole page, field and all. Each
 * layout is rows of keys, one character each; `label` is what its switch key reads.
 * Bulgarian is laid out phonetically, as on a Bulgarian phone.
 */
export const NAME_KEYBOARD: { layouts: { id: string; label: string; rows: string[] }[]; password: string[]; keyHeight: number } = {
  layouts: [
    { id: 'bg', label: 'АБВ', rows: ['1234567890', 'явертъуиопч', 'асдфгхйклшщ', 'зьцжбнмю'] },
    { id: 'lat', label: 'ABC', rows: ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'] },
  ],
  /** The rows it shows for a password: digits and small Latin letters (`PLAYERS.password`). */
  password: ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
  /** CSS pixels; a row gets smaller when the screen is too short for all of them. */
  keyHeight: 44,
};
