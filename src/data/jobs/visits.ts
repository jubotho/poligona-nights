import type { JobTemplate } from '../jobs';

/** Favours with something to do at a stop: wait while they shop, start a car, look a place over. */
export const VISITS: JobTemplate[] = [
  {
    id: 'lost_car',
    weight: 2,
    hours: [6, 16],
    giver: { who: [{ npc: 'civilian', character: 'sasho' }], at: ['block', 'cafe'] },
    places: {
      car: { around: 'giver', min: 80, max: 180, snap: 'curb' },
      area: { around: 'car', min: 8, max: 22, snap: 'none' },
    },
    title: ['Къде паркирах снощи?', 'Колата на Сашо'],
    tagline: ['Снощи място пред блока нямаше. А някъде наоколо — имаше.'],
    yes: 'Дай ключа',
    no: 'Търси си я сам',
    thanks: ['Ето ключа. Някъде в съседните преки е. Мисля.'],
    bye: ['Ох. Ще обикалям с ключа и ще натискам копчето…'],
    failText: ['{name} я намери сам — след два часа обикаляне.'],
    reward: { base: 150, perKm: 0 },
    variants: [
      {
        weight: 1,
        ask: ['Снощи се прибрах късно и паркирах сивата Октавия някъде из съседните преки. Ама къде?! Ще я намериш ли и ще я докараш ли пред блока? {reward}.'],
        steps: [
          {
            type: 'STEAL_VEHICLE', at: '$area', radius: 35, search: true, tag: '@car', text: 'Намери сивата Октавия на {name} — някъде в кръга',
            onStart: [{ do: 'spawnVehicle', tag: '@car', vehicle: 'octavia', at: '$car', color: '#8a8d91', keys: true }],
          },
          { type: 'DELIVER_VEHICLE', at: '$giver', radius: 10, tag: '@car', text: 'Докарай колата на {name} до {place}' },
        ],
        completeText: ['Ето я! Кълна се, повече не паркирам в тъмното.'],
      },
      {
        weight: 1,
        ask: ['Къде ми е синият Голф?! Снощи го оставих някъде наблизо, ама не помня къде. Намери го и го докарай пред блока — {reward} са твои.'],
        steps: [
          {
            type: 'STEAL_VEHICLE', at: '$area', radius: 35, search: true, tag: '@car', text: 'Намери синия Голф на {name} — някъде в кръга',
            onStart: [{ do: 'spawnVehicle', tag: '@car', vehicle: 'golf', at: '$car', color: '#1f4fa8', keys: true }],
          },
          { type: 'DELIVER_VEHICLE', at: '$giver', radius: 10, tag: '@car', text: 'Докарай колата на {name} до {place}' },
        ],
        completeText: ['Голфчето ми! Значи е било зад ъгъла. Благодаря!'],
      },
      {
        weight: 1,
        ask: ['Червеното ми Яриса изчезна! Не, не са го откраднали — просто не помня къде съм паркирал. Ще го намериш ли? {reward}.'],
        steps: [
          {
            type: 'STEAL_VEHICLE', at: '$area', radius: 35, search: true, tag: '@car', text: 'Намери червеното Яриса на {name} — някъде в кръга',
            onStart: [{ do: 'spawnVehicle', tag: '@car', vehicle: 'yaris', at: '$car', color: '#b3202a', keys: true }],
          },
          { type: 'DELIVER_VEHICLE', at: '$giver', radius: 10, tag: '@car', text: 'Докарай колата на {name} до {place}' },
        ],
        completeText: ['Ха! Точно където го търсих първия път. Благодаря ти!'],
      },
    ],
  },
  {
    id: 'market_run',
    weight: 2,
    hours: [7, 19],
    giver: { who: [{ npc: 'pensioner', character: 'baba_stefka' }], at: ['block'] },
    places: { to: { kinds: ['supermarket', 'convenience', 'greengrocer', 'marketplace'], from: 'giver', min: 300, max: 900, snap: 'curb', open: true } },
    title: ['Пазарът затваря', 'Количката на баба Стефка'],
    tagline: ['Доматите свършват. Сергиите се прибират.'],
    yes: 'Качвайте се',
    no: 'Не мога',
    thanks: ['Ще ти сложа и една ябълка отгоре. Тръгваме!'],
    bye: ['Добре, утре пак…'],
    failText: ['Затвориха. {name} се прибира с празна количка.'],
    reward: { base: 130, perKm: 180 },
    variants: [
      {
        weight: 1,
        ask: [
          'Ще ме закараш ли до {to}, преди да затворят? После ме върни с покупките. Ще ти дам {reward}.',
          'Количката ми е празна, а в {to} скоро затварят. Закарай ме и после ме върни — {reward} са твои.',
          '{to} затваря в {to.closes}, а у дома няма нищо за вечеря! Закарай ме и после ме върни — {reward}.',
        ],
        steps: [
          {
            type: 'DELIVER_VEHICLE', at: '$to', radius: 9, withNpc: '@giver', leg: { base: 50, perKm: 110 },
            text: 'Закарай {name} до {place}, преди да затворят — {time}',
            onStart: [{ do: 'follow', tag: '@giver' }],
          },
          { type: 'WAIT_AT', at: '$to', radius: 12, seconds: 8, text: '{name} пазарува… {time}' },
          {
            type: 'DELIVER_VEHICLE', at: '$giver', radius: 8, withNpc: '@giver',
            text: 'Върни {name} с покупките до {place}',
            onDone: [{ do: 'dismiss', tag: '@giver' }],
          },
        ],
        completeText: ['Взех си и доматите, и сиренето. Ти си моето момче!'],
      },
    ],
  },
  {
    id: 'party_supplies',
    weight: 2,
    hours: [19, 4],
    giver: { who: [{ npc: 'civilian', character: 'niki' }], at: ['block'] },
    places: { to: { kinds: ['convenience', 'kiosk', 'supermarket'], from: 'giver', min: 250, max: 700, snap: 'curb', open: true } },
    items: ['леда', 'въглищата за скарата', 'безалкохолните', 'чипса', 'пластмасовите чаши'],
    title: ['Спаси купона', 'Рожденият ден на Алекс'],
    tagline: ['Музиката е готова. Всичко друго — свърши.'],
    yes: 'Идвам с {item}',
    no: 'Не съм за купони',
    thanks: ['Легенда! Ако се забавиш, тортата я режем без теб.'],
    bye: ['Е, ще пием вода от чешмата…'],
    failText: ['Купонът заглъхна. {name} пише: „Следващия път!“'],
    reward: { base: 110, perKm: 210 },
    variants: [
      {
        weight: 1,
        ask: [
          'Свърши ни {item}, а купонът тепърва почва! Ще отскочиш ли до {to} и обратно? Скинахме се — {reward}.',
          'Рожденият ден на Алекс е, а забравихме {item}! Донеси от {to}, моля те. {reward} са твои.',
          'Свърши ни {item}! {to} е отворен до {to.closes} — ще отскочиш ли и обратно? {reward} са твои.',
        ],
        steps: [
          { type: 'GO_TO_LOCATION', at: '$to', radius: 7, text: 'Купи {item} от {place} — {time}' },
          { type: 'WAIT_AT', at: '$to', radius: 9, seconds: 3, text: 'Плащаш… {time}' },
          { type: 'GO_TO_LOCATION', at: '$giver', radius: 5, text: 'Занеси {item} на {name} — {time}' },
        ],
        completeText: ['Купонът е спасен! Алекс те кани на тортата.'],
        limit: { base: 60, perKm: 90 },
      },
    ],
  },
  {
    id: 'jump_start',
    weight: 2,
    giver: { who: [{ npc: 'tracksuit', character: 'bai_stoyan' }], at: ['fuel', 'car_repair', 'car_wash', 'tyres'] },
    places: { car: { around: 'giver', min: 300, max: 900, snap: 'curb' } },
    title: ['Пътна помощ с кабели', 'Акумулаторът на съседа'],
    tagline: ['Червеният към плюса. Черният — към маса. Винаги.'],
    yes: 'Скачай, бай Стояне',
    no: 'Бързам',
    thanks: ['Кабелите са у мен. Карай!'],
    bye: ['Ще го бутаме тогава…'],
    failText: ['Съседът извика пътна помощ. {name} клати глава.'],
    reward: { base: 130, perKm: 170 },
    variants: [
      {
        weight: 1,
        ask: [
          'На съседа му падна акумулаторът — колата му стои при {car}. Закарай ме с кабелите до там. Ще ти дам {reward}.',
          'Сутрешният студ уби акумулатора на съседа. Колата му е при {car}. Ще ме метнеш ли с кабелите? {reward}.',
        ],
        steps: [
          {
            type: 'DELIVER_VEHICLE', at: '$car', radius: 10, withNpc: '@giver',
            text: 'Закарай {name} с кабелите до колата на съседа — {place}',
            onStart: [{ do: 'follow', tag: '@giver' }, { do: 'spawnVehicle', tag: '@dead', vehicle: 'passat', at: '$car', color: '#4a5a3a' }],
          },
          {
            type: 'WAIT_AT', at: '$car', radius: 12, seconds: 6, text: '{name} подава ток… {time}',
            onDone: [{ do: 'dismiss', tag: '@giver' }],
          },
        ],
        completeText: ['Запали от първия път! Съседът черпи, аз ти давам това.'],
      },
    ],
  },
  {
    id: 'banitsa_hunt',
    weight: 2,
    hours: [7, 11],
    giver: { who: [{ npc: 'civilian', character: 'kristina' }], at: ['block', 'bus_stop'] },
    places: {
      bake: { kinds: ['bakery', 'pastry', 'fast_food'], from: 'giver', min: 300, max: 850, snap: 'curb', open: true },
      to: { kinds: ['bus_stop', 'company', 'it', 'research'], from: 'bake', min: 250, max: 600, snap: 'curb' },
    },
    title: ['Истинската баница', 'Закуска на път за офиса'],
    tagline: ['Топлата тава излиза в осем. В осем и десет я няма.'],
    yes: 'Скачай',
    no: 'Не днес',
    thanks: ['Бързо! Ако свърши топлата, денят ми е провален.'],
    bye: ['Ох. Пак кроасан от автомата…'],
    failText: ['Топлата баница свърши. Кристина яде кроасан от автомата.'],
    reward: { base: 140, perKm: 200 },
    variants: [
      {
        weight: 1,
        ask: [
          'Закарай ме до {bake}, преди да свърши топлата баница, и после до {to} — закъснявам за работа! {reward} са твои.',
          'Без баница от {bake} не мога да почна деня. Ще ме закараш ли там, а после до {to}? Ще ти дам {reward}.',
        ],
        steps: [
          {
            type: 'DELIVER_VEHICLE', at: '$bake', radius: 9, withNpc: '@giver', leg: { base: 45, perKm: 100 },
            text: 'Закарай {name} до {place}, преди да свърши топлата — {time}',
            onStart: [{ do: 'follow', tag: '@giver' }],
          },
          { type: 'WAIT_AT', at: '$bake', radius: 12, seconds: 5, text: '{name} си купува баница… {time}' },
          {
            type: 'DELIVER_VEHICLE', at: '$to', radius: 9, withNpc: '@giver',
            text: 'Остави {name} до {place}',
            onDone: [{ do: 'dismiss', tag: '@giver' }],
          },
        ],
        completeText: ['Топла и хрупкава! Спаси ми сутринта.'],
      },
    ],
  },
  {
    id: 'street_check',
    weight: 2,
    hours: [21, 5],
    giver: { who: [{ npc: 'civilian', character: 'zhoro' }], at: ['square', 'cafe', 'community_centre', 'bus_stop'] },
    places: {
      a: { kinds: ['recycling', 'bus_stop'], from: 'giver', min: 200, max: 500, snap: 'curb' },
      b: { kinds: ['recycling', 'bus_stop'], from: 'a', min: 200, max: 500, snap: 'curb' },
      c: { kinds: ['recycling', 'bus_stop'], from: 'b', min: 200, max: 500, snap: 'curb' },
    },
    title: ['Нощен патрул', 'Кварталният репортер'],
    tagline: ['Светят ли лампите? Извозен ли е боклукът? Някой трябва да провери.'],
    yes: 'Проверявам',
    no: 'Не тази вечер',
    thanks: ['Супер! Снимай с очите. После ми разказваш.'],
    bye: ['Ще ида сам утре сутрин…'],
    failText: ['Жоро писа доклада без теб.'],
    reward: { base: 170, perKm: 150 },
    variants: [
      {
        weight: 1,
        ask: [
          'Пиша доклад до района: къде не светят лампите и къде не са извозили боклука. Ще огледаш ли {a}, {b} и {c} и ще ми кажеш ли? {reward}.',
          'Кварталът заслужава да е светъл! Огледай {a}, после {b} и {c}, и ела да ми разкажеш. Ще ти дам {reward}.',
        ],
        steps: [
          { type: 'LOOK_AT', at: '$a', radius: 25, seconds: 2, text: 'Огледай {place} (1 от 3)' },
          { type: 'LOOK_AT', at: '$b', radius: 25, seconds: 2, text: 'Огледай {place} (2 от 3)' },
          { type: 'LOOK_AT', at: '$c', radius: 25, seconds: 2, text: 'Огледай {place} (3 от 3)' },
          { type: 'GO_TO_LOCATION', at: '$giver', radius: 6, text: 'Разкажи на {name} какво видя — {place}' },
        ],
        completeText: ['Чудесен доклад! Утре го пращам в района. Кварталът ти благодари.'],
      },
    ],
  },
];
