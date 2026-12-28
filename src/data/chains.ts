import type { Facing, InteriorDef, InteriorProp } from './interiors';
import MAPPED from './shopEntrances.json';

/**
 * CHAINS — the supermarkets with a door in every branch. The branches are not listed: the map
 * knows them (`world/ChainRooms.ts` finds each place of these names), so a new chain is an entry
 * here, its shop in `SHOPS`, its cashier in characters.ts and its crew in npcs.ts. Inside they
 * are one hall, laid out by `hall` for the size that fits the building; only the colours, the
 * name and the people differ.
 */
/**
 * A chain's own emblem, as its shops carry it (owner: the real ones): the file we serve
 * (`public/logos/`), how wide it is for its height, and the colour of the plate it stands on.
 */
export interface ChainLogo {
  src: string;
  wide: number;
  back: string;
}

export interface ChainDef {
  id: string;
  /** Its name as the player reads it, over the door too. */
  label: string;
  /** Its names on the map, in small letters: the whole name of the place, or how it begins. */
  names: string[];
  /** The plate over the door, the counters and the signs inside. */
  color: string;
  /** Its emblem: over the door, on the minimap and on the map. */
  logo: ChainLogo;
  /** Its shop (shops.ts), the cashier (characters.ts) and the crew's looks (npcs.ts). */
  shop: string;
  cashier: string;
  crew: string;
}

export const CHAINS: ChainDef[] = [
  { id: 'lidl', label: 'Лидл', names: ['lidl', 'лидл'], color: '#1d4fa8', logo: { src: '/logos/lidl.svg', wide: 1, back: '#0050aa' }, shop: 'lidl', cashier: 'toni', crew: 'lidl_crew' },
  { id: 'kaufland', label: 'Кауфланд', names: ['kaufland', 'кауфланд'], color: '#d3212d', logo: { src: '/logos/kaufland.svg', wide: 1, back: '#ffffff' }, shop: 'kaufland', cashier: 'vanya', crew: 'kaufland_crew' },
  { id: 'billa', label: 'Билла', names: ['billa', 'билла'], color: '#c98a00', logo: { src: '/logos/billa.svg', wide: 1.87, back: '#ffed00' }, shop: 'billa', cashier: 'gergana', crew: 'billa_crew' },
];
export const CHAIN_BY_ID = new Map(CHAINS.map((c) => [c.id, c]));
/** The chain a shop belongs to. */
export const CHAIN_OF_SHOP = new Map(CHAINS.map((c) => [c.shop, c]));

/** The kinds of place on the map a branch may be (a building only of the chain's bare name: its offices are no shop). */
export const CHAIN_KINDS: ReadonlySet<string> = new Set(['supermarket', 'convenience', 'building']);
/** Two places of one chain nearer than this (m) are one branch mapped twice. */
export const BRANCH_APART = 120;

/**
 * The real doors a player told us of, by the branch's place on the map: [lat, lon] of a point on the
 * right wall. Before the mapped ones (shopEntrances.json, `npm run fetch-entrances`), and kept when
 * those are fetched again.
 */
const TOLD: Record<string, number[]> = {
  // Billa in The Mall: the main entrance, on the side of Цариградско шосе (owner, 2026-12-28)
  10249381132: [42.660438, 23.382099],
};
/** Where the real entrance of a branch is, [lat, lon]; null when nobody mapped it. */
export const entranceOf = (place: number): number[] | null => TOLD[place] ?? (MAPPED as Record<string, number[]>)[place] ?? null;

/** The halls, the largest first: the first that fits in the building is built. */
export const HALLS = {
  L: { w: 18, d: 12, h: 3.6, door: 4 },
  M: { w: 12, d: 9, h: 3.4, door: 3 },
  S: { w: 8, d: 6, h: 3.2, door: 2 },
} as const;
export type HallSize = keyof typeof HALLS;
export const HALL_SIZES = Object.keys(HALLS) as HallSize[];

/** The day's offer: one food of the day at so much of its price; after so many foods in one visit, one more as a gift. */
export const MARKET = { offer: 0.5, gift: 3 };

function hall(chain: ChainDef, size: HallSize): InteriorDef {
  const { w, d, h, door } = HALLS[size];
  const x0 = -door,
    x1 = w - door;
  const props: InteriorProp[] = [];
  const staff: InteriorDef['staff'] = [];
  const shelf = (x: number, z: number, wide: number, face: Facing, goods: InteriorProp['goods'] = 'groceries', tall = 1.9): void => {
    props.push({ kind: 'shelf', x, z, w: wide, d: 0.4, h: tall, face, goods, solid: true });
  };
  // the tills in a row to the right as you come in, the first with someone at it
  for (let x = 2.6, i = 0; x + 1 < x1 - 0.5; x += 2.8, i++) {
    props.push({ kind: 'counter', x, z: 2.4, w: 1.9, d: 0.7, h: 0.95, color: chain.color, solid: true });
    props.push({ kind: 'register', x: x + 0.45, z: 2.45, w: 0.42, d: 0.36, h: 0.22, y: 1.0 });
    props.push({ kind: 'sign', x, z: 2.4, w: 0.9, d: 0.02, h: 0.28, y: 2.45, lines: [`КАСА ${i + 1}`], color: chain.color });
    if (i === 0) staff.push({ npc: chain.crew, character: chain.cashier, x, z: 3.15, face: 'door', shop: chain.shop });
    else if (i === 2) staff.push({ npc: chain.crew, x, z: 3.15, face: 'door' });
  }
  // fruit and vegetables down the left wall
  for (let z = 2.2; z <= d - 1.7; z += 1.65) props.push({ kind: 'produce', x: x0 + 0.5, z, w: 1.55, d: 0.9, h: 1.0, face: 'right', solid: true });
  props.push({ kind: 'sign', x: x0 + 0.03, z: d / 2 - 0.2, w: 2.6, d: 0.02, h: 0.42, y: 2.1, face: 'right', lines: ['ПЛОДОВЕ И ЗЕЛЕНЧУЦИ'], color: '#3f9a3c' });
  // the aisles, going in, two shelves back to back
  const from = 4.4,
    to = d - 1.9;
  if (to - from > 1.5)
    for (let x = 1.1, i = 0; x < x1 - 2; x += 2.7, i++) {
      shelf(x - 0.21, (from + to) / 2, to - from, 'left', i % 2 ? 'drinks' : 'groceries');
      shelf(x + 0.21, (from + to) / 2, to - from, 'right');
    }
  // bread on the right wall, the fridges across the back, the name over them
  shelf(x1 - 0.22, (4 + d - 1.1) / 2, d - 1.1 - 4, 'left', 'loaves');
  props.push({ kind: 'sign', x: x1 - 0.03, z: (4 + d - 1.1) / 2, w: Math.min(1.4, d - 5.1), d: 0.02, h: 0.36, y: 2.1, face: 'left', lines: ['ХЛЯБ'], color: '#a8672a' });
  for (let x = x0 + 0.5; x <= x1 - 0.5; x += 0.9) props.push({ kind: 'fridge', x, z: d - 0.34, w: 0.86, d: 0.62, h: 2.05, face: 'door', color: chain.color, solid: true });
  props.push({ kind: 'sign', x: (x0 + x1) / 2, z: d - 0.03, w: Math.min(5, w * 0.5), d: 0.02, h: 0.8, y: h - 0.95, face: 'door', lines: [chain.label], color: chain.color });
  // people shopping
  staff.push({ npc: 'civilian', x: x0 + 1.6, z: Math.min(3.6, d - 2), face: 'left' });
  if (size !== 'S') {
    staff.push({ npc: 'civilian', x: 2.4, z: d - 2.6, face: 'left' }, { npc: chain.crew, x: 0.2, z: d - 1.3, face: 'back' });
    if (size === 'L') staff.push({ npc: 'civilian', x: 5.2, z: d - 4, face: 'right' }, { npc: 'civilian', x: 8.4, z: d - 1.4, face: 'back' }, { npc: 'civilian', x: 12.7, z: 7, face: 'right' });
  }
  return {
    id: `${chain.id}_${size}`,
    label: chain.label,
    chain: chain.id,
    model: `${chain.id}_${size}`,
    at: { kind: 'landmark', name: chain.names[0]! },
    room: { w, d, h, door },
    windows: [{ wall: 'front', from: 0.95, to: x1 - 0.35, sill: 0.3, head: 2.7 }],
    look: { floor: '#dfe1e0', floor2: '#d5d8d7', tile: 0.6, walls: '#f1f1ec', skirting: '#8d9296', ceiling: '#fafaf7', door: '#3a3d42', sign: chain.color, glassDoor: true },
    props,
    staff,
  };
}

/** Every hall there is: each chain in each size. */
export const CHAIN_HALLS: InteriorDef[] = CHAINS.flatMap((c) => HALL_SIZES.map((s) => hall(c, s)));
const HALL_BY_ID = new Map(CHAIN_HALLS.map((d) => [d.id, d]));

const branches = new Map<string, InteriorDef>();
/** The room of a branch by its id (`branchId`), the same object each time; null when it is none. */
export function branchDef(id: string): InteriorDef | null {
  const was = branches.get(id);
  if (was) return was;
  const m = /^([a-z]+_[LMS])_(\d+)$/.exec(id);
  const of = m && HALL_BY_ID.get(m[1]!);
  if (!of) return null;
  const def: InteriorDef = { ...of, id };
  branches.set(id, def);
  return def;
}
export const branchId = (chain: string, size: HallSize, place: number): string => `${chain}_${size}_${place}`;
