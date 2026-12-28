import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { Connect, Plugin } from 'vite';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import { GOOGLE_3D } from './src/data/google3d';
import { DiagLog } from './server/diagLog';
import { MapFiles } from './server/mapFiles';
import { PlaceStore } from './server/places';
import { TileCache } from './server/tiles';
import { readVersions } from './scripts/whatsnew/log';
import { handleJobLab } from './scripts/writers/lab';

/**
 * In development (and `vite preview`) Vite's own server answers `/v1/3dtiles/…`,
 * `/api/places/…` and `/api/map/…` the way the game server does (server/tiles.ts,
 * server/places.ts, server/mapFiles.ts): the
 * token stays in `.env.local` on this machine, the tiles in server/.cache/tiles, the
 * places store (npm run fetch-places) in server/.cache/places. A browser's line of itself
 * (`/api/diag`, server/diagLog.ts) is taken and checked as there, and written nowhere.
 */
function tilesFromOurServer(env: Record<string, string>): Plugin {
  const tiles = new TileCache({
    cacheDir: fileURLToPath(new URL('./server/.cache/tiles', import.meta.url)),
    // the older names, from when the page held the token itself, still work here
    ionToken: env.CESIUM_ION_TOKEN || env.VITE_CESIUM_ION_TOKEN || undefined,
    googleKey: env.GOOGLE_TILES_KEY || env.VITE_GOOGLE_TILES_KEY || undefined,
    ionAsset: GOOGLE_3D.ion.asset,
    rootDays: GOOGLE_3D.server.rootDays,
    sessionHours: GOOGLE_3D.server.sessionHours,
    browserDays: GOOGLE_3D.cacheDays,
  });
  // the places store the import writes here (npm run fetch-places), and its photos
  const places = new PlaceStore({
    db: fileURLToPath(new URL('./server/.cache/places/places.sqlite', import.meta.url)),
    photosDir: fileURLToPath(new URL('./server/.cache/photos', import.meta.url)),
  });
  // the baked map's cells (npm run bake-map, before the dev server starts), or another bake to try: MAP_DIR
  const map = new MapFiles(env.MAP_DIR || fileURLToPath(new URL('./public/map', import.meta.url)));
  const diag = new DiagLog(null, 'dev');
  const use: Connect.NextHandleFunction = (req, res, next) => {
    tiles
      .handle(req, res)
      .then(async (done) => done || (await places.handle(req, res)) || (await map.handle(req, res)) || (await diag.handle(req, res)) || next(), next);
  };
  // the writers' room's review page (joblab.html) is the dev server's alone
  const dev: Connect.NextHandleFunction = (req, res, next) => {
    handleJobLab(req, res).then((done) => done || use(req, res, next), next);
  };
  return {
    name: 'poligona-tiles',
    configureServer: (server) => void server.middlewares.use(dev),
    configurePreviewServer: (server) => void server.middlewares.use(use),
  };
}

/** `virtual:whats-new`: the versions and what each brought, read from git's history when the page is built (src/data/whatsNew.ts). `whole`: with what the page has no room for (`Version.more`), for the news outside the game. */
function whatsNew(whole: boolean): Plugin {
  const id = '\0virtual:whats-new';
  return {
    name: 'poligona-whats-new',
    resolveId: (s) => (s === 'virtual:whats-new' ? id : undefined),
    load: (s) => (s === id ? `export default ${JSON.stringify(readVersions(process.cwd()).map((v) => (whole ? v : { ...v, more: undefined, scene: undefined })))};` : undefined),
  };
}

/** The commit this checkout is at, the build's id (`__BUILD__`); 'dev' without git. */
function buildId(): string {
  try {
    return execSync('git rev-parse --short=12 HEAD', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || 'dev';
  } catch {
    return 'dev';
  }
}

export default defineConfig(({ mode, isSsrBuild }) => ({
  plugins: [tilesFromOurServer(loadEnv(mode, process.cwd(), '')), whatsNew(!!isSsrBuild)],
  // the game server's bundle (npm run build:server) carries no page files
  publicDir: isSsrBuild ? false : 'public',
  // the game server runs from its own folder with no node_modules: everything goes in its bundle
  ssr: { noExternal: true },
  // the game server bundles ws, whose optional native helpers become empty stubs in the bundle: use its own JS
  // (and both the page and the server know which commit they were built from: `__BUILD__`)
  define: { 'process.env.WS_NO_BUFFER_UTIL': '"1"', 'process.env.WS_NO_UTF_8_VALIDATE': '"1"', __BUILD__: JSON.stringify(buildId()) },
  // in development the shared world is `npm run server` on 8080; the page reaches it through /ws
  // (other agents' worktrees live in .claude/ inside this folder: a file saved in one, or a worktree made, must not
  // reload this folder's page; a dev server started inside a worktree still watches that worktree's own files)
  server: { port: 5173, strictPort: false, watch: { ignored: [fileURLToPath(new URL('./.claude', import.meta.url)) + '/**'] }, proxy: { '/ws': { target: `ws://127.0.0.1:${process.env.GAME_SERVER_PORT || 8080}`, ws: true }, '/api/album': { target: `http://127.0.0.1:${process.env.GAME_SERVER_PORT || 8080}` }, '/api/gone': { target: `http://127.0.0.1:${process.env.GAME_SERVER_PORT || 8080}` }, '/health': { target: `http://127.0.0.1:${process.env.GAME_SERVER_PORT || 8080}` } } },
  // the game, the sound lab where its recorded horns and engines are listened to (soundlab.html), the people lab (peoplelab.html) and the clothes lab (clotheslab.html)
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rollupOptions: isSsrBuild ? undefined : { input: { main: 'index.html', soundlab: 'soundlab.html', peoplelab: 'peoplelab.html', clotheslab: 'clotheslab.html' } },
  },
  // the longest test takes 2 s alone, and three times that while other sessions keep the machine busy
  test: { environment: 'node', include: ['tests/**/*.test.ts'], testTimeout: 20000 },
}));
