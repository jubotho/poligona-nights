/**
 * SMALL MISSIONS THE WRITER IS SHOWN, one for each thing a mission of the paper can do beyond
 * going somewhere: in the form the writer hands in (`draft.ts`), so they can be imitated as
 * they stand. The tests make each into a mission on the district's map and play every way
 * through it (`tests/dailyIssues.test.ts`), so what the writer is shown is known to work.
 * A place's number here stands for one the writer finds itself.
 */

/** A mission that branches, as the writer hands one in: its talk, its steps and its endings. */
export const BRANCH_EXAMPLE = {
  talks: { where: { speaker: 'lelya_maria', lines: ['Ти ли си? Ники пак го няма. Каза, че е на урок по пиано.', 'Ама пианото е тук. Ти да си го виждал?'], answers: [{ say: 'На игрището е', note: 'told', then: ['Знаех си! Води ме там. Веднага.'] }, { say: 'Не съм го виждал', then: ['Хм. Добре. Ако го видиш, да се прибира за вечеря.'] }] } },
  steps: [
    { type: 'TALK_TO_NPC', tag: 'maria', dialog: 'where', text: 'Говори с леля Мария пред {place}', at: '$block', onStart: [{ do: 'spawnNpc', tag: 'maria', npc: 'civilian', character: 'lelya_maria', at: '$block' }, { do: 'message', from: 'lelya_maria', text: 'Ники го няма от обяд. Ела пред блока, че се притесних.' }], onDone: [{ do: 'follow', tag: 'maria', if: 'told' }] },
    { type: 'DELIVER_VEHICLE', if: 'told', withNpc: 'maria', at: '$pitch', radius: 12, text: 'Закарай леля Мария до {place}', onDone: [{ do: 'dismiss', tag: 'maria' }] },
    { type: 'GO_TO_LOCATION', unless: 'told', at: '$pitch', radius: 10, within: 150, orElse: [{ do: 'note', fact: 'late' }, { do: 'message', from: 'niki', text: 'Къде се бавиш? Мама вече звъни на всички!' }], text: 'Предупреди Ники на {place} — {time}' },
  ],
  completeText: 'Спаси ме! Прибирам се за вечеря, все едно идвам от пиано. Длъжник съм ти.',
  endings: [{ if: 'told', completeText: 'Намерих го. Вкара гол, докато му се карах. Добре де, хубав гол беше.' }, { if: 'late', completeText: 'Мама ме намери първа. Ама ти поне се опита. Следващия път тичай.' }],
};

/** A small investigation: everyone asked, in any order, then one of them pointed at. */
export const INVESTIGATION_EXAMPLE = {
  places: { yard: { place: 1, label: 'двора' }, bench: { place: 1, dist: 8, bearing: 0, snap: 'open' }, swing: { place: 1, dist: 9, bearing: 120, snap: 'open' }, garage: { place: 1, dist: 10, bearing: 240, snap: 'open' } },
  talks: {
    pena: { speaker: 'baba_pena', lines: ['Баницата изстиваше на перваза. Обърнах се за миг и я няма! Боби се въртеше наоколо, целият в трохи.'], answer: 'Ще го питам' },
    bobi: { speaker: 'bobi', lines: ['Трохите са от кифла, имам бележка! Питай Сашо защо якето му мирише на сирене.'], answer: 'Ясно' },
    sasho: { speaker: 'sasho', lines: ['На диета съм от понеделник. Сиренето е от сандвич. Виж обаче Боби как си крие ръцете.'], answer: 'Хм' },
    bobi_did: { speaker: 'bobi', lines: ['Аз?! Добре де, едно парче. Беше още топла. Другите ги изяде котаракът, честно!'], answer: 'Знаех си' },
    sasho_did: { speaker: 'sasho', lines: ['Аз ли? Обиждаш ме. Виж го Боби как се хили зад гаража, с мазни пръсти.'], answer: 'Извинявай' },
  },
  steps: [
    {
      type: 'ASK_ALL', at: '$yard', text: 'Разпитай баба Пена, Боби и Сашо в {place}', people: [{ tag: 'pena', dialog: 'pena' }, { tag: 'bobi', dialog: 'bobi' }, { tag: 'sasho', dialog: 'sasho' }],
      onStart: [
        { do: 'spawnNpc', tag: 'pena', npc: 'pensioner', character: 'baba_pena', at: '$bench' }, { do: 'spawnNpc', tag: 'bobi', npc: 'tracksuit', character: 'bobi', at: '$swing' }, { do: 'spawnNpc', tag: 'sasho', npc: 'tracksuit', character: 'sasho', at: '$garage' },
        { do: 'message', from: 'baba_pena', text: 'Някой ми изяде баницата от перваза! Ела в двора, ти си умен, ще го хванеш.' },
      ],
    },
    { type: 'CHOOSE_ONE', text: 'Кой изяде баницата? Иди при него и му го кажи в очите', people: [{ tag: 'bobi', dialog: 'bobi_did', note: 'right' }, { tag: 'sasho', dialog: 'sasho_did', note: 'wrong' }], onDone: [{ do: 'dismiss', tag: 'pena' }, { do: 'dismiss', tag: 'bobi' }, { do: 'dismiss', tag: 'sasho' }] },
  ],
  completeText: 'Никой не си призна. Утре баницата ще изстива вътре.',
  endings: [{ if: 'right', completeText: 'Боби! Знаех си аз. Ще ми носи пазара цяла седмица. А на теб ти пазя първото парче от новата.' }, { if: 'wrong', completeText: 'Сашо ми се сърди, а Боби дойде сам да си признае, от срам. Е, нали се разбра. Ела за баница.' }],
};

/** Things gathered, then carried on foot without running; running only ends it another way. */
export const COLLECT_EXAMPLE = {
  places: { stop: { place: 1, label: 'спирката' }, post: { place: 2, label: 'пощата' } },
  steps: [
    {
      type: 'COLLECT', tag: 'letters', at: '$stop', text: 'Събери писмата, които вятърът пръсна около {place}',
      onStart: [
        { do: 'spawnPickup', tag: 'letters', pickup: 'letter', at: '$stop', count: 5, spread: 30 },
        { do: 'message', from: 'doncho', text: 'Чантата ми се отвори и вятърът ми взе писмата! Пет са. Помагай, че едното е за кмета.' },
      ],
      onDone: [{ do: 'message', from: 'doncho', text: 'Пет от пет! Сега ги занеси до пощата. Пеша и кротко: затичаш ли се, пак ще хвръкнат.' }],
    },
    {
      type: 'GO_TO_LOCATION', at: '$post', radius: 10, onFoot: true, maxKmh: 14, text: 'Занеси писмата пеша до {place}, без да тичаш',
      orElse: [{ do: 'note', fact: 'ran' }, { do: 'message', from: 'doncho', text: 'Казах ти да не тичаш! Две хвръкнаха през оградата. Карай, носи каквото остана.' }],
    },
  ],
  completeText: 'Всичките пет, и нито едно смачкано. По-добър си от колегата с мотора.',
  endings: [{ if: 'ran', completeText: 'Три от пет. Едното обаче беше сметката ми за тока, така че не се сърдя.' }],
};

/** Someone who runs from the player as a game, caught up with on foot, then walked home. */
export const CATCH_EXAMPLE = {
  places: { yard: { place: 1, label: 'двора' }, bench: { place: 1, dist: 12, bearing: 45, snap: 'open' }, home: { place: 2, label: 'входа' } },
  steps: [
    {
      type: 'CATCH', tag: 'kolyo', at: '$yard', onFoot: true, text: 'Настигни дядо Кольо в {place} — пеша, той е по чехли',
      onStart: [
        { do: 'spawnNpc', tag: 'kolyo', npc: 'pensioner', character: 'dyado_kolyo', at: '$bench' },
        { do: 'message', from: 'baba_pena', text: 'Кольо пак избяга по чехли, щом чу „време е за хапчетата“. В двора е. Хвани го, ама кротко, че е на осемдесет.' },
      ],
      onDone: [{ do: 'follow', tag: 'kolyo' }, { do: 'message', from: 'dyado_kolyo', text: 'Хвана ме! Едно време ме гонеха трима и пак не ме стигаха. Добре, води ме.' }],
    },
    { type: 'DELIVER_VEHICLE', withNpc: 'kolyo', at: '$home', radius: 10, text: 'Заведи дядо Кольо до {place}', onDone: [{ do: 'dismiss', tag: 'kolyo' }] },
  ],
  completeText: 'Изпи си хапчетата и вика, че утре пак ще бяга. Ти да си наблизо, а?',
};

/** Someone followed on foot without noticing; noticed or lost, it only ends another way. Then someone who hides. */
export const SHADOW_EXAMPLE = {
  places: { door: { place: 1, label: 'блока' }, club: { place: 2, label: 'клуба' }, nook: { place: 2, dist: 25, bearing: 200, snap: 'open' } },
  talks: { found: { speaker: 'niki', lines: ['Намери ме! Крия се от чичо Гошо, че на табла ми взима всяка игра.'], answer: 'Няма да кажа' } },
  steps: [
    {
      type: 'SHADOW', tag: 'gosho', at: '$club', onFoot: true, radius: 40, text: 'Проследи чичо Гошо, без да те усети — на няколко крачки зад него',
      onStart: [
        { do: 'spawnNpc', tag: 'gosho', npc: 'pensioner', character: 'chicho_gosho', at: '$door' },
        { do: 'message', from: 'lelya_maria', text: 'Гошо всеки следобед „отива до аптеката“ и се връща след два часа. Виж къде ходи. Само да не те усети!' },
      ],
      orElse: [{ do: 'note', fact: 'seen' }, { do: 'message', from: 'chicho_gosho', text: 'Виждам те, момче. Мария те праща, нали? Ела, ще ти покажа, само не казвай.' }],
      onDone: [{ do: 'dismiss', tag: 'gosho' }, { do: 'spawnNpc', tag: 'niki', npc: 'tracksuit', character: 'niki', at: '$nook' }, { do: 'message', from: 'chicho_gosho', text: 'Табла играем, бе! А Ники ми е длъжен реванш и се крие някъде наоколо. Намери го.' }],
    },
    { type: 'TALK_TO_NPC', tag: 'niki', dialog: 'found', at: '$nook', hidden: true, clues: ['Не е далеч от клуба', 'Там, където не се вижда от вратата'], text: 'Намери къде се крие Ники' },
  ],
  completeText: 'Табла, значи. Два часа! Кажи му, че довечера аз хвърлям заровете.',
  endings: [{ if: 'seen', completeText: 'Усетил те е, а? Той и мен ме усеща, щом тръгна да му бъркам в джобовете. Важното е, че знам къде ходи.' }],
};

/** A mission that recalls yesterday's: who did it is greeted as someone known, and how they did it is not forgotten. */
export const RECALL_EXAMPLE = {
  recalls: { met: { mission: 'person' }, ran: { mission: 'person', ending: 'ran' } },
  places: { post: { place: 1, label: 'пощата' }, stop: { place: 2, label: 'спирката' } },
  steps: [
    {
      type: 'GO_TO_LOCATION', at: '$post', radius: 10, text: 'Вземи колета на Дончо от {place}',
      onStart: [
        { do: 'message', from: 'doncho', unless: 'met', text: 'Ало, млади! Дончо съм, пощальонът. Един колет ме чака в пощата, а аз не смогвам.' },
        { do: 'message', from: 'doncho', if: 'met', unless: 'ran', text: 'Пак ти! Вчера ми спаси и петте писма. Днес е по-лесно: един колет в пощата.' },
        { do: 'message', from: 'doncho', if: 'ran', text: 'А, бегачът! Две писма още ги търся из дворовете. Днес е колет: него вятърът не го носи.' },
      ],
    },
    { type: 'GO_TO_LOCATION', at: '$stop', radius: 10, text: 'Занеси колета до {place}' },
  ],
  completeText: 'Точен си! Ако утре пак ми трябва човек, ще ти звънна.',
  endings: [{ if: 'met', completeText: 'Втори ден ме спасяваш. Още малко и ще ти шия униформа.' }],
};

/** A city bus and the people at a stop: they get in by themselves once it stands by them. Driven too fast it only ends another way. */
export const BUS_EXAMPLE = {
  places: { yard: { place: 1, snap: 'lane', label: 'блока' }, stop: { place: 2, label: 'спирката' }, club: { place: 1, dist: 60, bearing: 90, snap: 'lane', label: 'читалището' } },
  steps: [
    {
      type: 'PICK_UP', tag: 'choir', inVehicle: 'bus', at: '$stop', radius: 14, text: 'Качи се в автобуса и вземи хора на баба Пена от {place}',
      onStart: [
        { do: 'spawnVehicle', tag: 'bus', vehicle: 'conecto', at: '$yard', keys: true },
        { do: 'spawnNpc', tag: 'choir', npc: 'pensioner', character: 'baba_pena', at: '$stop', count: 5 },
        { do: 'message', from: 'baba_pena', text: 'Хорът ни има концерт, а в едно такси не се събираме. Братовчедът остави автобуса си пред блока. Ела да ни вземеш!' },
      ],
      onDone: [{ do: 'message', from: 'baba_pena', text: 'Всички сме вътре. Сега разпяваме, та карай кротко: на завой сопраните падат върху баса.' }],
    },
    {
      type: 'DELIVER_VEHICLE', withNpc: 'choir', inVehicle: 'bus', at: '$club', radius: 16, maxKmh: 45, text: 'Закарай хора до {place}, без да караш над 45',
      orElse: [{ do: 'note', fact: 'fast' }, { do: 'message', from: 'baba_pena', text: 'Олеле! Сопраните вече пеят два тона по-високо. Карай, каквото и да излезе.' }],
      onDone: [{ do: 'dismiss', tag: 'choir' }],
    },
  ],
  completeText: 'Пяхме като ангели. За теб има запазен стол на първия ред и една погача.',
  endings: [{ if: 'fast', completeText: 'От страх изпяхме всичко двойно по-бързо. Публиката стана на крака, мисли, че е рок опера.' }],
};

/** A tow truck used as one: a certain car lifted and brought somewhere on its bed; what is told there is the player's call. */
export const TOW_EXAMPLE = {
  places: { lot: { place: 1, snap: 'lane', label: 'блока' }, kerb: { place: 2, snap: 'park', label: 'аптеката' }, garage: { place: 1, dist: 70, bearing: 90, snap: 'lane', label: 'сервиза' }, door: { place: 1 } },
  talks: { bill: { speaker: 'chicho_gosho', lines: ['Докара я! Сега ми кажи честно: много ли ѝ се смяха хората по пътя?'], answers: [{ say: 'Само двама', note: 'told', then: ['Само двама ли? Остарява, горката. Едно време спираха цели улици.'] }, { say: 'Никой не я видя', then: ['Добре. Тя е срамежлива.'] }] } },
  steps: [
    {
      type: 'LIFT_VEHICLE', tag: 'golf', inVehicle: 'tow', at: '$kerb', text: 'С паяка вдигни колата на чичо Гошо до {place}',
      onStart: [
        { do: 'spawnVehicle', tag: 'tow', vehicle: 'towtruck', at: '$lot', keys: true },
        { do: 'spawnVehicle', tag: 'golf', vehicle: 'golf', at: '$kerb', color: '#8a2f2b' },
        { do: 'message', from: 'chicho_gosho', text: 'Голфът ми замръзна до аптеката и не ще да пали. Паякът е пред блока, ключът е на таблото. Само я вдигни нежно.' },
      ],
    },
    {
      type: 'DELIVER_VEHICLE', tag: 'golf', inVehicle: 'tow', at: '$garage', radius: 14, text: 'Закарай я на паяка до {place}',
      onDone: [{ do: 'spawnNpc', tag: 'gosho', npc: 'pensioner', character: 'chicho_gosho', at: '$door' }],
    },
    { type: 'TALK_TO_NPC', tag: 'gosho', dialog: 'bill', text: 'Кажи на чичо Гошо, че колата е тук' },
  ],
  completeText: 'Майсторът каза, че ѝ нямало нищо. Просто не искала да ходи на работа в понеделник.',
  endings: [{ if: 'told', completeText: 'Двама се смели, а? Утре я измивам и минаваме пак, да видим кой ще се смее.' }],
};

/** A fire engine with nothing burning: its water on a place, then back in a hurry with the siren on. */
export const HOSE_EXAMPLE = {
  places: { station: { place: 1, snap: 'lane', label: 'блока' }, rink: { place: 2, snap: 'open', label: 'двора до аптеката' } },
  steps: [
    {
      type: 'SPRAY', inVehicle: 'engine', at: '$rink', seconds: 6, text: 'С пожарната залей {place}, за да стане пързалка — още {time}',
      onStart: [
        { do: 'spawnVehicle', tag: 'engine', vehicle: 'firetruck', at: '$station', keys: true },
        { do: 'message', from: 'niki', text: 'Тая нощ ще е минус осем! Ако някой залее двора с пожарна, утре имаме пързалка. Случайно знам къде има пожарна.' },
      ],
      onDone: [{ do: 'message', from: 'niki', text: 'Лъска се! Сега я върни, преди да са си допили чая. Със сирената, да изглежда сериозно.' }],
    },
    {
      type: 'GO_TO_LOCATION', inVehicle: 'engine', siren: true, at: '$station', radius: 14, within: 120, text: 'Върни пожарната до {place} с пусната сирена — {time}',
      orElse: [{ do: 'note', fact: 'late' }, { do: 'message', from: 'niki', text: 'Допиха го. Сега гледат празното място и се чешат. Карай спокойно, измислих какво да кажем.' }],
    },
  ],
  completeText: 'Никой нищо не разбра. Утре в осем, с кънките. Ти си вратар.',
  endings: [{ if: 'late', completeText: 'Казах им, че е било учение. Повярваха и сега искат и те да дойдат на пързалката.' }],
};

/** A round with a working vehicle: it stands a while at each stop. */
export const ROUND_EXAMPLE = {
  places: { base: { place: 1, snap: 'lane', label: 'блока' }, first: { place: 2, snap: 'lane' }, second: { place: 1, dist: 70, bearing: 90, snap: 'lane' }, third: { place: 2, dist: 80, bearing: 180, snap: 'lane' } },
  steps: [
    {
      type: 'VISIT_ALL', inVehicle: 'cart', stops: ['$first', '$second', '$third'], radius: 14, seconds: 5, text: 'С боклукчийския камион спри при трите кофи и изчакай да се изпразнят',
      onStart: [
        { do: 'spawnVehicle', tag: 'cart', vehicle: 'dustcart', at: '$base', keys: true },
        { do: 'message', from: 'sasho', text: 'Обещах на вуйчо да му карам смяната, пък ме хвана кръстът. Три кофи са! Камионът сам си ги вдига, ти само спри.' },
      ],
      onDone: [{ do: 'chipIn', n: 2 }, { do: 'message', from: 'sasho', text: 'Три от три! Кварталът ухае на пролет. Е, почти.' }],
    },
  ],
  completeText: 'Вуйчо каза, че никога не съм карал толкова добре. Не му казвай нищо.',
};

/** Every one of them, by what it shows. */
export const EXAMPLES: Record<string, { steps: { type: string }[] }> = { branch: BRANCH_EXAMPLE, investigation: INVESTIGATION_EXAMPLE, collect: COLLECT_EXAMPLE, catch: CATCH_EXAMPLE, shadow: SHADOW_EXAMPLE, recall: RECALL_EXAMPLE, bus: BUS_EXAMPLE, tow: TOW_EXAMPLE, hose: HOSE_EXAMPLE, round: ROUND_EXAMPLE };
