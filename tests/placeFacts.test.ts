import { describe, expect, it } from 'vitest';
import { StoreFacts } from '../server/placeFacts';
import type { PlaceRecord } from '../src/world/placeRecord';

describe('the world\'s place facts on the game server', () => {
  it('keeps what it read, and reads again once the import has replaced the store', () => {
    let version = 1,
      reads = 0,
      name = 'Sofia Tech Park';
    const store = {
      get version() {
        return version;
      },
      record: (id: string): PlaceRecord => {
        reads++;
        return { id, name, street: null, houseNumber: null, address: null, closed: null, hours: null, phone: null, photos: [], brand: null, logo: null, cuisine: [] } as unknown as PlaceRecord;
      },
    };
    const facts = new StoreFacts(store as never);
    expect(facts.get('n1')?.name).toBe('Sofia Tech Park');
    facts.get('n1');
    expect(reads).toBe(1);
    version = 2;
    name = 'София Тех Парк';
    expect(facts.get('n1')?.name).toBe('София Тех Парк');
    expect(reads).toBe(2);
  });
});
