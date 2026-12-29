import { angleLerp, lerp } from '../core/math';
import type { PickupDef } from '../data/world';

export type EntityKind = 'player' | 'vehicle' | 'npc';

/**
 * Base transform shared by everything that moves. `px/py/pangle` hold the state
 * at the start of the current fixed step so the renderer can interpolate.
 */
export abstract class Entity {
  /**
   * Unique within its game (handed out by `Game.newId`), so a snapshot can name it and
   * two games in one process (the game server) never mix theirs up.
   */
  constructor(readonly id: number) {}
  abstract readonly kind: EntityKind;
  x = 0;
  y = 0;
  angle = 0;
  px = 0;
  py = 0;
  pangle = 0;
  vx = 0;
  vy = 0;
  radius = 0;
  /** False once the entity should be removed from the world. */
  alive = true;
  /** Quest / script handle. */
  tag = '';
  /**
   * The player (`Slot.id`) it is there for: their quest's cars and people, the police and
   * crews their heat brought, their own cars. 0: the world's, everyone's. Asked through
   * `entities/ownership.ts`.
   */
  owner = 0;
  /**
   * The level it is on: 0 the ground, 1 and up the deck of a bridge (`Road.level`). Things
   * of two levels never meet: one is over the other. Kept by the physics (`world/Decks.ts`):
   * a deck is come onto and left at its ends.
   */
  level = 0;
  /**
   * Where it was when its level was last looked at (`Decks.keep`): a deck's end is crossed
   * between there and where it is now, however it was moved (its own motion, or a push).
   */
  lx = 0;
  ly = 0;
  /** The room it is in (data/interiors.ts), '' out in the street. Only things in the same place meet or see each other. */
  indoor = '';

  place(x: number, y: number, angle = this.angle): void {
    this.x = this.px = this.lx = x;
    this.y = this.py = this.ly = y;
    this.angle = this.pangle = angle;
  }
  beginStep(): void {
    this.px = this.x;
    this.py = this.y;
    this.pangle = this.angle;
  }
  /**
   * Where the view draws it: between the last two steps, plus `ox / oy / oa`, what is
   * left to glide away of a correction from the game server (the shared world; 0 else).
   */
  rx(alpha: number): number {
    return lerp(this.px, this.x, alpha) + this.ox;
  }
  ry(alpha: number): number {
    return lerp(this.py, this.y, alpha) + this.oy;
  }
  rangle(alpha: number): number {
    return angleLerp(this.pangle, this.angle, alpha) + this.oa;
  }
  ox = 0;
  oy = 0;
  oa = 0;
}

/** Something lying on the ground that the player can walk over. */
export interface Pickup {
  id: number;
  def: PickupDef;
  x: number;
  y: number;
  tag: string;
  /** The player (`Slot.id`) whose quest put it there, who alone can pick it up; 0: anyone. */
  owner: number;
  active: boolean;
  /** Sim time at which an inactive pickup returns (Infinity = never). */
  respawnAt: number;
  /** Sim time at which a dropped pickup disappears (Infinity = permanent). */
  expiresAt: number;
  /** Overrides the registry amount (cash dropped by NPCs). */
  amount: number;
  born: number;
}

/**
 * A phone booth of the story, placed at its anchor (`BOOTHS` in `src/data/booths.ts`). Whether it
 * rings and whose it is are each player's: `Interaction.rings`, `QuestSystem.owns`.
 */
export interface Booth {
  /** Its `BoothDef.id`. */
  id: string;
  /** The neighbourhood it stands for. */
  name: string;
  x: number;
  y: number;
  angle: number;
  /** Where it stands, as a line says it (the street or the place beside it). */
  label: string;
}

/** Marker revealed by dialog intel. */
export interface IntelMarker {
  x: number;
  y: number;
  label: string;
}
