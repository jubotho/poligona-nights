import { M } from '../core/math';
import { hornOf } from '../data/sounds';
import type { Slot } from './Slot';

/**
 * What a player does at a moment, as opposed to the keys they hold: use what is at
 * hand, jump, sound the horn, answer in a conversation, drop a waypoint, step out of
 * the action (paused, the map). `PlayerControls` turns presses into intents; alone they
 * are played at once on the player's slot (`playIntent`), in the shared world they travel
 * to the game server and are played there on theirs (`src/net/`).
 */
export type Intent =
  | { do: 'interact' }
  | { do: 'jump' }
  | { do: 'horn' }
  | { do: 'choose'; i: number }
  | { do: 'advance' }
  | { do: 'waypoint'; x: number; y: number; r: number }
  | { do: 'halt'; on: boolean };

const finite = (...xs: unknown[]): boolean => xs.every((x) => typeof x === 'number' && Number.isFinite(x));

/** A well-formed intent (they come from the network too). */
export function isIntent(it: unknown): it is Intent {
  const o = it as Record<string, unknown> | null;
  if (!o || typeof o !== 'object') return false;
  switch (o.do) {
    case 'interact':
    case 'jump':
    case 'horn':
    case 'advance':
      return true;
    case 'choose':
      return Number.isInteger(o.i) && (o.i as number) >= 0 && (o.i as number) < 12;
    case 'waypoint':
      return finite(o.x, o.y, o.r) && (o.r as number) >= 0 && (o.r as number) < 2000 * M;
    case 'halt':
      return typeof o.on === 'boolean';
    default:
      return false;
  }
}

/** Play an intent on the player's slot. True when it did something (a choice was taken…). */
export function playIntent(s: Slot, it: Intent): boolean {
  const p = s.player;
  switch (it.do) {
    case 'interact':
      s.interaction.interact();
      return true;
    case 'jump':
      if (!p.vehicle) p.wantJump = true;
      return true;
    case 'horn':
      if (!p.vehicle) return false;
      // a police car's horn switches its siren on and off
      if (p.vehicle.def.siren) {
        p.vehicle.sirenOn = !p.vehicle.sirenOn;
        return true;
      }
      p.vehicle.hornTimer = 0.6;
      s.audio.horn(p.vehicle.x, p.vehicle.y, 0.6, ...hornOf(p.vehicle.def.horn, p.vehicle.id));
      s.g.peds.panic(p.vehicle.x, p.vehicle.y, 7 * M);
      return true;
    case 'choose':
      return s.dialog.choose(it.i);
    case 'advance':
      s.dialog.advance();
      return true;
    case 'waypoint':
      s.gps.toggleWaypoint(it.x, it.y, it.r);
      return true;
    case 'halt':
      // in the shared world only: the world goes on, this player's hero stands still
      if (s.state === 'menu') return false;
      s.state = it.on ? 'paused' : 'playing';
      return true;
  }
}
