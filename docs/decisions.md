# The owner's decisions

What the owner decided, when, and why; newest first. `AGENTS.md` and `docs/architecture/` hold the rules
these became; this file holds the reasons, so a later change can tell a firm
decision from an accident. This is the project's memory: it lives in git, so every
agent on every machine reads the same one.

**Recording a decision.** When the owner decides something about the product or about
how we work, add an entry here in the same commit that acts on it: the date, the
decision, the owner's words when they matter (in Bulgarian, as said), why, and what
it means for the code. When a later decision replaces one, say so in both entries.
Never record secrets, tokens, personal photos or private details of real people:
the repository is public.

## 2026-12-30

**A title is for a whole tab, never for one achievement.** Seeing the list of titles run to 30-40
pages, the owner: "идеята беше да има титла САМО ЗА ЦЯЛ РАЗДЕЛ, не за ВСЯКО ЕДНО постижение". So a
player goes by a tab's title, by „Играч“ or by one given to them. This replaces the line below that
any achievement earned is a title, and the same in 2026-12-18's stage 4; a title of a single
achievement kept in a save is let go as its player comes in. The list shows the titles still to be
earned too, and how far each is (Claude's choice: most players have none yet).

**Titles are chosen from a list, and some are given.** The owner: "ако ти имаш няколко титли …
да можеш да си ги сменяш, ако искаш. Просто отиваш на постижения и горе-дясно можеш да си ги
сменяш всички". The button on the top right of ПОСТИЖЕНИЯ lists them (any achievement earned was a
title still: replaced the same day, above). "Когато направиш всички постижения за пакости, добави титла за него … И за
всички": an achievement for every other one of each tab, and „Играч“ for all there is. Asked one by
one, the names are the owner's: „Господарят на града“, „Скука“ (the road), „Голямата беля“,
„Капитан Облак“, „Зает съм“, „Дружки“, „Съсед на всички“, „Хайде да излезем“, „Пазителят на
историята“, „Вечната зима“ (frost). They pay no cash (Claude's choice: the name is the prize).
„Playtester“ is given by name to one player, `mrmrpoggy` (the owner said MRPOGGY; no such player
was kept, and asked, he chose this one): put on once as they come in, theirs to change.

**Chapters 3 to 5 of Act 1 wait.** With chapter 2 merged and its news told, the owner: "запиши си
подробно какво имаме да правим за глава 3, 4 и 5 защото имаме работа преди това". The plan of the
three chapters is written out in `docs/tasks/story.md` (*Next: chapters 3, 4 and 5*): what each
shows, its missions, the engine pieces that come first, the real places found on the city's map,
and the names to ask him. Nothing of them is built until he says so.

**The names of chapter 2, and its first mission.** Asked, the owner: the three titles of his draft
stay („Потоп в Дружба“, „Паякът на справедливостта“, „Снимка за Фейсбук“), as does the group
„Забелязано в Дружба“; "Фирмата на Мелън Дъск - Спейс Кекс ЕООД"; "Прототипът му, пикапът без
емблема - СайбърДраг"; "„рибарят“ и „дядото“, НО им генерирай картинки": the two have no names and a
painted face each. On the news of the plot, which went out with no picture because its scene named a
tank and the check refused it: "игнорирай липсващата картинка във вайбър", so none was sent after it.
The drawing service had no prepaid credit left that day, so the mission waited on its branch until the
owner added some ("вече има пари") and its cover and faces were drawn (Claude's choice: nothing of the
story goes out without its art, and no news without its picture).

**The story of Act 1.** The owner brought a draft of a main line that leaves Poligona and ends in
space, and asked "От това може ли да стане главна куестова линия?", then "можеш ли да преработиш
сценария по твой вкус спрямо играта и да покажеш първо плота и кварталите, а после да развием
отделните quests". Claude's rework (`docs/tasks/story.md`): one motive in three steps, Сандо Киборга
a middleman, the investor above him, Сивите above both as a company that invoices; a reveal a
chapter; the neighbourhoods in a ring round Poligona. The owner: "одобрявам на 100%, всичко това го
мисли като АКТ 1 защото ще има продължения", "за всичко ни трябва супер готин АРТ и картинки, те са
супер топ с тези промптове", "основната идея да се тестват и разкриват feature-и на играта през main
quest линията остава". This settles who the villain is (**The story is told from phone booths**,
2026-12-29, left it open). His answers on the way, each a rule of the line:
- The draft's title, made of two other games' names, stays a joke outside the game ("съгласен").
- The investor is ours, not a real person: "кръсти го Мелън Дъск". His vehicles are invented.
- "Танк, който стреля огромни снежни топки": a tank is in, as frost, never as a gun.
- "Без АЛКОХОЛ!", and the draft's act named after an armed group is out ("грубо").
- The lines are written in the game's dry voice ("да, съгласен съм").
- "дай избори": a choice in every mission.
- Space comes last, "но ще са малко по-големи".
- "За имена ме питай задължително": every new name is asked of him first (*Names are the
  owner's* in product).

**The taxi's passenger gets out somewhere else.** (owner) "ако клиента, който караме с таксито в една
от първите мисии остава - трябва да е на ДРУГО МЯСТО, защото в Лигурия е БЪГАВО". The street by the
pizzeria lies under a grove, and Google's city makes a wall of it. Doncho now gets out on the forecourt
of the hotel „Новотел“, on the same side of the boulevard, where no crown is within 16 m (Claude's
choice of the place: a real one, where a taxi does set people down). Getting out there still counts.
This replaces **Drop-off at „Лигурия“** (below).

## 2026-12-29

**A nickname is written without quotes.** (owner) "не слагай прякорите в кавички": Анди Реакта.

**The story's people have new names,** the owner's own: Анди Играча → Анди Реакта, леля Руми → Кристал
Клиър, бай Стоян → Големият Брад („на Големия Брад“), Киро Кюфтето → Кирчо Малкия, Мира Сигнала → Мира
Папагала, Бетона → Сандо Киборга (in short Киборга). Their ids in the code stay. The mechanic бай Стоян of
the street jobs is someone else and keeps his name. Entries before this one use the old names.

**The story's picture stands between the paper and play.** (owner) "След логин играчаа вижда вестника,
като натисне ПРОДЪЛЖИ ТРЯБВА ДА вижда СУПЕР ЯКИЯ АРТ на главния куест до който е стигнал FULL SCREEN И
да има дребения текст отдолу с бутон отдолу ПРОДЪЛЖИ", "И чак тогава започва играта". The paper's big
button says ПРОДЪЛЖИ too (it was КЪМ ИГРАТА). A mission chosen from the paper then starts after the
picture. With the whole story done, or a page that only lost its line, there is no picture. On a low
screen (a phone lying sideways) the button stands beside the words, so that the picture stays large
(Claude's choices).

**Three arrows: red, blue, green.** (owner) "рандом куестовете - да бъдат със зелена стрелка, когато го
има", "ВЪЗМОЖНО да има 3 стрелки - основен куест, дневни и рандом", "дневни и рандом са по-трансперантни
стрелките". Red leads to the story, blue to the mission of the paper, green to a job on the street (the
person who has it, then its objective); the beacon and the marker on the maps have the same colour. Still
nobody new comes up with a job during a mission of the paper, but someone who already waits when it starts
goes on asking, and it gives way to their job and starts over after it (Claude's choice). This replaces the
blue arrow to jobs in the older entries.

**The blue arrow is faint.** (owner) "намали цвета на синята стрелка, по-прозрачна, основно трябва да се
вижда тази на Основния куест": it is seen through (`JOB_MARK.sideArrow`), its distance too.

**The story is painted in the style of the news' pictures.** (owner) "art-а, който имаме Е СУПЕР
ДОБЪР. Можем ли да го използваме него за main quest line-a?", and of the samples and the plan to
begin with one mission: "оооооо да, това е СУПЕР ЯКО". Then, seeing it: "черновите са доста по-яки",
"това червено БМВ например е супер", "самолета с дядото и т.н. ЦЕПИ", "купето от мола защо не е
вътре?", so the first drawings are the covers as they were, and all five missions have one. A car
in the story's pictures may look like a real make: that is no reason to draw it again (`makes`).

- **The picture is what matters.** "картинките са супер добри, трябва да ги показваме ясно и
  цялостно, текста не е толкова важен": nothing is cut off a picture or written over it, and the
  words are small, in a strip under it. It replaced a big name over the picture's lower third.
- **The cars are shown more often.** "колите са брутални, трябва по-често да ги показваме": in the
  story's pictures and in the news', a place where cars belong is chosen more often than not.

The style's words are the news' own (`STYLE`), so both stay of one hand. A character is painted once
and given to each scene they are in, so they stay the same person: a portrait on a plain ground is
the one example picture the model is given, for the reason no other is (it copies the street and
the pose). The end is a card and no full screen, because its player may be driving. The pictures
are drawn ahead and kept in git; the game never draws any.

**Nothing holds you on a bridge.** (owner) "премахни всички изкуствени мантинели, които сложи", and
asked which: the invisible walls along the sides of the bridges. They came with the bridges' levels
(2026-12-28, below) and stopped a car 1 m past the carriageway and a person 3 m past it. Now a car or
a person goes over the side and falls to the street, unhurt. The wall under a deck's ends stays: it
keeps cars from driving into the bridge. Straight into `main` without tests, at the owner's word
("направо в мейн без тест").

**The story is told from phone booths, one for a neighbourhood, and they become a way to travel.**
(owner) "main quest_овете трябва винаги да идват от phone booth като от матрицата", "трябва да можеш да
се „телепортираш“ от един phone booth в друг", "със супер яка матрицата стил телепортация и анимация,
зелените символи/букви", "идеята е да можеш по-бързо да се придвижваш между кварталите", "трябва да
отнема една телепортация например 5 секунди, т.е. ако те гони полиция тя да има шанс да те хване",
"засега да е fixed cost - 200$", "phone booth, които отключваш, трябва да са свързани с главната quest
линия", "Main Quest линията трябва постепенно да разширява работата и в съседните квартали - Дружба 1 и
2, Младост 1, 2", "да покажат играта колко неща има… снимане на неща, каране на автомобили със
специален режим на движение", "да имат и разклонения". Mission 2 is to be got at a second, new booth
at the airport, and finishing it opens travel between the two.
Claude's plan, which the owner took whole but for the villain ("със всичко съм съгласен, освен с
Бетона - това е дребна риба на фона на идеите ми", "но стъпка по стъпка"):
- One booth for a neighbourhood; several missions may ring on one. Until now every mission had a
  phone of its own, five of them in Poligona, two 30 m apart: they are one booth now, across the
  street from the Shell, where mission 1 always rang. This replaces **Mission 2 rings by the Zora
  eye hospital** (2026-12-21, below) until mission 2 moves to the airport.
- A booth is a player's own once a mission it gave is done. Nothing is saved for it, so whoever
  played before has theirs at once.
- Every main mission goes the same way: the pager says where the next phone rings, the first time
  the player drives there, afterwards they can jump.
- The jump: 5 seconds at the phone (an arrest on foot takes 1.6 s, so the police have a real
  chance; as built, all five are spent within three metres of the booth, and a step further
  hangs up), $200 taken only as it happens, on foot only (the car stays), picked on the map
  among one's own booths, with a list of their names under it for a finger on a small screen.
  While a mission is played the line is busy. With stars it is allowed: that is the gamble.
- The three older missions of Poligona join the main line in place of staying beside it, and
  the story leaves its district, which replaces **The story stays in its district** for the
  missions to come (the airport's was the one exception); that rule is rewritten in conventions
  when the first of them is in.
- Мира „Сигнала“ is who holds the line. Who the villain is stays open until the owner tells
  his idea.
- The look and the sound are our own in that spirit: falling green Cyrillic, not a copy.
The stages are in the roadmap (*The Line*). Stage 1, the booths as places, is in: `src/data/booths.ts`.

**The jump between booths goes straight into `main`.** (owner) "давай втора стъпка, но направо в
мейн": stage 2 of the plan above, a change to the shared world, is merged into `main` without a
turn on `multiplayer` first. It is `game/Line.ts` (`LINE` in `src/data/booths.ts`). With one booth
there is nowhere to jump, so the part of stage 4 that the owner asked for from the start comes with
it: the airport has its booth, by the small planes, and mission 2 rings there, thirty metres from
the plane it is about (a minute to get in, where it was five to drive across town). This ends
**Mission 2 rings by the Zora eye hospital** (2026-12-21, below). A mission of the daily paper,
which starts by itself and is always there to go back to, does not make the line busy: only a
mission of the story or a street job does. A booth of one's own that rings has both on its card,
the mission first: the district's booth rings through missions 3 to 5, and the line must go from
it all the while. Whoever jumps with stars keeps them, and the patrols are left looking where the
phone is: that is what the gamble of five seconds at the phone buys.

**The jump's look and sound** (owner: "давай етап 3"; from the plan: "със супер яка матрицата стил
телепортация и анимация, зелените символи/букви, същия звук"). Ours in that spirit, not a copy: the
letters that fall are the Bulgarian capitals and a dial's digits, the player is taken apart into
them at the phone, the last second and a half is a flight low over the real streets between the
two booths drawn as green wire, and the sound is a number dialled, a hum that climbs under tones
of data, and a thump with three notes on coming out (`LINE_LOOK`, `render/hud/LineLook.ts`). It
plays within the five seconds at the phone and a moment of coming out after them, so nothing of
the rules changed.

**A home of one's own, with a safe; built a step at a time.** (owner) "помисли как да направим собствено
жилище, което да може да се реконструира, ремонтира като при много други игри: конфигурируемо, с
обзавеждане, предмети, може би стаи, но важното е да можеш да си „депозираш“ парите в това жилище",
and "първа стъпка със сигурност е просто да го има жилището и да можеш да си депозираш парите в
трезор". Of four ways to place it (one place for everyone, several homes for sale, any block of the
city, a caravan) the owner took the first, "A) и стъпка едно", and of the rest: "по-късно ще работим
по следващите стъпки, одобрявам, но стъпка по стъпка": each later step (roadmap, *The home*) waits
to be asked for. So there is one door in Poligona, a flat of their own behind it for each player
(`own` on a room), and a safe whose money no arrest's fine and no hospital's bill takes. It replaces
"No home on the map" (2026-12-16, below): the home is marked on both maps again, now that it is a
place to go to. Claude's choices: the block (бл. 44 on ул. „Иван Абаджиев“: its door looks onto a
street and is some 220 m from Poligona's booth; бл. 9, tried first, opens into the trees of its yard),
the safe with no limit, only the pocket pays in shops, the sums a press moves, and that the money
which comes by itself counts the safe with the pocket (or putting money away would start it again).
The road home is the safe's price: nobody is let in with stars, and the fine is taken from the pocket.

**An arrest costs by its stars.** (owner) "ако полицията те хване: една звезда - губиш 1000, две - 3000,
три - 4000, четири - 6000, пет - 7000" (dollars). It replaces half the cash (2026-12-16, below):
`fine` in `POLICE_RESPONSE`, by the stars at the moment of the arrest. Cash never goes below zero, so who
holds less loses all of it; that part is Claude's choice.

## 2026-12-28

**The supermarkets carry their real emblems, and the maps say what each sign is.** (owner) "сложи
истински таблеки била, лидъл, кауфланд вкл на мини мап-а", "да се вижда и на минимап-а и на картата кое
какво е", and of the emblems: "за лицензи сме се разбрали - това е мой проблем, използвай истинските
емблеми". So Lidl, Kaufland and Billa are marked with their own emblems over the door, on the minimap
and on the map (the files are in `public/logos/`), a place of our own has a sign for what it is (a shop,
a place to eat) and its name under it on the minimap, and the map has a legend. The names of the other
places stay ours.

**More taxis.** (owner) "сложи повече таксита". A yellow taxi was one car in 37 of the traffic; now
it is about one in ten, one in eight on the boulevards, and more stand parked. The numbers are Claude's.

**Coming round, the player is told where and why.** (owner) The place was named only in a small line in
the corner, which nobody read: "когато ме пуснат от болница или полиция пиши съобщение - от къде ме
пускат и какво е станало". So it is a banner: out of which hospital or station, what had happened (how
they went down, or the heaviest crime of the chase) and the bill or the bail. The words are Claude's.

**A thing to be found lies where there is room round it.** The owner, looking for the note by the bakery
in Lozenets (the paper's "Зелка вместо лаптоп"), between a block and its trees: "това е на много тегаво
място". The rule of the open held for things scattered, but a single thing was only kept out of trees and
walls: about one in four across the city lay closer to them than the rule allows. And a yard the map calls
easy may be closed up by Google's swollen trees and walls. So a single thing now goes to the nearest spot
at least 4 m from a wall and 5 m from a crown, within 30 m, and the ring to search grows to hold it. An
issue already written follows it too. The numbers are Claude's choice.

**Out of the nearest hospital, let go by the nearest station.** (owner) Until now a player always came
round at one hospital and was always let go at one square, both in Poligona, wherever in the city they
fell: "когато умреш, да се раждаш в най-близката болница или клиника, когато те хване полиция, да те
пуска от най-близкото РПУ, а не винаги на едно и също централно място". So it is the map's nearest
hospital or clinic, and its nearest police station (`comeRound` in `WORLD_CONFIG`). The old two spots stay
for where the map knows none near; how far it looks (8 km, 15 km for a station) and that a doctor's
office does not count are Claude's choice.

**The paper's missions are sometimes done with a vehicle at work.** The owner: "за да са по-интересни
... не за всеки един, разбира се, но мисли как не могат да се комбинират понякога. Примерно ... с
автобус да го закараме. Или, например, с паяка да свършим някаква работа, да вдигнем някаква конкретна
кола за някаква конкретна цел ... генерално да могат да се комбинират повече неща." So a step may be
for one certain vehicle, and people picked up, a car lifted and water poured are objectives of their
own, which mix with every other kind. Claude's choice: one to three of an issue's five missions, no
vehicle twice in an issue (the program holds both), the last issues' vehicles told to the writer; the
ambulance carries nobody ill, the patrol car chases nobody, nothing is set alight.

**Vehicles with a way of driving of their own.** Of Claude's list of ideas the owner picked six: "1. 4. 5.
6. 7. 8. са яки": the dustcart, the tow truck, the ambulance, the driving school's car, the ice-cream
van and the convoy, each merged by itself. The tram and the snow plough were not picked. The dustcart is
one round each player on the small streets; its numbers and the words on its side are Claude's choice.
The tow truck takes cars parked by the kerb, and a player's own only when it was left on the carriageway
with its owner away; they may still run back. The lot is a car park of the same part of the city, the fee
$50 or what the player has, so nobody loses a car for good. All of that is Claude's choice too.
The ambulance goes to a real hospital or clinic of the map; driving ahead of it for 300 m pays $80 (the
reward was in the idea the owner picked, the numbers are Claude's). Cars no longer wait for a siren held
up for 3.5 seconds: they blocked the very ambulance they waited for.
The driving school's car keeps to 30 km/h, stalls as it moves off and signals the wrong way, all from the
idea the owner picked; that a player's horn makes it stall, and that others go round it, is Claude's.
The ice-cream van goes round the blocks with a tune of its own (written for the game) and stops for who
waves: the interact key near it, so no new button. What the cone does, $12, and that it is sold nowhere else are Claude's.
Of the convoy ("a wedding with horns, or a column with motorbikes ahead") both are in. That a wedding
answers a player's horn, and that driving 300 m at the tail pays $100, is Claude's.

**Articulated city buses on the big streets.** The owner sent a photo of an orange Mercedes Conecto G
of the Zemlyane depot: "искам такъв автобус да се движи по по-големите улици", "задната му част е като
ремарке", "може и повече от един". So it is two vehicles, coupled as a lorry and its trailer, up to two
of them round each player on the big roads. That it stops at the real stops of the map, that cars go
round it there, and that up to 40 players may ride in one is Claude's choice. The traffic near a stop
is about 5% slower with them.

**The pictures are cool first and funny second, at every hour and in every season.** The owner, with a
picture of three tuned cars: "ние искаме да има яки коли, не просто да правим смешни картинки …
картинките и ДЪХЪТ на играта трябва да са СОФИЙСКИ, пост-комунистически, с яки коли, панелки,
бандитски и комедия, но фокусът да не е само смешното, а да е тънката граница между сарказъм и якост",
cars "КОГАТО Е РЕЛЕВАНТНО". Of the first samples: "още по-надъхано"; of the next: "това е супер, опитай
обаче не само с нощ, а и различни сезони/времена от деня, но отново запази стила и цветовете"; then
"Пускай". It replaces the comic face of the entry below; the one palette, the new scene every time and
the picture with every piece of news stay. The model puts makers' badges on cars although told not to,
so a picture with one is drawn again (three drawings at most, then it goes out as it is: the news
always have a picture). That check is Claude's choice.

**The news have pictures: one style, never the same scene.** (The comic face gave way to the entry
above.) The owner, of the second picture of the
gum: "ВАРИАНТ Б Е ТОП", and "ВСЯКО НОВО НЕЩО … ВИНАГИ да генерира картинка В СТИЛА НА играта … В СЪЩИТЕ
цветове", "не ме питай повече кое ми харесва". The first ones were drawn after an example and all had
its street: "страшно скучни, те имат един и същи фон … същия стил, НО УНИКАЛНИ". From words alone
("може и без пример, ако добре опишеш стила?") the style holds and the scenes differ, so no example
is given. A picture for each daily mission would be five a day ("viber ще стане мармалад"), so the
five share one. Gemini draws (`gemini-3-pro-image`, about $0.13 a picture), with the owner's key, in
Parameter Store.

**What is merged is told at once; the daily missions apart.** The owner, finding nothing in Viber
in the afternoon: "при ВСЯКА НОВА ВЕРСИЯ трябва да пишем какво ново има качено във Viber и във
Discord", and "веднага, щом се мържне в main, ние да го обявим ново … Очаквайте рестарт след 3 минути
на сървъра. А дейлитата са нещо отделно". So the once-a-day post at 19:00 is gone: the deploy tells
what is new when the build is ready, so that nothing is announced that does not build, waits the
three minutes it promised and restarts; a version that tells nothing (`Ново: -`) does not wait. The
paper's five missions are a post of their own. That it goes out at 9 in the morning and not at
midnight, when the issue comes out, is Claude's choice.

**The news go to Viber too, and are told whole.** The owner made a Viber channel „poligona.net“ and
gave its token: "всичко ново трябва да оставя следа в Discord новини и в тази Viber група", and
"може какво е ново да не е супер лаконично, за да е ясно за хората, които им се чете". So the same
program posts in both, each keeping for itself what it was told, and every `Ново:` line has a
`Подробно:` line under it, which only the news outside the game show: the start screen has room for
the short one alone. The token is in Parameter Store, never here. A button VIBER stands beside
DISCORD on the title and pause screens ("искам и бутон viber като дискорд-а").

**A gum flies while the jump is held, and bursts when it likes.** The owner: "искам дъвката докато
натискаш спейсър да можеш да летиш с нея, но тя да се пука на рандом между 5 секунди и 1 минута",
and yes to the rest as proposed by Claude: the time runs only in the air; a second before the
burst the bubble swells and creaks; after it they fall, what is left of the gum brakes them, and
they tumble and get up unhurt; no higher than 40 m (over most blocks); a gum costs 100, not 30,
since it is a way out of a chase. Landing on roofs is a task of its own, not begun.

**Every task is written in the Discord.** The owner: "всичко ново се пише в discord канала",
and then "това трябва да важи за абсолютно всяка една нова задача". What was built the same day
does it (*The game has a Discord*, below): every version's `Ново:` lines go into `#новини`
once a day. What changes is who gets a line: also a task no player sees (docs, tests, the
server), which until now was `Ново: -` and never told (2026-12-18). `Ново: -` is left for a
commit whose task another commit of the same branch tells. `npm run verify` says so when a
branch tells nothing.

**Google's city is as sharp as the device can hold.** The owner, playing on mp.poligona.net
on a MacBook (Apple M4 Pro, a 1512 × 781 window at two device pixels a pixel, the sharpest
quality step, 120 frames a second), found the city blurred and without its photos on бул.
Цариградско шосе; the page's own line said `tiles 1167, 763 of 858 MB, coarser 3.8`. Measured
there with the real tiles: at the step's own sharpness the view in front uses 1500 tiles,
0.87 GB (700 drawn, the rest the coarser tiles above them, which the library keeps), and all
round, turning on the spot, 3900 tiles, 2.2 GB; the memory was 0.8 to 0.9 GB on every
computer, so the budget (`render/three/tileBudget.ts`) drew the city 1.5 to 2.6 times
coarser, rightly for that memory. In a week of the browsers' lines half of all the lines of
computers (3636 of 7296) were coarser than ×1.5, on every kind of graphics card. So (Claude's
choices, on the numbers): a computer that says it has 16 GB or more holds 2.4 to 2.7 GB of
tiles, one with 8 GB 1.2 to 1.4 GB, any other and every phone what it held
(`GOOGLE_3D.memory.device`); never more than a fifth of what the device says, since a page
cannot ask how much its graphics card holds. And a tile's photo is held once: it stayed in
the page's memory as a bitmap after it was copied to the graphics memory, 1.1 GB for each
gigabyte counted (`render/three/tilePhoto.ts`). After both, there: ×1 standing, through two
whole turns and 1.2 km along the boulevard and back, no tile asked for again, a frame 8.3 to
8.7 ms as before (the page's thread 0.6 to 0.9 busy where it was 0.4 to 0.7: it draws 1.7
times the triangles), the page's memory the same 1.9 GB and the graphics process's 3.2 GB
where it was 1.7.

**A bridge is a level of its own, first on mp.poligona.net.** The owner drove into бул.
„Брюксел“'s viaduct instead of onto it, and on a bridge hit cars that were under it: "защо
мога да влизам ВЪВ мостовете, а не отгоре?… кола ПОД моста мога да я ударя докато съм ВЪРХУ
моста и се вижда все едно се удрям във въздуха". The game had no levels at all: every street
that ran under a bridge was joined to it as a junction (280 such in the city, 39 in the
district), collisions were flat, and only the view guessed who was on a deck. Of the
solutions proposed (levels in the map, levels for every car and person, parapets, effects
on the deck) the owner said: "направи всичко на mp.poligona.net и бъди много внимателен да не
счупиш performance-а на играта; дори докато работиш по това виж как да подобриш афектираните
места". So it goes to the branch `multiplayer` and waits there for the owner's word. What
it costs was measured: one lookup of about 15 ns a moving thing a step away from bridges,
about 0.1 µs on one, the server's step unchanged (0.57 ms at the middle with six players,
before and after). Before it is merged into `main` the city's map has to be baked again and
pushed (`npm run bake-map -- --area city`, `npm run push-map`): the levels are in the bake,
and on the old one every car stays on the ground. Tunnels and footbridges are left as they
were (debt). On 2026-12-28, having played it there, the owner had it brought to
`main` ("Пренеси ги"), the city's map baked again and pushed with it.

**All cars' bodies in one draw call: tested, and we do not want it.** It was to be the next step
in making the game lighter. The owner had it measured before deciding ("пусни задачата НО мери и
измервай, не искам да влизам в излишни филми, ако не струва… искам крайни реални цифри и тогава
да преценя"), and on the numbers: "тестовано, не го искаме, не си струва". The numbers, from a
headless browser on a phone's settings (quality step 3), never from a real phone: on Tsarigradsko
shose with 70 to 79 bodies in sight a frame has 67 draw calls fewer (233 to 165 with Google's
city, 162 to 95 without) and the page's thread works 3 to 4% less (11.14 ms to 10.80 with the
processor slowed four times and 3.97 to 3.83 not slowed; without Google's city 8.72 to 8.38 and
3.48 to 3.33). Were the bodies not drawn at all it would be 6 to 8%. By night with 29 in sight
it is 0.6%, on a quiet street nothing. Reckoned for the owner's phone that is one frame a second
(26 to 27) on the busiest boulevard, for a module of 300 lines between a car and its body and
10 MB more each of the page's memory and the graphics card's. The picture did not change. What
was built stays, unmerged, on the branch `claude/car-bodies-one-draw-a3b842`: it is not to be
built again unless far more cars than these are in sight at once.

**Food is strong, and shopping is a press a thing.** The owner, after trying the supermarkets: "банан -
скок х4", "ябълка - бягане 100% по-бързо", "Енергийна напитка - бягаш 200% по-бързо, после си
по-бавен", and "трябва да мога да купувам предмети по-бързо от магазина, сега за да купя 5 неща са
сума ти кликовеи текстове". So the jump is 4 times as high and the running 2 and 3 times as fast (two
of them together: the faster one, never multiplied), and every shop is a shelf that stays open: a
press buys one, the seller's words are never waited for. Only a car, a repair and the insurance are
handed over with a word first, so a press too many does not buy them twice (Claude's choice).

**The game has a Discord, and its news go there by themselves.** The owner made the server
"poligona.net" on a friend's advice, "в който да се коментират неща и да си лафим и да пиша какво
е новото", and said yes to both offers: what is new goes into its channel `#новини` once a day in
one go, with nobody writing it, from the same `Ново:` lines as the start screen, and the game has
a button that opens the server. A day with nothing new says nothing. That it goes out at 19:00, when
people are home to try it, is Claude's choice. Claude manages the server through its bot; the bot's
token and the channel's webhook are in Parameter Store, never here.

**The way from the paper into play is one big button.** The owner, of the paper that opens as a
player comes in on a phone: "не е много ясно какво да направи човек, за да продължи", "Към играта
трябва да е много по-голямо и ясно видимо". It had been a small button in the sheet's corner,
like those of the missions and shrunk with the sheet. Now КЪМ ИГРАТА lies off the sheet in the
colour of the game's main buttons, never shrunk: beside the sheet on a phone lying sideways,
under it elsewhere. Where it lies is Claude's choice.

**A picture goes into the player's own album, kept by the server.** The owner, of photo mode, which
offered every picture for saving: "след като се направи снимка не предлагай да се запази, само пусни
анимация как се прави снимката, за да е ясно, че е снимано; да влезе в твой личен албум, който може
да се разглежда от менюто и се пази на сървъра; от този албум може да се свали; и след направата на
снимката и анимацията излиза от режим на снимка… гледай да не счупиш снимането на паметниците". So:
a flash, the picture drawn in to a print that flies to the album's mark, and photo mode leaves by
itself; a monument in it opens its card meanwhile, as before. This replaces "nothing is sent anywhere
by the game, the player saves or shares it". Claude's choice: an album is seen by nobody but its
player, on any device their name was let in on; it holds 60 pictures (a guest's 20, gone with the
guest), and so one can be taken away (ИЗТРИЙ, pressed twice); they are kept on the machine's disk
beside the tiles, and none is taken in when under 5 GB of it is free (from a guest, under 8).

**Clothes come in colours the player picks, free.** With the clothes in the game, the owner: "Добави
цветове". A press on the picture of a piece of clothing in the inventory puts it in the next of its
colours (six each), as often as one likes and at no price; it is kept, and the others see it. The
price, the way of picking and the colours are Claude's choice.

**The smoke test is quick and can be trusted.** The owner: "smoke test-а fail-ва прекалено често,
твърде е flaky, разбери защо и го оправи", then "целта е smoke test-а да работи добре, много
по-бързо, да е по-лек и по-полезен и надежден, много по-надежден". It failed two runs in three,
mostly with nothing broken: each page was drawn by the processor at 4 frames a second and fell
behind the server, every run played another random city, the world went on by the clock while the
script was thinking, and one broken step hid all after it. So: a Mac draws with its graphics
chip, a run is a seed, the game alone moves only when the script steps it, waits are for the
outcome and never for a number of seconds, and scenarios play side by side, each alone in its
failure. A step that fails now and then is a bug in the step or in the game: find it, never
run again until it passes.


**What a quest sends you to find is in the open and easy to reach: a general rule.** The owner,
under a grove in Druzhba looking for scattered presents: "често неща, които трябва да намеря от
куестовете са на невъзможни или бъгави места… в дървета и гора, които като цяло са много трудно
достъпни. Направи ги да не са на такива бъгави и трудни места", then "като генерално правило,
имам предвид". So it holds for the story, the street jobs and the daily paper alike, and for
people as well as things, and it is kept by the game, not by whoever writes the mission: an
issue already written follows it too. Things scattered (`COLLECT`) had been kept only out of
walls: of five, one lay in or against a tree or in bushes, and one in three more than 4 m from
any street or path. Now each lies clear of trees and at most 3 m from a pavement or a path, and
`curb` is as open as `open` (one in twelve of its spots was in a tree, bushes or on a lawn). It
widens the decision of people with a job standing in the open.

**A supermarket's door is where the real one is.** The owner, before Billa in The Mall: "тази била е с
грешен вход, трябва да е откъм Цариградско". OSM maps the entrance of 56 branches, and in more than half
of them the door was on the wrong wall. Those now have it by the real entrance; the rest lean to the side of the big
street, and one a player tells us of is a point in `TOLD` (`src/data/chains.ts`).

## 2026-12-27

**Every Lidl, Kaufland and Billa can be entered, and food gives a boost.** The owner: "може ли във
всеки магазин да се влиза, да пише какво е и вътре да се продава банани, ябълки и т.н. и да дават
неща като по-високо скачане за период от време, по-трудно да взимаш звезди, по-бързо да бягаш…
ОК е да са еднакви", and to the list proposed: "всичко е супер предложено, давай; в мултиплеър,
когато някой изяде нещо, показвай надпис, че го е изял". So: one hall for all three chains in
three sizes, only colours, name and people differ; food is carried and eaten when it helps, two
boosts at once at most, none works on a car; what somebody ate stands over their name for six
seconds. One thing differs from the list agreed: watermelon was to soften a fall, and nothing in
the game is hurt by falling, so it softens the one blow there is, a car blowing up.

**Clothes go on the hero we have, as a layer over his body.** The owner asked whether what a
player buys can change how they look, and, offered whole other bodies, said: "въпроса ми е на
текущя човек можем ли да сложим дреха?", then "супер, провай и покажи картинки, даже може и
отделна страница да ми направиш, за да тествам и гледам". So the face and body stay, and a
garment is cut from the body that wears it, puffed out and moved by the same bones: no model to
find or download. It began as a trial on `clotheslab.html`; shown the pictures, the owner said:
"super sa, слагай ги, топ са", and they are in the game. The rest is Claude's choice: what a player
has is on them at once, old saves too; a card of the inventory takes it off and puts it on; a jacket
or a body warmer, not both; what is warm keeps its owner warm on or off, so nobody has to choose
between looks and frost; the others see it. Wide or hanging things (a long coat, a dress) need
models of their own.

**The game is made lighter, by what was measured, in the order of what it gives.** The owner:
"профилирай играта колко е тежка и къде, предложи как да я направим по-лека за телефони, но и
за десктоп", and to the nine proposals: "Започни по реда". Measured on the players' own
devices (10,568 lines of `/api/diag` in eight days, 64 visits by phone and 100 by computer) and
by profiling the page: the owner's phone drew a median 26 frames a second on the coarsest
quality step, a Pixel 9 Pro 44 (from 100, falling within a minute: heat), a laptop's built-in
graphics 57. Everywhere the page's own thread was the limit, not the graphics by day: on that
phone a frame's drawing took 14 ms whatever was in sight, 3.9 ms more for every 100 draw calls
and 3.2 ms for every 100,000 triangles, and most draw calls were our own cars (five meshes
each, with a paint of its own), not Google's city. The order: a car one draw call; nothing
worked out each frame for a car that stands or is out of sight; Google's tiles looked through
less often than every frame; no edge smoothing on the coarse steps and the lamps' light read
from one picture (by night, on a boulevard, the graphics worked six times harder than by day);
lighter bodies for people on a phone; the minimap drawn less often; a cap on frames against
heat; a quality step that spares the processor too; car models built without a hitch. Each is
a branch and a pull request of its own, measured before and after. What a step's own
measuring said against it is left out: with the lamps' and the headlights' light read from
maps, edge smoothing costs 0.1 to 0.2 ms a frame on the coarse steps (all it cost by night
was those two loops, run again for every triangle's edge), so it stays on every step.
Then the owner: "мисля, че и при катастрофи и/или експлоции frame rate-а също пада доста,
провери го и това". Measured: fire and smoke cost next to nothing; what stopped a frame was the
view pressing a dent into a body, the whole body made finer again for every dent (43 to 85 ms
in one frame on a phone's settings with the processor slowed four times, for any car hit
nearby). Told it would go to a worker: "самата калкулация не може ли да се олекоти?". Both
were done: the refining looks closely only at the triangles its last round made (two to three
times quicker, the same soup number for number), and the pressing is the dents' worker's, so
the page does not wait for it.
The people's bodies, measured before they were made lighter (a phone's settings, the
processor slowed four times): they are a tenth of the page's frame (posing 5%, the bones and
their texture 4%, matrices 3%) and next to nothing on the graphics; a body has 4,300 to 14,900
triangles, 8,100 in the middle (the first report said 13 to 33 thousand: those were its
corners, three a triangle). Three things came of it. One of the nearest whom the camera does
not see is neither posed nor drawn (half of them, with the camera turning). The site sent each
body as it lies, 318 KB for the hero's: compressed it is 155 KB, for every device, and nothing
looks different. And a phone's crowd wears a mesh of half the triangles: by the owner's own
phone 100,000 triangles are 3.2 ms of a frame, and fourteen bodies in sight are 112,000. Half
is as far as it goes: a body's head is two fifths of its triangles and its hands a fifth, and
with a third of them left noses and mouths smear, which shows on the people one talks to.
The minimap drawn 15 times a second was measured and left out: its map is 1.5% of a slow
phone's frame, a phone drawing 26 frames a second would draw it 15 times in place of 26, and
laying the kept picture down each frame costs a third of what that saves: 0.3% in all. What
the minimap did spend was on looking its streets up and sorting them every frame, a third of
its cost: they are now looked up once and kept while the view slides (about 1% of the frame,
at any frame rate). The whole HUD is 7.5% of that frame (the minimap 2.2, the phone's buttons
1.4, the status 1.4): drawn every frame as it is, whatever changed.
The cap on frames: the browser calls the page for every tick of the screen, so a 120 Hz
screen had it draw 120 frames a second where it could (the Pixel's 100, then 44 hot). Capped
at 60 it draws every second tick, evenly. Measured on a 120 Hz screen: a phone's settings,
the page's thread busy 54% of the time at 120 frames and 33% at 60; a computer's settings, 106
frames with the thread busy all the time, 60 at 55%. A page too slow for 60 is not held back
at all. A phone begins capped and a computer does not, as proposed ("60 on phones, a choice on
computers"); КАДРИ on the pause screen switches either. A 90 Hz screen is drawn at 45, every
second tick: 60 of its 90 would be a frame held one tick, the next two, which looks worse
than 45 even ones, and the quality step is told so (45 of 45 is not slow).
The quality step that spares the processor: every draw call of a frame was counted first (a
phone's coarsest step, on Tsarigradsko shose, 280 of them): our cars' bodies 66, the batches
of their parts and of the people's boxes 68, Google's city 68, the porches of three shops 36,
pickups and payphones 24. A nearer fog and a coarser city hardly make Google's part lighter
(68 calls to 61, 131,000 triangles to 117,000, with the fog at 171 m in place of 266): its
tiles near the camera are most of it, so a fifth, lighter step would cost the picture much and
give little, and there is none. What did cost for nothing was small things drawn where they
cannot be told: every number plate in sight was a draw call of its own (38), a porch 21
boxes, and cars, people and porches were posed and drawn past the fog's far end, where they
are its colour on ground of its colour. Now what the fog has taken is out of sight like what
is behind the camera, a plate has its own number within 30 m and all others are one, and a
porch is two meshes and a sign. Our own draw calls on that boulevard: 210 to 136, with
nothing in the picture changed; on the owner's phone (3.9 ms for 100 draw calls) about 3 ms
of a 38 ms frame. And because the fog is nearer on the coarse steps, a step down now takes
our own things with it too.
The cars' models: a model was built for every car in the world as soon as it was listed, in
the frame that first saw it, and cars come in groups. Timed while driving down a boulevard
(258 models, a phone's settings, the processor slowed four times): 3.3 ms a model in the
middle, a lorry's 13 to 16, and the worst frames built five and six at once, 37 to 53 ms.
Now a car gets its model when it first comes near, and while someone plays a frame builds
for 3 ms and leaves the rest to the next frames: the worst frames build one. What one model
costs is left as it is, and written down as debt.
Then, of the parts a crash knocks off and of a car that blows up (2026-12-28): "това е
последното, изследвай". Measured on a phone's settings with the processor slowed four times,
where a quiet frame is 3 to 4 ms of the page's work, each scene five times: a bumper or a
door knocked off held its frame 21 ms; a crash that took the bumper, loosened the bonnet and
dented both, 32; a car going up, two frames running, 33 and 31 (it was cut for the road, then
built burnt and cut again). The time went to the cut itself (every number of every triangle
put into a list one at a time), to a weld of every mesh, which only a dent ever uses, and to
the hanging and falling parts made finer and pressed on the page. The cut and the weld were
made quicker first (1.8 and 7 times, measured alone and warm, the same soup number for
number), and in the game it hardly showed: this code runs once a crash, the browser never
gets to make it fast, and where it runs matters more than how it is written. So the cut is
the dents' worker's now, and the hanging parts' pressing with it; a part that falls is
pressed roughly, as it tumbles and then lies flat. The same scenes after: 7 ms for a bumper
or a door, 12 for the crash, 13 and 7 for the car going up (17 and 9 with dents in it, 12 and
7 for a sports car), and no frame is missed. A part now leaves its car a few frames after
the knock. A burnt shell is made beside the scene and takes the car's place when its own
parts are cut out, a few frames after the blast, so it is never seen whole first; the same
for a car first met without a part. No real phone was used.

**The rare heavy frames of a quiet street were a new body's picture.** While the crash was
measured, a frame's drawing now and then took 22 to 31 ms with nothing going on; asked
whether to look into them, the owner: "Изследвай ги" (2026-12-28). Every frame of a minute
was timed, with each WebGL call in it and a trace of the page laid over the heavy ones (a
phone's settings, the processor slowed four times). On a living street 35 frames a minute
took over 20 ms to draw and 29 came over 33 ms apart, and 25 of those were one thing: a
person near wearing a body not drawn yet. Its 1024-pixel atlas was loaded as a picture
element, which the browser decodes when the renderer first copies it into the graphics
memory, in that frame and on the page's own thread: 17 to 39 ms. With 115 bodies, at most
16 kept on a phone, that is a new one every two or three seconds for as long as one plays.
The atlas is now decoded into a bitmap by the browser's own threads before it is handed
over (`render/three/pictureLoad.ts`), turned over and unmultiplied as the renderer would
have unpacked the element: ten atlases read back from the graphics memory are the same
texel for texel. The frame only copies it, 3 to 4 ms (8 at most), and the bitmap is closed
once copied. After: 5 to 10 frames a minute over 20 ms and 2 or 3 over 33 ms apart; on the
quiet street 18 and 16 became none. On a computer's settings with the processor as it is,
7 ms (11 at most) became 1. What is left of the heavy frames is a car's model being built
(*A car's model is built on the page* in debt) and, now and then, the browser collecting
memory in the middle of a frame (*The page throws away forty megabytes a second*). No real
phone was used.

**A computer's player is shown what the game can do.** "хората за десктоп не знаят че с F се
качваш и слизаш от коли… за телефон хъда вкл действията и там е някак по-ясно… измисли как да
помогнем на хората да се ориентират по-добре какво може играта с някакви типс, хинтс… вкл някакви
знаете ли че… които показват че можеш да караш самолет, или пожарна, или полицейски автомобил,
че има ачийвмънти, рангове, че можеш да снимаш паметници". How is Claude's choice: a list of the
keys for what the player is doing now, low on the left of a computer's screen (the twin of the
phone's buttons, picked by the same words: `src/data/doing.ts`), with what F would do here
standing out; tips, on a phone too: how something is done, told in its moment until the player
has done it, and now and then a "Знаеш ли, че…", also on the title and pause screens. A new
player sees every key, after a quarter of an hour of play only the main ones; K (pause →
ПОДСКАЗКИ) steps through all, the main ones, none. It is the view's alone (nothing of the shared
world changes, what was told is kept in the browser), so on the owner's word it went straight to
`main`: "направо комит в main".

**On a phone a car has gas and drift, no brake.** The owner: "от мобилен телефон премахни
СПИРАЧКА/СТОП и ДРИФТ. Остави само ДРИФТ, бутон голям колкото газта", "направи всички бутони
малко по-трансперантни, да не са толкова ясно видими". СПРИ is gone from the car and ДРИФТ
stands in its place, as big as ГАЗ. The brake was also the only way to back, and a car with its
nose in a wall must get out, so Claude chose: the drift held on until the car has all but
stopped backs it (`standing` in `TOUCH_BUTTONS`), unless the gas is held too. A plane keeps its
СПРИ: it has no drift, and nothing else slows it. Every on-screen control is see-through
(`TOUCH.opacity`), more solid under a finger. Told that the drift backs too, the owner had the
button say so: "сложи бутона ДРИФТ да е ДРИФТ НАЗАД едно под друго".

**An inventory, and one of each thing.** The owner: "трябва ни система за инвентар: да се вижда
какво имаш купено, да се виждат оръжията, които имаш, дрехите; да не можеш да купиш една и
съща дреха (или оръжие) два пъти", and "измисли го добре и за телефон". His "оръжия" are the
frost blasters: **Frost, not weapons** (2026-12-20) stands, and the page never calls them
weapons. So what a player has is one registry (`ITEMS`) and one module (`slot.inventory`), and a
shop sells a blaster or a piece of clothing once: asked again it takes no money and says so.
The rest is Claude's choice: what is used up (a cup of cocoa, insurance) is still sold again and
again, until they carry 99 of it; a car may be bought twice (one burns out, and two of a kind are two cars); the
inventory is a page of large cards a finger can press, opened from the pause screen, by I and by
a button of its own on a phone; a card of a blaster takes it in hand; what is not theirs yet is
shown too, dimmed, with its price; and it is kept where the save kept it (the flags), so no
save changes and the change can be rolled back with nothing lost.

**The paper is written by Opus.** A trial issue cost $3.00, and the owner asked: "защо не сонет
на медиум, или няма да е ок?". One trial on the same news and the same brief: Sonnet 5.6 at
`medium` as the writer, with the Opus editor kept, was accepted on the second hand-in for $0.88,
against four hand-ins and $3.00 for Opus 5.6 at `high`. Its issue was correct and funny, and
about half as long, with simpler missions; the editor sent it back once for two slips of
language. Shown both issues and both bills, the owner: "добре, опус". So the writer and the
editor both stay Opus 5.6 at `high` (`HANDS` in `scripts/writers/daily/write.ts`), and what a
night costs is not a reason to change them without the owner's word. The trial switch
(`DAILY_WRITER`, `DAILY_EDITOR`) stays for the next comparison.

**An issue sent back is mended mission by mission.** Until now the writer handed in all five
missions every time, also when one word of one of them was refused; in the trial with Sonnet
that second hand-in was a third of the night's bill. Offered as the cheapest way to stay under
the month's limit without another model, the owner: "Направи го". The first hand-in is whole;
after it only the missions that change are handed in, each one whole, and the program lays
them over the ones it keeps. Everything is still checked, played and read by the editor as one
issue every time.

**The quest engine grows so that the paper's missions are more fun.** Asked whether the engine
could do more for them, Claude proposed six things; the owner: "направи и 6те идеи, трябват ни
яки куестове". In this order: choices with other endings, an investigation (people asked in any
order, one pointed at), someone who runs or hides, things gathered and carried, people who
remember what the player did, and one goal the whole city works at together. Each comes as an
engine change first, then into what the nightly writer may use. A mission that branches has no
wrong answer: both ways are fun and pay about the same, and a slip may end it another way in
place of failing (Claude's choice). At least two of an issue's five missions branch.

**The city's goal of the day went into `main` on the owner's word, without a trial of his own.**
The sixth of the six, one number everyone's missions of the paper count towards, changes the
shared world, so it was merged into `multiplayer` first and was live on mp.poligona.net. Told
that it waited there for his word, the owner: "мерге-вай всичко в майн". How it counts is
Claude's choice: a point for each mission of the issue completed, at most 12 a day from one
player, the points needed a little over what the city made the day before and never fewer than
one player's whole issue gives (6), so that a quiet day's goal can still be made; everyone who
gave a point is paid when it is made, also someone who was away.

**The paper's news come from the four newspapers that answer our server.** stolica.bg and
24chasa.bg refuse the server with a check against programs, though they answer a home line. The
owner first asked for a browser's user agent, then, told that it is the server's address they
refuse: "значи без stolica.bg, другите са ок". Both are out of `FEEDS`; a check against programs
is never got round. They come back only if those sites let our server in.

**What is clear is told at once.** The owner: "нещо като е ясно ми казвай веднага". In a long task
an answer or a finding goes into the very next message, never kept for the end.

**The daily paper is written and comes out by itself; nobody approves an issue.** The owner: "не
искам да одобрявам, всичко е 100% автоматично". This replaces "with the owner's yes to each issue"
of 2026-12-26. Claude writes on our server before midnight, in a program of its own, never while
the game asks for it: the game still has no language model in it. In place of the owner's yes stand
the program's checks (only peaceful steps and verbs, the words, the lengths), a play-through of
every mission on the whole city's map, and a second Claude as a strict editor who holds the rules
of 2026-12-26 (no deaths, no victims, no politics, no real people). An issue that fails any of
these does not come out and the last one stays. An issue may cost $6, all its tries together, and a month $70 at most (Claude's
choice; the first trial issue cost $1.03).

## 2026-12-26

**The paper comes first.** The owner: "тези мисии са доста по-яки от side quest-овете, трябва да
ги промотираме". The paper opens every time a player comes in, and they close it themselves
("ПОКАЗВАМЕ вестника ЗАДЪЛЖИТЕЛНО и играча трябва да го затвори"). The first mission is theirs
already, marked ОТКАЖИ СЕ, and the blue arrow leads to it, then to the second and on ("синята
стрелка вече сочи към първа мисия, после втора и т.н."). They may swap missions as they like.
People with small jobs come up only while no mission of the paper is on: "ако не е взел нито една
мисия, а останалите седят отворени за взимане - това означава, че не е на daily мисия и може да
се показват side quest-овете". The story stays in sight ("main quest-а си се показва"): its phone
rings and the red arrow points to it during a mission of the paper, which gives way to it and
starts over afterwards. A page that only lost its line and came back does not open the paper again
(Claude's choice).

**A daily paper: five missions a day from yesterday's true news.** The owner: "искам идеи за
daily quest-ове, ще е яко да са базирани на истински събития от предишния ден", then of one a day:
"можем да имаме повече от една мисия на ден", "например да имаме 5 дневни мисии, вдъхновени от
вчерашно събитие", and of the plan: "да, това е супер, давай". An issue has one mission of each
kind (quick, by car, with someone, a riddle, a big one). Each pays; three of five earn the day's
stamp, all five a gold one, so a quarter of an hour is enough; a missed day is never punished.
The headline is true, the story and its people are invented; no deaths, no crimes with victims,
no politics. The first issue is written by hand to see whether it is fun; only then does Claude
write one each night, with the owner's yes to each issue (replaced on 2026-12-27: no yes is asked).

**Real Bulgarian stations play in the cars, beside our own.** The owner: "не можем ли да пускаме
ИСТИНСКО българско радио?", and of the mix proposed: "Да, сложи ги". Eleven real stations come
first on the dial, live, each car with those its driver would have on (a BMW Вероника, a Dacia
БГ Радио or our sad love songs, a lorry rock, old pop-folk or the news); the fast cars keep our
techno and drum and bass, which no real station plays all day. A station that cannot be had is
stood in for by one of ours, so a car is never silent for it. This replaces "never by a live
service" of 2026-12-24.

**The police radio stays as it is, voices too, and is only heard.** The owner: "радиостанцията
е супер", "правим я"; then, of its words on the screen: "диспечър текста пречи, не го слагай
изобщо". Nothing of what the police say is written.

**The radio's station shows at the top, and briefly.** The owner: "станцията я покажи по-нагоре
за кратко, за да не пречи и тя". One low line under the objective, 3 s, never over a banner.

**No achievement is secret.** The owner: "постиженията - да няма такива с ?????, всички да са
видими". The page shows every one with its name, what to do, how far the player is and what it
pays, earned or not. This replaces the "about 15% are secret" of the first plan. The few small
ones that everyone heard of because they were secret keep that by a mark of their own (`told`).

## 2026-12-24

**The cars have radio, and each car its own music.** The owner: "когато влезеш в кола,
различните коли да имат пуснато различно радио с различна музика", "повече техно, но не
само", "Дачия може да има някаква относително романтична музика". So the stations are invented
for the game, a model names the ones its driver would like, and the Dacia has only the sad
love songs. The station belongs to the car, so two in one car hear the same. The music is
made or found ahead of time and served by us (since 2026-12-26 real stations play live beside it).

**The police radio crackles only at its ends.** The owner, of a first sample: "Пращене <-
махни го, много е странно", "останалото, след 7мата секунда е супер". The narrow, squashed
voice, the click as it opens and the burst of static as it closes stay; no hiss and no
crackle under the words. It is about this very chase ("да е ясно как си приказва, че нас ни
гонят"): the car, its colour and the neighbourhood are the player's own, and nothing is said
that is not so. It is a set of its own, not one of the car's stations: heard at the wheel
of anything while chased, with the music switched off too (Claude's choice, the owner may
say otherwise).

**A bumper car on big tyres, beside the player for now.** The owner: "кола, която изглежда
като блъскаща се количка отстрани с големи гуми", "отблъсква другите коли и като блъсне друга
кола, колата се измества в някаква посока доста бързо, докато нашата … почти не усеща удара,
но малко го усеща", "чупи много малко и бавно". A new model with a data field of its own
(`bumper`): only the knock between two cars is different, every car without it meets others as
before. It costs $5000 in Пламен's shop (once Миро's, as the owner still calls it). "За целите
на теста" it stands beside every player in place of the drift car (`starterVehicle.beside`),
each time they come in or come round. The drift car stays in the registry, met nowhere, so
putting it back is that one word.

**The bumper car harms no other car, it only throws them off.** The owner, after trying it:
"прави прекалено много щети на останалите коли", "не трябва да и прави щети, просто да ги
отблъсква силно на рандом посоки". The car it hits is thrown harder, up to 60° to either side
of the push and spinning, with no damage, dents or lost parts; nor from what it runs into for
the next 4 s, nor does whatever it runs into then. The bumper car itself still wears a little.

**The way in is a page of its own: who plays, then as little typing as can be.** The owner, of
the form of 2026-12-21 (*Joining starts with one button*): "this is terrible ui and ux … do
something very nice for the people", login, a new account and the guest above all. The keys
covered a phone, a field said "запомнена тук" in place of a password, a button's words ran out
of it. Claude chose: the page asks who plays and offers whom the device knows, each let in with
one press and no password (several share a phone at home), the last account on the big ▶ ИГРАЙ,
else the guest; the other accounts, the guest and the two forms beside it. On a phone the
fields stand on the left and the game's keyboard on the right, both whole. A new password is
typed once and shown while it is typed, an eye hides it: this replaces typing it twice (*A
password in place of the PIN*), which guarded against the same mistyping with more work. The form
stays up while the server answers, and a name that is taken is changed without typing the
password again.

**There is always a crosshair, and what is thrown is seen in the hand first.** The owner:
"Трябва винаги да има мерник, за да се вижда, когато се хвърлят снежни топки или нещо от сорта
на къде отиват", "да се вижда какво държиш в ръцете си, а не да идват от въздуха тези неща",
and a throw with a "хубава, реалистична анимация". Claude chose: the crosshair stands where the
shot would really land, worked out by the code that fires it, and closes in icy blue on someone
it would hit; it is there whenever there is something to throw or a fire engine's cannon to
aim. A ball leaves a moment after the press (`windup`), the time the arm takes to go back:
the throw is worth that much, and held down it is no slower than before. A blaster fires at once.
Asked whether an officer's frost should be in their hand too, the owner said "Да, направи го":
an officer holds it out from two stars, while they see the player on foot, so it is seen coming.

## 2026-12-21

**Mission 2 ends with a parachute jump, not a landing in a far field.** The owner, after
playing it: "да скоча от самолета е по-добре отколкото да отида на 6км, за да го взривя",
"просто след като мина покрай Points -> ми позволи да скоча и да падна някъде". This
replaces the ending of 2026-12-20 below (land in the field past Vrazhdebna, run before it
goes up). After the fly-over the player jumps (F, СЛЕЗ) and comes down under a parachute
wherever they are; the plane, set alight by the mission as they leave it, dives and goes up
where it falls. Nobody is hurt by it, as by any blast in the game: a machine is destroyed
(**For 13 and up**). The parachute is the game's, not the mission's: any plane high enough
(`PARACHUTE.jump`) can be jumped out of, by its pilot and by one riding along.

**From a plane the mission's columns of light are towers.** The owner: "направи по-високи
стълбовете, покрай които трябва да мина, защото от самолета са джуджета, направи ги
например високи 500 метра" (`BEACON.air`).

**Mission 2 rings by the Zora eye hospital.** The owner: "телефона, от който взимам този
куест не е на много добро място, сложи го също до болница Зора". It stands 30 m from the
phone of mission 3, so payphones need only be 25 m apart now, not 60. Replaced on 2026-12-29: one booth for a neighbourhood (above).

**The mission's plane stood inside a plane of Google's city.** The owner: "самолета, в
който трябва да вляза на летището е точно ВЪВ друг самолет и не се вижда". In the
simulation it stands alone (the nearest plane is 80 m off): what hid it is a real plane
parked there in the photographed city. Round the vehicle a mission points at, while it
waits empty, the photographed city is cleared over the ground (`GOOGLE_3D.targetPocket`):
it helps a car to take in a car park the same way.

## 2026-12-20

**A drift car always beside the player** (since 2026-12-24 the bumper car stands there, above). The owner: "може ли да сложиш някаква нова кола
като се родя, която винаги е до мен и с нея да правя супер якия дрифт", "да е модел
СПЕЦИАЛНО за дрифт и да се дрифти много по-яко с нея". Every player gets a second car of
their own, a Nissan Silvia S15 built for drifting (`starterVehicle.beside`), parked in the
next lane at the start and brought beside them each time they come back into the game or
come round in hospital or at the station. Drifting is a data field (`drift` on a vehicle),
so any later car can be made loose the same way.

**The drift car moves by real tyre physics, and only it does** (2026-12-21, replaces the
tail-kick of the entry above). The owner: the Nissan "не е достатъчно реалистичен, ОСОБЕНО
при обратното завиване", "специалната физика да е САМО за нисс-на за дрифт, за останалите
коли НИЩО да не се променя". A car with `drift` runs a single-track dynamic model
(`entities/driftModel.ts`, used by `groundRide.ts`): yaw rate as a state in `Vehicle.spin`,
Pacejka tyres, the engine eating the rear's grip, weight moving with power and brakes, a
locked rear on the handbrake, a counter-steer helper on the wheels. Below ~3 m/s the plain
model takes over. Every other car keeps the old physics.

**The rules are one short entry and documents read when needed.** The owner had the
project reworked so that it can grow, with agents doing the work: "проектът да може да
расте многократно, без всяка следваща функционалност да става все по-трудна за
разработване, особено когато се разработва от AI агенти". `CLAUDE.md` had grown to 77 KB,
loaded into every session. Now every agent (Claude, Codex, another) starts from
`AGENTS.md`, which `CLAUDE.md` only imports: the workflow, the key invariants and where to
find a task. The rest is opened when the task calls for it: `docs/architecture/` (product,
engine rules, extension points, conventions, commands, debt, roadmap) and
`docs/guides/` (story and jobs, vehicles, a checklist for other gameplay). The same rework
made the rules hold by test rather than by reading (`tests/imports.test.ts`: which layer
may load which; `tests/registries.test.ts`: every id and reference in the content; a quest
step's fields by its kind, in the types) and split what had grown too big by purpose (the
quest handlers, the job templates, the smoke test's scenarios, the ground physics out of
`Vehicle`). It changed nothing a player sees: the same 59 vehicles, 45 job templates and 5
missions, the same line format and saves. The plan and the progress log of that work are
not kept in the repository, by the owner's word ("премахни двата .мд файла"): notes about
one task belong to its commits. Tag `main-before-extensibility` is `main` before it.

**It went straight into `main`, this once.** It touches `src/net/` and the physics a browser
runs ahead with, which by the rule goes through `multiplayer` and mp.poligona.net first. The
owner: "направо слей в main, за да видим как е, и без друго никой не играе играта освен
мен". The rule stands for the changes to the shared world that come after.

**The main story shows the game early: mission 2 is a plane at the airport.** The owner:
"Искам много рано главният квест да те води до летището, където трябва да караш самолет.
За да се види, че може и колко е яко това нещо", "Една от, ако не първата, то втората мисия
да е буквално отиди и вземи този самолет и го карай", "някой трябва да се вози в този
самолет, супер важен човек. Ние искаме да вземем самолета преди този супер важен човек да
се качи на самолета", "Някъде да го взриви играча или да го пусне на земята този самолет",
"Главната квестова линия трябва да е готина, трябва да е яка, трябва да е интересна и трябва
бързо да може да покаже играта ни колко е добра и колко много неща има". Of the endings
proposed (a crash-landing and a blast, a parachute, hiding it on Tsarigradsko shose) the
owner chose: "Краят с взрива, почвай с двигателя и мисия 2". The important person is a
villain of our own, Бетона, a builder who wants to pull down the playground between the
blocks; the plane is empty, he never boards it, and it burns in an empty field north of
Vrazhdebna, never over the city, so a machine is destroyed and nobody is hurt (**For 13 and
up**; the ending was replaced on 2026-12-21 by a parachute jump, above). Mission 2, „Самолетът на Бетона“ (Andy, his payphone by his yard): reach his Pilatus
PC-12 on the general aviation apron in 5:30, take off, fly low over the Mall, Poligona and
Andy's yard, land in the field, run before it goes up, lose the police. The rest of the
proposed line (a fire engine, a photo of Бетона, a 747 for the finale) waits for the owner.
The airport is on the city's map only, so the mission is played only there (`needs`); the
district's map, the tests and smoke play the four others as before.

**Play as a guest.** The owner: "Искам да имаме режим да гледаш като гост… да има играй като
гост", "да разцъкаш малко, ако прецениш си правиш истински акаунт", "Но да има achievement и
другите неща, за да се зареби човека", "За сега няма нужда да може от гест да може да си
направиш истински акаунт". Asked, the owner chose: a name the server gives („Гост 4821“), the
progress kept 30 days after the guest last played, a guest counts like any player (seen,
its big achievements told to all, the leaderboards to come), and ИГРАЙ КАТО ГОСТ first and
big on the form, over ВХОД and НОВ ИГРАЧ. So a guest is a row of the players' store like a
player's, with no password, let in only by the key of the device it was made on: its
achievements, stats, cash and cars are kept and shown as anyone's, and the button says
ПРОДЪЛЖИ КАТО „Гост 4821“ once the browser has one. Forgotten after 30 days unplayed (let in
no more; the row taken away by DynamoDB's own expiry); a browser whose data is cleared
loses its guest. Since a guest needs nothing typed, one address makes only so many a while.
A guest's progress does not yet become a real name's (planned: the row only needs a name
and a password).



**Frost, not weapons.** The owner: "Като вкараме оръжия, които не могат да убиват, а само
могат да, например, да те замразяват … пистолет, който обаче стреля не с куршуми, а просто
замразява", "хем да е подходяща за тинейджери и нагоре, и да няма убийства и кръв, хем все
пак да е интересно, защото е факт, че е доста по-интересно, когато можеш да се стреляш".
Claude proposed the lines below and the owner took them all ("Напълно съм съгласен … Съгласен
съм и с правилата и границите, които поставяш"). This moves the line of **For 13 and up,
fun, and never violent to people** (2026-12-18): it was "no shooting at a person, so no
weapons"; it is now "a person is never hurt". What may come in: snowballs and frost
blasters that chill and freeze a person for a few seconds. What still never does: a
firearm or anything that looks like one, bullets, blood, falling, pain, death. So:
blasters look like toys of ice and glass, a shot is a visible ball or bolt of ice with
an icy sound (no gunshot), a frozen person is a comic ice statue that shivers and shakes
it off; a passer-by may be frozen, but it brings a star and no reward (the fun is in the
chase with the police, who may freeze you too, more briefly); players freeze each other
only when both chose to play with ice, and after a thaw nobody can be frozen again for a
moment. Also by the owner the same day, on how: "Предпочитам да го направим бързо всичкото
и да го качим и да давам допълнителен фидбек, докато го тествам, отколкото да изгубим много
време в pull request-и", "Просто имай план и следвай целият план": the plan is
`docs/tasks/frost.md`, five stages, each verified and merged into `main` on its own, the
shared-world parts too (not tried on `multiplayer` first).

**Smoke only when it matters.** The owner: "Smoke теста няма нужда да се ръмва за
най-малкото нещо", "Хубав, пълен, голям smoke тест", "няма смисъл, примерно, началната
страница, да кажем, да има еди какъв си някаква кутийка да се пипне", "трябва да можем да
итерираме по-бързо по проекта за дребни неща". The smoke test stays as big as it is; what
changes is when it runs. `check` (typecheck, tests, build) still runs on every commit;
`npm run verify` now runs smoke only when the change touches the core loop (the
simulation, the shared world and its server, the page's frame loop, the 3D scene and
camera, the smoke test, the packages) by more than a small fix: over 40 lines there, or a
file of it new or gone. A word, a box on the start screen, a HUD widget, data, looks,
docs, tests and scripts are done with `check` alone. The script (`scripts/verify.mjs`)
says why it ran smoke or not, and an agent's judgement goes over it both ways
(`--smoke`, `--fast`). It replaces "run smoke before committing anything that touches
gameplay, rendering or `src/data/`" and "push as soon as `npm run verify` passes" meaning
smoke every time (2026-12-14). A smoke step is still added for a new feature the player
does. Because several sessions run at once and two smoke runs fail each other, a smoke run
now waits by itself for another to end.

## 2026-12-19

**Out of a car the police give you a moment, and the arrest bar is seen.** The owner:
"понякога като сляза от колата и ме гони полиция ме хваща за 200мс, прекалено е бързо,
ИЗНЕВИДЕЛИЦА, синия бар не се вижда изобщо дори". Two causes: the bar a stopped car had
filled (5 s in a car) went on at the pace on foot (1.6 s), so a car's four fifths ended a third
of a second after stepping out, before anyone can run; and the bar was drawn under the notices
and the banners (the first star brings one), in English. Now, stepping out of a car the bar
stands still for a second (`ARREST.outOfCar`), the officers' moment to grab you, and it is a
plate of its own over the hero, above everything in play, in Bulgarian, saying to run or to
drive off (`render/hud/ArrestBar.ts`). A pause rather than a bar started again: one started
again could be emptied by stepping out and in again.

**An achievement's banner says what was done.** The owner, of the banner of „Изпарих се“:
"добави да се вижда и КРАТКО описание какво е всеки един achievement, сега не е много ясно
какво се случва". Under its name and its cash the banner now shows the achievement's own
`text` (the line its page shows: „Измъкни се от полицията“), smaller; no new words were
written for it. Many earned at once keep their one banner. Straight into `main`, as the
achievements go.

**A phone steers by its buttons alone.** The owner: "махни при контролите накланяето на
телефона да завива, изобщо не е яко", "т.е. за телефон си остават само бутоните на екрана".
Steering by turning the phone like a wheel (the НАКЛОН button, chosen on 2026-12-17 with the
phone things of another browser game) is gone, with the phone's orientation sensor and the
button's toggled setting that only it used; ◀ ▶ steer, and a pad's stick still steers as far
as it is pushed. Do not bring tilting back unless asked.

**The writers' room: Claude writes jobs ahead of time, the owner says yes to each.** Stage 2
of the owner's "Етап 1 и 2" (below). Claude chose, until the owner says otherwise: a run
writes a few jobs for each kind of place named (`npm run write-jobs`), as a Message Batch of
Claude Opus 5.5 at half price with the game's brief cached, then an editor reads each draft
with what the program found in it, and the program checks the result on the real map; the
answers are kept on this machine and never asked again; a run may spend $5 and a month $25,
for all worktrees together. Nothing enters the game but by the owner's yes on the review page
(`joblab.html`), which shows every line a job may say, and a kept job is held to every test
of the game's own jobs. Written jobs never send anyone to a bar, a pub or a drinks shop (the
game's own may: the players are 13 and up). Why ahead of time and not live: see stage 1 below;
also a job read and approved once is safe for every player, and costs nothing while they play. The
first run's 20 jobs (hairdressers, recycling, opticians, car repairs, dentists) went in at
once at the owner's word, "вкарай всички, merge-вай всичко, ще тествам": the owner tests them
in play rather than one by one on the page.

**The jobs get new things to do before a model writes more of them.** The owner: "генератора
на куестове - трябва да го подобрим / искам да използваме ЛЛМ", "искам да генерираме супер яки
случайни куестове на база типа на точката", "най-вече помисли в посока РАЗНООБРАЗИЕ и да са все
пак яки и интересни". The key the owner gave is kept only where secrets are (`.env.local`, the
parameter store), never in git nor the page. Claude proposed stages and the owner chose "Етап 1 и 2".
Why the mechanics come first (stage 1): a model writing only words over the same steps (go
there, wait, come back) makes the same game in more words; diversity is in what the player
does. So the quest engine learned a riddle (no marker, only how warm, then clues), a picture
of a place, stops in any order, a car to follow and a rival to race that drive themselves,
and conditions any step may carry (on foot, in a kind of vehicle, under a speed), each with a
job written by hand. Stage 2 is the writers' room: a script asks Claude, ahead of time, to
write job templates by kind of place in the format the generator already reads, an editor
pass checks them, and they go into git after review. A model never runs during play: a step
may not wait on the network, the game must replay from its seed, and the shared world steps
everyone at once.

**Digits in a password too.** The owner, the same evening: "за парола позволи и цифри". A
password is now 6 to 12 small Latin letters and digits, in any order; the phone's keyboard for
it got the row of digits. Claude chose: digits alone stay refused, with words of their own
("добави и букви"): a date, a phone number or a PIN is the first thing anyone tries, and it was
the PIN the password replaced; so are easy letters with digits before or after them (qwerty123,
the name and a year, abc123), while letters of one's own with digits (kotka7, zelen42) are fine.

**A password in place of the PIN, ВХОД apart from НОВ ИГРАЧ, and every player from nothing.**
The owner: "пин-а го преправи на парола, само малки букви / до 12 символа, минимум 6 символа /
рестартирай всички усер-и, т.е. ги изтрий и всеки да започва от нулата", the flow tested and
"перфектен", "трябва да е ясно, че тов име вече е заето, или че паролата е грешна", and "да
няма заключване, защото ако знам например ника Све -> аз мога да го заключа лесно и нарочно".
Asked four questions, the owner took every recommendation: the form has two sides, ВХОД and
НОВ ИГРАЧ, so each refusal has its own words (a name taken, no player of that name, a wrong
password, a password too easy, the two not the same); the letters are Latin a–z only (a
Cyrillic а and a Latin a look the same, and a password would be wrong for no reason one can
see), capitals typed made small; a new player types the password twice (once and shown since 2026-12-24; there is no e-mail:
a password mistyped then is a name lost); a player who forgot theirs gets a new one from
Claude at the owner's word (`npm run player-password`), their progress kept. Claude chose:
no name is ever shut, a wrong password at ВХОД slows down only the address it came from (1 s,
2 s, 4 s… up to 30 s, forgotten after 15 minutes; an IPv6 one by its /64) and a device the
name knows comes in with its key and no password, so nobody can keep a player out of their
own name; НОВ ИГРАЧ with a name that is there says it is taken and checks no password (its
owner comes in by ВХОД), so no password can be guessed through it; the browser keeps
that key, never the password (one used elsewhere too is never left in the page); a new name
brings nothing of the browser's, which ended the debt *A new name trusts the browser's save*.
Every player of poligona.net and mp.poligona.net was deleted when it went live, after a
backup of the table. Replaces the 4-digit PIN of *The PIN and the server's store of players
come before the map* (below).

**A monument near says plainly to photograph it, and tells what is known.** The owner, of a
card that said only "Още не знаем повече за този паметник.": "защо няма текст? / искам да
става по-ясно като има паметник - да го снимам, сега играча няма как да знае, че трябва да
снима паметника". The one-time notice in the corner was missed, so near a monument not yet
photographed (within the 30 m a picture finds it from, on foot or in a car) a steady plate
over it says "Снимай паметника „…“ и научи какво е" with its key, C, and a phone's camera
button glows red; in photo mode corners round the monument turn green and a line says it is
in the picture. A monument with no article on the Bulgarian Wikipedia (77 of 223) now tells
what OSM and Wikidata map of it, when put up, how tall, of what, by whom, its description
(45 of them); only 34 still have nothing but their name and kind.
Then the owner wrote a card for the aviation monument themself and asked for every monument:
"текста не можеш ли ти да го генерираш за паметника?" and "въпроса ми е за всички паметници,
не може ли да се изкара това от теб и попълни". So the cards are written (`src/data/sightTexts.json`,
over what the bake found): the owner's as written, and for the rest a text Claude wrote from
sources found on the web, in its own words, only with facts a listed source gives (the
Sofia history museum's register, Wikipedia, Wikidata, the news); 209 of 222, with how sure
each is and its sources, and none for the 13 where nothing reliable was found (they keep what
the bake found). A text a model writes from memory about a little-known monument can be wrong:
the real-data rule is why every fact needs its source. About 30 pieces stand in the park of
the Museum of Socialist Art, where no source describes the works themselves: their cards
name the work and tell of the museum.

**What the page measures of itself: a few numbers on screen, all of it to CloudWatch.**
The owner first: "искам да виждам данните в реално време - скорост на мрежата, fps,
заявки/секунда … по подразбиране - спрени, за да мога и от телефона да диагностицирам",
then: "остави само най-важните на екрана / другите ги емитвяй в cloudwatch като
структурирани логове от всеки играч всяка секунда-2-5 по твоя преценка" and "за всеки играч
винаги емитвяй и ип адрес, дивайс, телефон, user agent и т. н. за да имаме хубаво
профилиране". So the page measures itself all the time (`render/Diagnostics.ts`); the
panel (pause → ДАННИ, F3), off until switched on, shows five lines: frames, the CPU's and
the GPU's load, memory, requests and their traffic, the network and the server's answer.
Every 5 s every browser, the panel on or not, posts all of it with its device (GPU, model
where Chrome tells it, screen, cores, memory, system, browser) and its player (name, where,
what they drive, the quality step) to `/api/diag`; the server adds the address, the user
agent and the country, city and network CloudFront passes on, and writes one
JSON line to CloudWatch Logs (`/poligona/diag`, 30 days). Every 5 s rather than every second:
a reading over 5 s still shows a stall (its slowest frame, its long tasks), at a fifth of the
lines; about two kilobytes a line, a couple of dollars a month even with many players,
and never past a gigabyte a day whatever anyone sends (`DIAG.log`). Written by our server rather than by the page: nothing of AWS in the page, and the
address is only known there. Then: "направи ми dashboard в cloudwatch с тези данни". So the
dashboard `poligona-diag` is code (`server/deploy/diagDashboard.mjs`, put by `npm run
diag-logs`), Logs Insights queries over the lines rather than metrics: any field can be asked
without changing what the server writes, paid only when it is opened.

**A player comes back where they were.** The owner: "играта не ми пази местоположението,
излизам влизам и не съм на старото ми място / това трябва да оцелява рестарти на браузер
както и рестарти на сървър / ок е да е +- 30секунди". So where the player is goes into
their progress (`place` in the save, `game/Whereabouts.ts`): on foot where they stood, at
the door of the room they were in, behind the wheel of their own car (home car or bought)
where they left it; a car taken, or another player's, stays behind and they come back on
foot beside where it was. The server writes it every `PLAYERS.keepEvery`, now 20 s (it was
60), when they leave and when it stops, so a crash loses at most that much and a deploy
nothing. A whole save written every 20 s a player is a few cents a day on DynamoDB even with
everyone playing; a place written apart from the save would save that and cost more code.

**A monument counts once it is photographed, and tells what it is.** The owner: "за да се
брои паметник за посетен - трябва да бъде сниман / ако покажеш и някаква смислена
информация за паметника - това ще е супер / да направи играта по-образователна / да научим
повече за София / наоример Кой е Димитър Списаревски? / т.е. паметника да кажем се вижда с
не огромен, но видим червен стълб / спираме пред него, снимаме го, показва ни кратка
информация какво виждаме и какво представлява, натиксаме ок". Claude proposed it as built,
and the owner said "Да, започни":
- a thin red column (not huge, but seen from far off) over each monument this player has
  not photographed; coming near one, a notice says to photograph it (later the same day a
  steady plate, see above);
- only a photo counts it, and the server decides: photo mode's shutter tells where its
  camera stood, and a monument within 30 m of it, near the middle of the picture and with
  no wall between, is found;
- the first photo of one opens a card, a short Bulgarian text and ОК. The text is the
  beginning of the Bulgarian Wikipedia's article (the monument's own, or the person's it is
  for), baked once into our data, never asked while playing; a monument with none tells
  its inscription;
- monuments found by walking past before this stay found; from now on only a photo counts.
The education is the point: the text says who the person was, not only what the stone is.

## 2026-12-18

**Together before the map.** Asked which stage of `docs/tasks/achievements.md` comes next, the
map (stage 3) or playing together (stage 4), the owner said "Заедно (етап 4)". So the title
under the name, the line to everyone, the players' profiles and the achievements for two came
first, straight into `main` as the stages do (*The achievements go straight into main*): what
the shared world tells a page grew (the `who` rows), how the play goes is untouched.

**The PIN and the server's store of players come before the map.** (The PIN became a password
on 2026-12-19: *A password in place of the PIN*, above.) Asked where the stats
are kept ("къде записваме статистиките?": in the browser's save) and "защо не използваме
dynamodb или друг store", Claude answered that a store needs to know who a player is, so it
comes with the PIN, and proposed DynamoDB: it lives apart from the machine (a new machine or
a lost disk loses no player), it is paid by the request (cents a month for us), and the
machine reaches it with its own role, no key to keep. Asked whether that (stage 5 of
`docs/tasks/achievements.md`) or the map (stage 3) comes next, the owner said "Продължи с
ПИН-а и DynamoDB". Claude made the PIN asked of every name: a name is a player, made the
first time it comes with the PIN it brings and the save its browser brings, and the server
keeps their progress from then on (a name anyone could take could carry no progress). It
went straight into `main`, as the stages do (*The achievements go straight into main*):
how the play itself goes in the shared world is untouched, only how a player comes in.

**The achievements go straight into main.** Asked whether to merge the plan and the
sights (stage 0), the owner said "направо сливай с мейн и продължавай": merge into `main`
and go on to the next stage without waiting. Claude takes it for the stages of
`docs/tasks/achievements.md`: stage 1 (the stats) went straight into `main`, though it
changes what a player's snapshot tells of their stats (what changed, in place of all of
them) and lets the server take a larger join (the save it brings); the play itself
(steps, prediction, the world's snapshots) is untouched. A change to how the play in the
shared world works still goes as a pull request into `multiplayer` for the owner's
review (2026-12-17).

**Stats and achievements: the plan, and the owner's answers.** "Това е нещо, което много
кара хората да влизат и да играят … планирай го", including "брой взривени автомобили,
колко километра примерно си карал с открадната полицайска кола". Asked ten questions,
each with a recommendation, the owner took them all ("Съгласен с всички"):
progress is carried between devices by a PIN (no accounts), which the owner then made
four digits, the player's own beside their name ("пин-а към потребителя да е от 4
цифри"; Claude had proposed six letters); rewards are cash plus
things only an achievement gives (a paint, a horn, a title, a car in the garage: 100 km
in a taken police car makes it yours); other players see them (a title under the name, a
line to everyone, a player's profile); leaderboards and "first on the server" come later,
once the server remembers players; a daily challenge, and a streak that never punishes a
missed day; about five achievements in the first ten minutes and goals for months (about
150 written, plus three per neighbourhood and one per park and monument made from the
map); funny names, which Claude proposes and the owner strikes out; every mischief with
machines counts (cars blown up, police cars taken, stars, escapes, hospital), nothing done
to a person; "my neighbourhood, my block" is chosen by the player and kept only in their
browser; about 15% are secret (replaced on 2026-12-26: none is). The stages: `docs/tasks/achievements.md`.

**For 13 and up, fun, and never violent to people.** The owner, so that every agent
keeps it in mind: when we say the game is for children, it is for children from 13 up
("игра за 13 плюс деца"), and adults must enjoy it too. "Целта не е да направим
стерилна игра. Играта трябва да е забавна. Тя трябва да е яка. Трябва да се кефат хора,
включително възрастни." Some violence is allowed, as long as it is not about people:
"някой ден можем да направим някаква въздушна битка. Или, например, с коли тип
Кармагедон, колите да се блъскат и да се състезават една друга." What never comes in
is explicit violence against a person: "да блъснеш човек, да сгазиш човек или да
стреляш по човек", and so no weapons; nor "брутализмите, които ги правят Grand Theft
Auto". What it means for the code: machines may fight machines (ramming races and
arenas of cars, one day planes against planes), people stay ghosts to moving cars, the
police only chase and arrest, nobody is killed. This widens **A peaceful game**
(2026-12-15): a gentle game is no longer the aim, a fun one is; the line is the person.

**Latin names are read as Bulgarian writes them, and the code decides how.** Shown "Sofia
Tech Park" read as "Теч Парк", the owner: "правилното е тех парк … може би има неща, за които
се чудиш как е правилно, но може би и ти можеш да намериш информация в интернет с някакви
нормални търсения … Така че се опитай сам да решиш тези въпроси. Няма да може човек да ги
гледа". So every word of the store's Latin names was given its Bulgarian reading
(`WORD_READINGS`: English in Bulgarian practical transcription, the established forms, other
languages read in their own), brands looked up in how the Bulgarian press and the firms
themselves write them; nobody reviews the list by hand.

**A fire brigade, and a fire engine you can take and spray.** The owner: "когато има,
например, две коли, които се взривят в радиус … да дойде пожарна. Хубава голяма пожарна,
която с истински маркуч и истинска вода гаси колите … Ако има, например, 5 коли, нека да
дойдат 2 пожарни … Искам да може да се открадне пожарна, бибитката й да бъде на пожарна
звука, т.е. сирена, но също така маркуча … да може да пръска и да се върти … и той да
избутва хората, пък може би в някаква степен леко и другите коли". So a burnt-out car now
burns on (two and a half minutes, `FIRE.wreckBurns`) instead of going out in seven
seconds; two burning within 45 m of each other call the brigade, one engine for every three
cars (2 cars: one, 5 cars: two, at most three), sent from out of everyone's sight with its
siren on, by the roads and straight across the last stretch. The engine is a real one of
Sofia's (a MAN TGM with a Rosenbauer body, red, the white band, the blue beacons, the ladder),
and its hose is the roof cannon real engines carry: it turns where it is aimed and throws as
far as it is aimed, up to 34 m. Its water puts out a burning wreck in a few seconds, saves a
car that burns before it blows up, knocks people over along the jet (thrown, they land, lie a
moment and get up, unhurt: the same throw as off a motorbike), shoves cars a little (less the
heavier they are) and drops motorbikes. Taken by a player, its horn is its siren (a fire
engine's own: two-tone or wail), the cannon follows where they look and sprays while the
left mouse button, R or the phone's ВОДА is held. Its water's sound is synthesised until it
has a recording. Peaceful as everything: water hurts nobody.

**The aerial photos, parked cars and tree crowns cover all of Sofia.** Asked why the Tab
map showed photos only in a square round Poligona, and told it was the district's photos,
the owner: "с колите също, имаме време, просто бъди сигурен, че следиш прогреса, процеса и
всичко е точно / нямаме причини да искаме да спестим данни, нали". So the photos were baked
for the whole wide map (zooms 15–19, 144,000 tiles, 2.3 GB), on the game server where the
disk is, and the cars and crowns found in them over the city; the run tells how far it is.

**The game knows Sofia's neighbourhoods; jobs reach up to 3 km; achievements later.**
Asked what is left for the quests, the owner: "1. да, но например до 3км, не по-големи,
иначе закарай ме до летището е супер / 2. да, това е яко, това е топ да знаем кварталите /
3. това е супер -> achivements … ТОВА ЩЕ Е ЕМНОГО ЯКО!!!!! Отделна дебела тема, pending /
4. Това е супер яко". So the neighbourhoods' real borders come from OSM (`src/data/districts.json`)
and the game names the one you are in and come into; a job's places stay within 3 km of
each other (a run to the airport is welcome); jobs by chain and cuisine come next.
Achievements (every neighbourhood visited, every monument, lake, park found) are a
big topic of their own, waiting: not built yet. LLM jobs, the metro, events and the dog
walk wait too.

**Google's details and photos: only the free ones a month.** Shown what filling all of
Sofia would cost (about $680 once: an id search is free, then details $20 and a photo $7
per 1,000), the owner: "Подробности + Снимка не ни интересуват чак толкова, нека са си 1000
на месец, това е ок / просто куестовете ще работят с всичко и ако има подробности и снимка
- добре, ако няма - whatever dude / Работно време не ни интересува особено". So the
import keeps `--dollars 0` (the monthly timer), no paid run; a job works with any place,
and a place's details, photo and hours are a bonus where they are, never needed.

**A CDN in front of poligona.net, keeping things for up to a week.** Asked whether
serving the tiles through our server was not too much traffic and whether S3 would be
better, the machine had sent 24 GB in 21 hours. S3 would send the same bytes at the same
price; a CDN keeps them near the player. The owner: "да, супер, дълъг кеш в CDN-а,
например сложи седмица… дори в София има цдн, и няма да ходи до Франкфурт". So
CloudFront stands in front of the site of `main`, the machine stays the only origin
(nothing of the page changes: it still asks only its own site), and the CDN keeps an
answer as long as the machine says, at most `cdn.maxDays` = 7. Tilesets are never kept
by it (a new disk must not be asked for what an old one named), nor the page; files of a
build with no version in their names are checked with the machine each time.

**Chains' logos.** Offered the logos of the chains a place belongs to (OSM's `brand:wikidata`,
the brand's logo on Wikidata and Commons, free), the owner: "това е яко, хайде да го видим".
A branch's record carries its chain's `logo` (one 256 px WebP per brand, transparent), apart
from its photos: a logo is not a picture of the place.

**The places of all Sofia from OSM, a run that tells how far it is.** With the game on all
of Sofia, the owner: "ОСМ - да, пусни го да върви и ми давай report до къде е, трябва ми
статус, не просто да збие някакъв скрипт за два часа". The places import asks OSM over the
city map's area, in its pieces, ten seconds apart (free, and polite to Overpass); Google
stays on the district, whose free calls a month it about fills, so past the district a
place has only what OSM knows until more is decided. A run writes how far it is
(`places/progress.json`, served at `/api/places/progress`): its phase, how many of the
phase's items are done of how many, the calls made, and why it stopped.

**Planes turn tighter than real ones.** The owner, after flying the 747: "направи ги
по-маневрени, боинг 747 пробвах, завива прекалено бавно, може би е реалистично, но не е
практично". A bank turns a plane `PLANES.turn` (3) times as tight as a real one, as if
gravity were that much stronger for the turn alone, so a level turn costs no more height
or speed; the airliners also bank up to 57° (was 40–46°) and roll into it about twice as
fast. A 747 now goes round in about 20 s (was two minutes), an A320 in 20 s, a Cessna in
under 7 s. The same choice as the bikes' tighter turn.

**Planes at Sofia airport, flown by their own physics.** The owner: "трябват ми модели
на самолети / малки самолети и големи самолети като боинг 747 / които да са на летището в
София / и да мога да ги карам / да мога да летя с тях / да имат собствена физика / големите
самолети да им трябва писта за да излетят, примерно да вдигнат скорост 400 или 500км/ч /
малките и 100км/ч да им стига или там 200км/ч знам ли". Six real planes, from their spec
sheets: a Cessna 172, an aerobatic Extra 330, a Pilatus PC-12, an Airbus A320, a Boeing
737-800 and a Boeing 747-400, in made-up paint (no airline's). They stand at the airport's
real stands, read once from OpenStreetMap (Terminal 1 and 2, the small stands, the general
aviation apron), with a 747 and a Cessna lined up on runway 09/27, and a plane left
elsewhere goes back to its stand after a while. Taking one is no theft.

How they fly: W / S move the throttle lever, A / D bank (on the ground: the nose wheel),
Space pulls the nose up, Shift pushes it down; let go and it levels itself. The wings
lift as the square of the speed, so a plane leaves the ground only near its own lift-off
speed, and only when pulled up. These are the real ones, not the owner's example of
400–500 km/h: a 747 lifts off at about 300 km/h after some 2.2 km of the 3.6 km runway
(at 500 km/h it would need more runway than Sofia has), an A320 at about 245 km/h after
1.2 km, a Cessna at about 90 km/h after under 200 m; each is one number (`rotate`). A
plane climbs to 3 km at most; a hard landing (or one with a wing down) is a crash, as a
car's. A plane that catches fire in the air loses its engines but can be glided down,
and goes up only once on the ground; nobody gets out in the air; a plane flies over buildings lower than it is. Up high
the view reaches up to ten times as far, so the city is seen below. Planes show no dents.

**The sun sets at ten, a world starts at ten in the morning.** "в колко часа е тъмно?", then
"10:00 - ок, но 17:30 е много рано за залез, залез в 21:30, 22:00 здрач": the evening's
sky (the golden hour, the sunset, the dusk, the first night) is four hours later, the sun
sets at 22:00 and night falls at about 23:20; the evening's sounds (crickets, birds, dogs)
moved with it. The day still lasts nine minutes and the night a minute and forty seconds,
so a game hour of day is shorter now. A new world (the server starts one at every
deploy) starts at 10:00, the sunset some six minutes later. Replaces the 14:30 start of
"A long day, a short night" (2026-12-17).

**The try-out site tiles.poligona.net is gone.** With the map in cells and all of Sofia
in `main` (2026-12-17), the owner: "махни tiles.poligona.net". Its entry left
`server/deploy/sites.json` (the machine stops a site taken off the list), and its unit's
files and DNS name were removed by hand. The wide map `sofia` stays: poligona.net plays
on it.

## 2026-12-17

**One player can ride in another's car.** The owner: "докато играч А кара кола - играч Б
да може да влезе / но играч Б само се вози и не може да управлява / може да слезе със
същите правила - автомобила трябва да е почти напълно спрян". F by a car another player
drives takes a free seat (a car seats four with the driver, a two-seater two, a van three, a lorry two) while
it stands almost still (1.5 m/s), and out again only then; a rider's keys and horn do
nothing to the car, which their browser runs on its driver's controls, as it does the cars
round it. When the driver gets out, the riders stay in the standing car until they get out
too. Everyone in a car feels its knocks, is told it burns, and goes to hospital if it blows
up with them in it; out of a burning car they may jump as a driver may. A rider's quest
never takes the driver's car for theirs. To tell a driver from a rider a browser now knows
its player, and the others, by the server's slot ids (it had ids of its own, so a car's
`driverSlot` and `owner` never matched them there). A change to how the shared world
works: a pull request into `multiplayer`, tried on mp.poligona.net.

**The start screen tells what is new.** "при нова версия - давай какво е новото
последните 5 версии / всеки комит в мейн - е нова версия и трябва да носи какво е новото
… измисли как да го организираш … текстовете трябва да са кратки". Each commit tells it
in its own message, in lines `Ново: …` (short, Bulgarian; `Ново: -` for what no player
sees; since 2026-12-28 every task is told), and the build reads them out of git: no file that every commit edits, so agents
working side by side never meet in it (the top of this file is such a place, and does
conflict). The `commit-msg` hook refuses a commit without one; the start screen lists
the newest five versions, each by its date and time. The versions before this were
written once by hand (`EARLIER` in `src/data/whatsNew.ts`).

**People with a job stand out in the open.** "Сайт-квестовете прекалено често хората са в
някакви храсти или във въздуха… не ги слагай в дървета и в храсти, а на по-открити и
видими места". Someone who asks for a job, and the places a job sends you to, stand on the
pavement (snap `open`) at the nearest spot along the street that is clear of a tree's
crown seen in the aerial photos and of bushes and lawns in the map (`OPEN_SPOT`). Of the
people a test makes across the district, about one in seventeen stood in a tree before;
none does now. One standing on a bush top showed as "in the air", since the ground there
is measured from Google's city.

**A long day, a short night.** "да се стъмва по-късно, прекалено дълга е нощта": the day
(sunrise to sunset) lasts nine minutes (was eight), the night a minute and forty seconds
(was three), so the dark part, after the dusk, is about a minute and a half. A new world
starts at 14:30, some three minutes before the sunset (replaced on 2026-12-18: 10:00,
sunset at 22:00). The hours of the sky stay as they
are: only how fast the clock runs by day and by night changed.
**Grey dots for the other players on both maps; the camera rides higher behind a lorry.**
The owner: "сложи сиви точки на другите играчи и на картата" and "за камион мръдни
камерата малко по-отгоре да се вижда, под по-плитък ъгъл". The minimap holds each other
player's dot at its rim when they are further; the Tab map names them. Behind a van or a
lorry the camera rises 2 m (was 1.2) for each metre the body stands above a car's and
looks down on the load a little (`tall` in `src/data/views.ts`).

**The old memory may double before V8 collects it.** With the files in a process of their
own ("Слей PR 14"), two minutes of 590 requests in ten seconds no longer touched the
world (its memory outside the heap stood at 24 MB, its thread did less). One full
collection still came after four minutes of six players, 34 steps lost: the V8 of the
machine's node (22) lets the old memory grow by only some 60 MB over the map's gigabyte
before it collects. The switch that lets it double had been tried and dropped as not
needed, on the evidence of a run on a newer node (26) on another machine, which grows
its heap by its own rule: what the machine's node does is measured on the machine.
**A browser keeps its pace by the server, and a late step is never played late.** In the
server's log the owner's own line lost 14 to 26 steps of commands in ten seconds, the
bots' almost none ("сега давай това"). A browser's frames are uneven and it drops steps
when one takes long, so its commands came now too late (the server went on with the keys
it had, then played the late step after all, moving every step after it), now in piles
(some thrown away, some let go by): each of those is the player's own car put right by a
step's drive, several times a second. Now every step of the world plays the player's
next step whether it has come or not, a step that comes late only gives its keys, and
the server tells how early the steps come so that the browser runs a little faster or
slower (5%) to stay just ahead (`net/Pacing.ts`).

**Grey arrows point to the other players.** The owner: "сложи сиви стрелки, които сочат
към всеки един участник, до 20, с името му, като червената". Round the screen's centre,
outside the red and the blue ones, smaller: one to each other player, nearest first, at
most 20, the name and how far written by it; none for a player within 14 m (their name is
over them). Every browser is told every player already, so this is the HUD alone.

**Cars reverse fast; in a car the police take longer to arrest you.** The owner: "колите
на задна скорост са твърде бавни" and "полицията, когато си в автомобил трябва да
арестува по-бавно". Reverse tops out at about 0.4 of a car's top speed (it was 25–36
km/h), pulling almost as hard as first gear. An officer at a stopped car's door fills the
arrest bar in 5 s (on foot it stays 1.6 s), so a car boxed in still has a moment to get
away; the times are data (`ARREST` in `src/data/wanted.ts`).

**Motorbikes, fast ones on Цариградско, and a fall throws the rider.** The owner:
"искам да генерираш и да имаме модели на мотори, яки и бързи, и да си имат собствена
фидика. Освен спрели, да карат и доста бързо по Цариградско шосе, особени пистови
мотори", and then: "от мотор когато паднеш, ти или друг, спрямо скоростта трябва да
отхвърча". Real bikes seen in Sofia (superbikes, nakeds, an adventure bike, scooters),
drawn in code from their real sizes, a real person on each. Decided by the code owner:
a bike's own physics is a lean (it leans into a turn at its own rate, and the lean makes
the turn, as on a real bike; the front wheel lifts under full throttle low down, the back
under hard braking), worked out from what a car's row already holds (the front wheel's
angle, the speed, the throttle), so the server, the snapshots and the browsers'
prediction needed no new state for the ride. On Цариградско the superbikes come far more
often and ride well over the others, changing lanes round slower cars or riding between
them. A knock above `MOTORBIKES.throw.at` throws the rider off with the bike's speed:
through the air, down on the road, sliding, lying, up again, nobody hurt (the game is
peaceful), whoever rides, a player or a rider of the traffic; decided where a crash's
damage is, on the server, and told in the rows (the throw's phase, the bike `fallen`). A
bike has no dents nor parts to lose.

**A fall off a bike: a short slide, and a player holds on harder.** The owner, after
trying it: "човека и мотора се плъзгат ПРЕКАЛЕНО много, трябва да е поне 3-4 ПЪТИ
по-малко както и по-трудно играча да пада от мотора". A thrown rider now goes about a
third as far as before (less of the bike's speed and lift, a bounce that takes half, a
slide on the road that stops within a few metres), the bike down on its side scrapes to
a stop over a third of the way it did (`MOTORBIKES.throw.bikeSlide`), and a player is
thrown only by a knock past `atPlayer` (a rider of the traffic still past `at`).

**Bikes turn tighter than real ones.** The owner: "моторите завиват прекалено малко,
трябва да са по-маневрени / добре се накланят, но завиването е малко". The lean stays
the one a real bike shows; the turn it makes is `MOTORBIKES.turn` (3) times as tight
(the lean and the turn worked out with gravity that many times stronger), so a bike now
turns tighter than a car at any speed, where a real one at speed swung wider.

**A crash knocks parts off a car.** The owner, after the dents: "може ли на колите,
когато се блъскат, да им се чупят разни брони, да падат цели детайли, като по
кармагедон играта". Only the idea is taken (parts that hang, then fall and lie on the
road), nothing of that game. Bumpers, the bonnet, the boot lid, the front doors, the
door mirrors and a rear wing each go in two stages: a knock on their stretch of the car
loosens them (they hang: a bumper by one end, a bonnet popped, a door ajar), a harder or
a second one takes them off; a loose one works itself off at speed, a car that blows up
throws them all. Decided by the code owner while building: looks only, as dents are (a
car with no bumper drives as before, so the server's physics and the browsers' prediction
stay one); decided on the server and told with the dents, in the same row; the fallen
part lies on the road in each browser's own view, as smoke does (cars drive through it
and kick it along, it sinks away after a while): making it a thing of the world would be
one more entity for the server to step and tell, for a look. A repair puts the parts
back; a save does not keep them. Wheels stay on: a car on three wheels would have to
drive differently.

**The police play the fast sirens; every car around is heard by its own engine.** Having
tried them in the sound lab, the owner: "Бърза; Вой и бърза са топ", and "по-често
използвай записани двигатели, те са доста яки, за всички коли". Each police car plays one
of the two (`CITY_SOUND.siren`, by its id). Every car but the trailers already had a
recorded engine, but only the player's own was heard: now the nearest cars driven round
the player (three, two on a phone) play theirs too, by where they are and how they drive,
through the street (`CITY_SOUND.traffic`).

**The police sound like police.** The owner: "сирената на полицията изобщо не е
полицайка". The siren was a two-tone hi-lo, which in Sofia is not a police car: it is now
a real patrol car's wail, each loop exactly whole cycles of it, and its stand-in while it
loads a wail too. Other real sirens (another wail, a fast one, wail with fast) and the old
one are on `soundlab.html` and `?siren=<id>`, for the owner to choose.

**A new game starts in a random top car.** The owner: "направи старта да е със случайна
кола, но от топ колите". Each player now comes in behind the wheel of one of the sports
cars (`starterVehicle.vehicles`: M5, M4, Mustang, RS 6, GT-R, AMG GT, 911, Huracán),
picked by the seeded `g.rng`, and finds the same one again after a wreck.


**Nothing that moves buffers runs in the world's process.** With the collector tamed and on
the server ("Пусни го"), six players played three and a half minutes on poligona.net with
not one step lost. Then a real player joined, their browser asked for the tiles of their
view (up to 760 requests and 63 MB in ten seconds, most fetched from Google on the way),
and the world stood still for 0.4 to 1 s about every ten seconds, even with that one
player alone: the tiles' buffers are memory outside V8's heap, and V8 collects in full
for every 64 MB of them. This is also what the first evening was (55,000 tiles went
through the server while six played). The tiles, the places and the map are now answered
by a process of their own (`server/files.ts`, the site's `filesPort`), with its own
memory, collector and core.
**Horns are rare; a police car's siren is heard, and the street makes way for it.**
The owner, playing: "чуват се клаксони прекалено често", "полицейската кола трябва
винаги да е със сирена, когато ни гони", "нейната бибитка трябва да пуска и спира
сирената, не да е просто бип бип", and "когато полицейската кола е със сирена - другите
коли да й правят път. И хора". Only some drivers honk when stuck, later and seldom, and
never two horns at once (`honk` in `WORLD_CONFIG.ambient`). The siren was worked out on
the game server, where nobody listens, so in the shared world it was silent: a browser
now hears the nearest car with its siren on. The horn of a police car the player drives
switches its siren on and off. Cars a siren comes up behind pull over to the kerb and
stop, others slow down; people in its way step aside (`siren`).

**What we take from another browser driving game.** Shown what a browser port of an old
street-racing game does well (its own code for phones, its free roam and its looks; none
of that game's art, sound or data is ours to take), the owner chose: the phone and
browser things, "всичко без геймпад и волан"; talking between players (set phrases,
friends, kept names) "засега не"; the picture (cars' headlights lighting the city,
visible dents, a photo mode) "ооо да, яко"; and of the shared world's ideas "някои от
нещата дали ни трябват - аз не мога да преценя ти ми кажи", so those are the code
owner's call. Done for phones: sound past an iPhone's silent switch, the screen kept
awake after the page comes back, nothing left held when the page is covered, a page
that loads again when the phone takes its graphics away, a buzz under the thumbs, the
quality step remembered, a `[gone]` line in the server's log when a phone killed the
tab, and steering by turning the phone like a wheel (НАКЛОН; taken out again on
2026-12-19). Left out on judgement,
not forgotten: measuring the screen's refresh rate (our steps do not follow it) and a
service worker for the page itself (a page that loses its server already loads again).
A gamepad and a wheel stay unbuilt until asked. Decided while building the
picture: dents are looks only and are not kept in a save (it does not keep a car's health
either); a picture can be taken only from a car that stands (under 6 km/h), since in the
shared world nothing stops for one player, and the player is then out of the action as on
the map; a picture carries `poligona.net` and the city's attribution; nothing was sent
anywhere by the game, the player saved or shared it (since 2026-12-28 it goes into their album).

**A step leaves nothing behind for the collector.** With the routes fixed and on the
server ("Слей PR 7"), its new log showed the next cause within a minute of six players:
a full collection of memory stopped the world for 539 ms and 20 steps were lost, with
the heap filling by 12 MB a second towards the next one. The grids of the cars and the
people, emptied and filled anew 60 times a second, left that behind (found with `npm run
loadtest -- --garbage`); they now use their cells again (`SpatialHashGrid.clear`) and
the heap stands still. The full collection itself still takes half a second when it
comes (the map is a gigabyte of small objects): it must come rarely.

**The full collection is ours to time: when nobody plays.** With that merged too ("Слей
и двата"), six players for two minutes on poligona.net still met one stall of 0.6 s (23
steps lost). V8 itself asked for it, for two reasons its trace named: the buffers of the
sockets' compression (16 KB each, alive just long enough to outlive the young
generation: a megabyte a second that only a full collection frees, and V8 runs one for
every 64 MB of them), and a server that leaves little garbage looks idle to it, so it
collects in full "to give memory back" (its memory reducer). The compression now works
in small buffers, node is started without the reducer (`NODE_FLAGS`,
`server/collector.ts`), and the server runs the full collection itself once the last
player has left. The same log showed a step of 85 ms each time someone with a job first
appeared for a player: every player sorted the whole city's places out by kind for
themselves; that is the world's now, done once at the start (`g.places`).

**The shared world must hold several players on the whole city, and the server says how
it is doing.** The first evening several people played together on poligona.net (six,
on the map of all Sofia): "беше ИЗКЛЮЗИТЕЛНО неработещ мултиплеъра: прескачаше, коли се
връщаха назад, напред, все едно назад във времето… ако нямаш достатъчно метрики - добави
си, но трябва да го оправим". The server's log had nothing to tell what had happened, so
it now writes a line every ten seconds while anyone plays (how long the steps took, how
late its timer came, steps and commands lost, the collector, each player's line:
`server/metrics.ts`) and a line at once for a step that took far too long; `npm run
loadtest` and `scripts/loadtest/bots.mjs` play several players against it. Measured
with them: each player's GPS looked for its route anew every 0.7 s, over the whole
city's streets since that morning (a route of 8 km: 15 to 30 ms here, three times that
on the server, the whole world standing still meanwhile), and a step that long loses
the world's time and the players' commands, which is what was seen. A route is now
looked for once, a little each step within an allowance all the players share
(`systems/Routes.ts`), and kept while the player follows it. And a stall, whatever
causes the next one, must show as a moment's stillness and not as time going back: the
server makes up the steps it missed instead of dropping them (`server/pace.ts`), and a
browser no longer takes a late snapshot's word for the server's time (it pulled
everything drawn in the past back by the lateness, then let it run on: `NET.clock`).
Each player now sees their own line, faintly after the frames a second («мрежа 48 ms»,
and «пауза» when the world held its breath), so "it jumps" comes with a number.

**Every vehicle sounds like a real engine.** The owner found all four recorded engines
"доста готини" and approved every download from the free bundles: "сваляй на воля и
вкарвай в симулатора… колкото повече и по-яки, толкова по-добре"; the owner listens on
the sound lab and gives feedback. Twenty engines (a 911 SC flat six, a Ferrari 488, a
Testarossa, Camaro and Corvette V8s, a 370Z V6, an S2000, an RX-7, an Octavia 1.6, a
Polonez, a Cummins diesel, a Volvo lorry…) are cut from takes held at steady revs, and
every vehicle has one; recordings with no held revs (only idling and blips) and pairs of
loops whose pitches could not be matched were left out.

**All of Sofia goes into `main`: poligona.net plays on the whole city.** Having driven
tiles.poligona.net ("това е страшно добро"), and told that `main` still played on the
district: "всичко качи на мейн". The branch `tiles` is merged into `main` and
poligona.net's site takes the map `sofia` (`server/deploy/sites.json`); the machine
goes from 4 to 8 GB (t4g.large), as two servers each hold the whole city and the builds
run beside them ("за сървъра не се притеснявай, ако има нужда - вдигни му ресурсите").
The story, the photos and the start stay in the district. The tag `main-before-cells`
is `main` as it was before.

**Google's city no longer moves the camera.** Driving the whole city on
tiles.poligona.net: "имам чувството, че когато минавам през разделители нещо се бъгва
камерата… слагахме една логика да приближи камерата, когато сме в текстура или нещо от
сорта - това го махни изцяло". The third-person camera stopped in front of whatever of
the photographed city stood between it and the hero (2026-12-15, below); along a
boulevard that is every tree, lamp and barrier of the median, so it jumped in and out.
Removed entirely: only the map's walls pull the camera in. What comes right up to the
lens still fades out (`GOOGLE_3D.nearFade`), so a camera that ends up inside a
photographed wall sees through it instead of its skin. This replaces "the camera never
goes inside Google's city" in the entry of 2026-12-15.

**Recorded engines from loops at steady revs, tried in the game before buying.** The owner
wanted to hear real engines while driving before paying for a pack ("крайната цел е звуците
да звучат яко в нашия симулатор, а не просто като файлове… да пробваме в симулатора кое как
е"), and found the free Sonniss GDC bundles; the owner approved the downloads. Pole Position's
"steady RPMs" takes (a car driven holding its revs at several steps) and Soundholder's rpm
loops became four engines: a Ferrari Testarossa (the Huracán), a Ford Crown Victoria V8 (the
M5, the car a game starts in), a Dodge Challenger Hemi (the Mustang) and a Porsche Cayenne V8
(the RS 6). The other cars keep the synthesised engine, to compare; `?engine=` puts any of
them in the player's car.

**Cars stay drawn in code, for now: one style for the whole fleet beats a few real
models.** Asked to weigh ready-made 3D car models, the owner saw a prototype with real
glTF models of an Octavia, a 911 Turbo S and a sports car in the city ("батеее, така
изглеждат супер брутално") and first chose a hybrid (models near the camera, code-drawn
cars further away). Then: "как така само три коли, не става така… не може 3 коли да имат
модели, 50 да нямат… не може всичко да изглежда различно": at least 50 kinds of cars,
vans and lorries, all from one library in one style, even if plainer. No such library
of real cars was found (the closest: a paid pack of 100 realistic low-poly cars on the
Unity Asset Store; the rest are generic or toy-like), and the owner decided: "засега
оставаме с това, което имаме в момента, грозно е, но е консистентно и много бързо правим
нови". Rule 6 stands: every vehicle is drawn in code, and a new car is one `car({...})`
entry. The prototype (loader, flattening and batching, lamps, quality-step distance)
and the measurements stay on branch `proto/car-models` (`docs/car-models.md` there and
here) for when a library that covers the whole fleet turns up.

**People are real, rigged and animated.** With realism the focus, the owner asked for an
assessment of real people that walk, run and stand with recorded animation, and their
weight on a phone, and a page to look at them and write notes on each, as for the
sounds: "можеш да направиш една отделна страница … за да си ги гледаме и коментираме"
(`peoplelab.html`). Asked how easy more kinds of people are, the owner said to add them
all, "добави всичко, дрехите не се притеснявай" (each body keeps its own clothes for
now): all 115 Microsoft Rocketbox bodies, by group (adults, children, police,
construction, medical…); what one carries that is a weapon is left out, and a body is
loaded only when someone near wears it. The owner approved every download before it was
fetched. Then: "направо ги слагай в играта, за да видим": real people are the game's
look for everyone (rule 6 changed: people are no longer drawn in code), the boxes stay
for the far ones and with `?people=0`.

**The city sounds real.** The owner asked for ready recordings of the city: traffic far
off, birds in the morning, crickets and dogs in the evening, real sirens, steps, doors,
tyres on the asphalt, real crashes, people's voices in the street. They come from
Freesound (the owner approved the downloads), Sofia's own where there is one (the night
streets, a Sofia market's voices), and follow the game's hour. For the engines the owner
chose a paid pack of engines recorded at steady revs (the owner buys it); until then the
synthesised engine stays.

**Recorded engines are out again; the synthesised engine is back.** Engines played as
grains of real recordings "звучат супер изкуствено", the synthesised one was "доста
по-добър"; the horns stay ("супер"). Engines stay synthesised until another way is found
(the free recordings are drive-bys and revs, not steady revs a game can loop). The sound
lab stays, for judging what comes next. The city's own sounds (distant traffic, birds,
crickets and dogs, sirens, steps, doors, tyres, crashes, voices) are to come from ready
recordings; real car models and real walking animation are being assessed apart, with
their weight on phones.

**The map is cut into pieces, with all of Sofia in mind; tried on tiles.poligona.net.**
"трябва да помислиш за генерално архитектурно решение да нацепим картите … картата ще
става само по-голяма, например представи си цяла София, не може всичко да се зарежда".
Measured that day: the 9.6 km² district is 1.2 MB to download and 87 MB of memory once
built, all of it loaded and built at every start; all of Sofia would be about 26 times
that, more than a phone's browser or the server's 2 GB hold. Of the ways to do it (one
smaller file, our own cells loaded around the players, districts as separate worlds, a
ready-made map-tile format) the owner took the cells: "направи всичко нужно, мисли си за
цяла София", "в отделен бранч, който може да се тества, за да не счупим main, т.е. да
мога да отворя tiles.poligona.net и да го видя". So the work lives on the branch `tiles`
(its own site) until the owner says it works. The server may grow as it needs: "за
сървъра не се притеснявай, ако има нужда - вдигни му ресурсите, това не е никакъв
проблем".
Built and measured the same day on all of Sofia inside the ring road (327 km², 82 000
streets, 102 000 buildings, 2134 cells): the bake takes 10 s, the game server starts on
it in 7 s and holds about 1 GB (1.4 GB while starting), a browser holds the same 23
cells round its player as on the district alone, a route across the whole city is found
in 25 ms, and none of the story's 35 places moved. The story stays in its district (replaced on
2026-12-29 for the missions to come: it is told from booths in the neighbourhoods round it); the
photos, photographed cars and tree crowns still cover only the district.

**Real sounds, not synthesised ones: realism is the focus.** The horn sounded bad
("бибитката е много зле"); the owner asked for real sounds and different horns for
different cars, then removed the rule that all sound is synthesised: "изобщо правило
всичко да синтезираме сами не трябва да има, премахни го, искаме реализъм, това ни е
фокуса … трябва да използваме истински звуци", with ready-made horns and engines, "супер
яки и брутални за спортните коли, това е изключително важно". So sound comes from real
recordings (Freesound, approved by the owner, cut by `npm run build-sounds`, served from
our server), synthesis only for what has no recording yet. Each car has its own horn (a
size's horns, one per model, the pitch a little different per car); each engine is a
bank cut from a real engine idling, pulling and coasting, played in grains matched to the
revs; the sports cars have their own (a V10 for the Huracán, a V8 for the M4 and AMG GT,
a flat six for the 911…). `soundlab.html` lets the owner listen to every one of them.

**A phone types on the game's own keyboard.** Lying sideways, the owner's phone keyboard
covered the whole page, the name field too, and a form that fits above it was not enough
("така не става"). Of the owner's choices (make players hold the phone upright, a smaller
keyboard, our own small keyboard with letters and digits) the agent took our own: the
game is played sideways, and a page cannot make the phone's keyboard smaller. On a phone
the field is read-only and the game's keyboard (Bulgarian, laid out phonetically, and
Latin, with digits) sits under it; a computer keeps its real field. Later typing on a
phone (free conversations) uses the same keyboard.

**Only the shared world.** "Премахни single player версията изцяло, само multiplayer".
The menu has one button, ИГРАЙ: a name, then you are in the shared world; there is no
playing alone and no new game for a player. The engine keeps the game for one player
(the game server runs the same `Game`, and the tests drive it), and the page offers it
only to automated runs (`?solo=1`), which step the game without a server. This replaces
"`main` now offers playing alone or the shared world" in the entry below.

**A phone fills the screen, and the name form fits above its keyboard.** Reported by the
owner from a phone lying sideways: the game did not go full screen, and the keyboard
covered the whole page while the name was typed. Tapping ИГРАЙ now asks for full screen
at once (a tap is a gesture), every tap once play has begun asks again if the page is not full
screen, and the name form keeps to what the keyboard leaves: one row at the top of it.

**The shared world is on poligona.net.** The owner tried the merged work on
mp.poligona.net (the rollback of nearby cars, the save and garage fixes, the command
queue, the fragile loads) and said "работи добре, слей в main". `main` now offers playing
alone or the shared world. The branch `multiplayer` and mp.poligona.net stay as the
place where the next change to the shared world is tried first.

**One accident can cost a fragile load two knocks.** After the review a knock is counted
for each thing a car hits (one a moment for each car or wall), so a driver who hits a
parked car and is run into from behind at once has had two, and a load that takes one
is broken without a warning. Asked whether one accident should count as one knock, as it
did while a car counted one knock a moment whatever it hit, the owner chose "Остави както
е": it stays as the review made it (`PhysicsSystem.reportHit`).

## 2026-12-16

**Changes to the shared world go through a pull request and the owner's own review.**
"искам да го направиш на pull request с обяснение на проблема и решението / искам аз да
пусна независимо review / това е ДОСТА важна тема", and after reading the reviews:
"multiplayer-a е страшно основен за играта". A change to how the shared world works is
opened as a pull request into `multiplayer`, with the problem and the solution explained
(a short summary in Bulgarian first), and waits for the owner's independent review; what
the review finds is fixed before it is merged, older faults it turns up as pull requests of
their own. The first such review (two reviewers) found the design right and listed what
this file's next entry had left wrong; all of it was fixed.

**Knocks between cars happen in the browser at once: the full rollback, no shortcut.**
The owner saw that hitting another car in the shared world looked like driving into it
and then, about half a second later, the car moving ("изглежда сякаш влизам в другата
кола и тогава тя се мести, все едно има едни 500мс лаг"). Offered a quick local check, a
Rocket League-like rollback of the nearby cars, or trusting the browser, they chose the
whole rollback at once: "защо не направо пълно Б? никой не играе ограта, трябва ни
финално и правилно решение, нямаме бърза работа". So the browser moves its own car and
the cars near it in the present with the server's own physics, and on each snapshot puts
them back where the server had them and plays its steps since again (`net/Prediction.ts`);
the server still decides everything. Asked whether a ready library solves it ("няма ли
готови библиотеки, които решават въпроса?"): none does for a browser game with its own car
physics; what libraries give (rooms, the line, state sync) we already have.

**The game server in its own AWS account.** "we need to migrate from current aws account to a
new one", with the profile `poligona`. The machine, its bucket, its role and its
secrets moved to the game's own account; the Elastic IP moved with them, so the DNS of
poligona.net and the Google key's IP restriction stayed as they were, and the places
store and the certificates were copied from the old disk. Every AWS command for the
game uses `AWS_PROFILE=poligona`.

**Nine more jobs from the owner's list.** The owner sent ten job ideas ("Спирката на
контролата", "Забравеният буркан", "Аварийна аптека", "Къде паркирах снощи?", "Пазарът
затваря", "Спаси купона", "Пътна помощ с кабели", "Истинската баница", "Разходка на
кварталния любимец", "Нощен патрул") and then "започни с … по-яките поръчки". Nine are in
(`src/data/jobs.ts`), with the engine steps they needed (waiting at a place, looking at
one, a leg's own time, fragile loads, a car to find in a ring, hours of the day). Changed
to keep the game honest and for children: the nephew does not ride without a ticket, you
bring him the card he forgot; the party needs ice, coals and soft drinks, never
alcohol. The dog walk waits for a dog in the game (a companion, *Planned*).

**Multiplayer: solo or the shared world, progress in the browser, cars collide as
now.** Asked where each player's progress lives, what happens when two players' cars
meet and what poligona.net offers once multiplayer is merged, the owner chose:
progress stays in the browser as it is today ("В браузъра, както сега"), so a player
brings their save into the shared world and keeps what they earn there on their
device; cars of players collide like any cars, damage and fire included ("Блъскат се,
като сега"); and the menu offers both "Сам или Общ Свят <-- Общ Свят е само един за
всички, няма стаи": playing alone stays as it is (with pause), the shared world is
one for everyone, never rooms.

**Vans, lorries and now and then a big articulated one.** The owner asked for "модели
на камиони, бусове, от време на време някой голям тир". Real models people see
delivering in Sofia (Sprinter, Transit, Crafter, Daily, Transporter; Atego and TGL box
lorries; Actros and Volvo FH with a 13.6 m trailer), from their spec sheets. A trailer
is a vehicle of its own that follows its tractor round corners, so an articulated
lorry bends like a real one and its trailer collides and is drawn like any car.
Lorries keep to the big roads; an articulated one comes along every few minutes.

**Everything comes from our server; Google's place photos, fetched once.** "добави
Google снимките в задачата с кеширане; общо взето идеята е ВСИЧКО да идва от нашия
сървър". OSM is the base of the places import; Google Places adds the photos (and
the hours, phones and websites OSM lacks). Only the import on our server calls a
source, keeps every answer and never asks again for what it has; the game and the
players get places and photos only from our server. Details in
`docs/tasks/places-import.md`.

**Every real place, in full, on our server, with photos.** "с пълната информация от
данните да измисля начин да генерираме яки куестове … изтегли всичко, вкл снимките …
за куестовете можем да показваме истинска снимка … място ще имаме колкото си искаме …
можем да правим и транслитерация дори да го няма на български език". A full import of
every place (all OSM tags, hours, phones, photos), kept on our server, names read in
Bulgarian at import; space is no limit. Prepared as `docs/tasks/places-import.md`
(with the server plan agreed with the multiplayer work); what we know today:
`docs/places-inventory.md`.

**No home on the map.** "махни Home иконката и концепцията от картата": the
maps no longer mark a building as the player's home (the green house badge and
„ВКЪЩИ“ on block 57), and `src/data/buildings.ts`, which only named it, is gone. The
family car the game starts with stays. Replaced on 2026-12-29: the player has a home again,
a flat to go into with a safe in it, and it is marked on the maps.

**A blue arrow to the nearest job, beside the red one.** "имам червена стрелка за
МЕЙН quest линията ми, това е супер; може ли да имам СИНЯ стрелка за НАЙ-близкия side
quest?" The red arrow keeps the main line (a story objective, your waypoint, a ringing
payphone); a blue one, inside it, points at the nearest person with a job, or at the
objective of the job being done, whose beacon and map marker are blue too. This
replaces "the map does not lead you there" in the entry below: people with a job now
show on the minimap at any distance (held at its rim).

**Jobs on the street, made up from the real map.** Asked "трябва да имаме повече
quest-ове… можем ли да генерираме „автоматично“ куестове, за да има и рандом елемент,
но да са добри?", the owner heard the options (hand-written missions, templates filled
in from the map, a director of small scenes, a language model) and added: "ще е яко,
докато разглеждаш града да попадаш и на случайни мисии и куестове", then "да, започни
с генератора и случайните срещи". So the story missions stay hand-written, and small
jobs are templates (`src/data/jobs.ts`) filled in with real mapped places of the
district (blocks, stops, pharmacies, parcel lockers) from the game's seed. Someone
appears out of sight with a mark over their head; you come across them, the map does
not lead you there (the minimap shows them only up close; replaced the same day by the
blue arrow above), never during a quest, and you may say no. A language model writing missions waits for free conversations.

**Real sports cars, faster than the M5 and louder.** The owner asked for "нови и
по-яки коли… вдъхнови се от разни яки спортни моделчета… реалистично", that "вдигат
по-висока скорост" and "издават по-як звук". Seven real models people see in Sofia
(M4, Mustang GT, RS 6 Avant, GT-R, AMG GT R, 911 Turbo S, Huracán EVO), measured from
their spec sheets and scaled like every car (pull ≈ 1.8 × real, top speed ≈ 0.2 × the
real km/h). They are rare in traffic and sold at Пламен's. This ends the M5 being the
fastest car in the game: it stays the fastest common one, and the player's alone. The
engine voice grew gears, a V8's lope, a turbo's whistle and exhaust pops, all data
(`EngineVoice`).

**Ours first: the more we keep and serve from our EC2, the better.** "колкото повече
кешираме и сервираме неща от ец2-ката -> толкова по-добре за нас и играта". Checked the
same day: every request of poligona.net goes to poligona.net, and its 3D tiles came from
the server's disk (1648 from disk, none from Google, no session opened). Then, at once:
"за всичко трябва трезво да преценим, няма абсолютно правило". So it is a strong
preference, not a law: new outside data is usually fetched and kept by the server, but
each case is weighed (cost, size, freshness, code) and the reason given.

**The game's own domain: poligona.net.** "merge + forward everything to domain I just
registered… poligona.net, subdomains etc related to the game only". `main` is
poligona.net (www. forwards to it), `multiplayer` mp.poligona.net; the addresses on
signalr.org used before it are gone ("премахни ги").
The `server` branch is merged into `main`, and Vercel is no longer used.

**Google's tiles kept on our server, and the whole site on our EC2.** "искам да помислим
как да кешираме server side 3D tiles… ключа не може да седи във фронт енд-а и целия сайт да
преместим от vercel на ec2-ката". Of the ways offered (a proxy that keeps nothing, a cache
that fills when a tile is first asked for, baking the whole district ahead) the owner
chose the cache: "искам да използваме само т.2… дори и някой да трябва да изчака малко…
не ни трябва предварително download_ване на цели територии". The page asks only our
server; it keeps each tile on its disk and opens a session only for one it lacks. The
token lives in AWS Parameter Store. Sites are branches on our own addresses
("абсолютно съгласен": `main` on poligona.signalr.org, a branch to try on a sub-domain,
e.g. `multiplayer` on mp.poligona.signalr.org); the machine builds a branch when it is
pushed, and Vercel is switched off once this works. Built on the branch `server`, tried
on dev.poligona.signalr.org. This replaces the rule that tiles live only in the
player's browser.

**Multiplayer: one district for family and friends, on its own branch.** "всички, аз
това няма да го давам на много хора - family and friends": everyone who opens the game
is in the same district, no rooms. Missions are each player's own at first, but
"кооперативни мисии ще имаме 100%, просто не веднага". A player only types a name ("пишеш
име и това е всичко приятели"); the name shows over the hero and over the car. The code
is built on its own branch, "за да не зупим мейн и после да merge_нем": `multiplayer`,
tried on a site of its own, against the game server.

**Multiplayer: the server decides, on our EC2 in Frankfurt.** Of the options (each
player in their own world seeing ghosts, the server decides, lockstep, peer to peer)
the owner chose the server: "Сървърът решава… 20/секунда, може дори да е много", "ще
го направим на ec2_ка в авс франкфурт, имам такива". Vercel can host the page but not
a room: its functions drop a WebSocket at their time limit and share no memory.
Then: a new machine ("създай нова ec2-ка"), "poligona.signalr.org" from our Route 53
domains, and "сайта засега да остане във vercel". The machine is `poligona-game`, a
t4g.small (Amazon Linux, Node 22) with a fixed IP; Caddy gives it https and wss and
answers `/health`. It opens only ports 80 and 443: we reach it through AWS Session
Manager (its role), with no SSH keys. First boot: `server/ec2-userdata.sh`.

**Licences are the owner's, not ours.** "спри да се занимаваш с тези лицензи, вече си
плащаме на cesium и нямаме проблеми с тях… остави това на мен". Asked about the
multiplayer stack, the answer kept adding caveats about Google's terms and the imagery.
The owner pays for Cesium ion and handles every licence and terms-of-use question:
agents never research, raise or warn about them, nor plan steps around them.
Then: "лицензите са мой проблем, ти само пишеш код… лицензите са решен въпрос", and
the rule that the aerial photos never go into git was removed everywhere. Keys still
stay out of git and the attribution stays on screen.

**Money comes by itself, the police take half; Shift runs, Space jumps.** "много трудно
се изкарват пари", "давай по 5 долара на секунда до 5000 долара", "ако полицията те хване
- губиш половината си пари", "със шифт - тичане", "спейс - подскача, вместо да прави това
странно движение". Every second of play pays $5 while the player holds less than $5000
(`WORLD_CONFIG.income`); an arrest costs half the cash (since 2026-12-29 a fine by the stars instead). On foot the hero
now walks, runs with Shift (on a phone, the stick pushed to its edge) and jumps with
Space (on a phone, СКОК); the dash-roll is gone. Speeds and the jump: `ON_FOOT`.

**A session only for a tile that is not in the cache.** "отваряй сесия, само ако стигнем
до tile, който не е кеширан". The starting point of a session is kept like a tile; the
browser opens a new session only when it has to download a tile.

**One session for hours, not one per page load.** "не ми харесва usage-a… вече има 7
сесии… нали една е 3 часа?". One game opened exactly one session, but every load,
reload and dev-server refresh opened another. The browser now keeps the session for
2.5 hours (Google keeps one about three) and drops it at once when Google refuses it.
Asked to keep the tiles on our own server instead, so as not to fetch them from Cesium:
not done, because they are still Google's tiles, fetched from Google's servers, and
may not be stored or served from anywhere but the player's own browser.

**Google's city comes through Cesium ion.** Google's Map Tiles API answered 403: since
8 July 2025 it refuses Photorealistic 3D Tiles to projects billed in the EEA, and all of
the owner's projects are. Asked whether there is a way to keep the photorealism, the
owner chose Cesium ion, which offers the same tiles from its asset depot: "ако работи
през сайта… използваме това". The owner's ion token goes in `.env.local` like the key;
the direct key stays as the other way in.

## 2026-12-15

**Doors on open pavement, with an entrance and a sign of ours; Google's city steps
aside up close.** "синия стълб е ВЪВ УЖ нещо, през което не трябва да можеш да минеш",
"тези странични черни текстури са много грозни", "има ли как да сложим видим надпис…",
and the problem is there in first person too. So: a door goes on the wall that opens
onto pavement and faces a street (the McDonald's by Shell faces its car park, read from
the aerial photo, because its drive-through lane runs along the other wall); every door
gets our own glass porch, awning and lit sign with the place's name (ours, never a
brand's: the real logo is already in Google's photographed city); the camera never goes
inside Google's city (taken back on 2026-12-17: it made the camera jump along a
boulevard), and what comes right up to the lens fades out instead of showing
its smeared, see-through skin. The walls you walk into stay the map's: the same for
every player, and Google's tiles are never traced (rule 8).

**Eight minutes of day, three of night** (since: nine and 1:40, 2026-12-17). "направи деня 8мин, а нощта 3минути": the
day and the night no longer last five minutes each. `dayLength` / `nightLength` in
`src/data/timeOfDay.ts`; a new game still sees its first sunset within a minute.

**Places you can walk into are easy to find.** "не намирам мак доналдсите… маркирай
всичко специално на картата… слагай такъв стълб, но син и малко по-нисък, там където
има нещо специално". Every room behind a door (Пламен's shop, both burger
restaurants, and any added later) has a blue column of light over its door, lower than
the mission's pink one, and a blue mark with its name on the minimap (held at the
edge when it is further away) and on the Tab map (`PLACE_MARK` in
`src/data/interiors.ts`).

**Smooth on a phone first; the frame rate always on screen.** "за телефон е доста
по-зле"; the owner asked for the ground measurement off the game's thread, fewer draw
calls for people and cars, then a quality that adapts to the phone, and: "винаги
показвай фпс-тата някъде на екрана, прозрачно, но е удобно да се виждат дори и на
мобилно". The engine stays Three.js: Google's city costs the same in any browser
engine, and what was slow was ours. The view steps down a ladder of quality
(`src/data/quality.ts`: resolution, Google's detail, fog distance) when frames are
slow and back up when fast; the game itself is the same on every step. The frame rate
(and the step, once it has stepped down) is drawn faint: under the minimap's street
plate on a phone, in the bottom-right corner on a computer.

**Two burger restaurants on Цариградско you can walk into.** "искам да мога да вляза в
мак доналдсите, те са два на Цариградско шосе… максимално ралистизно… поейки, маси,
каси поръчки, даже истинско меню". Both stand where the real ones are, with tills,
kiosks, menu boards, booths, tables and a kitchen, but as our own restaurant,
„Шосе Бургер“, with its own name, mark, colours and menu: the game is public, and a
real brand's name, logo and menu are its trademarks. The same holds for any real
chain or brand inside the game: the place is real, the brand is ours.

**A brighter night, street lamps, big stars, shooting stars and comets.** "направи нощта
по-светла, с лампи по улиците"; "направи и звездите по-ярки, нека са НЕреалистично големи
и ярки, това е ок"; "сложи и някакви падащи звезди и комети, но не много чести де, за да е
интересно като ги видим". The night is moonlit and the city stays readable. OSM has no
street lamps here, so lamps stand along the drivable roads (`streetLights` in
`src/data/world.ts`) and light Google's city round them; if the real ones are ever
mapped, they replace these. Stars are deliberately larger and brighter than life. A
shooting star comes about every 45 s of night, a comet on about a third of the nights;
both follow from the seed and the clock, so players in one district will share them.

**Day and night, with sunrises and sunsets worth stopping for.** "искам да имам красив
изгрев и залез, смяна на ден и нощ, деня трябва да е 5мин и нощта 5мин, но да имат
красив transition"; "небето да е красиво през деня, със слънце и някакви облаци";
sunsets and sunrises "супер яки, красиви". First taken as people in the street stopping
to watch; the owner corrected it: "не НПЦ-тата да гледат залеза… А ХОРАТА, които играят
играта да го гледат, толкова да е готин и як и топ". So the clock runs on its own
(`systems/DayClock.ts`, 5 + 5 real minutes, `T` skips ahead), and all the effort goes
into the sky (`render/three/Sky3D.ts`): a sun that rises in the east and sets in the
west, a burning band along the horizon, rays from a low sun, clouds lit by it, a moon
and stars, and Google's city tinted by the hour and fading into the sky behind it. The
colours of each hour are keyframes in `src/data/timeOfDay.ts`. The HUD shows the hour on
a computer and a phone; on a computer the street plate also shows the GPS position.

**The first shop: „При (бившия) Миро, а сега — Пламен“.** "следващата цел е да имаме
магазин… готин и як… да се продават неща като коли, поправки за кола, животи"; the
owner picked the real corner shop Марвик on ул. „Иван Абаджиев“ (бл. 3), "искам да може
да влезе човечето в магазина и вътре да има продавач", and liked the 3D sketch of the
room ("супер топ е"). So the player walks through the real door into a room of ours
(Google's city is only photographed from outside), and Пламен sells cars (they wait
outside, the player's for good, kept in the save), repairs and lives (a medkit, an
insurance that pays the next stay in hospital). Rooms and shops are data
(`src/data/interiors.ts`, `src/data/shops.ts`): the next shop is an entry, not code.

**Multiplayer comes soon.** "multiplayer ще правим съвсем скоро". It moves from a
distant plan to the next big feature: nothing new may assume one player, unseeded
randomness, or state that cannot be serialised (see *Architecture debt* in
`CLAUDE.md`). The game stays peaceful, but multiplayer will need a bloodless way to
compete ("форма на битка, която е безкръвна"); since 2026-12-18 that includes cars
ramming cars and one day an air battle, never harm to a person.

**Free conversations with people are planned,** e.g. through a language model. As a
first step, quests and dialogs now share one action vocabulary (`src/data/actions.ts`),
so whatever a free conversation may do is already a known, testable verb.

**Files may grow to 1300 lines** (it was 500). Splitting by responsibility still comes
first; the cap only stops monoliths.

**Architecture rules are enforced by tests,** not only written down
(`tests/architecture.test.ts`). Known gaps are listed as *Architecture debt* in
`CLAUDE.md` and fixed as tasks touch them.

**`CLAUDE.md` stays a clean map** of rules and extension points; history and reasons
live here. The project's memory lives in git (this file), not on one machine.

**An independent architecture review only for big changes,** not for every commit.

**Push finished work at once.** Several agents work on the game in parallel: commit
small, rebase on `main`, push as soon as `npm run verify` passes.

**Seeded randomness.** All gameplay randomness grows from one seed (`g.rng`), so a
game can be replayed and kept in step between players.

**Drop-off at „Лигурия“.** Doncho is dropped on the street in front of the restaurant,
and getting out there counts. Replaced on 2026-12-30: he is dropped at the hotel (above).

**Анди „Играча“ gives the first mission,** drawn after a photo the owner sent. His
portrait is code only (`PortraitSpec` in `src/data/characters.ts`): a photo of a real
person is never stored or committed. Keep him friendly and recognisable.

**Bulgarian only.** "направи всички текстове на български език, това ще се играе само
от българи". Every word the player reads is in `src/data/text.ts` or the story data;
code, comments, commits and docs stay in English. Money still shows `$` (Bulgaria uses
the euro since 2026; switching is the owner's call).

**A peaceful game.** No weapons or blood, for anyone; the police only arrest; the
whole game is gentler. People are ghosts to the car you drive: "докато си в колата
хората са като ПРИЗРАЦИ, просто преминаваш през тях, без да падат" (a first reading,
people falling and getting up, was wrong). Car fires remain but only push and damage
cars; the player is hurt only by staying in a burning car. New missions are chases,
deliveries and talking. The armed game is in git tag `v1.3.0`. Why: the owner's kids
play it in their own district. This also replaced the planned "peaceful mode": the
whole game is peaceful now, so items have no weapon kind. *Widened on 2026-12-18*
(**For 13 and up, fun, and never violent to people**): the players are 13 and up,
machines may fight machines; violence against a person stays out.

**Phones.** The owner and the kids play on phones:
- third person only on a phone; ◀ ▶ buttons for steering, not a slider;
- getting out of the car must be very clear: a big orange GET OUT button with a door;
- the 30-day Google tile cache is "ФУНДАМЕНТАЛНО", on phones too. A phone may hold
  fewer tiles in memory, never a shorter cache: downloading tiles again costs money
  and makes loading slow. On an iPhone the cache survives only as a Home Screen app.
- every new feature must work by touch (a button in `src/data/phone.ts`, a smoke
  phone step).

**A game starts in third person; the horn blares; no welcome page on a phone.**

**Publishing.** The code is public at github.com/jubotho/poligona-nights; pushing
`main` deploys it on Vercel (set up by the owner). The Google key is a Vercel
environment variable and is visible in the bundle, so it must be referrer-restricted.
The aerial photos are never deployed. Credentials are never written into the
repository or git config.

## 2026-12-14

**Roles.** "ти си owner-a на кода, аз съм продуктовия човек". The owner decides *what*
the game does; the agent decides *how* and does what is technically needed (refactors,
commits, tooling) without asking. Product choices (what something looks like or
does) and outward-facing or destructive steps are asked about. Answers to the owner
are in Bulgarian.

**Highly configurable and easy to extend: "architecturally fundamental".** Many
changes are coming, so cheap, safe changes matter more than features: content and
tunables are data, engine code reads registries, no huge files, `CLAUDE.md` is the
living map of what goes where. Before every task, ask whether it needs an
architectural change first; if so, make it as its own commit and tell the owner
briefly what changed and why. Work in small tasks.

**Planned features** announced: many quests and missions; items and inventory;
conversations; entering buildings such as shops; walking your child (e.g. to buy a
pram); world events; multiplayer; construction. Design module boundaries for them,
build them only when asked.

**The district must be recognisable,** above all by the people who live there and
their kids: prefer real-world data over invented detail.

**Keep the code small.** "целта е кода да го запазим по-малък и лесен за поддръжка".
The top-down 2D view, the tilted 3D view and our own drawn city (facades, ground,
trees, lamps) were removed: they made every visual change cost two or three times.
OSM stays as the simulation's world, aerial photos where they help (minimap, Tab map,
parked cars). They are in git tag `v1.2.0` if ever wanted back.

**Google's trees stay.** Cutting Google's photographed trees out and drawing our own
left holes in the streets and cut walls (Google's blocks are hollow shells):
"дърветата прецакаха пътищата". Removed in `v1.3.0`; the photo tree crowns
(`canopy.json`) only keep tree tops out of the ground measurement.

**The ground must stay put.** A first version re-measured the ground all the time and
made the whole view shake; each spot is now measured once and kept.

**Real-world imagery is allowed.** The old "no image files" rule was lifted for aerial
photos baked into `public/imagery/`.
Google's 3D tiles are cached by the player's browser for 30 days.

**Every task has a branch of its own, merged into `main`.** (owner, 2026-12-21) Two tasks
in one working tree made a motorbike change impossible to commit, because the pre-commit
`check` ran on the whole tree and the other task's unfinished edits failed it. "Всяка нова
работа да се прави в отделен бранч, за да няма такива проблеми. Не е нужно да е отделно
worktree, само отделен бранч + мърдж в мейн."

**Joining starts with one button.** (owner, 2026-12-21; its looks replaced on 2026-12-24) The join form on a phone was three
equal buttons, two of them lit, over a keyboard that covered the screen: "това е много грозно
като дизайн и UX". Of three designs the owner chose the one with a single ▶ ИГРАЙ first (as
the guest, or as the account this device knows), "но вместо име използвай account", and the
other ways in as buttons that plainly look pressable: ИМАМ АКАУНТ and НОВ АКАУНТ. The name and
password, and the game's keyboard, come only after one of them.

**Never wait for someone else's smoke run.** (owner, 2026-12-24) Smoke takes minutes and
only one runs on the machine at a time, so a session that waited its turn behind another
session's run lost a great deal of time. "ако някой друг вече върти тест - да не го пускаш и
ти, а просто слей в main и ще го тестваме, просто този тест губи страшно много време". So
`npm run verify` skips smoke while another run is going on, and the change is merged into
`main` on `check` alone; the owner tests it there.

**Under a bridge it is open, and ours.** (owner, 2026-12-28) Google's city closes the space
under a bridge with a dark wall, and cars drove through it: "възможно ли е ПОД моста да НЕ
Е черно и да има текстура? знам причината - гоогле снимат отгоре и това прави сянка, но все
пак, имаме ли варианти?" Of three ways (a real opening with our own underside and ground,
a lighter texture on the wall, an opening painted on it) the owner took the first, and not
as a trial on mp.poligona.net first: "направи го направо в main". So the space under every
drivable bridge's deck is taken out of Google's picture and drawn by us (conventions,
*Under a bridge the city is ours*).
