# Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server (http://localhost:5173) |
| `npm run fetch-map` | Fetch the street data of the played area from Overpass into `data/map/osm.json` (`-- --area city`: the wide area, in pieces, every answer kept) |
| `npm run bake-map` | Build the world from `data/map/` and cut it into cells in `public/map/` (runs by itself before `dev`, `build`, `test` and `check`; `-- --area city`: the wide map, into `scripts/.cache/map-baked/`) |
| `node scripts/fetch-districts.mjs` | Bake Sofia's neighbourhoods from one Overpass request into `src/data/districts.json` (`--offline` from the kept answer) |
| `npm run fetch-entrances` | Bake where the supermarkets' real doors are into `src/data/shopEntrances.json`: one Overpass request (its answer kept), matched to the branches of the baked wide map (`npm run bake-map -- --area city`, or its folder given) |
| `node scripts/fetch-sights.mjs` | Bake Sofia's sights (monuments, lakes, rivers, metro, the districts, parks, squares, peaks) from two Overpass requests into `src/data/sights.json` and `docs/sights-inventory.md` (`--offline` from the kept answers) |
| `node scripts/fetch-sight-facts.mjs` | Bake what each monument's card tells (the beginning of its, or its person's, Bulgarian Wikipedia article; else its inscription and what OSM and Wikidata map of it) into `src/data/sightFacts.json` and `docs/sight-facts.md`, every answer kept in `scripts/.cache/wiki/` (`--offline` from them) |
| `npm run fetch-imagery` | Bake aerial tiles (minimap, Tab map) into `public/imagery/`, and the parked cars and tree crowns found in them into `data/map/` (`-- --offline` to rebuild from cache) |
| `npm run fetch-places` | The places import into `server/.cache/places/` (on the server: README, *The places store*; `-- --offline` rebuilds from `raw/`, `-- --budget N`) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run test` | Bake the map, then Vitest: architecture rules, file sizes, data, world, quest logic |
| `npm run check` | typecheck + tests + build (the pre-commit hook) |
| `npm run smoke` | browser smoke test of the core loop, screenshots in `.smoke/` (`-- --headed` to watch, `-- --seed 7` another city, `-- --only phone,shared` some of it) |
| `npm run loadtest -- --players 6` | step the shared world with players who drive about and time every step and its parts (`--map scripts/.cache/map-baked/sofia`: the city; `--routes`: what a route costs); `npm run bots -- --url ws://…/ws`: the same over real lines to a running server, as the players feel it, pacing themselves as a browser does |
| `npm run showroom -- octavia,golf` | photograph vehicles side by side in `.smoke/showroom/`, for tuning how cars look |
| `npm run verify` | `check`, then `smoke` if the change needs it (rule 10; `-- --why` only says, `-- --smoke` / `-- --fast` decide; skipped while another smoke run goes on, `-- --wait` to wait for it): run before calling any change done |
| `npm run write-paper` | The daily paper as the server writes it each night, on this machine: keeps the day's news, and from 23:00 (or with `--date YYYY-MM-DD`) Claude writes the issue into `server/.cache/daily`, where `npm run server` finds it; `--news-only`. Needs the city's bake (`scripts/.cache/map-baked/sofia`) and the key in `.env.local`; costs one to three dollars, and its log says what each answer cost. A trial of another writer or editor than the paper's own (`HANDS` in `scripts/writers/daily/write.ts`): `DAILY_WRITER=<model>:<effort>`, `DAILY_EDITOR=<model>:<effort>`, with `DAILY_DIR` and `DAILY_STATE` set to folders of the trial's own |
| `npm run news` | Print what the server would tell in the game's Discord and Viber now, had it told nothing before (`scripts/whatsnew/`); sends nothing. With `DAILY_DIR` set to a folder of issues, the day's missions too |
| `npm run story-art -- <name> [<name>...]` | Draw the story's pictures named in `scripts/art/pieces.ts` anew into `public/art/`, listed in `src/data/artFiles.json` (portraits first: the scenes are given them). Needs `GEMINI_API_KEY` in `.env.local`; about $0.13 a drawing; look at each before the commit |
| `npm run news-picture -- "<scene>"` | Draw the picture of a commit's `Картинка:` line on this machine, to look at it before the commit: `scripts/.cache/news/pictures/trial.jpeg`. Needs `GEMINI_API_KEY` in `.env.local`; about $0.13 each; sends nothing |
| `npm run write-jobs -- write <kind,…>` | The writers' room: Claude writes jobs for kinds of places, an editor fixes them, the program checks them (`plan`, `resume <run>`, `retry <run>`, `recheck <run>`; `--per`, `--budget`, `--month`); reviewed on `joblab.html` under `npm run dev` |
| `npm run build` | Typecheck + production build into `dist/` |
| `npm run build:server` / `npm run server` | Build the game server into `dist-server/` / run it (port 8080: tiles and the shared world on `/ws`, which `npm run dev` forwards to it) |
| `npm run push-imagery` | Put the baked aerial photos in the server's S3 bucket (`AWS_PROFILE=poligona`) |
| `npm run push-radio` | Put the car radio's music in the server's S3 bucket (`AWS_PROFILE=poligona`); nothing is deleted there |
| `npm run diag-logs` | Make the CloudWatch Logs group the browsers' lines go to (each site's `diag` in `server/deploy/sites.json`), kept `diagDays` days, let the machine's role write to it, and put its dashboard (`poligona-diag`) as the code has it (`AWS_PROFILE=poligona`) |
| `npm run players-table` | Make the DynamoDB table of the players each site in `server/deploy/sites.json` remembers (`players`), with point-in-time recovery, and let the machine's role read and write it (`AWS_PROFILE=poligona`) |
| `npm run player-password -- <name> <password>` | Give a player who forgot their password a new one (their progress stays, their devices must type it): the site `main`'s table (`AWS_PROFILE=poligona`; `--site <branch>`, or `--dir <folder>` for one in a folder) |
| `npm run cdn` | Make or bring up to date the CDN in front of the sites that name an `origin` (`server/deploy/cdnConfig.mjs`; `AWS_PROFILE=poligona`); prints the DNS records the names need, never touches the DNS |
| `npm run push-map` | Put the baked wide map (`bake-map -- --area city`) in the server's S3 bucket; the machine switches the sites that play on it over within a minute |
| `npm run build-people` | Turn the rigged people in `scripts/people/people.json` (kept in `scripts/.cache/people`) into `public/people/` (one atlas and one material a body; finger and face bones baked into hand and head); each body's light mesh too, which `node scripts/people/light.mjs` makes again by itself from the built bodies, with no source) |
| `npm run build-sounds` | Cut the game's sounds out of the recordings in `scripts/sounds/sounds.json` (kept in `scripts/.cache/sounds`) into `public/sounds/`; `node scripts/sounds/analyse.mjs <file>` shows a recording's pitch over time |
| `npm run build-radio` | Cut the car radio's songs (`scripts/radio/radio.json`, their files in `scripts/.cache/radio`) into 20-second pieces in `public/radio/` (not in git) and `src/data/radioBanks.json`; `-- <id>` cuts only that one. Needs ffmpeg |
| `npm run build-voices` | List what the police radio has to say (`scripts/.cache/voices/clauses.json`) and pack the recordings found beside it into `public/voices/` and `src/data/voiceBanks.json`. `scripts/voices/record.py` reads the list aloud with a voice model on this machine. Needs ffmpeg |

## Extending smoke

`scripts/smoke.mjs` is the entry: it plays `SCENARIOS` and prints the report, with the slowest
checks. `scripts/smoke/setup.mjs` starts and stops the servers and the browsers and builds the
context. A run takes about a minute.

| File in `scripts/smoke/` | What it plays |
| --- | --- |
| `street.mjs` | boot, a new game, driving, walking, the police |
| `vehicles.mjs` | dents, a motorbike, a plane, the fire engine, frost |
| `story.mjs` | a mission, the hospital, shops |
| `jobs.mjs` | street jobs and their step kinds |
| `views.mjs` | a lorry, the siren, views, map, pause pages, photo mode (`photos.mjs`), day and night |
| `people.mjs` | the rigged people and the people lab |
| `phone.mjs` | the game alone by touch |
| `joining.mjs` | the menu, a guest, the name form, wrong passwords, a server restart, joining by touch |
| `shared.mjs` | two players in one shared world, and one of them back on another device |

**A run is a seed.** `-- --seed 7` plays another city (1 if not given), and a failed run says its
seed: the same one plays it again. `-- --only phone,shared` plays only those files. Each of the
files on the main page prints the mark of its world as it ends (time and randomness): the same
seed and code give the same marks. If they do not, something waited with `until` for what loads.
A scenario that breaks ends only its own line, the others still play.

**Side by side.** `LINES` in `scripts/smoke.mjs` says what plays at the same time. The first five
files share one page and continue from each other's state, so they are one line. Put a step where
its start state holds, and leave the player as the next step expects. `views` closes that page.

**The game alone stands until it is stepped** (`game0` has `steps=hand`): its world moves only
when the script says so, so what happens never depends on how busy the machine is.

| In `ctx` | What it does |
| --- | --- |
| `game(fn, arg)` | runs `fn` in the page, and lets a frame see what it did (each key gets a frame of its own too) |
| `steps(n)` | n steps of the world, at once |
| `play(ms)` | that much of the world's time goes by, and is drawn |
| `until(fn, ms, arg)` | steps the world until `fn` holds |
| `drawn(fn, ms, arg)` | the world stands while something comes by the clock: a file, a worker, a sound, the picture |

`hands(page)` gives the last three for another page. The **shared world runs by the clock** on its
server, so there wait for what must come (`waitForFunction`, up to `PATIENCE`), and press again
until it is done (`pressUntil`, `clickUntil` in `players.mjs`).

**Add a step** to the file that fits. Drive the game with a real key or touch, wait for the
outcome, then call `check(name, ok, detail)` once, with what was measured as the detail.

- Never `waitForTimeout` and then look: wait for the outcome itself. The limit is for what never
  comes, so a long one costs a good run nothing.
- The street is alive. Check what the step is about, and nothing that a passing car, an
  achievement's prize or another fire may change.
- Functions given to `game`, `until` or `evaluate` run in the page. They see nothing of the
  script, so pass values as the argument.
- `until` and the local `wait` helpers do not throw on a timeout. The `check` after them must
  read the result.

**Add a scenario** as a new file that exports `async (ctx) => {}`, and add it to `SCENARIOS` and
`LINES`.

- Take what it needs from `ctx`, never from module state.
- Open a page of its own with `ctx.browser`, or with `ctx.device(options)` when several play at
  once (a browser each: pages of one browser wait for each other's graphics), call `watch(page)` on it so its errors count, and
  close it with `shut`. Use `game0` for the game alone.
- `await ctx.openWorld(name)` gives a shared world of its own: a game server with its own players,
  its page (`url`), `health()`, `log` and `restart()`. `playersOf(ctx, world)` has its players join,
  drive and press. Never share a world between scenarios that play side by side.
- Something every scenario needs goes in the context in `setup.mjs`.

**On a Mac the pages draw with its graphics chip** (`--use-angle=metal`). Drawn by the processor,
as elsewhere, a page takes four cores and makes some 4 frames a second. It then falls behind the
shared world, so expect a slower run there.

Keep the entry at `scripts/smoke.mjs`: a run finds other runs by that path. `npm run verify`
counts all of `scripts/smoke/` as the core loop.

**Runs queue** across worktrees (`scripts/smoke/queue.mjs`), because the shared
world runs by the clock and two runs at once slow each other down. `npm run verify` never joins the queue: while another run goes on it skips
smoke (`runningSmoke`) and the change is merged on `check` alone. Each leaves a mark with the time it joined in the temporary folder
(`poligona-smoke-<pid>`), and the earliest goes first, then the lowest pid.

- A run with child processes is at work, and everyone waits for it, whatever its version.
- A run with no mark and no children is an older version that waits for everyone. It is passed
  over once two looks, 5 seconds apart, find it idle. Nothing is ever stopped or timed out.
- Older versions that wait only for one another stay so until someone ends them.
- All runs need the same `TMPDIR`, or they take each other's waiting runs for older versions.
