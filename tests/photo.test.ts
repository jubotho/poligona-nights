// Photo mode is the view and the commands only: while it is open the player is out of the
// action as on the map (the hero stands, the car brakes), the world goes on round them,
// and the view they had is given back untouched.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M } from '../src/core/math';
import { PHOTO } from '../src/data/photo';
import { TEXT } from '../src/data/text';
import { VEHICLES } from '../src/data/vehicles';
import { Hitches } from '../src/systems/Hitches';
import { Game } from '../src/Game';
import type { Slot } from '../src/game/Slot';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');

/** Two players, so the world never waits for one (as in the shared world). */
function twoPlayers(): { g: Game; me: Slot; other: Slot } {
  const g = new Game(world, new AudioSynth(), 11);
  const join = (): Slot => g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  const me = join(),
    other = join();
  for (const s of g.slots) s.state = 'playing';
  return { g, me, other };
}

function steps(g: Game, n: number): void {
  for (let i = 0; i < n; i++) {
    g.step(1 / 60);
    for (const s of g.slots) s.input.endFrame();
  }
}

describe('photo mode', () => {
  it('opens only in a car that stands nearly still, with a notice otherwise', () => {
    const { g, me } = twoPlayers();
    const v = me.player.vehicle!;
    expect(v).toBeTruthy();
    me.input.hold('up');
    steps(g, 120);
    me.input.hold('up', false);
    expect(Math.abs(v.speed)).toBeGreaterThan((PHOTO.maxSpeed / 3.6) * M);
    expect(me.photo.tryOpen()).toBe(false);
    expect(me.messages.toasts.at(-1)?.text).toBe(TEXT.photo.tooFast);
    me.input.hold('down');
    for (let i = 0; i < 600 && Math.abs(v.speed) > 0.3 * M; i++) steps(g, 1);
    me.input.hold('down', false);
    expect(me.photo.tryOpen()).toBe(true);
    expect(me.halted).toBe(true);
  });

  it('holds the car while open, as the map does, and the world goes on', () => {
    const { g, me, other } = twoPlayers();
    const v = me.player.vehicle!,
      w = other.player.vehicle!;
    expect(me.photo.tryOpen()).toBe(true);
    const at = { x: v.x, y: v.y },
      otherAt = { x: w.x, y: w.y };
    me.input.hold('up');
    other.input.hold('up');
    steps(g, 90);
    expect(Math.hypot(v.x - at.x, v.y - at.y) / M).toBeLessThan(0.2);
    expect(Math.hypot(w.x - otherAt.x, w.y - otherAt.y) / M).toBeGreaterThan(2);
    me.photo.close();
    steps(g, 90);
    expect(Math.hypot(v.x - at.x, v.y - at.y) / M).toBeGreaterThan(2);
  });

  it('stands back far enough for a lorry and its trailer', () => {
    const { g, me } = twoPlayers();
    const tractor = VEHICLES.find((v) => v.tows);
    expect(tractor).toBeTruthy();
    const p = me.player;
    p.vehicle = g.spawnVehicle(tractor!.id, p.x, p.y, p.angle);
    const rig = tractor!.length / 2 + Hitches.reachBehind(tractor!);
    expect(me.photo.limits().start).toBeGreaterThanOrEqual(rig * PHOTO.orbit.car.perLength.start);
    expect(me.photo.limits().min).toBeGreaterThan(rig / 2);
  });

  it('orbits on its own: the view the player had is given back as it was', () => {
    const { me } = twoPlayers();
    const p = me.player;
    const view = me.views.current.id,
      yaw = p.lookYaw,
      pitch = p.lookPitch;
    expect(me.photo.tryOpen()).toBe(true);
    const l = me.photo.limits();
    expect(me.photo.dist).toBe(l.start);
    // a drag turns the camera (as a finger turns the view), a pinch brings it nearer, within limits
    me.input.turn.yaw = 1.2;
    me.input.turn.pitch = -5;
    me.input.zoom = 100;
    me.photo.frame();
    me.input.endFrame();
    expect(me.photo.yaw).toBeCloseTo(yaw + 1.2);
    expect(me.photo.pitch).toBe(PHOTO.orbit.pitchMin);
    expect(me.photo.dist).toBe(l.min);
    // the shutter asks the view for one picture
    me.input.tap('shutter');
    me.photo.frame();
    me.input.endFrame();
    expect(me.photo.takeShot()).toBe(true);
    expect(me.photo.takeShot()).toBe(false);
    // the same key leaves
    me.input.tap('photo');
    me.photo.frame();
    expect(me.photo.open).toBe(false);
    expect(me.views.current.id).toBe(view);
    expect(p.lookYaw).toBe(yaw);
    expect(p.lookPitch).toBe(pitch);
  });
});
