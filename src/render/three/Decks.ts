import { M } from '../../core/math';
import type { WorldMap } from '../../world/WorldMap';
import type { Ground } from './util';

/** Metres between a deck and the ground under it within which the two meet (a bridge's ends). */
const MEET = 1.2;

/**
 * Who stands on a bridge and who under it. The simulation is flat, so where a bridge
 * crosses a street both lie at the same spot: the view tells them apart by where each
 * came from. A thing (a car, a person) steps onto a deck only where the deck meets the
 * ground (the bridge's ends), and keeps to it, or to the street under it, until it is
 * past the deck; one first seen over a deck is on it if it stands on the bridge's road.
 * A hero keeps one state in a car and out of it (the camera asks for it every frame), so
 * getting out on a bridge leaves them on it.
 * The camera follows what it looks at. Looks only, per frame: the game knows nothing
 * of it.
 */
export class Decks {
  private readonly on = new WeakMap<object, boolean>();

  /** On a deck: the deck where it has been measured, the street elsewhere. */
  readonly deck: Ground = (x, z) => {
    const d = this.deckAt(x, z);
    return d === d ? d : this.street(x, z);
  };

  constructor(
    /** The ground of the street, under any bridge. */
    private readonly street: Ground,
    /** A bridge's deck at a point; NaN where there is none. */
    private readonly deckAt: (x: number, z: number) => number,
  ) {}

  /** The ground `key` stands on at (x, z), scene metres: `deck` or the street. */
  under(key: object, x: number, z: number, world: WorldMap): Ground {
    const d = this.deckAt(x, z);
    if (d !== d) {
      this.on.delete(key);
      return this.street;
    }
    let on = this.on.get(key);
    if (Math.abs(d - this.street(x, z)) < MEET) on = true;
    else on ??= onBridgeRoad(world, x, z);
    this.on.set(key, on);
    return on ? this.deck : this.street;
  }
}

/** Is (x, z) on the carriageway of a bridge (where a bridge's road meets the street's, on the bridge's)? */
function onBridgeRoad(world: WorldMap, x: number, z: number): boolean {
  const hit = world.nearestRoad(x * M, z * M, 30 * M, (r) => r.bridge && r.drivable);
  return !!hit && hit.dist <= hit.road.width / 2;
}
