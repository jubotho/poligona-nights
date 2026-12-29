import type { AnchorSpec } from '../../world/WorldMap';
import type { DailyIssue } from '../daily';
import type { DialogTree } from '../dialogs';

/** The first issue: what happened in Sofia on Christmas Day 2026 (and Christmas Eve). Written by hand. */

const say = (id: string, speaker: string, lines: [string, ...string[]], answer: string): DialogTree => ({
  id,
  start: 'n0',
  nodes: Object.fromEntries(
    lines.map((text, i) => [`n${i}`, i < lines.length - 1 ? { speaker, text, next: `n${i + 1}` } : { speaker, text, choices: [{ label: answer, tone: 'accept' as const }] }]),
  ),
});
const near = (of: AnchorSpec, dist: number, bearing: number, snap: AnchorSpec['snap']): AnchorSpec => ({ kind: 'near', of, dist, bearing, snap });

// ---- the district
const GABCO: AnchorSpec = { kind: 'landmark', name: 'Gabco', snap: 'curb' };
/** On ul. Usmivka, as in the story: the lane nearest to the restaurant is under a grove. */
const LIGURIA: AnchorSpec = { ...near({ kind: 'landmark', name: 'Liguria', snap: 'none' }, 24, 223, 'curb'), label: '„Лигурия“' };
/** Off the district's middle, where a mission's phone rang then. */
const POLIGONA: AnchorSpec = near({ kind: 'landmark', name: 'кв. Полигона', snap: 'curb' }, 20, 90, 'curb');
const KAUFLAND: AnchorSpec = { kind: 'landmark', name: 'Kaufland', id: 852991369, snap: 'curb' };
/** Three blocks of Mladost 1 that were on the utility's list that day. */
const BLOCK_50: AnchorSpec = { kind: 'landmark', name: 'бл. 50', id: 15241901, snap: 'curb' };
const BLOCK_18: AnchorSpec = { kind: 'landmark', name: 'бл. 18', id: 16299116, snap: 'curb' };
const BLOCK_20: AnchorSpec = { kind: 'landmark', name: 'бл. 20', id: 16299723, snap: 'curb' };

// ---- the city (`needs`)
const DAD_HOME: AnchorSpec = { kind: 'landmark', name: 'бл. 19', id: 45194330, snap: 'curb', label: 'бл. 19 в Дианабад' };
const MATERNITY: AnchorSpec = { kind: 'landmark', name: 'СБАЛАГ „Майчин дом“', id: 14067874123, snap: 'curb', label: '„Майчин дом“' };
const SIMEONOVO: AnchorSpec = { kind: 'landmark', name: 'Симеоново', id: 10215854317, snap: 'curb', label: 'центъра на Симеоново' };
const BRIDGE: AnchorSpec = { kind: 'landmark', name: 'Моста на Симеоновска река', id: 2706941940, snap: 'curb' };
const SCHOOL: AnchorSpec = { kind: 'landmark', name: '64-то ОУ', id: 3118236991, snap: 'curb', label: '64-то училище' };
const ARRIVALS: AnchorSpec = { kind: 'landmark', name: 'Летище София Терминал 2 - Пристигащи', id: 676275893, snap: 'curb', label: 'Терминал 2, „Пристигащи“' };
const DEPARTURES: AnchorSpec = { kind: 'landmark', name: 'Летище София Терминал 2 - Заминаващи', id: 676275899, snap: 'road', label: 'Терминал 2, „Заминаващи“' };
const TERMINAL_1: AnchorSpec = { kind: 'landmark', name: 'Летище София - Терминал 1', id: 1034260027, snap: 'curb', label: 'Терминал 1' };

export const ISSUE_2026_12_26: DailyIssue = {
  date: '2026-12-26',
  missions: [
    {
      kind: 'quick',
      headline: '108 сигнала до общината за Бъдни вечер, 52 от тях за паркиране',
      source: { name: 'stolica.bg', url: 'https://stolica.bg/obshtestvo/obshtinskiyat-dezhuren-tsentar-v-sofiya-prie-108-signala-za-badni-vecher-52-sa-za-parkirane' },
      quest: {
        id: 'daily.2026-12-26.quick',
        title: 'Сигнал №109',
        tagline: 'Снимай три нагло паркирани коли в квартала.',
        giver: 'zhoro',
        reward: 300,
        steps: [
          {
            type: 'PHOTO_OF', at: GABCO, radius: 40,
            text: 'Снимай колата на тротоара до {place} — отвори фото режима и я хвани в средата',
            onStart: [
              { do: 'spawnVehicle', tag: 'cheeky_1', vehicle: 'golf', color: '#b3202c', at: GABCO },
              { do: 'spawnVehicle', tag: 'cheeky_2', vehicle: 'octavia', color: '#e8e8ea', at: LIGURIA },
              { do: 'spawnVehicle', tag: 'cheeky_3', vehicle: 'van', color: '#e0b020', at: POLIGONA },
              { do: 'message', from: 'zhoro', text: 'Общината получи 108 сигнала. Нашият ще е 109-ият! Три коли са се качили на тротоара. Ти снимаш, аз пиша жалбата.' },
            ],
          },
          {
            type: 'PHOTO_OF', at: LIGURIA, radius: 40, text: 'Снимай и втората — до {place}',
            onDone: [{ do: 'message', from: 'zhoro', text: 'Идеално, номерът се чете! Третата съм я виждал, ама не помня точно къде. Жълт бус.' }],
          },
          {
            type: 'PHOTO_OF', at: POLIGONA, radius: 40, hidden: true, text: 'Открий и снимай жълтия бус на тротоара',
            clues: ['Не е излизал от кв. Полигона', 'Близо до самия надпис „Полигона“ на картата'],
          },
        ],
        completeText: 'Три от три! Пратих ги. Отговориха ми автоматично, че сигналът е приет. Това е победа.',
        failText: 'Колите си тръгнаха, преди да ги снимаме. До следващия тротоар.',
      },
    },
    {
      kind: 'drive',
      headline: 'Близо 320 абонатни станции в София са без парно на Коледа',
      source: { name: 'taralej.bg', url: 'https://taralej.bg/obshtestvo/bez-parno-po-praznicite-koga-se-ochakva-otoplenieto-da-bade-vazstanoveno-v-sofiq' },
      quest: {
        id: 'daily.2026-12-26.drive',
        title: 'Коледа на студено',
        tagline: 'Разнеси печки на три блока в Младост 1, преди да замръзнат.',
        giver: 'bai_stoyan',
        reward: 500,
        steps: [
          {
            type: 'GO_TO_LOCATION', at: KAUFLAND, radius: 12, by: ['car', 'van', 'truck'],
            text: 'Ела с кола до {place} — бай Стоян чака с три печки',
            onStart: [
              { do: 'spawnNpc', tag: 'heater_man', npc: 'contact', character: 'bai_stoyan', at: KAUFLAND },
              { do: 'message', from: 'bai_stoyan', text: 'Парното го няма, ама ние сме тук. Намерих три печки. Имаш ли кола? Ела да ги натоварим.' },
            ],
            onDone: [{ do: 'message', from: 'bai_stoyan', text: 'Натоварени са! Блокове 50, 18 и 20 в Младост 1. Хората вече са с по два пуловера, така че — газ!' }],
          },
          {
            type: 'VISIT_ALL', stops: [BLOCK_50, BLOCK_18, BLOCK_20], radius: 16, by: ['car', 'van', 'truck'], within: 360,
            text: 'Остави по една печка на трите блока, в какъвто ред искаш — {time}',
          },
        ],
        completeText: 'Три блока на топло! Баба от блок 18 ти праща тиква. Каза, че я е пекла на твоята печка.',
        failText: 'Печките закъсняха. Блоковете вече играят хоро, за да се стоплят.',
      },
    },
    {
      kind: 'person',
      headline: 'Две бебета се родиха в „Майчин дом“ в нощта срещу Рождество',
      source: { name: 'stolica.bg', url: 'https://stolica.bg/zdrave/dve-bebeta-se-rodiha-v-noshtta-sreshtu-rozhdestvo-v-maychin-dom-v-sofiya' },
      needs: [DAD_HOME, MATERNITY],
      quest: {
        id: 'daily.2026-12-26.person',
        title: 'Тате закъснява',
        tagline: 'Закарай бащата до „Майчин дом“ и върни всички, без да събудиш бебето.',
        giver: 'krasi',
        reward: 800,
        // only once the baby is aboard
        fragile: { knocks: 2, speed: 4, from: 3 },
        steps: [
          {
            type: 'GO_TO_LOCATION', at: DAD_HOME, radius: 10, by: ['car', 'van'],
            text: 'Вземи Краси с кола от {place}',
            onStart: [
              { do: 'spawnNpc', tag: 'dad', npc: 'civilian', character: 'krasi', at: DAD_HOME },
              { do: 'message', from: 'krasi', text: 'Роди се! Аз съм баща! И колата ми не пали! Моля те, ела да ме вземеш, стоя пред блока по пантофи.' },
            ],
            onDone: [{ do: 'follow', tag: 'dad' }],
          },
          {
            type: 'DELIVER_VEHICLE', withNpc: 'dad', at: MATERNITY, radius: 14, within: 540,
            text: 'Изчакай Краси да се качи и го закарай до {place} — {time}',
            onDone: [
              // he runs in; who comes out is `family`
              { do: 'despawn', tag: 'dad' },
              { do: 'message', from: 'krasi', text: 'Тичам! Изчакай ни пред входа, веднага излизаме. Тримата!' },
            ],
          },
          {
            type: 'WAIT_AT', at: MATERNITY, radius: 18, seconds: 8, text: 'Изчакай семейството пред „Майчин дом“ — {time}',
            onDone: [
              { do: 'spawnNpc', tag: 'family', npc: 'civilian', character: 'krasi', count: 2, at: MATERNITY },
              { do: 'follow', tag: 'family' },
              { do: 'message', from: 'krasi', text: 'Шшшт, заспа. Карай все едно возиш яйца. Три удара и се буди!' },
            ],
          },
          {
            type: 'DELIVER_VEHICLE', withNpc: 'family', at: DAD_HOME, radius: 12,
            text: 'Изчакай ги да се качат и ги закарай до {place} — без удари, бебето спи',
            onDone: [{ do: 'dismiss', tag: 'family' }],
          },
        ],
        completeText: 'Вкъщи сме и още спи! Ако се чудиш как ще се казва — жена ми каза, че няма да е на теб. Но си помислихме.',
        failText: 'Бебето се събуди. Целият Дианабад разбра.',
      },
    },
    {
      kind: 'riddle',
      headline: '23-ма коледари от Симеоново пазят песните на квартала',
      source: { name: 'stolica.bg', url: 'https://stolica.bg/raion-vitosha/23-koledari-ot-simeonovo-pazyat-pesnite-na-kvartala-a-grupata-im-se-vodi-ot-zhena' },
      needs: [SIMEONOVO, BRIDGE, SCHOOL],
      quest: {
        id: 'daily.2026-12-26.riddle',
        title: 'Петата група',
        tagline: 'Един коледар се е изгубил в Симеоново. Без него няма песен.',
        giver: 'vasko_koledar',
        reward: 600,
        steps: [
          {
            type: 'TALK_TO_NPC', tag: 'caroller', dialog: 'daily.2026-12-26.riddle.ask',
            text: 'Намери коледаря Васко в центъра на Симеоново',
            onStart: [
              { do: 'spawnNpc', tag: 'caroller', npc: 'civilian', character: 'vasko_koledar', at: SIMEONOVO },
              { do: 'message', from: 'vasko_koledar', text: 'Спешно! Четири групи пеят, а петата съм аз. Сам. Ела в Симеоново, до центъра.' },
            ],
          },
          {
            type: 'GO_TO_LOCATION', at: BRIDGE, radius: 14, hidden: true, onFoot: true,
            text: 'Намери изгубения коледар Мони — пеша, без карта',
            clues: ['Близо 300 м на северозапад от центъра', 'Каза, че чува вода', 'Има автобусна спирка с името на това място'],
            onStart: [{ do: 'spawnNpc', tag: 'lost_caroller', npc: 'civilian', character: 'moni_koledar', at: BRIDGE }],
          },
          {
            type: 'TALK_TO_NPC', tag: 'lost_caroller', dialog: 'daily.2026-12-26.riddle.found', text: 'Говори с Мони',
            onDone: [{ do: 'follow', tag: 'lost_caroller' }],
          },
          {
            type: 'DELIVER_VEHICLE', withNpc: 'lost_caroller', at: SCHOOL, radius: 12, within: 300,
            text: 'Заведи Мони при другите до {place} — {time}',
            onStart: [{ do: 'spawnNpc', tag: 'carollers', npc: 'civilian', count: 4, at: near(SCHOOL, 5, 0, 'curb') }],
            onDone: [{ do: 'dismiss', tag: 'lost_caroller' }],
          },
        ],
        completeText: 'Събрахме се! Мони пак обърка втория куплет, но никой не забеляза. Ето ти и кравай.',
        failText: 'Групата тръгна без Мони. Някъде до реката някой пее съвсем сам.',
      },
      dialogs: [
        say('daily.2026-12-26.riddle.ask', 'vasko_koledar', [
          'Добре, че дойде! Мони тръгна за кравай и не се върна. А само той знае втория куплет.',
          'Телефонът му падна, но преди това каза, че стои до някаква вода. Намери го пеша, тук улиците са тесни.',
        ], 'Ще го намеря'),
        say('daily.2026-12-26.riddle.found', 'moni_koledar', [
          'Човек! Пея тук от половин час. Една патица ми ръкопляска. Къде са другите?',
        ], 'Хайде с мен'),
      ],
    },
    {
      kind: 'big',
      headline: 'Кучето Дюи проверява багажа на летище София',
      source: { name: 'stolica.bg', url: 'https://stolica.bg/trafik/zhp-i-letishta/kucheto-dyui-tarsi-narkotitsi-v-bagazha-i-pratkite-na-letishte-sofiya' },
      needs: [ARRIVALS, DEPARTURES, TERMINAL_1],
      quest: {
        id: 'daily.2026-12-26.big',
        title: 'Нос за милиони',
        tagline: 'Куфар с луканка, два терминала и собственик, който ще изпусне самолета.',
        giver: 'iva_bagazh',
        reward: 1200,
        steps: [
          {
            type: 'TALK_TO_NPC', tag: 'officer', dialog: 'daily.2026-12-26.big.ask', text: 'Намери Ива от багажното на Терминал 2',
            onStart: [
              { do: 'spawnNpc', tag: 'officer', npc: 'contact', character: 'iva_bagazh', at: ARRIVALS },
              { do: 'message', from: 'iva_bagazh', text: 'Кучето ни седна до един куфар и не мърда. Ела на Терминал 2, „Пристигащи“. По-бързо, преди да го е изяло.' },
            ],
          },
          {
            type: 'FIND_ITEM', tag: 'suitcase', at: ARRIVALS, radius: 18, text: 'Вземи куфара — някъде до изхода, следвай миризмата',
            onStart: [{ do: 'spawnPickup', tag: 'suitcase', pickup: 'lost_item', at: near(ARRIVALS, 11, 60, 'curb') }],
          },
          {
            type: 'TALK_TO_NPC', tag: 'taxi_man', dialog: 'daily.2026-12-26.big.taxi', within: 300,
            text: 'Генчо е объркал терминала. Питай таксиджията на Терминал 1 — {time}',
            onStart: [{ do: 'spawnNpc', tag: 'taxi_man', npc: 'cabbie', character: 'pesho_taxi', at: TERMINAL_1 }],
          },
          {
            type: 'FOLLOW', tag: 'gencho_taxi', at: DEPARTURES, radius: 90, pace: 0.8,
            text: 'Генчо е в жълтото такси! Следвай го с кола',
            onStart: [{ do: 'spawnVehicle', tag: 'gencho_taxi', vehicle: 'taxi', at: near(TERMINAL_1, 20, 90, 'road') }],
          },
          {
            type: 'TALK_TO_NPC', tag: 'gencho', dialog: 'daily.2026-12-26.big.give', within: 90,
            text: 'Дай куфара на Генчо, преди да е минал проверката — {time}',
            onStart: [{ do: 'spawnNpc', tag: 'gencho', npc: 'civilian', character: 'gencho', at: { ...DEPARTURES, snap: 'curb' } }],
          },
        ],
        completeText: 'Генчо излетя, луканката — също. Кучето гледа тъжно към небето. Ти си герой!',
        failText: 'Самолетът излетя без луканката. Кучето предложи да я пази. Отказахме.',
      },
      dialogs: [
        say('daily.2026-12-26.big.ask', 'iva_bagazh', [
          'Отворихме куфара. Вътре няма нищо забранено. Само четиринайсет килограма луканка.',
          'Собственикът се казва Генчо и лети след малко. Без куфара. Ще го настигнеш ли? Ако пратим кучето, куфарът ще пристигне празен.',
        ], 'Давай куфара'),
        say('daily.2026-12-26.big.taxi', 'pesho_taxi', [
          'Един с шапка? Търсеше Терминал 2 на Терминал 1! Току-що се качи при колегата, ей онова жълтото. Бягай!',
        ], 'След него!'),
        say('daily.2026-12-26.big.give', 'gencho', [
          'Луканката! Братовчедите в Мюнхен щяха да ме върнат обратно. Дръж, това е за теб. И една за из път.',
        ], 'Добър полет!'),
      ],
    },
  ],
};
