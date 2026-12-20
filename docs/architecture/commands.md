# Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server (http://localhost:5173) |
| `npm run fetch-map` | Fetch the street data of the played area from Overpass into `data/map/osm.json` (`-- --area city`: the wide area, in pieces, every answer kept) |
| `npm run bake-map` | Build the world from `data/map/` and cut it into cells in `public/map/` (runs by itself before `dev`, `build`, `test` and `check`; `-- --area city`: the wide map, into `scripts/.cache/map-baked/`) |
| `node scripts/fetch-districts.mjs` | Bake Sofia's neighbourhoods from one Overpass request into `src/data/districts.json` (`--offline` from the kept answer) |
| `node scripts/fetch-sights.mjs` | Bake Sofia's sights (monuments, lakes, rivers, metro, the districts, parks, squares, peaks) from two Overpass requests into `src/data/sights.json` and `docs/sights-inventory.md` (`--offline` from the kept answers) |
| `node scripts/fetch-sight-facts.mjs` | Bake what each monument's card tells (the beginning of its, or its person's, Bulgarian Wikipedia article; else its inscription and what OSM and Wikidata map of it) into `src/data/sightFacts.json` and `docs/sight-facts.md`, every answer kept in `scripts/.cache/wiki/` (`--offline` from them) |
| `npm run fetch-imagery` | Bake aerial tiles (minimap, Tab map) into `public/imagery/`, and the parked cars and tree crowns found in them into `data/map/` (`-- --offline` to rebuild from cache) |
| `npm run fetch-places` | The places import into `server/.cache/places/` (on the server: README, *The places store*; `-- --offline` rebuilds from `raw/`, `-- --budget N`) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run test` | Bake the map, then Vitest: architecture rules, file sizes, data, world, quest logic |
| `npm run check` | typecheck + tests + build (the pre-commit hook) |
| `npm run smoke` | browser smoke test of the core loop, screenshots in `.smoke/` (`-- --headed` to watch) |
| `npm run loadtest -- --players 6` | step the shared world with players who drive about and time every step and its parts (`--map scripts/.cache/map-baked/sofia`: the city; `--routes`: what a route costs); `npm run bots -- --url ws://…/ws`: the same over real lines to a running server, as the players feel it, pacing themselves as a browser does |
| `npm run showroom -- octavia,golf` | photograph vehicles side by side in `.smoke/showroom/`, for tuning how cars look |
| `npm run verify` | `check`, then `smoke` if the change needs it (rule 10; `-- --why` only says, `-- --smoke` / `-- --fast` decide): run before calling any change done |
| `npm run write-jobs -- write <kind,…>` | The writers' room: Claude writes jobs for kinds of places, an editor fixes them, the program checks them (`plan`, `resume <run>`, `retry <run>`, `recheck <run>`; `--per`, `--budget`, `--month`); reviewed on `joblab.html` under `npm run dev` |
| `npm run build` | Typecheck + production build into `dist/` |
| `npm run build:server` / `npm run server` | Build the game server into `dist-server/` / run it (port 8080: tiles and the shared world on `/ws`, which `npm run dev` forwards to it) |
| `npm run push-imagery` | Put the baked aerial photos in the server's S3 bucket (`AWS_PROFILE=poligona`) |
| `npm run diag-logs` | Make the CloudWatch Logs group the browsers' lines go to (each site's `diag` in `server/deploy/sites.json`), kept `diagDays` days, let the machine's role write to it, and put its dashboard (`poligona-diag`) as the code has it (`AWS_PROFILE=poligona`) |
| `npm run players-table` | Make the DynamoDB table of the players each site in `server/deploy/sites.json` remembers (`players`), with point-in-time recovery, and let the machine's role read and write it (`AWS_PROFILE=poligona`) |
| `npm run player-password -- <name> <password>` | Give a player who forgot their password a new one (their progress stays, their devices must type it): the site `main`'s table (`AWS_PROFILE=poligona`; `--site <branch>`, or `--dir <folder>` for one in a folder) |
| `npm run cdn` | Make or bring up to date the CDN in front of the sites that name an `origin` (`server/deploy/cdnConfig.mjs`; `AWS_PROFILE=poligona`); prints the DNS records the names need, never touches the DNS |
| `npm run push-map` | Put the baked wide map (`bake-map -- --area city`) in the server's S3 bucket; the machine switches the sites that play on it over within a minute |
| `npm run build-people` | Turn the rigged people in `scripts/people/people.json` (kept in `scripts/.cache/people`) into `public/people/` (one atlas and one material a body; finger and face bones baked into hand and head) |
| `npm run build-sounds` | Cut the game's sounds out of the recordings in `scripts/sounds/sounds.json` (kept in `scripts/.cache/sounds`) into `public/sounds/`; `node scripts/sounds/analyse.mjs <file>` shows a recording's pitch over time |
