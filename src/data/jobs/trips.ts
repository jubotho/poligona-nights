import type { JobTemplate } from '../jobs';

/** Jobs about one certain place: far away, in another district, or of one name or cuisine. */
export const TRIPS: JobTemplate[] = [
  {
    id: 'airport_run',
    weight: 1,
    giver: { who: [{ npc: 'civilian', character: 'teodora' }, { npc: 'civilian', character: 'sasho' }], at: ['block', 'bus_stop', 'hotel'] },
    places: {
      to: { kinds: ['bus_stop', 'building', 'station', 'taxi'], names: ['Летище София', 'Терминал 1', 'Терминал 2'], from: 'giver', min: 800, max: 3000, snap: 'curb' },
    },
    title: ['Полетът не чака', 'До летището, бързо!'],
    tagline: ['Гишето затваря четиридесет минути преди полета. Куфарът вече е в багажника.'],
    yes: 'Слагай колана',
    no: 'Вземи такси',
    thanks: ['Супер! Куфарът е малък, обещавам.'],
    bye: ['Ох… Ще звъня за такси и ще се моля.'],
    failText: ['Гишето затвори. Самолетът излетя без {name}.'],
    reward: { base: 220, perKm: 170 },
    variants: [
      {
        weight: 1,
        ask: [
          'Изпускам самолета! Закарай ме до {to} — {reward} са твои, само бързо!',
          'Полетът ми е след час, а таксито не дойде. Ще ме закараш ли до {to}? Ще ти дам {reward}.',
        ],
        steps: [
          {
            type: 'DELIVER_VEHICLE', at: '$to', radius: 10, withNpc: '@giver',
            text: 'Закарай {name} до {place} — {time}',
            onStart: [{ do: 'follow', tag: '@giver' }],
            onDone: [{ do: 'dismiss', tag: '@giver' }],
          },
        ],
        completeText: ['Стигнахме! Ще ти донеса магнитче от Лисабон.', 'Успяхме! Пиши ми — ще ти пратя снимка от самолета.'],
        limit: { base: 60, perKm: 95 },
      },
    ],
  },
  {
    id: 'cross_town',
    weight: 2,
    hours: [8, 21],
    giver: { who: [{ npc: 'civilian', character: 'baba_pena' }, { npc: 'civilian', character: 'dyado_kolyo' }], at: ['block', 'bus_stop'] },
    places: { to: { kinds: ['block'], from: 'giver', min: 1200, max: 3000, snap: 'curb', otherDistrict: true } },
    title: ['На гости в другия квартал', 'Буркан сладко за сестра ми'],
    tagline: ['Автобусът идва веднъж на час. А сестрата чака с баница.'],
    yes: 'Качвайте се',
    no: 'Не мога сега',
    thanks: ['Благодаря ти, моето момче! Ще ти кажа пътя.'],
    bye: ['Е, ще чакам автобуса тогава…'],
    failText: ['Автобусът дойде преди теб. {name} отиде с него.'],
    reward: { base: 150, perKm: 160 },
    variants: [
      {
        weight: 1,
        ask: [
          'Сестра ми живее в {to.district}, на {to}. Ще ме закараш ли? Ще ти дам {reward}.',
          'Отивам на гости чак в {to.district} — {to}. Автобусът го няма. Ще ме закараш ли за {reward}?',
          'Ще ме закараш ли до {to}? Сестра ми ме чака с баница. Ще ти дам {reward}.',
        ],
        steps: [
          {
            type: 'DELIVER_VEHICLE', at: '$to', radius: 9, withNpc: '@giver',
            text: 'Закарай {name} до {place} — {time}',
            onStart: [{ do: 'follow', tag: '@giver' }],
            onDone: [{ do: 'dismiss', tag: '@giver' }],
          },
        ],
        completeText: ['Пристигнахме! Ето, вземи и буркан сладко.', 'Благодаря ти! Като се върна, ще ти разкажа всичко.'],
        limit: { base: 70, perKm: 100 },
      },
    ],
  },
  {
    id: 'chain_errand',
    weight: 2,
    hours: [8, 21],
    offHours: 0.2,
    giver: { who: [{ npc: 'civilian', character: 'baba_stefka' }, { npc: 'civilian', character: 'lili' }], at: ['block', 'bus_stop'] },
    places: {
      to: { kinds: ['supermarket'], names: ['Lidl', 'Лидл', 'Kaufland', 'Кауфланд', 'Billa', 'Била', 'Фантастико', 'T Market', 'Т Маркет'], from: 'giver', min: 300, max: 2000, snap: 'curb', open: true },
    },
    title: ['Само от там!', 'Онова кисело мляко'],
    tagline: ['Има магазин до блока. Но онова кисело мляко го има само в един.'],
    yes: 'Ще го взема',
    no: 'Не сега',
    thanks: ['Ох, благодаря! Синята кофичка, не бялата.'],
    bye: ['Е, ще мина и без него…'],
    failText: ['Свършило е. {name} ще мине и без него днес.'],
    reward: { base: 110, perKm: 190 },
    variants: [
      {
        weight: 3,
        ask: [
          'Онова кисело мляко го има само в {to}. Ще ми донесеш ли една кофичка? Ще ти дам {reward}.',
          'Внуците ядат само от {to}! Ще отскочиш ли до там и обратно? {reward} са твои.',
        ],
        steps: [
          { type: 'GO_TO_LOCATION', at: '$to', radius: 8, text: 'Отиди до {place} — {time}' },
          { type: 'WAIT_AT', at: '$to', radius: 12, seconds: 5, text: 'Търсиш синята кофичка… {time}' },
          { type: 'GO_TO_LOCATION', at: '$giver', radius: 5, text: 'Занеси покупките на {name} — {time}' },
        ],
        completeText: ['Точно тази! Ти си злато.'],
        limit: { base: 70, perKm: 110 },
      },
      {
        weight: 2,
        places: {
          to: { kinds: ['post_office', 'parcel_locker', 'courier'], names: ['Еконт', 'Econt', 'Спиди', 'Speedy', 'easybox', 'Box Now', 'Бокс Нау'], from: 'giver', min: 300, max: 2000, snap: 'curb', open: true },
        },
        ask: [
          'Пратката ми чака в {to}, а аз не мога да оставя децата. Ще ми я вземеш ли? {reward}.',
          'Пристигнала ми е пратка в {to}! Ще ми я донесеш ли? Ще ти дам {reward}.',
        ],
        steps: [
          { type: 'GO_TO_LOCATION', at: '$to', radius: 8, text: 'Отиди до {place} — {time}' },
          { type: 'WAIT_AT', at: '$to', radius: 12, seconds: 5, text: 'Взимаш пратката… {time}' },
          { type: 'GO_TO_LOCATION', at: '$giver', radius: 5, text: 'Занеси пратката на {name} — {time}' },
        ],
        completeText: ['Новите обувки на малкия! Точно навреме.'],
        limit: { base: 70, perKm: 110 },
      },
    ],
  },
  {
    id: 'food_craving',
    weight: 2,
    hours: [11, 23],
    giver: { who: [{ npc: 'civilian', character: 'vanko' }, { npc: 'civilian', character: 'niki' }, { npc: 'civilian', character: 'teodora' }], at: ['block', 'bus_stop', 'school', 'university'] },
    places: {
      to: { kinds: ['restaurant', 'fast_food'], cuisine: ['pizza'], names: ['пица', 'pizza', 'пицария'], from: 'giver', min: 300, max: 2000, snap: 'curb', open: true },
    },
    title: ['Гладни сме!', 'Доставка с чар'],
    tagline: ['Приложенията казват „час и половина“. Стомахът казва „сега“.'],
    yes: 'Тръгвам',
    no: 'Готви си сам',
    thanks: ['Ти си герой! Ще чакам тук и ще броя минутите.'],
    bye: ['Е, пак сандвич…'],
    failText: ['Изстина. {name} си направи сандвич.'],
    reward: { base: 100, perKm: 200 },
    variants: [
      {
        weight: 3,
        ask: [
          'Умирам за пица! Най-добрата е в {to}. Ще ми донесеш ли една? Ще ти дам {reward}.',
          'Пица от {to}, моля те! Голяма, с много кашкавал. {reward} са твои.',
        ],
        steps: [
          { type: 'GO_TO_LOCATION', at: '$to', radius: 8, text: 'Отиди до {place} — {time}' },
          { type: 'WAIT_AT', at: '$to', radius: 12, seconds: 6, text: 'Пицата се пече… {time}' },
          { type: 'GO_TO_LOCATION', at: '$giver', radius: 5, text: 'Занеси пицата на {name}, докато е топла — {time}' },
        ],
        completeText: ['Още е топла! Едно парче е твое.'],
        limit: { base: 75, perKm: 120 },
      },
      {
        weight: 1,
        places: { to: { kinds: ['restaurant', 'fast_food'], cuisine: ['sushi', 'japanese'], names: ['суши', 'sushi'], from: 'giver', min: 300, max: 2500, snap: 'curb', open: true } },
        ask: ['Искам суши! От {to} са най-хубавите. Ще ми донесеш ли? {reward}.'],
        steps: [
          { type: 'GO_TO_LOCATION', at: '$to', radius: 8, text: 'Отиди до {place} — {time}' },
          { type: 'WAIT_AT', at: '$to', radius: 12, seconds: 6, text: 'Навиват ти сушито… {time}' },
          { type: 'GO_TO_LOCATION', at: '$giver', radius: 5, text: 'Занеси сушито на {name} — {time}' },
        ],
        completeText: ['С много уасаби! Перфектно.'],
        limit: { base: 75, perKm: 120 },
      },
      {
        weight: 2,
        places: { to: { kinds: ['fast_food', 'restaurant'], cuisine: ['kebab', 'doner'], names: ['дюнер', 'doner', 'döner', 'кебап', 'kebab'], from: 'giver', min: 300, max: 2000, snap: 'curb', open: true } },
        ask: ['Един дюнер от {to} и съм нов човек! Ще ми донесеш ли? Ще ти дам {reward}.'],
        steps: [
          { type: 'GO_TO_LOCATION', at: '$to', radius: 8, text: 'Отиди до {place} — {time}' },
          { type: 'WAIT_AT', at: '$to', radius: 12, seconds: 5, text: 'Режат месото… {time}' },
          { type: 'GO_TO_LOCATION', at: '$giver', radius: 5, text: 'Занеси дюнера на {name} — {time}' },
        ],
        completeText: ['С много сос, точно както го обичам!'],
        limit: { base: 70, perKm: 120 },
      },
      {
        weight: 1,
        places: { to: { kinds: ['fast_food', 'restaurant', 'cafe', 'pastry'], cuisine: ['crepe', 'pancake'], names: ['палачинк', 'crepe', 'crêpe'], from: 'giver', min: 300, max: 2500, snap: 'curb', open: true } },
        ask: ['Палачинка с шоколад от {to}! Сестра ми има рожден ден. Ще донесеш ли? {reward}.'],
        steps: [
          { type: 'GO_TO_LOCATION', at: '$to', radius: 8, text: 'Отиди до {place} — {time}' },
          { type: 'WAIT_AT', at: '$to', radius: 12, seconds: 5, text: 'Палачинката се прави… {time}' },
          { type: 'GO_TO_LOCATION', at: '$giver', radius: 5, text: 'Занеси палачинката на {name} — {time}' },
        ],
        completeText: ['С шоколад и банан! Сестра ми ще полудее от радост.'],
        limit: { base: 75, perKm: 120 },
      },
    ],
  },
];
