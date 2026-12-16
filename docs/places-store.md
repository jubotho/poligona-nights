# The places store: what we know

Generated from the store (`places.sqlite`, built 2026-12-16 23:13 UTC by
`npm run fetch-places`, scripts/places/) for the area *Poligona and around, Sofia*. Served by our server at
`/api/places/...` and `/photos/...`. The earlier summary of the baked game map alone is
`docs/places-inventory.md`.

**6871 records**: 6152 places, 719 blocks and named buildings.

## 1. Where they come from

| sources | places |
| --- | --- |
| google | 4848 |
| osm | 675 |
| osm + google | 614 |
| osm + google + commons | 9 |
| osm + commons | 6 |

135 pairs OSM ↔ Google were unsure and are left out of the matching (the review list,
`places/review.json` beside the store).

## 2. What we know of the 6152 places

| field | places | share |
| --- | --- | --- |
| Bulgarian name read from the Latin | 2752 | 45% |
| hours (a weekly table) | 1037 | 17% |
| phone | 911 | 15% |
| website | 793 | 13% |
| e-mail | 120 | 2% |
| photo | 1013 | 16% |
| Google rating | 830 | 13% |
| price level | 145 | 2% |
| brand | 334 | 5% |
| cuisine | 45 | 1% |
| address (street and number) | 5570 | 91% |
| wheelchair | 90 | 1% |
| takeaway / delivery | 32 | 1% |
| outdoor seating | 62 | 1% |
| payment by card | 75 | 1% |
| closed, says Google | 55 | 1% |

## 3. Kinds (221)

| kind | word | places | hours | phone | photo |
| --- | --- | --- | --- | --- | --- |
| place |  | 863 | 0 | 0 | 0 |
| company | фирма | 762 | 14 | 28 | 15 |
| apartment | апартамент под наем | 229 | 0 | 0 | 0 |
| yes | магазин | 211 | 68 | 74 | 112 |
| manufacturer | производител | 173 | 15 | 22 | 16 |
| beauty | салон за красота | 154 | 28 | 18 | 18 |
| restaurant | ресторант | 139 | 118 | 100 | 108 |
| convenience | магазин | 122 | 39 | 18 | 61 |
| clothes | магазин за дрехи | 121 | 51 | 39 | 49 |
| car_repair | автосервиз | 119 | 10 | 9 | 7 |
| bus_stop | спирка | 116 | 0 | 0 | 69 |
| consulting | фирма | 115 | 1 | 3 | 1 |
| wholesale | търговия на едро | 105 | 9 | 8 | 8 |
| financial | финансова фирма | 97 | 1 | 1 | 2 |
| logistics | транспортна фирма | 93 | 1 | 1 | 1 |
| recycling | точка за рециклиране | 84 | 0 | 0 | 0 |
| fast_food | закусвалня | 71 | 49 | 33 | 40 |
| education | учебен център | 66 | 0 | 0 | 0 |
| sports_centre | спортен център | 66 | 3 | 5 | 2 |
| dentist | зъболекарски кабинет | 64 | 8 | 8 | 4 |
| doctors | лекарски кабинет | 61 | 7 | 6 | 4 |
| pharmacy | аптека | 61 | 31 | 21 | 19 |
| hairdresser | фризьор | 60 | 13 | 7 | 5 |
| atm | банкомат | 56 | 12 | 10 | 4 |
| playground | детска площадка | 55 | 0 | 0 | 0 |
| post_office | офис | 55 | 17 | 17 | 11 |
| charging_station | зарядна станция | 54 | 11 | 8 | 5 |
| clinic | клиника | 51 | 4 | 3 | 4 |
| cafe | кафе | 48 | 32 | 26 | 29 |
| electronics | магазин за техника | 43 | 24 | 25 | 25 |
| parking | паркинг | 42 | 0 | 0 | 0 |
| research | институт | 42 | 2 | 27 | 3 |
| association | сдружение | 41 | 0 | 0 | 0 |
| construction_company | строителна фирма | 41 | 3 | 3 | 4 |
| bank | банка | 39 | 20 | 12 | 11 |
| centre | медицински център | 38 | 1 | 1 | 0 |
| fitness_centre | фитнес | 36 | 7 | 7 | 5 |
| houseware | магазин за домакински стоки | 36 | 14 | 13 | 20 |
| school | училище | 36 | 5 | 11 | 9 |
| furniture | мебелен магазин | 34 | 12 | 14 | 20 |
| car_wash | автомивка | 33 | 5 | 1 | 2 |
| storage_rental | склад под наем | 33 | 1 | 2 | 2 |
| supermarket | магазин | 32 | 23 | 17 | 23 |
| bakery | фурна | 31 | 20 | 10 | 18 |
| insurance | застрахователен офис | 31 | 8 | 4 | 3 |
| telecommunication | фирма | 31 | 6 | 6 | 5 |
| car | автокъща | 30 | 3 | 3 | 2 |
| fuel | бензиностанция | 29 | 16 | 16 | 14 |
| car_parts | магазин за авточасти | 27 | 3 | 1 | 2 |
| pet | зоомагазин | 27 | 5 | 2 | 3 |
| hotel | хотел | 26 | 1 | 7 | 2 |
| estate_agent | агенция за имоти | 25 | 1 | 1 | 1 |
| research_institute | научен институт | 25 | 0 | 0 | 0 |
| kindergarten | детска градина | 24 | 3 | 10 | 4 |
| shoes | магазин за обувки | 24 | 11 | 7 | 12 |
| jewelry | бижутерия | 23 | 12 | 12 | 13 |
| books | книжарница | 22 | 11 | 11 | 12 |
| mall | мол | 22 | 8 | 7 | 8 |
| parcel_locker | автомат | 22 | 5 | 4 | 2 |
| sports_school | спортна школа | 22 | 0 | 0 | 0 |
| studio | студио | 20 | 0 | 0 | 0 |
| accountant | счетоводна кантора | 19 | 2 | 2 | 0 |
| cosmetics | магазин за козметика | 19 | 14 | 15 | 15 |
| government | държавна институция | 19 | 1 | 2 | 0 |
| station | станция | 19 | 0 | 0 | 4 |
| university | университет | 19 | 1 | 2 | 1 |
| car_rental | коли под наем | 18 | 0 | 1 | 0 |
| place_of_worship | храм | 18 | 2 | 2 | 1 |
| sports | спортен магазин | 18 | 7 | 7 | 8 |
| travel_agency | туристическа агенция | 18 | 1 | 0 | 0 |
| florist | цветарски магазин | 17 | 9 | 6 | 8 |
| childcare | детски център | 16 | 1 | 1 | 1 |
| events_venue | зала за събития | 16 | 0 | 1 | 2 |
| laboratory | лаборатория | 16 | 6 | 5 | 5 |
| pitch | игрище | 16 | 0 | 0 | 0 |
| alcohol | магазин за напитки | 15 | 7 | 3 | 9 |
| hospital | болница | 15 | 1 | 7 | 0 |
| publisher | издателство | 15 | 0 | 1 | 0 |
| tram_stop | спирка | 15 | 0 | 0 | 0 |
| guest_house | къща за гости | 14 | 0 | 0 | 0 |
| tailor | шивашко ателие | 14 | 1 | 0 | 0 |
| bar | бар | 13 | 6 | 7 | 8 |
| gift | магазин за подаръци | 13 | 5 | 7 | 5 |
| hardware | железария | 13 | 5 | 3 | 7 |
| marketplace | пазар | 13 | 9 | 7 | 3 |
| park | парк | 13 | 0 | 0 | 0 |
| amusement_arcade | зала за игри | 12 | 0 | 0 | 0 |
| butcher | месарница | 12 | 11 | 5 | 10 |
| doityourself | строителен магазин | 12 | 8 | 7 | 9 |
| it | фирма | 12 | 3 | 2 | 0 |
| massage | масажно студио | 12 | 2 | 2 | 1 |
| business_centre | бизнес център | 11 | 0 | 0 | 0 |
| chemist | дрогерия | 11 | 8 | 7 | 5 |
| coworking_space | споделен офис | 11 | 0 | 1 | 1 |
| moving_company | фирма за преместване | 11 | 0 | 0 | 0 |
| food_court | зала за хранене | 10 | 4 | 4 | 4 |
| ngo | организация | 10 | 0 | 0 | 0 |
| optician | оптика | 10 | 4 | 4 | 4 |
| pastry | сладкарница | 10 | 8 | 6 | 8 |
| payment_centre | каса за плащане | 10 | 7 | 0 | 2 |
| ticket | каса за билети | 10 | 7 | 0 | 0 |
| vending_machine | автомат | 10 | 0 | 0 | 0 |
| lawyer | адвокатска кантора | 9 | 2 | 2 | 0 |
| library | библиотека | 9 | 3 | 1 | 1 |
| pet_grooming | салон за домашни любимци | 9 | 0 | 0 | 0 |
| tyres | вулканизатор | 9 | 1 | 1 | 1 |
| garden | градина | 8 | 0 | 0 | 0 |
| police | полиция | 8 | 0 | 0 | 0 |
| taxi | такси | 8 | 0 | 0 | 0 |
| veterinary | ветеринарна клиника | 8 | 5 | 3 | 3 |
| community_centre | читалище | 7 | 4 | 3 | 2 |
| laundry | пералня | 7 | 1 | 1 | 1 |
| locksmith | ключар | 7 | 2 | 2 | 1 |
| money_lender | кредитен офис | 7 | 6 | 3 | 3 |
| plumber | водопроводчик | 7 | 0 | 0 | 0 |
| artwork | арт обект | 6 | 0 | 0 | 1 |
| attraction | забележителност | 6 | 0 | 0 | 0 |
| casino | казино | 6 | 2 | 0 | 0 |
| funeral_directors | погребално бюро | 6 | 0 | 0 | 0 |
| post_box | пощенска кутия | 6 | 0 | 0 | 0 |
| toys | магазин за играчки | 6 | 4 | 3 | 3 |
| bicycle | магазин за колела | 5 | 4 | 4 | 3 |
| electrician | електротехник | 5 | 0 | 0 | 0 |
| hvac | магазин за климатици | 5 | 2 | 1 | 1 |
| mobile_phone_accessories | магазин за телефони | 5 | 3 | 3 | 2 |
| pawnbroker | заложна къща | 5 | 2 | 0 | 0 |
| roofer | покривна фирма | 5 | 0 | 0 | 0 |
| caterer | кетъринг | 4 | 1 | 1 | 1 |
| dairy | млекарница | 4 | 3 | 0 | 2 |
| diplomatic | посолство | 4 | 1 | 3 | 1 |
| doors | магазин за врати | 4 | 2 | 1 | 1 |
| lighting | магазин за осветление | 4 | 3 | 3 | 1 |
| lottery | лотариен пункт | 4 | 0 | 0 | 0 |
| bathroom_furnishing | магазин за баня | 3 | 2 | 3 | 2 |
| bureau_de_change | обменно бюро | 3 | 1 | 1 | 0 |
| computer | компютърен магазин | 3 | 2 | 3 | 2 |
| dance | школа по танци | 3 | 1 | 1 | 1 |
| dry_cleaning | химическо чистене | 3 | 1 | 1 | 1 |
| leather | магазин за кожени изделия | 3 | 2 | 2 | 2 |
| newsagent | будка за вестници | 3 | 1 | 0 | 0 |
| nutrition_supplements | магазин за хранителни добавки | 3 | 2 | 1 | 1 |
| nuts | магазин за ядки | 3 | 3 | 2 | 2 |
| printer_ink | магазин за тонери | 3 | 3 | 1 | 1 |
| baby_goods | бебешки магазин | 2 | 2 | 1 | 1 |
| chocolate | шоколадов магазин | 2 | 1 | 0 | 1 |
| cinema | кино | 2 | 1 | 1 | 0 |
| confectionery | магазин за сладкиши | 2 | 1 | 1 | 1 |
| drinking_water | чешма | 2 | 0 | 0 | 0 |
| electronics_repair | сервиз за техника | 2 | 2 | 1 | 0 |
| engineer | инженерна фирма | 2 | 0 | 0 | 0 |
| gambling | игрална зала | 2 | 0 | 0 | 0 |
| ice_cream | сладоледена къща | 2 | 0 | 0 | 1 |
| medical_supply | магазин за медицински стоки | 2 | 2 | 1 | 1 |
| museum | музей | 2 | 1 | 1 | 0 |
| musical_instrument | магазин за музикални инструменти | 2 | 1 | 1 | 1 |
| photo | фотостудио | 2 | 2 | 1 | 0 |
| stationery | книжарница | 2 | 2 | 1 | 1 |
| swimming_pool | басейн | 2 | 1 | 1 | 1 |
| tobacco | тютюнев магазин | 2 | 1 | 1 | 1 |
| trade | търговска база | 2 | 1 | 2 | 1 |
| watches | часовникарски магазин | 2 | 1 | 1 | 1 |
| antiques | антикварен магазин | 1 | 1 | 1 | 1 |
| appliance | магазин за уреди | 1 | 1 | 1 | 1 |
| bbq | магазин за барбекю | 1 | 0 | 0 | 0 |
| bed | магазин за матраци | 1 | 1 | 1 | 1 |
| beverages | магазин за напитки | 1 | 1 | 1 | 0 |
| blood_donation | кръводарителен център | 1 | 0 | 0 | 0 |
| business_machines | магазин за офис техника | 1 | 0 | 1 | 0 |
| cleaning_supplies | магазин за почистване | 1 | 1 | 1 | 1 |
| coffee | магазин за кафе | 1 | 0 | 0 | 0 |
| concert_hall | концертна зала | 1 | 0 | 1 | 0 |
| copyshop | копирен център | 1 | 1 | 1 | 0 |
| electrical | магазин за електроматериали | 1 | 1 | 1 | 1 |
| erotic | магазин | 1 | 1 | 0 | 0 |
| escape_game | ескейп стая | 1 | 1 | 1 | 1 |
| fashion_accessories | магазин за аксесоари | 1 | 1 | 0 | 0 |
| fishing | магазин за риболов | 1 | 1 | 1 | 1 |
| floorer | майстор на подове | 1 | 0 | 1 | 0 |
| flooring | магазин за подови настилки | 1 | 1 | 1 | 1 |
| games | магазин за игри | 1 | 1 | 1 | 1 |
| garden_centre | градински център | 1 | 1 | 1 | 0 |
| gas | магазин за газ | 1 | 1 | 0 | 0 |
| general | магазин | 1 | 0 | 0 | 0 |
| glaziery | стъкларска работилница | 1 | 1 | 0 | 0 |
| health_food | био магазин | 1 | 0 | 0 | 0 |
| heating_utility | топлофикация | 1 | 1 | 0 | 0 |
| household_linen | магазин за спално бельо | 1 | 1 | 0 | 1 |
| interior_decoration | магазин за декорация | 1 | 0 | 0 | 0 |
| key_cutter | ключар | 1 | 1 | 1 | 1 |
| kiosk | будка | 1 | 1 | 0 | 0 |
| kitchen | магазин за кухни | 1 | 1 | 1 | 1 |
| laboratory_consumables | магазин за лабораторни консумативи | 1 | 1 | 1 | 1 |
| language_school | езикова школа | 1 | 1 | 1 | 1 |
| machinery | магазин за машини | 1 | 1 | 0 | 0 |
| military | военна институция | 1 | 0 | 1 | 0 |
| motorcycle | магазин за мотори | 1 | 0 | 1 | 0 |
| outdoor_seating | лятна градина | 1 | 0 | 0 | 0 |
| outpost | пункт за поръчки | 1 | 1 | 1 | 0 |
| paint | магазин за бои | 1 | 1 | 0 | 1 |
| parquet_layer | паркетист | 1 | 1 | 1 | 0 |
| perfumery | парфюмерия | 1 | 0 | 0 | 0 |
| physiotherapist | физиотерапия | 1 | 0 | 0 | 0 |
| prep_school | школа | 1 | 0 | 0 | 0 |
| property_management | фирма | 1 | 1 | 1 | 1 |
| public_bath | баня | 1 | 1 | 1 | 1 |
| salt_room | солна стая | 1 | 0 | 0 | 0 |
| sample_collection | пункт за кръвни проби | 1 | 1 | 1 | 1 |
| seafood | рибарник | 1 | 1 | 0 | 0 |
| sport_centre | спортен център | 1 | 0 | 0 | 0 |
| stadium | стадион | 1 | 0 | 0 | 1 |
| toilets | тоалетна | 1 | 0 | 0 | 0 |
| tool_hire | инструменти под наем | 1 | 1 | 0 | 0 |
| toolmaker | работилница | 1 | 0 | 1 | 0 |
| townhall | кметство | 1 | 1 | 1 | 1 |
| training | учебен център | 1 | 0 | 1 | 0 |
| trampoline_park | батутен парк | 1 | 1 | 1 | 1 |
| translator | преводаческа агенция | 1 | 1 | 0 | 0 |
| vacant | празен магазин | 1 | 0 | 0 | 0 |
| variety_store | магазин | 1 | 1 | 0 | 0 |
| weapons | магазин | 1 | 1 | 1 | 1 |
| winery | винарска изба | 1 | 0 | 0 | 0 |

## 4. Brands, operators, cuisines

- **Brands:** UniCredit Bulbank (12), Еконт (12), EasyPay (11), easybox (9), Postbank (9), Банка ДСК (7), ОББ (7), Box Now (6), Eldrive (6), Minimart (6), OMV (6), SOpharmacy (6), Център за градска мобилност (6), Fines Charging (5), Speedy (5), Български пощи (5), Fibank (4), SDI Broker (4), Спорт Тото (4), Централна Кооперативна Банка (4), A1 (3), Billa (3), Bodimed (3), dm (3), EKO (3), Hesburger (3), Kaufland (3), Lilly (3), Pepco (3), Shell (3), Subra (3), TBI Bank (3), Медея (3), Рамус (3), Т-Маркет (3), Фантастико (3), Art-93 (2), Cibalab (2), Electrip (2), Express One (2), H&M (2), I&G Brokers (2), inmedio (2), InsaOil (2), Joy (2), KFC (2), McDonald's (2), Mr. Almond (2), Vivacom (2), Армеец (2), Березка (2), КварталМаг (2), Лукойл (2), Петрол (2), Adidas (1), Aladin Foods (1), Altınbaş (1), Andrews (1), Benu (1), Bijou Brigitte (1)
- **Operators:** Булекопак (39), Българска академия на науките (31), Столична община (23), Екопак (20), Метрополитен (17), UniCredit Bulbank (9), TexCycle (8), Екобулпак (7), Sameday (6), Банка ДСК (5), Български пощи (5), ОББ (5), M-Texx (4), Университетска библиотека „Св. Климент Охридски“ (4), Kaufland (3), Postbank (3), Shell България ЕАД (3), БЧК (3), Пазари Север (3), Финес Енерджи ООД (3), Pen Shop Group (2), Sport Depot (2), TEXAID Bulgaria (2), Лукойл България ЕООД (2), Макдоналдс България ЕООД (2), община Младост (2), Петрол АД (2), Столичен електротранспорт (2), "Амарант-2003" ЕООД (1), "Сима" ООД (1), Accor (1), Acıbadem (1), Aladin Foods (1), ARBIKAS (1), BATM (1), Boxnow (1), Burger Group Ltd (1), Burger-In Ltd. / Сити Бургер ЕООД (1), EasyPay (1), Electro Charge (1)
- **Cuisines:** pizza (10), regional (8), burger (7), kebab (5), coffee_shop (4), chinese (3), chicken (2), italian (2), sandwich (2), balkan (1), banitsa (1), bulgarian (1), Burger (1), cake (1), chocolate (1), dessert (1), fish (1), greek (1), international (1), Kebab (1), pancake (1), salad (1), snack (1), soup (1), tea (1), turkish (1)

## 5. What it cost, and what is next

The store was gathered in December 2026: one Overpass query, then Google's grid
(nearby 1572, text 461), details 1000 and photos 1000: Google's free monthly calls
for details and photos used up, **$0** paid. Everything asked is kept in `raw/` and never
asked again; rebuilding the store (`--offline`) costs nothing.

- **Each month:** the machine runs the import by itself on the 2nd with `--dollars 0`
  (`poligona-places-monthly.timer`): that month's free details and photos, hours, phones
  and photos for about a thousand more places, at no cost. A run by hand with
  `--dollars 20` (the default) takes about 1,000 more of each.
- **Places with no kind (`place`):** Google gives them no type and their name says
  nothing (`NAME_KINDS`); they keep only their name.
- **The review list:** pairs whose names only partly agree or that stand further apart
  than `matchMeters` stay apart: two records, never one wrongly joined.

This file is the summary the import writes (`--summary`); after a run that changes the
store, replace sections 1–4 with the new one.
