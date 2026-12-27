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

/** Every one of them, by what it shows. */
export const EXAMPLES: Record<string, { steps: { type: string }[] }> = { branch: BRANCH_EXAMPLE, investigation: INVESTIGATION_EXAMPLE, collect: COLLECT_EXAMPLE, catch: CATCH_EXAMPLE, shadow: SHADOW_EXAMPLE, recall: RECALL_EXAMPLE };
