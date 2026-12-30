import banks from './voiceBanks.json';
import { DISTRICTS } from './districts';

/**
 * THE POLICE RADIO: what a hunted player hears at the wheel, and whose voice says it. A call
 * is one transmission, put together from clauses, each a recording of its own: `{car}`,
 * `{colour}` and `{place}` are filled in with what the police know of the player,
 * `{me}` with the officer's number and `{unit}` with the dispatcher answering it. When each is said:
 * `game/PoliceRadio.ts`; how the set sounds: `core/radioVoice.ts`.
 *
 * The words carry their stress (U+0301 after the vowel), for the voice that reads them
 * (`npm run build-voices`); the player reads them without (`plain`). Never a weapon, never a threat to a person.
 */
export type Speaker = 'dispatch' | 'unit14' | 'unit12';
/** The one at the desk; the rest are officers in their cars. */
export const DISPATCHER = 'dispatch' satisfies Speaker;
export const OFFICERS = ['unit14', 'unit12'] as const satisfies readonly Speaker[];

export type CallId =
  | 'start' | 'seen' | 'answer' | 'chase' | 'fast' | 'slow' | 'where' | 'more2' | 'more3' | 'more4' | 'more5'
  | 'rammed' | 'lost' | 'lookFor' | 'search' | 'found' | 'swapped' | 'arresting' | 'arrested' | 'escaped';

export interface CallDef {
  who: 'dispatch' | 'officer';
  /** How poor the reception is, 0..1: how often the voice goes under. */
  weak: number;
  /** Over what is waiting to be said: the higher first. */
  weight: number;
  /** Not worth saying after so many seconds. */
  fresh: number;
  says: string[][];
}

export const CALLS: Record<CallId, CallDef> = {
  start: {
    who: 'dispatch', weak: 0.1, weight: 9, fresh: 8,
    says: [
      ['До вси́чки коли́.', '{car}', '{colour}', '{place}', 'Тъ́рси се за прове́рка.'],
      ['Внима́ние, до вси́чки еки́пи.', '{car}', '{colour}', 'Спре́те го за прове́рка.', '{place}'],
      ['И́маме сигна́л.', '{car}', '{colour}', '{place}', 'Най-бли́зкият еки́п да се оба́ди.'],
    ],
  },
  seen: {
    who: 'officer', weak: 0.4, weight: 7, fresh: 6,
    says: [
      ['{me}', 'Ви́ждам го. Зад не́го съм.'],
      ['{me}', 'Зад не́го съм. Пу́скам сире́ната.'],
      ['{me}', 'Ви́ждам го отпре́д. Тръ́гвам след не́го.'],
    ],
  },
  answer: {
    who: 'dispatch', weak: 0.1, weight: 5, fresh: 5,
    says: [['{unit}', 'Не го́ изпу́скай.'], ['{unit}', 'Стой зад не́го.'], ['{unit}'], ['{unit}', 'Ка́рай внима́телно.']],
  },
  chase: {
    who: 'officer', weak: 0.45, weight: 1, fresh: 3,
    says: [
      ['{me}', 'О́ще съм зад не́го. Не спи́ра.'],
      ['Не намаля́ва.', 'Продължа́вам след не́го.'],
      ['{me}', 'Държа́ го под о́ко.'],
      ['Той ня́ма да спре сам.', 'Тря́бва да го затво́рим отпре́д.'],
      ['{me}', 'Да́вам му знак да спре. Не ме́ слу́ша.'],
    ],
  },
  fast: {
    who: 'officer', weak: 0.6, weight: 2, fresh: 3,
    says: [
      ['Лети́ като луд!', 'Едва́ го насти́гам.'],
      ['{me}', 'Ка́ра мно́го бъ́рзо. Пазе́те кръсто́вищата.'],
      ['То́зи мо́же да ка́ра!', 'Не го́ изпу́скам.'],
    ],
  },
  slow: {
    who: 'officer', weak: 0.4, weight: 2, fresh: 2,
    says: [['{me}', 'Намаля́ва. Май ще спре.'], ['Спи́ра.', 'Приближа́вам се отза́д.']],
  },
  where: {
    who: 'dispatch', weak: 0.1, weight: 3, fresh: 6,
    says: [['Следи́м го.', '{place}'], ['Внима́ние, еки́пи.', '{place}'], ['Но́ва пози́ция.', '{place}']],
  },
  more2: {
    who: 'dispatch', weak: 0.1, weight: 6, fresh: 10,
    says: [['Пра́щам о́ще една́ кола́.', 'Дръ́жте връ́зка.'], ['Вто́ри еки́п тръ́гва към вас.']],
  },
  more3: {
    who: 'dispatch', weak: 0.1, weight: 6, fresh: 10,
    says: [['Тръ́гва и тре́ти еки́п.', 'Затворе́те му пъ́тя.'], ['О́ще еди́н еки́п тръ́гва.', 'Дръ́жте го в райо́на.']],
  },
  more4: {
    who: 'dispatch', weak: 0.15, weight: 6, fresh: 10,
    says: [['Тръ́гва и четвъ́рти еки́п.', 'Затворе́те вси́чки и́зходи.'], ['О́ще еди́н еки́п тръ́гва.', 'Затворе́те вси́чки и́зходи.']],
  },
  more5: {
    who: 'dispatch', weak: 0.2, weight: 6, fresh: 10,
    says: [['До вси́чки свобо́дни еки́пи.', 'Вси́чки след не́го!'], ['Това́ е на́й-тъ́рсената кола́ в Со́фия.', 'Вси́чки след не́го!']],
  },
  rammed: {
    who: 'officer', weak: 0.7, weight: 8, fresh: 3,
    says: [
      ['Уда́ри ме!', 'Продължа́вам след не́го!'],
      ['Блъ́сна ме!', 'Кола́та о́ще върви́.'],
      ['{me}', 'Уда́ри ни. Добре́ сме, продължа́ваме.'],
      ['Хей! Та́зи кола́ бе́ше но́ва!'],
    ],
  },
  lost: {
    who: 'officer', weak: 0.9, weight: 7, fresh: 5,
    says: [
      ['Изгу́бих го.', 'Ня́кой ви́жда ли го?'],
      ['{me}', 'Ня́ма го. Изпу́снах го.'],
      ['Къде́ изче́зна?', 'Не го́ ви́ждам.'],
    ],
  },
  lookFor: {
    who: 'dispatch', weak: 0.15, weight: 4, fresh: 8,
    says: [['Търсе́те го.', '{car}', '{colour}', '{place}'], ['До вси́чки коли́.', 'Огле́ждайте па́ркингите.', '{place}']],
  },
  search: {
    who: 'officer', weak: 0.5, weight: 1, fresh: 3,
    says: [
      ['{me}', 'Проверя́вам между́ бло́ковете.'],
      ['Тук го ня́ма.', 'Продължа́вам да тъ́рся.'],
      ['{me}', 'Мина́вам о́ще веднъ́ж по у́лицата.'],
      ['Пи́тах една́ ба́ба.', 'И тя не го́ е видя́ла.'],
    ],
  },
  found: {
    who: 'officer', weak: 0.45, weight: 7, fresh: 5,
    says: [['Е́то го!', 'Пак съм зад не́го.'], ['{me}', 'Наме́рих го. Тръ́гвам след не́го.'], ['Видя́х го!', 'Наса́м, вси́чки!']],
  },
  swapped: {
    who: 'dispatch', weak: 0.1, weight: 8, fresh: 10,
    says: [['Внима́ние, смени́ кола́та.', '{car}', '{colour}'], ['Но́во описа́ние.', '{car}', '{colour}', '{place}']],
  },
  arresting: {
    who: 'officer', weak: 0.3, weight: 8, fresh: 2,
    says: [['Спря.', 'Оти́вам при не́го.'], ['{me}', 'Затвори́хме го. Сли́зам.']],
  },
  arrested: {
    who: 'officer', weak: 0.2, weight: 10, fresh: 4,
    says: [['Гото́во, хвана́хме го.', 'Край на го́нката.'], ['{me}', 'Задъ́ржан е. Вси́чки са добре́.']],
  },
  escaped: {
    who: 'dispatch', weak: 0.1, weight: 10, fresh: 6,
    says: [
      ['Прекрате́те тъ́рсенето.', 'Изгу́бихме го.'],
      ['До вси́чки коли́.', 'Връ́щайте се по места́та си.', 'То́зи път ни избя́га.'],
      ['Край на тъ́рсенето.', 'Кой ще пи́ше докла́да?'],
    ],
  },
};

/** The officers' numbers, as they give them, and as the dispatcher answers them. */
export const CALL_SIGNS: Record<(typeof OFFICERS)[number], { me: string; unit: string }> = {
  unit14: { me: 'Тук четирина́йсет.', unit: 'Прие́то, четирина́йсет.' },
  unit12: { me: 'Тук двана́йсет.', unit: 'Прие́то, двана́йсет.' },
};

/** A car's colour, as the police say it (`core/colourName.ts` tells which one a paint is). */
export const COLOUR_WORDS = {
  white: 'бял', silver: 'сребри́ст', grey: 'сив', black: 'че́рен', red: 'черве́н', darkred: 'тъ́мночерве́н', orange: 'ора́нжев', yellow: 'жълт',
  green: 'зеле́н', lightblue: 'светлоси́н', blue: 'син', darkblue: 'тъмноси́н', purple: 'лила́в', pink: 'ро́зов', brown: 'кафя́в', beige: 'бе́жов',
} as const;
export type ColourName = keyof typeof COLOUR_WORDS;
export const colourClause = (c: ColourName): string => `Цвят ${COLOUR_WORDS[c]}.`;

/** A vehicle, as the police describe it over the radio, by its id. Every one with a colour of its own has a line here (`tests/policeRadio.test.ts`). */
export const VEHICLE_WORDS: Record<string, string> = {
  taxi: 'Та́кси.', sedan: 'Стар седа́н.', coupe: 'Спо́ртно купе́.', xtrail: 'Лек автомоби́л Ниса́н Екстре́йл.', van: 'Бус за доста́вки.',
  police: 'На́ша патру́лна кола́.', gangcar: 'Кола́ с тъ́мни стъкла́.',
  // the story's prototype has no name the police would know: told in words recorded already
  cyberdrag: 'Кола́ с тъ́мни стъкла́.',
  octavia: 'Лек автомоби́л Шко́да Окта́вия.', corolla: 'Лек автомоби́л Тойо́та Коро́ла.', golf: 'Лек автомоби́л Фолксва́ген Голф.',
  cclass: 'Лек автомоби́л Мерце́дес, Це кла́са.', bmw3: 'Лек автомоби́л Бе Ем Ве, тро́йка.', passat: 'Комби́ Фолксва́ген Паса́т.',
  eclass: 'Лек автомоби́л Мерце́дес, Е кла́са.', weddingcar: 'Лек автомоби́л Мерце́дес, Е кла́са.', a4: 'Лек автомоби́л А́уди А че́тири.', yaris: 'Лек автомоби́л Тойо́та Я́рис.', learner: 'Лек автомоби́л Тойо́та Я́рис.',
  clio: 'Лек автомоби́л Рено́ Кли́о.', tucson: 'Джип Хюнда́й Ту́сон.', bmw5: 'Лек автомоби́л Бе Ем Ве, пети́ца.', m5: 'Лек автомоби́л Бе Ем Ве, Ем пет.',
  sportage: 'Джип Ки́а Спо́ртидж.', qashqai: 'Джип Ниса́н Кашка́й.', duster: 'Лек автомоби́л Да́чия Дъ́стър.', m4: 'Спо́ртна кола́ Бе Ем Ве, Ем че́тири.',
  mustang: 'Спо́ртна кола́ Форд Му́станг.', rs6: 'Комби́ А́уди Ер Ес шест.', gtr: 'Спо́ртна кола́ Ниса́н Джи Ти Ар.', amggt: 'Спо́ртна кола́ Мерце́дес.',
  p911: 'Спо́ртна кола́ По́рше.', huracan: 'Спо́ртна кола́ Ламборги́ни.', s15drift: 'Ниса́н Си́лвия, направе́на за дрифт.',
  sprinter: 'Бус Мерце́дес Спри́нтер.', transit: 'Бус Форд Тра́нзит.', crafter: 'Бус Фолксва́ген Кра́фтър.', daily: 'Бус Иве́ко.', transporter: 'Бус Фолксва́ген Транспо́ртер.',
  atego: 'Камио́н Мерце́дес.', tgl: 'Камио́н Ман.', firetruck: 'Пожа́рна кола́. Да, пожа́рна.', actros: 'Влека́ч Мерце́дес.', volvofh: 'Влека́ч Во́лво.',
  // cut from the Sprinter's recording, at the pause before its last word
  conecto: 'Бус Мерце́дес.', dustcart: 'Камио́н Ман.', towtruck: 'Камио́н Ман.', ambulance: 'Бус Мерце́дес.', icecream: 'Бус Мерце́дес.',
  r1: 'Мотоцикле́т Яма́ха.', fireblade: 'Мотоцикле́т Хо́нда.', zx10r: 'Мотоцикле́т Каваза́ки.', panigale: 'Мотоцикле́т Дука́ти.', s1000rr: 'Мотоцикле́т Бе Ем Ве.',
  gsxr: 'Мотоцикле́т Сузу́ки.', mt09: 'Мотоцикле́т Яма́ха.', z900: 'Мотоцикле́т Каваза́ки.', gs: 'Мотоцикле́т Бе Ем Ве.', pcx: 'Ску́тер Хо́нда.', xmax: 'Ску́тер Яма́ха.',
  c172: 'Ма́лък самоле́т.', extra330: 'Ма́лък самоле́т.', pc12: 'Самоле́т.', a320: 'Пъ́тнически самоле́т.', b738: 'Пъ́тнически самоле́т.', b744: 'Огро́мен пъ́тнически самоле́т.',
  dodgem: 'Блъ́скаща се коли́чка. Не се шегу́вам.',
};

/** Neighbourhoods as they are said, by their name without a number (`Младост 1` is said as `Младост`). */
const PLACE_WORDS: Record<string, string> = {
  'Банишора': 'Бани́шора', 'Модерно предградие': 'Моде́рно предгра́дие', 'Хиподрума': 'Хиподру́ма', 'Белите брези': 'Бе́лите брези́', 'Борово': 'Бо́рово',
  'Красно село': 'Кра́сно село́', 'Гоце Делчев': 'Го́це Де́лчев', 'Стрелбище': 'Стре́лбище', 'Иван Вазов': 'Ива́н Ва́зов', 'Крива река': 'Крива́ река́', 'Лагера': 'Ла́гера',
  'Люлин': 'Лю́лин', 'Толева махала': 'То́лева махала́', 'Гевгелийски': 'Гевгели́йски', 'Западен парк': 'За́паден парк', 'Красна поляна': 'Кра́сна поля́на', 'Илинден': 'И́линден',
  'Бъкстон': 'Бъ́кстон', 'Разсадник Коньовица': 'Коньо́вица', 'Обеля': 'Обе́ля', 'Връбница': 'Връ́бница', 'Надежда': 'Наде́жда', 'Лев Толстой': 'Лев Толсто́й', 'Света Троица': 'Света́ Тро́ица',
  'Фондови жилища': 'Фо́ндови жи́лища', 'Сердика': 'Се́рдика', 'Зона Б': 'Зо́на Бе', 'Подуяне': 'Подуя́не', 'Яворов': 'Я́воров', 'Хладилника': 'Хлади́лника', 'Кръстова вада': 'Кръ́стова ва́да',
  'Гара Пионер': 'Га́ра Пионе́р', 'Дианабад': 'Дианаба́д', 'Изгрев': 'И́згрев', 'Изток': 'И́зток', 'Промишлена зона Хладилника': 'Хлади́лника', 'Гърдова глава': 'Гъ́рдова глава́',
  'Панорама Бояна': 'Боя́на', 'Градина': 'Гради́на', 'Витоша': 'Ви́тоша', 'Средец': 'Сре́дец', 'Славия': 'Сла́вия', 'Речен парк': 'Ре́чен парк', 'Света Магдалена': 'Света́ Магдале́на',
  'Група-Зоопарк': 'Зоопа́рка', 'Лозенец': 'Лозене́ц', 'Младост': 'Мла́дост', 'Дървеница': 'Дървени́ца', 'Студентски град': 'Студе́нтски град', 'Манастирски ливади': 'Манасти́рски лива́ди',
  'Захарна фабрика': 'За́харна фа́брика', 'Южен парк': 'Ю́жен парк', 'Триъгълника-Надежда': 'Триъ́гълника', 'Център': 'Це́нтър', 'Карпузица': 'Карпу́зица', 'Свобода': 'Свобода́',
  'Факултета': 'Факулте́та', 'Малинова долина': 'Мали́нова доли́на', 'Илиянци': 'Илия́нци', 'Промишлена зона Илиянци': 'Илия́нци', 'БАН IV км.': 'Четвъ́рти километъ́р', 'Требич': 'Тре́бич',
  'Бенковски': 'Бенко́вски', 'Военна рампа': 'Вое́нна ра́мпа', 'Орландовци': 'Орла́ндовци', 'Хаджи Димитър': 'Хаджи́ Дими́тър', 'Васил Левски': 'Васи́л Ле́вски', 'Гео Милев': 'Ге́о Ми́лев',
  'Враждебна': 'Вражде́бна', 'Левски зона В': 'Ле́вски', 'Левски зона Г': 'Ле́вски', 'Сухата река': 'Су́хата река́', 'Американски колеж': 'Америка́нския коле́ж', 'Канала': 'Кана́ла', 'Слатина': 'Сла́тина',
  'Христо Ботев': 'Хри́сто Бо́тев', 'Христо Смирненски': 'Хри́сто Сми́рненски', '7-ми 11-ти километър': 'Се́дми километъ́р', 'Абдовица': 'Абдо́вица', 'Полигона': 'Полиго́на', 'Димитър Миленков': 'Дими́тър Ми́ленков',
  'Дружба': 'Дру́жба', 'Къро': 'Къ́ро', 'Искър': 'И́скър', 'Горубляне': 'Горубля́не', 'Експериментален': 'Експеримента́лен', 'Бояна': 'Боя́на', 'Килиите': 'Кили́ите', 'Киноцентъра ІІІ част': 'Киноце́нтъра',
  'Княжево': 'Княже́во', 'Мала кория': 'Ма́ла кори́я', 'Национален киноцентър': 'Киноце́нтъра', 'Резиденция Бояна': 'Боя́на', 'Симеоново': 'Симео́ново', 'Воденицата': 'Водени́цата', 'Горна баня': 'Го́рна ба́ня',
  'Подлозище': 'Подло́зище', 'Фохар': 'Фоха́р', 'Овча купел': 'О́вча купе́л', 'Равнище': 'Равни́ще', 'Суходол': 'Суходо́л', 'Република': 'Репу́блика', 'Трънска махала': 'Тръ́нска махала́', 'Филиповци': 'Фили́повци',
  'Батареята': 'Батаре́ята', 'Нова махала - кв. Враждебна': 'Вражде́бна', 'Черно конче': 'Че́рно ко́нче', 'Япаджа': 'Япаджа́', 'Синева': 'Синева́', 'София парк': 'Со́фия парк', 'Драгалевци': 'Драга́левци',
};
/** Where the police say a neighbourhood is ('' : not one they have a word for), from its short name on the map. */
export function placeClause(short: string): string {
  const said = PLACE_WORDS[short] ?? PLACE_WORDS[short.replace(/\s*-?\s*(\d.*|- .*|център|Б|Б-.*)$/, '').trim()] ?? (short.startsWith('Зона Б') ? PLACE_WORDS['Зона Б'] : undefined);
  return said ? `Райо́н ${said}.` : '';
}

/** What the player reads: the words without their stress marks. */
export const plain = (text: string): string => text.replace(/\u0301/g, '');

/** The recorded clauses of each voice, by their plain words: [file, seconds] (`npm run build-voices`). */
export const VOICES = banks as unknown as Record<Speaker, Record<string, [string, number]>>;

/** Every clause there is to record, with its stress marks: what `npm run build-voices` asks for. */
export function clausesToRecord(shorts: readonly string[]): Record<Speaker, string[]> {
  const of = (who: CallDef['who']): string[] => Object.values(CALLS).flatMap((c) => (c.who === who ? c.says.flat().filter((p) => !p.startsWith('{')) : []));
  const uniq = (list: string[]): string[] => [...new Set(list)].filter((t) => t !== '');
  const officer = of('officer');
  return {
    dispatch: uniq([
      ...of('dispatch'), ...Object.values(CALL_SIGNS).map((c) => c.unit), ...Object.values(VEHICLE_WORDS),
      ...(Object.keys(COLOUR_WORDS) as ColourName[]).map(colourClause), ...shorts.map(placeClause),
    ]),
    unit14: uniq([CALL_SIGNS.unit14.me, ...officer]),
    unit12: uniq([CALL_SIGNS.unit12.me, ...officer]),
  };
}
/** How many neighbourhoods the map names (a test holds that each has its word). */
export const MAPPED_PLACES = DISTRICTS.length;

export const POLICE_RADIO = {
  /** How loud a transmission is, and what is left of the music under it. */
  level: 0.62,
  music: 0.22,
  /** What is left of the music through a chase while nobody speaks. */
  chased: 0.6,
  /** Seconds of quiet between two transmissions, and between two that only keep the chase alive. */
  gap: [0.7, 1.5] as [number, number],
  chatter: [9, 17] as [number, number],
  /** Out of sight this long, an officer says so. */
  lostAfter: 2.5,
  /** A knock this hard (`Camera.jolt`, 0..1) with a police car touching, or this near to it (m), is the player ramming it, or it them. */
  knock: { jolt: 0.12, near: 0.5 },
  /** Seconds before the same thing is remarked on again. */
  again: { rammed: 7, slow: 14, where: 14, arresting: 10 } as Partial<Record<CallId, number>>,
  /** Seconds after the chase in which its last word is still said. */
  lastWord: 9,
  /** Over this speed the officer remarks on it, under the other the car is about to stop (km/h). */
  fast: 75,
  slow: 10,
  /** What is heard behind an officer, and how loud: their siren and their engine (`CLIP_SOUNDS`, `ENGINE_SOUNDS`, which of its loops). */
  behind: { siren: { id: 'siren-yelp', level: 0.05 }, engine: { id: 'crownvic', level: 0.035 }, loop: 3 },
};
