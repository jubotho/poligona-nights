// What a player is seen wearing (`game/Wardrobe.ts`): what they have, one thing at each
// place of the body, less what they took off; kept in the save's flags, told to the others.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CLOTHES, GARMENT_BY_ID, wearOf, wearWord } from '../src/data/clothes';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { parseSave } from '../src/core/SaveSystem';
import { runAction } from '../src/game/Actions';
import { isIntent, playIntent } from '../src/game/Intents';
import { Inventory } from '../src/game/Inventory';
import { COLOUR_CHOICE, ITEM_CHOICE } from '../src/game/PausePage';
import { COLOURS, TAKEN_OFF, Wardrobe } from '../src/game/Wardrobe';
import { Game } from '../src/Game';
import type { NetClient } from '../src/net/NetClient';
import type { ClientMsg, ServerMsg } from '../src/net/protocol';
import { Seat } from '../src/net/Seat';
import { SharedClient } from '../src/net/SharedClient';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

type Flags = Record<string, string | number | boolean>;
const dressed = (flags: Flags): { flags: Flags; w: Wardrobe } => {
  const host = { flags };
  return { flags, w: new Wardrobe(host, new Inventory(host)) };
};
const ids = (w: Wardrobe): string[] => w.on.map((o) => o.id).sort();

describe('what a player wears', () => {
  it('is all they have, of an old save too, with the newest at each place', () => {
    expect(ids(dressed({}).w)).toEqual([]);
    expect(ids(dressed({ gear: 'jacket,gloves' }).w)).toEqual(['gloves', 'jacket']);
    expect(ids(dressed({ gear: 'jacket,gloves,heater' }).w)).toEqual(['gloves', 'heater']);
  });

  it('comes off and goes on again, one thing in place of another', () => {
    const { flags, w } = dressed({ gear: 'jacket,gloves,heater' });
    expect(w.toggle('jacket')).toBe(true);
    expect(ids(w)).toEqual(['gloves', 'jacket']);
    // off, it does not bring back what was under it
    expect(w.toggle('jacket')).toBe(true);
    expect(ids(w)).toEqual(['gloves']);
    expect(w.toggle('gloves')).toBe(true);
    expect(ids(w)).toEqual([]);
    expect(w.toggle('heater')).toBe(true);
    expect(w.toggle('gloves')).toBe(true);
    expect(ids(w)).toEqual(['gloves', 'heater']);
    // kept by a save as it is
    const back = parseSave(JSON.parse(JSON.stringify({ version: 1, cash: 0, flags })))!.flags;
    expect(ids(dressed(back).w)).toEqual(['gloves', 'heater']);
    w.toggle('jacket');
    w.toggle('heater');
    expect(flags[TAKEN_OFF]).toBe('jacket');
  });

  it('taken off, does not let another thing they have take its place', () => {
    const { w } = dressed({ gear: 'heater,jacket,gloves' });
    expect(ids(w)).toEqual(['gloves', 'jacket']);
    w.toggle('jacket');
    expect(ids(w)).toEqual(['gloves']);
  });

  it('is only what is theirs, whatever a save or a page says', () => {
    const { flags, w } = dressed({ gear: 'gloves', [TAKEN_OFF]: 'nothing,jacket,gloves,gloves' });
    expect(ids(w)).toEqual([]);
    expect(w.toggle('jacket')).toBe(false);
    expect(w.toggle('nothing')).toBe(false);
    expect(w.toggle('gloves')).toBe(true);
    expect(flags).toEqual({ gear: 'gloves' });
    expect(ids(dressed({ gear: 'gloves', [TAKEN_OFF]: 7 }).w)).toEqual(['gloves']);
    expect(isIntent({ do: 'dress', id: 'gloves' })).toBe(true);
    expect(isIntent({ do: 'dress' })).toBe(false);
    expect(isIntent({ do: 'dress', id: 'g'.repeat(41) })).toBe(false);
  });

  it('is in the colour they pick, one after another and round again, on or off', () => {
    const { flags, w } = dressed({ gear: 'jacket,gloves' });
    const all = GARMENT_BY_ID.get('jacket')!.colors;
    expect(w.colourOf('jacket')).toBe(all[0]);
    for (const c of [...all.slice(1), all[0]]) {
      expect(w.recolour('jacket')).toBe(true);
      expect(w.colourOf('jacket')).toBe(c);
    }
    expect(flags).toEqual({ gear: 'jacket,gloves' });
    w.recolour('jacket');
    w.toggle('jacket');
    w.recolour('jacket');
    w.recolour('gloves');
    expect(ids(w)).toEqual(['gloves']);
    const back = parseSave(JSON.parse(JSON.stringify({ version: 1, cash: 0, flags })))!.flags;
    const again = dressed(back).w;
    again.toggle('jacket');
    expect(again.on.find((o) => o.id === 'jacket')?.color).toBe(all[2]);
    expect(again.colourOf('gloves')).toBe(GARMENT_BY_ID.get('gloves')!.colors[1]);
    // not theirs, or no colour of it
    expect(w.recolour('heater')).toBe(false);
    expect(dressed({ gear: 'jacket', [COLOURS]: 'jacket:#123456,heater:#33404f' }).w.on).toEqual([{ id: 'jacket' }]);
    expect(dressed({ gear: 'jacket', [COLOURS]: true }).w.on).toEqual([{ id: 'jacket' }]);
  });

  it('is one word each on the wire and in the save, which holds them all', () => {
    for (const d of CLOTHES) {
      expect(new Set(d.colors).size, d.id).toBe(d.colors.length);
      expect(d.colors[0], d.id).toBe(d.color);
      for (const color of d.colors.slice(1)) expect(wearOf(wearWord({ id: d.id, color }))).toEqual({ id: d.id, color });
      expect(wearOf(`${d.id}:${d.color}`)).toEqual({ id: d.id });
    }
    expect(wearOf('nothing:#ffffff')).toBeNull();
    // a save drops a longer string (`cleanFlags`)
    expect(CLOTHES.map((d) => wearWord({ id: d.id, color: '#123456' })).join().length).toBeLessThanOrEqual(200);
  });

  it('is the same list for as long as it has not changed (asked every frame)', () => {
    const { flags, w } = dressed({ gear: 'jacket' });
    const was = w.on;
    flags['cocoa'] = 2;
    expect(w.on).toBe(was);
    w.toggle('jacket');
    expect(w.on).not.toBe(was);
    // told of another player
    w.told = ['jacket', 'a thing of a newer server'];
    expect(ids(w)).toEqual(['jacket']);
    const told = w.on;
    w.told = ['jacket', 'a thing of a newer server'];
    expect(w.on).toBe(told);
  });
});

describe('clothes in the game', () => {
  const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
  const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');

  it('are on the moment they are got; off, they keep one as warm; a card changes them, paused too', () => {
    const g = new Game(world, new AudioSynth(), 5);
    const s = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    s.state = 'playing';
    runAction(s, { do: 'giveItem', id: 'jacket' });
    expect(ids(s.wardrobe)).toEqual(['jacket']);
    const cold = s.coldTaken;
    s.page.show('inventory');
    for (const on of [false, true, false]) {
      expect(s.page.choose(`${ITEM_CHOICE}jacket`)).toBe(true);
      expect(s.wardrobe.has('jacket')).toBe(on);
    }
    expect(s.page.choose(`${COLOUR_CHOICE}jacket`)).toBe(true);
    expect(s.wardrobe.colourOf('jacket')).toBe(GARMENT_BY_ID.get('jacket')!.colors[1]);
    s.arsenal.wear();
    expect(s.coldTaken).toBe(cold);
    // one got is put on over what they had
    runAction(s, { do: 'giveItem', id: 'heater' });
    expect(ids(s.wardrobe)).toEqual(['heater']);
  });

  it('are told to the others at once, and kept on them', () => {
    const g = new Game(world, new AudioSynth(), 9);
    g.shared = true;
    g.resetWorld();
    const a = new Seat(),
      b = new Seat();
    a.join(g, 'Ана', null, false, new Set());
    b.join(g, 'Боби', null, false, new Set(['ана']));
    const c = new Game(world, new AudioSynth(), 1);
    const me = c.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    me.state = 'playing';
    const handlers: ((m: ServerMsg) => void)[] = [];
    const net = { onMessage: (h: (m: ServerMsg) => void) => handlers.push(h), send: (m: ClientMsg) => b.receive(g, m) } as unknown as NetClient;
    new SharedClient(c, me, net, () => g.time);
    const seen = (): string[] => {
      g.step(1 / 60);
      const snap = b.snapshot(g, { cues: [], booms: [], pops: [] })!;
      for (const h of handlers) h(snap);
      return ids(c.slots.find((s) => s !== me)!.wardrobe);
    };
    expect(seen()).toEqual([]);
    runAction(a.slot!, { do: 'giveItem', id: 'jacket' });
    expect(seen()).toEqual(['jacket']);
    expect(playIntent(a.slot!, { do: 'dress', id: 'jacket' })).toBe(true);
    expect(seen()).toEqual([]);
    expect(playIntent(a.slot!, { do: 'dress', id: 'jacket' })).toBe(true);
    for (let i = 0; i < 90; i++) expect(seen()).toEqual(['jacket']);
    expect(playIntent(a.slot!, { do: 'recolour', id: 'jacket' })).toBe(true);
    seen();
    expect(c.slots.find((s) => s !== me)!.wardrobe.on).toEqual([{ id: 'jacket', color: GARMENT_BY_ID.get('jacket')!.colors[1] }]);
    expect(ids(me.wardrobe)).toEqual([]);
  });
});
