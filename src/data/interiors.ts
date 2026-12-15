import type { AnchorSpec } from '../world/WorldMap';

/**
 * INTERIOR REGISTRY — places you can walk into: a room behind a real door of the
 * district. The room is drawn by us (Google's city is only photographed from outside),
 * stands inside the real building behind the door, and while you are in it the
 * street is hidden. Add an entry to add a place; props are drawn by `INTERIOR_PROPS`
 * (render/three/roomProps.ts), their `kind` is the engine's vocabulary.
 *
 * A room is laid out in metres as you see it from its door: `x` runs along the front
 * wall (0 = the middle of the door, + to your right as you come in), `z` goes in.
 */

/** Which wall a prop's front looks at: the door's, the back one, the one on your left or right as you come in. */
export type Facing = 'door' | 'back' | 'left' | 'right';

export type PropKind =
  | 'shelf' // shelving full of goods (`goods`: groceries, medkits, drinks…)
  | 'counter' // the shop counter, a glass case of sweets on top
  | 'register' // a till on the counter
  | 'fridge' // a lit drinks fridge
  | 'tyres' // a stack of tyres
  | 'cans' // a row of oil cans
  | 'toolbox'
  | 'screen' // a TV on the wall: `lines` (the first is the title)
  | 'keys' // a board of car keys: `lines` are the tags
  | 'sign' // a plate with `lines` (a second line is the new name, the first one struck out)
  // ---- a restaurant
  | 'table' // a table top on one leg (`h` 0.75 to sit, about 1.05 to stand at)
  | 'chair' // a chair facing the way it looks (`h` its seat; tall seats are stools)
  | 'booth' // a bench along a wall, upholstered in `color`, its back to the wall behind it
  | 'kiosk' // a tall touch screen to order at: `lines` are what it shows
  | 'menuboard' // lit menu panels: the groups and prices of shop `menu` (shops.ts), drawn from the shop itself
  | 'kitchen' // the steel line behind the counter: grill, fryers, the heat lamps of the pass
  | 'soda' // a drinks fountain with its cups
  | 'bin' // a tray return with a bin
  | 'plant' // a tall plant in a pot
  | 'logo' // the brand on the wall: `lines` are the name and a line under it, in `color`
  | 'panel' // a wall panel of wood slats (or plain, in `color`) to break up a long wall
  | 'lamp'; // a pendant lamp hanging from the ceiling, `y` its bottom

export interface InteriorProp {
  kind: PropKind;
  /** Centre of its footprint (metres, room frame). */
  x: number;
  z: number;
  /** Width along its front, depth, height (metres). */
  w: number;
  d: number;
  h: number;
  /** Which way its front looks; 'door' when left out. */
  face?: Facing;
  /** Its bottom this high above the floor (screens, signs, things on the counter). */
  y?: number;
  color?: string;
  /** What the shelf holds. */
  goods?: 'groceries' | 'medkits' | 'drinks';
  /** Words drawn on it (Bulgarian: the player reads them). */
  lines?: string[];
  /** The shop whose menu a menu board shows. */
  menu?: string;
  /** You cannot walk through it. */
  solid?: boolean;
}

/** Someone who works there, or a guest. Spawned when you come in, gone when you leave. */
export interface StaffDef {
  npc: string;
  /** A named person (characters.ts); guests and the kitchen crew have none. */
  character?: string;
  x: number;
  z: number;
  face: Facing;
  /** What they sell (shops.ts), talked to with F; nobody else talks. */
  shop?: string;
}

/** Glass in a wall: `front` / `back` run along x, `left` / `right` along z, from `from` to `to`. */
export interface WindowDef {
  wall: 'front' | 'back' | 'left' | 'right';
  from: number;
  to: number;
  /** Sill and head above the floor (metres); a shop window when left out. */
  sill?: number;
  head?: number;
}

export interface InteriorDef {
  id: string;
  /** Its name as the player reads it: «Влез: При Пламен». */
  label: string;
  /** The place as mapped; the door goes on the nearest wall of the building it is in. */
  at: AnchorSpec;
  /** Width along the front wall, depth, height (metres); the door's middle this far from the room's left end. */
  room: { w: number; d: number; h: number; door: number };
  windows?: WindowDef[];
  look: {
    floor: string;
    floor2: string;
    /** Floor tiles this big (metres); 0.3 when left out. */
    tile?: number;
    walls: string;
    skirting: string;
    ceiling: string;
    /** The door frame, and the plate over the door outside unless `sign` is given. */
    door: string;
    sign?: string;
    /** A glass door (a restaurant) instead of a wooden one. */
    glassDoor?: boolean;
  };
  props: InteriorProp[];
  staff: StaffDef[];
}

export const INTERIORS: InteriorDef[] = [
  {
    // «При (бившия) Миро, а сега — Пламен»: Марвик, the corner shop on ул. „Иван Абаджиев“,
    // ground floor of бл. 3 (owner, 2026-12-15). Red door, the sea poster in the window.
    id: 'plamen',
    label: 'При Пламен',
    at: { kind: 'landmark', name: 'Марвик', snap: 'none', fallback: { kind: 'rel', u: 0.4, v: 0.3, snap: 'none' } },
    room: { w: 6, d: 5, h: 2.8, door: 1.2 },
    windows: [{ wall: 'front', from: 0.8, to: 4.6 }],
    look: { floor: '#cbc2ad', floor2: '#9c937f', walls: '#e9dfc4', skirting: '#b9a98a', ceiling: '#efebe1', door: '#b8231b' },
    props: [
      // the counter across the room, Пламен behind it
      { kind: 'counter', x: 2.0, z: 3.0, w: 3.0, d: 0.6, h: 1.0, solid: true },
      { kind: 'counter', x: 3.9, z: 3.9, w: 1.2, d: 0.6, h: 1.0, face: 'right', solid: true },
      { kind: 'register', x: 2.9, z: 3.0, w: 0.42, d: 0.36, h: 0.22, y: 1.02 },
      // behind him: cigarettes and spirits, the TV with the cars, the board of keys
      { kind: 'shelf', x: 0.2, z: 4.78, w: 2.5, d: 0.4, h: 2.0, face: 'door', goods: 'groceries' },
      { kind: 'screen', x: 2.4, z: 4.95, w: 1.2, d: 0.06, h: 0.72, y: 1.5, lines: ['КОЛИ', 'BMW M5 · Golf · Octavia · Duster'] },
      { kind: 'keys', x: 3.6, z: 4.97, w: 0.75, d: 0.03, h: 0.75, y: 1.2, lines: ['M5', 'Golf', 'Octavia', 'Duster', 'Yaris', 'Tucson'] },
      { kind: 'sign', x: 0.2, z: 4.97, w: 1.6, d: 0.02, h: 0.44, y: 2.16, lines: ['При Миро', 'При Пламен'] },
      { kind: 'sign', x: 2.4, z: 4.9, w: 0.9, d: 0.02, h: 0.26, y: 2.42, lines: ['КОЛИ'], color: '#2f6fd6' },
      // groceries along the left wall
      { kind: 'shelf', x: -0.98, z: 1.8, w: 2.4, d: 0.4, h: 2.0, face: 'right', goods: 'groceries', solid: true },
      { kind: 'shelf', x: -0.98, z: 3.95, w: 1.3, d: 0.4, h: 2.0, face: 'right', goods: 'groceries', solid: true },
      // the right wall: the drinks fridge, then the medkits (lives)
      { kind: 'fridge', x: 4.48, z: 1.25, w: 0.86, d: 0.62, h: 2.05, face: 'left', solid: true },
      { kind: 'shelf', x: 4.58, z: 2.55, w: 1.1, d: 0.4, h: 2.0, face: 'left', goods: 'medkits', solid: true },
      { kind: 'sign', x: 4.79, z: 2.55, w: 0.95, d: 0.02, h: 0.28, y: 2.25, face: 'left', lines: ['ЖИВОТИ'], color: '#e0384a' },
      // under the window: the repair corner
      { kind: 'tyres', x: 3.55, z: 0.75, w: 0.75, d: 0.75, h: 0.66, solid: true },
      { kind: 'tyres', x: 2.9, z: 0.75, w: 0.75, d: 0.75, h: 0.44, solid: true },
      { kind: 'cans', x: 2.0, z: 0.35, w: 0.8, d: 0.18, h: 0.26 },
      { kind: 'toolbox', x: 2.0, z: 1.05, w: 0.55, d: 0.26, h: 0.26, solid: true },
      { kind: 'sign', x: 3.2, z: 0.08, w: 1.1, d: 0.02, h: 0.28, y: 2.38, face: 'back', lines: ['ПОПРАВКИ'], color: '#f08a24' },
    ],
    staff: [{ npc: 'shopkeeper', character: 'plamen', x: 2.0, z: 4.05, face: 'door', shop: 'plamen' }],
  },
];

export const INTERIOR_BY_ID: Record<string, InteriorDef> = Object.fromEntries(INTERIORS.map((i) => [i.id, i]));
