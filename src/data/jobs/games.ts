import type { JobTemplate } from '../jobs';
import { CHECKPOINTS, PICTURES, RIDDLES } from './places';

/** Games on the street: a riddle, pictures, a quiet ride, posters, a lost cat, a taxi to follow, a race. */
export const GAMES: JobTemplate[] = [
  {
    id: 'riddle_hunt',
    weight: 2,
    phases: ['sunrise', 'day', 'sunset'],
    giver: { who: [{ npc: 'pensioner', character: 'dyado_kolyo' }, { npc: 'tracksuit', character: 'vanko' }], at: ['block', 'bus_stop'] },
    places: { to: { kinds: RIDDLES, from: 'giver', min: 250, max: 700, snap: 'open' } },
    title: ['Загадка от квартала', 'Познаваш ли Полигона?'],
    tagline: ['Без карта, без стрелка. Само ти и кварталът.'],
    yes: 'Приемам',
    no: 'Друг път',
    thanks: ['Хайде! И без телефона — честно.', 'Тръгвай. Ще разбера, ако гледаш картата!'],
    bye: ['Ех, младите вече не познават квартала.', 'Страх те е да не се загубиш, а?'],
    failText: ['{name}: „Не го намери, а? Утре пак ще те питам.“'],
    reward: { base: 120, perKm: 160 },
    variants: [
      {
        weight: 1,
        ask: [
          'Я да видим колко добре познаваш квартала. Мисля си за едно място наблизо — {to.kind}. Намери го пеша, без карта, и {reward} са твои.',
          'Знам едно място наблизо — {to.kind}. Сигурен съм, че няма да го намериш пеша и без карта! Ако успееш — {reward}.',
        ],
        steps: [
          {
            type: 'GO_TO_LOCATION', at: '$to', radius: 10, hidden: true, onFoot: true,
            text: 'Намери {to.kind} от загадката на {name} — пеша, без карта',
            clues: ['На около {to.dist} м {to.dir} от мястото, където говорихме', 'Името започва с „{to.initial}“'],
          },
        ],
        completeText: ['Браво бе! Значи наистина си от квартала.', 'Позна! Не очаквах. Ето, заслужи си ги.'],
      },
    ],
  },
  {
    id: 'photo_course',
    weight: 2,
    phases: ['sunrise', 'day', 'sunset'],
    giver: { who: [{ npc: 'civilian', character: 'teodora' }, { npc: 'civilian', character: 'zhoro' }], at: ['block', 'bus_stop', 'cafe'] },
    places: {
      a: { kinds: PICTURES, from: 'giver', min: 200, max: 800, snap: 'open' },
      b: { kinds: PICTURES, from: 'a', min: 200, max: 700, snap: 'open' },
    },
    title: ['Две снимки', 'Фотограф за един ден'],
    tagline: ['Курсът по фотография иска „истински квартал“. Има го — трябва само да го снимаш.'],
    yes: 'Ще ги снимам',
    no: 'Не съм фотограф',
    thanks: ['Супер! Хващай ги в средата и с малко небе отгоре.'],
    bye: ['Добре, ще ги снимам с телефона после…'],
    failText: ['{name} пусна снимки от интернет. Преподавателят веднага позна.'],
    reward: { base: 140, perKm: 150 },
    variants: [
      {
        weight: 1,
        ask: [
          'За курса по фотография трябват две снимки от квартала: {a} и {b}. Ще ги снимаш ли вместо мен? {reward} са твои.',
          'Помогни ми! Утре предавам снимки на {a} и {b}, а нямам време. {reward}, ако ги снимаш.',
        ],
        steps: [
          { type: 'PHOTO_OF', at: '$a', radius: 50, text: 'Снимай {place} — отвори фото режима и го хвани в средата' },
          { type: 'PHOTO_OF', at: '$b', radius: 50, text: 'И втората: снимай {place}' },
        ],
        completeText: ['Каква светлина! Преподавателят ще си помисли, че съм аз.', 'Перфектни са! Едната ще я сложа на стената.'],
      },
    ],
  },
  {
    id: 'sleeping_baby',
    weight: 2,
    giver: { who: [{ npc: 'civilian', character: 'bobi' }], at: ['pharmacy', 'supermarket', 'convenience', 'bus_stop'] },
    places: { to: { kinds: ['block'], from: 'giver', min: 400, max: 1200, snap: 'curb' } },
    title: ['Шшшт!', 'Бебето спи'],
    tagline: ['Ния заспа. Ако се събуди, всички плачем.'],
    yes: 'Качвайте се',
    no: 'Не мога сега',
    thanks: ['Благодаря! Тихо, тихо… и без дупки, ако може.'],
    bye: ['Добре. Ще я разхождам с количката до вкъщи…'],
    failText: ['Ния се събуди. Боби плаче заедно с нея.'],
    reward: { base: 140, perKm: 200 },
    variants: [
      {
        weight: 1,
        ask: [
          'Малката най-сетне заспа в количката, а аз не съм спал от вчера. Ще ни закараш ли до {to}? Но кротко — до 40, иначе се буди. {reward} за теб.',
        ],
        steps: [
          {
            type: 'DELIVER_VEHICLE', at: '$to', radius: 8, withNpc: '@giver', maxKmh: 40,
            text: 'Закарай {name} и бебето до {place} — до 40 км/ч!',
            onStart: [{ do: 'follow', tag: '@giver' }],
            onDone: [{ do: 'dismiss', tag: '@giver' }],
          },
        ],
        completeText: ['Още спи! Ти си магьосник. Ето, и тихо затвори вратата.'],
      },
    ],
  },
  {
    id: 'concert_posters',
    weight: 2,
    phases: ['sunrise', 'day', 'sunset'],
    giver: { who: [{ npc: 'civilian', character: 'niki' }], at: ['block', 'bus_stop', 'school'] },
    places: {
      a: { kinds: ['bus_stop'], from: 'giver', min: 120, max: 550, snap: 'curb' },
      b: { kinds: ['bus_stop'], from: 'a', min: 120, max: 500, snap: 'curb' },
      c: { kinds: ['bus_stop'], from: 'b', min: 120, max: 500, snap: 'curb' },
    },
    title: ['Плакатите', 'Концерт в квартала'],
    tagline: ['Групата свири в петък. Никой не знае. Още.'],
    yes: 'Давай плакатите',
    no: 'Нямам време',
    thanks: ['Ето ги! И тиксото. Пеша е по-бързо — няма къде да паркираш до спирките.'],
    bye: ['Добре… ще ги лепя сам между репетициите.'],
    failText: ['Плакатите още са в раницата. Концертът ще е за петима.'],
    reward: { base: 120, perKm: 120 },
    variants: [
      {
        weight: 1,
        ask: [
          'Свирим в петък, а никой не знае! Ще залепиш ли по един плакат на три спирки наблизо — {a}, {b} и {c}? В какъвто ред искаш. {reward}.',
        ],
        steps: [
          { type: 'VISIT_ALL', stops: ['$a', '$b', '$c'], radius: 10, onFoot: true, text: 'Залепи плакат на всяка от трите спирки — пеша, в какъвто ред искаш — {time}' },
        ],
        completeText: ['Видях ги! Вече трима ме питаха за концерта. Ела и ти!'],
        limit: { base: 240, perKm: 600 },
      },
    ],
  },
  {
    id: 'lost_cat',
    weight: 2,
    phases: ['sunrise', 'day', 'sunset'],
    giver: { who: [{ npc: 'civilian', character: 'lili' }], at: ['block'] },
    places: {
      w1: { around: 'giver', min: 30, max: 80, snap: 'open' },
      w2: { around: 'w1', min: 50, max: 110, snap: 'open' },
      cat: { around: 'w2', min: 20, max: 50, snap: 'curb' },
      area: { around: 'cat', min: 4, max: 12, snap: 'none' },
    },
    title: ['Къде е Пухчо?', 'Котешки детектив'],
    tagline: ['Сив, с бяла лапа, отговаря на „кис-кис“. Понякога.'],
    yes: 'Ще го намеря',
    no: 'Съжалявам',
    thanks: ['Благодаря! Питай съседите — те виждат всичко.'],
    bye: ['Добре… Децата ще плачат цяла вечер.'],
    failText: ['Пухчо се прибра сам за вечеря. Без твоя помощ.'],
    reward: { base: 160, perKm: 0 },
    variants: [
      {
        weight: 1,
        ask: ['Котаракът ни избяга! Децата реват. Питай баба Пена на пейката — тя вижда всичко. Ще ти дам {reward}, само ми го намери.'],
        steps: [
          {
            type: 'TALK_TO_NPC', tag: '@w1', text: 'Разпитай баба Пена дали е виждала Пухчо',
            onStart: [{ do: 'spawnNpc', tag: '@w1', npc: 'pensioner', character: 'baba_pena', at: '$w1' }],
            say: ['Сивият котарак ли? Мина оттук преди малко, гонеше гълъб. Питай чичо Гошо — той не мърда от онази пейка.'],
            speaker: 'baba_pena',
          },
          {
            type: 'TALK_TO_NPC', tag: '@w2', text: 'Разпитай чичо Гошо',
            onStart: [{ do: 'spawnNpc', tag: '@w2', npc: 'pensioner', character: 'chicho_gosho', at: '$w2' }],
            say: ['С бялата лапа? Скри се под колите ей там. Внимавай, плашлив е.'],
            speaker: 'chicho_gosho',
          },
          {
            type: 'FIND_ITEM', at: '$area', radius: 20, tag: '@cat', text: 'Намери Пухчо — някъде под колите, в кръга',
            onStart: [{ do: 'spawnPickup', tag: '@cat', pickup: 'lost_item', at: '$cat' }],
          },
          { type: 'GO_TO_LOCATION', at: '$giver', radius: 4, text: 'Върни Пухчо на {name}' },
        ],
        completeText: ['Пухчо! Ах, ти, разбойник такъв! Благодаря ти — ето, заслужи си ги.'],
      },
    ],
  },
  {
    id: 'taxi_suitcase',
    weight: 2,
    giver: { who: [{ npc: 'civilian', character: 'kristina' }, { npc: 'civilian', character: 'teodora' }], at: ['bus_stop', 'hotel', 'block'] },
    places: {
      car: { around: 'giver', min: 25, max: 60, snap: 'road' },
      to: { kinds: ['block', 'supermarket', 'fuel', 'bus_stop'], from: 'giver', min: 500, max: 1100, snap: 'road' },
    },
    title: ['Куфарът!', 'Следвай онова такси'],
    tagline: ['Слязох. Куфарът — не.'],
    yes: 'Тръгвам след него',
    no: 'Не мога',
    thanks: ['Бързо! Ей го, жълтото, още товари някого!'],
    bye: ['Ох… ще звъня на диспечерката.'],
    failText: ['Таксито изчезна. Куфарът ще го търсят по телефона.'],
    reward: { base: 150, perKm: 180 },
    variants: [
      {
        weight: 1,
        ask: ['Слязох от таксито, а куфарът ми остана в багажника! Ей го, още е тук. Качи се в кола и го следвай, докато спре — {reward}, ако ми го върнеш!'],
        steps: [
          {
            type: 'FOLLOW', tag: '@taxi', at: '$to', radius: 70, pace: 0.8,
            text: 'Следвай таксито, докато спре — не го изпускай!',
            onStart: [{ do: 'spawnVehicle', tag: '@taxi', vehicle: 'taxi', at: '$car' }],
            onDone: [{ do: 'message', from: '{who}', text: 'Спря ли?! Шофьорът ще ти даде куфара — кажи му, че е мой!' }],
          },
          { type: 'GO_TO_LOCATION', at: '$giver', radius: 6, text: 'Върни куфара на {name} — {place}' },
        ],
        completeText: ['Куфарът ми! Вътре е роклята за довечера. Ти ми спаси вечерта!'],
      },
    ],
  },
  {
    id: 'street_race',
    weight: 2,
    giver: { who: [{ npc: 'tracksuit', character: 'vanko' }], at: ['fuel', 'car_wash', 'bus_stop', 'block'] },
    places: {
      start: { around: 'giver', min: 20, max: 50, snap: 'road' },
      to: { kinds: CHECKPOINTS, from: 'giver', min: 600, max: 1300, snap: 'road' },
    },
    title: ['Надбягване', 'Кой е по-бърз?'],
    tagline: ['Братовчедът на Ванко казва, че никой в квартала не го е бил.'],
    yes: 'Да видим!',
    no: 'Друг път',
    thanks: ['Застани до сивия голф. На три — тръгвате!'],
    bye: ['Страх, а? Разбирам.'],
    failText: ['{name} се хили: „Реванш, когато искаш, шампионе!“'],
    reward: { base: 200, perKm: 160 },
    variants: [
      {
        weight: 1,
        ask: [
          'Братовчед ми е в сивия голф и казва, че е най-бързият в квартала. Бий го до {to} и {reward} са твои!',
          'Мислиш, че си бърз? Братовчед ми те чака в голфа. Който стигне пръв до {to}! Биеш ли го — {reward} са твои.',
        ],
        steps: [
          {
            type: 'RACE', tag: '@rival', at: '$to', radius: 14, pace: 0.85, by: ['car', 'bike'],
            text: 'Надбягване до {place}! Стигни пръв',
            onStart: [{ do: 'spawnVehicle', tag: '@rival', vehicle: 'golf', color: '#8c9196', at: '$start' }],
          },
        ],
        completeText: ['Пръв! Братовчед ми още не може да повярва. Ето ги — честно спечелени.'],
      },
    ],
  },
];
