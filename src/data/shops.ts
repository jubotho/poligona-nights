import type { AnchorSpec } from '../world/WorldMap';
import type { Action } from './actions';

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
  bye: string;
  /** `icon`: the food a restaurant's menu board draws for the group. */
  groups: { id: string; label: string; line: string; icon?: FoodIcon }[];
  items: ShopItem[];
}

/** Bought cars wait parked by the kerb in front of Пламен's shop. */
const PLAMEN_KERB: AnchorSpec = { kind: 'landmark', name: 'Марвик', snap: 'park', fallback: { kind: 'rel', u: 0.4, v: 0.3, snap: 'park' } };
const car = (vehicle: string, label: string, price: number): ShopItem => ({
  id: 'car_' + vehicle, group: 'cars', label, price,
  action: { do: 'giveVehicle', vehicle, at: PLAMEN_KERB },
  line: 'Ето ти ключовете! Паркирах я отвън, до бордюра пред магазина. Карай я със здраве.',
});

export const SHOPS: ShopDef[] = [
  {
    id: 'plamen',
    seller: 'plamen',
    greeting: 'Здрасти, комшу! Миро вече го няма, сега аз държа магазина. Има всичко: коли, поправки, животи. Какво ще бъде?',
    again: 'Друго нещо, комшу?',
    poor: 'Ех, не ти стигат парите. Мини пак, като изкараш нещо — тук съм до късно.',
    bye: 'Хайде, със здраве! И внимавай на Цариградско.',
    groups: [
      { id: 'cars', label: 'Коли', line: 'Колите са отвън, ключовете са тук, на таблото. Коя да е?' },
      { id: 'repair', label: 'Поправки', line: 'Моят човек от сервиза ще отиде до колата ти, където и да си я оставил.' },
      { id: 'lives', label: 'Животи', line: 'Аптечка или застраховка? И двете са за по-сигурно.' },
    ],
    items: [
      car('yaris', 'Toyota Yaris', 1500),
      car('golf', 'Volkswagen Golf', 2400),
      car('octavia', 'Škoda Octavia', 3200),
      car('tucson', 'Hyundai Tucson', 4500),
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
        id: 'insurance', group: 'lives', label: 'Застраховка — болницата е безплатна', price: 400,
        action: { do: 'insure', times: 1 },
        line: 'Подпиши тук. Следващия път в болницата не плащаш нищо.',
      },
    ],
  },
];

export const SHOP_BY_ID: Record<string, ShopDef> = Object.fromEntries(SHOPS.map((s) => [s.id, s]));
