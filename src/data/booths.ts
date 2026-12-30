import type { AnchorSpec } from '../world/WorldMap';

/**
 * THE BOOTHS — the phone booths the story is told from: one for each neighbourhood it reaches.
 * A story mission rings on its booth (`booth` in `src/data/quests.ts`); several may share one
 * and ring there one after another. A booth becomes a player's own once they have completed a
 * mission it gave (`QuestSystem.owns`): nothing of that is saved, it follows from the missions
 * done. A booth the map does not hold (one past the district, on the district's map) is not
 * there, and its missions are not played (`storyOn`).
 *
 * To add one: an entry here, and a mission that rings on it.
 */
export interface BoothDef {
  id: string;
  /** The neighbourhood it stands for: what the map calls the booth. */
  name: string;
  at: AnchorSpec;
}

/**
 * THE LINE — the jump from a booth of one's own to another of one's own (`game/Line.ts`): what
 * it costs, how long the player stands at the phone before it happens (an officer at arm's
 * length has that long to make the arrest), how far from the booth they may step meanwhile
 * (further hangs up), and how far in front of the other booth they come out. Metres, seconds.
 */
export const LINE = {
  fare: 200,
  seconds: 5,
  reach: 3,
  out: 1.3,
};

/**
 * HOW THE JUMP LOOKS AND SOUNDS (`Line.look`, `lineLevels` in game/Line.ts; drawn by
 * render/hud/LineLook.ts, heard through `AudioSynth.setLine`). Seconds on the line's own clock,
 * which starts as it dials and ends at `LINE.seconds`:
 * - `rain`: by when the green letters fall thickest;
 * - `apart`: from when to when the player is taken apart into letters;
 * - `flight`: from when the screen is the flight over the streets to the other booth, drawn as
 *   wire; it ends as the player comes out there;
 * - `out`: how long coming out lasts (the flash, the player put together, the rain thinning);
 * - `drop`: how fast all of it goes when the line is hung up.
 * `glyphs`: the letters that fall, our own alphabet and the digits of a phone's dial.
 * The flight sees `ahead` metres of streets before it and `wide` metres across at that distance,
 * from `height` metres up; its streets are drawn once, `scale` pixels to a metre (less on a way
 * so long that the picture would pass `most` pixels).
 */
export const LINE_LOOK = {
  rain: 1.5,
  apart: [1.3, 3.2],
  flight: 3.3,
  out: 1.3,
  drop: 0.35,
  glyphs: 'АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЬЮЯ0123456789',
  ahead: 520,
  wide: 420,
  height: 26,
  scale: 0.8,
  most: 4096,
} as const;

export const BOOTH = {
  /** The green of a booth that is the player's own: its lamp, its sign on the maps. */
  green: '#3dff8a',
  /** The word on the lit band under a booth's roof. */
  sign: 'ТЕЛЕФОН',
  /** No two booths stand nearer than this (m): one is a neighbourhood's. */
  apart: 300,
  /**
   * Answered again within so many seconds, a booth offers the next of its missions in place of
   * the one just turned down: how a mission done before is picked to be played again.
   */
  again: 20,
};

export const BOOTHS: BoothDef[] = [
  {
    id: 'poligona',
    name: 'Полигона',
    // on the pavement of Petar Protich across the street from the Shell station (not under
    // its canopy, which Google's city shows as a solid block)
    at: {
      kind: 'near', of: { kind: 'landmark', name: 'Shell', snap: 'none' }, dist: 40, bearing: 262, snap: 'curb',
      fallback: { kind: 'rel', u: 0.22, v: 0.7, snap: 'curb' },
    },
  },
  {
    // by the small planes of Sofia airport, a few steps from the stand of mission 2: a place only
    // the city's map holds (no fallback: on the district's map it is not there)
    id: 'airport',
    name: 'Летище',
    at: { kind: 'airport', airport: 'sofia', spot: 'booth', snap: 'none' },
  },
  {
    // on the pavement by the bus stop „Езерото“ on bul. Krastyu Pastuhov, a few steps from the
    // lake of Druzhba: the first booth of Act 1 past Poligona (docs/tasks/story.md)
    id: 'druzhba',
    name: 'Дружба',
    at: {
      kind: 'near', of: { kind: 'landmark', name: 'Езерото', id: 3077567676, snap: 'none' }, dist: 6, bearing: 90, snap: 'curb',
      label: 'спирка „Езерото“', fallback: { kind: 'rel', u: 0.8, v: 0.55, snap: 'curb' },
    },
  },
];

export const BOOTH_BY_ID: Record<string, BoothDef> = Object.fromEntries(BOOTHS.map((b) => [b.id, b]));
