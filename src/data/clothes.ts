/**
 * CLOTHES REGISTRY: what a piece of clothing looks like on a real body. A garment has no
 * model of its own: it is cut from the body that wears it, smoothed and puffed out
 * (`render/three/clothes.ts`), so it fits every body and moves with it. The id is the
 * item's (`ITEMS`), whose name, price and effect stay there. Lengths are metres.
 * What a player has on is `game/Wardrobe.ts`; all of them are looked at on clotheslab.html.
 */
/** A piece of clothing someone wears, in its own colour or another. */
export interface Wear {
  id: string;
  color?: string;
}

export interface GarmentDef {
  id: string;
  /** What it covers: the torso, the torso with the arms, or the hands. */
  covers: 'torso' | 'torso+arms' | 'hands';
  /** How far it stands off the body. */
  puff: number;
  /** How far below the hips' joint it ends, and how far up the neck its collar stands. */
  hem?: number;
  collar?: number;
  /** The rows it is quilted in: how tall one is, and how far it bulges. */
  quilt?: { row: number; bulge: number };
  /** The cloth, and its darker parts (cuffs, hem, zip, lining). */
  color: string;
  trim: string;
  /** Other colours to try on in the lab. */
  colors: string[];
}

export const CLOTHES: GarmentDef[] = [
  {
    id: 'jacket', covers: 'torso+arms', puff: 0.024, hem: 0.07, collar: 0.055, quilt: { row: 0.078, bulge: 0.009 },
    color: '#d9571f', trim: '#23272e', colors: ['#d9571f', '#1f2a3a', '#2f6b4a', '#b3202c', '#d9b23a', '#d7dade'],
  },
  {
    id: 'heater', covers: 'torso', puff: 0.02, hem: 0.05, collar: 0.045, quilt: { row: 0.06, bulge: 0.007 },
    color: '#e0a526', trim: '#2a2622', colors: ['#e0a526', '#33404f', '#5a3b2a', '#4a6b3a'],
  },
  { id: 'gloves', covers: 'hands', puff: 0.0055, color: '#c23f6b', trim: '#2a2230', colors: ['#c23f6b', '#22262c', '#3b5b8c'] },
];
export const GARMENT_BY_ID = new Map(CLOTHES.map((d) => [d.id, d]));

/** Where on the body it goes: one thing at each place at a time. */
export function placeOf(id: string): 'torso' | 'hands' | undefined {
  const covers = GARMENT_BY_ID.get(id)?.covers;
  return covers === 'hands' ? 'hands' : covers && 'torso';
}
