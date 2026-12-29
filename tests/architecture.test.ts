import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../src/data/characters';
import { DIALOGS } from '../src/data/dialogs';
import { ITEMS, ITEM_KINDS } from '../src/data/items';
import { JOB_TEMPLATES } from '../src/data/jobs';
import { NPC_TYPES } from '../src/data/npcs';
import { PEOPLE_MODELS } from '../src/data/people';
import { QUESTS } from '../src/data/quests';
import { VEHICLES } from '../src/data/vehicles';
import { PICKUPS } from '../src/data/world';
// @ts-expect-error a plain script of the deploy, shared with caddyfile.mjs
import { HASHED } from '../server/deploy/hashed.mjs';
// @ts-expect-error a plain script of the deploy, shared with caddyfile.mjs
import { SQUEEZED, SQUEEZED_ANYWAY } from '../server/deploy/squeezed.mjs';

/**
 * The architecture rules in docs/architecture/engine.md, checked on every commit. When one fails, fix
 * the code, not the test. Each exception below says why it is one; the lists may only
 * shrink. Architecture debt that is not yet fixed is listed in docs/architecture/debt.md.
 */

const root = fileURLToPath(new URL('..', import.meta.url));

function sources(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(join(root, dir))) {
    const rel = `${dir}/${name}`;
    if (statSync(join(root, rel)).isDirectory()) out.push(...sources(rel));
    else if (rel.endsWith('.ts')) out.push(rel);
  }
  return out;
}

/** The code with its comments blanked out (good enough for these checks). */
function code(file: string): string {
  return readFileSync(join(root, file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

const ALL = sources('src');
/** A browser global used as code (not inside a string such as an OSM tag). */
const BROWSER = /(?<![\w'".-])(document|window|localStorage|sessionStorage|navigator|location|requestAnimationFrame|fetch)(?![\w'"-])/;
const RANDOM = /Math\.random/;
const CYR = /[А-Яа-яЁё]/;
const isRender = (f: string): boolean => f.startsWith('src/render/');
/** The simulation: everything that runs in `Game.step` and must stay apart from the view. */
const SIMULATION = ALL.filter((f) => !isRender(f) && !f.startsWith('src/data/') && f !== 'src/main.ts');
/** Engine code: reads the registries in `src/data/` and never names a piece of content. */
const ENGINE = ALL.filter((f) => !f.startsWith('src/data/'));

/** Simulation files that talk to the browser on purpose: input, sound, the device, saving. */
const BROWSER_EDGE: Record<string, string> = {
  'src/core/InputManager.ts': 'keyboard, mouse and touch become commands here',
  'src/core/AudioSynth.ts': 'Web Audio',
  'src/core/Device.ts': 'phone or computer, decided once',
  'src/core/Breadcrumb.ts': 'notes in the browser that the page is alive; tells our server when the last one ended without a word',
  'src/core/Reload.ts': 'loads the page again once it is on screen and our server answers',
  'src/core/SoundBank.ts': 'fetches the recorded sounds from our own site',
  'src/core/LiveRadio.ts': "reads a real radio station's live stream, while its player is in a car with it on",
  'src/core/SaveSystem.ts': 'localStorage',
  'src/game/Views.ts': 'remembers the chosen view in localStorage',
  'src/game/Hints.ts': 'remembers in localStorage how much of the hints the player chose and which tips were told',
  'src/world/MapLoader.ts': 'loads the baked map files, reads ?imagery=off',
  'src/net/NetClient.ts': "the line to the game server: a WebSocket to /ws on the page's own site",
};

/** Simulation files allowed to use Math.random: they never change the game's state. */
const UNSEEDED: Record<string, string> = {
  'src/core/AudioSynth.ts': 'noise and pitch of synthesised sounds',
  'src/core/EngineSound.ts': 'timing and pitch of exhaust pops',
  'src/core/CitySound.ts': 'which recording of the city plays, when and from where',
};

/**
 * Simulation files with module-level variables, and why they hold no game state. State
 * belongs to a `Game` (the game server runs one game for everyone, tests run many).
 */
const MODULE_STATE: Record<string, string> = {
  'src/core/Device.ts': "the browser's screen wake lock",
  'src/core/Reload.ts': 'whether this page already waits to load again: the page, not a game',
  'src/world/osmGeometry.ts': 'ids for nodes made while parsing the map, which every game shares read-only',
};

/** Engine files with Cyrillic in code, and why it is not text the player reads. */
const CYRILLIC: Record<string, string> = {
  'src/world/OsmParser.ts': 'recognises "бл. 55" block numbers in OSM data',
  'src/render/three/carLook.ts': 'the letters of a Bulgarian number plate',
  'src/world/ProceduralMap.ts': 'street names of the fallback map (debt: should move to src/data)',
};

/** Code that asks Overpass itself: the fallback for a missing baked map (rule 7). */
const OVERPASS_FALLBACK: Record<string, string> = {
  'src/world/MapLoader.ts': 'asks Overpass once when data/map/osm.json is missing',
};
const OVERPASS = /overpass[-.\w]*\.(de|systems|coffee|ru|fr)\b|\/api\/interpreter/;
/** Where places and their photos come from; only our server's import may ask them. */
const PLACE_SOURCES = /places\.googleapis\.com|maps\.googleapis\.com|googleusercontent\.com|wikimedia\.org|wikidata\.org/;

/**
 * Content ids that are also engine words: a faction (police), brains (civilian,
 * contact), the driver 'player', a pickup effect (cash), a body kind (sedan).
 */
const ENGINE_WORDS = new Set(['police', 'civilian', 'contact', 'player', 'cash', 'sedan', 'coupe', 'van']);

describe('Architecture', () => {
  it('keeps the simulation apart from rendering', () => {
    for (const f of SIMULATION) expect(code(f), f).not.toMatch(/from '(\.\.?\/)+render\//);
  });

  it('leaves it to the simulation who is on a bridge: the view reads `Entity.level` and never asks the decks itself', () => {
    const bad = ALL.filter((f) => isRender(f) && /world\/Decks'|\bdecks\.(near|stay|enter|wall|beside)\(/.test(code(f)));
    expect(bad).toEqual([]);
  });

  it('keeps the browser out of the simulation, except at its edges', () => {
    for (const f of SIMULATION) {
      if (BROWSER_EDGE[f]) continue;
      expect(code(f), `${f} touches the browser`).not.toMatch(BROWSER);
    }
  });

  // every form of import is read from the syntax tree in tests/imports.test.ts
  it('keeps the story systems free of Game and DOM imports', () => {
    const handlers = sources('src/systems/quest');
    expect(handlers.length).toBeGreaterThan(0);
    for (const f of ['src/systems/QuestSystem.ts', 'src/systems/DialogSystem.ts', 'src/systems/JobGenerator.ts', ...handlers]) {
      expect(code(f), f).not.toMatch(/from '(\.\.\/)+(Game'|render\/|game\/)/);
      expect(code(f), `${f} touches the browser`).not.toMatch(BROWSER);
    }
  });

  it('draws all gameplay randomness from a seeded Rng', () => {
    for (const f of SIMULATION) {
      if (UNSEEDED[f]) continue;
      expect(code(f), `${f}: use g.rng (or fx.rng), never Math.random`).not.toMatch(RANDOM);
    }
  });

  it('keeps game state in the Game, never in module variables', () => {
    for (const f of SIMULATION) {
      if (MODULE_STATE[f]) continue;
      expect(code(f), `${f}: keep state on the Game (ids: Game.newId)`).not.toMatch(/^(export )?let /m);
    }
  });

  it('keeps the world free of any one player: world code meets the players through g.slots', () => {
    const WORLD = ALL.filter((f) => f === 'src/Game.ts' || ['src/systems/', 'src/entities/', 'src/world/', 'src/core/'].some((d) => f.startsWith(d)));
    for (const f of WORLD) {
      expect(code(f), `${f}: a player's things are on their Slot (g.slots, g.driverOf, g.slot(id))`).not.toMatch(
        /\b(g|game)\.(player|camera|input|quests|dialog|wanted|messages|gps|session|focus|playerTarget)\b/,
      );
    }
  });

  it('sorts the map out once for the world, never once a player (g.places): on a city that is a slow step for everyone', () => {
    for (const f of ALL) {
      if (f === 'src/Game.ts') continue;
      expect(code(f), `${f}: the map's places by kind are the world's (g.places)`).not.toMatch(/new Places\(/);
    }
  });

  it('starts the game server with the switches its collector needs, on the machine and here', () => {
    const read = (f: string): string => readFileSync(join(root, f), 'utf8');
    const flags = /NODE_FLAGS = \[([^\]]+)\]/.exec(read('server/collector.ts'))![1]!.split(',').map((f) => f.trim().replace(/'/g, ''));
    expect(flags.length).toBeGreaterThan(0);
    const started = (JSON.parse(read('package.json')) as { scripts: Record<string, string> }).scripts.server!;
    for (const f of flags) {
      expect(read('server/deploy/deploy.sh'), `deploy.sh: NODE_FLAGS with ${f}`).toMatch(new RegExp(`NODE_FLAGS=.*${f}`));
      expect(started, `npm run server: ${f}`).toContain(f);
    }
    expect(read('server/deploy/install.sh')).toContain('node $NODE_FLAGS ');
  });

  it('never puts a tiles token or key in the page: it asks only our server', () => {
    const page = [...sources('src'), 'public/google-tiles-sw.js'];
    for (const f of page) {
      const text = readFileSync(join(root, f), 'utf8');
      expect(text, `${f}: the token stays on the server (server/tiles.ts)`).not.toMatch(/VITE_CESIUM_ION_TOKEN|VITE_GOOGLE_TILES_KEY|api\.cesium\.com|tile\.googleapis\.com|CesiumIonAuthPlugin|GoogleCloudAuthPlugin/);
    }
  });

  it("keeps Sofia's sights and what they tell out of a player's page: only what steps the world loads them", () => {
    for (const f of ALL) {
      if (f === 'src/data/sightsData.ts' || f === 'src/main.ts') continue;
      expect(code(f), `${f}: the sights are the server's (server/sharedWorld.ts); a page is told how many (WorldTold.sights)`).not.toMatch(/sightsData/);
      // a monument's card is told to the one who photographed it, as a conversation
      expect(code(f), `${f}: what a sight tells is read only with the sights (sightsData.ts)`).not.toMatch(/sightFacts|sightTexts/);
    }
    // a game alone (automated runs) loads them itself, by a dynamic import: never in the page's own bundle
    expect(code('src/main.ts').match(/sightsData/g)).toHaveLength(1);
    expect(code('src/main.ts')).toMatch(/if \(solo\) [^\n]*await import\('\.\/data\/sightsData'\)/);
  });

  it("keeps the players the server remembers on the server: no page holds their store, a PIN's hash or AWS", () => {
    for (const f of ALL) {
      expect(code(f), `${f}: the players are kept by the server (server/players.ts, server/playerStores.ts)`).not.toMatch(/@aws-sdk|from '\.\.?\/(\.\.\/)*server\/|node:crypto|PLAYERS_TABLE/);
    }
  });

  it('keeps a language model out of the game: only the writers\' programs ask one, ahead of time', () => {
    for (const f of [...ALL, ...sources('server')]) {
      expect(code(f), `${f}: Claude writes jobs ahead of time (scripts/writers/), never while anyone plays`).not.toMatch(/@anthropic-ai|ANTHROPIC_API_KEY|scripts\/writers/);
    }
  });

  it('takes places and their photos only from our server: the page never asks a source', () => {
    for (const f of ALL) {
      const text = code(f);
      expect(text, `${f}: places come from our server (/api/places, /photos), scripts/places/ alone asks the sources`).not.toMatch(PLACE_SOURCES);
      if (!OVERPASS_FALLBACK[f]) expect(text, `${f}: OSM comes from the baked map or our server, never Overpass`).not.toMatch(OVERPASS);
    }
  });

  it('keeps words the player reads in src/data', () => {
    for (const f of ENGINE) {
      if (CYRILLIC[f]) continue;
      expect(code(f), `${f}: player-facing text belongs in src/data/text.ts`).not.toMatch(CYR);
    }
  });

  it('never names a piece of content in engine code', () => {
    const ids = new Set<string>();
    for (const list of [QUESTS, DIALOGS, CHARACTERS, VEHICLES, NPC_TYPES, PICKUPS, JOB_TEMPLATES, ITEMS]) for (const it of list) ids.add(it.id);
    for (const f of ENGINE) {
      const text = code(f);
      for (const id of ids) {
        if (ENGINE_WORDS.has(id)) continue;
        expect(text.includes(`'${id}'`), `${f} names content '${id}': read it from src/data instead`).toBe(false);
      }
    }
  });

  it("never takes an `indoor` for a room's id (a room of a player's own is a place of theirs): the room is asked of rooms.room", () => {
    // compared with a room's id, or used as a key: only world/Rooms.ts knows how a place names its room
    const asId = /indoor\s*[!=]==?\s*[\w.!?]*def\.id|def\.id\s*[!=]==?\s*[\w.!?]*indoor\b|\.(get|has)\(\s*[\w.!?]*indoor\s*\)|\[[\w.!?]*indoor\]/;
    for (const f of [...ALL, ...sources('server')]) {
      if (f === 'src/world/Rooms.ts') continue;
      expect(code(f), `${f}: ask rooms.room(indoor), or compare two places (world/Rooms.ts)`).not.toMatch(asId);
    }
  });

  it('asks only the inventory what a player has: nothing else reads the flags it is kept in', () => {
    const flags = Object.values(ITEM_KINDS).map((k) => k.flag).join('|');
    const kept = new RegExp(`flags\\[['"](${flags})['"]\\]|flags\\.(${flags})\\b|\\bITEM_KINDS\\b`);
    for (const f of ENGINE) {
      if (f === 'src/game/Inventory.ts') continue;
      expect(code(f), `${f}: what a player has is asked of slot.inventory (game/Inventory.ts)`).not.toMatch(kept);
    }
  });

  it('names a file our server says to keep for good by its content: the people, the sounds, the voices and the pictures of the story carry their SHA-1', () => {
    const files = (dir: string): string[] =>
      readdirSync(join(root, dir)).flatMap((n) => (statSync(join(root, dir, n)).isDirectory() ? files(`${dir}/${n}`) : [`${dir}/${n}`]));
    for (const f of [...files('public/people'), ...files('public/sounds'), ...files('public/voices'), ...files('public/art')]) {
      expect(HASHED.test(f), `${f}: no hash in its name, so no browser keeps it`).toBe(true);
      const sha = createHash('sha1').update(readFileSync(join(root, f))).digest('hex').slice(0, 8);
      expect(f, `${f} changed under its old name: browsers keep that one for good`).toContain(`.${sha}.`);
    }
    // the people are loaded by the names build-people listed, and nothing it no longer names is left
    const named = [
      ...Object.values(PEOPLE_MODELS.bodies).flatMap((b) => [b.files.glb, b.light.file, ...Object.values(b.files.atlas)]),
      ...Object.values(PEOPLE_MODELS.clips).map((c) => c.file),
    ];
    expect(readdirSync(join(root, 'public/people')).sort()).toEqual([...new Set(named)].sort());
    expect(code('src/render/three/RealPeople.ts'), 'a person file is named by peopleModels.json, never made from an id').not.toMatch(/\.(glb|webp)`/);
  });

  it('sends compressed every kind of file of the page that would shrink by a fifth or more (a megabyte of it or more)', () => {
    const files = (dir: string): string[] =>
      readdirSync(join(root, dir)).flatMap((n) => (statSync(join(root, dir, n)).isDirectory() ? files(`${dir}/${n}`) : [`${dir}/${n}`]));
    const kinds = new Map<string, { file: string; bytes: number }[]>();
    for (const file of files('public')) {
      const ext = file.slice(file.lastIndexOf('.') + 1).toLowerCase();
      let list = kinds.get(ext);
      if (!list) kinds.set(ext, (list = []));
      list.push({ file, bytes: statSync(join(root, file)).size });
    }
    const sent = [...(SQUEEZED as string[]), ...(SQUEEZED_ANYWAY as string[])];
    for (const [ext, list] of kinds) {
      if (list.reduce((sum, f) => sum + f.bytes, 0) < 1e6) continue;
      // its three biggest files stand for the kind
      const biggest = list.sort((a, b) => b.bytes - a.bytes).slice(0, 3);
      const raw = biggest.reduce((sum, f) => sum + f.bytes, 0);
      const packed = biggest.reduce((sum, f) => sum + gzipSync(readFileSync(join(root, f.file)), { level: 6 }).length, 0);
      if (packed / raw < 0.8) expect(sent, `.${ext} files shrink to ${Math.round((packed / raw) * 100)}% and Caddy sends them as they are: name the kind in server/deploy/squeezed.mjs`).toContain(ext);
    }
    // and what is named is what the machine is told
    expect(readFileSync(join(root, 'server/deploy/caddyfile.mjs'), 'utf8')).toContain('encode @squeezed {');
    for (const ext of SQUEEZED as string[]) expect(kinds.has(ext), `no .${ext} file is served any more: take it out of squeezed.mjs`).toBe(true);
  });

  it("keeps three.js and the page out of what the dents' worker runs: it works a crash out beside the page", () => {
    // the worker and every module it runs (not those it only takes types from)
    const seen = new Set<string>();
    const walk = (file: string): void => {
      if (seen.has(file)) return;
      seen.add(file);
      for (const m of code(file).matchAll(/^import (?!type )[^'"]*from '([^']+)'/gm)) {
        const from = m[1]!;
        expect(from.startsWith('.'), `${file} imports ${from}`).toBe(true);
        walk(join(file, '..', from).replace(/\\/g, '/') + '.ts');
      }
      expect(BROWSER.test(code(file)), `${file} uses the page`).toBe(false);
    };
    walk('src/render/three/dentWorker.ts');
    expect([...seen]).toContain('src/render/three/partCut.ts');
    expect([...seen]).toContain('src/render/three/dentPress.ts');
  });

  it('loads a picture a model wears through pictureLoad.ts: decoded before the frame that first draws it, not in it', () => {
    // three.js's own loader hands over an element, which the browser decodes as the renderer copies it
    const bad = ALL.filter((f) => f !== 'src/render/three/pictureLoad.ts' && /\bTextureLoader\b/.test(code(f)));
    expect(bad).toEqual([]);
  });

  it('lists only exceptions that are still needed', () => {
    const lists: [Record<string, string>, RegExp][] = [[BROWSER_EDGE, BROWSER], [UNSEEDED, RANDOM], [CYRILLIC, CYR], [OVERPASS_FALLBACK, OVERPASS], [MODULE_STATE, /^(export )?let /m]];
    for (const [list, rule] of lists) {
      for (const f of Object.keys(list)) {
        expect(ALL, `${f} still exists`).toContain(f);
        expect(code(f), `${f} no longer needs its exception: delete it`).toMatch(rule);
      }
    }
  });
});
