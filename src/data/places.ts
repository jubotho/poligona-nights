import type { PlaceGroup } from './placeKinds';

/**
 * The places store: every real place of the played area, imported once on our server
 * (`npm run fetch-places`, scripts/places/) from OpenStreetMap, Google Places and
 * Wikimedia Commons, kept in SQLite and served at `/api/places/...` (server/places.ts)
 * with its photos at `/photos/...`. What a place is called in Bulgarian: `BRAND_NAMES`
 * here, the reading of Latin names in `world/translit.ts`, the word for its kind in
 * `placeKinds.ts`.
 */

/** How the import behaves; the money side is `GOOGLE_PRICES`. */
export const PLACES_IMPORT = {
  /** OSM keys that make a point or way a place, in the order that decides its kind. */
  kindKeys: ['amenity', 'shop', 'office', 'tourism', 'leisure', 'craft', 'healthcare', 'highway', 'public_transport'],
  /** Kinds that are not a place of their own (a stop's pole on the road, a stop's grouping). */
  skipKinds: ['stop_position', 'stop_area', 'stop_area_group'],
  /** An OSM and a Google place are one when this close (and their names agree). */
  matchMeters: 40,
  /** Up to this far, a pair whose names agree goes to the review list instead. */
  reviewMeters: 80,
  /** Google's search grid: cells start this wide and split in four while full… */
  gridMeters: 600,
  /** …down to this; a full cell this small is kept as it is. */
  gridMinMeters: 75,
  /** A Text Search for an OSM place Google's grid did not match looks this far around it. */
  findMeters: 60,
  /** A record older than this is asked again on a refresh run (`--refresh`). */
  refreshMonths: 6,
  /** Photos fetched per place (the first is the one a job shows). */
  photosPerPlace: 1,
  /** The width a chain's logo (its brand's Wikidata logo) is kept at, WebP. */
  logoWidth: 256,
  /** Widths each photo is resized to, WebP. */
  photoWidths: [320, 1024],
  /** The width the original is asked for (what is kept in S3). */
  photoOriginalWidth: 2048,
  /**
   * Google's own places (those OSM does not have) are paid for in this order of their
   * kind group (then nearest the home district first), while the month's money lasts.
   */
  googleOrder: ['food', 'shop', 'health', 'service', 'leisure', 'sight', 'pet', 'car', 'money', 'post', 'education', 'stay', 'public', 'transport', 'office'],
  /** Calls per run when `--budget` is not given (all sources together). */
  defaultBudget: 4000,
  /** What a month of Google calls may cost above the free calls, in dollars (`--dollars`). */
  monthDollars: 20,
  /** Pause between two calls to one source, ms (Overpass: between two pieces of the city). */
  gapMs: { overpass: 10_000, google: 120, commons: 500 },
  /** A piece of the city no Overpass server gives is asked of them all once more after this, ms. */
  overpassRetryMs: 60_000,
} as const;

/**
 * Google Places (New), what each call we make costs: free calls a month, then dollars
 * per 1000. The field mask of a call decides its SKU, so each call asks only for fields
 * of the SKU named here (scripts/places/google.ts).
 */
export const GOOGLE_PRICES = {
  /** Nearby Search Pro: id, name, location, types, photos. */
  nearby: { free: 5000, per1000: 32 },
  /** Text Search Pro: the same fields, for one OSM place the grid missed. */
  text: { free: 5000, per1000: 32 },
  /** Place Details Enterprise: hours, phone, website, rating, price. */
  details: { free: 1000, per1000: 20 },
  /** Place Photos: one photo. */
  photo: { free: 1000, per1000: 7 },
} as const;

export type GoogleSku = keyof typeof GOOGLE_PRICES;

/**
 * Google's types by kind group (`PlaceGroup` of `placeKinds.ts`, which gives each OSM
 * kind its group): an OSM place and a Google place match only within one group.
 */
export const GOOGLE_GROUPS: Partial<Record<PlaceGroup, string[]>> = {
  food: [
    'restaurant', 'food', 'cafe', 'bar', 'bakery', 'meal_takeaway', 'meal_delivery', 'night_club', 'coffee_shop', 'pizza_restaurant',
    'fast_food_restaurant', 'ice_cream_shop', 'confectionery', 'dessert_shop', 'pub', 'sandwich_shop', 'bar_and_grill', 'cafeteria',
    'food_court', 'steak_house', 'brunch_restaurant', 'breakfast_restaurant', 'hamburger_restaurant', 'chinese_restaurant',
    'italian_restaurant', 'mediterranean_restaurant', 'greek_restaurant', 'turkish_restaurant', 'sushi_restaurant', 'japanese_restaurant',
    'wine_bar', 'tea_house', 'donut_shop', 'bagel_shop', 'juice_shop', 'chocolate_shop', 'candy_store', 'dessert_restaurant',
    'fine_dining_restaurant', 'seafood_restaurant', 'vegan_restaurant', 'vegetarian_restaurant', 'butcher_shop', 'market', 'food_store',
  ],
  shop: [
    'store', 'grocery_store', 'supermarket', 'convenience_store', 'clothing_store', 'shoe_store', 'electronics_store', 'furniture_store',
    'hardware_store', 'home_goods_store', 'jewelry_store', 'liquor_store', 'book_store', 'florist', 'bicycle_store', 'cell_phone_store',
    'department_store', 'discount_store', 'shopping_mall', 'sporting_goods_store', 'gift_shop', 'cosmetics_store',
    'home_improvement_store', 'wholesaler', 'asian_grocery_store', 'warehouse_store', 'beauty_supply_store', 'drugstore', 'food_store',
  ],
  health: ['pharmacy', 'drugstore', 'doctor', 'dentist', 'dental_clinic', 'hospital', 'medical_lab', 'physiotherapist', 'health', 'medical_clinic', 'chiropractor', 'medical_center', 'optician'],
  pet: ['pet_store', 'veterinary_care'],
  money: ['bank', 'atm', 'finance', 'insurance_agency'],
  post: ['post_office', 'courier_service'],
  transport: ['bus_station', 'bus_stop', 'transit_station', 'subway_station', 'taxi_stand', 'light_rail_station', 'train_station'],
  car: ['gas_station', 'electric_vehicle_charging_station', 'car_wash', 'car_repair', 'car_dealer', 'car_rental', 'parking', 'tire_shop', 'auto_parts_store'],
  service: [
    'hair_care', 'hair_salon', 'beauty_salon', 'barber_shop', 'nail_salon', 'spa', 'massage', 'tanning_studio', 'beautician',
    'makeup_artist', 'skin_care_clinic', 'laundry', 'dry_cleaner', 'tailor', 'locksmith', 'photographer', 'electrician', 'plumber',
  ],
  office: ['corporate_office', 'real_estate_agency', 'lawyer', 'travel_agency', 'consultant', 'telecommunications_service_provider', 'employment_agency', 'coworking_space', 'insurance_agency', 'accounting'],
  education: ['school', 'primary_school', 'secondary_school', 'university', 'library', 'preschool', 'child_care_agency', 'driving_school', 'educational_institution', 'language_school'],
  leisure: [
    'gym', 'fitness_center', 'sports_club', 'sports_complex', 'stadium', 'swimming_pool', 'yoga_studio', 'athletic_field',
    'sports_activity_location', 'dance_hall', 'playground', 'park', 'movie_theater', 'event_venue', 'amusement_center', 'bowling_alley',
  ],
  sight: ['museum', 'art_gallery', 'tourist_attraction', 'monument', 'historical_landmark', 'church', 'place_of_worship', 'performing_arts_theater'],
  stay: ['lodging', 'hotel', 'hostel', 'guest_house', 'motel', 'bed_and_breakfast', 'extended_stay_hotel', 'private_guest_room'],
  public: ['police', 'fire_station', 'city_hall', 'courthouse', 'local_government_office', 'cultural_center', 'community_center', 'embassy', 'government_office'],
};

/**
 * The OSM kind (a key of `PLACE_KINDS`) a place only Google knows is taken for: its
 * first type found here, else `place`.
 */
export const GOOGLE_KINDS: Record<string, string> = {
  restaurant: 'restaurant', pizza_restaurant: 'restaurant', steak_house: 'restaurant', fine_dining_restaurant: 'restaurant',
  bar_and_grill: 'restaurant', fast_food_restaurant: 'fast_food', hamburger_restaurant: 'fast_food', meal_takeaway: 'fast_food',
  sandwich_shop: 'fast_food', cafe: 'cafe', coffee_shop: 'cafe', tea_house: 'cafe', bar: 'bar', pub: 'bar', wine_bar: 'bar',
  night_club: 'bar', bakery: 'bakery', ice_cream_shop: 'ice_cream', dessert_shop: 'pastry', confectionery: 'confectionery',
  chocolate_shop: 'chocolate', butcher_shop: 'butcher', market: 'marketplace', supermarket: 'supermarket',
  grocery_store: 'convenience', convenience_store: 'convenience', food_store: 'convenience', liquor_store: 'alcohol',
  clothing_store: 'clothes', shoe_store: 'shoes', electronics_store: 'electronics', cell_phone_store: 'mobile_phone_accessories',
  furniture_store: 'furniture', hardware_store: 'hardware', home_goods_store: 'houseware', home_improvement_store: 'doityourself',
  jewelry_store: 'jewelry', pet_store: 'pet', book_store: 'books', florist: 'florist', bicycle_store: 'bicycle',
  auto_parts_store: 'car_parts', sporting_goods_store: 'sports', gift_shop: 'gift', cosmetics_store: 'cosmetics',
  beauty_supply_store: 'cosmetics', drugstore: 'chemist', store: 'yes', pharmacy: 'pharmacy', doctor: 'doctors',
  dentist: 'dentist', dental_clinic: 'dentist', hospital: 'hospital', medical_clinic: 'clinic', medical_center: 'clinic',
  optician: 'optician', veterinary_care: 'veterinary', bank: 'bank', atm: 'atm', insurance_agency: 'insurance',
  accounting: 'accountant', post_office: 'post_office', courier_service: 'post_office', gas_station: 'fuel',
  electric_vehicle_charging_station: 'charging_station', car_wash: 'car_wash', car_repair: 'car_repair', car_dealer: 'car',
  car_rental: 'car_rental', tire_shop: 'tyres', parking: 'parking', hair_care: 'hairdresser', hair_salon: 'hairdresser',
  barber_shop: 'hairdresser', beauty_salon: 'beauty', nail_salon: 'beauty', beautician: 'beauty', spa: 'beauty',
  massage: 'massage', laundry: 'laundry', dry_cleaner: 'dry_cleaning', tailor: 'tailor', photographer: 'photo',
  gym: 'fitness_centre', fitness_center: 'fitness_centre', yoga_studio: 'fitness_centre', sports_club: 'sports_centre',
  sports_complex: 'sports_centre', swimming_pool: 'swimming_pool', dance_hall: 'dance', playground: 'playground',
  movie_theater: 'cinema', event_venue: 'events_venue', amusement_center: 'amusement_arcade', school: 'school',
  primary_school: 'school', secondary_school: 'school', university: 'university', library: 'library',
  preschool: 'kindergarten', child_care_agency: 'childcare', language_school: 'language_school', driving_school: 'training',
  educational_institution: 'education', hotel: 'hotel', motel: 'hotel', guest_house: 'guest_house',
  bed_and_breakfast: 'guest_house', museum: 'museum', real_estate_agency: 'estate_agent', lawyer: 'lawyer',
  travel_agency: 'travel_agency', corporate_office: 'company', consultant: 'consulting',
  telecommunications_service_provider: 'telecommunication', moving_company: 'moving_company',
  community_center: 'community_centre', cultural_center: 'community_centre', local_government_office: 'government',
  city_hall: 'government', government_office: 'government', funeral_home: 'funeral_directors', casino: 'casino',
  // flats let by the night: almost every `lodging` of the district (a hotel says `hotel` first)
  private_guest_room: 'guest_house', lodging: 'apartment',
  // firms and trades, most of the district's offices
  manufacturer: 'manufacturer', wholesaler: 'wholesale', supplier: 'wholesale', finance: 'financial',
  transportation_service: 'logistics', shipping_service: 'logistics', general_contractor: 'construction_company',
  roofing_contractor: 'roofer', plumber: 'plumber', electrician: 'electrician', locksmith: 'locksmith',
  association_or_organization: 'association', non_profit_organization: 'ngo', research_institute: 'research_institute',
  academic_department: 'university', business_center: 'business_centre', coworking_space: 'coworking_space',
  storage: 'storage_rental', art_studio: 'studio', television_studio: 'studio', catering_service: 'caterer',
  meal_delivery: 'fast_food', food_delivery: 'fast_food', tanning_studio: 'beauty', pet_care: 'pet_grooming',
  medical_lab: 'laboratory', health: 'centre', taxi_service: 'taxi', chauffeur_service: 'taxi',
  // the street, sport and sights
  sports_school: 'sports_school', sports_activity_location: 'sports_centre', athletic_field: 'pitch',
  shopping_mall: 'mall', church: 'place_of_worship', place_of_worship: 'place_of_worship', park: 'park',
  garden: 'garden', tourist_attraction: 'attraction', sculpture: 'artwork', police: 'police',
  transit_station: 'station', bus_stop: 'bus_stop', transit_stop: 'bus_stop', tram_stop: 'tram_stop',
  // a firm Google knows only as one that serves (cleaning, painting, letting…)
  service: 'company',
};

/**
 * A place Google gives no kind (only `point_of_interest`) takes one from how its name,
 * read in Bulgarian, begins ("Автосервиз Иванов" → car_repair); a name with a legal form
 * in it (`READING.legalForms`, "Калиман ЕООД") is a firm. Longest beginning first.
 */
export const NAME_KINDS: Record<string, string> = {
  'магазин': 'yes', 'радио': 'studio', 'телевизия': 'studio', 'студио': 'studio', 'издателство': 'publisher',
  'барбър': 'hairdresser', 'бръснарница': 'hairdresser', 'фризьор': 'hairdresser', 'салон за красота': 'beauty',
  'йога': 'fitness_centre', 'фитнес': 'fitness_centre', 'автосервиз': 'car_repair', 'автомивка': 'car_wash',
  'счетоводн': 'accountant', 'адвокат': 'lawyer', 'кафе': 'cafe', 'ресторант': 'restaurant', 'механа': 'restaurant',
  'пицария': 'restaurant', 'бар ': 'bar', 'аптека': 'pharmacy', 'дентал': 'dentist', 'зъболекар': 'dentist',
  'стоматолог': 'dentist', 'д р ': 'doctors', 'ветеринар': 'veterinary', 'хотел': 'hotel', 'апартамент': 'apartment',
  'школа': 'education', 'училище': 'school', 'детска градина': 'kindergarten', 'детски център': 'childcare',
  'склад': 'storage_rental', 'фирма': 'company', 'строителн': 'construction_company', 'транспорт': 'logistics',
  'спедиция': 'logistics', 'недвижими имоти': 'estate_agent', 'агенция за недвижими': 'estate_agent',
  'застрахов': 'insurance', 'печатница': 'copyshop', 'посолство': 'diplomatic', 'институт': 'research_institute',
  'лаборатория': 'laboratory', 'клиника': 'clinic', 'медицински център': 'centre', 'шивашко': 'tailor',
  'ключар': 'locksmith', 'химическо чистене': 'dry_cleaning', 'пералня': 'laundry', 'цветя': 'florist',
  'цветарски': 'florist', 'фурна': 'bakery', 'пекарна': 'bakery', 'сладкарница': 'pastry', 'кетъринг': 'caterer',
  'завод': 'manufacturer', 'производств': 'manufacturer',
};

/** Google types too broad to name a kind while a narrower one is there (`service` + `real_estate_agency`). */
export const GOOGLE_BROAD_TYPES = ['service', 'store', 'health', 'finance', 'food', 'lodging', 'transit_stop', 'supplier'];

/** Google types that are not a place of their own (streets, areas, addresses): never kept. */
export const GOOGLE_SKIP_TYPES = [
  'route', 'street_address', 'premise', 'subpremise', 'political', 'locality', 'sublocality', 'sublocality_level_1',
  'neighborhood', 'postal_code', 'plus_code', 'geocode', 'intersection', 'administrative_area_level_1',
  'administrative_area_level_2', 'country', 'colloquial_area', 'apartment_building', 'apartment_complex', 'housing_complex',
  'condominium_complex',
];

/**
 * How a Latin name is read in Bulgarian (`world/translit.ts`): the official Bulgarian
 * transliteration backwards, letter groups longest first, plus English habits.
 */
export const READING = {
  rules: [
    ['sht', 'щ'], ['tch', 'ч'], ['zh', 'ж'], ['ts', 'ц'], ['tz', 'ц'], ['ch', 'ч'], ['sh', 'ш'], ['kh', 'х'],
    ['yu', 'ю'], ['ya', 'я'], ['yo', 'йо'], ['ph', 'ф'], ['th', 'т'], ['ck', 'к'], ['qu', 'кв'], ['oo', 'у'],
    ['ee', 'и'], ['a', 'а'], ['b', 'б'], ['v', 'в'], ['g', 'г'], ['d', 'д'], ['e', 'е'], ['z', 'з'], ['i', 'и'],
    ['k', 'к'], ['l', 'л'], ['m', 'м'], ['n', 'н'], ['o', 'о'], ['p', 'п'], ['r', 'р'], ['s', 'с'], ['t', 'т'],
    ['u', 'у'], ['f', 'ф'], ['h', 'х'], ['x', 'кс'], ['j', 'дж'], ['w', 'у'], ['q', 'к'],
  ] as [string, string][],
  /** `c` before e, i, y ("Celio" → Селио), else. */
  softC: 'с',
  hardC: 'к',
  /** `-ia` at a word's end ("Maria" → Мария). */
  finalIa: 'ия',
  /** `y` after a vowel or before one at the start ("Toyota"), and after a consonant ("Happy"). */
  yGlide: 'й',
  yVowel: 'и',
  /** Latin letters that look like Cyrillic ones, typed by mistake into a Cyrillic word ("Oптика"). */
  lookalike: {
    a: 'а', c: 'с', e: 'е', o: 'о', p: 'р', x: 'х', y: 'у', A: 'А', B: 'В', C: 'С', E: 'Е', H: 'Н', K: 'К', M: 'М', O: 'О', P: 'Р', T: 'Т', X: 'Х',
  } as Record<string, string>,
  /** Words left out when two names are compared (legal forms). */
  legalForms: ['еоод', 'оод', 'ад', 'ет', 'еад', 'зад', 'сд', 'кд', 'ltd', 'llc'],
};

/**
 * Names read otherwise than letter by letter (brands, mostly). Key: the Latin name,
 * lower case, as mapped; value: how a Bulgarian says it. A name's words are looked up
 * too ("Lidl Express" → "Лидл Експрес").
 */
export const BRAND_NAMES: Record<string, string> = {
  // brands and chains of the district
  "mcdonald's": 'Макдоналдс', mcdonalds: 'Макдоналдс', kfc: 'Кей Еф Си', 'burger king': 'Бургер Кинг', subway: 'Събуей',
  starbucks: 'Старбъкс', costa: 'Коста', 'costa coffee': 'Коста Кафе', "domino's": 'Доминос', dominos: 'Доминос',
  'krispy kreme': 'Криспи Крийм', hesburger: 'Хесбургер', fornetti: 'Форнети', dm: 'дм', 'dm drogerie markt': 'дм',
  lidl: 'Лидл', kaufland: 'Кауфланд', billa: 'Била', fantastico: 'Фантастико', 't market': 'Т Маркет', 't-market': 'Т Маркет',
  metro: 'Метро', cba: 'Си Би Ей', minimart: 'Минимарт', lafka: 'Лафка', inmedio: 'Инмедио', relay: 'Рилей',
  shell: 'Шел', 'shell café': 'Шел Кафе', omv: 'ОМВ', 'omv emobility': 'ОМВ еМобилити', lukoil: 'Лукойл', eko: 'ЕКО',
  petrol: 'Петрол', rompetrol: 'Ромпетрол', gazprom: 'Газпром', insaoil: 'ИнсаОйл', eldrive: 'Елдрайв', electrip: 'Електрип',
  'fines charging': 'Файнс Чарджинг', fines: 'Файнс', gigacharger: 'ГигаЧарджър', voltspot: 'ВолтСпот',
  dsk: 'ДСК', 'dsk bank': 'Банка ДСК', unicredit: 'УниКредит', 'unicredit bulbank': 'УниКредит Булбанк', postbank: 'Пощенска банка',
  fibank: 'Фибанк', 'raiffeisen bank': 'Райфайзенбанк', ubb: 'ОББ', ccb: 'ЦКБ', 'tbi bank': 'ТИ БИ АЙ Банк', allianz: 'Алианц',
  dzi: 'ДЗИ', easypay: 'ИзиПей', epay: 'ИзиПей', fastpay: 'ФастПей', tavex: 'Тавекс', 'city cash': 'Сити Кеш', citycash: 'Сити Кеш',
  'viva credit': 'Вива Кредит', 'cash credit': 'Кеш Кредит', econt: 'Еконт', speedy: 'Спиди', boxnow: 'Бокс Нау', 'box now': 'Бокс Нау',
  easybox: 'Изибокс', sameday: 'Сеймдей', 'express one': 'Експрес Уан', a1: 'А1', yettel: 'Йетел', vivacom: 'Виваком',
  telenor: 'Теленор', technopolis: 'Технополис', technomarket: 'Техномаркет', zora: 'Зора', praktiker: 'Практикер',
  'mr. bricolage': 'Мр. Бриколаж', jysk: 'Юск', ikea: 'Икеа', 'the mall': 'Дъ Мол', 'sofia ring mall': 'София Ринг Мол',
  paradise: 'Парадайс', 'paradise center': 'Парадайс Център', sopharmacy: 'Софармаси', subra: 'Субра', remedium: 'Ремедиум',
  benu: 'Бену', framar: 'Фрамар', mareshki: 'Марешки', 'orange center': 'Оранж Център', 'office 1': 'Офис 1',
  'office 1 superstore': 'Офис 1 Суперстор', 'bulgarian posts': 'Български пощи', 'sofiyska voda': 'Софийска вода',
  telepoint: 'Телепойнт', texcycle: 'ТексСайкъл', texaid: 'Тексейд', 'm-texx': 'М-Текс', huawei: 'Хуауей', samsung: 'Самсунг',
  miele: 'Миле', orange: 'Оранж', mac: 'Мак', sephora: 'Сефора', 'the body shop': 'Дъ Боди Шоп', sizeer: 'Сайзър', ccc: 'ЦЦЦ',
  'h&m': 'Ейч енд Ем', giulian: 'Джулиан', andrews: 'Андрюс', 'tommy hilfiger': 'Томи Хилфигър', guess: 'Гес', teilor: 'Тейлор',
  "women'secret": 'Уимън Сикрет', 'spa ceylon': 'Спа Цейлон', celio: 'Селио', 'lc waikiki': 'ЛС Уайкики', 'lc walkiki': 'ЛС Уайкики',
  'the north face': 'Дъ Норт Фейс', reserved: 'Ризървд', samsonite: 'Самсонайт', douglas: 'Дъглас', "marc o'polo": 'Марк О’Поло',
  'new yorker': 'Ню Йоркър', 'english home': 'Инглиш Хоум', 'u.s. polo assn.': 'Ю Ес Поло', 'tom tailor': 'Том Тейлър',
  'sport vision': 'Спорт Вижън', buzz: 'Бъз', 'under armour': 'Ъндър Армър', okaidi: 'Окайди', fjällräven: 'Фелрейвън', wmf: 'ВМФ',
  kik: 'КиК', deichmann: 'Дайхман', 'peek & cloppenburg': 'Пийк и Клопенбург', 'nine west': 'Найн Уест', skechers: 'Скечърс',
  springfield: 'Спрингфийлд', sinsay: 'Синсей', oriflame: 'Орифлейм', 'jack & jones': 'Джак и Джоунс', 'happy socks': 'Хепи Сокс',
  istyle: 'Айстайл', ciela: 'Сиела', 'bijou brigitte': 'Бижу Брижит', pandora: 'Пандора', geox: 'Геокс', intersport: 'Интерспорт',
  'sport depot': 'Спорт Депо', 'aladin foods': 'Аладин Фуудс', 'pizza lab': 'Пица Лаб', 'mr. pizza': 'Мистър Пица', happy: 'Хепи',
  'happy bar & grill': 'Хепи Бар и Грил', repeat: 'РиИйт', pulse: 'Пълс', novotel: 'Новотел', 'kärcher': 'Кърхер',
  'kärcher clean park': 'Кърхер Клийн Парк', yamaha: 'Ямаха', ford: 'Форд', 'telerik academy': 'Телерик Академи',
  playtech: 'Плейтек', winbet: 'УинБет', inbet: 'ИнБет', 'palms bet': 'Палмс Бет',
  // English words in the district's names, as Bulgarians say them
  the: 'дъ', and: 'енд', of: 'ъв', by: 'бай', my: 'май', me: 'ми', in: 'ин', mr: 'мистър', 'mr.': 'мистър', dr: 'д-р', 'dr.': 'д-р',
  ltd: 'ООД', 'ltd.': 'ООД', coffee: 'кафе', caffe: 'кафе', 'caffè': 'кафе', cafe: 'кафе', café: 'кафе', bar: 'бар', pizza: 'пица',
  pizzeria: 'пицария', grill: 'грил', shop: 'шоп', store: 'стор', superstore: 'суперстор', market: 'маркет', express: 'експрес',
  center: 'сентър', centre: 'сентър', beauty: 'бюти', care: 'кеър', studio: 'студио', fitness: 'фитнес', gym: 'джим', fit: 'фит',
  power: 'пауър', hotel: 'хотел', hostel: 'хостел', pharmacy: 'фармаси', bakery: 'бейкъри', bakers: 'бейкърс', house: 'хаус',
  home: 'хоум', club: 'клуб', garden: 'гардън', street: 'стрийт', food: 'фууд', foods: 'фуудс', lab: 'лаб', bistro: 'бистро',
  restaurant: 'ресторант', sweet: 'суийт', city: 'сити', nail: 'нейл', nails: 'нейлс', hair: 'хеър', salon: 'салон',
  service: 'сървис', services: 'сървисис', auto: 'авто', moto: 'мото', motor: 'мотор', car: 'кар', wash: 'уош', 'car wash': 'автомивка',
  repair: 'рипеър', smart: 'смарт', one: 'уан', new: 'ню', best: 'бест', body: 'боди', north: 'норт', face: 'фейс', kids: 'кидс',
  health: 'хелт', socks: 'сокс', jeans: 'джийнс', box: 'бокс', salad: 'салад', cool: 'кул', english: 'инглиш', style: 'стайл',
  sport: 'спорт', vision: 'вижън', clean: 'клийн', media: 'медия', art: 'арт', concept: 'концепт', boutique: 'бутик', gold: 'голд',
  exchange: 'ексчейндж', office: 'офис', clinic: 'клиник', dental: 'дентал', diamond: 'даймънд', room: 'рум', lash: 'лаш',
  lashes: 'лашис', brows: 'брауз', flowers: 'флауърс', flower: 'флауър', top: 'топ', light: 'лайт', design: 'дизайн',
  master: 'мастър', white: 'уайт', depot: 'депо', mega: 'мега', mall: 'мол', fresh: 'фреш', school: 'скуул', academy: 'академи',
  dance: 'денс', charging: 'чарджинг', charge: 'чардж', electro: 'електро', point: 'пойнт', trade: 'трейд', group: 'груп',
  software: 'софтуер', technologies: 'текнолоджис', solutions: 'солюшънс', europe: 'Юръп', bulgaria: 'България', sofia: 'София',
  tower: 'тауър', plaza: 'плаза', east: 'ийст', go: 'гоу', grab: 'граб', just: 'джъст', place: 'плейс', time: 'тайм', play: 'плей',
  bio: 'био', premium: 'премиум', life: 'лайф', smile: 'смайл', venue: 'веню', hunt: 'хънт', first: 'фърст', chicken: 'чикън',
  fish: 'фиш', zone: 'зоун', angel: 'ейнджъл', fire: 'файър', royal: 'роял', luxury: 'лакшъри', exclusive: 'ексклузив',
  change: 'чейндж', cash: 'кеш', credit: 'кредит', help: 'хелп', bet: 'бет', casino: 'казино', arena: 'арена', outdoor: 'аутдор',
  indoor: 'индор', parking: 'паркинг', 'parking lot': 'паркинг', parkplatz: 'паркинг', customers: 'къстъмърс', parkhaus: 'паркинг', zhk: 'жк', 'zh.k.': 'жк', underground: 'ъндърграунд', park: 'парк', wild: 'уайлд', roses: 'роузис', mouse: 'маус',
  shoe: 'шу', tires: 'тайърс', music: 'мюзик', world: 'уърлд', boxing: 'боксинг', climbing: 'клайминг', magic: 'меджик',
  land: 'ленд', stone: 'стоун', animals: 'енимълс', minutes: 'минитс', boss: 'бос', taste: 'тейст', silver: 'силвър',
  antique: 'антик', sandwiches: 'сандвичи', computers: 'компютърс', machinery: 'машинъри', practice: 'практис', burger: 'бургер',
  burgers: 'бургери', donuts: 'донъти', sushi: 'суши', wok: 'уок', beer: 'бира', wine: 'вино', kitchen: 'кичън', bowling: 'боулинг',
  tea: 'тий', eat: 'ийт', puzzle: 'пъзел', leather: 'ледър', print: 'принт', copy: 'копи', phone: 'фон', mobile: 'мобайл', tech: 'тех', 'man truck': 'МАН Трък', pet: 'пет', planet: 'планет', vet: 'вет', dent: 'дент',
  // legal forms and the district's own names as their owners spell them in Latin
  eood: 'ЕООД', ood: 'ООД', ead: 'ЕАД', ad: 'АД', et: 'ЕТ', jsc: 'АД', llc: 'ООД', inc: 'инк', 'inc.': 'инк.', limited: 'лимитид',
  mladost: 'Младост', drujba: 'Дружба', druzhba: 'Дружба', tsarigradsko: 'Цариградско', shose: 'шосе', iztok: 'Изток',
  poligona: 'Полигона', bulbank: 'Булбанк', 'western union': 'Уестърн Юниън', moneygram: 'МъниГрам', dhl: 'ДХЛ',
  'easy pay': 'ИзиПей', bosch: 'Бош', vip: 'ВИП', atm: 'АТМ', ai: 'ЕйАй', it: 'ИТ', wifi: 'уайфай',
  // more English words of the district's names (flats let by the night, firms, studios)
  apartment: 'апартамент', apartments: 'апартаменти', bedroom: 'бедрум', airport: 'еърпорт', near: 'нийр', to: 'ту',
  with: 'уит', from: 'фром', for: 'фор', your: 'йор', all: 'ол', no: 'но', at: 'ат', an: 'ан', two: 'ту', three: 'сри',
  station: 'стейшън', stations: 'стейшънс', cozy: 'кози', cosy: 'кози', modern: 'модърн', next: 'некст', free: 'фрий',
  business: 'бизнес', view: 'вю', green: 'грийн', flat: 'флет', space: 'спейс', spacious: 'спейшъс', locker: 'локър',
  rent: 'рент', rental: 'рентъл', engineering: 'инженеринг', consulting: 'консултинг', consult: 'консулт', global: 'глобъл',
  close: 'клоуз', area: 'еърия', balcony: 'балкон', system: 'систем', systems: 'системс', easy: 'изи', pay: 'пей',
  technology: 'текнолоджи', photography: 'фотографи', photo: 'фото', now: 'нау', barber: 'барбър', barbershop: 'барбършоп',
  medical: 'медикъл', med: 'мед', stop: 'стоп', non: 'нон', therapy: 'терапи', fashion: 'фешън', expo: 'експо',
  tobacco: 'тобако', alcohol: 'алкохол', sunny: 'съни', comfort: 'комфорт', digital: 'диджитъл', terrace: 'терас',
  max: 'макс', building: 'билдинг', company: 'къмпани', pro: 'про', drive: 'драйв', bulgarian: 'бългериън',
  federation: 'федерейшън', co: 'ко', broker: 'брокер', brokers: 'брокерс', private: 'прайвит', paid: 'пейд', loft: 'лофт',
  management: 'мениджмънт', rooms: 'румс', transport: 'транспорт', kilometers: 'километра', key: 'кий', stay: 'стей',
  estate: 'истейт', real: 'риъл', truck: 'трък', coworking: 'коуъркинг', hub: 'хъб', yoga: 'йога', playground: 'плейграунд',
  cars: 'карс', family: 'фемили', beyond: 'бийонд', tools: 'тулс', glow: 'глоу', skin: 'скин', mirror: 'мирър',
  project: 'проджект', homey: 'хоуми', residence: 'резидънс', international: 'интернешънъл', grand: 'гранд',
  amazing: 'амейзинг', urban: 'ърбън', natural: 'нечуръл', neo: 'нео', lake: 'лейк', spot: 'спот', pure: 'пюър',
  garage: 'гараж', travel: 'травъл', creative: 'криейтив', sky: 'скай', skyway: 'скайуей', dream: 'дрийм', wedding: 'уединг',
  infinity: 'инфинити', plus: 'плюс', solution: 'солюшън', sales: 'сейлс', gift: 'гифт', gifts: 'гифтс', finance: 'файненс',
  golden: 'голдън', publishing: 'пъблишинг', kindergarten: 'киндергартън', motors: 'моторс', automation: 'аутомейшън',
  team: 'тийм', expert: 'експерт', location: 'локейшън', security: 'секюрити', marketing: 'маркетинг',
  advertising: 'адвъртайзинг', access: 'аксес', studios: 'студиос', sports: 'спортс', gallery: 'галъри', spa: 'спа',
  level: 'левъл', air: 'еър', double: 'дабъл', single: 'сингъл', inter: 'интер', event: 'ивент', events: 'ивентс',
  district: 'дистрикт', newly: 'нюли', renovated: 'реновейтид', factory: 'фактъри', massage: 'масаж', salt: 'солт',
  tattoo: 'тату', doctor: 'доктор', american: 'американ', football: 'футбол', grooming: 'груминг', electric: 'електрик',
  live: 'лайв', handmade: 'хендмейд', high: 'хай', casa: 'каса', net: 'нет', bitcoin: 'биткойн', wellness: 'уелнес',
  image: 'имидж', label: 'лейбъл', insurance: 'иншурънс', general: 'дженерал', training: 'трейнинг',
  communications: 'комюникейшънс', dine: 'дайн', radio: 'радио', news: 'нюз', aviation: 'ейвиейшън', speak: 'спийк',
  very: 'вери', stylish: 'стайлиш', guests: 'гости', guest: 'гост', away: 'ъуей',
  creation: 'криейшън', ghost: 'гоуст', secret: 'сикрет', financial: 'файненшъл', quality: 'куолити', select: 'селект',
  excellent: 'екселънт', direct: 'директен', panoramic: 'панорамен', cargo: 'карго', trans: 'транс', welcome: 'уелкъм',
};
