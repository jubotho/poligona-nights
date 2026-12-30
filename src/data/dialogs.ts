import type { AnchorSpec } from '../world/WorldMap';
import type { Action } from './actions';

/**
 * DIALOG REGISTRY — branching conversations. Each node is one pager screen; a node
 * with `choices` waits for the player ([1][2][3][4] or a click), otherwise it
 * continues to `next` (or ends). `effects` are actions (`src/data/actions.ts`), run when
 * a node is shown / a choice is taken.
 */
export interface DialogChoice {
  label: string;
  /** On a shelf (`DialogNode.shelf`): what the thing does, small under its name. */
  note?: string;
  /** On a shelf: the counter that is open now. */
  here?: boolean;
  /** Colour cue in the UI. */
  tone: 'accept' | 'push' | 'ask' | 'decline';
  next?: string;
  effects?: Action[];
  /** Hide the choice once this flag is set (e.g. intel already asked). */
  hideIfFlag?: string;
  /** It costs this much: paid when chosen, and when the player's money is short the talk goes to `tooPoor` instead. */
  price?: number;
  tooPoor?: string;
  /** It is a food of this shop's (`item`): on the day it is the shop's offer it costs less (`systems/offers.ts`). */
  market?: string;
  /**
   * The thing of `ITEMS` it sells or gives. A player who has all of it there is to have (a
   * blaster, a jacket: one) is not sold it again: nothing is paid or done, the talk goes to
   * `owned`, and the choice reads so in place of its price.
   */
  item?: string;
  owned?: string;
}

/** A real photo shown beside what is said (a place a job sends you to), served by our server. */
export interface DialogPhoto {
  /** Small (320 px) and large (1024 px). */
  src: string;
  large: string;
  /** Who took it, shown under it. */
  author: string;
  /** What it shows. */
  caption: string;
  /** A chain's logo, not a photo of the place: drawn smaller, on white, with no one's name. */
  logo?: boolean;
}

/** A dialog that is a card, not someone talking (a photographed monument): its heading in place of a speaker. */
export interface DialogCard {
  title: string;
  /** Under the title: what it is, where. */
  kind: string;
  /** The article its words come from ('' none). */
  from: string;
  /** What is drawn in place of a portrait (`CARD_PICTURES`, render/hud/DialogBox.ts); a monument when left out. */
  picture?: CardPicture;
  /** Its colour; a monument's red when left out. */
  color?: string;
}

/** A card's picture: a monument under its red column, a safe, a phone booth's receiver. */
export type CardPicture = 'monument' | 'safe' | 'booth';

export interface DialogNode {
  speaker: string;
  text: string;
  photo?: DialogPhoto;
  card?: DialogCard;
  /** A shop's goods laid out to be bought with a press each: its words are there at once, its choices are the things, then the other counters, then goodbye. */
  shelf?: boolean;
  /** Its words are there at once, not typed out: a thing's panel, shown again after each press (a safe). */
  still?: boolean;
  next?: string;
  choices?: DialogChoice[];
  effects?: Action[];
}

export interface DialogTree {
  id: string;
  start: string;
  nodes: Record<string, DialogNode>;
}

const rel = (u: number, v: number): AnchorSpec => ({ kind: 'rel', u, v, snap: 'yard' });
/** Real places the contacts point you to (marked on the map as intel). */
const YARDS_SHORTCUT: AnchorSpec = { kind: 'road', name: 'Спас Капелков', t: 0.6, snap: 'yard', fallback: rel(0.2, 0.3) };
const BACK_STREETS: AnchorSpec = { kind: 'road', name: 'Боян Дамянов', t: 0.35, snap: 'yard', fallback: rel(0.75, 0.6) };
const MEGAPARK: AnchorSpec = { kind: 'landmark', name: 'Мегапарк', snap: 'yard', fallback: rel(0.45, 0.75) };

export const DIALOGS: DialogTree[] = [
  // ------------------------------------------------------------ mission 1
  {
    id: 'offer_boost',
    start: 'a',
    nodes: {
      a: {
        speaker: 'andy',
        text: 'Ти ли караш, все едно те гони трамваят? Добре. На открития паркинг на Мола, точно до Цариградско, стои червено купе. Собственикът е вътре и си купува обувки, дето не може да си позволи.',
        next: 'b',
      },
      b: {
        speaker: 'andy',
        text: 'Докарай го в двора ми на Иван Абаджиев. Алармата ще извика полицаите, така че първо се отърви от тях — на сирени портата не я отварям.',
        choices: [
          { label: 'Вътре съм. Смажи портата.', tone: 'accept', next: 'go' },
          { label: 'Цариградско в пиковия час? Още 25% за риска.', tone: 'push', next: 'haggle', hideIfFlag: 'boost_haggled' },
          { label: 'Как да се отърва от патрулките?', tone: 'ask', next: 'intel', hideIfFlag: 'boost_intel' },
          { label: 'Не днес, Анди.', tone: 'decline', next: 'no' },
        ],
      },
      haggle: {
        speaker: 'andy',
        text: 'Ха! И се пазари! Добре — двайсет и пет отгоре. Но една драскотина по портата ми и боята излиза от твоя дял.',
        effects: [{ do: 'bonus', quest: 'tsarigradsko_boost', mult: 1.25 }, { do: 'setFlag', flag: 'boost_haggled', value: true }],
        next: 'b',
      },
      intel: {
        speaker: 'andy',
        text: 'Изгубят ли те от поглед, полицаите губят интерес. Мини през дворовете между панелките — патрулките мразят бордюри. Най-добри са дворовете до Спас Капелков. Отбелязах ти ги на картата.',
        effects: [{ do: 'intel', at: YARDS_SHORTCUT, label: 'Пряко през дворовете' }, { do: 'setFlag', flag: 'boost_intel', value: true }],
        next: 'b',
      },
      go: {
        speaker: 'andy',
        text: 'Червено купе. Паркингът на Мола. Тръгвай, преди да си е намерил номера.',
        effects: [{ do: 'startQuest', quest: 'tsarigradsko_boost' }, { do: 'outcome', value: 'accepted' }],
      },
      no: { speaker: 'andy', text: 'Твоя работа. Телефонът ще звънне пак, като ти порасне куражът.', effects: [{ do: 'outcome', value: 'declined' }] },
    },
  },
  // ------------------------------------------------------------ mission 2 (the airport: on the city's map)
  {
    id: 'offer_jet',
    start: 'a',
    nodes: {
      a: {
        speaker: 'andy',
        text: 'Пак аз. Чувал ли си за Сандо Киборга? Строителният бос, дето иска да бутне площадката между блоковете и да вдигне три кули на мястото ѝ.',
        next: 'b',
      },
      b: {
        speaker: 'andy',
        text: 'Днес отлита за Дубай с частния си самолет. Виждаш ли го? Черният, на четиресет крачки от кабината ти. Вземи го, преди Киборга да се е качил, и го направи да изчезне. Без самолет никъде не ходи.',
        choices: [
          { label: 'Самолет? Това вече е моя работа.', tone: 'accept', next: 'go' },
          { label: 'Да летя? Това е двойна тарифа.', tone: 'push', next: 'haggle', hideIfFlag: 'jet_haggled' },
          { label: 'Аз никога не съм летял.', tone: 'ask', next: 'intel', hideIfFlag: 'jet_intel' },
          { label: 'Не, Анди. Високо е.', tone: 'decline', next: 'no' },
        ],
      },
      haggle: {
        speaker: 'andy',
        text: 'Двойна ли? Ха. Двайсет и пет процента отгоре, и стига пазарлък, че ще ти излети под носа.',
        effects: [{ do: 'bonus', quest: 'vip_jet', mult: 1.25 }, { do: 'setFlag', flag: 'jet_haggled', value: true }],
        next: 'b',
      },
      intel: {
        speaker: 'andy',
        text: 'По-лесно е от купето. Даваш газ до дупка, стигнеш ли 160 — дърпаш нагоре. Пуснеш ли ръчките, сам се изправя. И внимавай с охраната му: карат черни коли с тъмни стъкла.',
        effects: [{ do: 'setFlag', flag: 'jet_intel', value: true }],
        next: 'b',
      },
      go: {
        speaker: 'andy',
        text: 'Киборга вече е на бариерата. Имаш една минута. Тичай!',
        effects: [{ do: 'startQuest', quest: 'vip_jet' }, { do: 'outcome', value: 'accepted' }],
      },
      no: { speaker: 'andy', text: 'Добре. Ама площадката няма да се спаси сама.', effects: [{ do: 'outcome', value: 'declined' }] },
    },
  },
  // ------------------------------------------------------------ mission 3
  {
    id: 'offer_cab',
    start: 'a',
    nodes: {
      a: {
        speaker: 'rumi',
        text: 'Радио 91, Кристал Клиър на телефона. Не питай откъде имам тоя номер, моето момче. Един мой специален клиент има нужда от превоз — куриерът Дончо, чака пред пощата на Gabco.',
        next: 'b',
      },
      b: {
        speaker: 'rumi',
        text: 'Трябва да е жълто такси — в София никой не поглежда такси два пъти. Вземи си едно назаем. Момчетата на Кирчо искат пратката на Дончо и ще ви следят. Не спирай, после го остави пред хотел „Новотел“.',
        choices: [
          { label: 'Едно жълто такси — идва веднага.', tone: 'accept', next: 'go' },
          { label: 'Такси, гонка и пътник? Това е тройна тарифа.', tone: 'push', next: 'haggle', hideIfFlag: 'cab_haggled' },
          { label: 'Кой точно ще ни следи?', tone: 'ask', next: 'intel', hideIfFlag: 'cab_intel' },
          { label: 'Аз таксита не карам.', tone: 'decline', next: 'no' },
        ],
      },
      haggle: {
        speaker: 'rumi',
        text: 'Нощна тарифа тогава. Двайсет и пет процента. Но апаратът цъка и аз броя всяка стотинка.',
        effects: [{ do: 'bonus', quest: 'yellow_cab_hustle', mult: 1.25 }, { do: 'setFlag', flag: 'cab_haggled', value: true }],
        next: 'b',
      },
      intel: {
        speaker: 'rumi',
        text: 'Две тъмни коли със затъмнени стъкла. Ще се опитат да те притиснат — спряло такси е хванато такси, така че не спирай. Уличките зад Боян Дамянов са им твърде тесни. Вече са на картата ти.',
        effects: [{ do: 'intel', at: BACK_STREETS, label: 'Тесни улички' }, { do: 'setFlag', flag: 'cab_intel', value: true }],
        next: 'b',
      },
      go: {
        speaker: 'rumi',
        text: 'Браво. До Макдоналдс винаги чака някое такси на запален мотор. Шофьорът е на четвъртото си кафе — няма и да усети.',
        effects: [{ do: 'startQuest', quest: 'yellow_cab_hustle' }, { do: 'outcome', value: 'accepted' }],
      },
      no: { speaker: 'rumi', text: 'Тогава ходи пеша като всички. Радио 91, край.', effects: [{ do: 'outcome', value: 'declined' }] },
    },
  },
  // ------------------------------------------------------------ mission 4
  {
    id: 'offer_shakedown',
    start: 'a',
    nodes: {
      a: {
        speaker: 'stoyan',
        text: 'Ало? Големият Брад, от вход Б. Наглеждам тоя блок, откакто бетонът му беше още мокър. Кирчо Малкия и момчетата му се настаниха в дворовете до Петър Протич.',
        next: 'b',
      },
      b: {
        speaker: 'stoyan',
        text: 'Седят върху пари от касата на блока — парите за асансьора. Искам ги обратно. Поговори с него. Кирчо обича да се слуша, ама още го е страх от майка му.',
        choices: [
          { label: 'Считай ги прибрани.', tone: 'accept', next: 'go' },
          { label: 'Касата на блока може да даде и повече.', tone: 'push', next: 'haggle', hideIfFlag: 'shake_haggled' },
          { label: 'Колко са те?', tone: 'ask', next: 'intel', hideIfFlag: 'shake_intel' },
          { label: 'Намери си някой друг за поръчките.', tone: 'decline', next: 'no' },
        ],
      },
      haggle: {
        speaker: 'stoyan',
        text: 'Ех, младост. Добре — една четвърт отгоре, от парите за асансьора. Той и без това не работи от ’98-а.',
        effects: [{ do: 'bonus', quest: 'panelka_shakedown', mult: 1.25 }, { do: 'setFlag', flag: 'shake_haggled', value: true }],
        next: 'b',
      },
      intel: {
        speaker: 'stoyan',
        text: 'Кирчо и още трима, дето по-скоро биха си стояли вкъщи с телефоните. Говори с Кирчо — момчетата правят каквото каже той. А майка му живее на четвъртия етаж в нашия блок. Само казвам.',
        effects: [{ do: 'setFlag', flag: 'shake_intel', value: true }],
        next: 'b',
      },
      go: {
        speaker: 'stoyan',
        text: 'Дворовете до Петър Протич. Аз ще съм на прозореца. Аз винаги съм на прозореца.',
        effects: [{ do: 'startQuest', quest: 'panelka_shakedown' }, { do: 'outcome', value: 'accepted' }],
      },
      no: { speaker: 'stoyan', text: 'Хм. По наше време уважавахме по-възрастните.', effects: [{ do: 'outcome', value: 'declined' }] },
    },
  },
  {
    id: 'shakedown_confront',
    start: 'a',
    nodes: {
      a: {
        speaker: 'kiro',
        text: 'Я виж ти. Големият Брад ни праща куриер. Залута ли се, или просто нямаш страх?',
        choices: [
          { label: 'С тия пари ще оправят асансьора. Майка ти живее на четвъртия етаж, Кирчо.', tone: 'accept', next: 'talk' },
          { label: 'Върни ги, или целият блок ще научи за това на спирката.', tone: 'push', next: 'shame' },
          { label: 'Кой всъщност стои зад теб, Кирчо?', tone: 'ask', next: 'backing', hideIfFlag: 'kiro_backing' },
        ],
      },
      backing: {
        speaker: 'kiro',
        text: 'Зад мен ли? Зад мен стоя САМО АЗ. …Добре де. Кумът ми е в районната управа, пък аз съм му любимият кум. Ето — малко за вкус, да знаеш от какво се отказваш. Сега избирай.',
        effects: [{ do: 'giveCash', amount: 200 }, { do: 'setFlag', flag: 'kiro_backing', value: true }],
        next: 'a',
      },
      talk: {
        speaker: 'kiro',
        text: '…Живее. И ми звъни всеки път, щом асансьорът заседне. Добре. Торбата е до гаражите. Кажи ѝ, че идеята беше моя.',
        effects: [{ do: 'outcome', value: 'negotiated' }],
      },
      shame: {
        speaker: 'kiro',
        text: 'На спирката? Дето седи баба Пенка? …Играеш мръсно. Вземай, вземай — торбата е до гаражите. Момчета, нас ни нямаше тука.',
        effects: [{ do: 'bonus', quest: 'panelka_shakedown', mult: 1.2 }, { do: 'outcome', value: 'shamed' }],
      },
    },
  },
  // ------------------------------------------------------------ mission 5
  {
    id: 'offer_escape',
    start: 'a',
    nodes: {
      a: {
        speaker: 'mira',
        text: 'Не казвай името ми. Знаеш ли печатницата на БНБ на Боян Дамянов? Тая нощ задната рампа е на резервно захранване. Пипнеш ли я, всяка патрулка в София светва — три звезди, минимум.',
        next: 'b',
      },
      b: {
        speaker: 'mira',
        text: 'До касовия център чака сив бус със загрят мотор. Не им се давай четирийсет и пет секунди, после заглушителят ми ослепява диспечера, а ти изчезваш към скривалището на ул. Посланик Джеймс Пардю. Просто.',
        choices: [
          { label: 'Просто. Пускай часовника.', tone: 'accept', next: 'go' },
          { label: '„Просто“ струва повече.', tone: 'push', next: 'haggle', hideIfFlag: 'escape_haggled' },
          { label: 'Как да им избягам?', tone: 'ask', next: 'intel', hideIfFlag: 'escape_intel' },
          { label: 'Свободата ми е мила.', tone: 'decline', next: 'no' },
        ],
      },
      haggle: {
        speaker: 'mira',
        text: 'Двайсет и пет процента. Защото ми харесва куражът ти — не защото поиска.',
        effects: [{ do: 'bonus', quest: 'midnight_escape', mult: 1.25 }, { do: 'setFlag', flag: 'escape_haggled', value: true }],
        next: 'b',
      },
      intel: {
        speaker: 'mira',
        text: 'Не се гони с тях по Цариградско: на правата патрулките са царе. Изгуби ги около кулата на Мегапарк и стой в тесните улички — виж картата.',
        effects: [{ do: 'intel', at: MEGAPARK, label: 'Изгуби ги тук' }, { do: 'setFlag', flag: 'escape_intel', value: true }],
        next: 'b',
      },
      go: {
        speaker: 'mira',
        text: 'Някъде вече е полунощ. Иди до рампата на печатницата, когато решиш — и в същия миг бягай.',
        effects: [{ do: 'startQuest', quest: 'midnight_escape' }, { do: 'outcome', value: 'accepted' }],
      },
      no: { speaker: 'mira', text: 'Умно. Скучно, но умно.', effects: [{ do: 'outcome', value: 'declined' }] },
    },
  },
  // ------------------------------------------------------------ Act 1, chapter 2: Дружба
  {
    id: 'offer_flood',
    start: 'a',
    nodes: {
      a: {
        speaker: 'mira',
        text: 'Тук е Мира. Казах ти да не звъниш на оня номер, затова звъня аз. На тая кабина в Дружба някой чакаше обаждане от човек на Сандо Киборга. Вдигна ти. Значи от тая вечер човекът на Киборга си ти.',
        next: 'b',
      },
      b: {
        speaker: 'mira',
        text: 'Отсреща е чужденец: Мелън Дъск, фирма „Спейс Кекс“ ЕООД. Държи хладилно ремарке с батерии до езерото, „да са на хладно“. Ремаркето пуши. Иска някой да го изгаси тихо, без пожарникари. Тоест с пожарна, но без пожарникари.',
        choices: [
          { label: 'Пожарна без пожарникари. Ясно.', tone: 'accept', next: 'go' },
          { label: 'Човекът на Киборга работи по тарифата на Киборга.', tone: 'push', next: 'haggle', hideIfFlag: 'flood_haggled' },
          { label: 'Какви батерии държи човек до езеро?', tone: 'ask', next: 'intel', hideIfFlag: 'flood_intel' },
          { label: 'Аз чужди ремаркета не гася.', tone: 'decline', next: 'no' },
        ],
      },
      haggle: {
        speaker: 'mira',
        text: 'Казах му, че тарифата е скочила. Не попита защо. Двайсет и пет процента отгоре, от неговия джоб.',
        effects: [{ do: 'bonus', quest: 'druzhba_flood', mult: 1.25 }, { do: 'setFlag', flag: 'flood_haggled', value: true }],
        next: 'b',
      },
      intel: {
        speaker: 'mira',
        text: 'Големи. За нещо, което според него „ще лети“. Повече не казва, а аз не мога да го подслушам: линията му минава през нещо, което не е наше. Пожарната стои на булеварда до спирката, екипът ѝ е на закуска. Водата ѝ стига трийсетина метра, не се навирай.',
        effects: [{ do: 'setFlag', flag: 'flood_intel', value: true }],
        next: 'b',
      },
      go: {
        speaker: 'mira',
        text: 'Вземи пожарната и карай към езерото. Слушай го, кимай и запомняй. Искам да знам какво прави Киборга в Дружба.',
        effects: [{ do: 'startQuest', quest: 'druzhba_flood' }, { do: 'outcome', value: 'accepted' }],
      },
      no: { speaker: 'mira', text: 'Добре. Ремаркето ще си догори само, а аз ще търся друг с книжка за камион.', effects: [{ do: 'outcome', value: 'declined' }] },
    },
  },
  {
    id: 'flood_witness',
    start: 'a',
    nodes: {
      a: {
        speaker: 'ribar',
        text: 'Трийсет години ловя на това езеро и риба не съм хванал. Ама тая вечер видях пожарна без пожарникари да гаси хладилник на колела. Питат ли ме утре на пейката, какво да кажа?',
        choices: [
          { label: 'Истината. Кварталът да знае какво държат до езерото му.', tone: 'accept', next: 'told' },
          { label: 'Нищо не си видял. Човекът с ремаркето плаща за тишина.', tone: 'push', next: 'hush' },
          { label: 'А ти какво още си видял?', tone: 'ask', next: 'seen', hideIfFlag: 'ribar_seen' },
        ],
      },
      seen: {
        speaker: 'ribar',
        text: 'Нощем идват камиони без надписи и разтоварват сандъци. Един с кожено яке им сочи къде. Викат му Киборга. Сандъците ги броят по два пъти, а езерото никой не го поглежда.',
        effects: [{ do: 'setFlag', flag: 'ribar_seen', value: true }],
        next: 'a',
      },
      told: {
        speaker: 'ribar',
        text: 'Така си и мислех. До обед ще знае пейката, до вечерта целият блок. Рибата и без това не кълве.',
        effects: [{ do: 'note', fact: 'told' }, { do: 'outcome', value: 'told' }],
      },
      hush: {
        speaker: 'ribar',
        text: 'Тишината при мен е скъпа, момче: цял живот я пазя на тая вода. Добре. Не съм видял нищо, и то много подробно.',
        effects: [{ do: 'note', fact: 'hush' }, { do: 'outcome', value: 'hush' }],
      },
    },
  },
  {
    id: 'offer_tow',
    start: 'a',
    nodes: {
      a: {
        speaker: 'doncho',
        text: 'Дончо съм. Да, куриерът. Сега нося пратки на едни от „Спейс Кекс“ и не питам какво има вътре. Питам само къде да паркирам. Тоя път не питах.',
        next: 'b',
      },
      b: {
        speaker: 'doncho',
        text: 'Оставих им прототипа пред гаража на един дядо в Дружба. СайбърДраг му викат, пикап без емблема. Дядото звънна на общинския паяк и той вече пътува. Трябва ни друг паяк, по-бърз. Един стои до бл. 61, шофьорът му е на обяд.',
        choices: [
          { label: 'Ще го вдигна преди тях.', tone: 'accept', next: 'go' },
          { label: 'За чужд прототип тарифата е двойна.', tone: 'push', next: 'haggle', hideIfFlag: 'tow_haggled' },
          { label: 'Какво му е толкова ценното на тоя пикап?', tone: 'ask', next: 'intel', hideIfFlag: 'tow_intel' },
          { label: 'Нека го вдигне общинският. Така е честно.', tone: 'decline', next: 'no' },
        ],
      },
      haggle: {
        speaker: 'doncho',
        text: 'Двойна не е, ама четвърт отгоре ще им я пиша като „такса вдигане“. Те и без това не четат фактурите.',
        effects: [{ do: 'bonus', quest: 'druzhba_tow', mult: 1.25 }, { do: 'setFlag', flag: 'tow_haggled', value: true }],
        next: 'b',
      },
      intel: {
        speaker: 'doncho',
        text: 'Тежи колкото два джипа, а отзад под капака има сандък, който не ми дадоха да нося. На сандъка пишело нещо за Полигона. Аз чужди сандъци не чета.',
        effects: [{ do: 'setFlag', flag: 'tow_intel', value: true }],
        next: 'b',
      },
      go: {
        speaker: 'doncho',
        text: 'Ключът на паяка е на сенника. Вдигай нежно: на тая ламарина драскотина не се лъска, сменя се цялата страна.',
        effects: [{ do: 'startQuest', quest: 'druzhba_tow' }, { do: 'outcome', value: 'accepted' }],
      },
      no: { speaker: 'doncho', text: 'Честно е. Ама е и един много ядосан инвеститор, а аз съм последният, който е карал колата.', effects: [{ do: 'outcome', value: 'declined' }] },
    },
  },
  {
    id: 'tow_owner',
    start: 'a',
    nodes: {
      a: {
        speaker: 'dyado',
        text: 'Трийсет години паркирам пред тоя гараж и никой не ми го е запушвал. Тая ютия на колела я вдига паякът, вече съм звъннал. Ти кой си и къде ще я караш?',
        choices: [
          { label: 'От квартала съм. Карам я при един майстор в Полигона, да видим какво е.', tone: 'accept', next: 'andy' },
          { label: 'От фирмата съм. Връщам я на собственика и ти плащаме за безпокойството.', tone: 'push', next: 'dusk' },
          { label: 'Какво има в гаража?', tone: 'ask', next: 'inside', hideIfFlag: 'dyado_garage' },
        ],
      },
      inside: {
        speaker: 'dyado',
        text: 'Москвичът. Не е палил от осемдесет и девета, ама гаражът си е гараж. Принцип е.',
        effects: [{ do: 'setFlag', flag: 'dyado_garage', value: true }],
        next: 'a',
      },
      andy: {
        speaker: 'dyado',
        text: 'Майстор, викаш. Хубаво. Вдигай я, ама драснеш ли ми вратата на гаража, викам втори паяк. За тебе.',
        effects: [{ do: 'note', fact: 'andy' }, { do: 'outcome', value: 'andy' }],
      },
      dusk: {
        speaker: 'dyado',
        text: 'Фирма. Все фирми. Добре, плащайте. Номера ѝ съм го записал, да знаете.',
        effects: [{ do: 'note', fact: 'dusk' }, { do: 'outcome', value: 'dusk' }],
      },
    },
  },
  {
    id: 'offer_photo',
    start: 'a',
    nodes: {
      a: {
        speaker: 'mira',
        text: 'Пак аз. В групата „Забелязано в Дружба“ някой си Жоро качи снимка: сив бус с четирите гуми на тревата и двама със сиви костюми. След десет минути я изтри и оттогава не вдига на никого.',
        next: 'b',
      },
      b: {
        speaker: 'mira',
        text: 'Жоро снима всичко: дупки, паркирания, чужди балкони. Щом той е изтрил снимка, значи го е страх. Виси по пейките край езерото. Намери го, виж какво е снимал и го снимай пак, преди да си е тръгнало.',
        choices: [
          { label: 'Ще го намеря.', tone: 'accept', next: 'go' },
          { label: 'Папарашки труд. Плаща се на кадър.', tone: 'push', next: 'haggle', hideIfFlag: 'photo_haggled' },
          { label: 'Кои са двамата със сивите костюми?', tone: 'ask', next: 'intel', hideIfFlag: 'photo_intel' },
          { label: 'Не снимам хора без разрешение.', tone: 'decline', next: 'no' },
        ],
      },
      haggle: {
        speaker: 'mira',
        text: 'Един кадър ми трябва, ама да се чете номерът. Четвърт отгоре, ако не е размазан.',
        effects: [{ do: 'bonus', quest: 'druzhba_photo', mult: 1.25 }, { do: 'setFlag', flag: 'photo_haggled', value: true }],
        next: 'b',
      },
      intel: {
        speaker: 'mira',
        text: 'Не са от общината: общината не идва по двама. Не са и на Дъск, неговите носят жилетки. Дъск им вика „кредиторите“ и затваря телефона.',
        effects: [{ do: 'setFlag', flag: 'photo_intel', value: true }],
        next: 'b',
      },
      go: {
        speaker: 'mira',
        text: 'Жоро бяга бързо за човек с толкова жалби. Не го плаши. Просто го настигни.',
        effects: [{ do: 'startQuest', quest: 'druzhba_photo' }, { do: 'outcome', value: 'accepted' }],
      },
      no: { speaker: 'mira', text: 'Те също не питат. Добре, ще звънна на друг.', effects: [{ do: 'outcome', value: 'declined' }] },
    },
  },
  {
    id: 'photo_zhoro',
    start: 'a',
    nodes: {
      a: {
        speaker: 'zhoro',
        text: 'Добре де, хвана ме! Мислех, че си от тях. Те не тичат, само гледат и си записват. Аз сигнали пиша от дванайсет години, ама мене никой досега не ме е записвал.',
        next: 'b',
      },
      b: {
        speaker: 'zhoro',
        text: 'Сив бус без надписи, спрял на тревата до бл. 75. С четирите гуми, не с две! Слизат, застават пред входа, единият чете от таблет, другият лепи бележка. После следващият вход. Снимах ги и единият ме погледна. Изтрих я.',
        choices: [
          { label: 'Дай скутера. Ще ги снимам аз.', tone: 'accept', next: 'go' },
          { label: 'Какво пише на бележките?', tone: 'ask', next: 'notes', hideIfFlag: 'photo_notes' },
        ],
      },
      notes: {
        speaker: 'zhoro',
        text: 'Не съм чел. Е, добре, четох. „Сметка за междузвездна поддръжка. Възражения: лично, на гише.“ И адрес, какъвто в София няма. Проверих в три карти.',
        effects: [{ do: 'setFlag', flag: 'photo_notes', value: true }],
        next: 'b',
      },
      go: {
        speaker: 'zhoro',
        text: 'Скутерът е на паркинга до езерото, ключът е в него. Карай след тях отдалече: спират пред всеки вход. И ми върни каската.',
        effects: [{ do: 'outcome', value: 'accepted' }],
      },
    },
  },
  {
    id: 'photo_choice',
    start: 'a',
    nodes: {
      a: {
        speaker: 'zhoro',
        text: 'Снима ли ги? Дай да видя. Чете се и номерът, и бележката. Това е най-добрата снимка, правена някога в Дружба. Въпросът е къде отива.',
        choices: [
          { label: 'В „Забелязано в Дружба“. Нека я видят всички.', tone: 'accept', next: 'group' },
          { label: 'Мелън Дъск плаща за нея. Пращам я на него.', tone: 'push', next: 'dusk' },
          { label: 'Сандо Киборга трябва да я види пръв.', tone: 'ask', next: 'sando' },
        ],
      },
      group: {
        speaker: 'zhoro',
        text: 'Качвам я. Четиридесет и седем коментара за първата минута, трийсет от тях са за паркирането на тревата. Хората си знаят приоритетите.',
        effects: [{ do: 'note', fact: 'group' }, { do: 'outcome', value: 'group' }],
      },
      dusk: {
        speaker: 'zhoro',
        text: 'На инвеститора? Твоя снимка, твоя работа. Ама жалбата за тревата си я пускам отделно.',
        effects: [{ do: 'note', fact: 'dusk' }, { do: 'outcome', value: 'dusk' }],
      },
      sando: {
        speaker: 'zhoro',
        text: 'На Сандо? Той ще я използва. Не знам за какво, ама ще я използва. Хубаво. Аз нищо не съм снимал.',
        effects: [{ do: 'note', fact: 'sando' }, { do: 'outcome', value: 'sando' }],
      },
    },
  },
];

export const DIALOG_BY_ID: Record<string, DialogTree> = Object.fromEntries(DIALOGS.map((d) => [d.id, d]));
