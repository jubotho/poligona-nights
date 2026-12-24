import banks from './radioBanks.json';

/**
 * THE CAR RADIO: its stations, invented for the game, and the music each plays. The music is
 * cut into pieces by `npm run build-radio` (`scripts/radio/radio.json`) into `public/radio/`
 * and `radioBanks.json`; a vehicle names the stations its driver would have on (`radio` on
 * its entry). Which of them a car has on, and changing it: `Vehicle.radio`,
 * `game/CarRadio.ts`; played by `core/RadioPlayer.ts`.
 */

/** A track in pieces of `RADIO_PIECE` seconds, each padded on both sides with `RADIO_PAD` of its neighbours. */
export interface RadioTrack {
  title: string;
  artist: string;
  /** Seconds, without the padding. */
  length: number;
  files: string[];
}
export const RADIO_TRACKS = banks.tracks as Record<string, RadioTrack>;
export const RADIO_PIECE: number = banks.piece;
export const RADIO_PAD: number = banks.pad;

export interface StationDef {
  id: string;
  name: string;
  /** What it plays, in a few words. */
  blurb: string;
  color: string;
  /** Its programme, over and over (`RADIO_TRACKS`); none yet: the station is not on the air. */
  tracks: string[];
}

/** In the order the dial goes through them. A new station: one entry, and its id on the vehicles that like it. */
export const STATIONS: StationDef[] = [
  { id: 'maze', name: 'Мазе 132', blurb: 'твърдо техно', color: '#ff2e88', tracks: ['gain', 'transformer', 'march', 'temples', 'substation', 'control', 'gamia'] },
  { id: 'nightline', name: 'Нощна линия', blurb: 'мелодично техно и хаус', color: '#28e0ff', tracks: ['nectar', 'jellyfish', 'silence', 'deep-care', 'ring-road', 'blue', 'long-way-home'] },
  { id: 'broken', name: 'Счупен ритъм', blurb: 'дръм енд бейс', color: '#7ee081', tracks: ['lift', 'short-circuit', 'first-bus'] },
  { id: 'cassette', name: 'Касета', blurb: 'синтезатори като едно време', color: '#ffc233', tracks: ['pure', 'evolution', 'submarine-pop'] },
  { id: 'tram', name: 'Последен трамвай', blurb: 'тъжни любовни песни', color: '#b79bff', tracks: ['stay', 'rain', 'train'] },
  { id: 'longroad', name: 'Дълъг път', blurb: 'рок и балкански ритми за път', color: '#ff9a2e', tracks: ['third-lane', 'seven-eight', 'truck-coffee'] },
];

/** The stations with something to play. */
export const ON_AIR: StationDef[] = STATIONS.filter((s) => s.tracks.length > 0);
export const STATION_BY_ID: Record<string, StationDef> = Object.fromEntries(STATIONS.map((s) => [s.id, s]));

export const RADIO = {
  /** How loud it is against the engine (1: as recorded). */
  level: 0.42,
  /** Quieter while the player talks with someone. */
  talking: 0.4,
  /** Seconds it takes to go when the player steps out, dull through the closed door. */
  leaving: 0.9,
  /** Seconds the station's name stands on the screen. */
  shown: 4.5,
};
