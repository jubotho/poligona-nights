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
  | 'sign'; // a plate with `lines` (a second line is the new name, the first one struck out)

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
  /** You cannot walk through it. */
  solid?: boolean;
}

/** Someone who works there. Spawned when you come in, gone when you leave. */
export interface StaffDef {
  npc: string;
  character: string;
  x: number;
  z: number;
  face: Facing;
  /** What they sell (shops.ts); talked to with F. */
  shop: string;
}

export interface InteriorDef {
  id: string;
  /** Its name as the player reads it: «Влез: При Пламен». */
  label: string;
  /** The place as mapped; the door goes on the nearest wall of the building it is in. */
  at: AnchorSpec;
  /** Width along the front wall, depth, height (metres); the door's middle this far from the room's left end. */
  room: { w: number; d: number; h: number; door: number };
  /** A shop window in the front wall, from `x0` to `x1` (room frame). */
  window?: { x0: number; x1: number };
  look: { floor: string; floor2: string; walls: string; skirting: string; ceiling: string; door: string };
  props: InteriorProp[];
  staff: StaffDef[];
}

export const INTERIORS: InteriorDef[] = [];

export const INTERIOR_BY_ID: Record<string, InteriorDef> = Object.fromEntries(INTERIORS.map((i) => [i.id, i]));
