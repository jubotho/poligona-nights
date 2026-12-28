// Flying under a bubble of gum: the held jump lifts, letting go comes down, the bubble bursts at
// a time nobody knows (`BALLOON.bursts`), and whoever falls gets up unhurt; in the shared world
// the server alone knows when, a browser flies its own hero as the server does, and others see it.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M } from '../src/core/math';
import { DECKS } from '../src/data/decks';
import { FOODS } from '../src/data/food';
import { BALLOON } from '../src/data/onFoot';
import { PICKUPS } from '../src/data/world';
import { AIR, floats } from '../src/entities/balloon';
import { canopyOpen } from '../src/entities/parachute';
import { Game } from '../src/Game';
import { has } from '../src/game/Doing';
import { playIntent } from '../src/game/Intents';
import type { Slot } from '../src/game/Slot';
import type { NetClient } from '../src/net/NetClient';
import type { ClientMsg, ServerMsg } from '../src/net/protocol';
import { Seat } from '../src/net/Seat';
import { SharedClient } from '../src/net/SharedClient';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');
const DT = 1 / 60;
const GUM = FOODS.find((d) => d.boost?.lift)!;

function chewing(seed = 5): { g: Game; s: Slot; input: InputManager } {
  const g = new Game(world, new AudioSynth(), seed);
  const input = new InputManager(null);
  const s = g.addSlot({ input, audio: new AudioSynth() });
  s.state = 'playing';
  if (s.player.vehicle) s.vehicleUse.leave(true);
  g.vehicles.length = 0;
  g.npcs.length = 0;
  g.rebuildGrids();
  s.inventory.add(GUM.id);
  s.inventory.add(GUM.id);
  expect(s.eating.eat(GUM.id)).toBe(true);
  return { g, s, input };
}

/** Up with the jump held until the bubble bursts: how long it flew. */
function untilBurst({ g, s, input }: ReturnType<typeof chewing>, each: () => void = () => {}): number {
  input.hold('action');
  playIntent(s, { do: 'jump' });
  let t = 0;
  while (s.player.air !== AIR.burst && t < 70) {
    g.step(DT);
    t += DT;
    each();
  }
  return t;
}

describe('a bubble of gum', () => {
  it('lifts while the jump is held, comes down slowly once let go, and lands on the feet', () => {
    const { g, s, input } = chewing();
    s.eating.active[0]!.bursts = 60;
    const p = s.player;
    input.hold('action');
    playIntent(s, { do: 'jump' });
    for (let i = 0; i < 240; i++) g.step(DT);
    expect(p.z / M).toBeGreaterThan(8);
    expect(floats(p)).toBe(true);
    expect(canopyOpen(p)).toBe(false);
    expect(has(s, 'chute')).toBe(false);
    input.hold('action', false);
    for (let i = 0; i < 60; i++) g.step(DT);
    expect(p.vz).toBeLessThan(0);
    expect(p.vz / M).toBeGreaterThan(-3);
    for (let i = 0; i < 900 && p.airborne; i++) g.step(DT);
    expect(p.z).toBe(0);
    expect(p.air).toBe(AIR.free);
    expect(p.fling).toBeNull();
    // the gum is still there: up again
    expect(p.boost.lift).toBe(GUM.boost!.lift);
  });

  it('a jump only pressed stays a jump, and nobody flies without a gum', () => {
    const { g, s, input } = chewing();
    playIntent(s, { do: 'jump' });
    let top = 0;
    for (let i = 0; i < 200; i++) {
      g.step(DT);
      top = Math.max(top, s.player.z / M);
    }
    expect(top).toBeLessThan(1.3);
    s.eating.reset();
    input.hold('action');
    playIntent(s, { do: 'jump' });
    for (let i = 0; i < 90; i++) {
      g.step(DT);
      expect(s.player.z / M).toBeLessThan(0.7);
    }
  });

  it('bursts between five seconds and a minute, another time for each gum, a strain before it, never over the ceiling', () => {
    const times: number[] = [];
    for (let seed = 1; seed <= 12; seed++) {
      const c = chewing(seed);
      let top = 0,
        strained = 0;
      times.push(
        untilBurst(c, () => {
          top = Math.max(top, c.s.player.z / M);
          if (c.s.player.air === AIR.strain) strained += DT;
        }),
      );
      expect(top).toBeLessThanOrEqual(BALLOON.ceiling + 0.5);
      expect(strained).toBeCloseTo(BALLOON.strain, 1);
      expect(c.s.eating.active).toHaveLength(0);
    }
    for (const t of times) {
      expect(t).toBeGreaterThanOrEqual(BALLOON.bursts.min - 0.1);
      expect(t).toBeLessThanOrEqual(BALLOON.bursts.max + 0.1);
    }
    expect(Math.max(...times) - Math.min(...times)).toBeGreaterThan(20);
  });

  it('lets whoever was up there fall, brakes them, and they tumble and get up unhurt, with no parachute', () => {
    const c = chewing();
    c.s.eating.eat(GUM.id);
    c.s.eating.active[0]!.bursts = 12;
    untilBurst(c);
    const p = c.s.player;
    expect(p.z / M).toBeGreaterThan(25);
    let t = 0,
      last = 0,
      tumbled = false;
    while ((p.airborne || p.fling) && t < 20) {
      last = p.airborne ? p.vz : last;
      c.g.step(DT);
      t += DT;
      tumbled ||= !!p.fling;
      expect(canopyOpen(p)).toBe(false);
    }
    expect(-last / M).toBeLessThan(BALLOON.land + 0.7);
    expect(tumbled).toBe(true);
    expect(t).toBeLessThan(10);
    expect(p.health).toBe(p.maxHealth);
    expect(p.dead).toBe(false);
    expect(p.air).toBe(AIR.free);
  });

  it('counts only the time in the air, and a new gum cannot be chewed up there', () => {
    const { g, s, input } = chewing();
    const gum = s.eating.active[0]!;
    input.hold('action');
    playIntent(s, { do: 'jump' });
    for (let i = 0; i < 120; i++) g.step(DT);
    const left = gum.left;
    expect(gum.flown).toBeGreaterThan(1.9);
    expect(s.eating.eat(GUM.id)).toBe(false);
    for (let i = 0; i < 60; i++) g.step(DT);
    expect(gum.left).toBe(left);
    s.player.place(s.player.x, s.player.y);
    input.hold('action', false);
    const flown = gum.flown;
    for (let i = 0; i < 60; i++) g.step(DT);
    expect(gum.flown).toBe(flown);
    expect(gum.left).toBeCloseTo(left - 1, 1);
  });

  it('pushed out by a third food in the air it is gone as if it burst', () => {
    const { g, s, input } = chewing();
    s.eating.active[0]!.bursts = 60;
    input.hold('action');
    playIntent(s, { do: 'jump' });
    for (let i = 0; i < 240; i++) g.step(DT);
    s.eating.active[0]!.left = 1;
    for (const d of FOODS.filter((o) => o.boost && !o.boost.lift && !o.boost.thaws).slice(0, 2)) {
      s.inventory.add(d.id);
      s.eating.eat(d.id);
    }
    g.step(DT);
    expect(s.player.air).toBe(AIR.burst);
  });
});

describe('from up in the air', () => {
  it('nothing on the street is reached: no snowball is thrown, no pickup taken', () => {
    const { g, s, input } = chewing();
    s.eating.active[0]!.bursts = 60;
    input.hold('action');
    playIntent(s, { do: 'jump' });
    const p = s.player;
    expect(s.arsenal.ready).toBe(true);
    for (let i = 0; i < 180; i++) g.step(DT);
    expect(s.arsenal.ready).toBe(false);
    const pk = { id: g.newId(), def: PICKUPS.find((d) => d.effect.type === 'cash')!, x: p.x, y: p.y, tag: '', active: true, respawnAt: Infinity, expiresAt: Infinity, amount: 50, born: 0, owner: 0 };
    g.pickups = [pk];
    s.interaction.collectPickups();
    expect(pk.active).toBe(true);
    p.place(p.x, p.y);
    s.interaction.collectPickups();
    expect(pk.active).toBe(false);
  });

  it('whoever flew up from a bridge is over it still, and off its side as high as they were', () => {
    const { g, s, input } = chewing();
    s.eating.active[0]!.bursts = 60;
    const p = s.player;
    const deck = world.roads.filter((r) => r.level === 1 && r.pts.length > 1).sort((a, b) => b.length - a.length)[0]!;
    const i = Math.floor((deck.pts.length - 1) / 2);
    const a = deck.pts[i]!,
      b = deck.pts[i + 1]!;
    p.place((a.x + b.x) / 2, (a.y + b.y) / 2);
    p.level = 1;
    p.lx = p.x;
    p.ly = p.y;
    input.hold('action');
    playIntent(s, { do: 'jump' });
    for (let k = 0; k < 300; k++) g.step(DT);
    expect(p.z / M).toBeGreaterThan(8);
    expect(p.level).toBe(1);
    // aside, out over the parapet
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const was = p.z;
    p.x += (-(b.y - a.y) / len) * 60 * M;
    p.y += ((b.x - a.x) / len) * 60 * M;
    g.step(DT);
    expect(p.level).toBe(0);
    expect((p.z - was) / M).toBeGreaterThan(DECKS.clear - 1);
  });
});

describe('a bubble of gum in the shared world', () => {
  it('flies in the browser as on the server, is seen by the others, and its end is told to nobody', () => {
    const g = new Game(world, new AudioSynth(), 21);
    g.shared = true;
    g.resetWorld();
    const seats = ['Ана', 'Иво'].map((name) => {
      const seat = new Seat();
      seat.join(g, name, null, false, new Set());
      const c = new Game(world, new AudioSynth(), 1);
      c.shared = true;
      const input = new InputManager(null);
      const me = c.addSlotAsIs({ input, audio: new AudioSynth(), id: seat.slot!.id });
      me.state = 'playing';
      const handlers: ((m: ServerMsg) => void)[] = [];
      const net = { onMessage: (h: (m: ServerMsg) => void) => handlers.push(h), send: (m: ClientMsg) => seat.receive(g, m) } as unknown as NetClient;
      const client = new SharedClient(c, me, net, () => g.time);
      const told = (): string => {
        const snap = structuredClone(seat.snapshot(g, { cues: [], booms: [], pops: [] })!);
        for (const h of handlers) h(snap);
        return JSON.stringify(snap.me);
      };
      return { c, me, input, client, seat, slot: seat.slot!, told };
    });
    const [ana, ivo] = seats as [(typeof seats)[0], (typeof seats)[0]];
    for (const o of seats) if (o.slot.player.vehicle) o.slot.vehicleUse.leave(true);
    ivo.slot.player.place(ana.slot.player.x + 8 * M, ana.slot.player.y);
    ana.slot.inventory.add(GUM.id);
    ana.slot.eating.eat(GUM.id);
    ana.slot.eating.active[0]!.bursts = 6;
    for (const o of seats) o.told();
    ana.input.hold('action');
    ana.me.controls.intend({ do: 'jump' });
    let high = 0,
      apart = 0,
      burst = false;
    for (let i = 0; i < 60 * 14; i++) {
      for (const o of seats) {
        o.client.step(DT);
        o.client.frame(DT);
        o.seat.beforeStep();
      }
      g.step(DT);
      for (const o of seats) o.seat.afterStep();
      if (i % 3 === 0) {
        const mine = ana.told();
        ivo.told();
        expect(mine).not.toContain('bursts');
      }
      const seen = ivo.c.slots.find((o) => o.id === ana.slot.id)!.player;
      high = Math.max(high, seen.z / M);
      apart = Math.max(apart, Math.abs(ana.me.player.z - ana.slot.player.z) / M);
      burst ||= seen.air === AIR.burst;
      expect(canopyOpen(seen)).toBe(false);
      expect(canopyOpen(ana.me.player)).toBe(false);
    }
    expect(high).toBeGreaterThan(12);
    expect(apart).toBeLessThan(1.5);
    expect(burst).toBe(true);
    expect(ana.me.player.z).toBe(0);
    expect(ana.slot.player.z).toBe(0);
    expect(ana.slot.player.health).toBe(ana.slot.player.maxHealth);
  });
});
