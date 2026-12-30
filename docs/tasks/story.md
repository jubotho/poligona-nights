# The story: Act 1, from the block to the service desk of another planet

The owner's plan of 2026-12-30 (`docs/decisions.md`, **The story of Act 1**). The main line
leaves Poligona booth by booth, shows one by one what the game can do, and ends at a desk in
another star system. All of it is **Act 1**: more acts follow, so its end must leave a door
open. Seven chapters, each its own merges, in this order. An agent picking this up after a break
reads this file, `git log --grep "Act 1"`, and goes on with the first chapter not marked done.

## The idea

The invasion of the aliens turns out to be a maintenance bill, and the journey across the galaxy
is a trip to a desk to contest it. Everyone takes it dead seriously: that is the joke (the one
dry absurd detail of *product*, never a funny face).

- **Сандо Киборга** wanted the playground between the blocks (the five missions of Poligona).
  He is only a middleman: he sold it ahead as a launch pad.
- **Мелън Дъск** (the owner's name), a foreign investor, bought it: his company is „Спейс Кекс“
  ЕООД, his prototype pickup the СайбърДраг. He starts as the opponent and ends as the man with
  the rocket: he owes the same people.
- **Сивите** are the real power, a company: Зета Ретикули-ЕООД. They do not conquer, they
  invoice. Every entrance in Sofia gets a bill for "interstellar maintenance"; complaints are
  made in person, at a desk, on their planet. So the block flies.

Сивите are collectors, never an army: nobody fights them and nobody is hurt.

## The rules of the line

- **It shows the game.** Each chapter tries and reveals features through the story: a vehicle
  at work, a way to move, a verb. A feature that is new is built as an engine piece of its own
  first (its own verified commit), then a mission uses it.
- **A booth for a neighbourhood.** A chapter rings on a new booth; the player drives there the
  first time and jumps afterwards (`game/Line.ts`).
- **One reveal a chapter**, so there is a reason to answer the next booth.
- **A choice in every mission**, small, leaning to one of three sides: the neighbourhood, the
  deal, or Дъск's money. The last choice is free; who comes along and how it ends is told by the
  earlier ones (`remembered`, `recalls` in `src/data/quests.ts`).
- **Painted.** Every mission has its cover and its end, every character a face, in the one
  style (*a painted picture of the story* in extensions).
- **Names are asked.** Every new name a player reads is the owner's (*product*): collect what a
  mission needs and ask before writing it. The names here are his or were in the game already.
- **No alcohol**, and nothing named after a real armed group. A real person is never a character.
- Real places, looked up on the map for each mission (a stop, a hospital, a hall), in the open.

## The chapters

| # | Where · booth | What happens | Shows | New engine pieces |
| --- | --- | --- | --- | --- |
| 1 | Полигона, the airport (in) | Сандо Киборга wants the playground. | cars, a plane, a taxi, a search, a chase | none |
| 2 | Дружба · the stop „Езерото“ | Мира Папагала catches a signal from a strange booth. Дъск's batteries smoke in the lake, his company cars are towed, Сивите are photographed for the first time. Reveal: Сандо sold the playground ahead. | the fire engine's cannon, the tow truck's crane, a motorbike, a photo | none |
| 3 | Младост 1; Мусагеница | Дъск's engineers go by bus; Кирчо Малкия sells false "space vouchers", is raced and caught, and changes sides. Reveal: an unpaid invoice in Дъск's office; he owes too. | a bus with passengers, a race, a walk in someone's steps, frost | none |
| 4 | Студентски град; Дианабад | The rocket's engine must pass its inspection: a lorry, a queue, five clerks and one "who knows someone". Сивите wait in the same queue. Сандо shuts Студентски град with containers; a tank loaded with snow from the ice rink knocks them down. | a lorry with a trailer, asking round and choosing, the tank | a tank that fires huge snowballs |
| 5 | Изток, Борисовата градина | A helicopter finds the antennas of Сивите on the roofs; a parachute onto their terrace. Reveal: the price list, and where the desk for complaints is. The 747 brings the heat shield, dropped over Анди's yard. | a helicopter, a parachute, the big plane | a helicopter; a load dropped under a parachute |
| 6 | Цариградско шосе | The block decides to fly. Сандо shuts the boulevard with diggers and tow trucks; a saucer left on its hazard lights by the Mall clears the way, and everyone boards. | everything at once | a saucer; a rocket |
| 7 | space | The Moon: a panel block at a sixth of gravity, its lift out of order. Mars: a blue parking zone and a race for Дъск's fine. Зета Ретикули: the hall of desks, and three ends. | low gravity, other worlds | three worlds of our own (the last built, and the largest) |

The three ends: баба Пена at the microphone, and Сивите leave out of shame; the deal with Сандо,
and a free parking place for ever; or Дъск buys the planet, it fails in a day, and the player
wakes by a booth that rings again.

Chapter 1 as built: the taxi's passenger gets out at the hotel, not by the pizzeria (done).

## Chapter 2: Дружба

The hook: Мира Папагала catches a call meant for a man of Сандо's on the booth by the lake; the
player answered, so Дъск's people take them for that man, and the whole chapter is worked "for"
Дъск by mistake. The lake is not on the map as water, so nothing stands in it. The fisherman and
the old man with the garage have no names (рибарят, дядото), and a painted face each.

1. **„Потоп в Дружба“** (`druzhba_flood`, written): the fire engine from the boulevard by the stop
   „Езерото“, Дъск's refrigerated trailer of batteries burning on ul. Tirana by the south shore,
   put out with the cannon in two minutes; the fisherman who saw it all; two stars for "wetting
   someone else's investment without a permit". The choice, before the fisherman: the truth to
   the neighbourhood (plain end), or silence for Дъск's money (`hush`, paid more). With it the
   booth Дружба is the player's.
2. **„Паякът на справедливостта“** (`druzhba_tow`, written, given by Дончо the courier): a tow
   truck by бл. 61, the СайбърДраг (`cyberdrag`, a car of its own) before the old man's garage by
   бл. 70, lifted in a minute and forty before the city's tow truck comes; two stars for "breaking
   the order of lifting". The choice, before the old man: Анди's yard in Poligona (far, plain
   end), or back to Дъск's people on the lake shore (`dusk`, near and paid more). Either way the
   crate in its bed holds a sign: „Стартова площадка Полигона“.
3. **„Снимка за Фейсбук“** (`druzhba_photo`, written, given by Мира): Жоро, who photographs
   everything, saw Сивите first and runs along the lake; caught, he says where and lends his
   scooter. Their grey van by бл. 75 is photographed and followed on the scooter to two more
   entrances (бл. 70, бл. 61): at each they read from a tablet and stick a bill on the door. The
   choice, back before Жоро, is where the picture goes: the group „Забелязано в Дружба“ (plain
   end), Дъск (`dusk`) or Сандо (`sando`). Сивите are only seen: nobody goes near them. The van
   leaves for Младост 1, where the next booth rings.

## Done

- Chapter 1.
- Chapter 2, all three missions, with their covers and the faces of Мелън Дъск, the fisherman,
  Дончо, the old man and Жоро. The old men and Жоро wear bodies of their own (`wears`).

## To mind

- Google's trees stand over many kerbs of Дружба that the map calls open (the boulevards most of
  all). A place of a mission is looked at in Google's city before it is written: the open ones
  so far are ul. Tirana by the lake, ul. Gen. Stoyan Stoyanov by бл. 70 and ul. Kapitan Dimitar
  Spisarevski by бл. 61.
- The city's tow truck of mission 2 is a clock, not a truck: nothing comes when the time runs out.
- Сивите have no bodies yet: in mission 3 only their van is in the world, and what they do at the
  doors is told by Мира and Жоро. Chapter 3 needs them standing there (two people of their own).
- Chapter 3 starts with a booth in Младост 1, outside the district's map: its tests take the
  city's map, or the booth waits with a `fallback` as the others do.
- The news' picture check (`LOOK` in `scripts/whatsnew/picture.ts`) calls a tank a weapon and
  refuses the drawing, three times, and the news then go out bare. Before the tank of chapter 4
  it must be taught that this one throws snowballs; until then no scene names a tank.
