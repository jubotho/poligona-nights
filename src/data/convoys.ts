/**
 * CONVOYS — cars that drive in a row and do not part (`systems/Convoys.ts`): a wedding on its
 * horns, officials with motorbikes ahead. To add one: one entry here. Metres, seconds.
 */
export interface ConvoyDef {
  id: string;
  /** Of all the convoys, how often it is this one. */
  weight: number;
  /** The vehicle at the head (none that overtakes: the row follows its line), and those after it, in order. */
  lead: string;
  then: string[];
  /** Else each of the row is one of these: so many of them. */
  any?: { of: string[]; count: [number, number] };
  /** One colour for the whole row (of what follows the bikes). */
  color?: string;
  /** Its share of the road's speed. */
  pace: number;
  /** The head has its siren on: the traffic makes way. */
  siren?: boolean;
  /** They blow their horns together every so many seconds, and at once when a player's horn greets them. */
  horns?: [number, number];
  /** What a player who drives along at its tail gets, and is told. */
  reward: number;
}

export const CONVOYS: ConvoyDef[] = [
  {
    id: 'wedding', weight: 3, lead: 'weddingcar', then: [],
    any: { of: ['golf', 'passat', 'octavia', 'bmw3', 'cclass', 'corolla', 'sedan', 'duster', 'a4'], count: [4, 6] },
    pace: 0.62, horns: [3, 8], reward: 100,
  },
  { id: 'officials', weight: 2, lead: 'gs', then: ['gs', 'eclass', 'eclass', 'eclass', 'passat'], color: '#0d0e11', pace: 0.8, siren: true, reward: 100 },
];

export const CONVOY = {
  /** One passes a player's streets this often, and at most so many are out in the whole world. */
  every: [150, 260] as [number, number],
  atOnce: 4,
  /** How far from the player its head sets off; the rest come out of the same place one after another. */
  from: [90, 160] as [number, number],
  /** The gap they keep to the one ahead: standing (m), and so many seconds of their speed on top. */
  gap: 3,
  lag: 0.45,
  /** The row longer than this from one to the next (m): the head slows to this share of its pace, and waits for them. */
  stretch: 22,
  waits: 0.35,
  /** One this far behind the car ahead, or held up this long, has lost them and drives on alone. */
  lost: 80,
  held: 25,
  /** Driving at its tail: within so many metres of the last one, for so many metres of the way. */
  join: { within: 24, metres: 300, speed: 3 },
  /** A greeting horn is heard this near, and answered so long, once in a while. */
  greet: { within: 30, answer: 3, again: 9 },
  /** Out of sight and this far from everyone, it is gone; after so long it breaks up into the traffic. */
  gone: 280,
  life: 240,
};
