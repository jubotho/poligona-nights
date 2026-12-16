/**
 * PLACE KINDS — what a mapped place is, as the player reads it and as jobs ask for it.
 * Keyed by the OSM value that gives a place its kind (`amenity=pharmacy` → `pharmacy`,
 * `shop=clothes` → `clothes`, a named bus stop → `bus_stop`; see `world/OsmParser.ts`).
 *
 * - `word`: the Bulgarian noun put before the place's own name (`аптека „Зора“`); a
 *   name that already says it is left alone (`world/Places.ts`).
 * - `group`: kinds that serve alike, for the places import (`docs/tasks/places-import.md`)
 *   and for jobs that ask for "any food" or "any shop".
 * - `avoid`: never a place a job sends someone to (a peaceful game, for children too).
 *
 * Blocks, named buildings and nameless `place`s have no word: their name is enough.
 * Every kind on the baked map is listed in `docs/places-inventory.md`.
 */
export type PlaceGroup =
  | 'food' | 'shop' | 'health' | 'pet' | 'money' | 'post' | 'transport' | 'car' | 'service'
  | 'office' | 'education' | 'leisure' | 'sight' | 'stay' | 'public' | 'area' | 'other';

export interface PlaceKind {
  word: string;
  group: PlaceGroup;
  avoid?: true;
}

const k = (word: string, group: PlaceGroup, avoid?: true): PlaceKind => (avoid ? { word, group, avoid } : { word, group });

export const PLACE_KINDS: Record<string, PlaceKind> = {
  // ---- food and drink
  restaurant: k('ресторант', 'food'),
  fast_food: k('закусвалня', 'food'),
  cafe: k('кафе', 'food'),
  bar: k('бар', 'food'),
  food_court: k('зала за хранене', 'food'),
  bakery: k('фурна', 'food'),
  pastry: k('сладкарница', 'food'),
  confectionery: k('магазин за сладкиши', 'food'),
  chocolate: k('шоколадов магазин', 'food'),
  ice_cream: k('сладоледена къща', 'food'),
  coffee: k('магазин за кафе', 'food'),
  butcher: k('месарница', 'food'),
  dairy: k('млекарница', 'food'),
  seafood: k('рибарник', 'food'),
  nuts: k('магазин за ядки', 'food'),
  health_food: k('био магазин', 'food'),
  greengrocer: k('плод и зеленчук', 'food'),
  marketplace: k('пазар', 'food'),

  // ---- shops
  supermarket: k('магазин', 'shop'),
  convenience: k('магазин', 'shop'),
  general: k('магазин', 'shop'),
  variety_store: k('магазин', 'shop'),
  yes: k('магазин', 'shop'),
  kiosk: k('будка', 'shop'),
  newsagent: k('будка за вестници', 'shop'),
  beverages: k('магазин за напитки', 'shop'),
  alcohol: k('магазин за напитки', 'shop'),
  tobacco: k('тютюнев магазин', 'shop', true),
  clothes: k('магазин за дрехи', 'shop'),
  shoes: k('магазин за обувки', 'shop'),
  fashion_accessories: k('магазин за аксесоари', 'shop'),
  leather: k('магазин за кожени изделия', 'shop'),
  jewelry: k('бижутерия', 'shop'),
  watches: k('часовникарски магазин', 'shop'),
  beauty: k('салон за красота', 'service'),
  cosmetics: k('магазин за козметика', 'shop'),
  perfumery: k('парфюмерия', 'shop'),
  chemist: k('дрогерия', 'shop'),
  gift: k('магазин за подаръци', 'shop'),
  toys: k('магазин за играчки', 'shop'),
  games: k('магазин за игри', 'shop'),
  baby_goods: k('бебешки магазин', 'shop'),
  books: k('книжарница', 'shop'),
  stationery: k('книжарница', 'shop'),
  printer_ink: k('магазин за тонери', 'shop'),
  electronics: k('магазин за техника', 'shop'),
  computer: k('компютърен магазин', 'shop'),
  mobile_phone_accessories: k('магазин за телефони', 'shop'),
  appliance: k('магазин за уреди', 'shop'),
  business_machines: k('магазин за офис техника', 'shop'),
  houseware: k('магазин за домакински стоки', 'shop'),
  household_linen: k('магазин за спално бельо', 'shop'),
  bed: k('магазин за матраци', 'shop'),
  furniture: k('мебелен магазин', 'shop'),
  kitchen: k('магазин за кухни', 'shop'),
  bathroom_furnishing: k('магазин за баня', 'shop'),
  interior_decoration: k('магазин за декорация', 'shop'),
  lighting: k('магазин за осветление', 'shop'),
  doors: k('магазин за врати', 'shop'),
  flooring: k('магазин за подови настилки', 'shop'),
  paint: k('магазин за бои', 'shop'),
  hardware: k('железария', 'shop'),
  doityourself: k('строителен магазин', 'shop'),
  electrical: k('магазин за електроматериали', 'shop'),
  hvac: k('магазин за климатици', 'shop'),
  machinery: k('магазин за машини', 'shop'),
  cleaning_supplies: k('магазин за почистване', 'shop'),
  gas: k('магазин за газ', 'shop'),
  bbq: k('магазин за барбекю', 'shop'),
  florist: k('цветарски магазин', 'shop'),
  pet: k('зоомагазин', 'pet'),
  sports: k('спортен магазин', 'shop'),
  bicycle: k('магазин за колела', 'shop'),
  fishing: k('магазин за риболов', 'shop'),
  musical_instrument: k('магазин за музикални инструменти', 'shop'),
  antiques: k('антикварен магазин', 'shop'),
  nutrition_supplements: k('магазин за хранителни добавки', 'shop'),
  ticket: k('каса за билети', 'shop'),
  outpost: k('пункт за поръчки', 'shop'),
  trade: k('търговска база', 'shop'),
  vending_machine: k('автомат', 'shop'),
  erotic: k('магазин', 'shop', true),
  weapons: k('магазин', 'shop', true),
  vacant: k('празен магазин', 'other', true),

  // ---- health and pets
  pharmacy: k('аптека', 'health'),
  hospital: k('болница', 'health'),
  clinic: k('клиника', 'health'),
  doctors: k('лекарски кабинет', 'health'),
  dentist: k('зъболекарски кабинет', 'health'),
  optician: k('оптика', 'health'),
  medical_supply: k('магазин за медицински стоки', 'health'),
  veterinary: k('ветеринарна клиника', 'pet'),

  // ---- money
  bank: k('банка', 'money'),
  atm: k('банкомат', 'money'),
  payment_centre: k('каса за плащане', 'money'),
  bureau_de_change: k('обменно бюро', 'money'),
  money_lender: k('кредитен офис', 'money', true),
  pawnbroker: k('заложна къща', 'money', true),
  lottery: k('лотариен пункт', 'money', true),
  casino: k('казино', 'leisure', true),
  gambling: k('игрална зала', 'leisure', true),

  // ---- post, parcels, transport
  post_office: k('офис', 'post'),
  parcel_locker: k('автомат', 'post'),
  post_box: k('пощенска кутия', 'post'),
  bus_stop: k('спирка', 'transport'),

  // ---- cars
  fuel: k('бензиностанция', 'car'),
  charging_station: k('зарядна станция', 'car'),
  car_wash: k('автомивка', 'car'),
  car_repair: k('автосервиз', 'car'),
  car_parts: k('магазин за авточасти', 'car'),
  tyres: k('вулканизатор', 'car'),
  car: k('автокъща', 'car'),
  car_rental: k('коли под наем', 'car'),
  motorcycle: k('магазин за мотори', 'car'),
  parking: k('паркинг', 'car'),

  // ---- services
  hairdresser: k('фризьор', 'service'),
  massage: k('масажно студио', 'service'),
  dry_cleaning: k('химическо чистене', 'service'),
  laundry: k('пералня', 'service'),
  tailor: k('шивашко ателие', 'service'),
  photo: k('фотостудио', 'service'),
  copyshop: k('копирен център', 'service'),
  glaziery: k('стъкларска работилница', 'service'),
  toolmaker: k('работилница', 'service'),
  tool_hire: k('инструменти под наем', 'service'),
  funeral_directors: k('погребално бюро', 'service', true),

  // ---- offices
  company: k('фирма', 'office'),
  it: k('фирма', 'office'),
  consulting: k('фирма', 'office'),
  telecommunication: k('фирма', 'office'),
  financial: k('финансова фирма', 'office'),
  engineer: k('инженерна фирма', 'office'),
  property_management: k('фирма', 'office'),
  moving_company: k('фирма за преместване', 'office'),
  research: k('институт', 'office'),
  insurance: k('застрахователен офис', 'office'),
  accountant: k('счетоводна кантора', 'office'),
  lawyer: k('адвокатска кантора', 'office'),
  translator: k('преводаческа агенция', 'office'),
  travel_agency: k('туристическа агенция', 'office'),
  estate_agent: k('агенция за имоти', 'office'),
  publisher: k('издателство', 'office'),
  government: k('държавна институция', 'public'),
  military: k('военна институция', 'public', true),

  // ---- learning
  kindergarten: k('детска градина', 'education'),
  school: k('училище', 'education'),
  prep_school: k('школа', 'education'),
  language_school: k('езикова школа', 'education'),
  training: k('учебен център', 'education'),
  education: k('учебен център', 'education'),
  childcare: k('детски център', 'education'),
  university: k('университет', 'education'),
  library: k('библиотека', 'education'),

  // ---- fun and sport
  fitness_centre: k('фитнес', 'leisure'),
  sports_centre: k('спортен център', 'leisure'),
  sport_centre: k('спортен център', 'leisure'),
  swimming_pool: k('басейн', 'leisure'),
  dance: k('школа по танци', 'leisure'),
  escape_game: k('ескейп стая', 'leisure'),
  amusement_arcade: k('зала за игри', 'leisure'),
  salt_room: k('солна стая', 'leisure'),
  public_bath: k('баня', 'leisure'),
  playground: k('детска площадка', 'leisure'),
  cinema: k('кино', 'leisure'),
  concert_hall: k('концертна зала', 'leisure'),
  events_venue: k('зала за събития', 'leisure'),

  // ---- sights and stays
  museum: k('музей', 'sight'),
  artwork: k('арт обект', 'sight'),
  hotel: k('хотел', 'stay'),
  guest_house: k('къща за гости', 'stay'),

  // ---- the street
  community_centre: k('читалище', 'public'),
  recycling: k('точка за рециклиране', 'public'),
  drinking_water: k('чешма', 'public'),
  toilets: k('тоалетна', 'public'),
  bench: k('пейка', 'public'),
  waste_disposal: k('контейнер', 'public'),
  square: k('площад', 'area'),
  suburb: k('квартал', 'area'),
  neighbourhood: k('квартал', 'area'),

  // ---- more kinds the places store finds (scripts/places/, every OSM tag of the area)
  platform: k('спирка', 'transport'),
  station: k('станция', 'transport'),
  laboratory: k('лаборатория', 'health'),
  centre: k('медицински център', 'health'),
  blood_donation: k('кръводарителен център', 'health'),
  sample_collection: k('пункт за кръвни проби', 'health'),
  physiotherapist: k('физиотерапия', 'health'),
  mall: k('мол', 'shop'),
  garden_centre: k('градински център', 'shop'),
  laboratory_consumables: k('магазин за лабораторни консумативи', 'shop'),
  winery: k('винарска изба', 'food'),
  outdoor_seating: k('лятна градина', 'food'),
  electronics_repair: k('сервиз за техника', 'service'),
  key_cutter: k('ключар', 'service'),
  locksmith: k('ключар', 'service'),
  floorer: k('майстор на подове', 'service'),
  parquet_layer: k('паркетист', 'service'),
  research_institute: k('научен институт', 'office'),
  heating_utility: k('топлофикация', 'office'),
  diplomatic: k('посолство', 'public'),
  townhall: k('кметство', 'public'),
  police: k('полиция', 'public'),
  place_of_worship: k('храм', 'sight'),
  park: k('парк', 'leisure'),
  stadium: k('стадион', 'leisure'),
  trampoline_park: k('батутен парк', 'leisure'),
  apartment: k('апартамент под наем', 'stay'),
  manufacturer: k('производител', 'office'),
  wholesale: k('търговия на едро', 'shop'),
  association: k('сдружение', 'office'),
  ngo: k('организация', 'office'),
  construction_company: k('строителна фирма', 'office'),
  logistics: k('транспортна фирма', 'office'),
  business_centre: k('бизнес център', 'office'),
  coworking_space: k('споделен офис', 'office'),
  storage_rental: k('склад под наем', 'service'),
  plumber: k('водопроводчик', 'service'),
  electrician: k('електротехник', 'service'),
  roofer: k('покривна фирма', 'service'),
  studio: k('студио', 'service'),
  caterer: k('кетъринг', 'food'),
  pet_grooming: k('салон за домашни любимци', 'pet'),
  sports_school: k('спортна школа', 'leisure'),
  pitch: k('игрище', 'leisure'),
  garden: k('градина', 'leisure'),
  attraction: k('забележителност', 'sight'),
  tram_stop: k('спирка', 'transport'),
  taxi: k('такси', 'transport'),
};

/** The kinds of one group that a job may send someone to. */
export const kindsOf = (...groups: PlaceGroup[]): string[] =>
  Object.keys(PLACE_KINDS).filter((id) => groups.includes(PLACE_KINDS[id]!.group) && !PLACE_KINDS[id]!.avoid);
