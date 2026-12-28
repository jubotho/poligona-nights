# Product rules (details in `docs/decisions.md`)

- **Recognisable.** People who live there, their kids first, must recognise their
  district: prefer real data (Google's city, OSM streets, block numbers, street
  names, aerial photos) over invented detail.
- **Fun for 13 and up, never violent to people.** The players are teenagers from 13
  and adults: the game must be fun and cool, never sterile. Machines may fight
  machines (cars ramming each other in a race or an arena, one day a battle in the
  air), but a person is never hurt: nobody is run over, hit or killed, there is no
  blood, no firearm and nothing that looks like one, and none of the brutality of the
  big crime games. What may be shot at a person is frost: snowballs and toy-like frost
  blasters that chill and freeze for a few seconds, a comic ice statue that shakes it
  off (`docs/tasks/frost.md`); freezing a passer-by brings a star, never a reward, and
  players freeze each other only when both chose to. The police chase, freeze and
  arrest, a crew's cars only tail you, moving cars pass through people like ghosts.
  Only the player can end up in hospital, by staying in a burning car. The armed game
  is in git tag `v1.3.0`; never bring back its weapons or violence against people.
- **What you must find can be reached.** Whoever and whatever a quest, a job or the paper
  sends a player to is in the open and easy to walk to, never in trees, a wood or a place
  Google's city makes a trap of.
- **Bulgarian.** Every word the player reads is Bulgarian, in `TEXT`
  (`src/data/text.ts`), the story data or a commit's `Ново:` lines. Code, comments,
  commits and docs are English;
  credits for map data and imagery stay as their owners write them.
- **Small.** Only Google's city with first and third person. The top-down and tilted
  views and our own drawn city are in git tag `v1.2.0`; do not bring them back unless
  asked. Google's trees stay as they are.
- **Everything merged into `main` is told in Viber and in Discord, at once.** Each new task, also
  one no player sees, has a `Ново:` line and under it a `Подробно:` line. As its build is ready the
  server posts them in the Viber channel „poligona.net“ and the Discord's `#новини`, says that a
  restart is coming in about three minutes, and then restarts (`scripts/whatsnew/`,
  `server/deploy/deploy.sh`). `Ново:` is short (the start screen shows it). `Подробно:` is for people
  who like to read what is new: two to four plain, lively sentences (at most 450 characters) that
  say what it is, where it is found and how it is tried on a computer and on a phone; no code
  words, nothing about how it was made.
- **Every piece of news has a picture, always in the one style.** A graphic-novel cover with bold
  black outlines; deep purple shadows, magenta from one side and cyan from the other, blazing amber.
  Its spirit is the game's: post-communist Sofia, panel blocks, a nineties neighbourhood-boss air, on
  the thin line between sarcasm and cool. It looks badass first; the joke is one dry absurd detail
  that everyone in it takes dead seriously, never a funny face. Mean tuned cars of invented design,
  with no badge, are its stars wherever cars belong, and are never forced in elsewhere. The words are
  `STYLE` in `scripts/whatsnew/picture.ts`, never changed for one picture.
  The scene is always new: the commit's `Картинка:` line names the hour and season, an unusual place
  in or round Sofia, an unusual camera and what happens. The hour and the season change from picture
  to picture (not always night), the palette never does. Never an example picture given to the model
  (it copies it). Nobody is asked which one they like: the server draws, looks it over, posts.
- **By night the 3D world wears the pictures' palette.** Brutal cyberpunk: walls lit magenta from
  the west and cyan from the east, the same neon low over the horizon, a wet road that mirrors it
  and draws the lamps' pools out, violet in the dark, amber under the lamps; whole streets lit
  magenta, cyan or violet by their lamps, and neon signs over the real pharmacies, bars, banks
  and pawnbrokers (one dry word each: „ЗЪБИ“ over a dentist); cars and people take
  the same light (`LOOK` in `src/data/look.ts`). The day, the sunrise, the sunset and the night's
  stars stay as they are. A trial on the branch `claude/art-vibe`, played on mp.poligona.net
  (the branch `multiplayer`), and not in `main` until the owner says so.
- **The daily missions are not what's new.** The paper's new issue goes to the same two places in a
  post of its own, once a day in the morning, with one picture of all five missions together, and
  is never mixed with what was made in the game.
- **Phones too.** Every feature works by touch (a button in `src/data/phone.ts`, a
  smoke phone step for a new one); a phone plays in third person only.
- **Ours first, by judgement.** As a rule of thumb, what the player's browser loads
  comes from our own server (poligona.net on our EC2): the page, Google's 3D tiles (kept
  on its disk the first time anyone asks for one), the aerial photos, and likely what
  comes next (places, their photos, the game). Keeping and serving things ourselves is
  usually better: faster for players, fewer billed calls, nothing secret in the page.
  It is not absolute: weigh each case soberly (cost, size, how fresh it must be, how
  much code it adds) and say why when you choose otherwise.
- **Licences are the owner's.** Licences and terms of use (Cesium ion, Google's tiles,
  the imagery, any data) are the owner's to handle: never research, raise or warn
  about them, nor add steps for them to a plan: they are a settled question. We only
  write code.
