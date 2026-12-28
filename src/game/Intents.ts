import { M } from '../core/math';
import { hornOf } from '../data/sounds';
import { DAILY_KINDS } from '../data/daily';
import type { DailyKind } from '../data/daily';
import { TEXT } from '../data/text';
import { breakOut } from '../entities/frost';
import type { Slot } from './Slot';

/** A title may change at most once in so many seconds: each change is painted again on every other player's page. */
export const TITLE_EVERY = 1;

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
  | { do: 'halt'; on: boolean }
  /** Go by this achievement's name (one earned; `''`: by none). */
  | { do: 'title'; id: string }
  /** The next station on the radio of the car they drive (`game/CarRadio.ts`). */
  | { do: 'radio' }
  /** The next thrower of frost they have, in hand, or the one named (chosen in the inventory): `game/Arsenal.ts`. */
  | { do: 'arm'; id?: string }
  /** Put this piece of clothing on, or take it off (chosen in the inventory): `game/Wardrobe.ts`. */
  | { do: 'dress'; id: string }
  /** The next colour for this piece of clothing of theirs. */
  | { do: 'recolour'; id: string }
  /** A cup of cocoa: thawed at once (`Arsenal.warm`). */
  | { do: 'warm' }
  /** Eat something they carry (chosen in the inventory), or what helps most now (`game/Eating.ts`). */
  | { do: 'eat'; id?: string }
  /** Play with ice with other players, or not (pause → ЛЕД). */
  | { do: 'icePlay'; on: boolean }
  /** Start that mission of the daily paper, or give up the one being played (`game/DailyPaper.ts`). */
  | { do: 'playDaily'; kind: DailyKind }
  | { do: 'dropDaily' }
  /** Start a round of freeze tag with the players near who play with ice. */
  | { do: 'tag' }
  /** Skip to the next part of the day (`T`, pause → the hour): alone, or where a shared world lets its players (`Game.skipHour`). */
  | { do: 'hour' }
  /** Photo mode's shutter: where its camera stood round the hero (`Sightseeing.snap`). */
  | { do: 'snap'; yaw: number; pitch: number; dist: number };

const finite = (...xs: unknown[]): boolean => xs.every((x) => typeof x === 'number' && Number.isFinite(x));

/** A well-formed intent (they come from the network too). */
export function isIntent(it: unknown): it is Intent {
  const o = it as Record<string, unknown> | null;
  if (!o || typeof o !== 'object') return false;
  switch (o.do) {
    case 'interact':
    case 'jump':
    case 'horn':
    case 'radio':
    case 'advance':
    case 'warm':
    case 'tag':
    case 'hour':
    case 'dropDaily':
      return true;
    case 'arm':
    case 'eat':
      return o.id === undefined || (typeof o.id === 'string' && o.id.length <= 40);
    case 'dress':
    case 'recolour':
      return typeof o.id === 'string' && o.id.length <= 40;
    case 'playDaily':
      return (DAILY_KINDS as readonly unknown[]).includes(o.kind);
    case 'icePlay':
      return typeof o.on === 'boolean';
    case 'choose':
      // how many answers there are only the conversation knows (a shop's shelf has over twenty): it refuses one it has not
      return Number.isInteger(o.i) && (o.i as number) >= 0;
    case 'waypoint':
      return finite(o.x, o.y, o.r) && (o.r as number) >= 0 && (o.r as number) < 2000 * M;
    case 'halt':
      return typeof o.on === 'boolean';
    case 'title':
      return typeof o.id === 'string' && o.id.length <= 80;
    case 'snap':
      return finite(o.yaw, o.pitch, o.dist);
    default:
      return false;
  }
}

/** Play an intent on the player's slot. True when it did something (a choice was taken…). */
export function playIntent(s: Slot, it: Intent): boolean {
  const p = s.player;
  switch (it.do) {
    case 'interact':
      // frozen: every press is a push against the ice (held in freeze tag: only a teammate frees them)
      if (s.g.freezeTag.held(s.id) && p.frost.frozen > 0) return true;
      if (!breakOut(p.frost)) s.interaction.interact();
      return true;
    case 'jump':
      if (s.g.freezeTag.held(s.id) && p.frost.frozen > 0) return true;
      if (!breakOut(p.frost) && !p.vehicle) p.wantJump = true;
      return true;
    case 'horn': {
      // the driver's: one riding along has no horn
      const v = s.driving;
      if (!v) return false;
      // a police car's horn switches its siren on and off
      if (v.def.siren) {
        v.sirenOn = !v.sirenOn;
        return true;
      }
      v.hornTimer = 0.6;
      s.audio.horn(v.x, v.y, 0.6, ...hornOf(v.def.horn, v.id));
      s.g.peds.panic(v.x, v.y, 7 * M);
      return true;
    }
    case 'radio':
      return s.radio.next();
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
    case 'snap':
      return s.sightseeing.snap(it.yaw, it.pitch, it.dist);
    case 'arm':
      return it.id === undefined ? s.arsenal.next() : s.arsenal.hold(it.id);
    case 'dress':
      return s.wardrobe.toggle(it.id);
    case 'recolour':
      return s.wardrobe.recolour(it.id);
    case 'warm':
      return s.arsenal.warm();
    case 'eat':
      return s.eating.bite(it.id);
    case 'icePlay':
      // off in the middle of a round of freeze tag: out of it
      if (s.icePlay === it.on) return false;
      s.icePlay = it.on;
      s.messages.notify(it.on ? TEXT.frost.iceOn : TEXT.frost.iceOff, '#9fdcff');
      return true;
    case 'tag':
      return s.g.freezeTag.start(s);
    case 'hour':
      return s.g.skipHour();
    case 'playDaily':
      return s.daily.start(it.kind);
    case 'dropDaily':
      return s.daily.drop();
    case 'title':
      if (it.id === s.title || (it.id && !s.achievements.has(it.id)) || s.g.time - s.titledAt < TITLE_EVERY) return false;
      s.title = it.id;
      s.titledAt = s.g.time;
      return true;
  }
}
