// Which tiles the tilesets on a disk name (server/tileNames.ts): kept as hashes in a file
// beside the tiles, so a server starting goes through no disk and holds no tileset's text.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { HashSet64, NAMES_FILE, TileNames } from '../server/tileNames';

const dirs: string[] = [];
function disk(tilesets: Record<string, string[]> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), 'names-'));
  dirs.push(dir);
  for (const [path, names] of Object.entries(tilesets)) put(dir, path, names);
  return dir;
}
/** A tileset on the disk, as a server keeps it, naming these tiles. */
function put(dir: string, path: string, names: string[]): void {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), tileset(names));
}
const tileset = (names: string[]): string => JSON.stringify({ root: { children: names.map((n) => ({ content: { uri: `/v1/3dtiles/${n}` } })) } });
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('a set of hashes', () => {
  it('holds many numbers in eight bytes a place, and comes back from its bytes', () => {
    const set = new HashSet64();
    const n = 200_000;
    for (let i = 1; i <= n; i++) expect(set.add(Math.imul(i, 2654435761) >>> 0, i)).toBe(true);
    expect(set.size).toBe(n);
    expect(set.add(Math.imul(7, 2654435761) >>> 0, 7)).toBe(false);
    expect(set.has(Math.imul(n, 2654435761) >>> 0, n)).toBe(true);
    expect(set.has(1, 2)).toBe(false);
    const bytes = set.bytes();
    expect(bytes.length).toBe(n * 8);
    const again = new HashSet64();
    again.take(bytes);
    expect(again.size).toBe(n);
    expect(again.bytes(set).length).toBe(0);
  });
});

describe('the tiles a disk’s tilesets name', () => {
  it('goes through a disk once, and never again once its names are in their file', async () => {
    const dir = disk({ 'root.json': ['datasets/A/files/one.json'], 'datasets/A/files/one.json': ['datasets/A/files/t1.glb', 'datasets/A/files/t2.glb'] });
    const first = new TileNames(dir);
    expect(await first.has('datasets/A/files/t2.glb')).toBe(true);
    expect(await first.has('datasets/A/files/elsewhere.glb')).toBe(false);
    expect(first.walks).toBe(1);
    expect(first.size).toBe(3);
    // eight bytes a name, whatever the tilesets weigh
    expect(statSync(join(dir, NAMES_FILE)).size).toBe(3 * 8);

    // a server starting: the tilesets could be gone, it reads only the file
    rmSync(join(dir, 'datasets'), { recursive: true });
    const second = new TileNames(dir);
    expect(await second.has('datasets/A/files/t1.glb')).toBe(true);
    expect(await second.has('datasets/A/files/elsewhere.glb')).toBe(false);
    expect(second.walks).toBe(0);
  });

  it('a tileset taken in is known to this server at once, to the next one, and to another on the same disk', async () => {
    const dir = disk({ 'root.json': ['datasets/A/files/one.json'] });
    const a = new TileNames(dir);
    const b = new TileNames(dir);
    expect(await a.has('datasets/A/files/one.json')).toBe(true);
    expect(await b.has('datasets/A/files/t1.glb')).toBe(false);
    expect(b.walks).toBe(0);

    await a.add(tileset(['datasets/A/files/t1.glb', 'datasets/A/files/one.json']));
    expect(await a.has('datasets/A/files/t1.glb')).toBe(true);
    // only the new name went to the file
    expect(statSync(join(dir, NAMES_FILE)).size).toBe(2 * 8);
    // the other server has not heard of it: it reads what was added before it refuses
    expect(await b.has('datasets/A/files/t1.glb')).toBe(true);
    expect(await new TileNames(dir).has('datasets/A/files/t1.glb')).toBe(true);
  });

  it('two servers going through a new disk at once leave one file with all the names', async () => {
    const dir = disk({ 'root.json': ['datasets/A/files/one.json'], 'datasets/A/files/one.json': ['datasets/A/files/t1.glb'] });
    const a = new TileNames(dir);
    const b = new TileNames(dir);
    expect(await Promise.all([a.has('datasets/A/files/t1.glb'), b.has('datasets/A/files/one.json')])).toEqual([true, true]);
    expect(a.walks + b.walks).toBe(2);
    expect(statSync(join(dir, NAMES_FILE)).size).toBe(2 * 8);
    await b.add(tileset(['datasets/A/files/t9.glb']));
    expect(await a.has('datasets/A/files/t9.glb')).toBe(true);
    // nothing half written is left beside it
    expect(readFileSync(join(dir, NAMES_FILE)).length).toBe(3 * 8);
  });

  it('makes again a file that was cut short', async () => {
    const dir = disk({ 'root.json': ['datasets/A/files/one.json'] });
    mkdirSync(join(dir, '.state'));
    writeFileSync(join(dir, NAMES_FILE), Buffer.alloc(13, 7));
    const long = new Date(Date.now() - 3600e3);
    utimesSync(join(dir, NAMES_FILE), long, long);
    const names = new TileNames(dir);
    expect(await names.has('datasets/A/files/one.json')).toBe(true);
    expect(names.walks).toBe(1);
    expect(statSync(join(dir, NAMES_FILE)).size).toBe(8);
  });

  it('holds a city’s names in little memory: none of a tileset’s text', async () => {
    // 400 tilesets of 40 tiles and a kilobyte of other text each
    const sets: Record<string, string[]> = {};
    for (let s = 0; s < 400; s++) sets[`datasets/A/files/s${s}.json`] = Array.from({ length: 40 }, (_, t) => `datasets/A/files/${'x'.repeat(60)}-${s}-${t}.glb`);
    const dir = disk(sets);
    const names = new TileNames(dir);
    expect(await names.has(`datasets/A/files/${'x'.repeat(60)}-399-39.glb`)).toBe(true);
    expect(names.size).toBe(16_000);
    expect(statSync(join(dir, NAMES_FILE)).size).toBe(16_000 * 8);
  });
});
