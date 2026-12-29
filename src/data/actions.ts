import type { PhaseId } from './timeOfDay';
import type { AnchorSpec } from '../world/WorldMap';

/**
 * ACTION VOCABULARY — every verb the story can use to change the world, written as
 * `{ do: ... }`. Quest steps (`onStart` / `onDone`) and dialogs (`effects`) speak it
 * today; world events and free conversations (an LLM choosing what a person does)
 * will speak the same one, so a new verb is added once and works everywhere.
 * What each verb does: `ACTIONS` in `src/game/Actions.ts`.
 */
export type Action =
  // ---- the world
  /** `keys`: the player was given its keys, so getting in is not stealing it. */
  | { do: 'spawnVehicle'; tag: string; vehicle: string; at: AnchorSpec; color?: string; keys?: boolean }
  | { do: 'spawnNpc'; tag: string; npc: string; at: AnchorSpec; count?: number; character?: string }
  /** `count`: so many of them, scattered up to `spread` metres round `at` (`COLLECT` gathers them). */
  | { do: 'spawnPickup'; tag: string; pickup: string; at: AnchorSpec; count?: number; spread?: number }
  /** Cars that pull out of side streets and tail the player (they never shoot or stop to fight). */
  | { do: 'chase'; tag: string; vehicle: string; count: number }
  | { do: 'setWanted'; level: number; mode?: 'set' | 'atLeast' | 'atMost'; hold?: number }
  /**
   * The car `tag` (this player's, spawned by the quest) drives itself to `to` and waits there;
   * `pace` 1 is its usual. `wait`: its driver gets in and waits at the wheel till a `drive` without it.
   */
  | { do: 'drive'; tag: string; to: AnchorSpec; pace?: number; wait?: boolean; lineUp?: boolean }
  /**
   * Something done for everyone: `n` points (1 when left out) for the city's goal of the day
   * (`game/CityGoal.ts`), given when the mission of the paper it is a step of is completed.
   */
  | { do: 'chipIn'; n?: number }
  /** The person `tag` runs from the player, as a game, until caught up with (`RUNAWAY` in npcs.ts). `CATCH` sends them off by itself. */
  | { do: 'runAway'; tag: string }
  /** The person `tag` walks by the pavements to `to` and waits there; `pace` 1 is their walk. `SHADOW` sends them off by itself. */
  | { do: 'walk'; tag: string; to: AnchorSpec; pace?: number }
  /** The person `tag` stops where they are and can be talked to (after running, walking or following). */
  | { do: 'stay'; tag: string }
  | { do: 'dismiss'; tag: string }
  | { do: 'follow'; tag: string }
  | { do: 'despawn'; tag: string }
  /**
   * The vehicle `tag` (this player's) catches fire and goes up `seconds` later (a burning car's own
   * fuse without), once it is on the ground; nobody in it is hurt unless they stay in.
   */
  | { do: 'ignite'; tag: string; seconds?: number }
  /** The crane of the truck this player drives takes the car `tag` (theirs, nobody in it) onto its bed. `LIFT_VEHICLE` does it by itself. */
  | { do: 'lift'; tag: string }
  /** The car `tag` is set down behind the truck that carries it. `DELIVER_VEHICLE` does it by itself. */
  | { do: 'setDown'; tag: string }
  /** Straight to a part of the day (`PHASES` in timeOfDay.ts). */
  | { do: 'setTime'; phase: PhaseId }
  // ---- the player
  /** Pays (or, negative, charges) the player. */
  | { do: 'giveCash'; amount: number }
  | { do: 'message'; from: string; text: string }
  /** Marks an anchor on the minimap and the map. */
  | { do: 'intel'; at: AnchorSpec; label: string }
  /** A car that is the player's own from now on, parked at `at`; kept in the save (game/Garage.ts). */
  | { do: 'giveVehicle'; vehicle: string; at: AnchorSpec; color?: string; /** Where it waits, as the notice says it (`на Цариградско шосе`): else "outside". */ where?: string }
  /** Mend the player's car: the one being driven, else the last one driven, else their own. */
  | { do: 'repairVehicle' }
  | { do: 'heal'; amount: number }
  /**
   * The line between phone booths (`game/Line.ts`): `lineDial` starts the jump from the booth the
   * player stands at to their booth `to`; `lineMissions` asks that booth for its missions in place
   * of a jump.
   */
  | { do: 'lineDial'; to: string }
  | { do: 'lineMissions' }
  /**
   * Money from the player's pocket into the safe of their home (`game/Home.ts`), where no fine
   * and no bill reaches it: as much of `amount` as they hold. `safeTake`: back out of the safe.
   */
  | { do: 'safePut'; amount: number }
  | { do: 'safeTake'; amount: number }
  /** The next stay in hospital costs nothing, `times` times. */
  | { do: 'insure'; times: number }
  /**
   * A thing of `ITEMS` (src/data/items.ts) is the player's from now on, kept in the save
   * (`game/Inventory.ts`): a thrower of frost in hand and loaded, something warm on at once and warm for good,
   * `n` more of what is counted (a cup of cocoa). One had already, of which one is all there
   * is to have, is not given again.
   */
  | { do: 'giveItem'; id: string; n?: number }
  // ---- the story
  /** Starts the mission once the conversation closes. */
  | { do: 'startQuest'; quest: string }
  /** Multiplies that mission's payout. */
  | { do: 'bonus'; quest: string; mult: number }
  /** A flag for the current conversation; pair it with `hideIfFlag` on a choice. */
  | { do: 'setFlag'; flag: string; value: string | number | boolean }
  /**
   * Notes something in the quest this player is on: what they chose in a talk, what they did or
   * failed to do. Its steps (`if`, `unless`) and its `endings` read it; it is gone with the quest.
   */
  | { do: 'note'; fact: string }
  /** How a conversation ended, reported in `DIALOG_ENDED` (read by DialogSystem itself). */
  | { do: 'outcome'; value: string };

export type ActionVerb = Action['do'];
export type ActionOf<K extends ActionVerb> = Extract<Action, { do: K }>;
