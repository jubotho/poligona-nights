import { describe, expect, it } from 'vitest';
import type { Finger } from '../src/core/TouchInput';
import { M } from '../src/core/math';
import { TOUCH_BUTTONS, TOUCH_STICK } from '../src/data/phone';
import { TouchControls } from '../src/game/TouchControls';
import type { Slot } from '../src/game/Slot';

/** A phone in a car: gives the commands held at `ms` m/s with a finger on each named button. */
function phone() {
  const held = new Set<string>();
  const fingers = new Map<number, Finger>();
  const car = { def: {}, vx: 0, vy: 0 };
  const slot = {
    camera: { viewW: 844, viewH: 390, jolt: 0 },
    state: 'playing',
    dialog: { active: false },
    player: { dead: false, vehicle: car },
    photo: { open: false },
    driving: car,
    interaction: { prompt: '' },
    ui: {},
    eating: { next: () => null },
    input: {
      touches: { fingers },
      stick: { x: 0, y: 0 },
      turn: { yaw: 0, pitch: 0 },
      keepAwake: () => {},
      releaseHeld: () => held.clear(),
      hold: (a: string) => held.add(a),
      isDown: (a: string) => held.has(a),
      tap: () => {},
    },
  };
  const controls = new TouchControls(slot as unknown as Slot);
  return (ms: number, ...ids: string[]): string[] => {
    car.vx = ms * M;
    fingers.clear();
    ids.forEach((id, i) => fingers.set(i, { x: 0, y: 0, px: 0, py: 0, isNew: false, up: false, owner: `b:${id}` } as Finger));
    // each finger rests in the middle of its button
    for (const [i, id] of ids.entries()) {
      const d = TOUCH_BUTTONS.find((b) => b.id === id)!;
      Object.assign(fingers.get(i)!, { x: 844 - d.x * 390, y: 390 - d.y * 390 });
    }
    controls.frame();
    return [...held].sort();
  };
}

describe('the pedals on a phone', () => {
  it('a car has gas and a drift of the same size, and no brake', () => {
    const car = TOUCH_BUTTONS.filter((b) => b.modes.includes('car'));
    const gas = car.find((b) => b.id === 'gas')!,
      drift = car.find((b) => b.id === 'drift')!;
    expect([drift.w, drift.h, drift.y]).toEqual([gas.w, gas.h, gas.y]);
    expect(car.some((b) => b.id === 'brake')).toBe(false);
    // a plane keeps its brake: it has no drift
    expect(TOUCH_BUTTONS.find((b) => b.id === 'brake')!.modes).toEqual(['plane']);
  });

  it('the drift pulls the handbrake, and backs once the car has all but stopped', () => {
    const press = phone();
    expect(press(15, 'drift')).toEqual(['action']);
    expect(press(2, 'drift')).toEqual(['down']);
    // it goes on backing, however fast
    expect(press(-8, 'drift')).toEqual(['down']);
    // let go and pressed again at speed: the handbrake
    expect(press(-8)).toEqual([]);
    expect(press(-8, 'drift')).toEqual(['action']);
  });

  it('gas and drift together stay a drift, from a standstill too', () => {
    const press = phone();
    expect(press(0, 'gas', 'drift')).toEqual(['action', 'up']);
    expect(press(0, 'drift', 'gas')).toEqual(['action', 'up']);
  });
});

/** A phone held by someone on foot: the fingers on it, what the stick says and what was tapped. */
function onFoot() {
  const fingers = new Map<number, Finger>();
  const taps: string[] = [];
  const stick = { x: 0, y: 0 };
  const slot = {
    camera: { viewW: 844, viewH: 390, jolt: 0 },
    state: 'playing',
    dialog: { active: false },
    player: { dead: false, vehicle: null, z: 0, vz: 0, indoor: '', frost: { frozen: 0, cold: 0 } },
    photo: { open: false },
    driving: null,
    interaction: { prompt: '' },
    ui: {},
    eating: { next: () => null },
    // what the buttons on foot ask about (`has`): nothing of it there
    arsenal: { owned: [], cups: 0 },
    sightHint: { now: () => null },
    wanted: { level: 0 },
    gps: { toPhone: false, side: () => null },
    quests: { active: null },
    g: { shared: false },
    input: {
      touches: { fingers },
      stick,
      turn: { yaw: 0, pitch: 0 },
      keepAwake: () => {},
      releaseHeld: () => {},
      hold: () => {},
      isDown: () => false,
      tap: (a: string) => taps.push(a),
    },
  };
  const controls = new TouchControls(slot as unknown as Slot);
  /** A finger that landed at `from` and is at `to` by the time the frame sees it. */
  const land = (id: number, from: { x: number; y: number }, to = from): Finger => {
    const f = { id, x: to.x, y: to.y, x0: from.x, y0: from.y, px: from.x, py: from.y, isNew: true, up: false, owner: '' } as Finger;
    fingers.set(id, f);
    return f;
  };
  return { controls, land, stick, taps, fingers };
}

describe('a finger that moved on before the frame saw it land', () => {
  // slow frames are long: on a phone drawing 26 a second a thumb has 38 ms to move in
  it('pushes the stick from where it landed', () => {
    const { controls, land, stick } = onFoot();
    const r = TOUCH_STICK.radius * 390;
    const rest = { x: TOUCH_STICK.x * 390, y: 390 - TOUCH_STICK.y * 390 };
    // landed on the resting stick, pushed forward to its edge within the frame
    const f = land(1, rest, { x: rest.x, y: rest.y - r });
    controls.frame();
    expect(f.owner).toBe('stick');
    expect(stick.x).toBeCloseTo(0, 5);
    expect(stick.y).toBeCloseTo(-1, 5);
  });

  it('presses the button it landed on, and none it slid onto', () => {
    const { controls, land, taps, fingers } = onFoot();
    const jump = TOUCH_BUTTONS.find((b) => b.id === 'jump')!;
    const on = { x: 844 - jump.x * 390, y: 390 - jump.y * 390 };
    const off = { x: 844 / 2, y: 390 / 2 };
    expect(land(1, on, off).owner).toBe('');
    controls.frame();
    expect(taps).toEqual([jump.action]);
    // the other way: landed on the open screen (a look), slid onto the button
    fingers.clear();
    const f = land(2, off, on);
    controls.frame();
    expect(f.owner).toBe('look');
    expect(taps).toEqual([jump.action]);
  });
});
