# Poligona Nights

A fun open-world driving game for players from 13 up and adults that runs in the
browser, set on the **real street and building layout of Poligona, Sofia** and a
kilometre around it on every side
(about 3.2 × 3 km, including parts of Mladost, Druzhba and Slatina; the area is
`src/data/mapArea.json`). The 3D world streams in 200 m cells around the camera.
Drive Tsarigradsko Shose, answer the ringing phone booth, outrun the police through the
panel-block yards and work your way through the missions. Cars may knock into cars,
but no person is ever hurt: there are no weapons and no blood, the police only arrest,
and cars pass through people.

- **Built to be recognised by people who live there**: real building footprints,
  aerial photos as ground and rooftops, block numbers on the roofs, street names on
  the road.
- **Third person or first person** (Three.js): a game starts in third person, `V`
  switches to first person and back. A phone plays in third person only.
- Vite + TypeScript (strict) + Vitest. One runtime dependency: `three`.
- Characters, vehicles, effects, UI and all sound are procedural.
- Real OpenStreetMap geometry (real streets, buildings, street and landmark names),
  built once into a world and cut into cells (`npm run bake-map`); a player's browser
  holds only the cells round them
- Fixed 60 Hz simulation with interpolated rendering
- Content (vehicles, people, dialogs, missions) lives in `src/data/`

Map data © OpenStreetMap contributors (ODbL). Aerial imagery © Esri, Maxar,
Earthstar Geographics.

## Setup

```bash
npm install
npm run dev          # http://localhost:5173
```

The district's street data is committed (`data/map/`), and `npm run dev`, `build` and
`check` bake it into the map's cells by themselves (`public/map/`, build output), so no
network access is needed to play. To refresh the street data from OpenStreetMap:

```bash
npm run fetch-map              # one Overpass request, writes data/map/osm.json
npm run fetch-map -- --offline # re-process the kept answer, no network
```

If the baked map is missing at runtime the game makes a single live Overpass request,
and if that fails too it generates a procedural district.

### The map

The world is built once, by the bake (`npm run bake-map`: streets joined into one
network, each bridge's deck a level of its own with the ends it is come onto, parking,
street lamps), and cut into cells 400 m a side: `index.json` and one
file a cell. The game server reads them all; a player's browser asks our server
(`/api/map/...`) only for the cells round its player and lets go of the ones left
behind, so the map can grow to a city without the page growing with it.

The district (`bbox` in `src/data/mapArea.json`) is the map in git: tests, `smoke` and
a fresh clone play on it. The wide map (`city` there: Sofia inside the ring road) is
too big for git, so it is made on a computer and handed to the machine:

```bash
npm run fetch-map -- --area city   # its streets, in pieces, a pause between; every answer is kept
NODE_OPTIONS=--max-old-space-size=12000 npm run bake-map -- --area city
AWS_PROFILE=poligona npm run push-map   # to S3; the machine switches to it within a minute
```

What the bake works out lives only in the bake: after a change to it (as when bridges
became levels) bake the wide map again and push it, or the sites that play on it keep the
old world. A newer bake can be read by the game before the change, so push it first.

All of Sofia inside the ring road (327 km², 82 000 streets, 102 000 buildings) is 2134
cells, 58 MB (20 MB compressed); the bake takes 10 s and wants 3 GB of memory, the game
server starts on it in 7 s and holds about 1 GB.

A site whose entry in `server/deploy/sites.json` has `"map": "sofia"` plays on it
(`heapMb`: the memory its server may use); without a pushed map it plays on the
district its own build baked. The aerial photos, the photographed parked cars and the
tree crowns cover the whole wide area too (`npm run fetch-imagery -- --area city`, below),
its cars and crowns kept in `s3://…/bake/<name>/` for the next city bake.

### Aerial imagery

The photos are not in the repository. Bake them once (about 1,100 small tiles, ~50 MB
on disk including the cache):

```bash
npm run fetch-imagery              # download missing tiles, then rebuild everything
npm run fetch-imagery -- --offline # no network: rebuild from scripts/.cache/imagery
```

All of Sofia (`-- --area city`): about 140,000 tiles, ~4 GB, its crowns and cars written
next to the city's streets in `scripts/.cache/map/<name>/` for `npm run bake-map -- --area
city`. It runs on the game server (the disk is there; `--raw`, `--out`, `--map-data` put
the files under `/var/lib/poligona`), says how far it is every 30 s and in
`progress.json` beside the downloads, and finds crowns and cars a piece at a time. On the
machine (two cores, at the lowest priority): about 45 minutes to download, 2.3 GB,
then an hour to find 2.8 million crowns and 315,000 cars. How it was run:

```sh
W=/var/lib/poligona/imagery-bake   # the scripts, mapArea.json and jpeg-js copied in src/; map/osm.json the city's
systemd-run --unit poligona-imagery-bake --uid poligona --gid poligona -p Nice=19 -p IOSchedulingClass=idle \
  --working-directory $W node src/scripts/fetch-imagery.mjs --area city --raw $W/raw --out $W/out --map-data $W/map
aws s3 sync --exclude '*.json' $W/out s3://<bucket>/imagery   # the tiles, then out/manifest.json last
```

Then `map/cars.json` and `map/canopy.json` to the Mac (beside the city's `osm.json` in
`scripts/.cache/map/sofia/`), `npm run bake-map -- --area city`, `npm run push-map`.

The script downloads each tile once into `scripts/.cache/imagery`, then writes to
`public/imagery/`:

- colour-balanced tiles for five zoom levels plus `manifest.json` (the provider
  encodes every tile separately; without balancing the ground looks like a patchwork),
- `canopy.json` — tree crowns found in the photos, so trees stand where they really stand,
- `surfaces.json` — streets the photos show to be dirt tracks, so they are not
  painted as tarmac.

`manifest.json` also holds two hand-tuned values that survive re-baking: `offset`
(metres to shift the photos so they line up with the street data) and `lean`
(how far a rooftop is displaced in the photos per metre of building height, used
to pull each roof back over its footprint).

Without `public/imagery/` the game still runs, with procedural ground and roofs.

### Google's 3D city

The city on screen is Google's Photorealistic 3D Tiles. The page asks only our own
server for them (`/v1/3dtiles/…`, `server/tiles.ts`): it keeps every tile on its disk
for good and fetches one it does not have through Cesium ion (Google's own Map Tiles
API refuses them to projects billed in the EEA), or with a Map Tiles API key. The token
never reaches the page. On your machine `npm run dev` does the same with the token in
`.env.local` (git-ignored, never commit it), keeping the tiles in `server/.cache/tiles`:

```bash
CESIUM_ION_TOKEN=...
# or GOOGLE_TILES_KEY=...  (the older VITE_ names still work in development)
```

A session is opened only when a tile is not on the server's disk, and used for 2.5
hours. The browser also keeps the tiles it got for 30 days (`public/google-tiles-sw.js`,
needs HTTPS or localhost). With `?google=off` the game plays on a plain ground.

### The game server (AWS EC2, Frankfurt)

Everything is served by one machine, `poligona-game` (t4g.large, Amazon Linux,
Node 22), in the game's own AWS account (AWS CLI profile `poligona`), reached through
AWS Session Manager (no SSH). Caddy gives each site https
and serves its page; a Node server per site (`npm run build:server`,
`dist-server/main.js`) answers the tiles and runs the shared world (`/ws`). Sites are branches,
listed in `server/deploy/sites.json` (branch, host, port). A site with a `filesPort` runs
two processes: the world's, and one it starts for the tiles, the places and the map
(`server/files.ts`), so that a player filling their view with tiles never stops the world
for the others; `/health` says `"files":"own process"`.

- **A CDN in front.** A site that names an `origin` in `sites.json` is reached through
  CloudFront: the site's host is the CDN's (its nearest edge to the player answers, in
  Sofia too), and the CDN asks the machine on `origin`. It keeps an answer as long as the
  machine's Cache-Control says, at most `cdn.maxDays` (a week); an answer that says
  nothing is checked with the machine each time, and the line to the world (`/ws`) goes
  straight through. The machine is asked with the viewer's headers, all but Host, and
  CloudFront's own word for who they are (`CloudFront-Viewer-Address`, country, city,
  network). `AWS_PROFILE=poligona npm run cdn` makes it or brings it up to date
  from `sites.json` (the certificate, the cache policy, the distribution) and prints the
  DNS records the names need: the origin's A record to the machine, the certificate's
  validation record, and the host as an alias of the distribution. To take a site off
  the CDN again: point its host back at the machine.
- **Deploying is a push.** Every minute the machine fetches each listed branch from
  GitHub; when one moved it builds it, switches to the new build and restarts its
  server, and rewrites Caddy's config (`server/deploy/deploy.sh`, timer
  `poligona-deploy`). `journalctl -u poligona-deploy` shows the builds.
- **The token** is in AWS Parameter Store (`/poligona/cesium-ion-token`, encrypted);
  the machine reads it, the page never has it.
- **The players** the server remembers (a name, its password's hash, their progress) are in
  DynamoDB: the table a site names as `players` in `sites.json` (`poligona-players` for
  poligona.net), in `region`. `AWS_PROFILE=poligona npm run players-table` makes it (paid by
  the request, kept from deletion, point-in-time recovery for 35 days) and lets the
  machine's role (`machineRole`) read and write it, nothing more. A site with no `players`
  keeps them in a folder of its own (`/var/lib/poligona/players/<branch>`), and so does a
  server run locally (`server/.cache/players`). `/health` says where (`kept`) and how many
  writes failed. A player's progress is written every minute while they play, when they
  go, and when the server stops (a deploy).
- **The players' albums** (the pictures they take) are files on the machine's disk, a folder a
  player in `/var/lib/poligona/album/<branch>` (`ALBUM_DIR`; `server/.cache/album` locally), served
  at `/api/album` to that player alone (`server/album.ts`). There is no copy of them elsewhere.
- **What every browser measures of itself** (frames, CPU and GPU, memory, requests, tiles,
  the line; its device; the player; and who sent it: the address, user agent, country and
  city) comes every 5 s a browser to `/api/diag` and goes to CloudWatch Logs, the group a
  site names as `diag` in `sites.json` (`/poligona/diag`), a stream a server process
  (`<branch>/<machine>/<started>`), kept `diagDays` days. `AWS_PROFILE=poligona npm run
  diag-logs` makes the group, lets the machine's role write to it and puts the dashboard
  `poligona-diag` (CloudWatch → Dashboards, eu-central-1; the site picked at its top):
  frames, load, memory, stalls, requests by kind, Google's tiles, the line to the server,
  the quality step, the slowest devices, the players, phones or computers, systems, where
  from, the builds in the browsers, the newest lines. It is written in
  `server/deploy/diagDashboard.mjs`: change it there and run the command again, since a
  change made in the console is lost the next time. Each widget is a Logs Insights query run
  whenever the dashboard is opened, paid by the bytes it reads, so a shorter time is cheaper.
  Ask your own in Logs Insights, e.g. the slowest devices of the last hour:
  `filter fps < 30 | stats avg(fps), count(*) by device.gpu, device.model | sort avg(fps)`.
  The server takes so many a minute, from everyone and from one address, and writes at
  most `DIAG.log.perDay` bytes a day (`src/data/diagnostics.ts`). `/health` tells how many
  lines came, were written, wait or were dropped (`diag`).
- **The aerial photos** are not in git: `AWS_PROFILE=poligona npm run push-imagery` puts the
  baked `public/imagery/` in the server's S3 bucket, and the machine brings them down
  within the hour.
- **The car radio's music** is not in git either: `AWS_PROFILE=poligona npm run push-radio`
  puts `public/radio/` in the bucket, and the machine brings it down within the hour.
- **A wide map** is not in git either: `npm run push-map` puts a bake in the bucket
  (`map/<name>/<its id>/`), and the machine brings it down whole before it switches the
  sites that play on it over (*The map* above).
- **How the shared world is doing:** while anyone plays, the server writes a line every
  ten seconds (`server/metrics.ts`): how long its steps took (16.7 ms is all a step
  has), how late its timer came, steps of the world's time lost, the collector, the
  parts of the step that cost most, and for each player their line's round trip, how
  early their steps of commands came (`early 1..3`: at worst just in time), how many
  came too late for their step and how many of those held other keys than the server
  went on with (only those are seen, as the own car put right), and how often the
  browser was so far off that its steps were tied to the world's anew. A step over
  40 ms gets a line of its own at once, with its parts, and so does a collection that
  stopped the world that long. The full collection of memory (half a second on a city)
  is kept for when nobody plays (`server/collector.ts`: `world: memory collected in
  full`), which needs node started with the switch there (a server started without it
  says so in its first lines) and `outside=` in the line, the buffers, standing still
  while people play. Read them with
  `journalctl -u poligona@main --since -1h | grep world:`; the last line's numbers are in
  `https://poligona.net/health`. To put it under load: `npm run loadtest -- --players 6
  --map <a baked map>` steps the world as the server does and times it, and
  `npm run bots -- --url wss://<site>/ws --players 6` plays players over
  real lines and tells how evenly the world reached them.
- **Trying the shared world locally:** `npm run build:server && npm run server` in one
  terminal, `npm run dev` in another (it forwards `/ws` to port 8080), then ОБЩ СВЯТ in
  the menu of two tabs, each with a name and a password of its own (НОВ ИГРАЧ the first time).
- **A new machine:** first boot `server/ec2-userdata.sh` (Node, Caddy). Before the
  first deploy bring over what lives only on the disk: the places store
  (`/var/lib/poligona/places`, the import's paid answers: `aws s3 sync` from the old
  disk to the bucket's `places/` and back down) and Caddy's certificates
  (`/var/lib/caddy/.local/share/caddy`, or Caddy asks for new ones before the DNS
  points at it). Then `CONTROL_BRANCH=main bash server/deploy/install.sh` from a
  checkout of the repo (again whenever that file's units change: a deploy does not
  rewrite them). To keep the address (the DNS and the Google key's IP
  restriction), move its Elastic IP to the new machine.

### The places store

Every real place of the area (OSM's every tag, Google's photos, hours, phones and
websites, Commons' photos) is imported once on the server into one SQLite file and
served by it: `/api/places/near?x=&y=&r=&kind=&group=`, `/api/places/place/<id>`,
`/api/places/all?page=`, `/api/places/meta`, and how far the import's last run is,
`/api/places/progress` (`server/places.ts`), photos at
`/photos/<id>-<n>-<320|1024>.webp`. The page never asks Google, Overpass or Wikimedia.
What the store holds: `docs/places-store.md`.

- **Where:** `/var/lib/poligona/places/places.sqlite`, every answer the sources gave in
  `places/raw/` beside it (never asked again; `raw/log.jsonl` lists every call), the
  photos in `/var/lib/poligona/photos`; the photos, `raw/` (Google's originals with it)
  and the store also in the imagery bucket (`photos/`, `places/`).
- **A run** (as `poligona`, on the machine; Google's key works only from there):

  ```bash
  sudo systemd-run --unit poligona-places-import --uid poligona --gid poligona --working-directory /tmp \
    /usr/bin/node --no-warnings /opt/poligona/sites/main/current/server/places/main.js \
    --data /var/lib/poligona --budget 6000 --upload --summary /var/lib/poligona/places/summary.md
  journalctl -u poligona-places-import -f
  ```

  OSM is asked over the whole city (`city` in `mapArea.json`) in pieces, ten seconds
  apart, kept in `raw/osm/<city>/`; a piece no Overpass server gives is asked on the next
  run (`osmMissing` in the meta). Google is asked only over the district. `--area
  district` takes OSM over the district alone. While it runs, `progress.json` beside the
  store (`/api/places/progress`) tells the phase, how many of its items are done and the
  calls made.

  The machine runs it by itself on the 2nd of each month with `--dollars 0`
  (`poligona-places-monthly.timer`, from `install.sh`): only Google's free calls, so each
  month brings hours, phones and photos for about a thousand more places at no cost.
  It stops at `--budget` calls and when this month's Google calls would cost more than
  `--dollars` (20) above the free ones; the next run goes on from there. `--refresh` asks
  again what is older than `refreshMonths`; `--offline` rebuilds the store from `raw/`.
  Overpass refuses AWS addresses at times: then fetch OSM's answer elsewhere
  (`npm run fetch-places -- --no-google`) and copy `places/raw/osm/overpass.json` over.
- The daily paper (`poligona-daily.timer`, set by `deploy.sh` from `daily` in `sites.json`): every
  hour it keeps the newspapers' headlines, from 23:00 in Sofia it has Claude write tomorrow's issue
  into `/var/lib/poligona/daily`, and the world takes it at midnight without a restart. Its key is
  Parameter Store's `/poligona/anthropic-api-key`, in a file only root reads. What it did and what
  it cost, answer by answer (tokens read, cached, written and thought, and the writer's share
  against the editor's): `journalctl -u poligona-daily`; the sums by issue and month:
  `/var/lib/poligona/daily-state/ledger.json`. To take an
  issue back: rename `<date>.json` to `<date>.off` (so it is not written again) and restart the
  site, which goes back to the issue before it; to stop it all: remove `daily` from `sites.json`.
- The news in Discord and Viber (`news` in `sites.json`). What's new: when a merge into `main` is
  built, `deploy.sh` posts the `Ново:` and `Подробно:` lines not told yet, waits `restartMinutes` and
  only then switches and restarts (a version that tells nothing does not wait):
  `journalctl -u poligona-deploy`. The paper's missions: a post of their own from `paperFrom`
  o'clock in Sofia, by `poligona-news.timer`, every hour, which also tries again what a place did not
  take: `journalctl -u poligona-news`; now: `systemctl start poligona-news`. Each post's
  picture is drawn by Gemini (about $0.13) and kept in `/var/lib/poligona/news/pictures`. The secrets
  are Parameter Store's `/poligona/discord-news-webhook`, `/poligona/viber-news-token` and
  `/poligona/gemini-api-key`, in files only root reads; what was told is kept in
  `/var/lib/poligona/news`. To stop it all: remove `news` from
  `sites.json`.
- **A new machine:** `aws s3 sync s3://<bucket>/places /var/lib/poligona/places`, then a
  run with `--offline`.

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run test` | Unit tests (projection, spatial hash, nav graph, quest machine, dialogs, real-map anchors) |
| `npm run build` | Typecheck + production bundle in `dist/` |
| `npm run preview` | Serve the production bundle |

## Controls

| Key | Action |
| --- | --- |
| `W A S D` / arrows | Move on foot · drive (throttle, brake / reverse, steer) |
| `Shift` | Run (held) |
| `Space` | Jump on foot · handbrake drift in a vehicle |
| Mouse | Look around |
| `F` or `E` | Get in / out of the nearest vehicle · answer a phone booth · talk |
| `Tab` | Full-screen tactical map — drag to pan, scroll to zoom, click to set a GPS waypoint |
| `T` | Skip to the next part of the day (sunrise → day → sunset → night); the clock also runs on its own, 5 min of day and 5 of night |
| `V` | Switch between third and first person (remembered; a game starts in third) |
| `H` | Horn |
| `M` | Mute audio |
| `Esc` / `P` | Pause, controls and stats |

In dialogs: `Space` / `Enter` / click advances, `1`–`4` or a click picks an answer.

### On a phone or tablet

The game notices a touch screen (try it on a computer with `?touch=1`), plays in
third person only and draws its own controls; hold the phone sideways.

| Where | What |
| --- | --- |
| Left thumb, in a car | `◀` `▶` steer (slide between them) |
| Right thumb, in a car | `GAS`, `BRAKE` (then reverse), `DRIFT`, `HORN` |
| Orange `GET OUT` | Leave the car |
| Left thumb, on foot | A stick that appears where you touch: walk |
| Big button, on foot | What you can do here: get in, answer a phone booth, talk |
| Drag anywhere else | Look around |
| Minimap | Tap: the map (drag, pinch to zoom, tap = waypoint, `✕` closes) |
| `❚❚` | Pause |

While you play, the screen does not dim (in menus and paused it may again). On
Android the game fills the screen when play starts. On an iPhone, *Share → Add
to Home Screen* gives it the whole screen and keeps the 30-day tile cache (in a
Safari tab, Safari clears it after 7 days without a visit). A phone draws the city a
little less sharp and holds fewer tiles in memory (`GOOGLE_3D.phone`), so the
browser does not close the page; the cache itself is the same 30 days.

## How it plays

- **Missions** start at a ringing phone booth, one for a neighbourhood (pink GPS arrow,
  pink blip on the minimap; a booth turns green once a mission it gave is done). Each call is a branching conversation: accept, negotiate a 25% bonus,
  ask for a tip (marks a place on your map) or decline.
  1. *Tsarigradsko Boost* — take a coupe from The Mall, shake two stars, deliver it.
  2. *Beton's Jet* (only on the city's map) — take a private plane from Sofia airport, fly low
     over Poligona, land it in a field and get clear before it burns out.
  3. *Yellow Cab Hustle* — borrow a yellow taxi, collect a courier at the Gabco
     post office, keep ahead of the two saloons tailing you, drop him at Liguria.
  4. *The Block Fund* — talk Kiro “Kyufteto” off Petar Protich into giving the
     block’s money back (kindly, or with a little shame for a bonus), then bring it
     to Bai Stoyan.
  5. *Midnight Escape* — trip the alarm at the BNB print works, grab the getaway
     van, stay out of handcuffs for 45 seconds, vanish to the safehouse.
- **Wanted level** (1–5 stars): taking cars needs witnesses; police hunt your *last
  known position*, so breaking line of sight and moving on is how you escape. The
  stars blink while the search clock runs. More stars bring more police cars; the
  police never shoot, they box you in and arrest you.
- **Fun for 13 and up, never violent to people** (owner’s decisions, 2026-12-15 and
  2026-12-18): the game is for teenagers and adults and should be fun, not sterile.
  Machines may fight machines (cars ramming cars, one day planes against planes), but
  nobody is run over, hit, shot or killed: no weapons, no blood, and your car passes
  through people like ghosts. The armed game of v1.3.0 lives on in that git tag.
- Progress (cash, completed missions, stats) saves to `localStorage`.

## Project layout

`AGENTS.md` is the way into the code: the workflow, the rules and where each kind of
change starts. `docs/decisions.md` says why. In short:

```text
AGENTS.md        the entry for every coding agent, with links to the rest
docs/            architecture/ (rules, conventions, extension points), guides/ (how to add things), decisions.md
scripts/         fetch-map, fetch-imagery, map/ (bake the real district), writers/, smoke, verify, showroom
data/map/        the district's street data, photographed cars and tree crowns (what the bake reads)
public/          map/ (the baked cells, build output), imagery/ (aerial photos, baked), people/, sounds/, voices/, radio/ (music, not in git)
server/          the game server: the shared world, tiles, places, players, deploy/ (sites, CDN, Caddy)
src/main.ts      bootstrap + fixed 60 Hz loop, interpolated render
src/Game.ts      the shared world: entities, systems, step order, spawning
src/data/        all content and tunables (vehicles, people, story, text, phone, views)
src/core/        EventBus, InputManager, Camera, AudioSynth, SaveSystem, math (Rng)
src/world/       OSM → world: parser, nav graph, anchors, parking, map loading
src/entities/    Player, Vehicle (with bikeRide, flight), Npc (AI brains)
src/systems/     the world's behaviour: physics, traffic, police, quests, dialogs
src/game/        one player (Slot), one concern per file, and Actions (the story's verbs)
src/net/         the line between browser and server: snapshots, mirror, prediction
src/render/      three/ (Google's city, our actors, cameras), hud/ (2D HUD widgets)
tests/           architecture rules, file sizes, data, world, quests, netcode
```

## Adding content

Most content is a new entry in `src/data/`. The guides go step by step, with real examples,
the tests that check them and how to see the result:

- [Story missions, street jobs and new objectives](docs/guides/story-and-jobs.md)
- [Vehicles: a new model or a new type](docs/guides/vehicles.md)
- [Checklist: AI, shops, achievements, HUD, multiplayer](docs/guides/gameplay-checklist.md)

Everything else that can be added is in
[docs/architecture/extensions.md](docs/architecture/extensions.md). Run `npm run verify` when done.

### The writers' room: jobs written by Claude

The small jobs people on the street ask for (`JOB_TEMPLATES`, `src/data/jobs.ts`) can be
written by Claude ahead of time, never during play. The key is read from `.env.local`
(`ANTHROPIC_API_KEY=…`; in a worktree, the main checkout's) and goes nowhere but Anthropic.

```bash
npm run write-jobs -- plan                         # the kinds of places, how many, their jobs so far
npm run write-jobs -- write pharmacy,bakery,playground --per 4
```

A run asks a writer for `--per` jobs a kind of place, in one Message Batch (half price), then
an editor, who is told what the program found in each draft (`scripts/writers/check.ts`: the
game's names only, Bulgarian, nothing for under 13, made often enough on the district's map)
and fixes or drops it (a writer's answer that is not valid JSON goes to the editor as it
came, to repair). Written jobs never send anyone where drink is the point (`WRITERS.noKinds`).
A run may cost at most `--budget` dollars (5) and a month `--month` (25), counted in the
main checkout's `scripts/.cache/writers/ledger.json` for every worktree together (a batch
still running counts as the most it may cost); every answer is kept in its
`scripts/.cache/writers/raw` and never asked again, and the runs are kept beside them, so
the review page of any checkout sees them all. A batch that is not done within `--wait`
minutes (60) is picked up later with `npm run write-jobs -- resume <run>`; `retry <run>`
asks again what failed in it; `recheck <run>` checks a run's jobs again after the game
changed.

Then `npm run dev` and open http://localhost:5173/joblab.html: each job as a player meets it
(who asks and where, the ask, every step with its real place and how far, the lines said),
every line the player may read of it (the samples show one of each list), with the editor's
score and the program's findings. 👍 puts it and the people it brings in
`src/data/writtenJobs.json`, which the game reads (`src/data/written.ts`), with the run it
came from (a job of another run with the same id is refused, never replaced); commit that
file. `tests/writtenJobs.test.ts` holds every kept job to the same checks, and
`tests/jobs.test.ts` to every job's.

### Where the game starts, and the family car

`playerStart` and `starterVehicle` in `src/data/world.ts` are anchors like any other.
The game opens behind the wheel on бул. „Цариградско шосе“, in one of the top cars listed
in `starterVehicle.vehicles`, picked at random for each player. That car belongs to the player:
driving off in it is not a theft, the ambient traffic never clears it away, and after a
wreck the same car is parked in the same place once nobody is looking. The 3D camera looks
north, so keep the start beside a tall block, not straight north of it, or the game
opens on a see-through building.

## Debugging

Open `http://localhost:5173/?solo=1&google=off` under `npm run dev`: the game alone, with no
server and no Google tiles. In the shared world the server decides, so what you change in the
console there does not last. The console has `__game` (the world), `__me` (your player),
`__renderer` and, in the shared world, `__client`:

```js
__me.wanted.setLevel(3)                 // instant heat
__me.quests.start('tsarigradsko_boost') // false if it is not unlocked or another quest runs
__game.world.stats                      // what was loaded from the map
__renderer.stats                        // vehicles and people drawn this frame
for (let i = 0; i < 600; i++) __game.step(1 / 60) // ten seconds on
```

Useful in the address: `?seed=123` (the same randomness again), `?touch=1` (a phone's controls),
`?quality=2` (hold a quality step), `?solo=1&steps=hand` (the world stands until `__game.step`), `?people=0` (boxes for people), `?imagery=off` (no aerial photos).
Each guide says how to see what it adds.
