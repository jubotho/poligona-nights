// What each vehicle is to missions, stats, physics and the network (data/vehicleProfile.ts).
import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import { emptyStats } from '../src/core/SaveSystem';
import { car } from '../src/data/sofiaCars';
import { heavy } from '../src/data/sofiaTrucks';
import { vehicleProfile } from '../src/data/vehicleProfile';
import { VEHICLES, VEHICLE_BY_ID } from '../src/data/vehicles';
import type { VehicleDef } from '../src/data/vehicles';
import { Vehicle } from '../src/entities/Vehicle';
import type { Slot } from '../src/game/Slot';
import { vehicleClass } from '../src/game/StoryHost';
import { Tally, kindOf } from '../src/game/Tally';
import { vehicleRow } from '../src/net/snapshot';

describe('vehicle profiles', () => {
  it.each([
    ['taxi', 'road', 'car', 'car', 'none'],
    ['octavia', 'road', 'car', 'car', 'none'],
    ['sprinter', 'road', 'van', 'lorry', 'none'],
    ['atego', 'road', 'truck', 'lorry', 'none'],
    ['curtainsider', 'road', 'truck', 'lorry', 'none'],
    ['firetruck', 'road', 'truck', 'lorry', 'hose'],
    ['conecto', 'road', 'truck', 'lorry', 'none'],
    ['mt09', 'bike', 'bike', 'bike', 'none'],
    ['c172', 'flight', 'plane', 'plane', 'flight'],
  ])('%s: moves by %s, a %s to missions, a %s to the stats, its row ends in %s', (id, movement, questClass, statsKind, netTail) => {
    expect(vehicleProfile(VEHICLE_BY_ID[id]!)).toEqual({ movement, questClass, statsKind, netTail });
  });

  it('fits every registered vehicle, its physics and the row really sent', () => {
    const tail = { none: 0, flight: 5, hose: 2 };
    const plain = vehicleRow(new Vehicle(1, VEHICLE_BY_ID.taxi!, '#fff')).length;
    for (const d of VEHICLES) {
      const p = vehicleProfile(d);
      const body = d.style.shape?.kind ?? '';
      const questClass = d.category ?? (d.plane ? 'plane' : d.bike ? 'bike' : body === 'van' ? 'van' : ['truck', 'trailer', 'bus'].includes(body) ? 'truck' : 'car');
      expect(p.movement, d.id).toBe(d.plane ? 'flight' : d.bike ? 'bike' : 'road');
      expect(p.questClass, d.id).toBe(questClass);
      expect(p.statsKind, d.id).toBe(questClass === 'van' || questClass === 'truck' ? 'lorry' : questClass);
      expect(vehicleRow(new Vehicle(1, d, '#fff')).length, d.id).toBe(plain + tail[p.netTail]);
      expect(vehicleClass(d), d.id).toBe(p.questClass);
      expect(kindOf(d), d.id).toBe(p.statsKind);
    }
  });

  it('is made once and cannot be changed', () => {
    const p = vehicleProfile(VEHICLE_BY_ID.taxi!);
    expect(vehicleProfile(VEHICLE_BY_ID.taxi!)).toBe(p);
    expect(Object.isFrozen(p)).toBe(true);
  });

  it('accepts a gameplay category directly in the car and heavy model helpers', () => {
    const sedan = VEHICLE_BY_ID.octavia!.style;
    const truck = VEHICLE_BY_ID.firetruck!.style;
    const model = { id: 'example', name: 'Example', colors: ['#fff'], dims: [5, 2, 2, 3] as [number, number, number, number] };
    const pickup = heavy({ ...model, kind: 'truck', weight: [0, 0], shape: truck.shape!, category: 'car' });
    const courier = car({ ...model, size: 'mid', weight: 0, shape: sedan.shape!, face: sedan.face!, category: 'van' });
    expect(vehicleClass(pickup)).toBe('car');
    expect(kindOf(pickup)).toBe('car');
    expect(vehicleClass(courier)).toBe('van');
    expect(kindOf(courier)).toBe('lorry');
  });

  it('takes a category over the body, and leaves the physics and the row alone', () => {
    const truck = VEHICLE_BY_ID.firetruck!;
    const pickup: VehicleDef = { ...truck, category: 'car' };
    expect(vehicleProfile(pickup)).toEqual({ movement: 'road', questClass: 'car', statsKind: 'car', netTail: 'hose' });
    const plane: VehicleDef = { ...VEHICLE_BY_ID.c172!, category: 'van' };
    expect(vehicleProfile(plane)).toEqual({ movement: 'flight', questClass: 'van', statsKind: 'lorry', netTail: 'flight' });
    // the model it was copied from keeps its own
    expect(vehicleProfile(truck).questClass).toBe('truck');
  });

  it('counts a changed copy by its own category, though it shares an id', () => {
    const truck = VEHICLE_BY_ID.atego!;
    const stats = emptyStats();
    const tally = new Tally({ id: 1, bus: new EventBus(), stats } as unknown as Slot);
    tally.addFor('drive', truck, 2);
    tally.addFor('drive', { ...truck, category: 'car' }, 3);
    expect(stats.n).toMatchObject({ drive: 5, 'drive.kind.lorry': 2, 'drive.kind.car': 3, 'drive.def.atego': 5 });
  });
});
