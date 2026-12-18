# The places store: what we know

Generated from the store (`places.sqlite`, built 2026-12-18 08:56 UTC by
`npm run fetch-places`, scripts/places/) for the area *Sofia: OSM over the city map sofia, Google over Poligona and around, Sofia*. Served by our server at
`/api/places/...` and `/photos/...`. The earlier summary of the baked game map alone is
`docs/places-inventory.md`.

**72799 records**: 35116 places, 37683 blocks and named buildings.

## 1. Where they come from

| sources | places |
| --- | --- |
| osm | 27577 |
| google | 6445 |
| osm + google | 766 |
| osm + commons | 319 |
| osm + google + commons | 9 |

156 pairs OSM ↔ Google were unsure and are left out of the matching (the review list,
`places/review.json` beside the store).

## 2. What we know of the 35116 places

| field | places | share |
| --- | --- | --- |
| Bulgarian name read from the Latin | 15948 | 45% |
| hours (a weekly table) | 14962 | 43% |
| phone | 7563 | 22% |
| website | 6274 | 18% |
| e-mail | 2473 | 7% |
| photo | 1327 | 4% |
| Google rating | 830 | 2% |
| price level | 144 | 0% |
| brand | 4759 | 14% |
| cuisine | 1213 | 3% |
| address (street and number) | 10749 | 31% |
| wheelchair | 4734 | 13% |
| takeaway / delivery | 713 | 2% |
| outdoor seating | 2247 | 6% |
| payment by card | 2361 | 7% |
| closed, says Google | 74 | 0% |

## 3. Kinds (511)

| kind | word | places | hours | phone | photo |
| --- | --- | --- | --- | --- | --- |
| bus_stop | спирка | 1889 | 0 | 0 | 69 |
| company | фирма | 1701 | 128 | 276 | 19 |
| recycling | точка за рециклиране | 1546 | 2 | 1 | 0 |
| beauty | салон за красота | 1354 | 997 | 299 | 18 |
| clothes | магазин за дрехи | 1322 | 1012 | 262 | 49 |
| restaurant | ресторант | 1268 | 858 | 537 | 109 |
| place |  | 1175 | 0 | 0 | 0 |
| fast_food | закусвалня | 944 | 627 | 170 | 40 |
| convenience | магазин | 698 | 473 | 64 | 61 |
| hairdresser | фризьор | 655 | 470 | 135 | 5 |
| cafe | кафе | 549 | 373 | 121 | 29 |
| dentist | зъболекарски кабинет | 535 | 237 | 177 | 4 |
| atm | банкомат | 486 | 57 | 14 | 4 |
| pharmacy | аптека | 476 | 390 | 203 | 19 |
| car_repair | автосервиз | 412 | 109 | 89 | 7 |
| yes | магазин | 405 | 94 | 104 | 112 |
| supermarket | магазин | 393 | 326 | 160 | 23 |
| parcel_locker | автомат | 376 | 106 | 7 | 2 |
| bank | банка | 356 | 295 | 167 | 12 |
| post_office | офис | 346 | 277 | 193 | 11 |
| artwork | арт обект | 313 | 0 | 1 | 18 |
| insurance | застрахователен офис | 310 | 216 | 110 | 3 |
| school | училище | 290 | 16 | 155 | 43 |
| clinic | клиника | 289 | 83 | 76 | 4 |
| kindergarten | детска градина | 284 | 24 | 140 | 4 |
| bakery | фурна | 278 | 204 | 63 | 18 |
| apartment | апартамент под наем | 269 | 0 | 8 | 0 |
| charging_station | зарядна станция | 259 | 58 | 15 | 5 |
| furniture | мебелен магазин | 255 | 158 | 102 | 20 |
| fitness_centre | фитнес | 253 | 146 | 85 | 5 |
| bar | бар | 250 | 159 | 81 | 8 |
| manufacturer | производител | 246 | 15 | 22 | 16 |
| doctors | лекарски кабинет | 240 | 85 | 69 | 4 |
| jewelry | бижутерия | 227 | 172 | 61 | 13 |
| pastry | сладкарница | 224 | 172 | 81 | 8 |
| government | държавна институция | 218 | 92 | 76 | 11 |
| payment_centre | каса за плащане | 209 | 156 | 7 | 2 |
| fuel | бензиностанция | 207 | 116 | 102 | 14 |
| hotel | хотел | 207 | 10 | 104 | 8 |
| travel_agency | туристическа агенция | 206 | 140 | 48 | 0 |
| attraction | забележителност | 204 | 1 | 1 | 15 |
| pet | зоомагазин | 196 | 135 | 29 | 3 |
| car_parts | магазин за авточасти | 195 | 91 | 39 | 2 |
| estate_agent | агенция за имоти | 189 | 56 | 33 | 1 |
| waste_disposal | контейнер | 188 | 0 | 0 | 0 |
| shoes | магазин за обувки | 184 | 138 | 37 | 12 |
| florist | цветарски магазин | 177 | 143 | 38 | 8 |
| alcohol | магазин за напитки | 172 | 127 | 25 | 9 |
| parking | паркинг | 169 | 9 | 3 | 0 |
| wholesale | търговия на едро | 159 | 12 | 12 | 8 |
| consulting | фирма | 157 | 6 | 12 | 1 |
| optician | оптика | 153 | 125 | 46 | 4 |
| place_of_worship | храм | 151 | 13 | 15 | 31 |
| cosmetics | магазин за козметика | 150 | 105 | 45 | 15 |
| sports_centre | спортен център | 150 | 28 | 32 | 6 |
| electronics | магазин за техника | 148 | 98 | 66 | 25 |
| houseware | магазин за домакински стоки | 147 | 98 | 35 | 20 |
| car | автокъща | 144 | 49 | 37 | 2 |
| logistics | транспортна фирма | 141 | 1 | 2 | 1 |
| books | книжарница | 138 | 104 | 46 | 12 |
| telecommunication | фирма | 134 | 86 | 51 | 5 |
| money_lender | кредитен офис | 132 | 90 | 40 | 3 |
| financial | финансова фирма | 128 | 2 | 6 | 2 |
| kiosk | будка | 128 | 97 | 12 | 0 |
| butcher | месарница | 127 | 101 | 30 | 10 |
| hardware | железария | 126 | 80 | 35 | 7 |
| vending_machine | автомат | 126 | 1 | 6 | 0 |
| ticket | каса за билети | 124 | 80 | 15 | 0 |
| deli |  | 123 | 103 | 20 | 0 |
| chemist | дрогерия | 121 | 109 | 91 | 5 |
| car_wash | автомивка | 119 | 42 | 8 | 2 |
| playground | детска площадка | 118 | 5 | 4 | 0 |
| tailor | шивашко ателие | 118 | 77 | 30 | 0 |
| laboratory | лаборатория | 117 | 80 | 34 | 5 |
| park | парк | 117 | 5 | 0 | 10 |
| lawyer | адвокатска кантора | 114 | 23 | 32 | 0 |
| gift | магазин за подаръци | 109 | 85 | 29 | 5 |
| dairy | млекарница | 108 | 85 | 19 | 2 |
| sports | спортен магазин | 106 | 69 | 37 | 8 |
| veterinary | ветеринарна клиника | 103 | 70 | 35 | 3 |
| community_centre | читалище | 102 | 29 | 35 | 5 |
| diplomatic | посолство | 101 | 49 | 68 | 33 |
| hospital | болница | 99 | 15 | 56 | 10 |
| accountant | счетоводна кантора | 95 | 21 | 25 | 0 |
| education | учебен център | 93 | 0 | 0 | 0 |
| lottery | лотариен пункт | 93 | 50 | 4 | 0 |
| doors | магазин за врати | 92 | 71 | 23 | 1 |
| bathroom_furnishing | магазин за баня | 89 | 75 | 42 | 2 |
| electronics_repair | сервиз за техника | 88 | 59 | 24 | 0 |
| art |  | 87 | 59 | 27 | 0 |
| station | станция | 87 | 0 | 3 | 52 |
| construction_company | строителна фирма | 84 | 10 | 15 | 4 |
| gallery |  | 83 | 45 | 9 | 2 |
| association | сдружение | 81 | 9 | 14 | 0 |
| hvac | магазин за климатици | 79 | 28 | 24 | 1 |
| university | университет | 75 | 4 | 19 | 15 |
| car_rental | коли под наем | 73 | 29 | 16 | 0 |
| dry_cleaning | химическо чистене | 72 | 63 | 20 | 1 |
| events_venue | зала за събития | 72 | 12 | 26 | 2 |
| massage | масажно студио | 71 | 42 | 24 | 1 |
| computer | компютърен магазин | 70 | 51 | 33 | 2 |
| tattoo |  | 69 | 43 | 19 | 0 |
| toys | магазин за играчки | 68 | 48 | 16 | 3 |
| greengrocer | плод и зеленчук | 67 | 52 | 11 | 0 |
| information |  | 66 | 6 | 2 | 0 |
| interior_decoration | магазин за декорация | 66 | 50 | 23 | 0 |
| it | фирма | 66 | 19 | 30 | 1 |
| storage_rental | склад под наем | 66 | 3 | 3 | 2 |
| childcare | детски център | 65 | 8 | 16 | 1 |
| doityourself | строителен магазин | 65 | 40 | 21 | 9 |
| nuts | магазин за ядки | 65 | 50 | 12 | 2 |
| pet_grooming | салон за домашни любимци | 64 | 40 | 16 | 0 |
| tyres | вулканизатор | 64 | 31 | 18 | 1 |
| marketplace | пазар | 63 | 36 | 33 | 4 |
| health_food | био магазин | 60 | 50 | 17 | 0 |
| research | институт | 59 | 3 | 33 | 3 |
| stationery | книжарница | 59 | 50 | 22 | 1 |
| funeral_directors | погребално бюро | 58 | 26 | 15 | 0 |
| medical_supply | магазин за медицински стоки | 58 | 40 | 22 | 1 |
| post_box | пощенска кутия | 57 | 1 | 0 | 0 |
| pawnbroker | заложна къща | 56 | 35 | 8 | 0 |
| bicycle | магазин за колела | 55 | 40 | 29 | 3 |
| copyshop | копирен център | 55 | 45 | 17 | 0 |
| language_school | езикова школа | 55 | 20 | 21 | 1 |
| pitch | игрище | 54 | 2 | 3 | 0 |
| flooring | магазин за подови настилки | 53 | 46 | 21 | 1 |
| mall | мол | 53 | 24 | 18 | 14 |
| perfumery | парфюмерия | 53 | 37 | 5 | 0 |
| wine |  | 53 | 43 | 14 | 0 |
| notary |  | 52 | 6 | 7 | 0 |
| nutrition_supplements | магазин за хранителни добавки | 52 | 46 | 23 | 1 |
| centre | медицински център | 51 | 2 | 2 | 0 |
| museum | музей | 51 | 31 | 29 | 15 |
| trade | търговска база | 51 | 25 | 22 | 1 |
| casino | казино | 50 | 25 | 6 | 0 |
| library | библиотека | 50 | 33 | 25 | 4 |
| mobile_phone |  | 50 | 40 | 8 | 0 |
| advertising_agency |  | 48 | 15 | 24 | 0 |
| mobile_phone_accessories | магазин за телефони | 48 | 35 | 4 | 2 |
| vacant | празен магазин | 48 | 17 | 10 | 0 |
| lighting | магазин за осветление | 47 | 37 | 16 | 1 |
| prep_school | школа | 47 | 14 | 20 | 0 |
| locksmith | ключар | 45 | 29 | 14 | 1 |
| pub |  | 43 | 30 | 16 | 0 |
| coffee | магазин за кафе | 42 | 33 | 8 | 0 |
| window_construction |  | 41 | 20 | 8 | 0 |
| studio | студио | 40 | 0 | 3 | 1 |
| bag |  | 38 | 32 | 11 | 0 |
| bed | магазин за матраци | 38 | 30 | 11 | 1 |
| ice_cream | сладоледена къща | 37 | 25 | 17 | 1 |
| paint | магазин за бои | 37 | 31 | 14 | 1 |
| platform | спирка | 37 | 0 | 0 | 0 |
| police | полиция | 37 | 3 | 4 | 0 |
| dance | школа по танци | 36 | 5 | 11 | 1 |
| electrical | магазин за електроматериали | 36 | 23 | 9 | 1 |
| fashion_accessories | магазин за аксесоари | 36 | 32 | 2 | 0 |
| research_institute | научен институт | 36 | 0 | 3 | 1 |
| variety_store | магазин | 36 | 28 | 8 | 0 |
| newsagent | будка за вестници | 35 | 22 | 1 | 0 |
| driving_school |  | 34 | 17 | 17 | 0 |
| ngo | организация | 34 | 8 | 5 | 0 |
| nightclub |  | 34 | 18 | 12 | 0 |
| political_party |  | 34 | 2 | 6 | 0 |
| social_facility |  | 34 | 3 | 9 | 0 |
| curtain |  | 33 | 28 | 10 | 0 |
| drinking_water | чешма | 33 | 0 | 0 | 2 |
| faculty |  | 33 | 1 | 3 | 2 |
| window_blind |  | 33 | 22 | 11 | 0 |
| arts_centre |  | 32 | 4 | 13 | 1 |
| baby_goods | бебешки магазин | 32 | 25 | 13 | 1 |
| household_linen | магазин за спално бельо | 32 | 27 | 8 | 1 |
| confectionery | магазин за сладкиши | 31 | 20 | 13 | 1 |
| laundry | пералня | 31 | 16 | 3 | 1 |
| watches | часовникарски магазин | 31 | 20 | 5 | 1 |
| photo | фотостудио | 30 | 25 | 11 | 0 |
| security |  | 30 | 8 | 10 | 0 |
| antiques | антикварен магазин | 29 | 20 | 6 | 1 |
| physiotherapist | физиотерапия | 29 | 22 | 5 | 0 |
| bureau_de_change | обменно бюро | 28 | 22 | 7 | 0 |
| hostel |  | 28 | 1 | 11 | 0 |
| translator | преводаческа агенция | 27 | 2 | 2 | 0 |
| beverages | магазин за напитки | 26 | 19 | 7 | 0 |
| photographer |  | 26 | 10 | 6 | 0 |
| theatre |  | 26 | 5 | 17 | 12 |
| townhall | кметство | 26 | 17 | 15 | 1 |
| educational_institution |  | 25 | 5 | 7 | 0 |
| leather | магазин за кожени изделия | 25 | 19 | 6 | 2 |
| sewing |  | 25 | 24 | 5 | 0 |
| sports_school | спортна школа | 25 | 0 | 0 | 0 |
| tram_stop | спирка | 25 | 0 | 0 | 0 |
| food_court | зала за хранене | 24 | 9 | 7 | 4 |
| garden | градина | 24 | 1 | 0 | 1 |
| guest_house | къща за гости | 24 | 0 | 3 | 0 |
| seafood | рибарник | 24 | 20 | 4 | 0 |
| toilets | тоалетна | 23 | 0 | 1 | 0 |
| alternative |  | 22 | 9 | 8 | 0 |
| amusement_arcade | зала за игри | 22 | 5 | 3 | 0 |
| glaziery | стъкларска работилница | 22 | 15 | 7 | 0 |
| tobacco | тютюнев магазин | 22 | 14 | 4 | 1 |
| bookmaker |  | 21 | 9 | 6 | 0 |
| chocolate | шоколадов магазин | 21 | 18 | 8 | 1 |
| dancing_school |  | 21 | 7 | 5 | 0 |
| fabric |  | 21 | 17 | 4 | 0 |
| zoo |  | 21 | 1 | 2 | 1 |
| cleaning_supplies | магазин за почистване | 20 | 16 | 7 | 1 |
| motorcycle | магазин за мотори | 20 | 11 | 7 | 0 |
| vehicle_inspection |  | 20 | 10 | 4 | 0 |
| e-cigarette |  | 19 | 14 | 4 | 0 |
| fishing | магазин за риболов | 19 | 15 | 7 | 1 |
| kitchen | магазин за кухни | 19 | 13 | 4 | 1 |
| psychotherapist |  | 19 | 5 | 12 | 0 |
| travel_agent |  | 18 | 10 | 7 | 0 |
| business_centre | бизнес център | 17 | 0 | 0 | 0 |
| music_school |  | 17 | 2 | 3 | 0 |
| outdoor |  | 17 | 15 | 11 | 0 |
| publisher | издателство | 17 | 0 | 1 | 0 |
| sample_collection | пункт за кръвни проби | 17 | 13 | 2 | 1 |
| weapons | магазин | 17 | 15 | 3 | 1 |
| carpet |  | 16 | 9 | 5 | 0 |
| cinema | кино | 16 | 7 | 8 | 3 |
| coworking_space | споделен офис | 16 | 3 | 2 | 1 |
| appliance | магазин за уреди | 15 | 10 | 5 | 1 |
| architect |  | 15 | 3 | 8 | 0 |
| courthouse |  | 15 | 5 | 5 | 2 |
| erotic | магазин | 15 | 12 | 2 | 0 |
| payment_terminal |  | 15 | 2 | 1 | 0 |
| adult_gaming_centre |  | 14 | 11 | 1 | 0 |
| dressmaker |  | 14 | 7 | 4 | 0 |
| electrician | електротехник | 14 | 1 | 1 | 0 |
| plumber | водопроводчик | 14 | 2 | 5 | 0 |
| speech_therapist |  | 14 | 4 | 4 | 0 |
| taxi | такси | 14 | 0 | 0 | 0 |
| craft |  | 13 | 11 | 7 | 0 |
| employment_agency |  | 13 | 5 | 3 | 0 |
| fireplace |  | 13 | 7 | 4 | 0 |
| food |  | 13 | 10 | 2 | 0 |
| garden_centre | градински център | 13 | 7 | 6 | 0 |
| musical_instrument | магазин за музикални инструменти | 13 | 10 | 4 | 1 |
| party |  | 13 | 9 | 6 | 0 |
| alpine_hut |  | 12 | 0 | 5 | 3 |
| business_machines | магазин за офис техника | 12 | 5 | 4 | 0 |
| coworking |  | 12 | 4 | 6 | 0 |
| fire_station |  | 12 | 0 | 9 | 0 |
| general | магазин | 12 | 9 | 1 | 0 |
| moving_company | фирма за преместване | 12 | 0 | 0 | 0 |
| outdoor_seating | лятна градина | 12 | 0 | 0 | 0 |
| printer_ink | магазин за тонери | 12 | 10 | 5 | 1 |
| caterer | кетъринг | 11 | 1 | 2 | 1 |
| escape_game | ескейп стая | 11 | 5 | 7 | 1 |
| frame |  | 11 | 11 | 4 | 0 |
| gambling | игрална зала | 11 | 2 | 1 | 0 |
| handicraft |  | 11 | 0 | 1 | 0 |
| heating_utility | топлофикация | 11 | 9 | 3 | 0 |
| repair |  | 11 | 8 | 1 | 0 |
| shoemaker |  | 11 | 9 | 1 | 0 |
| stadium | стадион | 11 | 0 | 4 | 7 |
| student_accommodation |  | 11 | 0 | 0 | 0 |
| cleaning |  | 10 | 4 | 8 | 0 |
| games | магазин за игри | 10 | 10 | 9 | 1 |
| hearing_aids |  | 10 | 9 | 2 | 0 |
| honey |  | 10 | 9 | 2 | 0 |
| key_cutter | ключар | 10 | 8 | 4 | 1 |
| property_management | фирма | 10 | 4 | 6 | 1 |
| roofer | покривна фирма | 10 | 1 | 2 | 0 |
| tiles |  | 10 | 6 | 0 | 0 |
| upholsterer |  | 10 | 5 | 4 | 0 |
| bicycle_parking |  | 9 | 0 | 0 | 0 |
| music |  | 9 | 6 | 4 | 0 |
| religion |  | 9 | 4 | 3 | 1 |
| swimming_pool | басейн | 9 | 5 | 3 | 1 |
| training | учебен център | 9 | 1 | 2 | 0 |
| watchmaker |  | 9 | 7 | 2 | 0 |
| agrarian |  | 8 | 4 | 3 | 0 |
| engineer | инженерна фирма | 8 | 0 | 4 | 0 |
| foundation |  | 8 | 3 | 4 | 0 |
| second_hand |  | 8 | 3 | 1 | 0 |
| surveyor |  | 8 | 4 | 2 | 0 |
| bus_station |  | 7 | 1 | 2 | 1 |
| energy_supplier |  | 7 | 4 | 3 | 0 |
| graphic_design |  | 7 | 1 | 4 | 0 |
| hifi |  | 7 | 5 | 3 | 0 |
| hookah_lounge |  | 7 | 6 | 3 | 0 |
| packaging |  | 7 | 6 | 3 | 0 |
| printing |  | 7 | 4 | 5 | 0 |
| shoe_repair |  | 7 | 5 | 3 | 0 |
| tea |  | 7 | 6 | 3 | 0 |
| dojo |  | 6 | 0 | 1 | 0 |
| farm |  | 6 | 5 | 1 | 0 |
| indoor_play |  | 6 | 2 | 3 | 0 |
| interior_design |  | 6 | 3 | 4 | 0 |
| luggage_locker |  | 6 | 4 | 2 | 0 |
| rehabilitation |  | 6 | 0 | 4 | 0 |
| stonemason |  | 6 | 3 | 2 | 0 |
| vacuum_cleaner |  | 6 | 2 | 0 | 0 |
| geodesist |  | 5 | 2 | 2 | 0 |
| herbalist |  | 5 | 3 | 2 | 0 |
| joiner |  | 5 | 0 | 0 | 0 |
| monastery |  | 5 | 0 | 0 | 3 |
| motel |  | 5 | 0 | 0 | 0 |
| motorcycle_repair |  | 5 | 3 | 2 | 0 |
| optometrist |  | 5 | 3 | 2 | 0 |
| plant_hire |  | 5 | 1 | 1 | 0 |
| post_depot |  | 5 | 1 | 0 | 0 |
| pottery |  | 5 | 2 | 2 | 0 |
| stripclub |  | 5 | 1 | 2 | 0 |
| tool_hire | инструменти под наем | 5 | 5 | 1 | 0 |
| water_utility |  | 5 | 5 | 4 | 1 |
| winery | винарска изба | 5 | 0 | 1 | 0 |
| bbq | магазин за барбекю | 4 | 1 | 0 | 0 |
| biergarten |  | 4 | 4 | 1 | 0 |
| bleachers |  | 4 | 0 | 0 | 0 |
| building_materials |  | 4 | 3 | 1 | 0 |
| candles |  | 4 | 2 | 1 | 0 |
| charity |  | 4 | 2 | 4 | 0 |
| counselling |  | 4 | 1 | 2 | 0 |
| department_store |  | 4 | 0 | 0 | 0 |
| esoteric |  | 4 | 3 | 2 | 0 |
| fitness_station |  | 4 | 0 | 0 | 0 |
| gas | магазин за газ | 4 | 3 | 2 | 0 |
| ice_rink |  | 4 | 1 | 1 | 0 |
| money_transfer |  | 4 | 3 | 0 | 0 |
| outpost | пункт за поръчки | 4 | 4 | 4 | 0 |
| pest_control |  | 4 | 1 | 2 | 0 |
| printer |  | 4 | 2 | 2 | 0 |
| public_bath | баня | 4 | 3 | 1 | 1 |
| pyrotechnics |  | 4 | 2 | 0 | 0 |
| scuba_diving |  | 4 | 2 | 1 | 0 |
| social_centre |  | 4 | 1 | 2 | 0 |
| spices |  | 4 | 3 | 2 | 0 |
| theme_park |  | 4 | 1 | 1 | 0 |
| viewpoint |  | 4 | 0 | 0 | 0 |
| bench | пейка | 3 | 0 | 0 | 1 |
| builder |  | 3 | 3 | 0 | 0 |
| canteen |  | 3 | 3 | 1 | 0 |
| cheese |  | 3 | 3 | 3 | 0 |
| college |  | 3 | 0 | 2 | 0 |
| conference_centre |  | 3 | 0 | 0 | 0 |
| dental_technician |  | 3 | 2 | 1 | 0 |
| dog_park |  | 3 | 0 | 0 | 0 |
| fountain |  | 3 | 0 | 0 | 0 |
| grocery |  | 3 | 2 | 3 | 0 |
| hospice |  | 3 | 1 | 2 | 0 |
| internet_cafe |  | 3 | 0 | 1 | 0 |
| model |  | 3 | 2 | 2 | 0 |
| parking_space |  | 3 | 0 | 0 | 0 |
| psychic |  | 3 | 0 | 2 | 0 |
| tanning_salon |  | 3 | 2 | 0 | 0 |
| tools |  | 3 | 1 | 2 | 0 |
| truck |  | 3 | 1 | 1 | 0 |
| truck_repair |  | 3 | 0 | 0 | 0 |
| wigs |  | 3 | 3 | 0 | 0 |
| animal_shelter |  | 2 | 1 | 1 | 0 |
| blacksmith |  | 2 | 0 | 0 | 0 |
| blood_donation | кръводарителен център | 2 | 1 | 1 | 0 |
| bowling_alley |  | 2 | 0 | 0 | 0 |
| brewing_supplies |  | 2 | 2 | 1 | 0 |
| camp_site |  | 2 | 0 | 1 | 0 |
| clock |  | 2 | 0 | 0 | 0 |
| clockmaker |  | 2 | 0 | 1 | 0 |
| concert_hall | концертна зала | 2 | 0 | 2 | 1 |
| construction |  | 2 | 0 | 1 | 0 |
| elevator |  | 2 | 2 | 1 | 0 |
| finance |  | 2 | 0 | 1 | 0 |
| financial_advisor |  | 2 | 2 | 2 | 0 |
| floorer | майстор на подове | 2 | 1 | 2 | 0 |
| funeral_hall |  | 2 | 0 | 0 | 0 |
| grinder |  | 2 | 2 | 1 | 0 |
| gun |  | 2 | 2 | 2 | 0 |
| hookah |  | 2 | 2 | 0 | 0 |
| hunting |  | 2 | 2 | 1 | 0 |
| jeweller |  | 2 | 1 | 0 | 0 |
| medical_equipment |  | 2 | 2 | 2 | 0 |
| metal_construction |  | 2 | 2 | 1 | 0 |
| mobile_home |  | 2 | 1 | 1 | 0 |
| motorcycle_parts |  | 2 | 0 | 0 | 0 |
| natural_gas_utility |  | 2 | 0 | 0 | 0 |
| nursing_home |  | 2 | 0 | 0 | 0 |
| occupational_safety |  | 2 | 0 | 1 | 0 |
| painter |  | 2 | 0 | 0 | 0 |
| parquet_layer | паркетист | 2 | 2 | 1 | 0 |
| pasta |  | 2 | 0 | 1 | 0 |
| picnic_site |  | 2 | 0 | 0 | 0 |
| prison |  | 2 | 0 | 0 | 1 |
| private_investigator |  | 2 | 0 | 1 | 0 |
| professional_association |  | 2 | 0 | 2 | 0 |
| radiotechnics |  | 2 | 2 | 0 | 0 |
| safety_equipment |  | 2 | 1 | 0 | 0 |
| spa |  | 2 | 1 | 2 | 0 |
| tax_advisor |  | 2 | 1 | 1 | 0 |
| therapist |  | 2 | 0 | 0 | 0 |
| transport |  | 2 | 0 | 1 | 0 |
| trophy |  | 2 | 2 | 1 | 0 |
| wallpaper |  | 2 | 2 | 1 | 0 |
| waste_basket |  | 2 | 0 | 0 | 0 |
| administrative |  | 1 | 1 | 1 | 0 |
| airline |  | 1 | 0 | 0 | 0 |
| alpineum |  | 1 | 0 | 0 | 0 |
| animal_boarding |  | 1 | 1 | 0 | 0 |
| art_therapy |  | 1 | 0 | 1 | 0 |
| astrologist |  | 1 | 1 | 1 | 0 |
| atelier |  | 1 | 0 | 0 | 0 |
| atte |  | 1 | 1 | 0 | 0 |
| audiologist |  | 1 | 1 | 0 | 0 |
| auditor |  | 1 | 0 | 0 | 0 |
| auditorium |  | 1 | 0 | 0 | 0 |
| beauty_shop_supply |  | 1 | 1 | 1 | 0 |
| beekeeping |  | 1 | 1 | 0 | 0 |
| bell_tower |  | 1 | 0 | 0 | 0 |
| betting |  | 1 | 0 | 0 | 0 |
| bicycle_rental |  | 1 | 0 | 0 | 0 |
| bicycle_repair_station |  | 1 | 0 | 1 | 0 |
| boat_rental |  | 1 | 1 | 0 | 0 |
| boat_storage |  | 1 | 0 | 1 | 0 |
| bookbinder |  | 1 | 1 | 1 | 0 |
| brewery |  | 1 | 0 | 0 | 0 |
| cafeteria |  | 1 | 1 | 0 | 0 |
| calibration |  | 1 | 0 | 1 | 0 |
| cannabis |  | 1 | 1 | 0 | 0 |
| caravan |  | 1 | 0 | 1 | 0 |
| caravan_site |  | 1 | 0 | 1 | 0 |
| carpenter |  | 1 | 1 | 1 | 0 |
| cash_register |  | 1 | 1 | 0 | 0 |
| catalogue |  | 1 | 1 | 0 | 0 |
| ceramics |  | 1 | 1 | 0 | 0 |
| chainsaw_repair |  | 1 | 0 | 0 | 0 |
| chamber |  | 1 | 1 | 1 | 0 |
| clotes |  | 1 | 1 | 0 | 0 |
| collector |  | 1 | 1 | 0 | 0 |
| container_houses |  | 1 | 0 | 0 | 0 |
| cooperative |  | 1 | 0 | 1 | 0 |
| corporate |  | 1 | 0 | 0 | 0 |
| courier |  | 1 | 0 | 0 | 0 |
| crematorium |  | 1 | 0 | 0 | 0 |
| doctor |  | 1 | 1 | 1 | 0 |
| driver_training |  | 1 | 0 | 1 | 0 |
| educational_centre |  | 1 | 1 | 1 | 0 |
| event_organizer |  | 1 | 0 | 1 | 0 |
| exhibition_centre |  | 1 | 0 | 0 | 1 |
| fan |  | 1 | 0 | 0 | 0 |
| fintech |  | 1 | 0 | 0 | 0 |
| flag |  | 1 | 0 | 1 | 0 |
| frozen_food |  | 1 | 1 | 0 | 0 |
| garden_furniture |  | 1 | 1 | 1 | 0 |
| gold_buyer |  | 1 | 1 | 1 | 0 |
| goldsmith |  | 1 | 0 | 0 | 0 |
| grave_yard |  | 1 | 0 | 0 | 0 |
| grocer |  | 1 | 1 | 1 | 0 |
| groundskeeping |  | 1 | 1 | 1 | 0 |
| guide |  | 1 | 0 | 1 | 0 |
| hackerspace |  | 1 | 0 | 1 | 0 |
| healthcare |  | 1 | 0 | 1 | 0 |
| insulation |  | 1 | 0 | 0 | 0 |
| laboratory_consumables | магазин за лабораторни консумативи | 1 | 1 | 1 | 1 |
| laboratory_materials |  | 1 | 1 | 1 | 0 |
| loading_dock |  | 1 | 0 | 0 | 0 |
| machinery | магазин за машини | 1 | 1 | 0 | 0 |
| marketing |  | 1 | 0 | 0 | 0 |
| medical |  | 1 | 0 | 1 | 0 |
| medical_supplies |  | 1 | 1 | 1 | 0 |
| military | военна институция | 1 | 0 | 1 | 0 |
| nature_reserve |  | 1 | 0 | 0 | 0 |
| newspaper |  | 1 | 0 | 0 | 0 |
| occupational_therapist |  | 1 | 0 | 1 | 0 |
| online store |  | 1 | 1 | 1 | 0 |
| orthopedics |  | 1 | 0 | 1 | 0 |
| parking_entrance |  | 1 | 1 | 0 | 0 |
| parliament |  | 1 | 1 | 1 | 1 |
| pharmaceautical |  | 1 | 0 | 1 | 0 |
| photo_booth |  | 1 | 0 | 0 | 0 |
| photovoltaic |  | 1 | 0 | 0 | 0 |
| plasterer |  | 1 | 0 | 1 | 0 |
| podiatrist |  | 1 | 0 | 1 | 0 |
| porcelain |  | 1 | 1 | 1 | 0 |
| power_tools |  | 1 | 1 | 1 | 0 |
| printmaker |  | 1 | 0 | 0 | 0 |
| public_bookcase |  | 1 | 0 | 0 | 0 |
| pump |  | 1 | 0 | 1 | 0 |
| quango |  | 1 | 0 | 1 | 0 |
| recreation_ground |  | 1 | 0 | 0 | 0 |
| refugee_site |  | 1 | 0 | 0 | 0 |
| registration |  | 1 | 0 | 0 | 0 |
| religious |  | 1 | 0 | 1 | 0 |
| rental |  | 1 | 1 | 1 | 0 |
| research_company |  | 1 | 0 | 1 | 0 |
| robot |  | 1 | 1 | 0 | 0 |
| salt_room | солна стая | 1 | 0 | 0 | 0 |
| sauna |  | 1 | 0 | 1 | 0 |
| sculptor |  | 1 | 0 | 1 | 0 |
| service |  | 1 | 1 | 1 | 0 |
| shelter |  | 1 | 0 | 0 | 0 |
| shop_furnishing |  | 1 | 0 | 0 | 0 |
| software |  | 1 | 1 | 0 | 0 |
| solar |  | 1 | 0 | 1 | 0 |
| sport_centre | спортен център | 1 | 0 | 0 | 0 |
| sports_hall |  | 1 | 0 | 0 | 0 |
| sunglasses |  | 1 | 1 | 1 | 0 |
| television␣station |  | 1 | 0 | 1 | 0 |
| toolmaker | работилница | 1 | 0 | 1 | 0 |
| trampoline_park | батутен парк | 1 | 1 | 1 | 1 |
| translation |  | 1 | 0 | 1 | 0 |
| trolley_bay |  | 1 | 0 | 0 | 0 |
| tutoring |  | 1 | 1 | 0 | 0 |
| vault |  | 1 | 1 | 0 | 0 |
| was:bookmaker |  | 1 | 0 | 0 | 0 |
| water |  | 1 | 0 | 0 | 0 |
| water_filter |  | 1 | 1 | 0 | 0 |
| water_park |  | 1 | 1 | 1 | 0 |
| weather_protection |  | 1 | 0 | 0 | 0 |
| wedding_planner |  | 1 | 0 | 1 | 0 |
| windows |  | 1 | 0 | 0 | 0 |
| woodwork |  | 1 | 1 | 1 | 0 |

## 4. Brands, operators, cuisines

- **Brands:** EasyPay (206), Speedy (185), UniCredit Bulbank (140), Minimart (133), easybox (123), Еконт (120), ОББ (117), Банка ДСК (112), Box Now (105), Български пощи (103), Postbank (102), Спорт Тото (92), SOpharmacy (91), Централна Кооперативна Банка (75), Fibank (67), SDI Broker (54), Billa (52), Lilly (49), Център за градска мобилност (47), Lidl (44), Фантастико (42), Fines Charging (41), Аванти (40), dm (38), A1 (34), Eldrive (33), OMV (33), Alcohol & Tabakoff (32), Т-Маркет (30), Медея (28), Рамус (28), EKO (27), Subra (27), Vivacom (27), Неделя (27), Марешки (25), Allianz (24), Shell (24), I&G Brokers (23), Kaufland (23), Pepco (23), Pigeon Express (23), Yettel (23), KFC (21), Ракево Милк (21), Bodimed (20), EasyCredit (20), FastPay (20), Д-р Стефанов (20), Лукойл (20), Общинска банка (20), Relay (19), Cibalab (18), Domino's (18), ДЗИ (18), GigaCharger (17), Next Level (17), Немски център (17), Петрол (17), Benu (16)
- **Operators:** Екобулпак (731), Столична община (495), Екопак (489), Метрополитен (166), Софекострой (138), TexCycle (105), UniCredit Bulbank (105), Булекопак (78), ОББ (68), Банка ДСК (65), Sameday (63), Postbank (54), Български пощи (52), Министерство на вътрешните работи (42), Централна Кооперативна Банка (39), Fibank (37), БЧК (32), Българска академия на науките (32), Университетска библиотека „Св. Климент Охридски“ (29), Lidl (27), Kaufland (26), M-Texx (26), Банка ДСК АД (26), TEXAID Bulgaria (24), Billa (22), EasyPay (22), Столичен електротранспорт (22), Технически университет - София (20), Shell България ЕАД (19), Лукойл България ЕООД (19), Български държавни железници (18), Софийски университет "Св. Климент Охридски" (17), ЗМБГ (16), Пазари Север (15), Национална агенция за приходите (14), ЦБА България (14), Финес Енерджи ООД (13), Общинска банка (12), УМБАЛСМ „Пирогов“ (12), Център за градска мобилност (12)
- **Cuisines:** pizza (242), regional (128), burger (97), coffee_shop (94), kebab (91), italian (82), barbecue (68), chinese (58), sandwich (55), balkan (42), international (38), banitsa (37), sushi (34), bulgarian (32), turkish (31), chicken (29), grill (28), greek (24), salad (22), cake (20), pancake (16), fish (15), dessert (14), pasta (14), pastry (14), russian (14), french (12), ice_cream (12), asian (10), italian_pizza (10), lebanese (10), local (10), seafood (10), soup (10), crepe (9), juice (9), korean (9), steak_house (9), indian (8), japanese (8), mexican (7), arab (6), bistro (6), bubble_tea (6), german (6), mediterranean (6), tea (6), bakery (5), breakfast (5), fish_and_chips (5), serbian (5), donut (4), european (4), vietnamese (4), waffle (4), bavarian (3), cafe (3), coffee (3), hot_dog (3), spanish (3), bagel (2), chocolate (2), czech (2), deli (2), falafel (2), fast_food (2), fries (2), lunch (2), salads (2), savory_pancakes (2), tapas (2), thai (2), traditional (2), afghan (1), american (1), baklava (1), bar_and_grill (1), beef_bowl (1), bosnian (1), bread (1), brunch (1), Burger (1), buschenschank (1), caribbean (1), cheese (1), dairy (1), diner (1), doner (1), dumplings (1), dutch (1), french_tacos (1), fresh_juice (1), fried_food (1), friture (1), georgian (1), hawaiian (1), hummus (1), indonesian (1), iranian (1), Kebab (1), kebap (1), latin_american (1), mekitsa (1), middle_eastern (1), mixed (1), moroccan (1), nepalese (1), nostalgic (1), onion_rings (1), potato (1), ramen (1), sausage (1), shawarma (1), snack (1), sprat (1), uzbek (1), western (1)

## 5. What it cost, and what is next

The store was gathered in December 2026. OSM over all of Sofia (the city map's area):
20 Overpass pieces, fetched from a computer outside AWS (Overpass sent the machine empty
answers) and copied into `raw/osm/sofia/`; Commons' photos for the places OSM links to
one (443 calls). Google over the district only: its grid (nearby 1572, text 463), details
1000 and photos 1000: the free monthly calls for details and photos used up, **$0** paid.
Everything asked is kept in `raw/` and never asked again; rebuilding the store
(`--offline`) costs nothing.

- **Past the district** a place has only what OSM knows: hours (OSM has them for a good
  part of the city's shops), phones and websites where OSM has them, a photo only where
  OSM links Commons. Google over the city is not asked: its free calls a month go to the
  district.
- **Each month:** the machine runs the import by itself on the 2nd with `--dollars 0`
  (`poligona-places-monthly.timer`, OSM over the city): that month's free details and
  photos, for about a thousand more places of the district, at no cost.
- **Kinds without a Bulgarian word** (an empty "word" above): OSM's kinds of the wider
  city that `PLACE_KINDS` (`src/data/placeKinds.ts`) does not know yet; their places keep
  their own name. `place` is Google's places with no type and a name that says nothing.
- **The review list:** pairs whose names only partly agree or that stand further apart
  than `matchMeters` stay apart: two records, never one wrongly joined.

This file is the summary the import writes (`--summary`, also in the bucket as
`places/summary.md`); after a run that changes the store, replace sections 1–4 with the
new one.
