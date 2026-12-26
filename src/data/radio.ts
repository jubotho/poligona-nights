import banks from './radioBanks.json';

/**
 * THE CAR RADIO: its stations. Some are real, heard live as they are on the air (`live`);
 * the rest are invented for the game, with music of their own. That music is
 * cut into pieces by `npm run build-radio` (`scripts/radio/radio.json`) into `public/radio/`
 * and `radioBanks.json`; a vehicle names the stations its driver would have on (`radio` on
 * its entry). Which of them a car has on, and changing it: `Vehicle.radio`,
 * `game/CarRadio.ts`; played by `core/RadioPlayer.ts`, a real one by `core/LiveRadio.ts`.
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

/** A real station's stream: MP3 or AAC over https, from a server that lets another site read it. */
export interface LiveStream {
  url: string;
  /** How loud it comes (LUFS, measured), so that all are heard alike. */
  loudness: number;
  /** Its server gives the song's name when asked by another site (`Icy-MetaData`). */
  titles: boolean;
}

export interface StationDef {
  id: string;
  name: string;
  /** What it plays, in a few words. */
  blurb: string;
  color: string;
  /** Its programme, over and over (`RADIO_TRACKS`); none, and not `live`: the station is not on the air. */
  tracks: string[];
  /** A real station, live. */
  live?: LiveStream;
  /** For a real one: the station of ours heard in its place while it cannot be had. */
  standIn?: string;
}

const PLAY = 'https://play.global.audio/';
const real = (id: string, name: string, blurb: string, color: string, standIn: string, url: string, loudness: number, titles = true): StationDef => ({ id, name, blurb, color, tracks: [], live: { url, loudness, titles }, standIn });

/** In the order the dial goes through them. A new station: one entry, and its id on the vehicles that like it. */
export const STATIONS: StationDef[] = [
  real('bgradio', 'БГ Радио', 'само българска музика', '#4fd08a', 'tram', `${PLAY}bgradiohi.aac`, -12.5),
  real('radio1', 'Радио 1', 'класически хитове', '#ff5d5d', 'cassette', `${PLAY}radio1hi.aac`, -11.3),
  real('radio1rock', 'Радио 1 Рок', 'класически рок', '#ff7a3c', 'longroad', `${PLAY}radio1rockhi.aac`, -12.5),
  real('city', 'City', 'поп хитове', '#ff6bd0', 'nightline', `${PLAY}cityhi.aac`, -11.8),
  real('nrj', 'NRJ', 'денс и поп', '#ff4141', 'nightline', `${PLAY}nrj128`, -11.8),
  real('nrj90s', 'NRJ 90s', 'денс от деветдесетте', '#ffe14d', 'cassette', `${PLAY}energy-90shi.aac`, -12.4),
  real('nova', 'Нова', 'електронна музика', '#7fb2ff', 'maze', `${PLAY}novahi.aac`, -12.6),
  real('avto', 'Авторадио', 'музика за път', '#5ec8ff', 'nightline', `${PLAY}avtoradiohi.aac`, -12.5),
  real('veronika', 'Вероника', 'попфолк', '#ff5fa2', 'nightline', `${PLAY}veronikahi.aac`, -11.7),
  real('veselinaretro', 'Веселина Ретро', 'попфолк от едно време', '#e6a6ff', 'tram', 'https://nova-radio.neterra.tv/veselinaretro', -9.8, false),
  real('horizont', 'Хоризонт', 'новини и разговори', '#c8d2dc', 'tram', `${PLAY}testb.aac?dist=RADIOPLAY`, -15.5),
  { id: 'maze', name: 'Мазе 132', blurb: 'твърдо техно', color: '#ff2e88', tracks: ['gain', 'transformer', 'march', 'temples', 'substation', 'control', 'gamia'] },
  { id: 'nightline', name: 'Нощна линия', blurb: 'мелодично техно и хаус', color: '#28e0ff', tracks: ['nectar', 'jellyfish', 'silence', 'deep-care', 'ring-road', 'blue', 'long-way-home'] },
  { id: 'broken', name: 'Счупен ритъм', blurb: 'дръм енд бейс', color: '#7ee081', tracks: ['lift', 'short-circuit', 'first-bus'] },
  { id: 'cassette', name: 'Касета', blurb: 'синтезатори като едно време', color: '#ffc233', tracks: ['pure', 'evolution', 'submarine-pop'] },
  { id: 'tram', name: 'Последен трамвай', blurb: 'тъжни любовни песни', color: '#b79bff', tracks: ['stay', 'rain', 'train'] },
  { id: 'longroad', name: 'Дълъг път', blurb: 'рок и балкански ритми за път', color: '#ff9a2e', tracks: ['third-lane', 'seven-eight', 'truck-coffee'] },
];

/** The stations with something to play. */
export const ON_AIR: StationDef[] = STATIONS.filter((s) => s.live || s.tracks.length > 0);
export const STATION_BY_ID: Record<string, StationDef> = Object.fromEntries(STATIONS.map((s) => [s.id, s]));

export const RADIO = {
  /** What every station is brought to (LUFS): our own music's (`loudness` in `scripts/radio/radio.json`). */
  loudness: -16,
  /** How loud it is against the engine (1: as recorded). */
  level: 0.42,
  /** Quieter while the player talks with someone. */
  talking: 0.4,
  /** Seconds it takes to go when the player steps out, dull through the closed door. */
  leaving: 0.9,
  /** Seconds the station's name stands on the screen. */
  shown: 4.5,
};
