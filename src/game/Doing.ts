import type { Doing, Has, Shown } from '../data/doing';
import { AIR } from '../entities/balloon';
import { airborne } from '../entities/flight';
import { aloft } from '../entities/parachute';
import type { Slot } from './Slot';

/** Colder than this (0..1), a warm cup is worth offering. */
const COLD = 0.15;

/**
 * What this player is doing (`Doing`, `src/data/doing.ts`): what a phone's buttons, a
 * computer's list of keys and the tips are picked by. The view's question: it reads the
 * player and changes nothing.
 */
export function doing(s: Slot): Doing {
  if (s.state !== 'playing' || s.dialog.active || s.player.dead) return 'none';
  if (s.photo.open) return 'photo';
  if (s.mapOpen) return 'map';
  // riding with someone: no wheel, no pedals, only the way out
  return s.driving ? (s.driving.def.plane ? 'plane' : 'car') : s.player.vehicle ? 'ride' : 'foot';
}

/** Whether `what` is there for this player now (`Has`). */
export function has(s: Slot, what: Has): boolean {
  const v = s.driving;
  switch (what) {
    case 'prompt':
      return s.interaction.prompt !== '';
    case 'hose':
      return !!v?.hose;
    case 'radio':
      return !!v?.def.radio;
    case 'siren':
      return !!v?.def.siren;
    case 'bike':
      return !!v?.def.bike;
    case 'airborne':
      return !!v && airborne(v);
    case 'aloft':
      return !s.player.vehicle && aloft(s.player);
    case 'chute':
      return !s.player.vehicle && aloft(s.player) && s.player.air === AIR.free;
    case 'bubble':
      return !s.player.vehicle && s.player.boost.lift > 0 && s.player.indoor === '';
    case 'arms':
      return s.arsenal.owned.length > 1;
    case 'cup':
      return s.arsenal.cups > 0 && (s.player.frost.frozen > 0 || s.player.frost.cold >= COLD);
    case 'food':
      return s.eating.next() !== null;
    case 'sight':
      return s.sightHint.now() !== null;
    case 'wanted':
      return s.wanted.level > 0;
    case 'indoor':
      return s.player.indoor !== '';
    case 'ringing':
      return s.gps.toPhone;
    case 'hailed':
      return !s.quests.active && s.gps.side() !== null;
    case 'alone':
      return !s.g.shared;
    case 'shared':
      return s.g.shared;
  }
}

/** Whether something shows now: while doing `mode`, with all it needs and nothing it is kept from. */
export function shows(s: Slot, mode: Doing, d: Shown): boolean {
  if (d.modes && !d.modes.includes(mode)) return false;
  if (d.needs) for (const n of d.needs) if (!has(s, n)) return false;
  if (d.unless) for (const n of d.unless) if (has(s, n)) return false;
  return true;
}
