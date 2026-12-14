import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** No source file may grow past this many lines (CLAUDE.md rule 5). */
const MAX_LINES = 500;

/**
 * Files written before the rule, with the size they may not exceed. They are split
 * one by one; when one is, delete its entry here. Never raise a number.
 */
const LEGACY: Record<string, number> = {
  'src/render/HudRenderer.ts': 1300,
  'src/render/MapRenderer.ts': 1265,
  'src/world/WorldMap.ts': 832,
  'src/render/EntityRenderer.ts': 805,
  'src/render/three/Actors3D.ts': 624,
  'src/world/OsmParser.ts': 528,
  'src/render/three/City3D.ts': 520,
};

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

describe('Code structure', () => {
  it(`keeps every source file under ${MAX_LINES} lines (legacy files may only shrink)`, () => {
    const files = sources('src');
    for (const file of files) {
      const text = readFileSync(join(root, file), 'utf8');
      const lines = text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
      expect(lines, file).toBeLessThanOrEqual(LEGACY[file] ?? MAX_LINES);
    }
    // a legacy entry for a file that is gone or already small enough is stale
    for (const [file, cap] of Object.entries(LEGACY)) {
      expect(files, `${file} still exists`).toContain(file);
      expect(cap, `${file} cap`).toBeGreaterThan(MAX_LINES);
    }
  });
});
