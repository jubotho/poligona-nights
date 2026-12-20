import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire, isBuiltin } from 'node:module';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import type ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * Which layer may load which (docs/architecture/engine.md rules 3 and 4), read from the
 * syntax tree, so a re-export, an import over several lines and a dynamic import count too.
 * When one fails, fix the code, not the test.
 */

// Load the compiler directly in Node so Vite does not transform its own TypeScript parser.
const compiler = createRequire(import.meta.url)('typescript') as typeof ts;
const root = fileURLToPath(new URL('..', import.meta.url));

/** The page's entry: it joins the simulation and the view, so it alone may load both. */
const ENTRY = 'src/main.ts';

function sources(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(join(root, dir))) {
    const rel = `${dir}/${name}`;
    if (statSync(join(root, rel)).isDirectory()) out.push(...sources(rel));
    else if (rel.endsWith('.ts')) out.push(rel);
  }
  return out;
}

interface Reference {
  /** The module as written, or null when the name is computed and cannot be read here. */
  module: string | null;
  line: number;
  /** Gone once compiled: nothing is loaded when the game runs. */
  typeOnly: boolean;
}

/** `import type ...`, or braces where every name is marked `type`. A bare `import 'x'` loads x. */
function importsTypesOnly(clause: ts.ImportClause | undefined): boolean {
  if (!clause) return false;
  if (clause.isTypeOnly) return true;
  const names = clause.namedBindings;
  return !clause.name && !!names && compiler.isNamedImports(names) && names.elements.length > 0 && names.elements.every((e) => e.isTypeOnly);
}

const isImportMeta = (node: ts.Expression): boolean => compiler.isMetaProperty(node) && node.keywordToken === compiler.SyntaxKind.ImportKeyword;

/** Every module a file refers to, in any form the compiler or Vite understands. */
function references(file: string, text: string): Reference[] {
  const tree = compiler.createSourceFile(file, text, compiler.ScriptTarget.Latest);
  const out: Reference[] = [];
  const add = (node: ts.Node, name: ts.Node | undefined, typeOnly: boolean): void => {
    const line = tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1;
    out.push({ module: name && compiler.isStringLiteralLike(name) ? name.text : null, line, typeOnly });
  };
  const visit = (node: ts.Node): void => {
    if (compiler.isImportDeclaration(node)) add(node, node.moduleSpecifier, importsTypesOnly(node.importClause));
    else if (compiler.isExportDeclaration(node)) {
      const names = node.exportClause;
      const types = names && compiler.isNamedExports(names) && names.elements.length > 0 && names.elements.every((e) => e.isTypeOnly);
      if (node.moduleSpecifier) add(node, node.moduleSpecifier, node.isTypeOnly || !!types);
    } else if (compiler.isImportEqualsDeclaration(node)) {
      if (compiler.isExternalModuleReference(node.moduleReference)) add(node, node.moduleReference.expression, node.isTypeOnly);
    } else if (compiler.isImportTypeNode(node)) add(node, compiler.isLiteralTypeNode(node.argument) ? node.argument.literal : undefined, true);
    else if (compiler.isCallExpression(node)) {
      const called = node.expression;
      if (called.kind === compiler.SyntaxKind.ImportKeyword || (compiler.isIdentifier(called) && called.text === 'require')) add(node, node.arguments[0], false);
      // a glob names many files at once, so it counts as a name that cannot be read
      else if (compiler.isPropertyAccessExpression(called) && isImportMeta(called.expression) && called.name.text === 'glob') add(node, undefined, false);
    } else if (compiler.isNewExpression(node) && compiler.isIdentifier(node.expression) && node.expression.text === 'URL') {
      // a worker or another file of ours: new URL('./worker.ts', import.meta.url)
      const base = node.arguments?.[1];
      if (base && compiler.isPropertyAccessExpression(base) && isImportMeta(base.expression) && base.name.text === 'url') add(node, node.arguments?.[0], false);
    }
    compiler.forEachChild(node, visit);
  };
  visit(tree);
  return out;
}

/** Where a module lies from the root of the repository, or null for a package. */
function pathOf(file: string, module: string): string | null {
  const path = module.replace(/\?.*$/, '');
  if (path.startsWith('.')) return posix.join(posix.dirname(file), path);
  return path.startsWith('/') ? posix.normalize(path.slice(1)) : null;
}

const within = (path: string, dir: string): boolean => path === dir || path.startsWith(`${dir}/`);

/** The story systems (files, or folders of them): they meet the world only through a host, so a test can fake it. */
const STORY = ['src/systems/QuestSystem.ts', 'src/systems/DialogSystem.ts', 'src/systems/JobGenerator.ts', 'src/systems/quest'];
/** `src/Game.ts` with or without its ending, and all of `src/game/`. */
const isGame = (path: string): boolean => /^src\/Game(\.[jt]s)?$/.test(path) || within(path, 'src/game');

/** What a source file refers to and may not, each as `file:line: why`. */
function violations(file: string, text: string): string[] {
  const out: string[] = [];
  for (const { module, line, typeOnly } of references(file, text)) {
    const say = (why: string): number => out.push(`${file}:${line}: ${why}`);
    if (module === null) {
      say('a computed module name cannot be checked: write the path out');
      continue;
    }
    const path = pathOf(file, module);
    // these layers are closed to types as well
    if (path && within(path, 'server')) say(`'${module}' is the server's: the page never holds it`);
    else if (path && within(path, 'src/render') && !within(file, 'src/render') && file !== ENTRY) say(`'${module}' is the view: nothing outside src/render/ imports from it`);
    else if (path && isGame(path) && STORY.some((s) => within(file, s))) say(`'${module}' is the live game: a story system asks its host instead`);
    else if (typeOnly) continue;
    else if (isBuiltin(module)) say(`'${module}' is Node's: a browser has none`);
    else if (path && within(file, 'src/data') && within(path, 'src') && !within(path, 'src/data')) say(`'${module}' is engine code: src/data/ may only \`import type\` from it`);
  }
  return out;
}

describe('Import direction', () => {
  it('holds in every source file', () => {
    const found = sources('src').flatMap((f) => violations(f, readFileSync(join(root, f), 'utf8')));
    expect(found).toEqual([]);
  });

  it('holds the story rule against files that are there', () => {
    const files = sources('src');
    for (const s of STORY) expect(files.some((f) => within(f, s)), `${s} still exists`).toBe(true);
  });

  const DATA = 'src/data/cars.ts';
  const SIM = 'src/systems/Traffic.ts';
  const QUEST = 'src/systems/QuestSystem.ts';
  const HANDLERS = 'src/systems/quest/driving.ts';
  const VIEW = 'src/render/three/Scene3D.ts';

  const REFUSED: [what: string, file: string, text: string, why: RegExp][] = [
    ['data loading the engine', DATA, "import { M } from '../core/math';", /:1: .*engine code/],
    ['data loading the engine over several lines', DATA, "\nimport {\n  type A,\n  B,\n} from\n  '../world/WorldMap';", /:2: .*engine code/],
    ['data loading the engine for its side effects', DATA, "import '../Game';", /engine code/],
    ['data passing the engine on', DATA, "export { M } from '../core/math';", /engine code/],
    ['data passing all of the engine on', DATA, "export * from '../core/math';", /engine code/],
    ['data passing the engine on as a namespace', DATA, "export * as math from '../core/math';", /engine code/],
    ['data passing on a value alongside a type', DATA, "export { M, type Rng } from '../core/math';", /engine code/],
    ['data loading the engine later', DATA, "const f = async () => (await import(\n  '../core/math'\n)).M;", /engine code/],
    ['data in a folder of its own loading the engine', 'src/data/jobs/night.ts', "import { M } from '../../core/math';", /engine code/],
    ['data loading the engine from the root', DATA, "import { M } from '/src/core/math';", /engine code/],
    ['the simulation loading the view', SIM, "import { Renderer } from '../render/Renderer';", /is the view/],
    ['the simulation passing the view on', SIM, "export * from '../render/Renderer';", /is the view/],
    ['the simulation loading the view later', SIM, 'void import(`../render/Renderer`);', /is the view/],
    ['the simulation knowing a type of the view', SIM, "import type { Renderer } from '../render/Renderer';", /is the view/],
    ['the simulation knowing a type of the view in place', SIM, "let r: import('../render/Renderer').Renderer;", /is the view/],
    ['the simulation starting a worker of the view', SIM, "new Worker(new URL('../render/three/terrainWorker.ts', import.meta.url));", /is the view/],
    ['the simulation loading the server', SIM, "import { players } from '../../server/players';", /is the server's/],
    ['the view loading the server later', VIEW, "void import('../../../server/players');", /is the server's/],
    ['the entry loading the server', ENTRY, "export { players } from '../server/players';", /is the server's/],
    ['a module of Node', SIM, "import { readFileSync } from 'node:fs';", /is Node's/],
    ['a module of Node without its prefix', VIEW, "import * as fs from 'fs/promises';", /is Node's/],
    ['a module of Node passed on', DATA, "export { join } from 'path';", /is Node's/],
    ['a module of Node, required', SIM, "import fs = require('fs');\nconst os = require('os');", /:1: .*is Node's[^]*:2: .*is Node's/],
    ['a name nobody can read', SIM, 'void import(name);', /computed module name/],
    ['many files at once', SIM, "import.meta.glob('../render/*.ts');", /computed module name/],
    ['the story loading the game', QUEST, "import { Game } from '../Game';", /is the live game/],
    ['the story knowing a type of the game', QUEST, "import type { Slot } from '../game/Slot';", /is the live game/],
    ['a quest handler loading the game over several lines', HANDLERS, "import {\n  Game,\n} from\n  '../../Game';", /is the live game/],
    ['a quest handler knowing a type of the game in place', HANDLERS, "let g: import('../../Game').Game;", /is the live game/],
    ['a quest handler passing the game on', HANDLERS, "export * from '../../game/StoryHost';", /is the live game/],
    ['a quest handler loading the game later', HANDLERS, "void import('../../game/Actions');", /is the live game/],
    ['a quest handler knowing a type of the view', HANDLERS, "import type { Renderer } from '../../render/Renderer';", /is the view/],
  ];
  it.each(REFUSED)('refuses %s', (_, file, text, why) => {
    expect(violations(file, text).join('\n')).toMatch(why);
  });

  const ALLOWED: [what: string, file: string, text: string][] = [
    ['data knowing a type of the engine', DATA, "import type { AnchorSpec } from '../world/WorldMap';"],
    ['data knowing types marked one by one', DATA, "import {\n  type A,\n  type B,\n} from '../world/WorldMap';"],
    ['data re-exporting individual types', DATA, "export { type A } from '../world/WorldMap';"],
    ['data passing a type of the engine on', DATA, "export type { A } from '../world/WorldMap';"],
    ['data knowing a type of the engine in place', DATA, "export type A = import('../world/WorldMap').AnchorSpec;"],
    ['data loading data', DATA, "import { B } from './bikes';\nimport area from './mapArea.json';\nvoid import('./sightsData');"],
    ['data in a folder of its own loading data', 'src/data/jobs/night.ts', "export * from '../jobs';"],
    ['the engine loading data', SIM, "import { VEHICLES } from '../data/vehicles';"],
    ['the view loading the simulation', VIEW, "import { Game } from '../../Game';"],
    ['the entry loading the view', ENTRY, "import { Renderer } from './render/Renderer';"],
    ['a type of Node', SIM, "import type { Stats } from 'node:fs';"],
    ['packages and words that only look like an import', SIM, "import * as THREE from 'three';\n// import '../render/Renderer';\nconst s = \"import '../render/Renderer'\";\nconst u = new URL(path, location.href);"],
    ['a folder whose name only begins alike', SIM, "import { a } from '../renderless/a';"],
    ['another system knowing the game', SIM, "import type { Game } from '../Game';"],
    ['a quest handler loading data, its context and types of the engine', HANDLERS, "import { TEXT } from '../../data/text';\nimport { near } from './context';\nimport type { EventBus } from '../../core/EventBus';"],
  ];
  it.each(ALLOWED)('allows %s', (_, file, text) => {
    expect(violations(file, text)).toEqual([]);
  });
});
