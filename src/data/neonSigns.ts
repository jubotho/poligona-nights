import type { Tint } from './look';

/**
 * NEON SIGNS — what the neon over a real place of the map says by night, by the kind the map
 * gives the place (OpenStreetMap's `shop`, `amenity`… value: `Landmark.kind`), and in which
 * colour of the palette. One word of at most eight letters: they hang stacked, one under
 * another. A kind that is not here has no sign. How they hang and glow: `LOOK.signs`.
 */
export interface NeonSign {
  kinds: string[];
  text: string;
  tint: Tint;
}

export const NEON_SIGNS: NeonSign[] = [
  { kinds: ['pharmacy', 'chemist'], text: 'АПТЕКА', tint: 'cyan' },
  { kinds: ['restaurant', 'food_court'], text: 'КРЪЧМА', tint: 'amber' },
  { kinds: ['fast_food'], text: 'ДЮНЕР', tint: 'amber' },
  { kinds: ['cafe'], text: 'КАФЕ', tint: 'magenta' },
  { kinds: ['bar', 'pub', 'nightclub', 'alcohol'], text: 'БАР', tint: 'magenta' },
  { kinds: ['bank', 'atm'], text: 'БАНКА', tint: 'cyan' },
  { kinds: ['money_lender', 'payment_centre'], text: 'КРЕДИТ', tint: 'amber' },
  { kinds: ['pawnbroker'], text: 'ЗАЛОГ', tint: 'amber' },
  { kinds: ['bureau_de_change'], text: 'ЧЕЙНДЖ', tint: 'cyan' },
  { kinds: ['casino', 'lottery'], text: 'ТОТО', tint: 'magenta' },
  { kinds: ['convenience', 'supermarket', 'kiosk'], text: 'НОН-СТОП', tint: 'cyan' },
  { kinds: ['bakery', 'pastry'], text: 'БАНИЧКИ', tint: 'amber' },
  { kinds: ['butcher'], text: 'МЕСО', tint: 'magenta' },
  { kinds: ['hairdresser', 'beauty', 'cosmetics', 'massage'], text: 'САЛОН', tint: 'magenta' },
  { kinds: ['clothes', 'shoes', 'leather'], text: 'МОДА', tint: 'violet' },
  { kinds: ['jewelry'], text: 'ЗЛАТО', tint: 'amber' },
  { kinds: ['electronics', 'telecommunication', 'it', 'mobile_phone'], text: 'GSM', tint: 'cyan' },
  { kinds: ['car_repair', 'car_parts', 'car', 'tyres'], text: 'СЕРВИЗ', tint: 'amber' },
  { kinds: ['car_wash'], text: 'МИВКА', tint: 'cyan' },
  { kinds: ['fuel', 'charging_station'], text: 'БЕНЗИН', tint: 'magenta' },
  { kinds: ['hotel', 'hostel', 'guest_house'], text: 'ХОТЕЛ', tint: 'violet' },
  { kinds: ['dentist'], text: 'ЗЪБИ', tint: 'cyan' },
  { kinds: ['optician'], text: 'ОЧИЛА', tint: 'violet' },
  { kinds: ['fitness_centre', 'sports_centre', 'nutrition_supplements'], text: 'ФИТНЕС', tint: 'cyan' },
  { kinds: ['florist'], text: 'ЦВЕТЯ', tint: 'magenta' },
  { kinds: ['post_office', 'parcel_locker'], text: 'ПОЩА', tint: 'amber' },
  { kinds: ['books', 'library'], text: 'КНИГИ', tint: 'violet' },
  { kinds: ['pet', 'veterinary'], text: 'ЗОО', tint: 'cyan' },
];
