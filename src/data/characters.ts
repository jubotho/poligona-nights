/**
 * CHARACTER REGISTRY — the Sofia contacts who speak in dialogs. Portraits are drawn
 * from `portrait` (see render/PortraitRenderer.ts), or painted (`art`).
 */
import type { ArtName } from './art';
import { WRITTEN } from './written';

export interface PortraitSpec {
  skin: string;
  hair: string;
  hairStyle: 'short' | 'slick' | 'bald' | 'long' | 'bun' | 'buzz' | 'curly' | 'quiff';
  beard: 'none' | 'stubble' | 'full' | 'mustache' | 'goatee' | 'vandyke';
  glasses: 'none' | 'shades' | 'round' | 'square';
  hat: 'none' | 'cap' | 'beanie' | 'flatcap' | 'headset';
  hatColor: string;
  jacket: string;
  shirt: string;
  /** A jacket over a shirt (the default), or a plain T-shirt in the jacket's colour. */
  top?: 'jacket' | 'tee';
  /** Iris colour; dark when left out. */
  eyes?: string;
  /** A closed-lipped smile at rest (0..1), with the lips in `lips`. */
  smile?: number;
  lips?: string;
  /** Rosy cheeks, 0..1. */
  blush?: number;
  /** How far the brows slope down to the nose: 1 a hard look (the default), 0 level, below 0 friendly. */
  browTilt?: number;
  /** Face proportions: 0.85 (narrow) – 1.2 (wide), and age 0 (young) – 1 (old). */
  jaw: number;
  age: number;
  extras: ('scar' | 'cigarette' | 'earring' | 'chain' | 'mole' | 'toothpick')[];
  /** Backdrop gradient behind the bust. */
  bg: [string, string];
}

export interface CharacterDef {
  id: string;
  name: string;
  role: string;
  /** Faction accent colour used for the pager frame and map blips. */
  color: string;
  /** Whose body they have in the street: a man's or a woman's, always the same one. Without it, anyone's. */
  body?: 'm' | 'f';
  /**
   * The very body they wear, when a man's or a woman's is not enough to know them by (an old
   * man must not walk the street as a lad in a tracksuit): a key of `bodies` in
   * `peopleModels.json`, seen on `peoplelab.html`.
   */
  wears?: string;
  portrait: PortraitSpec;
  /** Their painted face, shown in place of `portrait` once it has loaded. */
  art?: ArtName;
}

const OWN: CharacterDef[] = [
  {
    id: 'player', name: 'Ти', role: 'От кв. Полигона', color: '#28e0ff',
    portrait: {
      skin: '#e2b48c', hair: '#2a2018', hairStyle: 'short', beard: 'stubble', glasses: 'none', hat: 'none', hatColor: '#000000',
      jacket: '#27303d', shirt: '#c8473b', jaw: 1, age: 0.25, extras: [], bg: ['#12324a', '#0a1420'],
    },
  },
  {
    // a real friend of the owner's, drawn after his photo (owner, 2026-12-15); the photo is kept nowhere
    id: 'andy', name: 'Анди Реакта', role: 'Има задача за всеки · Полигона', color: '#ffb02e', body: 'm',
    portrait: {
      skin: '#efc2a3', hair: '#6b4a30', hairStyle: 'quiff', beard: 'vandyke', glasses: 'none', hat: 'none', hatColor: '#000000',
      jacket: '#16171b', shirt: '#16171b', top: 'tee', eyes: '#6d5a2a', smile: 0.8, lips: '#c9726c', blush: 0.55,
      browTilt: -0.3, jaw: 1.12, age: 0.18, extras: [], bg: ['#1e5560', '#0a171b'],
    },
  },
  {
    // keeps the corner shop on Иван Абаджиев (it was Миро's), as the owner described him (2026-12-15)
    id: 'plamen', name: 'Пламен', role: 'Магазинът на Иван Абаджиев · бившият на Миро', color: '#ff8a3d', body: 'm',
    portrait: {
      skin: '#e0b08a', hair: '#3b2f27', hairStyle: 'short', beard: 'stubble', glasses: 'none', hat: 'none', hatColor: '#000000',
      jacket: '#2c4a7a', shirt: '#e8e2d2', smile: 0.6, browTilt: -0.2, jaw: 0.86, age: 0.38, extras: [], bg: ['#5a2c10', '#170c05'],
    },
  },
  // at the tills of the supermarkets (chains.ts), one a chain
  {
    id: 'toni', name: 'Тони', role: 'Каса · Лидл', color: '#5b8dea', body: 'm',
    portrait: {
      skin: '#e2b48c', hair: '#3a2a1c', hairStyle: 'buzz', beard: 'none', glasses: 'none', hat: 'none', hatColor: '#000000',
      jacket: '#1d4fa8', shirt: '#1d4fa8', top: 'tee', smile: 0.8, browTilt: -0.2, jaw: 1.0, age: 0.2, extras: [], bg: ['#1d4fa8', '#081a3a'],
    },
  },
  {
    id: 'vanya', name: 'Ваня', role: 'Каса · Кауфланд', color: '#ff6b74', body: 'f',
    portrait: {
      skin: '#f0c9a4', hair: '#6e3a1e', hairStyle: 'bun', beard: 'none', glasses: 'square', hat: 'none', hatColor: '#000000',
      jacket: '#d3212d', shirt: '#d3212d', top: 'tee', smile: 0.7, blush: 0.3, browTilt: -0.2, jaw: 0.9, age: 0.45, extras: ['earring'], bg: ['#a81a24', '#2a0609'],
    },
  },
  {
    id: 'gergana', name: 'Гергана', role: 'Каса · Билла', color: '#f2c21a', body: 'f',
    portrait: {
      skin: '#f5d6ba', hair: '#b9803a', hairStyle: 'bun', beard: 'none', glasses: 'none', hat: 'none', hatColor: '#000000',
      jacket: '#f2c21a', shirt: '#f2c21a', top: 'tee', smile: 0.9, blush: 0.4, browTilt: -0.3, jaw: 0.9, age: 0.3, extras: ['earring'], bg: ['#c98a00', '#2e2000'],
    },
  },
  {
    // at the till of „Шосе Бургер“, the one by Петър Протич
    id: 'desi', name: 'Деси', role: 'Каса · Шосе Бургер', color: '#ff8a1f', body: 'f',
    portrait: {
      skin: '#f0c9a4', hair: '#5a3a22', hairStyle: 'bun', beard: 'none', glasses: 'none', hat: 'cap', hatColor: '#ff8a1f',
      jacket: '#0f5f5c', shirt: '#0f5f5c', top: 'tee', smile: 0.8, blush: 0.4, browTilt: -0.3, jaw: 0.9, age: 0.2, extras: ['earring'], bg: ['#0f5f5c', '#06201f'],
    },
  },
  {
    // at the till of „Шосе Бургер“, the one on the boulevard itself
    id: 'kaloyan', name: 'Калоян', role: 'Каса · Шосе Бургер', color: '#ff8a1f', body: 'm',
    portrait: {
      skin: '#e2b48c', hair: '#1c1611', hairStyle: 'buzz', beard: 'none', glasses: 'square', hat: 'cap', hatColor: '#ff8a1f',
      jacket: '#0f5f5c', shirt: '#0f5f5c', top: 'tee', smile: 0.7, browTilt: -0.2, jaw: 1.0, age: 0.22, extras: [], bg: ['#0f5f5c', '#06201f'],
    },
  },
  {
    id: 'rumi', name: 'Кристал Клиър', role: 'Диспечерка на таксита · Радио 91', color: '#ffe14a', body: 'f',
    portrait: {
      skin: '#f0c9a4', hair: '#8a2f2a', hairStyle: 'bun', beard: 'none', glasses: 'round', hat: 'headset', hatColor: '#222222',
      jacket: '#6b4a7a', shirt: '#e6dccb', jaw: 0.95, age: 0.7, extras: ['cigarette', 'earring'], bg: ['#5c5210', '#1a1808'],
    },
  },
  {
    id: 'stoyan', name: 'Големият Брад', role: 'Старейшина на блока · вход Б', color: '#7ee081', body: 'm', art: 'face-stoyan',
    portrait: {
      skin: '#e2b48c', hair: '#d8d4cc', hairStyle: 'bald', beard: 'mustache', glasses: 'square', hat: 'flatcap', hatColor: '#4b4436',
      jacket: '#4d5a45', shirt: '#b8b09a', jaw: 1.08, age: 0.95, extras: ['mole'], bg: ['#1f4a2a', '#0a160d'],
    },
  },
  {
    id: 'kiro', name: 'Кирчо Малкия', role: 'Тарторът на другата тайфа', color: '#ff4d5e', body: 'm', art: 'face-kiro',
    portrait: {
      skin: '#e2b48c', hair: '#0d0d0f', hairStyle: 'slick', beard: 'goatee', glasses: 'shades', hat: 'none', hatColor: '#000000',
      jacket: '#7a1f2b', shirt: '#111114', jaw: 1.22, age: 0.4, extras: ['chain', 'scar'], bg: ['#5a1020', '#17060a'],
    },
  },
  {
    id: 'mira', name: 'Мира Папагала', role: 'Мозъкът · виждаш я само веднъж', color: '#c36bff', body: 'f', art: 'face-mira',
    portrait: {
      skin: '#f5d6ba', hair: '#3a1c5a', hairStyle: 'long', beard: 'none', glasses: 'none', hat: 'beanie', hatColor: '#15171c',
      jacket: '#1b1d26', shirt: '#28e0ff', jaw: 0.88, age: 0.15, extras: ['earring'], bg: ['#3a1466', '#0d0618'],
    },
  },
  {
    id: 'doncho', name: 'Дончо', role: 'Куриер · не задава въпроси', color: '#ff8a3d', body: 'm', art: 'face-doncho',
    portrait: {
      skin: '#f0c9a4', hair: '#3a2a1c', hairStyle: 'curly', beard: 'stubble', glasses: 'none', hat: 'cap', hatColor: '#e56b1f',
      jacket: '#e56b1f', shirt: '#2a2d33', jaw: 0.92, age: 0.2, extras: [], bg: ['#5a2c10', '#170c05'],
    },
  },
  // ---- Act 1 (docs/tasks/story.md): the names are the owner's; the two of the lake have none
  {
    id: 'dusk', name: 'Мелън Дъск', role: 'Инвеститор · „Спейс Кекс“ ЕООД', color: '#9be7ff', body: 'm', art: 'face-dusk',
    portrait: {
      skin: '#f0d2b6', hair: '#e8e6df', hairStyle: 'slick', beard: 'none', glasses: 'round', hat: 'none', hatColor: '#000000',
      jacket: '#d3d8de', shirt: '#f4f4f0', browTilt: 0, smile: 0.5, jaw: 0.88, age: 0.5, extras: [], bg: ['#1d4a5a', '#08161c'],
    },
  },
  {
    id: 'ribar', name: 'рибарят', role: 'Езерото в Дружба · видял е всичко', color: '#8fd6a0', body: 'm', wears: 'male_adult_05', art: 'face-ribar',
    portrait: {
      skin: '#d9a77c', hair: '#8d8d86', hairStyle: 'short', beard: 'stubble', glasses: 'none', hat: 'cap', hatColor: '#4b5a3a',
      jacket: '#4b5a3a', shirt: '#8a7a5a', browTilt: 0.3, jaw: 1.05, age: 0.75, extras: ['toothpick'], bg: ['#24402e', '#0a140e'],
    },
  },
  {
    id: 'dyado', name: 'дядото', role: 'Гаражът до бл. 70 · записва номерата', color: '#d9b36a', body: 'm', wears: 'male_adult_13', art: 'face-dyado',
    portrait: {
      skin: '#e6c3a1', hair: '#d8d8d2', hairStyle: 'bald', beard: 'mustache', glasses: 'round', hat: 'none', hatColor: '#000000',
      jacket: '#8a8d92', shirt: '#f0efe8', browTilt: 1, jaw: 0.9, age: 0.95, extras: [], bg: ['#4a3a1c', '#140f06'],
    },
  },
  // ---- neighbours who stop you on the street with a small job (src/data/jobs.ts)
  {
    id: 'baba_pena', name: 'баба Пена', role: 'Пенсионерка · знае всички в блока', color: '#ffd23a', body: 'f',
    portrait: {
      skin: '#f0c9a4', hair: '#d8d4cc', hairStyle: 'bun', beard: 'none', glasses: 'round', hat: 'none', hatColor: '#000000',
      jacket: '#7b5a6a', shirt: '#e6dccb', smile: 0.7, blush: 0.45, browTilt: -0.4, jaw: 0.95, age: 0.92, extras: ['mole'], bg: ['#5a4a14', '#1a1606'],
    },
  },
  {
    id: 'dyado_kolyo', name: 'дядо Кольо', role: 'Пенсионер · играе табла пред входа', color: '#ffd23a', body: 'm',
    portrait: {
      skin: '#e2b48c', hair: '#e6e2da', hairStyle: 'bald', beard: 'mustache', glasses: 'square', hat: 'flatcap', hatColor: '#5b5248',
      jacket: '#5d6b5a', shirt: '#b8b09a', smile: 0.5, browTilt: -0.2, jaw: 1.05, age: 0.95, extras: [], bg: ['#5a4a14', '#1a1606'],
    },
  },
  {
    id: 'teodora', name: 'Теди', role: 'Студентка · живее под наем в блока', color: '#ffd23a', body: 'f',
    portrait: {
      skin: '#f5d6ba', hair: '#6e3a1e', hairStyle: 'long', beard: 'none', glasses: 'none', hat: 'none', hatColor: '#000000',
      jacket: '#3f6fa8', shirt: '#3f6fa8', top: 'tee', smile: 0.8, blush: 0.5, browTilt: -0.3, jaw: 0.88, age: 0.12, extras: ['earring'], bg: ['#14405a', '#06131c'],
    },
  },
  {
    id: 'lili', name: 'кака Лили', role: 'Майка на три деца · винаги бърза', color: '#ffd23a', body: 'f',
    portrait: {
      skin: '#e2b48c', hair: '#3a2a1c', hairStyle: 'curly', beard: 'none', glasses: 'none', hat: 'none', hatColor: '#000000',
      jacket: '#d97a9b', shirt: '#e8e2d2', smile: 0.6, blush: 0.4, browTilt: -0.2, jaw: 0.92, age: 0.35, extras: [], bg: ['#5a1f3a', '#1a0a12'],
    },
  },
  {
    id: 'misho', name: 'Мишо', role: 'Готви в квартала · доставя и сам', color: '#ffd23a', body: 'm',
    portrait: {
      skin: '#e0b08a', hair: '#1c1611', hairStyle: 'short', beard: 'full', glasses: 'none', hat: 'cap', hatColor: '#e3ddcf',
      jacket: '#e3ddcf', shirt: '#e3ddcf', top: 'tee', smile: 0.7, browTilt: -0.2, jaw: 1.1, age: 0.4, extras: [], bg: ['#5a2c10', '#170c05'],
    },
  },
  {
    id: 'vanko', name: 'Ванко', role: 'Батко от блока · все пита кой е най-бърз', color: '#ffd23a', body: 'm',
    portrait: {
      skin: '#e2b48c', hair: '#111111', hairStyle: 'buzz', beard: 'stubble', glasses: 'none', hat: 'none', hatColor: '#000000',
      jacket: '#1d2f57', shirt: '#15171c', smile: 0.4, browTilt: 0.3, jaw: 1.15, age: 0.25, extras: ['chain'], bg: ['#10285a', '#050a17'],
    },
  },
  {
    id: 'dispatch', name: 'Полицията · диспечер', role: 'СДВР · канал 4', color: '#4d8dff',
    portrait: {
      skin: '#e2b48c', hair: '#1c1611', hairStyle: 'short', beard: 'none', glasses: 'shades', hat: 'cap', hatColor: '#101831',
      jacket: '#22325e', shirt: '#dfe6f5', jaw: 1.05, age: 0.45, extras: [], bg: ['#10285a', '#050a17'],
    },
  },
  {
    id: 'chicho_gosho', name: 'чичо Гошо', role: 'Пенсионер · чете вестника на спирката', color: '#ffd23a', body: 'm',
    portrait: {
      skin: '#e8bd96', hair: '#bdb8ae', hairStyle: 'short', beard: 'mustache', glasses: 'square', hat: 'flatcap', hatColor: '#3d4652',
      jacket: '#5a5f4a', shirt: '#d8d2c0', smile: 0.45, browTilt: -0.1, jaw: 1.05, age: 0.85, extras: [], bg: ['#5a4a14', '#1a1606'],
    },
  },
  {
    id: 'lelya_maria', name: 'леля Мария', role: 'Дошла от село · с касетка буркани', color: '#ffd23a', body: 'f',
    portrait: {
      skin: '#eec4a0', hair: '#6b4a32', hairStyle: 'bun', beard: 'none', glasses: 'none', hat: 'none', hatColor: '#000000',
      jacket: '#8a3d3d', shirt: '#e9e0cf', smile: 0.8, blush: 0.6, browTilt: -0.5, jaw: 1.0, age: 0.7, extras: [], bg: ['#5a4a14', '#1a1606'],
    },
  },
  {
    id: 'bobi', name: 'Боби', role: 'Татко на малката Ния · не е спал от вчера', color: '#ffd23a', body: 'm',
    portrait: {
      skin: '#e6b994', hair: '#3a2a1e', hairStyle: 'short', beard: 'stubble', glasses: 'none', hat: 'none', hatColor: '#000000',
      jacket: '#33404f', shirt: '#9aa7b4', top: 'tee', smile: 0.1, browTilt: -0.6, jaw: 1.0, age: 0.4, extras: [], bg: ['#5a4a14', '#1a1606'],
    },
  },
  {
    id: 'sasho', name: 'Сашо', role: 'Програмист · снощи се прибра късно', color: '#ffd23a', body: 'm',
    portrait: {
      skin: '#f0c6a2', hair: '#2a2420', hairStyle: 'curly', beard: 'goatee', glasses: 'round', hat: 'none', hatColor: '#000000',
      jacket: '#2b2f38', shirt: '#4f7a5a', top: 'tee', smile: 0.3, browTilt: -0.3, jaw: 0.95, age: 0.3, extras: [], bg: ['#5a4a14', '#1a1606'],
    },
  },
  {
    id: 'baba_stefka', name: 'баба Стефка', role: 'Пенсионерка · с пазарската количка', color: '#ffd23a', body: 'f',
    portrait: {
      skin: '#efc8a6', hair: '#cfc9c0', hairStyle: 'curly', beard: 'none', glasses: 'round', hat: 'none', hatColor: '#000000',
      jacket: '#4d6a7b', shirt: '#efe6d6', smile: 0.75, blush: 0.5, browTilt: -0.5, jaw: 0.92, age: 0.95, extras: [], bg: ['#5a4a14', '#1a1606'],
    },
  },
  {
    id: 'niki', name: 'Ники', role: 'Студент · с тонколоната под мишница', color: '#ffd23a', body: 'm',
    portrait: {
      skin: '#e8b98f', hair: '#c79a4a', hairStyle: 'quiff', beard: 'none', glasses: 'none', hat: 'cap', hatColor: '#d94a2b',
      jacket: '#1f7a6a', shirt: '#f2f2f2', top: 'tee', smile: 0.9, browTilt: -0.4, jaw: 0.95, age: 0.15, extras: ['earring'], bg: ['#5a4a14', '#1a1606'],
    },
  },
  {
    id: 'bai_stoyan', name: 'бай Стоян', role: 'Механик · кабелите винаги са в багажника', color: '#ffd23a', body: 'm',
    portrait: {
      skin: '#d9a77e', hair: '#4a4640', hairStyle: 'buzz', beard: 'full', glasses: 'none', hat: 'cap', hatColor: '#2d3e63',
      jacket: '#2d3e63', shirt: '#c9c2b2', smile: 0.55, browTilt: 0.1, jaw: 1.15, age: 0.6, extras: [], bg: ['#5a4a14', '#1a1606'],
    },
  },
  {
    id: 'kristina', name: 'Кристина', role: 'Бърза за офиса · с лаптоп чанта', color: '#ffd23a', body: 'f',
    portrait: {
      skin: '#f2cdb0', hair: '#7a3b22', hairStyle: 'long', beard: 'none', glasses: 'none', hat: 'none', hatColor: '#000000',
      jacket: '#1e2a3a', shirt: '#e8e2f0', smile: 0.5, blush: 0.3, browTilt: -0.2, jaw: 0.9, age: 0.3, extras: ['earring'], bg: ['#5a4a14', '#1a1606'],
    },
  },
  {
    id: 'zhoro', name: 'Жоро', role: 'Кварталният активист · снима всичко', color: '#ffd23a', body: 'm', wears: 'male_adult_07', art: 'face-zhoro',
    portrait: {
      skin: '#e4b48e', hair: '#1c1a18', hairStyle: 'slick', beard: 'vandyke', glasses: 'square', hat: 'beanie', hatColor: '#3b5a2a',
      jacket: '#5a3b2a', shirt: '#d9d0bc', smile: 0.6, browTilt: -0.3, jaw: 1.0, age: 0.45, extras: [], bg: ['#5a4a14', '#1a1606'],
    },
  },
  // ---- the people of the daily paper (src/data/daily/)
  {
    id: 'krasi', name: 'Краси', role: 'Татко от тази нощ · по пантофи', color: '#ffd23a', body: 'm',
    portrait: {
      skin: '#e8bd98', hair: '#3a2a1c', hairStyle: 'curly', beard: 'stubble', glasses: 'round', hat: 'none', hatColor: '#000000',
      jacket: '#4a6a8a', shirt: '#f0e6d2', smile: 0.9, blush: 0.5, browTilt: -0.5, jaw: 0.98, age: 0.3, extras: [], bg: ['#5a4a14', '#1a1606'],
    },
  },
  {
    id: 'vasko_koledar', name: 'Васко', role: 'Коледар · цялата пета група', color: '#ffd23a', body: 'm',
    portrait: {
      skin: '#dfae86', hair: '#2a2018', hairStyle: 'short', beard: 'mustache', glasses: 'none', hat: 'beanie', hatColor: '#1c1a18',
      jacket: '#efe6d2', shirt: '#a8242c', smile: 0.6, blush: 0.4, browTilt: -0.2, jaw: 1.08, age: 0.45, extras: [], bg: ['#5a4a14', '#1a1606'],
    },
  },
  {
    id: 'moni_koledar', name: 'Мони', role: 'Коледар · знае втория куплет, но не и пътя', color: '#ffd23a', body: 'm',
    portrait: {
      skin: '#f0c9a4', hair: '#7a4a24', hairStyle: 'curly', beard: 'none', glasses: 'none', hat: 'beanie', hatColor: '#1c1a18',
      jacket: '#efe6d2', shirt: '#a8242c', smile: 0.7, blush: 0.6, browTilt: -0.4, jaw: 0.9, age: 0.15, extras: [], bg: ['#5a4a14', '#1a1606'],
    },
  },
  {
    id: 'iva_bagazh', name: 'Ива', role: 'Багажното на летището · колега на едно куче', color: '#ffd23a', body: 'f',
    portrait: {
      skin: '#eec3a0', hair: '#2b1d16', hairStyle: 'bun', beard: 'none', glasses: 'none', hat: 'cap', hatColor: '#1e3a5a',
      jacket: '#1e3a5a', shirt: '#dfe6ee', smile: 0.5, browTilt: 0, jaw: 0.92, age: 0.35, extras: [], bg: ['#5a4a14', '#1a1606'],
    },
  },
  {
    id: 'pesho_taxi', name: 'Пешо', role: 'Таксиджия · Терминал 1', color: '#ffe14a', body: 'm',
    portrait: {
      skin: '#d6a47a', hair: '#5a544c', hairStyle: 'bald', beard: 'mustache', glasses: 'shades', hat: 'flatcap', hatColor: '#3a3428',
      jacket: '#5a4a2a', shirt: '#d8d0bc', smile: 0.4, jaw: 1.15, age: 0.6, extras: ['toothpick'], bg: ['#5c5210', '#1a1808'],
    },
  },
  {
    id: 'gencho', name: 'Генчо', role: 'Пътник за Мюнхен · с 14 кила луканка', color: '#ffd23a', body: 'm',
    portrait: {
      skin: '#e2b08a', hair: '#6a6258', hairStyle: 'short', beard: 'full', glasses: 'none', hat: 'flatcap', hatColor: '#4a3a24',
      jacket: '#6a4a2a', shirt: '#c9b48a', smile: 0.8, blush: 0.5, browTilt: -0.4, jaw: 1.18, age: 0.6, extras: [], bg: ['#5a4a14', '#1a1606'],
    },
  },
];

/** The game's people, and the ones the writers' room brought (`written.ts`). */
export const CHARACTERS: CharacterDef[] = [...OWN, ...WRITTEN.characters];

export const CHARACTER_BY_ID: Record<string, CharacterDef> = Object.fromEntries(CHARACTERS.map((c) => [c.id, c]));
export const getCharacter = (id: string): CharacterDef => CHARACTER_BY_ID[id] ?? CHARACTERS[0]!;
