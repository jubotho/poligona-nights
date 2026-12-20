// Out of a plane in the air (game/VehicleUse.ts, entities/parachute.ts): the hero falls
// free, then comes down under a canopy and lands unhurt; the plane comes down by itself.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M } from '../src/core/math';
import { PARACHUTE } from '../src/data/onFoot';
import { TEXT } from '../src/data/text';
import { airborne } from '../src/entities/flight';
import { aloft, canopyOpen } from '../src/entities/parachute';
import { Player } from '../src/entities/Player';
import type { Vehicle } from '../src/entities/Vehicle';
import { Game } from '../src/Game';
import type { Slot } from '../src/game/Slot';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const DT = 1 / 60;
const osm = JSON.parse(readFileSync(fileURLToPath(new URL('../data/map/osm.json', import.meta.url)), 'utf8')) as OsmData;
const world = new WorldMap(parseOsm(osm), 'baked');

/** A player flying a plane level, `z` metres up. */
function flying(z: number): { g: Game; me: Slot; jet: Vehicle } {
  const g = new Game(world, new AudioSynth(), 7);
  const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  me.state = 'playing';
  me.vehicleUse.leave(true);
  const jet = g.spawnVehicle('pc12', me.player.x, me.player.y, 0, { tag: 'jet', owner: me.id });
  me.vehicleUse.enter(jet);
  jet.flight!.z = z * M;
  jet.flight!.lever = 0.8;
  jet.vx = 70 * M;
  jet.speed = jet.vx;
  return { g, me, jet };
}

describe('a parachute', () => {
  it('a fall from high up is held to the air: free at first, slow under the canopy, and it ends on the ground', () => {
    const p = new Player(1);
    p.z = 300 * M;
    let fastest = 0,
      atTheEnd = 0,
      t = 0;
    while (p.z > 0 && t < 60) {
      p.update(DT);
      t += DT;
      fastest = Math.max(fastest, -p.vz / M);
      if (p.z > 0 && p.z < 20 * M) atTheEnd = Math.max(atTheEnd, -p.vz / M);
    }
    expect(p.z).toBe(0);
    expect(fastest).toBeGreaterThan(PARACHUTE.sink * 2);
    expect(fastest).toBeLessThanOrEqual(PARACHUTE.fall + 0.5);
    expect(atTheEnd).toBeLessThanOrEqual(PARACHUTE.sink + 0.5);
    expect(t).toBeGreaterThan(8);
    expect(t).toBeLessThan(25);
    expect(p.health).toBe(p.maxHealth);
  });

  it('a jump stays a jump: never under a canopy', () => {
    const p = new Player(1);
    p.wantJump = true;
    let top = 0;
    for (let i = 0; i < 90; i++) {
      p.update(DT);
      top = Math.max(top, p.z / M);
      expect(aloft(p)).toBe(false);
      expect(canopyOpen(p)).toBe(false);
    }
    expect(top).toBeGreaterThan(0.5);
    expect(top).toBeLessThan(0.7);
    expect(p.z).toBe(0);
  });

  it('out of a plane in the air: the pilot falls from where it flew and lands unhurt, the plane is left to itself', () => {
    const { g, me, jet } = flying(220);
    for (let i = 0; i < 30; i++) g.step(DT);
    expect(me.player.vehicle).toBe(jet);
    expect(me.vehicleUse.leave()).toBe(true);
    const p = me.player;
    expect(p.vehicle).toBeNull();
    expect(p.z).toBe(jet.flight!.z);
    expect(aloft(p)).toBe(true);
    expect(jet.driver).toBe('none');
    expect(jet.driverSlot).toBe(0);
    let seen = false,
      t = 0;
    while (p.z > 0 && t < 60) {
      g.step(DT);
      t += DT;
      seen ||= canopyOpen(p);
      // nothing on the street is theirs yet: no car is got into from up there
      if (aloft(p)) me.interaction.interact();
      expect(p.vehicle).toBeNull();
    }
    expect(seen).toBe(true);
    expect(p.z).toBe(0);
    expect(p.dead).toBe(false);
    expect(p.health).toBe(p.maxHealth);
    expect(world.isInsideBuilding(p.x, p.y)).toBe(false);
  });

  it('too low there is no room for the canopy: the pilot stays in', () => {
    const { g, me, jet } = flying(PARACHUTE.jump - 10);
    g.step(DT);
    expect(airborne(jet)).toBe(true);
    expect(me.vehicleUse.leave()).toBe(false);
    expect(me.player.vehicle).toBe(jet);
    expect(me.messages.toasts.some((n) => n.text === TEXT.notice.inAir)).toBe(true);
  });

  it('a plane left burning in the air dives and goes up on the ground; one only left glides on', () => {
    const left = (burning: boolean): { down: number; wreck: boolean } => {
      const { g, me, jet } = flying(220);
      g.step(DT);
      me.vehicleUse.leave();
      if (burning) jet.damage(jet.health + 1, false);
      let t = 0;
      while (airborne(jet) && t < 20) {
        g.step(DT);
        t += DT;
      }
      for (let i = 0; i < 60 * 12 && !jet.wreck; i++) g.step(DT);
      return { down: t, wreck: jet.wreck };
    };
    const burning = left(true);
    expect(burning.down).toBeLessThan(15);
    expect(burning.wreck).toBe(true);
    expect(left(false).down).toBeGreaterThanOrEqual(20);
  });
});
