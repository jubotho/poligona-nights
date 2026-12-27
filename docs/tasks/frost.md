# Frost: snowballs and frost blasters that freeze, never hurt

The owner's decision of 2026-12-20 (`docs/decisions.md`, **Frost, not weapons**): the
player throws snowballs and shoots frost blasters that chill and freeze people for a
few seconds. Nobody is hurt, nobody falls, there is no blood and no firearm: a blaster
looks like a toy of ice and glass, a shot is a visible ball or bolt of ice, a frozen
person is an ice statue that shivers and shakes it off ("бррр!"). Five stages, each
its own commit (or a few), verified and merged into `main` on its own, in this order.
An agent picking this up after a break reads this file, `git log --grep Frost`, and
goes on with the first stage not marked done.

## The model (all stages)

- **Cold, not hits.** A body (`Player`, `Npc`) has `frost` (`entities/frost.ts`):
  `cold` 0..1, `frozen` seconds left, `immune` seconds left. A hit adds cold; cold slows
  (speed × `1 − FROST.slow · cold`); cold reaching 1 freezes for the shot's `freeze`
  seconds; a frozen body stands still (its pose holds), then thaws and is `immune` for
  `FROST.immune` s, so nobody is frozen again and again. Cold drains by itself
  (`FROST.thaw` a second) once not hit for a moment. A frozen player breaks out sooner
  by pressing jump / interact (each press `FROST.breakOut` s off).
- **Shots are the server's.** A shot (`systems/Shots.ts`, `g.shots`) is a ball or bolt
  flying from where it was fired: a snowball on an arc, a blast straight. The world that
  steps (the game server, a game alone) fires them from the held `fire` command (it
  knows where each player aims: `StepCmd.look`), flies them, stops them at walls, and
  decides what they hit. A browser is told a shot once, when it is fired (`ShotRow`),
  flies it itself for the view (it is ballistic: nothing to correct), and is told where
  it burst (`ShotEnd`). Nothing a browser runs on ahead fires or hits.
- **What a thrower is, is data** (`src/data/frost.ts`, `THROWERS`): kind (`throw` arc /
  `blast` straight), shots a second, held for automatic or not, speed, range, cold a hit,
  freeze seconds, pellets and their spread, a load and its reload, a zone (a bomb), its
  look and sound, its price. Engine code never names one.
- **Who may be frozen.** People on the street and police officers, by the player; the
  player, by police officers (stage 3); other players only when both play with ice
  (stage 5). Freezing a passer-by or an officer is a crime (`CRIMES`): a star, as
  taking a car. People react comically: "Ей!", a shiver, "Бррр!".
- **Machines.** A shot bursts on a car and does nothing to it until stage 4.

## Stages

1. **Snowballs and freezing** — DONE. Everyone has snowballs (`snowball`
   in `THROWERS`): held `fire` (left mouse, R; the phone's ЛЕД button on foot) throws
   them along where the player looks, a load of 6 refilled one by one. Frost on people
   and players, the slow, the freeze, the thaw, the immunity, breaking out; civilians
   flee, `freeze_civilian` / `chill_officer` crimes. Told over the line: shots as born
   and burst, a body's frost as one number (`ice`: under 1 its cold, 1 + seconds left
   frozen), the player's own in `Me`. Drawn: flying shots and frozen people's ice shells
   as instanced meshes (`render/three/Frost3D.ts`, one draw call each), a snow puff where
   one bursts (`fx`), the screen's frost at the edges and the break-out bar
   (`render/hud/FrostHud.ts`). Sounds synthesised (throw, burst, freeze, thaw). Stats:
   `frost.thrown`, `frost.hit`, `frost.froze`, `frost.cops`, `frost.frozen`, `frost.players`.
   Smoke: throwing at a person freezes them.
2. **Frost blasters, in a shop** — DONE. Снежинка (a pistol's pace, "пуф"), Виелица (rapid,
   "та-та-та", small cold each), Лавина (a spread close up), Айсберг (slow, far, a long
   freeze), Снежна бомба (thrown, freezes all in a circle). Bought in a shop (`SHOPS`,
   the action `giveItem`), the player's arsenal (the one in hand, each one's load) on the
   `Slot` (`game/Arsenal.ts`), the ones they have in their inventory (`game/Inventory.ts`),
   kept in the save; switch with Q (the
   phone: a button) as an intent `arm`, or by a thrower's card in the inventory. The HUD
   shows the one in hand and its load.
3. **Police with frost, protections, achievements** — DONE (`POLICE_FROST`, `GEAR`, the group ЛЕД). officers on foot throw at a
   wanted player they see, from two stars (`FROST.police`: shorter freezes); frozen, the
   arrest bar fills as on foot. Protections, sold: термо яке (less cold a hit), грейка
   (thaws twice as fast), ръкавици (cold does not slow your own throwing), горещ шоколад
   (a cup: the intent `warm` thaws you at once; a phone button while frozen). Kept in the
   save. Achievements for the stats of stage 1 and these (funny names).
4. **Ice on the road** — DONE (`ICE`, `systems/Ice.ts`; Айсберг and the snow bomb). a snow bomb (and a blaster shot on asphalt, rarely) leaves an
   ice patch (`systems/Ice.ts`, `g.ice`): cars on it lose grip and slide, in the very
   physics browsers run on ahead (so patches are told: born and gone). Айсберг on a car
   freezes its engine for a few seconds. Police cars spin out: machines against machines.
5. **Playing with ice together** — DONE (pause → ЛЕД and ГОНЕНИЦА, `systems/FreezeTag.ts`; a round is started from the pause screen by one who plays with ice, with everyone near who does). a switch on the pause screen, "ИГРА С ЛЕД" (kept in
   the save, told in the player's row, a snowflake by their name): players freeze each
   other only when both have it on. Then **Гоненица на замръзване**: a round started
   near a mark in a park, the players with ice play near it split into two teams; a
   frozen player stays frozen until a teammate touches them; a team all frozen loses
   (`systems/FreezeTag.ts`, the world's: it involves several players).

## Rules each stage keeps

- Fixed step, `g.rng` only, nothing that cannot be serialised (frost is numbers).
- Phones: every new command has a button (`TOUCH_BUTTONS`), a phone aims where it looks.
- Every word in `TEXT`; the Ново: line of each commit in Bulgarian.
- `npm run verify`; a smoke step for what the player can do.
