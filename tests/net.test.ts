// The shared world without sockets: a browser's messages go straight into a `Seat`, the
// snapshots straight back. The game server (server/sharedWorld.ts) does the same over /ws.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { M } from '../src/core/math';
import { InputManager } from '../src/core/InputManager';
import { SaveSystem } from '../src/core/SaveSystem';
import type { NetClient } from '../src/net/NetClient';
import type { ClientMsg, ServerMsg } from '../src/net/protocol';
import { SharedClient } from '../src/net/SharedClient';
import { VR } from '../src/net/vehicleRow';
import { NET } from '../src/data/net';
import { TEXT } from '../src/data/text';
import { nextStation } from '../src/core/radioDial';
import { VEHICLE_WORDS, plain } from '../src/data/policeRadio';
import { ON_AIR, STATION_BY_ID } from '../src/data/radio';
import { SHOPS } from '../src/data/shops';
import { playIntent } from '../src/game/Intents';
import type { Intent } from '../src/game/Intents';
import { Game } from '../src/Game';
import type { Snapshot, StepCmd } from '../src/net/protocol';
import { clearDents } from '../src/systems/Dents';
import { blowParts, clearParts } from '../src/systems/CarParts';
import { shopDialogId } from '../src/systems/shopDialog';
import { Pacing } from '../src/net/Pacing';
import { Seat, cleanName, freeName } from '../src/net/Seat';
import { Collector } from '../server/collector';
import { Pace } from '../server/pace';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';
import { SIGHTS } from '../src/data/sightsData';

const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');

function sharedWorld(): Game {
  const g = new Game(world, new AudioSynth(), 9);
  g.shared = true;
  g.resetWorld();
  return g;
}

const step = (held: StepCmd['held']): StepCmd => ({ held, stick: [0, 0], look: [0, 0, 0, 0] });
const news = () => ({ cues: [], booms: [], pops: [] });

/** Run the world for `seconds`, each seat sending `held` every step. */
function run(g: Game, seats: Seat[], seconds: number, held: StepCmd['held'][]): void {
  let seq = 1;
  for (let i = 0; i < seconds * 60; i++) {
    seats.forEach((s, k) => s.receive(g, { t: 'cmd', seq, steps: [step(held[k] ?? [])], intents: [] }));
    seq++;
    for (const s of seats) s.beforeStep();
    g.uiTime += 1 / 60;
    g.step(1 / 60);
    for (const s of seats) s.afterStep();
  }
}

describe('the full collection of the server\'s memory', () => {
  it('is run once nobody has played for a while, never while anyone plays, and not again until someone has', () => {
    const lines: string[] = [];
    let runs = 0;
    const c = new Collector((l) => lines.push(l), () => (runs++, { ms: 480, freedMb: 62 }));
    // an empty world that nobody has played in: nothing to collect
    for (let t = 0; t < 60000; t += 8) c.tick(0, t);
    expect(runs).toBe(0);
    // people play for ten minutes: never
    for (let t = 60000; t < 660000; t += 8) c.tick(t < 300000 ? 3 : 1, t);
    expect(runs).toBe(0);
    // the last one has left, another joins a second later (a page loaded again): not yet
    for (let t = 660000; t < 661000; t += 8) c.tick(0, t);
    for (let t = 661000; t < 670000; t += 8) c.tick(1, t);
    expect(runs).toBe(0);
    // empty for a few seconds: once, and told
    for (let t = 670000; t < 800000; t += 8) c.tick(0, t);
    expect(runs).toBe(1);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('480 ms');
    expect(lines[0]).toContain('62 MB');
    // and again only after the next session
    for (let t = 800000; t < 802000; t += 8) c.tick(2, t);
    for (let t = 802000; t < 900000; t += 8) c.tick(0, t);
    expect(runs).toBe(2);
  });
});

describe('the pace of the shared world', () => {
  const steps = (p: Pace): number => {
    let n = 0;
    while (p.next()) n++;
    return n;
  };

  it('steps 60 times a second, makes up what a stall missed, and lets go only what it cannot catch up', () => {
    const p = new Pace();
    // the timer comes twice a step
    let n = 0;
    for (let i = 0; i < 120; i++) {
      p.add(1 / 120);
      n += steps(p);
      expect(p.settle()).toBe(0);
    }
    expect(Math.abs(n - 60)).toBeLessThanOrEqual(1);
    // held up for a tenth of a second: all six steps at once, none lost
    p.add(0.1);
    expect(steps(p)).toBe(6);
    expect(p.settle()).toBe(0);
    // a tick that ran out of time leaves what is owed for the next one
    p.add(0.2);
    for (let i = 0; i < 4; i++) p.next();
    expect(p.settle()).toBe(0);
    expect(steps(p)).toBe(8);
    // held up for seconds: a quarter of a second is made up, the rest was never owed
    p.add(3);
    expect(steps(p)).toBe(15);
    // a server that cannot keep the pace at all owes more and more: that is let go
    p.add(0.25);
    p.add(0.25);
    expect(p.settle()).toBe(30);
    expect(steps(p)).toBe(0);
  });
});

describe('the shared world', () => {
  it('cleans names and keeps them apart', () => {
    expect(cleanName('  Ива‮\u0000  Петрова  ')).toBe('Ива Петрова');
    expect(cleanName('x'.repeat(40)).length).toBeLessThanOrEqual(18);
    expect(cleanName(42)).toBe('');
    expect(freeName('Иво', new Set(['иво', 'иво 2']))).toBe('Иво 3');
  });

  it('takes two players by name; each drives their own car by the commands they send', () => {
    const g = sharedWorld();
    const a = new Seat(), b = new Seat();
    expect(a.join(g, 'Ана', null, false, new Set())).toBe('joined');
    expect(b.join(g, 'Боби', null, false, new Set(['ана']))).toBe('joined');
    const ca = a.slot!.player.vehicle!, cb = b.slot!.player.vehicle!;
    expect(ca).toBeTruthy();
    expect(cb).toBeTruthy();
    expect(ca).not.toBe(cb);
    expect(Math.hypot(ca.x - cb.x, ca.y - cb.y)).toBeGreaterThan(3 * 14);
    const a0 = { x: ca.x, y: ca.y }, b0 = { x: cb.x, y: cb.y };
    run(g, [a, b], 3, [['up'], []]);
    expect(Math.hypot(ca.x - a0.x, ca.y - a0.y)).toBeGreaterThan(5 * 14);
    expect(Math.hypot(cb.x - b0.x, cb.y - b0.y)).toBeLessThan(1 * 14);
  });

  it('a snapshot tells a player the world around them and only what is theirs', () => {
    const g = sharedWorld();
    const a = new Seat(), b = new Seat();
    a.join(g, 'Ана', null, false, new Set());
    b.join(g, 'Боби', null, false, new Set());
    run(g, [a, b], 1, [['up'], []]);
    const s1 = a.snapshot(g, news())!;
    expect(s1.me.body[0]).toBe(a.slot!.player.id);
    expect(s1.p.map((p) => p[2])).toEqual(['Боби']);
    expect(s1.v.some((v) => v[VR.id] ===a.slot!.player.vehicle!.id)).toBe(true);
    expect(s1.vNew.length).toBeGreaterThan(0);
    expect(s1.ack).toBe(60);
    // the second snapshot describes only what is new; parked cars that did not move are not repeated
    const s2 = a.snapshot(g, news())!;
    expect(s2.vNew.length).toBe(0);
    expect(s2.v.length).toBeLessThan(s1.v.length);
    expect(JSON.stringify(s2).length).toBeLessThan(JSON.stringify(s1).length / 2);
  });

  it('a message of the wrong shape is dropped, never stops the world', () => {
    const g = sharedWorld();
    const a = new Seat();
    const bad = [null, 7, 'x', [], { t: 'cmd', seq: 1, steps: [null, 3, 'x'], intents: [null, [1], [1, { do: 'choose', i: 'x' }]] }];
    for (const m of bad) expect(() => a.receive(g, m as never)).not.toThrow();
    a.join(g, 'Ана', { version: 1, cash: 10, flags: 'x', stats: 'y', completedQuests: [1, 'q1'] } as never, false, new Set());
    for (const m of bad) expect(() => a.receive(g, m as never)).not.toThrow();
    expect(() => run(g, [a], 2, [['up']])).not.toThrow();
    expect(a.slot!.flags).toEqual({});
    expect(a.slot!.stats).toEqual({ n: expect.any(Object), best: expect.any(Object), seen: expect.any(Object) });
  });

  it('every answer on a shop\'s shelf reaches the server: the last thing there is asked for, goodbye closes it', () => {
    const g = sharedWorld();
    const a = new Seat();
    a.join(g, 'Ана', null, false, new Set());
    const me = a.slot!;
    let seq = 1;
    const answer = (i: number): void => {
      a.receive(g, { t: 'cmd', seq, steps: [step([])], intents: [[seq, { do: 'choose', i }]] });
      seq++;
      a.beforeStep();
      g.step(1 / 60);
      a.afterStep();
    };
    for (const shop of SHOPS) {
      me.dialog.start(shopDialogId(shop.id));
      const { choices } = me.dialog;
      // no such answer: nothing happens
      answer(choices.length);
      expect(me.dialog.nodeId, shop.id).toBe('hello');
      // with no money the seller says so of the very last thing too, and the shelf stays
      me.player.cash = 0;
      answer(choices.map((c) => !!c.price).lastIndexOf(true));
      expect(me.dialog.nodeId, shop.id).toMatch(/^poor_/);
      answer(choices.length - 1);
      expect(me.dialog.active, `${shop.id}: goodbye, answer ${choices.length}`).toBe(false);
    }
  });

  it('a page that goes quiet lets go of its keys: the car rolls to a stop', () => {
    const g = sharedWorld();
    const a = new Seat();
    a.join(g, 'Ана', null, false, new Set());
    run(g, [a], 2, [['up']]);
    for (let i = 0; i < 6 * 60; i++) {
      a.beforeStep();
      g.step(1 / 60);
      a.afterStep();
    }
    expect(Math.abs(a.slot!.player.vehicle!.speed)).toBeLessThan(0.5 * 14);
  });

  it('the progress the server keeps gives the player their money and missions', () => {
    const g = sharedWorld();
    const a = new Seat();
    const save = { version: 1, cash: 12345, completedQuests: ['q1'], flags: { x: 1 }, stats: {}, muted: false, garage: [], savedAt: 0 };
    a.join(g, 'Ана', save as never, false, new Set());
    expect(a.slot!.player.cash).toBe(12345);
    expect(a.slot!.quests.completed.has('q1')).toBe(true);
  });

  it('snapshots that come late never draw the others going back in time', () => {
    // a server that stalls and catches up, or a line that hiccups: the snapshots of a moment come all
    // together, late. What is drawn in the past may stand still for that moment; it must not jump back
    const g = sharedWorld();
    const seat = new Seat(), other = new Seat();
    seat.join(g, 'Ана', null, false, new Set());
    other.join(g, 'Боби', null, false, new Set(['ана']));
    // Боби drives off down the boulevard, well away from Ана: drawn in the past on her screen, not moved on ahead
    const far = other.slot!.player.vehicle!;
    const heading = far.angle;
    const own = seat.slot!.player.vehicle!;
    own.place(own.x - Math.cos(heading) * 200 * M, own.y - Math.sin(heading) * 200 * M, heading);
    seat.slot!.player.place(own.x, own.y, heading);
    g.rebuildGrids();

    const c = new Game(world, new AudioSynth(), 1);
    c.shared = true;
    const me = c.addSlotAsIs({ input: new InputManager(null), audio: new AudioSynth(), id: seat.slot!.id });
    me.state = 'playing';
    const handlers: ((m: ServerMsg) => void)[] = [];
    const net = { onMessage: (h: (m: ServerMsg) => void) => handlers.push(h), send: (m: ClientMsg) => seat.receive(g, m) } as unknown as NetClient;
    let clock = 0;
    const client = new SharedClient(c, me, net, () => clock);
    const held: ServerMsg[] = [];
    let seq = 1;
    let last = -Infinity,
      back = 0,
      gone = 0;
    for (let i = 0; i < 6 * 60; i++) {
      clock += 1 / 60;
      client.step(1 / 60);
      client.frame(1 / 60);
      other.receive(g, { t: 'cmd', seq: seq++, steps: [step(['up'])], intents: [] });
      seat.beforeStep();
      other.beforeStep();
      g.uiTime += 1 / 60;
      g.step(1 / 60);
      seat.afterStep();
      other.afterStep();
      if (i % 2 === 1) held.push(seat.snapshot(g, news())!);
      // now and then the line holds everything for a moment (60 ms to a third of a second), then lets it all through at once
      const stalled = (i > 150 && i < 155) || (i > 200 && i < 207) || (i > 250 && i < 262) || (i > 300 && i < 321);
      if (!stalled) for (const snap of held.splice(0)) for (const h of handlers) h(snap);
      const seen = c.vehicles.find((v) => v.id === far.id);
      if (!seen || i < 60) continue;
      const along = seen.x * Math.cos(heading) + seen.y * Math.sin(heading);
      if (last !== -Infinity) {
        back = Math.max(back, last - along);
        gone += Math.max(0, along - last);
      }
      last = along;
    }
    // it did drive, and was drawn driving
    expect(gone).toBeGreaterThan(30 * M);
    expect(back).toBeLessThan(0.2 * M);
  });

  it('a browser knows its player by the server\'s id, and drives its car at once, before the server answers', () => {
    const g = sharedWorld();
    const seat = new Seat();
    seat.join(g, 'Ана', null, false, new Set());
    const c = new Game(world, new AudioSynth(), 1);
    c.shared = true;
    const input = new InputManager(null);
    const me = c.addSlotAsIs({ input, audio: new AudioSynth(), id: seat.slot!.id });
    me.state = 'playing';
    const handlers: ((m: ServerMsg) => void)[] = [];
    const net = { onMessage: (h: (m: ServerMsg) => void) => handlers.push(h), send: (m: ClientMsg) => seat.receive(g, m) } as unknown as NetClient;
    const client = new SharedClient(c, me, net, () => 0);
    const snap = seat.snapshot(g, news());
    for (const h of handlers) h(snap!);
    expect(me.driving).toBe(me.player.vehicle);
    expect(me.driving).not.toBeNull();
    input.hold('up');
    for (let i = 0; i < 30; i++) client.step(1 / 60);
    expect(me.driving!.input.throttle).toBe(1);
    expect(me.driving!.speed).toBeGreaterThan(2 * 14);
  });

  it('one rides in another\'s car: in beside them, only the driver drives, out once it stands', () => {
    const g = sharedWorld();
    const a = new Seat(), b = new Seat();
    a.join(g, 'Ана', null, false, new Set());
    b.join(g, 'Боби', null, false, new Set(['ана']));
    const ana = a.slot!, bobi = b.slot!;
    const car = ana.player.vehicle!;
    // Боби gets out of his car and walks up to Ана's: F asks to ride with her
    bobi.vehicleUse.leave(true);
    const door = car.localToWorld(0, car.halfW + 1 * 14);
    bobi.player.place(door.x, door.y, 0);
    let seq = 1;
    const tick = (heldA: StepCmd['held'], heldB: StepCmd['held'], intentB: Intent | null = null): void => {
      a.receive(g, { t: 'cmd', seq, steps: [step(heldA)], intents: [] });
      b.receive(g, { t: 'cmd', seq, steps: [step(heldB)], intents: intentB ? [[seq, intentB]] : [] });
      seq++;
      a.beforeStep();
      b.beforeStep();
      g.uiTime += 1 / 60;
      g.step(1 / 60);
      a.afterStep();
      b.afterStep();
    };
    tick([], []);
    expect(bobi.interaction.prompt).toBe(TEXT.prompt.ride('Ана'));
    tick([], [], { do: 'interact' });
    expect(bobi.player.vehicle).toBe(car);
    expect(bobi.driving).toBeNull();
    expect(ana.driving).toBe(car);
    // his keys do nothing to her car: no gas, no wheel, no horn
    const still = { x: car.x, y: car.y };
    for (let i = 0; i < 90; i++) tick([], ['up', 'left'], i === 10 ? { do: 'horn' } : null);
    expect(Math.hypot(car.x - still.x, car.y - still.y)).toBeLessThan(0.3 * 14);
    expect(car.hornTimer).toBe(0);
    // she drives: he goes with her, and cannot get out while it moves
    for (let i = 0; i < 150; i++) tick(['up'], []);
    expect(Math.hypot(car.x - still.x, car.y - still.y)).toBeGreaterThan(10 * 14);
    expect(Math.hypot(bobi.player.x - car.x, bobi.player.y - car.y)).toBeLessThan(0.5 * 14);
    tick(['up'], [], { do: 'interact' });
    expect(bobi.player.vehicle).toBe(car);
    // stopped: out beside it, on foot; she still drives
    for (let i = 0; i < 400 && Math.abs(car.speed) > 0.5 * 14; i++) tick(['action'], []);
    tick([], [], { do: 'interact' });
    expect(bobi.player.vehicle).toBeNull();
    expect(ana.driving).toBe(car);
    expect(Math.hypot(bobi.player.x - car.x, bobi.player.y - car.y)).toBeLessThan(4 * 14);
  });

  it('the car radio: its driver turns the dial, everyone in the car and every browser has the same station', () => {
    const g = sharedWorld();
    const a = new Seat(), b = new Seat();
    a.join(g, 'Ана', null, false, new Set());
    b.join(g, 'Боби', null, false, new Set(['ана']));
    const ana = a.slot!, bobi = b.slot!;
    const car = ana.player.vehicle!;
    expect(STATION_BY_ID[car.radio]).toBeTruthy();
    bobi.vehicleUse.leave(true);
    bobi.player.vehicle = car;
    const told = (seat: Seat): string | undefined => (seat.snapshot(g, news()) as Snapshot).vNew.find((r) => r[0] === car.id)?.[7];
    expect(told(b)).toBe(car.radio);
    expect(told(b)).toBeUndefined();
    // one riding along has no hand on the dial
    const was = car.radio;
    expect(playIntent(bobi, { do: 'radio' })).toBe(false);
    expect(car.radio).toBe(was);
    expect(playIntent(ana, { do: 'radio' })).toBe(true);
    expect(car.radio).toBe(nextStation(was));
    expect(told(b)).toBe(car.radio);
    expect(bobi.radio.station?.id).toBe(ana.radio.station?.id);
    // off after the last station; off in the next car too, for her alone, until she turns it on
    while (car.radio) playIntent(ana, { do: 'radio' });
    expect(ana.radio.station).toBeNull();
    const next = g.spawnVehicle(car.def.id, car.x + 300, car.y, 0);
    expect(next.radio).not.toBe('');
    ana.vehicleUse.leave(true);
    ana.vehicleUse.enter(next);
    expect(next.radio).toBe('');
    playIntent(ana, { do: 'radio' });
    expect(next.radio).toBe(ON_AIR[0]!.id);
    expect(ana.flags['radioOff']).toBeUndefined();
  });

  it('the police radio: a browser hears of its own chase from what the server tells it, and nobody else does', () => {
    const g = sharedWorld();
    const hunted = new Seat(), calm = new Seat();
    hunted.join(g, 'Ана', null, false, new Set());
    calm.join(g, 'Боби', null, false, new Set(['ана']));
    const browser = (seat: Seat) => {
      const c = new Game(world, new AudioSynth(), 1);
      c.shared = true;
      const me = c.addSlotAsIs({ input: new InputManager(null), audio: new AudioSynth(), id: seat.slot!.id });
      me.state = 'playing';
      vi.spyOn(me.audio, 'policeCall').mockReturnValue(2);
      vi.spyOn(me.audio, 'policeSpeaking', 'get').mockReturnValue(true);
      const handlers: ((m: ServerMsg) => void)[] = [];
      const net = { onMessage: (h: (m: ServerMsg) => void) => handlers.push(h), send: (m: ClientMsg) => seat.receive(g, m) } as unknown as NetClient;
      new SharedClient(c, me, net, () => g.time);
      const said: string[] = [];
      return { me, said, hear: (): void => {
        const snap = seat.snapshot(g, news());
        if (snap) for (const h of handlers) h(snap);
        me.policeRadio.update(1 / 60);
        const t = me.policeRadio.words?.text;
        if (t && t !== said.at(-1)) said.push(t);
      } };
    };
    const a = browser(hunted), b = browser(calm);
    a.hear();
    b.hear();
    hunted.slot!.reportCrime('police_car_theft', hunted.slot!.player.x, hunted.slot!.player.y);
    for (let i = 0; i < 4 * 60; i++) {
      run(g, [hunted, calm], 1 / 60, [[], []]);
      a.hear();
      b.hear();
    }
    expect(a.me.wanted.level).toBeGreaterThan(0);
    expect(a.said[0]).toContain(plain(VEHICLE_WORDS[hunted.slot!.player.vehicle!.def.id]!));
    expect(b.said).toEqual([]);
  });

  it('a browser riding in another player\'s car shows it where the server has it, driven by its driver', () => {
    const g = sharedWorld();
    const seat = new Seat(), driver = new Seat();
    driver.join(g, 'Ана', null, false, new Set());
    seat.join(g, 'Боби', null, false, new Set(['ана']));
    const car = driver.slot!.player.vehicle!;
    seat.slot!.vehicleUse.leave(true);
    seat.slot!.player.place(car.x, car.y + (car.halfW + 1 * 14), 0);
    seat.slot!.vehicleUse.enter(car);
    expect(seat.slot!.player.vehicle).toBe(car);

    const c = new Game(world, new AudioSynth(), 1);
    c.shared = true;
    const input = new InputManager(null);
    const me = c.addSlotAsIs({ input, audio: new AudioSynth(), id: seat.slot!.id });
    me.state = 'playing';
    const handlers: ((m: ServerMsg) => void)[] = [];
    const net = { onMessage: (h: (m: ServerMsg) => void) => handlers.push(h), send: (m: ClientMsg) => seat.receive(g, m) } as unknown as NetClient;
    let clock = 0;
    const client = new SharedClient(c, me, net, () => clock);
    const deliver = (): void => {
      const snap = seat.snapshot(g, news());
      if (snap) for (const h of handlers) h(snap);
    };
    deliver();
    expect(me.player.vehicle?.id).toBe(car.id);
    expect(me.driving).toBeNull();
    // he holds the gas and the wheel in his browser, she drives straight on hers
    input.hold('up');
    input.hold('right');
    let worst = 0;
    for (let i = 0; i < 4 * 60; i++) {
      clock += 1 / 60;
      client.step(1 / 60);
      client.frame(1 / 60);
      driver.receive(g, { t: 'cmd', seq: i + 2, steps: [step(i < 150 ? ['up'] : [])], intents: [] });
      seat.beforeStep();
      driver.beforeStep();
      g.uiTime += 1 / 60;
      g.step(1 / 60);
      seat.afterStep();
      driver.afterStep();
      if (i % 2 === 1) deliver();
      if (i > 30) worst = Math.max(worst, Math.hypot(me.player.vehicle!.x - car.x, me.player.vehicle!.y - car.y) / 14);
    }
    expect(Math.hypot(car.x - seat.slot!.player.x, car.y - seat.slot!.player.y)).toBeLessThan(0.5 * 14);
    // the browser's picture of the car stays with the server's, a step or two apart at most
    expect(worst).toBeLessThan(3);
    expect(Math.abs(me.player.vehicle!.steerAngle)).toBeLessThan(0.05);
  });

  it('a browser moves its own car ahead of the server and draws the world and the others as told', () => {
    const g = sharedWorld();
    const seat = new Seat(), other = new Seat();
    other.join(g, 'Боби', null, false, new Set());
    seat.join(g, 'Ана', null, false, new Set(['боби']));

    // the browser: its own game, nothing in it but what the server tells
    const c = new Game(world, new AudioSynth(), 1);
    c.shared = true;
    const input = new InputManager(null);
    const me = c.addSlotAsIs({ input, audio: new AudioSynth(), id: seat.slot!.id });
    me.state = 'playing';
    const handlers: ((m: ServerMsg) => void)[] = [];
    const net = { onMessage: (h: (m: ServerMsg) => void) => handlers.push(h), send: (m: ClientMsg) => seat.receive(g, m) } as unknown as NetClient;
    let clock = 0;
    const client = new SharedClient(c, me, net, () => clock);
    // the browser's game holds nothing of its own street, only what the server sends
    expect(c.vehicles.length + c.npcs.length + c.pickups.length).toBe(0);
    const deliver = (): void => {
      const snap = seat.snapshot(g, news());
      if (snap) for (const h of handlers) h(snap);
    };
    deliver();
    expect(client.ready).toBe(true);
    expect(me.player.vehicle?.id).toBe(seat.slot!.player.vehicle!.id);

    const start = { x: seat.slot!.player.vehicle!.x, y: seat.slot!.player.vehicle!.y };
    input.hold('up');
    for (let i = 0; i < 4 * 60; i++) {
      clock += 1 / 60;
      client.step(1 / 60);
      client.frame(1 / 60);
      seat.beforeStep();
      other.beforeStep();
      g.uiTime += 1 / 60;
      g.step(1 / 60);
      seat.afterStep();
      other.afterStep();
      if (i % 2 === 1) deliver();
    }
    const mine = me.player.vehicle!, theirs = seat.slot!.player.vehicle!;
    expect(Math.hypot(theirs.x - start.x, theirs.y - start.y)).toBeGreaterThan(15 * 14);
    // the browser's car is where the server's is (give or take what one step apart makes)
    expect(Math.hypot(mine.x - theirs.x, mine.y - theirs.y)).toBeLessThan(2 * 14);
    expect(c.vehicles.length).toBeGreaterThan(5);
    // the cash the server counts (one snapshot behind), and the counter on screen
    expect(Math.abs(me.player.cash - seat.slot!.player.cash)).toBeLessThan(20);
    expect(Math.abs(me.displayCash - me.player.cash)).toBeLessThan(20);
    const bobi = c.slots.find((s) => s.name === 'Боби');
    expect(bobi).toBeTruthy();
    expect(Math.hypot(bobi!.player.x - other.slot!.player.x, bobi!.player.y - other.slot!.player.y)).toBeLessThan(1 * 14);
  });

  it('a car\'s dents and lost parts reach the browser exactly, once each time they change, and only from the server', () => {
    const g = sharedWorld();
    const seat = new Seat();
    seat.join(g, 'Ана', null, false, new Set());
    const c = new Game(world, new AudioSynth(), 1);
    c.shared = true;
    const me = c.addSlotAsIs({ input: new InputManager(null), audio: new AudioSynth(), id: seat.slot!.id });
    me.state = 'playing';
    const handlers: ((m: ServerMsg) => void)[] = [];
    const net = { onMessage: (h: (m: ServerMsg) => void) => handlers.push(h), send: (m: ClientMsg) => seat.receive(g, m) } as unknown as NetClient;
    new SharedClient(c, me, net, () => 0);
    const deliver = (): Snapshot => {
      const snap = structuredClone(seat.snapshot(g, news())!);
      for (const h of handlers) h(snap);
      return snap;
    };
    const first = deliver();
    expect(first.dents).toBeUndefined();
    const car = seat.slot!.player.vehicle!;
    const mine = me.player.vehicle!;
    expect(mine.id).toBe(car.id);
    // a knock on the server: the next snapshot tells it, the one after says nothing more
    const at = car.localToWorld(car.halfL, 0);
    g.carDamage.dent(car, at.x, at.y, -Math.cos(car.angle), -Math.sin(car.angle), 16);
    g.carDamage.dent(car, at.x, at.y + 14, -Math.cos(car.angle), -Math.sin(car.angle), 9);
    expect(car.dents.length).toBeGreaterThan(0);
    const told = deliver();
    expect(told.dents?.length).toBe(1);
    expect(mine.dents).toEqual(car.dents);
    expect(mine.dentRev).toBe(car.dentRev);
    // the knock on the nose took the bumper too: the same row tells it
    expect(car.parts).toBeGreaterThan(0);
    expect(mine.parts).toBe(car.parts);
    expect(JSON.stringify(told.dents).length).toBeLessThan(80);
    expect(deliver().dents).toBeUndefined();
    // a part that works itself off with no knock is told as well
    blowParts(car);
    expect(deliver().dents?.length).toBe(1);
    expect(mine.parts).toBe(car.parts);
    // repaired: told once more, the browser's car is whole again
    clearDents(car);
    clearParts(car);
    expect(deliver().dents).toEqual([[car.id, car.dentRev, 0]]);
    expect(mine.dents).toEqual([]);
    expect(mine.parts).toBe(0);
    expect(deliver().dents).toBeUndefined();
  });

  it('a browser saves nothing until the server has told what the player has', () => {
    const g = sharedWorld();
    const seat = new Seat();
    const brought = { version: 1, savedAt: 1, cash: 20000, completedQuests: ['intro'], flags: {}, stats: {}, hour: 12, day: 1, muted: false, garage: [] };
    seat.join(g, 'Ана', brought as never, false, new Set());
    const c = new Game(world, new AudioSynth(), 1);
    c.shared = true;
    const me = c.addSlotAsIs({ input: new InputManager(null), audio: new AudioSynth(), id: seat.slot!.id });
    const handlers: ((m: ServerMsg) => void)[] = [];
    const net = { onMessage: (h: (m: ServerMsg) => void) => handlers.push(h), send: () => {} } as unknown as NetClient;
    const client = new SharedClient(c, me, net, () => 0);
    const saved: { cash: number; completedQuests: string[] }[] = [];
    const spy = vi.spyOn(SaveSystem, 'save').mockImplementation((d) => (saved.push(d), true));
    try {
      // the line drops (or the player leaves, pauses, closes the tab) before the first snapshot
      me.session.save();
      expect(saved.length).toBe(0);
      for (const h of handlers) h(seat.snapshot(g, news())!);
      expect(client.ready).toBe(true);
      me.session.save();
      expect(saved.length).toBe(1);
      expect(saved[0]!.cash).toBe(seat.slot!.player.cash);
      expect(saved[0]!.cash).toBeGreaterThanOrEqual(20000);
      expect(saved[0]!.completedQuests).toEqual(['intro']);
    } finally {
      spy.mockRestore();
    }
  });

  it('a part of the day that begins is told once, by the server, never again by the browser', () => {
    const g = sharedWorld();
    const seat = new Seat();
    seat.join(g, 'Ана', null, false, new Set());
    const c = new Game(world, new AudioSynth(), 1);
    c.shared = true;
    const me = c.addSlotAsIs({ input: new InputManager(null), audio: new AudioSynth(), id: seat.slot!.id });
    const handlers: ((m: ServerMsg) => void)[] = [];
    const net = { onMessage: (h: (m: ServerMsg) => void) => handlers.push(h), send: () => {} } as unknown as NetClient;
    new SharedClient(c, me, net, () => 0);
    const tell = () => { for (const h of handlers) h(seat.snapshot(g, news())!); };
    g.clock.set(21.29, true);
    run(g, [seat], 0.1, []);
    tell();
    me.state = 'playing';
    g.clock.set(21.31);
    const sunset = g.clock.phase.name;
    expect(seat.slot!.messages.toasts.map((t) => t.text)).toContain(sunset);
    tell();
    tell();
    expect(me.messages.toasts.filter((t) => t.text === sunset).length).toBe(1);
  });

  it('the hour is everyone\'s: players skip it only where the world lets them, one part of the day for two who press together', () => {
    const g = sharedWorld();
    const a = new Seat(),
      b = new Seat();
    a.join(g, 'Ана', null, false, new Set());
    b.join(g, 'Боби', null, false, new Set());
    let seq = 1;
    /** These players press `T` in the same step; then the world goes on for `after` seconds. */
    const press = (who: Seat[], after = 0): void => {
      for (const s of [a, b]) s.receive(g, { t: 'cmd', seq, steps: [step([])], intents: who.includes(s) ? [[seq, { do: 'hour' }]] : [] });
      seq++;
      for (const s of [a, b]) s.beforeStep();
      g.step(1 / 60);
      for (const s of [a, b]) s.afterStep();
      for (let i = 0; i < after * 60; i++) press([]);
    };
    g.clock.set(13, true);
    // as on poligona.net: nobody skips everyone's hour
    press([a]);
    expect(g.clock.phase.id).toBe('day');
    expect(a.slot!.g.hourIsFree).toBe(false);
    // a site to try things on
    g.freeHour = true;
    press([a, b]);
    expect(g.clock.phase.id).toBe('sunset');
    // at once again: not yet
    press([b]);
    expect(g.clock.phase.id).toBe('sunset');
    press([], NET.hourSkipEvery);
    press([b]);
    expect(g.clock.phase.id).toBe('night');
    // the part of the day that began is told to both
    for (const s of [a, b]) expect(s.slot!.messages.toasts.map((t) => t.text)).toContain(g.clock.phase.name);

    // a browser is told that it may, and asks the server: its own clock waits for the server's
    const c = new Game(world, new AudioSynth(), 1, { payphones: [], rooms: [], sights: { kinds: {}, districts: {}, named: {} }, freeHour: true });
    c.shared = true;
    expect(c.hourIsFree).toBe(true);
    // alone the hour is the player's own, at every press
    const alone = new Game(world, new AudioSynth(), 3);
    const me = alone.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    alone.clock.set(13, true);
    expect(playIntent(me, { do: 'hour' })).toBe(true);
    expect(playIntent(me, { do: 'hour' })).toBe(true);
    expect(alone.clock.phase.id).toBe('night');
  });

  it('a picture of a monument goes to the server, which finds it and tells its card to that player only', () => {
    const g = sharedWorld();
    g.sights.load(SIGHTS, world.roads);
    const [a, b] = [new Seat(), new Seat()];
    a.join(g, 'Ана', null, false, new Set());
    b.join(g, 'Боби', null, false, new Set());
    const s = a.slot!;
    s.vehicleUse.leave(true);
    const m = [...g.sights.byId.values()].find((x) => x.kind === 'monument' && x.name === 'Димитър Списаревски')!;
    // stood 6 m before it on a side with no wall between
    const yaw = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i * Math.PI) / 4).find((y) => !world.raycast(m.x - Math.cos(y) * 10 * M, m.y - Math.sin(y) * 10 * M, m.x, m.y) && !world.isInsideBuilding(m.x - Math.cos(y) * 10 * M, m.y - Math.sin(y) * 10 * M))!;
    s.player.place(m.x - Math.cos(yaw) * 6 * M, m.y - Math.sin(yaw) * 6 * M, yaw);
    run(g, [a, b], 0.5, []);
    a.snapshot(g, news());
    b.snapshot(g, news());
    // the next step of the 30 run sent, with the shutter in it
    a.receive(g, { t: 'cmd', seq: 31, steps: [step([])], intents: [[31, { do: 'snap', yaw, pitch: -0.2, dist: 3.4 }]] });
    b.receive(g, { t: 'cmd', seq: 31, steps: [step([])], intents: [] });
    for (const x of [a, b]) x.beforeStep();
    g.step(1 / 60);
    for (const x of [a, b]) x.afterStep();
    expect(s.stats.seen.monument).toEqual([m.id]);
    const told = a.snapshot(g, news())!;
    expect(told.me.node?.card?.title).toBe('Димитър Списаревски');
    expect(told.me.node?.text).toMatch(/летец/);
    expect(b.snapshot(g, news())!.me.node).toBeUndefined();
    expect(b.slot!.stats.seen.monument ?? []).toEqual([]);
    // what a player is told names their device's controls: the server knows a phone from its join
    expect(s.input.touch).toBe(false);
    const c = new Seat();
    c.join(g, 'Вики', null, true, new Set());
    expect(c.slot!.input.touch).toBe(true);
  });

  it('a car bought is told with the money it cost, in the same snapshot', () => {
    const g = sharedWorld();
    const seat = new Seat();
    seat.join(g, 'Ана', null, false, new Set());
    const s = seat.slot!;
    expect(seat.snapshot(g, news())!.me.garage).toEqual([]);
    expect(seat.snapshot(g, news())!.me.garage).toBeUndefined();
    // bought between two snapshots, far from the one in sixty that tells where the cars stand
    const cash = s.player.cash;
    s.player.cash -= 100;
    const car = s.garage.give(s.player.vehicle!.def.id, { x: s.player.x + 6 * 14, y: s.player.y, angle: 0 });
    const next = seat.snapshot(g, news())!;
    expect(next.me.life[5]).toBe(cash - 100);
    expect(next.me.garage?.map((c) => c.vehicle)).toEqual([car.def.id]);
    // and one that burns out is gone from what the browser saves at once too
    car.wreck = true;
    expect(seat.snapshot(g, news())!.me.garage).toEqual([]);
  });

  it('on a slow line a knock happens in the browser when the cars touch, to both cars, and agrees with the server', () => {
    const g = sharedWorld();
    const seat = new Seat(), other = new Seat();
    seat.join(g, 'Ана', null, false, new Set());
    other.join(g, 'Боби', null, false, new Set(['ана']));
    // Боби's car stands 16 m ahead of Ана's, a little across the road
    const ca = seat.slot!.player.vehicle!, cb = other.slot!.player.vehicle!;
    cb.place(ca.x + Math.cos(ca.angle) * 16 * 14, ca.y + Math.sin(ca.angle) * 16 * 14, ca.angle + 0.5);
    g.rebuildGrids();

    // Ана's browser, 100 ms away from the server each way
    const LAG = 6;
    const c = new Game(world, new AudioSynth(), 1);
    c.shared = true;
    const input = new InputManager(null);
    const me = c.addSlotAsIs({ input, audio: new AudioSynth(), id: seat.slot!.id });
    me.state = 'playing';
    const handlers: ((m: ServerMsg) => void)[] = [];
    const up: { at: number; m: ClientMsg }[] = [];
    const down: { at: number; m: ServerMsg }[] = [];
    let t = 0;
    const net = { onMessage: (h: (m: ServerMsg) => void) => handlers.push(h), send: (m: ClientMsg) => up.push({ at: t + LAG, m: structuredClone(m) }) } as unknown as NetClient;
    const client = new SharedClient(c, me, net, () => t / 60);
    const serve = (): void => {
      while (up.length && up[0]!.at <= t) seat.receive(g, up.shift()!.m);
      seat.beforeStep();
      other.beforeStep();
      g.uiTime += 1 / 60;
      g.step(1 / 60);
      seat.afterStep();
      other.afterStep();
      if (t % 2 === 1) {
        const snap = seat.snapshot(g, news());
        if (snap) down.push({ at: t + LAG, m: structuredClone(snap) });
      }
      while (down.length && down[0]!.at <= t) {
        const m = down.shift()!.m;
        for (const h of handlers) h(m);
      }
    };
    for (; !client.ready && t < 60; t++) serve();
    expect(client.ready).toBe(true);

    type Box = { x: number; y: number; angle: number; halfL: number; halfW: number };
    const depth = (a: Box, b: Box, grow = 0): number => {
      const m = { nx: 0, ny: 0, depth: 0 };
      const big = (o: Box): Box => ({ x: o.x, y: o.y, angle: o.angle, halfL: o.halfL + grow, halfW: o.halfW + grow });
      return (c.physics as unknown as { obbOverlap(a: Box, b: Box, m: unknown): boolean }).obbOverlap(big(a), big(b), m) ? m.depth : 0;
    };
    input.hold('up');
    let touched = -1, pushed = -1, deepest = 0;
    let stood: { x: number; y: number } | null = null;
    for (let i = 0; i < 4 * 60; i++, t++) {
      client.step(1 / 60);
      client.frame(1 / 60);
      serve();
      const mine = me.player.vehicle!, bobi = c.vehicles.find((v) => v.id === cb.id)!;
      stood ??= { x: bobi.x, y: bobi.y };
      deepest = Math.max(deepest, depth(mine, bobi));
      // touching: within a few centimetres (the physics parts them within the step)
      if (touched < 0 && depth(mine, bobi, 0.05 * 14) > 0) touched = i;
      if (pushed < 0 && Math.hypot(bobi.x - stood.x, bobi.y - stood.y) > 0.2 * 14) pushed = i;
      if (i === 2 * 60) input.hold('up', false);
    }
    expect(touched).toBeGreaterThan(0);
    // the other car moves in this browser as it is touched, not a round trip later
    expect(pushed).toBeGreaterThanOrEqual(touched);
    expect(pushed - touched).toBeLessThanOrEqual(2);
    // and the two never sink into each other more than a step's drive
    expect(deepest).toBeLessThan(0.6 * 14);
    // the browser and the server end up agreeing, on the dents too (only the server makes them)
    for (const id of [ca.id, cb.id]) {
      const s = g.vehicles.find((v) => v.id === id)!, b = c.vehicles.find((v) => v.id === id)!;
      expect(Math.hypot(s.x - b.x - b.ox, s.y - b.y - b.oy)).toBeLessThan(1 * 14);
      expect(b.dents).toEqual(s.dents);
    }
  });

  it('a step of commands that comes late is not played late: the steps after it stay where they are', () => {
    const g = sharedWorld();
    const a = new Seat();
    a.join(g, 'Ана', null, false, new Set());
    let seq = 1;
    /** `n` steps of commands at once, a horn pressed before each of the steps in `horns`. */
    const send = (n: number, held: StepCmd['held'] = ['up'], horns: number[] = []): void => {
      const intents = horns.map((i): [number, { do: 'horn' }] => [seq + i, { do: 'horn' }]);
      a.receive(g, { t: 'cmd', seq, steps: Array.from({ length: n }, () => step(held)), intents });
      seq += n;
    };
    let steps = 0;
    const hornAt: number[] = [];
    const tick = (): void => {
      a.beforeStep();
      g.step(1 / 60);
      a.afterStep();
      steps++;
      const played = a.sound.take().filter((c) => c[0] === 'horn').length;
      expect(played).toBeLessThanOrEqual(1);
      if (played) hornAt.push(steps);
    };
    // a steady line: one comes, one is played, none waits
    for (let i = 0; i < 60; i++) {
      send(1);
      tick();
    }
    expect(a.waiting).toBe(0);
    expect(a.snapshot(g, news())!.ack).toBe(60);
    a.takeStats();
    // the line stalls for 6 steps: the world goes on with the keys it has
    for (let i = 0; i < 6; i++) tick();
    expect(a.snapshot(g, news())!.ack).toBe(66);
    // then all six come at once, with a horn pressed twice in them, three steps apart
    send(6, ['up'], [1, 4]);
    // they are not played after their time: nothing waits, and the next step is the player's next
    expect(a.waiting).toBe(0);
    hornAt.length = 0;
    for (let i = 0; i < 60; i++) {
      send(1);
      tick();
      expect(a.waiting).toBe(0);
    }
    expect(a.snapshot(g, news())!.ack).toBe(126);
    const st = a.takeStats();
    expect(st).toMatchObject({ starved: 6, late: 6, changed: 0, played: 60, dropped: 0, retied: 0 });
    // what the player did in the late steps is done, in order and as far apart as they did it
    expect(hornAt).toHaveLength(2);
    expect(hornAt[1]! - hornAt[0]!).toBe(3);
    expect(a.slot!.player.vehicle!.speed).toBeGreaterThan(5 * 14);
  });

  it('the keys of a step that came late still count: the player braked while the line stalled', () => {
    const g = sharedWorld();
    const a = new Seat();
    a.join(g, 'Ана', null, false, new Set());
    run(g, [a], 3, [['up']]);
    const car = a.slot!.player.vehicle!;
    const fast = car.speed;
    expect(fast).toBeGreaterThan(5 * 14);
    const tick = (): void => {
      a.beforeStep();
      g.step(1 / 60);
      a.afterStep();
    };
    // five steps with nothing from the player, who meanwhile let go and braked
    for (let i = 0; i < 5; i++) tick();
    a.receive(g, { t: 'cmd', seq: 181, steps: Array.from({ length: 5 }, () => step(['action'])), intents: [] });
    expect(a.takeStats()).toMatchObject({ late: 5, changed: 1 });
    // no more comes for a few steps: the server holds what the newest of them held
    for (let i = 0; i < 10; i++) tick();
    expect(car.speed).toBeLessThan(fast);
  });

  it('a browser that runs ahead has every step played in order, and is told how far ahead it is', () => {
    const g = sharedWorld();
    const a = new Seat();
    a.join(g, 'Ана', null, false, new Set());
    a.slot!.vehicleUse.leave(true);
    const p = a.slot!.player;
    let seq = 1;
    const send = (n = 1): void => {
      const intents = Array.from({ length: n }, (_, i) => seq + i).filter((q) => q === 7 || q === 37).map((q): [number, { do: 'jump' }] => [q, { do: 'jump' }]);
      a.receive(g, { t: 'cmd', seq, steps: Array.from({ length: n }, () => step([])), intents });
      seq += n;
    };
    const tick = (): void => {
      a.beforeStep();
      g.step(1 / 60);
      a.afterStep();
    };
    for (let i = 0; i < 12; i++) {
      send();
      tick();
    }
    expect(p.airborne).toBe(true);
    // six steps more than the world has stepped (the server was held up): they wait their turn
    send(6);
    a.snapshot(g, news());
    for (let i = 0; i < 18; i++) {
      send();
      tick();
    }
    expect(a.waiting).toBe(6);
    const snap = a.snapshot(g, news())!;
    expect(snap.ack).toBe(30);
    // the next step had come, and six more: for the browser to slow down by (`Pacing`)
    expect(snap.lead).toBe(7);
    // the second jump has been sent and is still to come, at its own step: not while in the air from the first
    for (let i = 0; i < 6; i++) {
      send();
      tick();
    }
    expect(p.airborne).toBe(false);
    for (let i = 0; i < 7; i++) {
      send();
      tick();
    }
    expect(p.z / M).toBeGreaterThan(0.3);
    // far more than may wait: the oldest are dropped and the steps go on from there
    send(30);
    expect(a.waiting).toBe(NET.commandQueue);
    tick();
    expect(a.takeStats().dropped).toBe(12);
    expect(a.snapshot(g, news())!.ack).toBe(seq - NET.commandQueue);
  });

  it('a page that fell far behind the world is tied to it anew; one a little behind is told so', () => {
    const g = sharedWorld();
    const a = new Seat();
    a.join(g, 'Ана', null, false, new Set());
    let seq = 1;
    const send = (): void => {
      a.receive(g, { t: 'cmd', seq: seq++, steps: [step(['up'])], intents: [] });
    };
    const tick = (): void => {
      a.beforeStep();
      g.step(1 / 60);
      a.afterStep();
    };
    for (let i = 0; i < 30; i++) {
      send();
      tick();
    }
    // the page loses three steps (a long frame) and goes on from where it was: three behind
    for (let i = 0; i < 3; i++) tick();
    a.snapshot(g, news());
    a.takeStats();
    for (let i = 0; i < 30; i++) {
      send();
      tick();
    }
    let snap = a.snapshot(g, news())!;
    expect(snap.ack).toBe(63);
    expect(snap.lead).toBe(-2);
    expect(a.takeStats()).toMatchObject({ late: 30, changed: 0, retied: 0, played: 0 });
    // it loses ten more: further behind than it may be, so its next step is the world's next
    for (let i = 0; i < 10; i++) tick();
    for (let i = 0; i < 30; i++) {
      send();
      tick();
    }
    a.snapshot(g, news());
    send();
    tick();
    snap = a.snapshot(g, news())!;
    expect(snap.ack).toBe(seq - 1);
    expect(snap.lead).toBe(1);
    expect(a.takeStats()).toMatchObject({ retied: 1, played: 28 });
    expect(a.slot!.player.vehicle!.speed).toBeGreaterThan(3 * 14);
  });

  it('a slow page that sends its steps in bunches has every one played', () => {
    const g = sharedWorld();
    const a = new Seat();
    a.join(g, 'Ана', null, false, new Set());
    let seq = 1;
    let first = 0;
    // twenty frames a second: three steps at a time, every third step
    for (let i = 0; i < 4 * 60; i++) {
      if (i % 3 === 0) {
        a.receive(g, { t: 'cmd', seq, steps: [step(['up']), step(['up']), step(['up'])], intents: [] });
        seq += 3;
      }
      a.beforeStep();
      if (i === 0) first = (a.snapshot(g, news())!.ack);
      g.step(1 / 60);
      a.afterStep();
    }
    expect(a.snapshot(g, news())!.ack - first).toBe(4 * 60 - 1);
    expect(a.takeStats()).toMatchObject({ played: 4 * 60, starved: 0, late: 0 });
  });
});

describe('the pace of a browser in the shared world', () => {
  /**
   * A browser and the server over a line, a millisecond at a time: the browser's frames
   * (its accumulator, as `main.ts` keeps it, with the pace `Pacing` says), its steps of
   * commands on their way up, the server's steps, the snapshots' word on the way down.
   */
  function play(o: {
    seconds: number;
    /** Frames a second, how much a frame's time varies (ms), and how the browser's clock runs against the server's. */
    fps?: number;
    frameJitter?: number;
    clock?: number;
    /** The line each way (ms) and how uneven it is: now and then a message is held up by up to `spike` ms. */
    delay?: number;
    jitter?: number;
    spike?: number;
    /** The page freezes for `freeze` ms at second `freezeAt`. */
    freezeAt?: number;
    freeze?: number;
    /** The line up holds everything for `hold` ms at second `holdAt`, then lets it all through at once. */
    holdAt?: number;
    hold?: number;
    paced?: boolean;
  }): { seat: Seat; after: (from: number) => { starved: number; late: number; dropped: number; retied: number; steps: number; most: number }; owes: () => number } {
    const { seconds, fps = 60, frameJitter = 2, clock = 1, delay = 30, jitter = 8, spike = 0, freezeAt = -1, freeze = 0, holdAt = -1, hold = 0, paced = true } = o;
    const g = sharedWorld();
    const seat = new Seat();
    seat.join(g, 'Ана', null, false, new Set());
    let seed = 12345;
    const rand = (): number => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const lineDelay = (): number => delay + rand() * jitter + (spike && rand() < 0.02 ? rand() * spike : 0);
    const pacing = new Pacing();
    const up: { at: number; msg: { t: 'cmd'; seq: number; steps: StepCmd[]; intents: [] } }[] = [];
    const down: { at: number; ack: number; lead: number | undefined }[] = [];
    let upLast = 0,
      downLast = 0;
    let seq = 1,
      acc = 0,
      lastFrame = 0,
      nextFrame = 0,
      nextStep = 5,
      steps = 0;
    const STEP_MS = 1000 / 60;
    const marks: { t: number; starved: number; late: number; dropped: number; retied: number; steps: number; most: number }[] = [];
    const total = { starved: 0, late: 0, dropped: 0, retied: 0, steps: 0, most: -Infinity };
    for (let t = 0; t < seconds * 1000; t++) {
      while (up.length && up[0]!.at <= t) seat.receive(g, up.shift()!.msg);
      if (t >= nextStep) {
        nextStep += STEP_MS;
        seat.beforeStep();
        seat.afterStep();
        if (++steps % 2 === 0) {
          const snap = seat.snapshot(g, news())!;
          downLast = Math.max(downLast, t + lineDelay());
          down.push({ at: downLast, ack: snap.ack, lead: snap.lead });
        }
      }
      while (down.length && down[0]!.at <= t) {
        const d = down.shift()!;
        if (paced && d.lead !== undefined) pacing.heard(d.lead, t / 1000, Math.max(0, seq - 1 - d.ack) / 60);
        else if (paced) pacing.reset();
      }
      if (t >= nextFrame) {
        const frozen = freezeAt >= 0 && t >= freezeAt * 1000 && t < freezeAt * 1000 + freeze;
        nextFrame = frozen ? freezeAt * 1000 + freeze : t + 1000 / fps + (rand() - 0.5) * frameJitter;
        if (!frozen) {
          const real = Math.min(0.25, ((t - lastFrame) / 1000) * clock);
          lastFrame = t;
          acc += paced ? pacing.advance(real, t / 1000) : real;
          const cmds: StepCmd[] = [];
          while (acc >= 1 / 60 && cmds.length < 5) {
            cmds.push(step(['up']));
            acc -= 1 / 60;
          }
          if (cmds.length === 5) acc = Math.min(acc, 1 / 60);
          if (cmds.length) {
            upLast = Math.max(upLast, t + lineDelay());
            if (holdAt >= 0 && t >= holdAt * 1000 && t < holdAt * 1000 + hold) upLast = Math.max(upLast, holdAt * 1000 + hold);
            up.push({ at: upLast, msg: { t: 'cmd', seq, steps: cmds, intents: [] } });
            seq += cmds.length;
          }
        }
      }
      if (t % 1000 === 999) {
        const st = seat.takeStats();
        total.starved += st.starved;
        total.late += st.late;
        total.dropped += st.dropped;
        total.retied += st.retied;
        total.steps += st.starved + st.played;
        marks.push({ t: (t + 1) / 1000, ...total, most: st.most });
      }
    }
    const after = (from: number): { starved: number; late: number; dropped: number; retied: number; steps: number; most: number } => {
      const a = marks.find((m) => m.t >= from)!;
      const b = marks[marks.length - 1]!;
      return {
        starved: b.starved - a.starved, late: b.late - a.late, dropped: b.dropped - a.dropped, retied: b.retied - a.retied, steps: b.steps - a.steps,
        most: Math.max(...marks.filter((m) => m.t > from).map((m) => m.most)),
      };
    };
    return { seat, after, owes: () => pacing.owes };
  }

  it('on an uneven line nearly every step of commands is there in time, and none waits long', () => {
    const r = play({ seconds: 40, delay: 30, jitter: 10, spike: 40 }).after(5);
    expect(r.dropped + r.retied).toBe(0);
    // held-up messages aside (2 in a hundred, and the server only goes on with the same keys)
    expect(r.starved / r.steps).toBeLessThan(0.03);
    // and the browser does not buy that by running far ahead: input the world feels late
    expect(r.most).toBeLessThanOrEqual(5);
  });

  it('a browser whose clock runs slow keeps up; without its pacing it falls behind for good', () => {
    const slow = { seconds: 60, clock: 0.998, delay: 20, jitter: 4 };
    const kept = play(slow).after(5);
    expect(kept.retied + kept.dropped).toBe(0);
    expect(kept.starved / kept.steps).toBeLessThan(0.12);
    const left = play({ ...slow, paced: false }).after(5);
    expect(left.starved / left.steps).toBeGreaterThan(0.5);
  });

  it('a page that froze for a moment is back in step within three seconds, with no step dropped', () => {
    // a frame of 150 ms: five steps are made up, four are lost (`MAX_STEPS`), so the page is four behind
    const run = play({ seconds: 30, delay: 25, jitter: 5, freezeAt: 10, freeze: 150 });
    const before = run.after(5);
    const since = run.after(13);
    expect(since.dropped + since.retied).toBe(0);
    expect(since.late).toBe(0);
    expect(since.starved / since.steps).toBeLessThan(0.01);
    expect(before.retied).toBe(0);
    expect(run.owes()).toBe(0);
  });

  it('a line that holds everything for a fifth of a second costs no step dropped and no input delay after', () => {
    // twelve steps of commands come at once, all after their steps: the world went on with the keys it had
    const run = play({ seconds: 30, delay: 25, jitter: 5, holdAt: 10, hold: 200 });
    const all = run.after(5);
    expect(all.dropped + all.retied).toBe(0);
    expect(all.late).toBeLessThan(40);
    const since = run.after(14);
    expect(since.late).toBe(0);
    expect(since.most).toBeLessThanOrEqual(3);
  });

  it('a slow phone at fifteen uneven frames a second still keeps up with the world', () => {
    const r = play({ seconds: 40, fps: 15, frameJitter: 30, delay: 50, jitter: 15 }).after(6);
    expect(r.dropped + r.retied).toBe(0);
    expect(r.starved / r.steps).toBeLessThan(0.05);
  });

  it('a phone at thirty frames a second, on a mobile line, plays as evenly', () => {
    const r = play({ seconds: 40, fps: 30, frameJitter: 6, delay: 60, jitter: 25, spike: 80 }).after(6);
    expect(r.dropped + r.retied).toBe(0);
    expect(r.starved / r.steps).toBeLessThan(0.04);
    expect(r.most).toBeLessThanOrEqual(8);
  });
});

