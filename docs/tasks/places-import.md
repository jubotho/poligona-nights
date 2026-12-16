# Task: every real place, in full, on our server

Status: prepared, not started. Owner's request (2026-12-16): "с пълната информация от
данните да измисля начин да генерираме яки куестове … изтегли всичко, вкл снимките …
ако имаме снимки и телефони … може да е полезно дори в истинския живот … за куестовете
можем да показваме истинска снимка … място ще имаме колкото си искаме … можем да правим
и транслитерация дори да го няма на български език".

What the game knows today: `docs/places-inventory.md` (2110 places, 178 kinds, only
the tags `KEEP_TAGS` in `scripts/fetch-map.mjs` keeps). No opening hours, phones,
websites or photos.

## Goal

One store of every place in the played area (`src/data/mapArea.json`), as full as we
can get it, kept on our server (`poligona-game`, EC2 Frankfurt, see the
`multiplayer` branch), so that jobs can be built on what a place really is, and a job
can show a real photo of the place it sends you to.

## Sources (fetched once, raw responses kept, never refetched for what we have)

1. **OpenStreetMap, every tag.** One Overpass query over the bbox for all nodes and
   ways with `amenity|shop|office|tourism|leisure|craft|healthcare|public_transport`
   (and buildings with `addr:housenumber`), `out tags center`. New fields wanted:
   `opening_hours`, `phone` / `contact:phone`, `website` / `contact:website`,
   `email`, `contact:facebook|instagram`, `image`, `wikimedia_commons`, `wikidata`,
   `description`, `diet:*`, `takeaway`, `delivery`, `outdoor_seating`, `drive_through`,
   `payment:*`, `wheelchair`, `check_date`, `addr:*`. The baked game map stays as it
   is (it is the geometry); this is a second, richer file keyed by OSM id.
2. **Google Places (New)**, matched to OSM: Nearby Search over a grid that covers the
   bbox (one call per cell and type group), then Place Details with only the fields we
   use: `displayName`, `primaryType`, `types`, `location`, `nationalPhoneNumber`,
   `websiteUri`, `regularOpeningHours`, `rating`, `userRatingCount`, `priceLevel`,
   `editorialSummary`, `photos`; then Place Photos for up to N photos a place. A place
   Google knows and OSM does not is kept too (`source: 'google'`).
3. **Wikimedia Commons**, for places whose OSM tags name an image or a Commons file.

Matching OSM ↔ Google: same kind group, within 40 m, names equal after
transliteration and normalisation (or Google's name containing OSM's brand). Unsure
matches go to a review list, not into the store.

## What is stored

- `raw/`: every response as it came (Overpass JSON, Places JSON, photo originals):
  the import can always be rebuilt offline from it (`--offline`, like the imagery).
- `places.sqlite` (see *Server*), one record a place:
  `id` (OSM `n123` / `w123`, or `g<placeId>`), `kind` (OSM value), `kindWord`
  (Bulgarian, from a table in `src/data/`), `name` (Bulgarian, transliterated if it
  had none), `nameOriginal`, `brand`, `operator`, `cuisine[]`, `street`,
  `houseNumber`, `level`, `x`/`y` (game metres from `mapArea.json`'s origin),
  `hours` (parsed into a weekly table, so "open at 23:40 on a Sunday" is one lookup),
  `phone`, `website`, `rating`, `ratings`, `price`, `summary`, `photos[]`
  (`{ file, width, height, author }`), `sources[]`, `updated`.
- `photos/`: each photo resized to `320` and `1024` wide, WebP, named by place id;
  in S3, served at `/photos/<id>-<n>-<size>.webp` (see *Server*).

## Transliteration and words

- Latin names get a Bulgarian reading at import: the reversed official Bulgarian
  transliteration (`sht → щ`, `zh → ж`, `ts → ц`, `ch → ч`, `sh → ш`, `yu → ю`,
  `ya → я`, …) plus an override table for brands that are read otherwise
  (`McDonald's → Макдоналдс`, `dm → дм`, `Lidl → Лидл`). The table is data
  (`src/data/`), the original name is kept.
- Every one of the 178 kinds gets its Bulgarian word (today only 16 have one, in
  `PLACE_WORDS` in `src/data/jobs.ts`); the table moves to its own data file.

## How the game uses it (later tasks, each its own commit)

- The job generator reads the richer places through the same `PlaceSource` interface
  (`systems/JobGenerator.ts`), so templates can ask for `cuisine: 'pizza'`,
  `open: true` (by the game clock), `brand`, `hasPhoto`, a rating. The simulation keeps
  only ids, kinds and hours (seeded, serialisable); photos are view-only.
- The offer dialog shows the place's photo beside the giver's portrait (a HUD
  widget, loaded only when shown; nothing breaks when the server cannot be reached).
- Without the server (offline, `?places=off`, tests) everything falls back to the baked
  map, as jobs work today.

## Steps

0. A places provider interface under `JobGenerator` / `Places` (the baked map today),
   its own commit on `main`; it can go first, before the server merges.
1. `scripts/places/` (Node): `osm.mjs`, `google.mjs`, `commons.mjs`, `match.mjs`,
   `translit.mjs`, `photos.mjs`, `build.mjs`; each caches its raw responses and
   resumes; a rate limit on every source; one command, `npm run fetch-places`
   (`-- --offline` to rebuild from `raw/`). Runs on the server.
2. Tests: transliteration cases, hours parsing (`Mo-Fr 09:00-20:00; Sa 10:00-14:00`,
   `24/7`), matching on a fixture, every record in bounds with a Bulgarian name and a
   kind word.
3. `server/places.ts` at `/api/places/...`, photos at `/photos/...` (see *Server*).
4. A summary like `docs/places-inventory.md` for the full store, for the owner to
   design quests from.
5. CLAUDE.md: a row in the extension-point table, rule 7 extended to these sources.

Done: the store holds every place of the inventory and more, most with a Bulgarian
name, hours where any source has them, a photo for the places Google or Commons has
one; a rebuild from `raw/` makes the same store; `npm run verify` passes on `main`.

## Server (agreed with the multiplayer session, 2026-12-16)

- **Wait for the `server` branch to merge into `main`** and build on it. Until then do
  not touch `server/` (`main.ts`, `tiles.ts`, `deploy/`), `vite.config.ts`, the
  `package.json` scripts `build:server` / `server` / `check`, the Google tiles code, or
  the server sections of README, CLAUDE.md and decisions.md. `scripts/fetch-map.mjs`
  is ours.
- **Store:** SQLite through Node's built-in `node:sqlite` (no new dependency) at
  `/var/lib/poligona/places.sqlite` on the EC2 disk; raw responses beside it.
- **Photos:** in S3, not on the instance disk: a prefix in the private bucket made for
  the aerial imagery (or our own bucket); the instance role `poligona-game` reads it.
  Served at `/photos/...` by Caddy (from disk, synced from S3).
- **API:** inside the same Node server, a module `server/places.ts` wired like
  `server/tiles.ts`, at `/api/places/...`. Caddy routes from `server/deploy/sites.json`.
- **Import:** a separate run on the EC2 (a script or a systemd timer) that writes the
  SQLite file, never in the request path.
- **Keys** (Google Places): in AWS Parameter Store under `/poligona/...`, read at start,
  never in the page or in git.
- **Jobs on the server:** once multiplayer lands, the headless `Game` decides jobs and
  clients get the job plus a photo URL in snapshots; until then the client generates
  them. So `JobGenerator` / `Places` get a small provider interface first (today the
  baked map, later the server's places), deterministic from `g.rng`.
