/**
 * Every word the player reads outside the story (menus, HUD, map, phone buttons,
 * prompts, notices), in one place. The game is played in Bulgarian (owner, 2026-12-15):
 * write new text here in Bulgarian, never as a literal in engine code. The story
 * itself (missions, dialogs, characters) lives in `quests.ts`, `dialogs.ts` and
 * `characters.ts`; names of things (cars, people, times of day) in their own registries.
 * Credits for map data and imagery stay as their owners write them.
 */
export const TEXT = {
  title: 'НОЩИ В ПОЛИГОНА',
  tagline: 'История по истинските улици на Полигона',
  place: 'КВ. ПОЛИГОНА · СОФИЯ  ·  42.6636° N  23.3833° E',

  /** Words written on vehicles. */
  vehicle: {
    fireEngine: 'ПОЖАРНА',
  },

  loading: {
    streets: 'Зареждам улиците на Полигона…',
    imagery: 'Зареждам снимките от въздуха…',
    waiting: 'Сървърът се събужда — още миг…',
    overpass: 'Няма запазена карта — питам Overpass веднъж…',
    offline: 'Няма интернет — строя измислен квартал…',
    failed: 'Играта не можа да тръгне: ',
  },

  /** The start screen's list of the newest versions (`src/data/whatsNew.ts`). */
  whatsNew: {
    title: 'КАКВО НОВО',
    when: (iso: string): string => {
      const d = new Date(iso);
      const months = ['яну', 'фев', 'мар', 'апр', 'май', 'юни', 'юли', 'авг', 'сеп', 'окт', 'ное', 'дек'];
      return `${d.getDate()} ${months[d.getMonth()]}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    },
  },

  menu: {
    start: 'ЗАПОЧНИ',
    continue: 'ПРОДЪЛЖИ',
    newGame: 'НОВА ИГРА',
    newGameKey: 'НОВА ИГРА  [N]',
    pressEnter: 'НАТИСНИ ENTER',
    /** Opens the game's Discord server (`COMMUNITY`), here and on the pause screen. */
    discord: 'DISCORD',
    /** And its Viber channel. */
    viber: 'VIBER',
    /** Into the shared world, the only way a player plays (a name, then you are in). */
    play: 'ИГРАЙ',
    /** The shared world, beside playing alone: offered only to automated runs (`?solo=1`). */
    shared: 'ОБЩ СВЯТ',
    worldStats: (roads: number | string, buildings: number | string, junctions: number | string, baked: boolean): string =>
      `${roads} улици · ${buildings} сгради · ${junctions} кръстовища — ${baked ? 'запазена карта от OpenStreetMap' : 'карта на живо'}`,
  },

  /** The shared world: the name to play under, joining, the line to the server. */
  net: {
    title: 'ОБЩ СВЯТ',
    /** Who plays (`render/join/JoinForm.ts`): the title of a device that knows nobody yet, and of one that does. */
    welcome: 'ВЛЕЗ В ГРАДА',
    whoPlays: 'КОЙ ИГРАЕ?',
    play: '▶ ИГРАЙ',
    /** On the big button: a new guest (no account), this device's guest, or its account. */
    newGuest: 'Играй веднага',
    newGuestAbout: 'Като гост, без акаунт. Напредъкът ти се пази на това устройство.',
    guestAbout: 'Продължаваш оттам, докъдето стигна. Пази се само на това устройство.',
    accountAbout: 'Продължаваш оттам, докъдето стигна.',
    /** The rows beside it: another account of the device, its guest, a guest to be, and the two forms. */
    otherAbout: 'Влиза без парола оттук',
    guestRow: 'Гостът на това устройство',
    asGuest: 'Като гост',
    asGuestAbout: 'Без акаунт, само на това устройство',
    login: 'Имам акаунт',
    loginOther: 'Друг акаунт',
    loginAbout: 'Влез с име и парола',
    make: 'Нов акаунт',
    makeAbout: 'Твое име, играеш от всяко устройство',
    /** The form: a name and a password. */
    loginTitle: 'Влез в акаунта си',
    name: 'Име',
    nameNew: 'Име, с което те виждат другите',
    password: 'Парола',
    passwordNew: 'Парола (запомни я)',
    placeholder: 'Твоето име',
    passwordExample: 'Измисли парола',
    showPassword: 'Покажи паролата',
    hidePassword: 'Скрий паролата',
    /** What a new password needs, each ticked when it is so. */
    rules: { length: (min: number, max: number): string => `${min}–${max} знака`, letters: 'има букви', hard: 'не е лесна' },
    next: 'НАПРЕД',
    join: 'ВЛЕЗ',
    create: 'СЪЗДАЙ И ИГРАЙ',
    back: 'Назад',
    noAccount: 'Нямаш акаунт? Създай си',
    haveAccount: 'Вече имаш акаунт? Влез',
    /** The name a guest is given: this, a space and digits. */
    guestPrefix: 'Гост',
    guestTitle: 'ИГРАЕШ КАТО ГОСТ',
    guestFresh: (name: string, days: number): string => `Ти си „${name}“. Това устройство те помни, докато играеш поне веднъж на ${days} дни.`,
    connecting: 'Свързване с общия свят…',
    unreachable: 'Общият свят не отговаря. Опитай пак след малко.',
    full: 'Общият свят е пълен. Опитай пак след малко.',
    badName: 'Напиши име, с което да те виждат.',
    /** The player's own password (`PLAYERS` in `net.ts`). */
    /** The password field of a name this device is let in with, unasked. */
    rememberedPlaceholder: 'не е нужна тук',
    hintRemembered: 'Това устройство те помни: влез без парола.',
    badPassword: 'Паролата е от 6 до 12 малки латински букви и цифри (a–z, 0–9).',
    latinOnly: 'В паролата има само латински букви и цифри (a–z, 0–9): смени езика на клавиатурата.',
    taken: (name: string): string => `Името „${name}“ е заето. Избери си друго, а ако е твое, влез с паролата си.`,
    unknown: (name: string): string => `Няма играч „${name}“. Провери името или си създай акаунт.`,
    wrongPassword: (name: string): string => `Грешна парола за „${name}“.`,
    weakPassword: 'Тази парола се познава лесно (като qwerty, abc123 или името ти): измисли си друга.',
    digitsOnly: 'Само цифри се познават лесно (като дата или телефон): добави и букви.',
    forgotten: (name: string): string => `Това устройство вече не помни „${name}“: напиши паролата си.`,
    slow: (seconds: number): string => `Много грешни пароли оттук. Опитай пак след ${seconds} с.`,
    here: (name: string): string => `„${name}“ вече играе. Ако е твой друг прозорец, затвори го или опитай пак след половин минута.`,
    down: 'Сървърът не стига до играчите си. Опитай пак след малко.',
    freshTitle: 'НОВ ИГРАЧ',
    fresh: (name: string): string => `„${name}“ вече е твоето име. С паролата си влизаш и от друго устройство.`,
    joined: (name: string): string => `Ти си в общия свят като ${name}`,
    lost: 'Връзката с общия свят прекъсна.',
    pausedNote: 'Светът не спира: докато си в паузата, героят ти стои.',
    /** The game's own keyboard on a phone (`NAME_KEYBOARD` in `phone.ts`). */
    keys: { space: 'интервал', shift: '⇧', erase: '⌫' },
  },
  pause: {
    title: 'ПАУЗА',
    controls: 'УПРАВЛЕНИЕ',
    record: 'ДОСИЕ',
    resume: 'ПРОДЪЛЖИ',
    /** Playing with ice with other players on or off, and freeze tag (`docs/tasks/frost.md`, stage 5). */
    iceOn: 'ЛЕД: ДА',
    iceOff: 'ЛЕД: НЕ',
    tag: 'ГОНЕНИЦА',
    /** Opens the stats page (`STAT_PAGE`). */
    statsPage: 'СТАТИСТИКА',
    achievementsPage: 'ПОСТИЖЕНИЯ',
    /** What the player has: blasters, clothes, supplies, cars (`render/hud/InventoryPage.ts`). */
    inventoryPage: 'ИНВЕНТАР',
    /** The daily paper, with how many of its missions are done. */
    paperPage: (done: number, all: number): string => `ВЕСТНИК ${done}/${all}`,
    /** The shared world: everyone in the city now, and each one's profile. */
    playersPage: 'ИГРАЧИТЕ',
    /** Their pictures (`render/hud/AlbumPage.ts`). */
    albumPage: 'АЛБУМ',
    audioOn: 'ЗВУК: ДА',
    audioOff: 'ЗВУК: НЕ',
    /** The diagnostics panel (`DIAG`) on or off. */
    diagOn: 'ДАННИ: ДА',
    diagOff: 'ДАННИ: НЕ',
    /** The frame cap (`FRAME_CAP`): frames held to so many a second, or as many as the screen shows. */
    capOn: (fps: number): string => `КАДРИ: ДО ${fps}`,
    capOff: 'КАДРИ: ВСИЧКИ',
    /** How much of the hints is shown (`HINT_LEVELS`). */
    hints: { all: 'ПОДСКАЗКИ: ВСИЧКИ', main: 'ПОДСКАЗКИ: КРАТКИ', off: 'ПОДСКАЗКИ: НЕ' },
    /** On a phone, which has no list of keys: its tips, on or off. */
    hintsOn: 'ПОДСКАЗКИ: ДА',
    newGame: 'НОВА ИГРА',
    /** The shared world: back to the title screen. */
    leave: 'ИЗЛЕЗ',
    saved: 'Играта се записва сама (пари, мисии, статистика).',
    stats: {
      missions: 'Изпълнени мисии',
      jobs: 'Помогнал на хора',
      cash: 'Изкарани пари',
      cars: 'Взети коли',
      distance: 'Изминат път',
      down: 'Болница / арест',
      time: 'Време на улицата',
      achievements: 'Постижения',
    },
    km: 'км',
    min: 'мин',
  },

  /** The daily paper (pause → ВЕСТНИК, `src/data/daily.ts`). */
  daily: {
    title: 'ВЧЕРА В СОФИЯ',
    date: (iso: string): string => iso.split('-').reverse().join('.'),
    note: 'Заглавията са истински. Историите и героите са измислени.',
    kinds: { quick: 'БЪРЗА', drive: 'С КОЛА', person: 'С ЧОВЕК', riddle: 'ЗАГАДКА', big: 'ГОЛЯМАТА' },
    /** What the player can do with a mission: play it, give it up, or why not now. */
    play: 'ИГРАЙ',
    drop: 'ОТКАЖИ СЕ',
    /** A new issue came out while they play. */
    out: 'Излезе новият брой на „Вчера в София“ — виж го от паузата',
    done: 'ГОТОВО ✓',
    busy: 'ПО-КЪСНО',
    missing: 'НЕ Е НА КАРТАТА',
    /** How far the issue's stamp is. */
    toStamp: (left: number): string => (left === 1 ? 'Още 1 мисия до печата' : `Още ${left} мисии до печата`),
    toGold: (left: number): string => (left === 1 ? 'Имаш печата! Още 1 до златния' : `Имаш печата! Още ${left} до златния`),
    gold: 'Златен печат! Целият брой е твой',
    album: (stamps: number, gold: number): string => `Моята София: ${stamps} ${stamps === 1 ? 'печат' : 'печата'}${gold ? `, златни: ${gold}` : ''}`,
    stamped: 'Нов печат в албума „Моята София“!',
    goldStamped: 'Златен печат в албума „Моята София“!',
    dropped: 'Отказа се от мисията',
    refused: 'Мисията не може да започне точно сега',
    /** Closes the paper that lies open as a player comes in, and the story's picture after it. */
    toGame: 'ПРОДЪЛЖИ',
    /** The city's goal of the day (`game/CityGoal.ts`); `title`, `text` and `doneText` are those of an issue that names none. */
    city: {
      kicker: 'ЦЯЛА СОФИЯ ЗАЕДНО',
      title: 'Да напълним вестника',
      text: 'Всяка завършена мисия от броя е точка за града. Събираме заедно.',
      doneText: 'Градът го направи! Утре има нова цел.',
      of: (count: number, goal: number): string => `${count} / ${goal}`,
      mine: (n: number): string => (n === 0 ? 'още нямаш точки' : n === 1 ? 'твоя: 1 точка' : `твои: ${n} точки`),
      prize: (reward: number): string => `за всеки помогнал: $${reward.toLocaleString('en-US')}`,
      done: 'ИЗПЪЛНЕНО ✓',
      chip: (count: number, goal: number): string => `Точка за София! ${count} от ${goal}`,
      reached: 'СОФИЯ УСПЯ!',
      made: (title: string): string => `София успя: „${title}“`,
    },
  },

  /** Achievements (`src/data/achievements.ts`): the banner when one is earned, the page. */
  achievements: {
    earned: 'ПОСТИЖЕНИЕ',
    many: (n: number): string => `${n} ПОСТИЖЕНИЯ`,
    cash: (n: number): string => `+$${n.toLocaleString('en-US')}`,
    /** The page (pause → ПОСТИЖЕНИЯ). */
    title: 'ПОСТИЖЕНИЯ',
    of: (have: number, all: number): string => `${have} / ${all}`,
    done: 'СПЕЧЕЛЕНО',
    prize: (what: string): string => `+ ${what}`,
    page: (at: number, all: number): string => `${at} / ${all}`,
    prev: '‹',
    next: '›',
    /** Another player earned a big one (`TOLD_TO_ALL`). */
    told: (who: string, what: string): string => `★ ${who} спечели „${what}“`,
    /** The title the player goes by (an achievement's name, under theirs for everyone), and how to choose one. */
    titleIs: (name: string): string => `ТИТЛА: ${name}`,
    /** The list of the player's titles, opened by the button on the page's top right. */
    titles: 'ТИТЛИ',
    titlesHow: 'Избери какво да пише под името ти',
    titleNone: 'Без титла',
    titleGiven: 'Дадена лично на теб',
    given: (name: string): string => `★ Имаш нова титла: ${name}`,
    worn: 'ТВОЯТА ТИТЛА',
  },

  /** The players page (pause → ИГРАЧИТЕ) and a player's profile (its counts: `PROFILE` in `src/data/stats.ts`). */
  players: {
    title: 'ИГРАЧИТЕ',
    now: (n: number): string => `${n} В ГРАДА`,
    you: 'ТИ',
    noTitle: 'без титла',
    far: (m: number): string => (m < 1000 ? `на ${Math.round(m / 10) * 10} м` : `на ${(m / 1000).toFixed(1)} км`),
    earned: (n: number): string => `★ ${n}`,
    counts: 'В ГРАДА',
    newest: 'НАЙ-НОВИ ПОСТИЖЕНИЯ',
    none: 'Още няма спечелени',
  },

  /** The stats page (its rows: `STAT_PAGE` in `src/data/stats.ts`). */
  stats: {
    title: 'СТАТИСТИКА',
    back: 'НАЗАД',
    /** Units after a count. */
    km: 'км',
    m: 'м',
    kmh: 'км/ч',
    s: 'с',
    min: 'мин',
    hours: (h: number, min: number) => `${h} ч ${min} мин`,
    /** Nothing yet (a model never driven). */
    none: '—',
  },

  /** The controls as the menus explain them on a computer (a phone: `TOUCH_HELP` in `phone.ts`). */
  keys: [
    ['W A S D / стрелки', 'Ходене · каране (газ, спирачка / назад, волан)'],
    ['Shift', 'Тичане'],
    ['Интервал', 'Скок пеша · ръчна спирачка в колата'],
    ['Мишка', 'Оглеждане'],
    ['F или E', 'Влез / слез от кола · вдигни телефона · говори'],
    ['Tab', 'Карта (влачи, скролвай, клик = точка)'],
    ['T / V', 'Напред до изгрев / ден / залез / нощ · първо / трето лице'],
    ['H / C', 'Клаксон · фото режим: снимай'],
    ['Q', 'Радиото в колата: следваща станция, накрая изключено'],
    ['Ляв бутон / R', 'Пожарната пръска вода натам, накъдето гледаш'],
    ['I', 'Инвентар: бластери, дрехи, запаси, коли'],
    ['M / Esc', 'Без звук · пауза'],
    ['K', 'Подсказки: всички клавиши, само най-важните, скрити'],
    ['F3', 'Данни на живо: кадри, процесор, памет, заявки'],
  ] as [string, string][],

  /**
   * The diagnostics panel (`DIAG`, `render/hud/DiagPanel.ts`): a line a reading, its name
   * first. `null`: what this browser does not tell (only Chrome tells the memory, the
   * connection and the CPU's load; a GPU timer is not on every device).
   */
  diag: {
    title: 'ДАННИ НА ЖИВО',
    frames: (fps: number, ms: number, worst: number): string => `кадри   ${Math.round(fps)} fps · ${ms.toFixed(1)} ms · най-бавен ${Math.round(worst)} ms`,
    /**
     * How busy the page keeps the device: the main thread's busy part of the second, the CPU's
     * load as the system tells it (Chrome on a computer), the GPU's busy part (where it has a timer).
     */
    load: (busy: number, pressure: string | null, gpu: number | null): string =>
      `товар   процесор ${Math.round(busy * 100)}%` +
      (pressure ? ` (${({ nominal: 'спокоен', fair: 'зает', serious: 'претоварен', critical: 'на предела' } as Record<string, string>)[pressure] ?? pressure})` : '') +
      ` · видео ${gpu === null ? '—' : `${Math.round(gpu * 100)}%`}`,
    memory: (usedMb: number | null, limitMb: number | null): string =>
      `памет   ${usedMb === null || limitMb === null ? '— (браузърът не казва)' : `${Math.round(usedMb)} / ${Math.round(limitMb)} MB (${Math.round((usedMb / limitMb) * 100)}%)`}`,
    requests: (n: number, net: number, kb: number): string => `заявки  ${Math.round(n)}/с · ${Math.round(net)}/с по мрежата · ${Math.round(kb)} KB/s`,
    /** The connection as the browser estimates it (Chrome, Android), and the shared world's: from a command to its answer. */
    link: (type: string | null, mbps: number | null, serverMs: number | null): string =>
      `мрежа   ${[type ?? '', mbps !== null ? `~${mbps} Mbps` : '', serverMs !== null ? `сървър ${Math.round(serverMs)} ms` : ''].filter(Boolean).join(' · ') || '— (браузърът не казва)'}`,
    hideKeys: 'F3 скрива',
    hideTouch: 'Пауза → ДАННИ скрива',
  },

  /**
   * The hints (`src/data/hints.ts`, where the keys' and the tips' own words are): the list
   * of keys' title and last row, a tip's heading by its kind, and what the key that steps
   * through the levels says.
   */
  hints: {
    keys: 'КЛАВИШИ',
    how: 'ПОДСКАЗКА',
    fact: 'ЗНАЕШ ЛИ, ЧЕ…',
    /** The list's last row: what the key does next. */
    next: { all: 'Само най-важните', main: 'Скрий подсказките', off: '' },
    level: (level: 'all' | 'main' | 'off', key: string): string =>
      level === 'all' ? 'Подсказки: всички клавиши и съвети' : level === 'main' ? 'Подсказки: само най-важните клавиши' : `Подсказките са скрити · ${key} ги връща`,
  },

  /** The car radio (its stations' names: `src/data/radio.ts`). */
  radio: {
    off: 'Радиото е изключено',
    track: (title: string, artist: string): string => `${title} · ${artist}`,
  },

  hud: {
    /** A price on a shop's counter, in the game's money. */
    price: (amount: number): string => '$' + amount.toLocaleString('bg-BG'),
    /** Under a real place's photo: who took it. */
    photoBy: (author: string): string => (author ? `Снимка: ${author}` : 'Снимка'),
    health: 'ЗДРАВЕ',
    kmh: 'КМ/Ч',
    /** A plane's height above the ground, its throttle lever, and the wings losing their lift. */
    metres: 'М',
    lever: 'ГАЗ',
    stall: 'ПРОПАДАНЕ',
    reverse: 'НАЗАД',
    north: 'С',
    /**
     * Frames a second, the quality step when the view has stepped down (1 is the sharpest),
     * and how much coarser Google's city is drawn to stay within its memory.
     */
    fps: (fps: number, step: number, steps: number, coarser: number): string =>
      `${Math.round(fps)} fps` + (step > 0 ? ` · качество ${step + 1}/${steps}` : '') + (coarser >= 1.05 ? ` · памет ×${coarser.toFixed(1)}` : ''),
    /**
     * The line to the game server, after the frames a second: milliseconds from a command to
     * its answer, and the longest wait between two snapshots of late when the world held its breath.
     */
    line: (answerMs: number, gapMs: number): string => ` · мрежа ${Math.round(answerMs)} ms` + (gapMs >= 100 ? ` · пауза ${Math.round(gapMs)} ms` : ''),
    ringing: (place: string): string => `Звъни телефон до ${place}`,
    hospital: 'В БОЛНИЦАТА',
    hospitalSub: 'Нищо, което лекарите да не могат да оправят.',
    arrested: 'АРЕСТУВАН',
    arrestedSub: 'Дежурният задържа парите за гаранцията.',
    /**
     * Coming round (a banner): out of where, what had happened and what it cost. `why` is how
     * they went down, by its cause (`PlayerLife.damage`), `charge` a crime's (`CRIMES`).
     */
    released: {
      dead: 'ИЗПИСАХА ТЕ',
      busted: 'ПУСНАХА ТЕ',
      from: (place: string): string => `от ${place}`,
      why: { explosion: 'Колата ти избухна с теб вътре' } as Record<string, string>,
      hurt: 'Докараха те в безсъзнание',
      bill: (what: string, cost: number): string => `${what} · сметката е $${cost}`,
      insured: (what: string): string => `${what} · застраховката плати`,
      arrest: (charge: string, cost: number): string => `${charge ? `Арестуваха те за ${charge}` : 'Арестуваха те'} · гаранцията е $${cost}`,
    },
    rotate: 'Завърти телефона хоризонтално',
    dialogNextTouch: 'ДОКОСНИ ▸',
    dialogNextKey: 'ИНТЕРВАЛ ▸',
    pager: 'ПЕЙДЖЪР · ЛИНИЯ 1',
    drift: 'ДРИФТ',
    wanted: 'ГОНЯТ ТЕ ',
    heatLost: 'ИЗПЛЪЗНА ИМ',
    /** Over the bar of an arrest under way: on foot run, in a car drive off. */
    arrest: (inCar: boolean): string => (inCar ? 'АРЕСТУВАТ ТЕ — ПОТЕГЛЯЙ!' : 'АРЕСТУВАТ ТЕ — БЯГАЙ!'),
    /** Where the player stands, on a computer under the street plate. */
    gps: (lat: number, lon: number): string => `GPS  ${lat.toFixed(5)}, ${lon.toFixed(5)}`,
  },

  map: {
    heading: 'ПОЛИГОНА',
    subheading: 'КАРТА · СОФИЯ',
    helpTouch: 'Влачи · щипни за мащаб · докосни = точка / махни я',
    helpKeys: 'Влачи · скрол = мащаб · клик = точка / махни я · Tab затваря',
    jobs: 'МИСИИ',
    locked: '— заключена —',
    /** A booth on the map: the neighbourhood it stands for. */
    booth: (name: string): string => `кабина ${name}`,
    active: 'в момента',
    passed: 'изпълнена · телефонът я повтаря',
    giver: (name: string): string => `телефон · ${name}`,
    previous: 'първо предишната',
    you: 'ТИ',
    /** What each sign on the map is; the places and the chains name themselves (`PLACE_MARKS`, `CHAINS`). */
    legend: {
      title: 'КОЕ КАКВО Е',
      you: 'ти',
      objective: 'цел на мисията',
      waypoint: 'твоя точка',
      phone: 'кабина с мисия',
      booth: 'твоя кабина',
      job: 'човек с работа за теб',
      intel: 'знак от мисия',
      player: 'друг играч',
      police: 'полиция по петите ти',
    },
  },

  /** The line between phone booths (`game/Line.ts`). */
  line: {
    /** The interact key at a booth of one's own that does not ring. */
    prompt: 'Линията · пътувай до друга твоя кабина',
    /** The same at a booth of one's own that rings: the card has the mission too. */
    promptRings: 'Вдигни телефона · мисия или Линията',
    /** The card's first row at a booth that rings: the mission that waits. */
    rings: (title: string): string => `Вдигни: „${title}“`,
    /** The story's next mission rings at another booth than the last one did. */
    ringsAt: (name: string): string => `Следващата мисия звъни на кабина ${name}`,
    title: 'ЛИНИЯТА',
    card: (fare: number, seconds: number): string => `Оттук до всяка твоя кабина: $${fare} и ${seconds} секунди на слушалката. Не мърдай, докато набирам — отдалечиш ли се, връзката пада.`,
    /** A row of the card: a booth to go to, how far it is. */
    to: (name: string, km: string, fare: number): string => `${name} · ${km} км · $${fare}`,
    poor: (name: string, fare: number): string => `${name} · трябват ти $${fare}`,
    missions: 'Мисиите на тази кабина',
    close: 'Затвори',
    /** The prompt while the line dials: the interact key hangs up. */
    dialling: (name: string, left: number): string => `Затвори · свързвам с ${name}… ${left}`,
    dropped: 'Връзката падна — остани до кабината, докато набирам',
    hungUp: 'Затвори. Линията е свободна.',
    noCash: (fare: number): string => `Линията иска $${fare} — нямаш толкова`,
    arrived: 'ЛИНИЯТА',
    /** A booth has become the player's own; and, with two of them, what that is good for. */
    yours: (name: string): string => `Кабина ${name} вече е твоя`,
    opened: (fare: number): string => `Линията е отворена: F на твоя кабина, $${fare} до друга твоя`,
    /** Over the flight down the line: from where to where, and how far is left. */
    flying: (from: string, to: string): string => `${from}  ▸  ${to}`,
    left: (km: string): string => `${km} км`,
    /** On the map over the card: the booth the player stands at. */
    here: 'ТИ СИ ТУК',
  },

  gps: {
    objective: 'ЦЕЛ',
    waypoint: 'ТОЧКА',
    booth: 'ТЕЛЕФОН',
    job: 'ПОРЪЧКА',
    reached: 'Стигна до точката',
  },

  /** A mapped place as a job names it: its kind's word, then its name (`спирка „Дружба“`). */
  placeName: (word: string, name: string): string => `${word} „${name}“`,
  prompt: {
    lineBusy: 'Линията е заета — първо довърши мисията',
    answer: 'Вдигни телефона',
    /** After `answer`, when the booth offers a mission done before: which one. */
    replay: (title: string): string => ` · „${title}“ отново`,
    /** After `answer`, when the booth offers a mission other than the one it rings with. */
    other: (title: string): string => ` · „${title}“`,
    deadLine: 'Няма сигнал — първо предишните мисии',
    talk: (name: string): string => `Говори с ${name}`,
    enter: (car: string): string => `Влез в ${car}`,
    take: (car: string): string => `Вземи ${car}`,
    /** Into another player's car, beside them: they drive. */
    ride: (driver: string): string => `Качи се при ${driver}`,
    /** Getting on a motorbike: you get on it, not into it. */
    mount: (bike: string): string => `Качи се на ${bike}`,
    goIn: (place: string): string => `Влез: ${place}`,
    goOut: 'Излез на улицата',
    /** At a thing of a room that can be used (`PropUse` in src/data/interiors.ts). */
    use: { safe: 'Отвори трезора' },
  },

  /** The player's home (`src/data/home.ts`): the card of its safe. */
  home: {
    safe: {
      title: 'ТРЕЗОР',
      kind: 'вкъщи · само твой',
      holds: (cash: number, safe: number): string =>
        `В джоба: $${cash.toLocaleString('bg-BG')}\nВ трезора: $${safe.toLocaleString('bg-BG')}\nКаквото е в трезора, не го взимат нито в участъка, нито в болницата.`,
      putAll: (cash: number): string => `Внеси всичко ($${cash.toLocaleString('bg-BG')})`,
      put: (amount: number): string => `Внеси $${amount.toLocaleString('bg-BG')}`,
      take: (amount: number): string => `Изтегли $${amount.toLocaleString('bg-BG')}`,
      takeAll: (safe: number): string => `Изтегли всичко ($${safe.toLocaleString('bg-BG')})`,
      close: 'Затвори',
    },
  },

  /** An ambulance hurries past (`src/data/ambulance.ts`). */
  ambulance: {
    near: 'Линейка зад теб! Карай пред нея и разчиствай пътя',
    thanks: (reward: number): string => `Линейката мина навреме благодарение на теб: +$${reward}`,
  },

  /** A driving school's car (`src/data/learner.ts`). */
  learner: { honked: 'Изгасна от притеснение. Не бибиткай, човекът се учи!' },

  /** A van that sells from its hatch (`src/data/vendors.ts`). */
  vendor: {
    wave: (van: string): string => `Помахай на: ${van}`,
    stops: 'Видя те! Спира малко по-напред, иди при прозорчето му отдясно',
    buy: (food: string, price: number): string => `Купи: ${food} ($${price})`,
    at: (van: string): string => `от ${van}`,
    full: 'Толкова сладолед не се носи. Изяж нещо първо!',
    poor: 'Не ти стигат парите. Сладоледът не чака вересия.',
  },

  /** Cars in a row (`src/data/convoys.ts`), by the convoy's id. */
  convoy: {
    joined: { wedding: 'Включи се в сватбата! Карай последен и не се отделяй', officials: 'Залепи се за кортежа. Карай последен и гледай важно' } as Record<string, string>,
    thanks: {
      wedding: (n: number): string => `Кумът черпи: +$${n}`,
      officials: (n: number): string => `Взеха те за човек от охраната: +$${n}`,
    } as Record<string, (n: number) => string>,
    greeted: 'Цялата сватба ти отговаря с клаксони!',
  },

  /** The tow truck and the impound lot (`src/data/towing.ts`). */
  towing: {
    comes: (car: string): string => `ПАЯКЪТ ВДИГА КОЛАТА ТИ (${car}) — ТИЧАЙ!`,
    taken: (car: string, street: string, fee: number): string => `Паякът отнесе ${car} на наказателния паркинг${street ? `, ${street}` : ''} — таксата е $${fee}, мястото е на картата`,
    paid: (fee: number): string => (fee > 0 ? `Плати $${fee} и колата пак е твоя` : 'Пускат те без такса — и без това си без пари'),
    payFor: (car: string, fee: number): string => `Плати $${fee} и вземи ${car}`,
  },

  /** A shop's counter (the items, prices and the seller's lines are in data/shops.ts). */
  shop: {
    offerToday: (name: string): string => `Промоция днес: ${name} на половин цена`,
    offer: (price: string): string => `ПРОМО ${price}`,
    three: 'Купи три храни и четвъртата е подарък!',
    /** Under a food's name: the health it gives back. */
    heals: (n: number): string => `+${n} здраве`,
    bye: 'Довиждане',
    /** At the foot of a shop's shelf. */
    how: (touch: boolean): string => (touch ? 'Всяко докосване купува по едно' : 'Всеки клик купува по едно · 1–9 също · F: довиждане'),
    /** On a thing to keep that the player has already, in place of its price; and what a seller with no line of their own says. */
    have: 'ИМАШ ГО',
    owned: 'Това вече го имаш.',
    /** The same for a thing that is counted, when they carry all they can of it. */
    most: 'ПЪЛНО',
    full: 'Повече не можеш да носиш — имаш предостатъчно. Ела, като ги похарчиш.',
  },

  /** What a player has and keeps (`ITEMS` in src/data/items.ts, `game/Inventory.ts`). */
  inventory: {
    /** Something is theirs: bought, or given by a mission. */
    got: (name: string): string => `Твое е: ${name}`,
    /** The page (pause → ИНВЕНТАР; its tabs' names: `INVENTORY_TABS`). */
    title: 'ИНВЕНТАР',
    /** A tab: how many of its things are theirs, of all there are (the cars: how many). */
    tab: (label: string, have: number, all: number): string => (all ? `${label} ${have}/${all}` : `${label} ${have}`),
    /** On a card of theirs: the thrower in hand, one to take in hand, something worn or to put on, how many of what is counted. */
    held: 'В РЪКАТА',
    take: 'ВЗЕМИ ▸',
    worn: 'ОБЛЕЧЕНО',
    wear: 'ОБЛЕЧИ ▸',
    count: (n: number): string => `×${n}`,
    /** On a card not theirs yet: what it costs and who sells it; one nobody sells. */
    sold: (price: string, where: string): string => (where ? `${price} · ${where}` : price),
    at: (seller: string): string => `при ${seller}`,
    prize: 'НАГРАДА',
    /** Under the cards, what the tab's cards do; a phone is told of no key. */
    hint: {
      thrower: (touch: boolean): string => (touch ? 'Докосни бластер и е в ръката ти' : 'Кликни бластер и е в ръката ти · Q ги сменя, докато играеш'),
      wear: (touch: boolean): string => `${touch ? 'Докосни' : 'Кликни'} дреха: облича и сваля · картинката ѝ: друг цвят · топли и свалена`,
      food: (touch: boolean): string => (touch ? 'Докосни храна и я изяждаш' : 'Кликни храна и я изяждаш · X хапва, докато играеш'),
      supply: (): string => 'Запасите се харчат: всяко ползване взима по едно',
      cars: (touch: boolean): string => (touch ? 'Докосни кола и GPS-ът те води до нея' : 'Кликни кола и GPS-ът те води до нея'),
    },
    noCars: 'Още нямаш своя кола. Купи си от магазина — ще те чака отвън.',
    /** A car of theirs: how far it stands; the GPS leads to it, or would. */
    away: (m: number): string => (m < 30 ? 'до теб' : m < 1000 ? `на ${Math.round(m / 10) * 10} м оттук` : `на ${(m / 1000).toFixed(1).replace('.', ',')} км оттук`),
    gpsOn: 'GPS ВОДИ',
    gps: 'GPS ▸',
    here: 'ТУК Е',
  },

  /** Eating (`game/Eating.ts`). */
  food: {
    ate: (name: string, does: string): string => `${name}: ${does}`,
    healed: (n: number): string => `+${n} здраве`,
    full: 'Здравето ти е пълно, запази си го за после',
    notNow: 'Сега не можеш да ядеш',
    frozen: 'Замръзнал си: само нещо люто ще помогне',
    peelOutside: 'Кората се хвърля само навън, на улицата',
    tired: 'умора',
    inAir: 'Дъвката се дъвче на земята',
    burst: 'ПУК! Балонът се пукна',
    gift: (name: string): string => `Подарък от магазина: ${name}!`,
  },

  notice: {
    welcome: 'Нов си в Полигона. Някъде звъни телефон — следвай розовата стрелка и вдигни.',
    helpTouch: '◀ ▶ волан · ГАЗ / ДРИФТ · оранжевият бутон: слез · докосни малката карта: карта',
    helpKeys: 'WASD кара · мишката оглежда · F влиза / слиза · H клаксон · Tab карта · V изглед · C снимка',
    restored: 'Играта е заредена',
    audioOn: 'Звукът е пуснат',
    audioOff: 'Без звук',
    diagOn: 'Данните на живо са показани',
    diagOff: 'Данните на живо са скрити',
    view: (label: string): string => `${label} · V сменя`,
    tooFast: 'Караш твърде бързо, за да слезеш',
    /** Out of a plane in the air only with room for the canopy to open. */
    inAir: 'Твърде ниско за скок — кацни или се качи по-високо',
    /** Jumped out of a plane. */
    parachute: (touch: boolean): string => `Парашутът се отваря сам · ${touch ? 'джойстикът' : 'WASD'} те насочва`,
    /** A plane caught fire in the air: its engines are gone, it glides. */
    fireAloft: 'САМОЛЕТЪТ ГОРИ — КАЦНИ ИЛИ СКАЧАЙ!',
    /** On getting into a plane: how it flies. */
    planeKeys: (touch: boolean): string =>
      touch ? 'ГАЗ дава мощност · ◀ ▶ завиват · НАГОРЕ и НАДОЛУ движат носа · СЛЕЗ във въздуха: парашут' : 'W / S газ · A / D завой · Space нагоре · Shift надолу · F във въздуха: парашут',
    hoseKeys: (touch: boolean): string =>
      touch ? 'ВОДА пръска натам, накъдето гледаш · БИБИТКА пуска сирената' : 'Ляв бутон или R: вода натам, накъдето гледаш · H: сирена',
    /** A passenger: off only once the car has (almost) stopped. */
    rideStop: 'Изчакай колата да спре, за да слезеш',
    fire: (touch: boolean): string => `МОТОРЪТ ГОРИ — ${touch ? 'СЛЕЗ!' : 'СЛЕЗ! [F]'}`,
    payout: (pct: number): string => `Наградата +${pct}%`,
    mapUpdated: (label: string): string => `Нов знак на картата: ${label}`,
    noEntryWanted: 'С полиция на опашката вътре не те пускат',
    carBought: (car: string): string => `${car} е твоя — чака те отвън`,
    carWaits: (car: string, where: string): string => `${car} е твоя — чака те ${where}`,
    repaired: (car: string): string => `${car} е като нова`,
    noCar: 'Нямаш кола за поправка',
    healed: (amount: number): string => (amount >= 100 ? 'Здравето ти е пълно' : `+${amount} здраве`),
    insured: (times: number): string => `Застраховка: ${times === 1 ? 'следващия път' : `още ${times} пъти`} болницата е безплатна`,
  },

  /** A sight found by a photo (a monument): told to photograph it, and its card. */
  sights: {
    /** What a kind found by a photo is called after a verb (снимай паметника). */
    what: { monument: 'паметника' } as Record<string, string>,
    /** Near one not photographed yet (`game/SightHint.ts`): the steady prompt, its key on a computer. */
    prompt: (what: string, name: string): string => `Снимай ${what || 'го'}${name ? ` „${name}“` : ''}`,
    /** …its second line: why. */
    why: 'и научи какво е',
    /** In photo mode: the one to photograph is in the picture, or where to turn. */
    framed: (name: string): string => `„${name}“ е в кадъра — снимай!`,
    aim: (name: string): string => `Насочи камерата към „${name}“`,
    ok: 'ОК',
    from: (title: string): string => `Из Уикипедия: ${title}`,
    inscription: (words: string): string => `Надписът гласи: „${words}“`,
    nothing: 'Още не знаем повече за този паметник.',
    /** What is mapped of a monument with no article (`SightAbout`), in a sentence or a few. */
    about: (a: { opened?: string; height?: number; material?: string; artist?: string; note?: string; subject?: string }): string => {
      const months = ['януари', 'февруари', 'март', 'април', 'май', 'юни', 'юли', 'август', 'септември', 'октомври', 'ноември', 'декември'];
      const made: Record<string, string> = {
        bronze: 'бронз', stone: 'камък', granite: 'гранит', marble: 'мрамор', concrete: 'бетон', metal: 'метал', steel: 'стомана',
        iron: 'желязо', wood: 'дърво', brick: 'тухли', sandstone: 'пясъчник', limestone: 'варовик', copper: 'мед', plaster: 'гипс',
      };
      const out: string[] = [];
      const end = (t: string): string => (/[.!?…]$/.test(t) ? t : `${t}.`);
      if (a.note) out.push(end(a.note));
      if (a.subject) out.push(end(`Посветен е на ${a.subject}`));
      const [y, m, d] = (a.opened ?? '').split('-').map(Number);
      if (y) out.push(d ? `Открит е на ${d} ${months[m! - 1]} ${y} г.` : m ? `Открит е през ${months[m - 1]} ${y} г.` : `Открит е през ${y} г.`);
      const of = a.material ? made[a.material] : undefined;
      const tall = a.height ? `${String(a.height).replace('.', ',')} м` : '';
      if (tall && of) out.push(`Висок е ${tall}, от ${of}.`);
      else if (tall) out.push(`Висок е ${tall}.`);
      else if (of) out.push(`Направен е от ${of}.`);
      if (a.artist) out.push(end(`Автор: ${a.artist}`));
      return out.join(' ');
    },
    /** A monument's kind as OSM maps it, in words. */
    kind: (kind: string, type: string): string =>
      kind !== 'monument'
        ? ''
        : ({ bust: 'Бюст', statue: 'Статуя', stele: 'Стела', obelisk: 'Обелиск', sculpture: 'Скулптура', memorial: 'Мемориал', war_memorial: 'Военен паметник', stone: 'Паметен камък', relief: 'Релеф', head: 'Глава' } as Record<string, string>)[type] ?? 'Паметник',
  },

  /** The player's album of pictures (`ALBUM`): its page over the pause screen, and what became of a picture. */
  album: {
    title: 'АЛБУМ',
    count: (n: number, max: number): string => `${n} / ${max}`,
    loading: 'Отварям албума…',
    down: 'Албумът не се отваря сега — опитай пак след малко',
    empty: (touch: boolean): string => (touch ? 'Още няма снимки. Докосни фотоапарата и снимай!' : 'Още няма снимки. Натисни C и снимай!'),
    hint: (touch: boolean): string => (touch ? 'Докосни снимка, за да я видиш' : 'Кликни снимка, за да я видиш'),
    /** On a picture the server has not taken in yet, and one it could not. */
    sending: 'качва се…',
    waiting: 'не е качена',
    when: (d: Date): string => {
      const two = (n: number): string => String(n).padStart(2, '0');
      return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()} · ${two(d.getHours())}:${two(d.getMinutes())}`;
    },
    save: 'СВАЛИ',
    remove: 'ИЗТРИЙ',
    sure: 'СИГУРНО ЛИ?',
    saved: (file: string): string => `Свалена: ${file}`,
    pressAgain: 'Снимката е готова — докосни СВАЛИ още веднъж',
    removed: 'Снимката е изтрита',
    notRemoved: 'Не успях да изтрия снимката — опитай пак',
    notLoaded: 'Снимката не се зареди — опитай пак',
    /** Under a picture just taken, while it flies to the album. */
    into: 'В албума',
    full: (max: number): string => `Албумът е пълен (${max}). Изтрий някоя снимка и тази ще влезе`,
    later: 'Снимката още не е качена в албума — ще опитам пак',
  },

  /** Photo mode (src/data/photo.ts): its help line, and what it says when it cannot. */
  photo: {
    helpKeys: 'ФОТО · влачи с мишката: завърти · колелцето: по-близо / по-далеч · Интервал: снимай · C или Esc: излез',
    helpTouch: 'ФОТО · влачи: завърти · с два пръста: по-близо / по-далеч',
    tooFast: 'Спри, за да снимаш',
    failed: 'Снимката не стана — опитай пак',
  },

  /** Which way a place is from another (`{to.dir}` in a job), north first, clockwise. */
  directions: ['на север', 'на североизток', 'на изток', 'на югоизток', 'на юг', 'на югозапад', 'на запад', 'на северозапад'],

  mission: {
    passed: 'МИСИЯТА Е ИЗПЪЛНЕНА',
    failed: 'МИСИЯТА СЕ ПРОВАЛИ',
    jobPassed: 'ПОРЪЧКАТА Е ИЗПЪЛНЕНА',
    jobFailed: 'ПОРЪЧКАТА НЕ СТАНА',
    allDone: 'Телефонът в кабината замлъкна. Кварталът е твой — вдигни пак и кабината ще ти даде мисиите си отново, една по една.',
    hospital: 'Озова се в болницата',
    arrested: 'Арестуваха те',
    carLost: 'Колата изгоря',
    planeLost: 'Самолетът изгоря',
    tooLate: 'Не успя навреме',
    broken: 'Счупи се',
    tooFast: 'Караше твърде бързо',
    /** The answer to someone a job sends you to ask (`say`). */
    heard: 'Благодаря!',
    lostCar: 'Изгуби колата от поглед',
    lostRace: 'Съперникът стигна пръв',
    lostPerson: 'Изгуби го от поглед',
    noticed: 'Усети те',
    tookCar: 'Взе чуждата кола',
    /** What a step may ask the player to drive (`by`), in the words of „Трябва да си с …“. */
    vehicles: { car: 'кола', van: 'бус', truck: 'камион', bike: 'мотор', plane: 'самолет' },
    hints: {
      rightCar: 'Трябва ти колата от мисията — качи се в нея',
      siren: 'Пусни сирената — с клаксона',
      loseCops: 'Първо се отърви от полицията',
      bringCar: 'Докарай колата',
      passenger: 'Пътникът ти не е в колата',
      stop: 'Спри колата',
      stopForThem: 'Спри до тях, за да се качат',
      beside: 'Спри точно до колата, успоредно на нея',
      lifting: 'Кранът вдига колата — не мърдай',
      spray: 'Насочи водата натам и пръскай',
      wet: 'Точно така! Дръж водата там',
      stay: 'Остани тук',
      look: 'Погледни към мястото',
      careful: (left: number): string => (left ? `Внимателно! Още ${left + 1} удара и се чупи` : 'Внимателно! Още един удар и се чупи'),
      onFoot: 'Слез от колата — това е пеша',
      by: (what: string[]): string => `Трябва да си с ${what.join(' или ')}`,
      /** How warm the player is getting to a hidden place: nearest first (`QUEST_TUNING.hidden.heat`). */
      heat: ['Горещо!', 'Топло', 'Хладно', 'Студено'],
      visited: (done: number, all: number): string => `${done} от ${all}`,
      notInPicture: 'Не се вижда на снимката — приближи се и го хвани в средата',
      reachCar: 'Качи се в кола и се приближи — още не е тръгнала',
      keepUp: 'Не го изпускай!',
      tooClose: 'Твърде близо — ще те усети!',
      comeNear: 'Приближи се — още не е тръгнал',
      toStart: 'Застани до съперника и спри',
      count: (n: number): string => `${n}…`,
      go: 'ТРЪГВАЙ!',
      above: (m: number): string => `Издигни се над ${m} м`,
      below: (m: number): string => `По-ниско! Под ${m} м`,
      getOut: 'Излез и бягай — ще избухне!',
      /** `left`: how many more times over it, the last of them the end. */
      slowDown: (kmh: number, left: number): string => (left > 1 ? `По-бавно! До ${kmh} км/ч — още ${left} пъти и край` : `По-бавно! До ${kmh} км/ч — следващия път е край`),
    },
  },
  /** The writers' room's review page (joblab.html, on the dev server). */
  jobLab: {
    title: 'Сценаристите: задачи за преглед',
    run: (when: string, kinds: string, jobs: number, clean: number, decided: number): string => `${when} · ${kinds} · ${jobs} задачи, ${clean} без забележки, ${decided} решени`,
    stage: { writing: 'Сценаристите още пишат: npm run write-jobs -- resume <рън>', editing: 'Редакторът още чете: npm run write-jobs -- resume <рън>', review: '' },
    filters: { open: 'Нерешените', in: 'В играта', all: 'Всички' },
    none: 'Още няма писани задачи. Пусни: npm run write-jobs -- write <вид място>',
    devOnly: 'Страницата работи само на npm run dev',
    where: 'стои при',
    yes: 'Да',
    no: 'Не',
    steps: 'Стъпки',
    metres: (m: number): string => `~${m} м`,
    reward: (n: number): string => `$${n}`,
    limit: 'време',
    editor: (score: number): string => `Редакторът: ${score}/5.`,
    pitch: 'Защо е забавна',
    made: (variant: number, made: number, tries: number): string => `вариант ${variant + 1}: направена ${made} от ${tries} пъти на картата`,
    issues: 'Какво намери програмата',
    variant: (n: number): string => `Вариант ${n + 1}, както го среща играчът`,
    accept: '👍 В играта',
    reject: '👎 Не',
    inGame: 'В играта е',
    rejected: 'Отхвърлена',
    refused: (why: string): string => `Не може: ${why}`,
    dropped: 'Отпаднали при редакцията',
    lines: (n: number): string => `Всичко, което играчът може да прочете (${n} реда)`,
    people: 'Новите хора',
  },
  /** The people lab (peoplelab.html), where the owner looks at the real people and writes notes. */
  peopleLab: {
    gaits: { idle: 'Стои', walk: 'Върви', run: 'Тича', talk: 'Говори' },
    speed: (ms: number): string => `${ms.toFixed(1)} м/с (${(ms * 3.6).toFixed(1)} км/ч)`,
    likeHero: 'Като героя в играта (3,4 м/с)',
    faceUs: 'Обърни към нас',
    profile: 'Обърни в профил',
    hideBoxes: 'Скрий кутиите',
    showBoxes: 'Покажи кутиите',
    numbers: (tris: number, bones: number, height: number, model: string, atlas: string, phone: string): string =>
      `${tris} триъгълника · ${bones} кости · ${height.toFixed(2)} м · модел ${model} · текстура ${atlas} (телефон ${phone})`,
    note: 'Бележка за този човек…',
    notesTitle: 'Бележки за хората (peoplelab):',
    all: 'Общо',
    copied: 'Копирано.',
    notCopied: 'Не можах да копирам: текстът е в полето „Общо“.',
  },
  /** The clothes lab (clotheslab.html). */
  clothesLab: {
    poses: { idle: 'Стои', walk: 'Върви', run: 'Тича', talk: 'Говори', arms: 'Вдига ръце', bike: 'На мотор' },
    views: { all: 'Целият', front: 'Отпред', back: 'Отзад', side: 'Отстрани', collar: 'Яката', nape: 'Яката отзад', cuff: 'Ръкавът' },
    before: 'Покажи го и без дрехи отгоре',
    after: 'Само с дрехите',
    turn: 'Върти се сам',
    stop: 'Спри въртенето',
    color: (n: number): string => `Цвят ${n}`,
    notesTitle: 'Бележки за дрехите (clotheslab):',
    copied: 'Копирано.',
    notCopied: 'Не можах да копирам: маркирай текста и го копирай сам.',
    numbers: (tris: number): string => `дрехите: ${tris} триъгълника`,
  },
  /** Snowballs and frost (`src/data/frost.ts`): what people say, what the player is told. */
  frost: {
    /** A person hit, not frozen yet. */
    hit: ['Ей!', 'Ей, бе!', 'Студено!', 'Ау, сняг!', 'Хей!', 'Ееей!'],
    /** A person frozen. */
    froze: ['Замръзнах!', '…', 'Брр…'],
    /** A person thawed out. */
    thawed: ['Бррр!', 'Бррррр!', 'Ухх, студ!', 'Ще ти дам аз!', 'Леле!'],
    /** The player is frozen: how to get out. */
    breakOut: (touch: boolean): string => (touch ? 'ЗАМРЪЗНА! Натискай СКОК' : 'ЗАМРЪЗНА! Натискай [Space]'),
    /** Playing with ice with other players: switched on and off (pause → ЛЕД). */
    iceOn: 'Играеш с лед: другите играчи с лед могат да те замразят',
    iceOff: 'Вече не играеш с лед с другите',
    /** Гоненица на замръзване. */
    tag: {
      title: 'ГОНЕНИЦА',
      teams: ['СИНИТЕ', 'ЧЕРВЕНИТЕ'] as const,
      start: (team: string): string => `Ти си от ${team}. Замрази другия отбор, спасявай своите с докосване!`,
      few: 'За гоненица трябват поне двама наблизо, които играят с лед',
      busy: 'Вече тече гоненица',
      freed: (name: string): string => `Размрази ${name}!`,
      won: 'Твоят отбор спечели!',
      lost: 'Другият отбор спечели. Следващия път!',
      draw: 'Времето свърши: равен резултат',
      held: 'Замръзнал си! Чакай съотборник да те докосне',
    },
    /** Over a car whose engine a shot froze. */
    engine: 'Моторът замръзна!',
    /** A cup of cocoa drunk (how many are left). */
    cocoa: (left: number): string => `Горещ шоколад! Остават ти ${left}`,
    /** How to drink a cup while frozen. */
    drink: (touch: boolean, cups: number): string => (touch ? `ШОКОЛАД (${cups}) те размразява` : `[G] горещ шоколад (${cups})`),
    /** A thrower taken in hand (bought, or switched to: Q, СМЕНИ). */
    inHand: (name: string): string => `В ръката: ${name}`,
    /** The load of the thrower in hand, by the trigger's button. */
    load: (name: string, n: number, of: number): string => `${name} ${n}/${of}`,
  },
};
