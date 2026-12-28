import type { Action } from '../core/InputManager';
import type { Doing, Has } from './doing';

/**
 * The phone and tablet version (src/core/Device.ts): the on-screen controls, how big
 * the HUD is drawn and the help shown in the menus. Each button is one entry: the
 * command it gives, when it shows and where it sits. Positions and sizes are in short
 * screen sides (a landscape phone's height), measured from a corner, inside the notch
 * and the home bar. The left thumb steers or walks, the right one drives or acts, and
 * a drag anywhere else turns the view.
 */

/** Which controls are on screen: by what the player is doing (`Doing`, `doing.ts`); none in the menus and while talking. */
export type TouchMode = Doing;
export type TouchIcon = 'left' | 'right' | 'door' | 'pause' | 'close' | 'camera' | 'shutter' | 'note' | 'bag';

export interface TouchButtonDef {
  id: string;
  /** The command it gives. */
  action: Action;
  /** Shown only while this is there (`Has`: a fire engine's water cannon, a cup of cocoa while cold). */
  needs?: Has;
  /** The command it gives instead once the vehicle has all but stopped with it held (`TOUCH.standing`), unless the gas is held too. */
  standing?: Action;
  /** Held while a finger is on it (gas, steering); otherwise pressed once when touched. */
  hold?: boolean;
  /** Held, it is a press as the finger lands too (a jump, held on under a bubble of gum). */
  press?: boolean;
  modes: TouchMode[];
  /** Shown only when there is something to do here; it then reads what (the [F] prompt). */
  context?: boolean;
  /** What it reads; a `\n` starts a new line. */
  label: string;
  icon?: TouchIcon;
  /** The corner it is placed from, its centre from that corner, its size. */
  from: 'bl' | 'br' | 'tl' | 'tr';
  x: number;
  y: number;
  w: number;
  h: number;
  /** Buttons of one group hand over as the finger slides between them (◀ ▶, the pedals). */
  group?: string;
  color: string;
  /** Filled with its colour, to be found at a glance. */
  solid?: boolean;
  /** Glows, filled in the columns' red, while this is near to do: a monument to photograph (`game/SightHint.ts`). */
  glows?: 'sight';
}

export const TOUCH_BUTTONS: TouchButtonDef[] = [
  // ---- driving: steer with the left thumb, gas and drift with the right
  { id: 'steer_left', action: 'left', hold: true, modes: ['car', 'plane'], label: '', icon: 'left', from: 'bl', x: 0.17, y: 0.2, w: 0.27, h: 0.3, group: 'steer', color: '#28e0ff' },
  { id: 'steer_right', action: 'right', hold: true, modes: ['car', 'plane'], label: '', icon: 'right', from: 'bl', x: 0.47, y: 0.2, w: 0.27, h: 0.3, group: 'steer', color: '#28e0ff' },
  { id: 'gas', action: 'up', hold: true, modes: ['car', 'plane'], label: 'ГАЗ', from: 'br', x: 0.14, y: 0.26, w: 0.22, h: 0.42, group: 'pedals', color: '#7ee081' },
  // a plane alone has a brake: a car stops, then backs, on its drift
  { id: 'brake', action: 'down', hold: true, modes: ['plane'], label: 'СПРИ', from: 'br', x: 0.39, y: 0.16, w: 0.24, h: 0.24, group: 'pedals', color: '#ff5468' },
  { id: 'drift', action: 'action', standing: 'down', hold: true, modes: ['car'], label: 'ДРИФТ\nНАЗАД', from: 'br', x: 0.39, y: 0.26, w: 0.22, h: 0.42, group: 'pedals', color: '#ff2e88' },
  { id: 'horn', action: 'horn', modes: ['car'], label: 'БИБИТКА', from: 'br', x: 0.62, y: 0.12, w: 0.17, h: 0.15, color: '#ffc233' },
  // a fire engine: the water goes where the view looks (a drag turns it)
  { id: 'spray', action: 'spray', hold: true, modes: ['car'], needs: 'hose', label: 'ВОДА', from: 'br', x: 0.64, y: 0.41, w: 0.2, h: 0.17, color: '#28e0ff', solid: true },
  // the radio's next station: small, over the horn
  { id: 'radio', action: 'radio', modes: ['car'], needs: 'radio', label: '', icon: 'note', from: 'br', x: 0.62, y: 0.258, w: 0.11, h: 0.11, color: '#b79bff' },
  // a plane: the nose up and down, over the brake and beside it
  { id: 'climb', action: 'action', hold: true, modes: ['plane'], label: 'НАГОРЕ', from: 'br', x: 0.39, y: 0.41, w: 0.22, h: 0.14, color: '#28e0ff' },
  { id: 'dive', action: 'run', hold: true, modes: ['plane'], label: 'НАДОЛУ', from: 'br', x: 0.64, y: 0.14, w: 0.2, h: 0.16, color: '#ffc233' },
  // getting out has to be obvious: big, filled, with a door, away from the pedals; left of the bag, and no further
  // left than the status at the top is (the objective and the lines under it keep the middle)
  { id: 'get_out', action: 'interact', modes: ['car', 'plane', 'ride'], label: 'СЛЕЗ', icon: 'door', from: 'tr', x: 0.335, y: 0.36, w: 0.36, h: 0.17, color: '#ff9a2e', solid: true },

  // ---- on foot: the stick under the left thumb (TOUCH_STICK), the right one acts
  { id: 'act', action: 'interact', modes: ['foot'], context: true, label: '', from: 'br', x: 0.33, y: 0.44, w: 0.6, h: 0.17, color: '#28e0ff', solid: true },
  { id: 'jump', action: 'action', hold: true, press: true, modes: ['foot'], label: 'СКОК', from: 'br', x: 0.15, y: 0.17, w: 0.21, h: 0.21, color: '#ff2e88' },
  // frost: snowballs (later the blaster in hand) go where the view looks, held to keep throwing
  { id: 'fire', action: 'fire', hold: true, modes: ['foot'], label: 'ЛЕД', from: 'br', x: 0.39, y: 0.17, w: 0.2, h: 0.2, color: '#bfe8ff', solid: true },
  // a cup of cocoa, while cold or frozen and there is one
  { id: 'warm', action: 'warm', modes: ['foot'], needs: 'cup', label: 'ШОКОЛАД', from: 'tr', x: 0.33, y: 0.36, w: 0.34, h: 0.15, color: '#ffb37a', solid: true },
  // something to eat: over СМЕНИ on foot, at the wheel over the hose's water: lower down a tablet has ▶ there
  { id: 'eat', action: 'eat', modes: ['foot'], needs: 'food', label: 'ХАПНИ', from: 'br', x: 0.6, y: 0.265, w: 0.17, h: 0.13, color: '#ffd83d' },
  { id: 'eat_car', action: 'eat', modes: ['car'], needs: 'food', label: 'ХАПНИ', from: 'br', x: 0.64, y: 0.575, w: 0.17, h: 0.13, color: '#ffd83d' },
  { id: 'arm', action: 'arm', modes: ['foot'], needs: 'arms', label: 'СМЕНИ', from: 'br', x: 0.6, y: 0.12, w: 0.17, h: 0.13, color: '#bfe8ff' },

  // ---- everywhere in play; the minimap opens the map, the small camera under ❚❚ photo mode
  { id: 'pause', action: 'pause', modes: ['car', 'plane', 'ride', 'foot'], label: '', icon: 'pause', from: 'tr', x: 0.075, y: 0.075, w: 0.12, h: 0.12, color: '#ffffff' },
  { id: 'photo', action: 'photo', modes: ['car', 'plane', 'ride', 'foot'], label: '', icon: 'camera', from: 'tr', x: 0.075, y: 0.2, w: 0.1, h: 0.1, color: '#ffffff', glows: 'sight' },
  // the inventory: a bag, the third of the column under ❚❚ and the camera
  { id: 'bag', action: 'inventory', modes: ['car', 'plane', 'ride', 'foot'], label: '', icon: 'bag', from: 'tr', x: 0.075, y: 0.315, w: 0.1, h: 0.1, color: '#ffffff' },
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

export const TOUCH = {
  /** Radians the view turns per CSS pixel a finger drags. */
  look: 0.0065,
  /** Below this speed (m/s) a held button gives its `standing` command: the drift brakes to a stop, then backs. */
  standing: 3,
  /** How solid the controls are drawn (0..1), at rest and under a finger: the city shows through them. */
  opacity: { rest: 0.62, down: 0.9 },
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
  ['ГАЗ · БИБИТКА', 'Карай · поздрави'],
  ['ДРИФТ НАЗАД', 'Поднасяй и спри · задръж: назад'],
  ['♪', 'Радиото в колата: следваща станция, накрая изключено'],
  ['ВОДА', 'Пожарната пръска натам, накъдето гледаш'],
  ['СЛЕЗ', 'Оранжевият бутон вдясно'],
  ['Ляв палец', 'Ходене пеша · до края: тичане'],
  ['СКОК', 'Подскок · с дъвка: задръж и летиш'],
  ['Влачене', 'Оглеждане'],
  ['Малката карта', 'Докосни: картата (влачи, щипни, докосни = точка)'],
  ['❚❚ · 📷', 'Пауза · фото режим: снимай'],
  ['Чантата', 'Инвентар: бластери, дрехи, запаси, коли'],
];

/**
 * The game's own keyboard for typing a name on a phone (`render/join/NameKeyboard.ts`): a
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
  /** The tallest a key gets (CSS pixels): the rows share the height there is. */
  keyHeight: 58,
};
