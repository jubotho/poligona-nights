import type { AnchorSpec } from '../world/WorldMap';
import type { Action } from './actions';
import { FOODS, MARKET_GROUPS, foodShort } from './food';
import { GEAR } from './frost';
import { INSURANCE, ITEMS, ITEM_BY_ID } from './items';
import { TEXT } from './text';

/**
 * SHOP REGISTRY — what people sell and for how much. A shop is a conversation with
 * its seller (`systems/shopDialog.ts` turns it into a dialog tree): the counters
 * (`groups`), then what each one holds. Buying runs the item's `action`, a quest
 * verb (`ACTIONS` in game/Actions.ts), so anything a quest can do a shop
 * can sell. Add an item = add an entry here. Every word is Bulgarian.
 */
export interface ShopItem {
  id: string;
  /** The counter it is listed under. */
  group: string;
  label: string;
  /** In the game's money. */
  price: number;
  action: Action;
  /** What the seller says when you buy it. */
  line: string;
  /** The thing of `ITEMS` it gives, when its action is not `giveItem` (insurance): one who has all there is to have of it is not sold more. */
  item?: string;
}

/** Food drawn on a menu board or an order kiosk (render/three/diningProps.ts). */
export type FoodIcon = 'burger' | 'fries' | 'drink' | 'dessert';

export interface ShopDef {
  id: string;
  /** Character id of the seller (portrait and name in the dialog). */
  seller: string;
  greeting: string;
  /** Asked again after a purchase or when you come back from a counter. */
  again: string;
  /** When your money is not enough. */
  poor: string;
  /** When you ask for a thing to keep that you have already (a shop that sells none says `TEXT.shop.owned`). */
  owned?: string;
  bye: string;
  /** Where its things are sold, as the inventory says it, when not by the seller's name. */
  where?: string;
  /** `icon`: the food a restaurant's menu board draws for the group. */
  groups: { id: string; label: string; line: string; icon?: FoodIcon }[];
  items: ShopItem[];
}

/** Bought cars wait parked by the kerb in front of Пламен's shop. */
const PLAMEN_KERB: AnchorSpec = { kind: 'landmark', name: 'Марвик', snap: 'park', fallback: { kind: 'rel', u: 0.4, v: 0.3, snap: 'park' } };
const car = (vehicle: string, label: string, price: number, group = 'cars'): ShopItem => ({
  id: 'car_' + vehicle, group, label, price,
  action: { do: 'giveVehicle', vehicle, at: PLAMEN_KERB },
  line: 'Ето ти ключовете! Паркирах я отвън, до бордюра пред магазина. Карай я със здраве.',
});

/** Something to eat: it gives back `heal` health. */
const food = (group: string, id: string, label: string, price: number, heal: number, line: string): ShopItem => ({
  id, group, label, price, action: { do: 'heal', amount: heal }, line,
});

/** The menu of „Шосе Бургер“, our own burger restaurant, the same at both of its places on Цариградско. */
const SHOSE_GROUPS: ShopDef['groups'] = [
  { id: 'menus', label: 'Менюта', line: 'Менюто е с картофки и напитка. Кое да бъде?', icon: 'burger' },
  { id: 'burgers', label: 'Бургери', line: 'Всичките са на скара, правим ги сега.', icon: 'burger' },
  { id: 'sides', label: 'Картофки и хапки', line: 'Картофките са току-що извадени.', icon: 'fries' },
  { id: 'drinks', label: 'Напитки', line: 'Студено или топло?', icon: 'drink' },
  { id: 'desserts', label: 'Десерти', line: 'Нещо сладко за накрая?', icon: 'dessert' },
];
const SHOSE_MENU: ShopItem[] = [
  food('menus', 'menu_shose', 'Меню „Шосе“', 14, 70, 'Едно меню „Шосе“! Ето ти подноса, приятен апетит.'),
  food('menus', 'menu_chicken', 'Пилешко меню', 13, 65, 'Пилешко меню, заповядай. Сосът е вътре в плика.'),
  food('menus', 'menu_kids', 'Детско меню с играчка', 8, 40, 'Детско меню — и играчката е в кутията!'),
  food('burgers', 'shose', 'Шосе Бургер, двоен', 9, 40, 'Двоен, с чедър и лук. Внимавай, топъл е!'),
  food('burgers', 'cheese', 'Чийзбургер', 4, 18, 'Един чийзбургер, заповядай.'),
  food('burgers', 'chicken', 'Пилешки бургер', 7, 30, 'Хрупкав пилешки, ето ти го.'),
  food('burgers', 'veggie', 'Зеленчуков бургер', 7, 28, 'Зеленчуковият, заповядай. Хубав избор.'),
  food('sides', 'fries_s', 'Картофки, малки', 3, 10, 'Малки картофки, със сол.'),
  food('sides', 'fries_l', 'Картофки, големи', 4, 15, 'Големи картофки — кетчупът е на щанда.'),
  food('sides', 'nuggets', 'Пилешки хапки, 6 бр.', 6, 22, 'Шест хапки и сос по избор.'),
  food('sides', 'salad', 'Салата', 5, 15, 'Салата с домати и краставици, ето.'),
  food('drinks', 'cola', 'Кола', 3, 5, 'Чашата е празна — машината с напитките е вдясно.'),
  food('drinks', 'ayran', 'Айрян', 2, 8, 'Студен айрян, заповядай.'),
  food('drinks', 'juice', 'Портокалов сок', 3, 6, 'Портокалов сок, ето.'),
  food('drinks', 'coffee', 'Кафе', 2, 4, 'Кафето е горещо, капачето е сложено.'),
  food('drinks', 'shake', 'Шейк ванилия', 4, 10, 'Ванилов шейк, с дебела сламка.'),
  food('desserts', 'cone', 'Сладолед фунийка', 2, 6, 'Фунийка, заповядай!'),
  food('desserts', 'sundae', 'Сладолед с топинг', 4, 10, 'Със шоколадов топинг, както трябва.'),
  food('desserts', 'pie', 'Пай с вишни', 3, 8, 'Пайът е топъл, внимавай с плънката.'),
  food('desserts', 'muffin', 'Мъфин', 3, 8, 'Шоколадов мъфин, ето.'),
];

/** What every supermarket sells (`food.ts`); each food is carried and eaten later. */
const MARKET_ITEMS: ShopItem[] = FOODS.map((d) => ({ id: d.id, group: d.group, label: `${d.name}: ${foodShort(d)}`, price: d.price, action: { do: 'giveItem', id: d.id }, line: d.line }));
const market = (id: string, seller: string, greeting: string, bye: string): ShopDef => ({
  id, seller, greeting, bye,
  again: `Друго? ${TEXT.shop.three}`,
  poor: 'Ох, не стигат. Да върнем нещо на рафта?',
  where: 'в Лидл, Кауфланд и Билла',
  groups: MARKET_GROUPS.map((g) => ({ ...g })),
  items: MARKET_ITEMS,
});

export const SHOPS: ShopDef[] = [
  market('lidl', 'toni', 'Здравейте! Плодовете са до вратата, хлябът е топъл. Какво ще вземете?', 'Приятен ден! И не тичайте с бананите.'),
  market('kaufland', 'vanya', 'Добре дошли в Кауфланд! Торбичка ще искате ли? Кажете какво да маркирам.', 'Благодаря, заповядайте пак!'),
  market('billa', 'gergana', 'Здравейте, здравейте! Имате ли карта? Няма значение. Какво да бъде?', 'Довиждане, и поздрави вкъщи!'),
  {
    id: 'plamen',
    seller: 'plamen',
    greeting: 'Здрасти, комшу! Миро вече го няма, сега аз държа магазина. Има всичко: коли, спортни коли, поправки, животи. Какво ще бъде?',
    again: 'Друго нещо, комшу?',
    poor: 'Ех, не ти стигат парите. Мини пак, като изкараш нещо — тук съм до късно.',
    owned: 'Това вече го имаш, комшу! Едно ти стига — втори път пари за същото не взимам.',
    bye: 'Хайде, със здраве! И внимавай на Цариградско.',
    groups: [
      { id: 'cars', label: 'Коли', line: 'Колите са отвън, ключовете са тук, на таблото. Коя да е?' },
      { id: 'sport', label: 'Спортни коли', line: 'Ей тези са за истински шофьори. Само внимавай с газта — бързи са, бе!' },
      { id: 'repair', label: 'Поправки', line: 'Моят човек от сервиза ще отиде до колата ти, където и да си я оставил.' },
      { id: 'lives', label: 'Животи', line: 'Аптечка или застраховка? И двете са за по-сигурно.' },
      { id: 'warm', label: 'Топли неща', line: 'Полицаите вече носят лед — по-добре се облечи. Какво ти трябва?' },
      { id: 'frost', label: 'Ледени бластери', line: 'Чисто нови, от лед и стъкло. Замразяват за малко, никого не нараняват. Кой ти харесва?' },
    ],
    items: [
      car('yaris', 'Toyota Yaris', 1500),
      car('golf', 'Volkswagen Golf', 2400),
      car('octavia', 'Škoda Octavia', 3200),
      car('tucson', 'Hyundai Tucson', 4500),
      car('dodgem', 'Блъскаща количка', 5000),
      car('mustang', 'Ford Mustang GT', 6000, 'sport'),
      car('rs6', 'Audi RS 6 Avant', 7000, 'sport'),
      car('m4', 'BMW M4 Competition', 7500, 'sport'),
      car('gtr', 'Nissan GT-R', 8500, 'sport'),
      car('amggt', 'Mercedes-AMG GT R', 9500, 'sport'),
      car('p911', 'Porsche 911 Turbo S', 10000, 'sport'),
      car('huracan', 'Lamborghini Huracán EVO', 12000, 'sport'),
      ...ITEMS.filter((d) => d.kind === 'thrower' && d.price > 0).map((d): ShopItem => ({
        id: 'frost_' + d.id, group: 'frost', label: TEXT.frost.forSale(d.name, d.blurb), price: d.price,
        action: { do: 'giveItem', id: d.id },
        line: 'Заредих ти го догоре. Q сменя какво държиш, а на телефона — бутонът СМЕНИ. Само не по полицаите, че ще те гонят!',
      })),
      ...GEAR.map((d): ShopItem => ({
        id: 'gear_' + d.id, group: 'warm', label: TEXT.frost.forSale(d.name, d.blurb), price: d.price,
        action: { do: 'giveItem', id: d.id },
        line: d.cup ? 'Една чаша, топла-топла. Пийни я, като замръзнеш — G, а на телефона бутонът ШОКОЛАД.' : 'Заповядай, с това вече не ти е толкова студено.',
      })),
      {
        id: 'repair', group: 'repair', label: 'Оправи ми колата', price: 300,
        action: { do: 'repairVehicle' },
        line: 'Готово! Колата ти е като нова — и мотора, и ламарините.',
      },
      {
        id: 'medkit', group: 'lives', label: 'Аптечка — пълно здраве', price: 100,
        action: { do: 'heal', amount: 100 },
        line: 'Заповядай. Вече си като нов.',
      },
      {
        id: 'insurance', group: 'lives', label: 'Застраховка — болницата е безплатна', price: ITEM_BY_ID.get(INSURANCE)!.price,
        action: { do: 'insure', times: 1 }, item: INSURANCE,
        line: 'Подпиши тук. Следващия път в болницата не плащаш нищо.',
      },
    ],
  },
  {
    id: 'shose_north',
    seller: 'desi',
    greeting: 'Добре дошъл в „Шосе Бургер“! Тук ли ще хапнеш, или за вкъщи? Кажи какво да бъде.',
    again: 'Още нещо към поръчката?',
    poor: 'Опа, картата не мина... Нямаш достатъчно пари. Може нещо по-евтино?',
    bye: 'Номерът ти ще светне на екрана. Приятен апетит!',
    groups: SHOSE_GROUPS,
    items: SHOSE_MENU,
  },
  {
    id: 'shose_south',
    seller: 'kaloyan',
    greeting: 'Здрасти! „Шосе Бургер“, на Цариградско. Какво ти се яде днес?',
    again: 'Нещо друго да добавя?',
    poor: 'Хм, не стигат парите. Детското меню е по-евтино, ако искаш.',
    bye: 'Заповядай, поръчката идва след минутка. Приятен апетит!',
    groups: SHOSE_GROUPS,
    items: SHOSE_MENU,
  },
];

export const SHOP_BY_ID: Record<string, ShopDef> = Object.fromEntries(SHOPS.map((s) => [s.id, s]));
