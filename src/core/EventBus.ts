import type { Npc } from '../entities/Npc';
import type { Vehicle } from '../entities/Vehicle';

/**
 * Where photo mode's camera stood for a picture (`Sightseeing.camera`): x, y in world px, `up`
 * metres over the ground, looking along `yaw` and `pitch` up from level; `eye`, where what it
 * sees is looked for from (the camera, or the hero when the camera stands in a wall).
 */
export interface PhotoCamera {
  x: number;
  y: number;
  up: number;
  yaw: number;
  pitch: number;
  eye: { x: number; y: number };
}

/** Every event the game emits, with its payload. Add new events here. */
export interface GameEvents {
  VEHICLE_ENTERED: { vehicle: Vehicle; stolen: boolean };
  VEHICLE_STOLEN: { vehicle: Vehicle; hijacked: boolean };
  VEHICLE_EXITED: { vehicle: Vehicle };
  /** `by`: the id of the player whose knock blew it up (0: none). */
  VEHICLE_DESTROYED: { vehicle: Vehicle; byPlayer: boolean; by: number };
  /**
   * A vehicle knocked into something (a wall, a kerb post, another car: `other`), at `speed`
   * metres a second; `rammed`: it drove into the other car (its own speed into the knock was the greater).
   */
  VEHICLE_HIT: { vehicle: Vehicle; speed: number; other?: Vehicle | null; rammed?: boolean };
  NPC_TALKED: { npc: Npc };
  CRIME_COMMITTED: { crime: string; x: number; y: number };
  WANTED_CHANGED: { level: number; previous: number };
  /** The player came to something new (`stats.seen`): a neighbourhood, a street, a sight, an achievement; `district`: where it is. */
  SEEN: { kind: string; id: string; district: string };
  /** A player earned an achievement everyone hears of (`toldToAll`): `slot` is theirs. */
  ACHIEVEMENT_TOLD: { slot: number; name: string; id: string };
  /** The police lost the player: they got away from `level` stars. */
  POLICE_ESCAPED: { level: number };
  /** A car blew up. */
  EXPLOSION: { x: number; y: number; radius: number; byPlayer: boolean; level: number };
  PLAYER_DIED: { cause: string };
  PLAYER_BUSTED: Record<string, never>;
  PLAYER_RESPAWNED: Record<string, never>;
  /** The player went through a door into a room of data/interiors.ts, or back out. */
  ROOM_ENTERED: { room: string };
  ROOM_LEFT: { room: string };
  PICKUP_COLLECTED: { kind: string; id: string; tag: string };
  PAYPHONE_ANSWERED: { phoneId: string };
  /** The player took a picture in photo mode (played where the world is stepped). */
  PHOTO_TAKEN: { camera: PhotoCamera };
  DIALOG_STARTED: { dialog: string };
  DIALOG_ENDED: { dialog: string; outcome: string };
  QUEST_STARTED: { quest: string };
  QUEST_STEP_DONE: { quest: string; step: number };
  /** `ending`: which of the quest's `endings` it came to ('' its plain one). */
  QUEST_COMPLETED: { quest: string; reward: number; ending: string };
  QUEST_FAILED: { quest: string; reason: string };
  CASH_CHANGED: { cash: number; delta: number };
  TIME_OF_DAY_CHANGED: { phase: string };
}

type Handler<T> = (payload: T) => void;

/** Strongly-typed publish/subscribe hub. */
export class EventBus<E extends object = GameEvents> {
  private handlers = new Map<keyof E, Set<Handler<never>>>();

  on<K extends keyof E>(type: K, fn: Handler<E[K]>): () => void {
    let set = this.handlers.get(type);
    if (!set) this.handlers.set(type, (set = new Set()));
    set.add(fn as Handler<never>);
    return () => this.off(type, fn);
  }

  once<K extends keyof E>(type: K, fn: Handler<E[K]>): () => void {
    const off = this.on(type, (p) => {
      off();
      fn(p);
    });
    return off;
  }

  off<K extends keyof E>(type: K, fn: Handler<E[K]>): void {
    this.handlers.get(type)?.delete(fn as Handler<never>);
  }

  emit<K extends keyof E>(type: K, payload: E[K]): void {
    const set = this.handlers.get(type);
    if (!set) return;
    // copy: handlers may subscribe / unsubscribe while we iterate
    for (const fn of [...set]) (fn as Handler<E[K]>)(payload);
  }

  clear(): void {
    this.handlers.clear();
  }
}
