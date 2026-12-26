import { ON_AIR, RADIO_PIECE, RADIO_TRACKS, STATION_BY_ID } from '../data/radio';
import type { RadioTrack, StationDef } from '../data/radio';
import { hash32 } from './math';

/** What a station plays at a moment: the track, how far into it, and which of its pieces. */
export interface OnAir {
  station: StationDef;
  track: RadioTrack;
  /** The track's place in the programme. */
  index: number;
  /** Seconds into the track. */
  at: number;
  piece: number;
}

/** The length of one piece of a track (its last one is shorter). */
export const pieceLength = (track: RadioTrack, piece: number): number => Math.min(RADIO_PIECE, track.length - piece * RADIO_PIECE);

const programme = (s: StationDef): number => s.tracks.reduce((sum, id) => sum + RADIO_TRACKS[id]!.length, 0);

/**
 * What `station` plays at `time` (the world's clock, `g.time`): it goes on whether anyone
 * listens or not, so two people in one car hear the same, and each station starts its
 * programme from a moment of its own. Null: no such station, nothing to play, or a real
 * one: what that plays only its stream says.
 */
export function onAir(id: string, time: number): OnAir | null {
  const station = STATION_BY_ID[id];
  if (!station?.tracks.length) return null;
  const whole = programme(station);
  const own = ([...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 997) / 997;
  let at = (Math.max(0, time) + own * whole) % whole;
  for (let index = 0; index < station.tracks.length; index++) {
    const track = RADIO_TRACKS[station.tracks[index]!]!;
    if (at < track.length) return { station, track, index, at, piece: Math.min(track.files.length - 1, Math.floor(at / RADIO_PIECE)) };
    at -= track.length;
  }
  // a rounding at the very end: the programme begins again
  return { station, track: RADIO_TRACKS[station.tracks[0]!]!, index: 0, at: 0, piece: 0 };
}

/** The station a car has on when nobody has touched its dial: one of those its kind likes, its own (by its id). '' : it has no radio. */
export function usualStation(likes: readonly string[] | undefined, carId: number): string {
  if (!likes || !ON_AIR.length) return '';
  const heard = likes.filter((id) => ON_AIR.some((s) => s.id === id));
  const list = heard.length ? heard : ON_AIR.map((s) => s.id);
  return list[hash32(carId) % list.length]!;
}

/** The next station round the dial, off ('') after the last. */
export function nextStation(id: string): string {
  const i = ON_AIR.findIndex((s) => s.id === id);
  return ON_AIR[i + 1]?.id ?? '';
}
