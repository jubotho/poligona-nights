/**
 * WHAT A PLAYER IS DOING, and what is at hand — the words everything that shows a player
 * their controls is picked by: a phone's on-screen buttons (`TOUCH_BUTTONS` in `phone.ts`),
 * a computer's list of keys and the tips (`hints.ts`). Worked out for a player in one
 * place, `game/Doing.ts`: a new word is a name here and its line there.
 */

/** Driving, flying a plane, riding along, on foot, on the map, taking a photo; none: the menus, talking, down. */
export type Doing = 'car' | 'plane' | 'ride' | 'foot' | 'map' | 'photo' | 'none';

/** The ones in which the game is played (the others have help of their own on screen). */
export const PLAYING: readonly Doing[] = ['car', 'plane', 'ride', 'foot'];

/**
 * Something that is there now, or true of the player now:
 * - `prompt`: there is something to do here with the interact key (a car, a phone, a person, a door);
 * - `hose`, `radio`, `siren`: the vehicle they drive has a water cannon, a radio, a siren;
 * - `bike`: they ride a motorbike;
 * - `airborne`: the plane they fly is off the ground;
 * - `aloft`: they are up in the air on foot, `chute`: and it is a parachute they hang under;
 * - `bubble`: they chew a gum, so a held jump lifts them;
 * - `arms`: they own more than one thrower of frost; `cup`: they are cold and carry a cup to drink;
 * - `food`: they carry something to eat that would help now;
 * - `sight`: a monument they have not photographed is near;
 * - `wanted`: the police are after them; `indoor`: they are in a room;
 * - `ringing`: the main arrow leads to a phone that rings for them; `hailed`: the side arrow
 *   leads to someone with a job for them;
 * - `alone`: they play alone (automated runs), `shared`: in the shared world.
 */
export type Has = 'prompt' | 'hose' | 'radio' | 'siren' | 'bike' | 'airborne' | 'aloft' | 'chute' | 'bubble' | 'arms' | 'cup' | 'food' | 'sight' | 'wanted' | 'indoor' | 'ringing' | 'hailed' | 'alone' | 'shared';

/** When a button, a key or a tip shows: while doing one of `modes`, with all of `needs` and none of `unless`. */
export interface Shown {
  modes?: readonly Doing[];
  needs?: readonly Has[];
  unless?: readonly Has[];
}
