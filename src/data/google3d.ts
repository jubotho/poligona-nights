/**
 * How Google's Photorealistic 3D Tiles are loaded (render/three/GoogleTiles3D.ts).
 */
export const GOOGLE_3D = {
  /**
   * Where the city comes from: the page asks only our server (`/v1/3dtiles/…`,
   * server/tiles.ts), which keeps every tile on its disk and fetches one it does not have
   * through Cesium ion (`CESIUM_ION_TOKEN` on the server; Google's own Map Tiles API
   * refuses Photorealistic 3D Tiles to projects billed in the EEA), or straight from
   * Google with `GOOGLE_TILES_KEY`. No token or key is ever in the page. `asset` is
   * Google's Photorealistic 3D Tiles in Cesium ion's asset depot; `credit` is shown
   * beside Google's.
   */
  ion: { asset: 2275207, credit: 'Cesium ion' },
  /**
   * The city fades out (dithered) where it comes closer to the lens than `to` metres and is
   * gone under `from`: up close it is a skin photographed from the air, smeared under
   * eaves and in hedges, and from inside it is see-through.
   */
  nearFade: { from: 0.6, to: 1.8, /** what lies this far under the lens (the street at your feet) never fades */ below: 1.0 },
  /**
   * The city is cleared from a box in front of the nearest entrance of ours (metres from
   * the middle of its door on the mapped wall): `into` behind the wall, `out` in front,
   * `half` either side, from `below` under the door's floor to `up` over it. A coarse tile
   * would swallow the porch and its sign; the game's walls stay the map's either way.
   */
  entrancePocket: { into: 0.3, out: 3.4, half: 2.4, up: 4.0, below: 0.5 },
  /**
   * The city is cleared round the vehicle a mission points at while it stands empty (a car
   * to take, a plane on the apron): the photographed city has cars and planes of its own
   * parked in such places, and ours would stand inside one, unseen. A round pocket `grow`
   * times its radius plus `margin` metres wide, from `from` over the ground under it up to `up`.
   */
  targetPocket: { grow: 1.25, margin: 3, from: 0.45, up: 10 },
  // How sharp the city is (`errorTarget`) depends on how fast the device draws: QUALITY
  // in src/data/quality.ts.
  /**
   * How often the tiles are gone through (which are shown, which are asked for;
   * render/three/tilesPace.ts): a pass is a tenth to a quarter of a frame's work, and from one
   * frame to the next it mostly finds what it found. At most `passes` a second while the view
   * stands or goes straight on; at once when the view has turned more than `turn` degrees since
   * the last pass, or gone more than `aside` metres to a side or back (that brings into sight
   * tiles that were out of it: late, they would be a gap at the edge of the picture); none
   * while the view stands and no tile has come in.
   */
  pace: { passes: { computer: 30, phone: 20 }, turn: 0.25, aside: 0.3 },
  /**
   * Tiles that did not come (our server was starting again, the line dropped) are asked for
   * again `after` seconds after they are seen missing; while some still do not come, twice as
   * long is waited each time, `most` seconds at the longest (render/three/tilesAgain.ts).
   */
  again: { after: 20, most: 300 },
  /**
   * Under a bridge (render/three/underDeck.ts, UnderDecks3D.ts): Google's city hangs a dark
   * wall from a deck's edge to the ground, across the street that passes below. The space
   * under a deck is taken out of its picture and our own underside, ground, abutments and
   * piers are drawn there.
   * - The image the city's shader reads: `size` metres a side round the player, `texels` a
   *   side (the terrain's own two metres), moved in steps of `step`.
   * - The city is kept up to `lift` over the ground under the deck and from `slab` under
   *   the deck's top up (a deck is about that thick); a span lower than `least` from ground
   *   to underside is left alone (a bridge's ends, a culvert). The opening is `widen` texels
   *   wider than the deck was measured: a coarse tile hangs its wall a little out (a building
   *   standing there keeps its walls). Where two bridges lie over one spot with their decks
   *   `apart` metres or more from each other, nothing is taken out: the lower one's road is there.
   * - Our shapes: a cross-section every `every` metres; piers in rows `pier` metres apart,
   *   `pierIn` in from the deck's edge, `pierWide` wide, under a span at least `pierLeast`
   *   high, never where a street passes (`pierClear` metres from its edge).
   * - `reach`: what is further than this from the image's middle is not drawn (the fog has
   *   it); within the image, so nothing of ours stands behind a wall still there.
   */
  under: { size: 512, texels: 256, step: 64, lift: 0.5, slab: 1.4, least: 2.2, widen: 2, apart: 1, every: 4, pier: 26, pierIn: 2.6, pierWide: 1.5, pierLeast: 3, pierClear: 1.5, reach: 250 },
  /**
   * Tiles kept in memory: past `max` the least recently seen are dropped, and those out of
   * view are kept down to `min`. A `min` near `max` keeps the tiles the player has turned
   * away from (with 0.6 GB, swinging the view a little made the city ask for some 200 tiles
   * a second; with 0.8 GB, none once it had swung).
   *
   * How much the city needs follows the pixels it is drawn in: a 3024 × 1562 view down a
   * boulevard at the sharpest step uses 1500 tiles, 0.87 GB (700 of them drawn, the rest
   * the coarser ones above them, which the library keeps), and all round it, turning on
   * the spot, 3900 tiles, 2.2 GB. So a computer that says how much memory it has
   * (`navigator.deviceMemory`: Chrome and Edge do, Safari and Firefox do not) holds what
   * `device` gives the largest `gb` it reaches, and any other the plain numbers. For each
   * byte counted here the browser holds about 1.6: 1.2 of graphics memory (the photo's
   * smaller copies too) and 0.45 of the page's (`render/three/tilePhoto.ts`). So no
   * device is given more than a fifth of what it says it has (`tests/tileBudget.test.ts`),
   * and none more than the largest here, whatever it says: how much its graphics card
   * holds a page cannot ask.
   */
  memory: {
    minTiles: 9000,
    maxTiles: 12000,
    minBytes: 0.8e9,
    maxBytes: 0.9e9,
    device: [
      { gb: 8, minBytes: 1.2e9, maxBytes: 1.4e9 },
      { gb: 16, minBytes: 2.4e9, maxBytes: 2.7e9 },
    ],
  },
  /**
   * Google's city drawn coarser than the quality step while its tiles do not fit
   * (render/three/tileBudget.ts), at some 0.55 MB a tile (a 256 × 512 photo), so the memory
   * holds 1500 to 4700 (a 2560 × 1440 screen looking ahead takes 1100 of them at ×2):
   * - when the tiles in view fill more than `over` of `memory` (an open field to the
   *   horizon; on the sharpest step even a street), `settle` seconds apart (twice the step,
   *   at once, when it is `full` already): a full memory made the library throw each tile
   *   away as it loaded and ask for it again, thousands of requests in seconds;
   * - when more than `churn` tiles a second, over `churnSeconds`, are asked for again within
   *   `remember` seconds, at the same detail: turning on the spot, the tiles all round did
   *   not fit, and each turn asked for them all again (on that screen 150 a second at ×1.5,
   *   20 at ×2.5, none at ×3.6).
   * In levels of `level`, `coarser` of them a step, up to `most` times the step's error; a
   * level sharper after `wait` seconds under `under` with no reloads, and a level undone
   * within `relapse` seconds tried again only after twice as long each time, up to `waitMost`.
   */
  budget: {
    over: 0.6,
    under: 0.5,
    level: 1.1,
    coarser: 2,
    wait: 3,
    relapse: 20,
    waitMost: 120,
    most: 4,
    settle: 0.5,
    full: 0.95,
    churn: 3,
    churnSeconds: 2,
    remember: 30,
    /**
     * A tile on its way in is kept this long, seconds, though no frame uses it any more
     * (GoogleTiles3D.keepLoading): the library let go of those first, half-loaded, and turning
     * on the spot asked for each again a turn later (10 a second on that screen at ×3.6, none kept).
     */
    keepLoading: 5,
  },
  /**
   * Tiles decoded at once (geometry and photos), and the threads that unpack geometry.
   * Once the tiles come from the browser's cache, decoding is all that is left: the
   * library's 5 at a time took some 20 seconds to rebuild the district from the cache,
   * so it looked as if it were downloading again (48 / 8: about 5 seconds).
   */
  decode: { jobs: 48, dracoThreads: 8 },
  /**
   * On a phone or tablet (src/core/Device.ts): far less memory, whatever the device says it
   * has, or the browser closes the page (an iPhone allows a tab well under a gigabyte). Only
   * what is held in memory shrinks: the browser's tile cache (`cacheDays`) is the same.
   */
  phone: {
    memory: { minTiles: 2500, maxTiles: 4000, minBytes: 0.2e9, maxBytes: 0.3e9 },
    decode: { jobs: 16, dracoThreads: 4 },
    /**
     * The ground (`terrain` below) over the same square in cells of 4 m, not 2 m: a
     * quarter of the work for each measurement, and the overhead camera keeps coarser
     * tiles round the player. Measured at most once a second.
     */
    terrain: { texels: 160, detail: 320, edge: 16, bump: 2, every: 1 },
  },
  /**
   * Days the player's browser keeps a tile it got from our server before asking again
   * (owner's decision, 2026-12-14; on phones too, "fundamental", 2026-12-15;
   * public/google-tiles-sw.js). Needs HTTPS (or localhost).
   */
  cacheDays: 30,
  /**
   * Our server's own cache (server/tiles.ts). A tile on its disk is kept for good; one
   * that is not opens a session, used for `sessionHours` before a new one is opened
   * (each counts against the plan; Google keeps a session about three hours, and one it
   * refuses sooner is replaced at once). Google's root.json is fetched again after
   * `rootDays`, so newer photos come in.
   */
  server: { sessionHours: 2.5, rootDays: 30 },
  /**
   * The real ground everything we draw stands on (render/three/TerrainMap.ts): the city
   * seen from straight above, `size` metres square round the player, in `texels`²
   * heights, taken at most every `every` seconds when tiles have come in or the player
   * has moved on, and kept. It moves with the player in steps of
   * `step` metres (a whole number of texels), so every measurement lands on the same
   * cells. Tiles round the player are kept loaded as sharp as `detail` pixels across
   * `size` would need. What lies further than `keep` metres from the player is let go:
   * the map can be a city, and its ground is measured again on coming back.
   */
  terrain: {
    size: 640,
    keep: 3000,
    texels: 320,
    step: 128,
    detail: 640,
    every: 0.5,
    /** Texels of smoothing (box radius, applied twice): the photographed ripples go. */
    smooth: 1,
    /** Texels at the image's edge that count for less than the same cells seen further in. */
    edge: 32,
    /** Bumps narrower than 2 × bump + 1 texels are planed off (parked cars, lamp posts). */
    bump: 4,
    /** Metres round building footprints and tree crowns that are never taken for ground. */
    wallMargin: 1.5,
    crownMargin: 1,
  },
};
