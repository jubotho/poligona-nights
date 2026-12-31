import type { Action } from './actions';
import type { SightKind } from './sights';
import type { StatUnit } from './stats';
import { WORLD_CONFIG } from './world';

/**
 * Achievements (docs/tasks/achievements.md): goals made of the player's stats (`s.stats`,
 * counted by `game/Tally.ts`: every key is one of `STAT_KEYS`), earned where the world is
 * stepped (`game/Achievements.ts`), kept in the save as `seen.achievement`. The ones
 * written here, and the ones made from the map for every neighbourhood, park and monument
 * (`FROM_MAP`, by `game/AchievementBook.ts`). A reward is `cash` and any `Action`s. The
 * names are proposals for the owner to strike out (docs/decisions.md).
 */

export type AchievementGroup = 'city' | 'road' | 'mischief' | 'frost' | 'air' | 'work' | 'together' | 'hoods' | 'parks' | 'monuments';

/** The page's tabs, in order. */
export const ACHIEVEMENT_GROUPS: { id: AchievementGroup; label: string }[] = [
  { id: 'city', label: 'ГРАДЪТ' },
  { id: 'road', label: 'ПЪТЯТ' },
  { id: 'mischief', label: 'ПАКОСТИ' },
  { id: 'air', label: 'НЕБЕТО' },
  { id: 'work', label: 'РАБОТА' },
  { id: 'together', label: 'ЗАЕДНО' },
  { id: 'hoods', label: 'КВАРТАЛИТЕ' },
  { id: 'parks', label: 'ПАРКОВЕТЕ' },
  { id: 'monuments', label: 'ПАМЕТНИЦИТЕ' },
  { id: 'frost', label: 'ЛЕД' },
];

/**
 * How many there are of what is to be found, as the world counts them: of a kind of
 * `seen` (`district`: every neighbourhood; a sight's kind: `g.sights`), or what one
 * neighbourhood holds.
 */
export type Total = { kind: string } | { streetsIn: string } | { sightsIn: string };

/**
 * What must be reached: a count (`n`), a best, or how many were come to (`seen`), up to a
 * number or a share of all there are; or that one thing come to (`id`). `unit`: how the
 * page shows how far the player is (the stats page's units; `times` when left out).
 * `allOf`: every other achievement of a tab, or of all the tabs (those that are `allOf`
 * themselves do not count).
 */
export type Goal = (
  | { n: string; at: number }
  | { best: string; at: number }
  | { seen: string; at: number }
  | { seen: string; id: string }
  | { n: string; share: number; of: Total }
  | { seen: string; share: number; of: Total }
  | { allOf: AchievementGroup | 'every' }
) & { unit?: StatUnit };

export interface AchievementDef {
  id: string;
  group: AchievementGroup;
  /** Its name (a title too, when its goal is `allOf`: `game/Titles.ts`). */
  name: string;
  /** What to do. */
  text: string;
  goal: Goal;
  /** Cash it pays. */
  cash?: number;
  /** Whatever else it gives (a car in the garage…). */
  reward?: Action[];
  /** What the page says it gives besides the cash. */
  prize?: string;
  /** Everyone hears of it, however little it pays (`TOLD_TO_ALL`). */
  told?: boolean;
}

/**
 * Which earned achievements every other player in the world hears of (a line in their
 * corner, `TEXT.achievements.told`): those that give something besides cash, those
 * paying at least `cash`, and those marked `told`. The small ones stay the player's own.
 */
export const TOLD_TO_ALL = { cash: 1500, reward: true };

/** Whether everyone hears of it (`TOLD_TO_ALL`). */
export function toldToAll(a: AchievementDef): boolean {
  return !!a.told || (TOLD_TO_ALL.reward && !!a.reward?.length) || (a.cash ?? 0) >= TOLD_TO_ALL.cash;
}

const km = (key: string, k: number): Goal => ({ n: key, at: k * 1000, unit: 'km' });
const times = (key: string, at: number): Goal => ({ n: key, at });
const seen = (kind: string, at: number): Goal => ({ seen: kind, at });
const all = (kind: string): Goal => ({ seen: kind, share: 1, of: { kind } });

/** A car an achievement gives: in the garage, where a new game starts. */
const car = (vehicle: string, color?: string): Action => ({ do: 'giveVehicle', vehicle, at: WORLD_CONFIG.playerStart, color, where: 'на Цариградско шосе, до Shell' });

/** Every other achievement of a tab: what it gives is its name, a title everyone hears of. */
const whole = (group: AchievementGroup, name: string): AchievementDef => ({
  id: `all.${group}`, group, name, text: `Спечели всички други постижения в ${ACHIEVEMENT_GROUPS.find((g) => g.id === group)!.label}`, goal: { allOf: group }, told: true,
});

export const ACHIEVEMENTS: AchievementDef[] = [
  // all there is, and all of each tab (the names are the owner's)
  { id: 'all.every', group: 'city', name: 'Играч', text: 'Спечели абсолютно всички постижения', goal: { allOf: 'every' }, told: true },
  whole('city', 'Господарят на града'),
  whole('road', 'Скука'),
  whole('mischief', 'Голямата беля'),
  whole('air', 'Капитан Облак'),
  whole('work', 'Зает съм'),
  whole('together', 'Дружки'),
  whole('hoods', 'Съсед на всички'),
  whole('parks', 'Хайде да излезем'),
  whole('monuments', 'Пазителят на историята'),
  whole('frost', 'Вечната зима'),

  // the city: neighbourhoods, streets, sights
  { id: 'city.hood2', group: 'city', name: 'Не съм само от блока', text: 'Влез в 2 квартала', goal: seen('district', 2), cash: 100 },
  { id: 'city.hood10', group: 'city', name: 'Кварталният турист', text: 'Влез в 10 квартала', goal: seen('district', 10), cash: 500 },
  { id: 'city.hood40', group: 'city', name: 'Градски скитник', text: 'Влез в 40 квартала', goal: seen('district', 40), cash: 2000 },
  {
    id: 'city.hoodAll', group: 'city', name: 'Цяла София е моя', text: 'Влез във всеки квартал на София', goal: all('district'), cash: 10000,
    reward: [car('huracan', '#d4af37')], prize: 'Златно Lamborghini',
  },
  { id: 'city.street25', group: 'city', name: 'Знам пряк път', text: 'Мини по 25 улици', goal: seen('street', 25), cash: 200 },
  { id: 'city.street200', group: 'city', name: 'Жив навигатор', text: 'Мини по 200 улици', goal: seen('street', 200), cash: 1500 },
  { id: 'city.street1000', group: 'city', name: 'Таксиджия без GPS', text: 'Мини по 1000 улици', goal: seen('street', 1000), cash: 8000 },
  { id: 'city.region3', group: 'city', name: 'Районен обиколник', text: 'Влез в 3 района на София', goal: seen('region', 3), cash: 300 },
  { id: 'city.regionAll', group: 'city', name: 'Кмет на всички райони', text: 'Влез във всеки район на София', goal: all('region'), cash: 5000 },
  { id: 'city.metro1', group: 'city', name: 'Слизам на следващата', text: 'Стигни до метростанция', goal: seen('metro', 1), cash: 100 },
  { id: 'city.metro10', group: 'city', name: 'Подземният', text: 'Стигни до 10 метростанции', goal: seen('metro', 10), cash: 1000 },
  { id: 'city.metroAll', group: 'city', name: 'Човекът-метро', text: 'Стигни до всяка метростанция', goal: all('metro'), cash: 6000 },
  { id: 'city.lake1', group: 'city', name: 'Хвърли камъче', text: 'Стигни до езеро', goal: seen('lake', 1), cash: 200 },
  { id: 'city.lakeAll', group: 'city', name: 'Езерният цар', text: 'Стигни до всяко езеро в София', goal: all('lake'), cash: 4000 },
  { id: 'city.river3', group: 'city', name: 'Речен капитан', text: 'Мини покрай 3 реки', goal: seen('river', 3), cash: 600 },
  { id: 'city.square10', group: 'city', name: 'Площадът е мой', text: 'Мини през 10 площада', goal: seen('square', 10), cash: 800 },
  { id: 'city.station1', group: 'city', name: 'На гарата', text: 'Стигни до жп гара', goal: seen('station', 1), cash: 300 },
  { id: 'city.park10', group: 'city', name: 'Паркова душа', text: 'Влез в 10 парка', goal: seen('park', 10), cash: 1000 },
  { id: 'city.monument25', group: 'city', name: 'Ходеща енциклопедия', text: 'Снимай 25 паметника', goal: seen('monument', 25), cash: 1500 },
  { id: 'city.peak1', group: 'city', name: 'На върха', text: 'Изкачи връх', goal: seen('peak', 1), cash: 500, told: true },
  { id: 'city.view1', group: 'city', name: 'С изглед към всичко', text: 'Стигни до площадка с изглед', goal: seen('viewpoint', 1), cash: 500, told: true },

  // the road
  { id: 'road.km1', group: 'road', name: 'Първи километър', text: 'Изкарай 1 км с кола', goal: km('drive', 1), cash: 100 },
  { id: 'road.km50', group: 'road', name: 'Свикнах с волана', text: 'Изкарай 50 км', goal: km('drive', 50), cash: 500 },
  { id: 'road.km500', group: 'road', name: 'Шофьор на годината', text: 'Изкарай 500 км', goal: km('drive', 500), cash: 3000 },
  { id: 'road.km5000', group: 'road', name: 'Пътят е моят дом', text: 'Изкарай 5000 км', goal: km('drive', 5000), cash: 15000 },
  { id: 'road.walk1', group: 'road', name: 'Пеша е по-здравословно', text: 'Извърви 1 км пеша', goal: km('walk', 1), cash: 100 },
  { id: 'road.walk42', group: 'road', name: 'Маратонец от квартала', text: 'Извърви цял маратон пеша', goal: { n: 'walk', at: 42195, unit: 'km' }, cash: 3000 },
  { id: 'road.speed100', group: 'road', name: 'Първите сто', text: 'Вдигни 100 км/ч', goal: { best: 'speed', at: 100, unit: 'kmh' }, cash: 200 },
  { id: 'road.speed200', group: 'road', name: 'Двеста и нагоре', text: 'Вдигни 200 км/ч', goal: { best: 'speed', at: 200, unit: 'kmh' }, cash: 1000 },
  { id: 'road.speed300', group: 'road', name: 'Звуковата бариера се притесни', text: 'Вдигни 300 км/ч', goal: { best: 'speed', at: 300, unit: 'kmh' }, cash: 5000 },
  { id: 'road.night20', group: 'road', name: 'Нощна птица', text: 'Изкарай 20 км нощем', goal: km('drive.night', 20), cash: 800 },
  { id: 'road.bike10', group: 'road', name: 'Две колела стигат', text: 'Изкарай 10 км с мотор', goal: km('drive.kind.bike', 10), cash: 600 },
  { id: 'road.lorry20', group: 'road', name: 'Тирджия', text: 'Изкарай 20 км с бус или камион', goal: km('drive.kind.lorry', 20), cash: 800 },
  {
    id: 'road.taxi20', group: 'road', name: 'Таксиметров шофьор', text: 'Изкарай 20 км с такси', goal: km('drive.of.cabbie', 20), cash: 1000,
    reward: [car('taxi')], prize: 'Такси',
  },

  // frost: snowballs and blasters (docs/tasks/frost.md): a person is frozen a moment, never hurt
  { id: 'frost.throw1', group: 'frost', name: 'Първата топка', text: 'Хвърли снежна топка', goal: times('frost.thrown', 1), cash: 50 },
  { id: 'frost.throw500', group: 'frost', name: 'Снежен човек', text: 'Хвърли 500 топки или ледени изстрела', goal: times('frost.thrown', 500), cash: 1000 },
  { id: 'frost.hit100', group: 'frost', name: 'Окото на снайпериста', text: 'Уцели 100 пъти', goal: times('frost.hit', 100), cash: 800 },
  { id: 'frost.froze1', group: 'frost', name: 'Морска фигура, замръзни!', text: 'Замрази минувач', goal: times('frost.froze', 1), cash: 100 },
  { id: 'frost.froze50', group: 'frost', name: 'Ледена галерия', text: 'Замрази 50 минувачи', goal: times('frost.froze', 50), cash: 1500 },
  { id: 'frost.cop1', group: 'frost', name: 'Студена глава', text: 'Замрази полицай', goal: times('frost.cops', 1), cash: 300 },
  {
    id: 'frost.cop100', group: 'frost', name: 'Ледникова епоха', text: 'Замрази 100 полицаи', goal: times('frost.cops', 100), cash: 5000,
    reward: [{ do: 'giveItem', id: 'iceberg' }], prize: 'Бластер „Айсберг“',
  },
  { id: 'frost.engine1', group: 'frost', name: 'Студен старт', text: 'Замрази мотора на кола с Айсберг', goal: times('frost.engines', 1), cash: 300 },
  { id: 'frost.engine25', group: 'frost', name: 'Зимна гума? Не, благодаря', text: 'Замрази 25 мотора', goal: times('frost.engines', 25), cash: 2000 },
  { id: 'frost.tag1', group: 'frost', name: 'Гоненица!', text: 'Изиграй гоненица на замръзване', goal: times('tag.played', 1), cash: 200 },
  { id: 'frost.tag10', group: 'frost', name: 'Шампион по гоненица', text: 'Спечели 10 гоненици', goal: times('tag.won', 10), cash: 3000 },
  { id: 'frost.freed10', group: 'frost', name: 'Размразителят', text: 'Освободи 10 замръзнали съотборници', goal: times('tag.freed', 10), cash: 1200 },
  { id: 'frost.frozen1', group: 'frost', name: 'Бррррр', text: 'Замръзни', goal: times('frost.frozen', 1), cash: 50 },
  { id: 'frost.frozen25', group: 'frost', name: 'Хладилникът', text: 'Замръзни 25 пъти', goal: times('frost.frozen', 25), cash: 600, told: true },
  { id: 'frost.players10', group: 'frost', name: 'Снежна битка', text: 'Замрази 10 пъти други играчи', goal: times('frost.players', 10), cash: 1000 },

  // mischief with machines (never with a person)
  { id: 'mis.take1', group: 'mischief', name: 'Взех я на заем', text: 'Вземи си чужда кола', goal: times('taken', 1), cash: 100 },
  { id: 'mis.take25', group: 'mischief', name: 'Колекционер на ключове', text: 'Вземи 25 чужди коли', goal: times('taken', 25), cash: 1000 },
  { id: 'mis.take200', group: 'mischief', name: 'Автокъщата съм аз', text: 'Вземи 200 чужди коли', goal: times('taken', 200), cash: 6000 },
  { id: 'mis.blow1', group: 'mischief', name: 'Бум!', text: 'Взриви кола', goal: times('blown', 1), cash: 200 },
  { id: 'mis.blow50', group: 'mischief', name: 'Пиротехник', text: 'Взриви 50 коли', goal: times('blown', 50), cash: 2000 },
  { id: 'mis.blow500', group: 'mischief', name: 'Скрап майстор', text: 'Взриви 500 коли', goal: times('blown', 500), cash: 10000 },
  { id: 'mis.star1', group: 'mischief', name: 'Обърнаха ми внимание', text: 'Вдигни 1 звезда', goal: { best: 'stars', at: 1, unit: 'stars' }, cash: 100 },
  { id: 'mis.star5', group: 'mischief', name: 'Цялото управление след мен', text: 'Вдигни 5 звезди', goal: { best: 'stars', at: 5, unit: 'stars' }, cash: 3000 },
  { id: 'mis.escape1', group: 'mischief', name: 'Изпарих се', text: 'Измъкни се от полицията', goal: times('escapes', 1), cash: 300 },
  { id: 'mis.escape3', group: 'mischief', name: 'Неуловимият', text: 'Измъкни се от 3 звезди', goal: { best: 'escape', at: 3, unit: 'stars' }, cash: 1500 },
  { id: 'mis.escape5', group: 'mischief', name: 'Призракът на Цариградско', text: 'Измъкни се от 5 звезди', goal: { best: 'escape', at: 5, unit: 'stars' }, cash: 8000 },
  { id: 'mis.wheelie1', group: 'mischief', name: 'На задна', text: 'Направи задна гума с мотор', goal: times('wheelies', 1), cash: 200 },
  { id: 'mis.wheelie5', group: 'mischief', name: 'Цирк на две колела', text: 'Карай 5 секунди на задна гума', goal: { best: 'wheelieTime', at: 5, unit: 's' }, cash: 1500 },
  {
    id: 'mis.cop100', group: 'mischief', name: 'Служебна кола', text: 'Изкарай 100 км с полицейска кола', goal: km('drive.of.cop', 100), cash: 3000,
    reward: [car('police')], prize: 'Полицейска кола',
  },
  { id: 'mis.fire10', group: 'mischief', name: 'Пожарникар по душа', text: 'Изкарай 10 км с пожарна', goal: km('drive.of.firefighter', 10), cash: 2000 },
  { id: 'mis.hospital10', group: 'mischief', name: 'Редовен пациент', text: 'Попадни 10 пъти в болница', goal: times('hospital', 10), cash: 500, told: true },
  { id: 'mis.arrest10', group: 'mischief', name: 'Познават ме по име', text: 'Попадни 10 пъти в участъка', goal: times('arrested', 10), cash: 500, told: true },

  // the air
  { id: 'air.takeoff', group: 'air', name: 'Отлепих!', text: 'Излети със самолет', goal: times('takeoffs', 1), cash: 500 },
  { id: 'air.land', group: 'air', name: 'Меко кацане', text: 'Кацни меко', goal: times('landings', 1), cash: 1000 },
  { id: 'air.land25', group: 'air', name: 'Пилот на авиокомпания', text: 'Кацни меко 25 пъти', goal: times('landings', 25), cash: 6000 },
  { id: 'air.fly100', group: 'air', name: 'Прелетях София', text: 'Прелети 100 км', goal: km('fly', 100), cash: 3000 },
  { id: 'air.high1000', group: 'air', name: 'Над облаците', text: 'Издигни се на 1000 м', goal: { best: 'height', at: 1000, unit: 'm' }, cash: 1500 },
  { id: 'air.ceiling', group: 'air', name: 'Таванът на небето', text: 'Издигни се на 2900 м', goal: { best: 'height', at: 2900, unit: 'm' }, cash: 5000 },
  { id: 'air.time30', group: 'air', name: 'Живея във въздуха', text: 'Прекарай 30 минути във въздуха', goal: { n: 'air', at: 1800, unit: 'min' }, cash: 4000 },

  // together: with the other players in the city (cars may bump cars; nobody is hurt)
  { id: 'two.meet1', group: 'together', name: 'Не съм сам в града', text: 'Срещни друг играч', goal: seen('player', 1), cash: 200 },
  { id: 'two.meet5', group: 'together', name: 'Компанията се събра', text: 'Срещни 5 различни играчи', goal: seen('player', 5), cash: 1000 },
  { id: 'two.meet20', group: 'together', name: 'Всички ме познават', text: 'Срещни 20 различни играчи', goal: seen('player', 20), cash: 4000 },
  { id: 'two.carry1', group: 'together', name: 'Качвай се!', text: 'Повози друг играч 1 км', goal: km('carry', 1), cash: 300 },
  { id: 'two.carry25', group: 'together', name: 'Личен шофьор', text: 'Повози други играчи 25 км', goal: km('carry', 25), cash: 2000 },
  { id: 'two.aboard3', group: 'together', name: 'Автобусът на квартала', text: 'Повози трима играчи наведнъж', goal: { best: 'aboard', at: 3 }, cash: 1500 },
  { id: 'road.ride5', group: 'together', name: 'Само се возя', text: 'Повози се 5 км в колата на друг играч', goal: km('ride', 5), cash: 300 },
  { id: 'two.ride25', group: 'together', name: 'Вечният пътник', text: 'Повози се 25 км в колите на други играчи', goal: km('ride', 25), cash: 1500 },
  { id: 'two.bump1', group: 'together', name: 'Целувка с броня', text: 'Блъсни колата на друг играч', goal: times('bump', 1), cash: 200 },
  { id: 'two.bump25', group: 'together', name: 'Автомобилно сумо', text: 'Блъсни колите на други играчи 25 пъти', goal: times('bump', 25), cash: 2000 },
  {
    id: 'two.fly10', group: 'together', name: 'Авиокомпания за приятели', text: 'Прелети 10 км с друг играч на борда', goal: km('carry.kind.plane', 10), cash: 4000,
  },

  // work and time
  { id: 'work.job1', group: 'work', name: 'Ще помогна', text: 'Свърши работа на някого', goal: times('jobs', 1), cash: 100 },
  { id: 'work.job25', group: 'work', name: 'Човек за всичко', text: 'Свърши 25 работи', goal: times('jobs', 25), cash: 2000 },
  { id: 'work.job100', group: 'work', name: 'Кварталният герой', text: 'Свърши 100 работи', goal: times('jobs', 100), cash: 8000 },
  { id: 'work.mission1', group: 'work', name: 'Анди е доволен', text: 'Изпълни мисия', goal: times('missions', 1), cash: 500 },
  { id: 'work.time60', group: 'work', name: 'Само още малко', text: 'Играй 1 час', goal: { n: 'time', at: 3600, unit: 'min' }, cash: 500 },
  { id: 'work.time600', group: 'work', name: 'Живея в Полигона', text: 'Играй 10 часа', goal: { n: 'time', at: 36000, unit: 'min' }, cash: 5000 },
  { id: 'work.cash10k', group: 'work', name: 'Първите десет хиляди', text: 'Изкарай $10 000', goal: { n: 'cash', at: 10000, unit: 'cash' }, cash: 1000 },
];

/**
 * The achievements made from the map: three for every neighbourhood (been there, half its
 * named streets, nearly all of them), one for every park and every monument. Their words,
 * from the place's name (`short`: a neighbourhood's without `ж.к.`), and what they pay.
 */
export const FROM_MAP = {
  hood: [
    { id: 'in', name: (short: string): string => `Гост в ${short}`, text: (name: string): string => `Влез в ${name}`, cash: 100 },
    { id: 'half', streets: 0.5, name: (short: string): string => `Свой човек в ${short}`, text: (short: string): string => `Мини по половината улици на ${short}`, cash: 500 },
    { id: 'most', streets: 0.8, name: (short: string): string => `Кметът на ${short}`, text: (short: string): string => `Мини по 8 от 10 улици на ${short}`, cash: 1500 },
  ],
  /** One for every sight of a kind: the tab it is on, its words, what it pays. */
  sights: {
    park: { group: 'parks', name: (name: string): string => `Разходка в ${name}`, text: (name: string): string => `Влез в ${name}`, cash: 150 },
    monument: { group: 'monuments', name: (name: string): string => `Пред „${name}“`, text: (): string => 'Снимай паметника', cash: 100 },
  } as Partial<Record<SightKind, { group: AchievementGroup; name: (name: string) => string; text: (name: string) => string; cash: number }>>,
};
