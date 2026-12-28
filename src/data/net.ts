/**
 * The other players in the shared world, in grey: an arrow round the screen's centre to
 * each, with their name and how far (none nearer than `near` m: their name is over them
 * there), and a dot on the minimap (held at its rim) and on the Tab map (named). At most
 * `max`, nearest first.
 */
export const PLAYER_MARKS = { max: 20, near: 14, color: '#a9adb6' };

/**
 * The players the game server remembers (`server/players.ts`): a name and the player's own
 * password, `password.min` to `password.max` small Latin letters and digits (a–z and 0–9: the
 * same on every keyboard; capitals typed are taken as small), made by НОВ ИГРАЧ (never with a
 * password anyone would try first: digits alone, one or a short run of letters or digits over
 * and over, a run of the alphabet, the digits or a keyboard's row, the name itself, also as
 * `latin` letters, or one of `common`, nor one of those with digits before or after it) and
 * let in by ВХОД with it. A player starts from nothing: nothing of a
 * browser's comes with a new name.
 * Their progress, and where they are (`game/Whereabouts.ts`), is kept on the server, written
 * `keepEvery` seconds while they play (one player a second: up to `NET.maxPlayers` of them,
 * each within about `keepEvery`; at once after a mission, an achievement or a car), when
 * they go and when the server stops. Each of the `devices` a name was last let in on gets a
 * key of its own, which lets it in again without the password.
 *
 * No name is ever shut: a wrong password slows down only the address it came from, whose
 * next try at a password is taken `slow[n]` seconds after its nth wrong one (the last from
 * then on), until it has tried none for `forgetMinutes`.
 *
 * A save, as JSON, stays under `saveBytes`: it is kept whole in one row of the store
 * (DynamoDB takes 400 KB a row; it is kept gzipped).
 */
export const PLAYERS = {
  password: { min: 6, max: 12 },
  common: [
    'password', 'passwort', 'parola', 'parolata', 'iloveyou', 'obicham', 'monkey', 'dragon', 'letmein', 'football', 'futbol',
    'sunshine', 'princess', 'welcome', 'master', 'secret', 'shadow', 'superman', 'batman', 'pokemon', 'minecraft', 'fortnite',
    'roblox', 'bulgaria', 'sofiya', 'poligona', 'nights', 'levski', 'cskasofia', 'google', 'facebook', 'qwerty', 'qwertz',
  ],
  /** Bulgarian letters as Latin ones (the official way): a name in Cyrillic, as it would be typed for a password. */
  latin: {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p',
    р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sht', ъ: 'a', ь: 'y', ю: 'yu', я: 'ya',
  } as Record<string, string>,
  /** Latin letters and digits that look like small Cyrillic ones: a guest's name written in them is still a guest's (`isGuestName`). */
  lookAlike: { a: 'а', b: 'в', c: 'с', e: 'е', h: 'н', k: 'к', m: 'м', o: 'о', '0': 'о', p: 'р', r: 'г', t: 'т', x: 'х', y: 'у' } as Record<string, string>,
  slow: [0, 1, 2, 4, 8, 15, 30],
  forgetMinutes: 15,
  devices: 8,
  keepEvery: 20,
  saveBytes: 256 * 1024,
  /**
   * Playing as a guest (ИГРАЙ КАТО ГОСТ): the server gives a name of `TEXT.net.guestPrefix` and
   * `digits` digits (more when those are hard to find free) and keeps the guest's progress as
   * a player's, known by this device's key alone; one that has not played for `days` days is
   * forgotten (its row: the store's own expiry). An address makes at most `perAddress.count`
   * new guests in `perAddress.minutes` (a school's Wi-Fi is one address).
   */
  guest: { digits: 4, days: 30, perAddress: { count: 20, minutes: 10 } },
};

/** How the shared world travels between the game server and the players' browsers (`src/net/`). */
export const NET = {
  /** Snapshots of the world each second, to each player (the server steps at 60 Hz). */
  snapshotHz: 30,
  /** The largest message the game server takes from a browser (bytes): a second of steps is a few KB, and joining brings no save. */
  maxMessage: 64 * 1024,
  /** Snapshots between telling a player what changed of their stats (`net/statsTold.ts`). */
  statsEvery: 15,
  /** Snapshots between telling a player what changed of the others' profiles (`who`; a title chosen, at once). */
  whoEvery: 60,
  /**
   * Others (players, cars, people) are drawn this many seconds in the past, so there are
   * always two snapshots to move them smoothly between.
   */
  interpDelay: 0.1,
  /**
   * How a browser tells the server's time (`Mirror`): from when each snapshot came, each
   * moving its guess by `follow` of the difference (an average over about a second: one
   * snapshot that comes late, or a bunch of them after a stall, moves it by almost
   * nothing, so nothing drawn in the past jumps back in time). Snapshots that come
   * within `bunch` seconds of each other were held up together: only the last, the
   * least late, counts. A difference past `jump` seconds is taken at once: a page that
   * slept, a new line.
   */
  clock: { follow: 0.03, bunch: 0.004, jump: 0.5 },
  /** What a player is told about around them, in metres: other players are always told. */
  reach: { vehicles: 300, people: 130, pickups: 300 },
  /** Most players in the shared world at once. */
  maxPlayers: 16,
  /** Where a shared world lets its players skip the hour (`Game.freeHour`): at most once in so many seconds, for all of them together. */
  hourSkipEvery: 1,
  /** Longest name, in letters. */
  nameMax: 18,
  /** A player the server has not heard from this long (seconds) is let go. */
  idleTimeout: 20,
  /**
   * A page on screen that has heard nothing from the server this long (seconds; snapshots
   * come many times a second) takes its line for dead, and loads again to come back in
   * (`main.ts`): a phone's page frozen in the background is let go by the server, and the
   * word of it may never reach the page.
   */
  silent: 6,
  /** Seconds a browser waits to be let in (the line opened, the name answered) before the form says the world does not answer. */
  joinWithin: 20,
  /**
   * Cars this near a player's browser (metres) are moved on ahead of the server there, in
   * the present, so knocks happen at once (`net/Prediction.ts`); they go back to being drawn
   * in the past past `release`. At most `max` of them, the soonest to touch first (the gap
   * left after `horizon` seconds of closing in: a car coming at you outranks a parked one
   * beside you; one already moved on here counts `stay` metres nearer, so cars near the
   * cut do not flap in and out); a phone moves fewer (`phoneMax`). The same gap decides
   * who is near: a car closing fast is taken from further out, with time to glide in. A
   * line so slow that more than `replayMax` steps wait for the server's word takes it as
   * it is.
   */
  predict: { radius: 80, release: 110, max: 32, phoneMax: 16, horizon: 1, stay: 10, replayMax: 90 },
  /** A correction past this (metres) is a jump to where the server says, not a glide. */
  snapMetres: 6,
  /**
   * A car passing between the past it is drawn in far off and the present it is moved on
   * in near the player changes its time, not its place: at speed that is many metres, and
   * it glides them all (up to this, metres) and never jumps.
   */
  handoffSnap: 40,
  /** How fast a correction glides away in the view (per second). */
  correctRate: 10,
  /** Seconds before contact over which to close a visible gap left by gliding cars. */
  contactLead: 0.25,
  /** Speed limit for ordinary glides (m/s). Cars about to touch can catch up faster. */
  glideSpeed: 12,
  /**
   * A player's steps are tied to the world's: each step of the world plays the next step
   * of their commands, come or not (one that comes after its step is not played late: the
   * server went on with the keys it had, and takes the newest keys from it). A browser
   * may run `commandQueue` steps ahead of the world (room for all the steps of a stall the
   * server makes up, `server/pace.ts`, and then some) and `commandBehind` behind it; past
   * that its steps are tied anew where they now are (ahead: the oldest waiting are
   * dropped), which the player sees as their car put right.
   */
  commandQueue: 24,
  commandBehind: 8,
  /**
   * How far ahead a browser should run: at the worst moment of an uneven line its next
   * step of commands should still be this many steps early. Every step more is input the
   * world feels a step later.
   */
  commandTarget: 1,
  /**
   * How a browser keeps to that (`net/Pacing.ts`): the server tells in every snapshot how
   * early the player's steps came at worst since the last one; the browser takes the
   * least of that over `window` seconds, and when it is under `commandTarget` or more
   * than `spare` over it, runs its own steps `rate` faster or slower than the wall until
   * the difference is made up (`most` steps at a time when gaining: one message held up
   * long must not buy a second of input delay), then waits `settle` seconds past a round
   * trip before it looks again. Clearly behind (`urgent` steps under, `urgentFor`
   * snapshots in a row: a page that lost steps, not a message held up), it does not wait
   * for the window and gains all of it.
   * Running a little faster or slower is never seen; a step dropped or played late is.
   */
  pace: { window: 1, spare: 1, most: 2, rate: 0.05, settle: 0.1, urgent: 2, urgentFor: 6 },
};
