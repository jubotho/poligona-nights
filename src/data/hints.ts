import { PLAYING } from './doing';
import type { Has, Shown } from './doing';

/**
 * HINTS — how a player learns what the game can do, a computer's player most of all (a
 * phone's buttons say what they do; a keyboard says nothing):
 * - `KEY_HINTS`: the list of keys for what the player is doing now, low on the left of a
 *   computer's screen: the twin of the phone's buttons (`TOUCH_BUTTONS`), picked by the same
 *   words (`doing.ts`);
 * - `TIPS`: a line at a time, both on a computer and a phone. A `how` says how something is
 *   done, in the moment it can be done, a few times, until the player has done it. A `fact`
 *   is a "did you know" of what else there is to do: told now and then while nothing else
 *   goes on, round and round, and on the title and pause screens.
 * `game/Hints.ts` picks what is shown, `render/hud/HintsHud.ts` draws it. A new key or tip
 * is one entry here.
 */

/** A row of the list of keys. */
export interface KeyHintDef extends Shown {
  id: string;
  /** The keys, as printed on them. */
  keys: string[];
  /** What they do; '' with `context`. */
  text: string;
  /** It reads what the interact key would do here (the [F] prompt's own words). */
  context?: boolean;
  /** In the short list too (`HINT_LEVELS`): the way in and out, and what only this vehicle does. */
  main?: boolean;
  /** Filled, to be found at a glance. */
  glow?: boolean;
}

/** In the order they are listed, top to bottom. */
export const KEY_HINTS: KeyHintDef[] = [
  // ---- on foot
  { id: 'act', keys: ['F'], text: '', context: true, modes: ['foot'], needs: ['prompt'], unless: ['aloft'], main: true, glow: true },
  { id: 'warm', keys: ['G'], text: 'Изпий горещия шоколад', modes: ['foot'], needs: ['cup'], main: true, glow: true },
  { id: 'eat', keys: ['X'], text: 'Хапни нещо от чантата', modes: ['foot', 'car'], needs: ['food'], unless: ['aloft'] },
  { id: 'chute', keys: ['W', 'A', 'S', 'D'], text: 'Насочвай парашута', modes: ['foot'], needs: ['chute'], main: true },
  { id: 'float', keys: ['Интервал'], text: 'Задръж: балонът те вдига', modes: ['foot'], needs: ['bubble'], main: true, glow: true },
  { id: 'walk', keys: ['W', 'A', 'S', 'D'], text: 'Ходи', modes: ['foot'], unless: ['aloft'] },
  { id: 'run', keys: ['Shift'], text: 'Тичай', modes: ['foot'], unless: ['aloft'] },
  { id: 'jump', keys: ['Интервал'], text: 'Скочи', modes: ['foot'], unless: ['aloft', 'bubble'] },
  { id: 'throw', keys: ['Ляв бутон'], text: 'Лед натам, накъдето гледаш', modes: ['foot'], unless: ['aloft', 'indoor'] },
  { id: 'arm', keys: ['Q'], text: 'Смени леда в ръката', modes: ['foot'], needs: ['arms'], unless: ['aloft'] },

  // ---- at the wheel
  { id: 'leave', keys: ['F'], text: 'Слез', modes: ['car'], main: true },
  { id: 'spray', keys: ['Ляв бутон'], text: 'Вода натам, накъдето гледаш', modes: ['car'], needs: ['hose'], main: true, glow: true },
  { id: 'siren', keys: ['H'], text: 'Сирена', modes: ['car'], needs: ['siren'], main: true },
  { id: 'drive', keys: ['W', 'A', 'S', 'D'], text: 'Газ, спирачка, волан', modes: ['car'] },
  { id: 'handbrake', keys: ['Интервал'], text: 'Ръчна спирачка: дрифт', modes: ['car'] },
  { id: 'horn', keys: ['H'], text: 'Клаксон', modes: ['car'], unless: ['siren'] },
  { id: 'radio', keys: ['Q'], text: 'Радио: следваща станция', modes: ['car'], needs: ['radio'] },

  // ---- a plane: nothing about it is like a car, so all of it is in the short list
  { id: 'bail', keys: ['F'], text: 'Скочи с парашут', modes: ['plane'], needs: ['airborne'], main: true },
  { id: 'land', keys: ['F'], text: 'Слез', modes: ['plane'], unless: ['airborne'], main: true },
  { id: 'lever', keys: ['W', 'S'], text: 'Газ', modes: ['plane'], main: true },
  { id: 'bank', keys: ['A', 'D'], text: 'Завой', modes: ['plane'], main: true },
  { id: 'climb', keys: ['Интервал'], text: 'Нос нагоре', modes: ['plane'], main: true },
  { id: 'dive', keys: ['Shift'], text: 'Нос надолу', modes: ['plane'], main: true },

  // ---- beside another player
  { id: 'off', keys: ['F'], text: 'Слез, щом колата спре', modes: ['ride'], main: true },

  // ---- everywhere in play
  { id: 'snap', keys: ['C'], text: 'Снимай паметника', modes: PLAYING, needs: ['sight'], main: true, glow: true },
  { id: 'look', keys: ['Мишка'], text: 'Оглеждай се', modes: PLAYING },
  { id: 'photo', keys: ['C'], text: 'Фото режим', modes: PLAYING, unless: ['sight'] },
  { id: 'map', keys: ['Tab'], text: 'Карта и GPS', modes: PLAYING },
  { id: 'view', keys: ['V'], text: 'Смени изгледа', modes: PLAYING },
  { id: 'bag', keys: ['I'], text: 'Инвентар: какво имаш', modes: PLAYING },
  { id: 'pause', keys: ['Esc'], text: 'Пауза: вестник, постижения', modes: PLAYING },
];

/** A tip: one thought, two lines at most. */
export interface TipDef extends Shown {
  id: string;
  /** `how`: how something is done, told in its moment; `fact`: a "did you know". */
  kind: 'how' | 'fact';
  /** A computer's words; a key in square brackets is drawn as its cap: `[F]`. */
  text: string;
  /** A phone's words where they differ (it never names a key); '': not told on a phone. */
  touch?: string;
  /** It cannot wait its turn (the police are coming, the player is freezing): told with no gap after the tip before. */
  urgent?: boolean;
  /**
   * No more once this is counted for the player (`stats.n`, `stats.best`, `stats.seen`:
   * `STAT_KEYS`): they have done it.
   */
  until?: { n?: string; best?: string; seen?: string };
}

/** In the order they are told: the first that fits the moment. */
export const TIPS: TipDef[] = [
  // ---- how: the first steps
  {
    id: 'leave', kind: 'how', modes: ['car'], until: { n: 'walk' },
    text: '[F] те сваля от колата. Навън те чакат хора, телефони и магазини.',
    touch: 'Оранжевият бутон СЛЕЗ те сваля от колата. Навън те чакат хора, телефони и магазини.',
  },
  {
    id: 'enter', kind: 'how', modes: ['foot'], unless: ['aloft', 'indoor'], until: { n: 'taken' },
    text: 'Всяка кола на улицата може да се кара: застани до нея и натисни [F].',
    touch: 'Всяка кола на улицата може да се кара: застани до нея и докосни синия бутон.',
  },
  {
    id: 'phone', kind: 'how', modes: PLAYING, needs: ['ringing'], unless: ['wanted', 'aloft'], until: { n: 'missions' },
    text: 'Розовата стрелка води към звънящ телефон. Вдигни го с [F] и започва мисия.',
    touch: 'Розовата стрелка води към звънящ телефон. Вдигни го и започва мисия.',
  },
  {
    id: 'jobs', kind: 'how', modes: PLAYING, needs: ['hailed'], unless: ['wanted', 'aloft'], until: { n: 'jobs' },
    text: 'Зелената стрелка води към човек, който има нужда от помощ. Поговори с него за бърза поръчка.',
  },
  {
    id: 'snap', kind: 'how', modes: PLAYING, needs: ['sight'], until: { seen: 'monument' },
    text: 'Червената колона бележи паметник. Отвори фото режима с [C], снимай го и ще прочетеш какво е.',
    touch: 'Червената колона бележи паметник. Докосни фотоапарата, снимай го и ще прочетеш какво е.',
  },
  {
    id: 'chase', kind: 'how', modes: PLAYING, needs: ['wanted'], until: { n: 'escapes' }, urgent: true,
    text: 'Гонят те! Скрий се от погледа на полицията, докато звездите угаснат.',
  },
  {
    id: 'cocoa', kind: 'how', modes: ['foot'], needs: ['cup'], urgent: true,
    text: 'Студено ти е! [G] изпива горещия шоколад и те размразява на мига.',
    touch: 'Студено ти е! Бутонът ШОКОЛАД те размразява на мига.',
  },
  {
    id: 'bubble', kind: 'how', modes: ['foot'], needs: ['bubble'], urgent: true,
    text: 'Задръж [Интервал] и балонът от дъвка те вдига. Пуснеш ли, слизаш бавно. Кога ще се пукне, никой не знае!',
    touch: 'Задръж СКОК и балонът от дъвка те вдига. Пуснеш ли, слизаш бавно. Кога ще се пукне, никой не знае!',
  },
  {
    id: 'hose', kind: 'how', modes: ['car'], needs: ['hose'],
    text: 'Това е пожарна! Левият бутон на мишката пръска вода натам, накъдето гледаш: гаси горящи коли.',
    touch: 'Това е пожарна! Бутонът ВОДА пръска натам, накъдето гледаш: гаси горящи коли.',
  },
  {
    id: 'takeoff', kind: 'how', modes: ['plane'], unless: ['airborne'], until: { n: 'takeoffs' },
    text: 'За да излетиш: дръж [W] по пистата и щом набереш скорост, вдигни носа с [Интервал].',
    touch: 'За да излетиш: дръж ГАЗ по пистата и щом набереш скорост, натисни НАГОРЕ.',
  },
  {
    id: 'bail', kind: 'how', modes: ['plane'], needs: ['airborne'],
    text: 'От самолета може да се скочи: [F] във въздуха и парашутът се отваря сам.',
    touch: 'От самолета може да се скочи: СЛЕЗ във въздуха и парашутът се отваря сам.',
  },
  {
    id: 'map', kind: 'how', modes: PLAYING, unless: ['wanted', 'aloft'],
    text: '[Tab] отваря картата. Клик върху нея слага точка и стрелката те води дотам.',
    touch: 'Докосни малката карта, за да я отвориш. Докосване върху нея слага точка и стрелката те води дотам.',
  },
  {
    id: 'throw', kind: 'how', modes: ['foot'], unless: ['wanted', 'aloft', 'indoor'], until: { n: 'frost.thrown' },
    text: 'Левият бутон на мишката хвърля снежна топка. Никой не пострадва, но замразиш ли минувач, идва полиция.',
    touch: 'Бутонът ЛЕД хвърля снежна топка. Никой не пострадва, но замразиш ли минувач, идва полиция.',
  },
  {
    id: 'radio', kind: 'how', modes: ['car'], needs: ['radio'], unless: ['wanted'],
    text: '[Q] сменя радиостанцията. Има и истински български радиа на живо.',
    touch: 'Бутонът с нотата сменя радиостанцията. Има и истински български радиа на живо.',
  },
  {
    id: 'drift', kind: 'how', modes: ['car'], unless: ['wanted', 'bike', 'hose'],
    text: 'Дръж [Интервал] в завой: ръчната спирачка завърта колата. Така се дрифтва.',
    touch: 'Дръж ДРИФТ в завой: ръчната спирачка завърта колата.',
  },
  {
    id: 'view', kind: 'how', modes: PLAYING, unless: ['wanted', 'aloft'],
    text: '[V] сменя изгледа: зад героя или през очите му.',
    touch: '',
  },
  {
    id: 'pause', kind: 'how', modes: PLAYING, unless: ['wanted', 'aloft'],
    text: 'В паузата ([Esc]) са вестникът с мисиите за деня, постиженията и статистиката ти.',
    touch: 'В паузата (❚❚) са вестникът с мисиите за деня, постиженията и статистиката ти.',
  },
  {
    id: 'keys', kind: 'how', modes: PLAYING, unless: ['wanted', 'aloft'],
    text: '[K] показва всички клавиши, само най-важните или скрива подсказките.',
    touch: '',
  },

  // ---- facts: what else there is to do
  {
    id: 'planes', kind: 'fact', until: { n: 'fly' },
    text: 'На летище София те чакат самолети: от малка Cessna до Boeing 747. Качи се в който искаш и излети.',
  },
  {
    id: 'police', kind: 'fact', until: { n: 'drive.of.cop' },
    text: 'Гонят ли те, можеш да вземеш и полицейската кола, със сирената. Само че това вдига звездите още.',
  },
  {
    id: 'fire', kind: 'fact', until: { n: 'drive.def.firetruck' },
    text: 'Запалят ли се две коли една до друга, идва пожарната. Можеш да я вземеш и да гасиш с водното оръдие.',
  },
  {
    id: 'achievements', kind: 'fact',
    text: 'Има стотици постижения: за пътя, небето, кварталите, паметниците… Всяко носи пари. Виж ги в паузата → ПОСТИЖЕНИЯ.',
  },
  {
    id: 'titles', kind: 'fact',
    text: 'Спечелено постижение става твоя титла: в ПОСТИЖЕНИЯ натисни ТИТЛА горе вдясно и избери какво да пише под името ти.',
  },
  {
    id: 'monuments', kind: 'fact',
    text: 'Паметниците на София са отбелязани с червени колони. Снимай някой и ще прочетеш какво е.',
  },
  {
    id: 'paper', kind: 'fact',
    text: 'Всяка нощ излиза нов брой на вестник „Вчера в София“ с пет мисии по истински новини. Три носят печат, петте: златен.',
  },
  {
    id: 'players', kind: 'fact', needs: ['shared'],
    text: 'В паузата → ИГРАЧИТЕ виждаш кой е в града сега и профила му: квартали, скорост, звезди.',
  },
  {
    id: 'ride', kind: 'fact', needs: ['shared'],
    text: 'Можеш да се качиш в колата на друг играч и да се возиш до него: застани до нея, докато той е вътре.',
  },
  {
    id: 'shop', kind: 'fact',
    text: 'В магазина „При Пламен“ (оранжев знак с торбичка на картата) има коли, поправки, застраховка и ледени бластери.',
  },
  {
    id: 'home', kind: 'fact',
    text: 'Имаш жилище в Полигона: бл. 44, къщичката на картата. Парите в трезора му не ги взимат нито при арест, нито в болницата.',
  },
  {
    id: 'bag', kind: 'fact',
    text: 'Купеното е в инвентара ([I]): бластери, дрехи, запаси, коли. Картата на бластер го взима в ръка, на кола: пуска GPS.',
    touch: 'Купеното е в чантата под фотоапарата: бластери, дрехи, запаси, коли. Картата на кола пуска GPS до нея.',
  },
  {
    id: 'food', kind: 'fact',
    text: 'Влез в Лидл, Кауфланд или Билла: с банан скачаш по-високо, с ябълка тичаш по-бързо, със семки никой не те издава.',
  },
  {
    id: 'garage', kind: 'fact',
    text: 'Купената кола е твоя: никой не я краде и те чака там, където си я оставил, и след като излезеш от играта.',
  },
  {
    id: 'hoods', kind: 'fact',
    text: 'Кварталите на София са с истинските си граници. Мини по 8 от 10 улици на някой и ставаш негов кмет.',
  },
  {
    id: 'stats', kind: 'fact',
    text: 'Играта брои всичко: километри, най-висока скорост, улици, кацания… Виж в паузата → СТАТИСТИКА.',
  },
  {
    id: 'ice', kind: 'fact', needs: ['shared'],
    text: 'Включи ЛЕД в паузата и с другите играчи с лед се замразявате със снежни топки. Има и ГОНЕНИЦА по отбори.',
  },
  {
    id: 'wheelie', kind: 'fact', until: { n: 'wheelies' },
    text: 'На мотор предната гума се вдига при рязка газ. Пет секунди на задна гума са постижение.',
  },
  {
    id: 'policeRadio', kind: 'fact',
    text: 'Гонят ли те, по радиото в колата се чува полицейската станция: така разбираш къде те търсят.',
  },
  {
    id: 'burning', kind: 'fact',
    text: 'Пламне ли колата, слизай веднага! Горяща кола избухва, а сметката в болницата е за теб.',
  },
  {
    id: 'insurance', kind: 'fact',
    text: 'Със застраховка от „При Пламен“ следващото ти ходене в болницата е безплатно.',
  },
  {
    id: 'dodgem', kind: 'fact',
    text: 'Блъскащата количка почти не усеща ударите, а отхвърля другите коли надалеч. Никой не пострадва.',
  },
  {
    id: 'photo', kind: 'fact',
    text: 'Във фото режима ([C]) камерата обикаля около героя или колата, а снимката влиза в албума ти (пауза → АЛБУМ).',
    touch: 'Във фото режима (фотоапарата) камерата обикаля около героя или колата, а снимката влиза в албума ти (пауза → АЛБУМ).',
  },
  {
    id: 'city', kind: 'fact', needs: ['shared'],
    text: 'Всяка завършена мисия от вестника е точка за целия град: всички играчи заедно гоните целта на деня.',
  },
];

/** How much of the hints a player is shown; the key steps through them (`help` in `KEY_BINDINGS`), pause → ПОДСКАЗКИ too. */
export const HINT_LEVELS = ['all', 'main', 'off'] as const;
export type HintLevel = (typeof HINT_LEVELS)[number];

export const HINTS = {
  /**
   * Until the player chooses: every key while they are new (less than `newFor` seconds
   * played, `stats.n.time`), then only the main ones.
   */
  newFor: 900,
  /** The key that steps through the levels, as the list's last row names it. */
  key: 'K',
  tips: {
    /** Seconds a tip stays, and of them its fading in and out. */
    stay: 11,
    fade: 0.5,
    /** A `how` waits until the player has been doing the same thing this long (s), and is told at most `times`. */
    settle: 2.5,
    times: 2,
    /** Seconds of play between two tips, and the same `how` again no sooner than `again`. */
    gap: 22,
    again: 240,
    /** A `fact`: the first after this much play (s), then one every `every`; never while any of `calm` holds: a fact is for a quiet moment. */
    first: 70,
    every: 150,
    calm: ['wanted', 'aloft', 'cup'] as readonly Has[],
    /** A phone's tip hangs where its short notices come: it waits this long (s) after the newest of them. */
    notice: 4,
  },
  /** The title and pause screens: a fact every so many seconds. */
  menuEvery: 9,
};
