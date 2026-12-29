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
  | 'fridge' // a lit drinks fridge, its header in `color`
  | 'produce' // a sloping stand of crates full of fruit and vegetables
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
  | 'lamp' // a pendant lamp hanging from the ceiling, `y` its bottom
  // ---- a home
  | 'safe' // a steel safe on the floor, its door and dial to the front
  | 'bed' // a bed, its head to the wall behind it, the cover in `color`
  | 'wardrobe' // a wardrobe of two doors
  | 'rug'; // a rug on the floor, in `color`

/**
 * What the interact key does at a thing of a room (the engine's vocabulary; what each does:
 * `USES` in game/Interaction.ts, its prompt: `TEXT.prompt.use`).
 */
export type PropUse = 'safe'; // the safe of the player's home: money in and out (game/Home.ts)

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
  goods?: 'groceries' | 'medkits' | 'drinks' | 'loaves';
  /** Words drawn on it (Bulgarian: the player reads them). */
  lines?: string[];
  /** The shop whose menu a menu board shows. */
  menu?: string;
  /** You cannot walk through it. */
  solid?: boolean;
  /** It can be used: the interact key, standing by it. */
  use?: PropUse;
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
  /** One of many of a chain (data/chains.ts): marked on the maps and in the city only near by, with the chain's emblem. */
  chain?: string;
  /** What it is, on the maps (`PLACE_MARKS`); a shop when left out. */
  mark?: PlaceMarkKind;
  /** Rooms of one `model` look the same inside: drawn from one. */
  model?: string;
  /**
   * One door, a room of their own behind it for each player (a home): whoever goes in is alone
   * in theirs, and meets and sees nobody who went in by the same door (`placeIn`, world/Rooms.ts).
   */
  own?: boolean;
  /** The place as mapped; the door goes on a wall of the building it is in (see `faces`). */
  at: AnchorSpec;
  /**
   * Which way the real entrance looks out, as a compass bearing (0 north, 90 east), when
   * the map alone would pick the wrong wall (a drive-through lane, a loading yard). Read
   * from the aerial photos or Street View. Left out: the open wall nearest the place.
   */
  faces?: number;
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

/**
 * „Шосе Бургер“, our own burger restaurant, in the two places of the district a chain of
 * them stands on Цариградско шосе (owner, 2026-12-15): the tills and the kitchen at the
 * back, menu boards over them, order kiosks, booths, tables and a window bar. The same
 * room, 16 × 10.5 m, fits both buildings; the door is in the middle of the front.
 */
function shoseBurger(id: string, at: AnchorSpec, cashier: string, shop: string, opts: { faces?: number; w?: number } = {}): InteriorDef {
  // laid out for a 16 m hall; a narrower one keeps the tills and the kitchen in the middle
  // and brings what stands by the side walls in (`sx`)
  const W = opts.w ?? 16,
    k = (16 - W) / 2;
  const sx = (x: number): number => (x < -4 ? x + k : x > 4 ? x - k : x);
  const table = (x: number, z: number, w = 0.7, d = 0.7): InteriorProp => ({ kind: 'table', x, z, w, d, h: 0.75, solid: true });
  const chair = (x: number, z: number, face: Facing, color?: string): InteriorProp => ({ kind: 'chair', x, z, w: 0.44, d: 0.44, h: 0.46, face, color });
  const stool = (x: number, z: number): InteriorProp => ({ kind: 'chair', x, z, w: 0.36, d: 0.36, h: 0.76, face: 'door', color: '#2b2d31' });
  const lamp = (x: number, z: number): InteriorProp => ({ kind: 'lamp', x, z, w: 0.4, d: 0.4, h: 0.9, y: 2.3 });
  const barX0 = 1.8,
    barX1 = W / 2 - 0.6;
  const def: InteriorDef = {
    id,
    label: 'Шосе Бургер',
    mark: 'food',
    at,
    faces: opts.faces,
    room: { w: W, d: 10.5, h: 3.2, door: W / 2 },
    windows: [
      { wall: 'front', from: -W / 2 + 0.3, to: -0.9, sill: 0.25, head: 2.75 },
      { wall: 'front', from: 0.9, to: W / 2 - 0.3, sill: 0.25, head: 2.75 },
      { wall: 'left', from: 0.6, to: 6.4, sill: 0.25, head: 2.75 },
      { wall: 'right', from: 0.6, to: 4.4, sill: 0.25, head: 2.75 },
    ],
    look: {
      floor: '#5f5a54', floor2: '#55504a', tile: 0.6, walls: '#efe6d6', skirting: '#2b2d31', ceiling: '#f4f1ea',
      door: '#2b2d31', sign: '#0f5f5c', glassDoor: true,
    },
    props: [
      // the counter, its three tills, the menu boards over it, the kitchen behind
      { kind: 'counter', x: 0, z: 7.2, w: 7.0, d: 0.8, h: 1.05, color: '#0f5f5c', solid: true },
      { kind: 'register', x: -2.2, z: 7.25, w: 0.42, d: 0.36, h: 0.22, y: 1.08 },
      { kind: 'register', x: -0.8, z: 7.25, w: 0.42, d: 0.36, h: 0.22, y: 1.08 },
      { kind: 'register', x: 0.8, z: 7.25, w: 0.42, d: 0.36, h: 0.22, y: 1.08 },
      { kind: 'menuboard', x: 0, z: 7.75, w: 7.0, d: 0.08, h: 0.95, y: 2.2, menu: shop },
      { kind: 'kitchen', x: 0, z: 9.95, w: 7.2, d: 0.9, h: 2.0, face: 'door', solid: true },
      { kind: 'kitchen', x: 0.6, z: 8.65, w: 4.2, d: 0.6, h: 0.92, face: 'back', solid: true },
      // the walls either side of the kitchen; the brand on the left one
      { kind: 'panel', x: -3.7, z: 9.05, w: 2.9, d: 0.12, h: 3.2, face: 'left', color: '#e6dccb', solid: true },
      { kind: 'panel', x: 3.7, z: 9.05, w: 2.9, d: 0.12, h: 3.2, face: 'right', color: '#e6dccb', solid: true },
      { kind: 'logo', x: -7.97, z: 8.6, w: 3.2, d: 0.02, h: 0.8, y: 2.1, face: 'right', lines: ['Шосе Бургер', 'на Цариградско шосе'], color: '#0f5f5c' },
      { kind: 'panel', x: 7.9, z: 8.2, w: 4.4, d: 0.2, h: 2.6, face: 'left', solid: true },
      { kind: 'soda', x: 5.6, z: 7.45, w: 1.5, d: 0.6, h: 1.75, solid: true },
      // order here: the kiosks
      { kind: 'kiosk', x: 4.6, z: 5.3, w: 0.55, d: 0.35, h: 1.9, lines: ['Поръчай', 'Плащане на касата'], solid: true },
      { kind: 'kiosk', x: 5.6, z: 5.3, w: 0.55, d: 0.35, h: 1.9, lines: ['Поръчай', 'Плащане на касата'], solid: true },
      { kind: 'kiosk', x: 6.6, z: 5.3, w: 0.55, d: 0.35, h: 1.9, lines: ['Поръчай', 'Плащане на касата'], solid: true },
      // the left side: a long booth under the window, its tables and chairs
      { kind: 'booth', x: -7.65, z: 3.5, w: 5.6, d: 0.65, h: 1.1, face: 'right', color: '#0f5f5c', solid: true },
      table(-6.75, 1.5), table(-6.75, 3.5), table(-6.75, 5.5),
      chair(-5.95, 1.5, 'left'), chair(-5.95, 3.5, 'left'), chair(-5.95, 5.5, 'left'),
      lamp(-6.75, 1.5), lamp(-6.75, 3.5), lamp(-6.75, 5.5),
      // tables for four in the middle
      table(-3.6, 2.2, 1.2, 0.75), table(-3.6, 4.6, 1.2, 0.75),
      chair(-3.9, 1.55, 'back', '#ff8a1f'), chair(-3.3, 1.55, 'back', '#ff8a1f'), chair(-3.9, 2.85, 'door', '#ff8a1f'), chair(-3.3, 2.85, 'door', '#ff8a1f'),
      chair(-3.9, 3.95, 'back', '#ff8a1f'), chair(-3.3, 3.95, 'back', '#ff8a1f'), chair(-3.9, 5.25, 'door', '#ff8a1f'), chair(-3.3, 5.25, 'door', '#ff8a1f'),
      lamp(-3.6, 2.2), lamp(-3.6, 4.6),
      // the window bar on the right, stools looking out at the boulevard
      // round tables by the side window
      table(3.4, 3.0, 0.8, 0.8), table(6.9, 2.8, 0.8, 0.8),
      chair(2.7, 3.0, 'right'), chair(4.1, 3.0, 'left'), chair(6.9, 2.1, 'back'), chair(6.9, 3.5, 'door'),
      // trays back, plants, the wooden wall by the booth
      { kind: 'bin', x: -1.9, z: 0.5, w: 0.7, d: 0.5, h: 1.0, face: 'back', lines: ['Благодарим!'], solid: true },
      { kind: 'bin', x: 2.3, z: 6.2, w: 0.7, d: 0.5, h: 1.0, face: 'right', lines: ['Благодарим!'], solid: true },
      { kind: 'plant', x: -7.5, z: 7.3, w: 0.55, d: 0.55, h: 1.6, solid: true },
      { kind: 'plant', x: -1.4, z: 6.4, w: 0.5, d: 0.5, h: 1.4, solid: true },
      { kind: 'panel', x: -7.93, z: 8.6, w: 3.6, d: 0.08, h: 1.9, face: 'right' },
    ],
    staff: [
      { npc: 'burger_crew', character: cashier, x: -0.8, z: 7.95, face: 'door', shop },
      { npc: 'burger_crew', x: -1.6, z: 9.15, face: 'back' },
      { npc: 'burger_crew', x: 1.8, z: 9.15, face: 'back' },
      { npc: 'burger_crew', x: 2.4, z: 8.0, face: 'door' },
      // guests: at a kiosk, waiting for an order, at the window bar, by the drinks
      { npc: 'civilian', x: 5.6, z: 4.7, face: 'back' },
      { npc: 'civilian', x: 1.6, z: 6.3, face: 'back' },
      { npc: 'civilian', x: 3.5, z: 1.45, face: 'door' },
      { npc: 'pensioner', x: 5.4, z: 6.8, face: 'back' },
      { npc: 'civilian', x: -4.9, z: 3.4, face: 'left' },
    ],
  };
  def.props = def.props.map((p) => ({ ...p, x: sx(p.x) }));
  def.staff = def.staff.map((st) => ({ ...st, x: sx(st.x) }));
  // the window bar runs from the door's side to the right wall, a stool every 1.1 m
  def.props.push({ kind: 'table', x: (barX0 + barX1) / 2, z: 0.45, w: barX1 - barX0, d: 0.5, h: 1.05, color: '#c79a6a', solid: true });
  for (let x = barX0 + 0.6; x < barX1 - 0.2; x += 1.1) def.props.push(stool(x, 1.0));
  return def;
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
  {
    // The player's home: a flat on the ground floor of бл. 44 in Poligona, its door on ул. „Иван
    // Абаджиев“ (a block whose door looks onto a street, not into the trees of a yard), some 220 m
    // from the neighbourhood's booth. One door for everyone, a flat of their own behind it for each (`own`):
    // the bed and the wardrobe at the back, the sofa and the TV by the window, the safe in the corner.
    id: 'home',
    label: 'Вкъщи',
    mark: 'home',
    own: true,
    at: { kind: 'landmark', name: 'бл. 44', snap: 'none', fallback: { kind: 'rel', u: 0.3, v: 0.4, snap: 'none' } },
    room: { w: 7, d: 5.5, h: 2.7, door: 1.4 },
    windows: [{ wall: 'front', from: 1.2, to: 4.6, sill: 0.9, head: 2.2 }],
    look: { floor: '#b98d5f', floor2: '#a67b50', tile: 0.6, walls: '#ece4d2', skirting: '#8a6a48', ceiling: '#f4f0e6', door: '#5a4636', sign: '#2f7d4f' },
    props: [
      // the back wall: the bed in the corner, the safe, the wardrobe on the right wall
      { kind: 'bed', x: -0.6, z: 4.45, w: 1.5, d: 2.05, h: 0.55, color: '#3f5f8f', solid: true },
      { kind: 'safe', x: 2.6, z: 5.15, w: 0.75, d: 0.6, h: 1.0, solid: true, use: 'safe' },
      { kind: 'wardrobe', x: 5.28, z: 4.4, w: 1.8, d: 0.6, h: 2.1, face: 'left', solid: true },
      // the living corner: the sofa along the left wall, the TV across the room, a rug between
      { kind: 'booth', x: -1.0, z: 2.0, w: 2.0, d: 0.75, h: 0.85, face: 'right', color: '#7a4b3a', solid: true },
      { kind: 'screen', x: 5.56, z: 2.0, w: 1.3, d: 0.06, h: 0.75, y: 1.15, face: 'left', lines: ['ТОП КОЛИ', 'след малко: „Вчера в София“'] },
      { kind: 'rug', x: 2.2, z: 2.0, w: 2.6, d: 1.7, h: 0.02, color: '#8f3a3a' },
      { kind: 'plant', x: 5.2, z: 0.45, w: 0.5, d: 0.5, h: 1.5, solid: true },
      { kind: 'lamp', x: 2.2, z: 2.6, w: 0.5, d: 0.5, h: 0.6, y: 2.05, color: '#e8b04a' },
    ],
    staff: [],
  },
  shoseBurger('shose_south', { kind: 'landmark', name: "McDonald's", street: 'Цариградско шосе', snap: 'none', fallback: { kind: 'rel', u: 0.35, v: 0.45, snap: 'none' } }, 'kaloyan', 'shose_south'),
  // by Shell: the drive-through lane runs along the north-west wall, the way in is from the car park
  shoseBurger('shose_north', { kind: 'landmark', name: "McDonald's", street: 'Петър Протич', snap: 'none', fallback: { kind: 'rel', u: 0.35, v: 0.4, snap: 'none' } }, 'desi', 'shose_north', { faces: 225, w: 14 }),
];

/**
 * How a place you can walk into is marked, so the player finds it: a column of
 * light over its door (lower than the mission's pink one) and the same colour on
 * the minimap and the Tab map.
 */
/**
 * What a place you can walk into is, as the maps show it: each kind its own sign
 * (drawn by `MARK_GLYPHS` in render/hud/kit.ts) and its word in the map's legend.
 */
export const PLACE_MARKS = {
  shop: { label: 'магазин' },
  food: { label: 'заведение' },
  home: { label: 'твоето жилище' },
} as const;
export type PlaceMarkKind = keyof typeof PLACE_MARKS;

export const PLACE_MARK = {
  color: '#3a8bff',
  /** The column: height and radius (metres), how bright. */
  height: 18,
  radius: 1.1,
  opacity: 0.3,
  /** It fades out as you come closer than `fadeTo` and is gone at `fadeFrom` (metres): at the door it would fill the view. */
  fadeFrom: 5,
  fadeTo: 14,
};

export const INTERIOR_BY_ID: Record<string, InteriorDef> = Object.fromEntries(INTERIORS.map((i) => [i.id, i]));
