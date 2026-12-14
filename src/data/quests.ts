import type { AnchorSpec } from '../world/WorldMap';

/**
 * QUEST REGISTRY — add an entry here to add a mission. Steps are chained by the
 * QuestSystem state machine; locations are anchors resolved against the real map
 * (street names, landmarks) with a relative-position fallback, never raw coordinates.
 */
export type QuestStepType =
  | 'GO_TO_LOCATION' | 'TALK_TO_NPC' | 'STEAL_VEHICLE' | 'ELIMINATE_TARGET'
  | 'LOSE_WANTED_LEVEL' | 'DELIVER_VEHICLE' | 'SURVIVE_TIMER';

/** World-changing actions a quest (or a dialog) can trigger. */
export type QuestAction =
  | { do: 'spawnVehicle'; tag: string; vehicle: string; at: AnchorSpec; color?: string }
  | { do: 'spawnNpc'; tag: string; npc: string; at: AnchorSpec; count?: number; character?: string; hostile?: boolean }
  | { do: 'spawnPickup'; tag: string; pickup: string; at: AnchorSpec }
  | { do: 'ambush'; tag: string; vehicle: string; count: number }
  | { do: 'setWanted'; level: number; mode?: 'set' | 'atLeast' | 'atMost'; hold?: number }
  | { do: 'makeHostile'; tag: string }
  | { do: 'dismiss'; tag: string }
  | { do: 'follow'; tag: string }
  | { do: 'despawn'; tag: string }
  | { do: 'message'; from: string; text: string }
  | { do: 'setTime'; preset: 'day' | 'dusk' | 'night' }
  | { do: 'giveWeapon'; weapon: string; ammo: number }
  | { do: 'giveArmor'; amount: number }
  | { do: 'giveCash'; amount: number };

export interface QuestStepDef {
  type: QuestStepType;
  /** Objective line. `{place}` → resolved street / landmark, `{n}` → targets left, `{time}` → timer. */
  text: string;
  at?: AnchorSpec;
  /** Arrival radius in metres. */
  radius?: number;
  /** Vehicle / NPC / target group this step is about. */
  tag?: string;
  /** STEAL_VEHICLE: any vehicle of this type counts (it is then tagged with `tag`). */
  vehicleType?: string;
  /** TALK_TO_NPC: dialog tree to run. */
  dialog?: string;
  /** SURVIVE_TIMER. */
  seconds?: number;
  orWantedCleared?: boolean;
  /** Arrival only counts while the wanted level is at most this. */
  maxWanted?: number;
  /** GO_TO_LOCATION: must be driving this tagged vehicle. */
  inVehicle?: string;
  /** DELIVER_VEHICLE: this tagged NPC must be on board. */
  withNpc?: string;
  /** Tagged NPCs / vehicles that must survive this step, or the mission fails. */
  protect?: string[];
  onStart?: QuestAction[];
  onDone?: QuestAction[];
}

export interface QuestDef {
  id: string;
  title: string;
  tagline: string;
  /** Character id of the contact on the phone. */
  giver: string;
  /** Where the mission payphone rings. */
  payphone: AnchorSpec;
  /** Quest ids that must be completed first. */
  requires: string[];
  reward: number;
  rewardWeapon?: { weapon: string; ammo: number };
  /** Dialog tree played when the phone is answered. */
  offer: string;
  steps: QuestStepDef[];
  completeText: string;
  failText: string;
}

const rel = (u: number, v: number, snap: AnchorSpec['snap'] = 'road'): AnchorSpec => ({ kind: 'rel', u, v, snap });

// ---- shared places (real Poligona names; `fallback` keeps them valid on any map) ----
const MALL_LOT: AnchorSpec = { kind: 'landmark', name: 'Electrip - The Mall outdoor parking', snap: 'yard', fallback: rel(0.42, 0.9, 'yard') };
const VASKO_YARD: AnchorSpec = { kind: 'road', name: 'Иван Абаджиев', t: 0.22, snap: 'yard', fallback: rel(0.45, 0.45, 'yard') };
const GABCO: AnchorSpec = { kind: 'landmark', name: 'Gabco', snap: 'road', fallback: rel(0.3, 0.3) };
const GABCO_CURB: AnchorSpec = { kind: 'landmark', name: 'Gabco', snap: 'curb', fallback: rel(0.3, 0.3, 'curb') };
const LIGURIA: AnchorSpec = { kind: 'landmark', name: 'Liguria', snap: 'road', fallback: rel(0.08, 0.8) };
const CAB_SPOT: AnchorSpec = { kind: 'landmark', name: 'McDonald', snap: 'yard', fallback: rel(0.25, 0.72, 'yard') };
const KIRO_YARD: AnchorSpec = { kind: 'road', name: 'Петър Протич', t: 0.72, snap: 'yard', fallback: rel(0.55, 0.52, 'yard') };
const KIRO_SPOT: AnchorSpec = { kind: 'near', of: KIRO_YARD, dist: 7, bearing: 40, snap: 'none' };
const STOYAN_GARAGE: AnchorSpec = { kind: 'road', name: 'Проф. Петър Мутафчиев', t: 0.6, snap: 'curb', fallback: rel(0.35, 0.42, 'curb') };
const PRINT_WORKS: AnchorSpec = { kind: 'landmark', name: 'Печатница на БНБ', snap: 'curb', fallback: rel(0.84, 0.86, 'curb') };
const CASH_CENTRE: AnchorSpec = { kind: 'landmark', name: 'Касов център на БНБ', snap: 'yard', fallback: rel(0.82, 0.76, 'yard') };
const SAFEHOUSE: AnchorSpec = { kind: 'road', name: 'Посланик Джеймс Пардю', t: 0.5, snap: 'yard', fallback: rel(0.35, 0.16, 'yard') };

export const QUESTS: QuestDef[] = [
  {
    id: 'tsarigradsko_boost',
    title: 'Tsarigradsko Boost',
    tagline: 'A hot coupe, a loud alarm and four lanes of boulevard.',
    giver: 'vasko',
    payphone: { kind: 'landmark', name: 'Shell', snap: 'curb', fallback: rel(0.22, 0.7, 'curb') },
    requires: [],
    reward: 1500,
    rewardWeapon: { weapon: 'smg', ammo: 96 },
    offer: 'offer_boost',
    steps: [
      {
        type: 'STEAL_VEHICLE', tag: 'boost_coupe', at: MALL_LOT,
        text: 'Steal the Sports Coupe in The Mall lot by Tsarigradsko Shose',
        onStart: [{ do: 'spawnVehicle', tag: 'boost_coupe', vehicle: 'coupe', at: MALL_LOT, color: '#d92b3a' }],
        onDone: [
          { do: 'setWanted', level: 2, mode: 'atLeast', hold: 6 },
          { do: 'message', from: 'vasko', text: 'That alarm is singing to every patrol on the boulevard. Lose them before you come near my gate.' },
        ],
      },
      { type: 'LOSE_WANTED_LEVEL', text: 'Shake the police — break line of sight until the stars fade', protect: ['boost_coupe'] },
      {
        type: 'DELIVER_VEHICLE', tag: 'boost_coupe', at: VASKO_YARD, radius: 7, maxWanted: 0, protect: ['boost_coupe'],
        text: 'Deliver the coupe to Vasko’s courtyard off {place}',
      },
    ],
    completeText: 'Not a scratch I can’t buff out. Here’s your cut — and a little something that fell out of the glovebox.',
    failText: 'The coupe is scrap. Vasko is not picking up.',
  },
  {
    id: 'yellow_cab_hustle',
    title: 'Yellow Cab Hustle',
    tagline: 'Nobody looks twice at a yellow cab. Somebody looks twice at the fare.',
    giver: 'rumi',
    payphone: { kind: 'landmark', name: 'Аптека Зора|Зора', snap: 'curb', fallback: rel(0.3, 0.6, 'curb') },
    requires: ['tsarigradsko_boost'],
    reward: 2200,
    rewardWeapon: { weapon: 'shotgun', ammo: 24 },
    offer: 'offer_cab',
    steps: [
      {
        type: 'STEAL_VEHICLE', tag: 'cab', vehicleType: 'taxi', at: CAB_SPOT,
        text: 'Hijack a Sofia Yellow Taxi — one idles near McDonald’s',
        onStart: [{ do: 'spawnVehicle', tag: 'cab_spare', vehicle: 'taxi', at: CAB_SPOT }],
      },
      {
        type: 'GO_TO_LOCATION', at: GABCO, radius: 9, inVehicle: 'cab', protect: ['cab', 'courier'],
        text: 'Pick up Doncho the courier at the {place} post office',
        onStart: [{ do: 'spawnNpc', tag: 'courier', npc: 'courier', at: GABCO_CURB, character: 'doncho' }],
        onDone: [
          { do: 'follow', tag: 'courier' },
          { do: 'message', from: 'doncho', text: 'You the cab? Drive. Don’t stop for anyone in a black saloon.' },
        ],
      },
      {
        type: 'SURVIVE_TIMER', seconds: 40, protect: ['cab', 'courier'],
        text: 'Ambush! Keep Doncho alive — {time}',
        onStart: [
          { do: 'ambush', tag: 'ambushers', vehicle: 'gangcar', count: 2 },
          { do: 'message', from: 'rumi', text: 'Two saloons just pulled out behind you. Keep moving, moeto momche!' },
        ],
      },
      {
        type: 'DELIVER_VEHICLE', tag: 'cab', withNpc: 'courier', at: LIGURIA, radius: 8, protect: ['cab', 'courier'],
        text: 'Drop Doncho at {place}, across the boulevard',
        onDone: [{ do: 'dismiss', tag: 'courier' }],
      },
    ],
    completeText: 'Fare delivered, meter paid. You drive like my late husband — fast and toward trouble.',
    failText: 'The fare never arrived. Radio 91 has gone quiet.',
  },
  {
    id: 'panelka_shakedown',
    title: 'Panelka Shakedown',
    tagline: 'The block fund is missing. Kiro “Kyufteto” is sitting on it.',
    giver: 'stoyan',
    payphone: { kind: 'landmark', name: 'кв. Полигона', snap: 'curb', fallback: rel(0.3, 0.45, 'curb') },
    requires: ['yellow_cab_hustle'],
    reward: 3000,
    rewardWeapon: { weapon: 'rpg', ammo: 3 },
    offer: 'offer_shakedown',
    steps: [
      {
        type: 'GO_TO_LOCATION', at: KIRO_YARD, radius: 16,
        text: 'Find Kiro’s crew in the yards off {place}',
        onStart: [
          { do: 'spawnNpc', tag: 'kiro', npc: 'boss', at: KIRO_SPOT, character: 'kiro' },
          { do: 'spawnNpc', tag: 'kiro_guns', npc: 'thug_smg', at: KIRO_SPOT, count: 2 },
          { do: 'spawnNpc', tag: 'kiro_muscle', npc: 'thug', at: KIRO_SPOT, count: 2 },
        ],
      },
      {
        type: 'TALK_TO_NPC', tag: 'kiro', dialog: 'shakedown_confront',
        text: 'Confront Kiro “Kyufteto”',
        onDone: [
          { do: 'makeHostile', tag: 'kiro' },
          { do: 'makeHostile', tag: 'kiro_guns' },
          { do: 'makeHostile', tag: 'kiro_muscle' },
        ],
      },
      { type: 'ELIMINATE_TARGET', tag: 'kiro,kiro_guns,kiro_muscle', text: 'Take down the crew — {n} left' },
      {
        type: 'GO_TO_LOCATION', at: KIRO_SPOT, radius: 2.4, tag: 'stash',
        text: 'Collect the block-fund stash',
        onStart: [{ do: 'spawnPickup', tag: 'stash', pickup: 'stash', at: KIRO_SPOT }],
      },
      { type: 'GO_TO_LOCATION', at: STOYAN_GARAGE, radius: 6, text: 'Bring the stash to Bai Stoyan on {place}' },
    ],
    completeText: 'Every lev accounted for. The elevator still won’t work, but the block sleeps better. Take this — it was under my bed since ’89.',
    failText: 'Kiro keeps the stash. Bai Stoyan closes his curtains.',
  },
  {
    id: 'midnight_escape',
    title: 'Midnight Escape',
    tagline: 'Touch the print works and every siren in Sofia wakes up.',
    giver: 'mira',
    payphone: { kind: 'landmark', name: 'Бизнес Център Евротур', snap: 'curb', fallback: rel(0.8, 0.7, 'curb') },
    requires: ['panelka_shakedown'],
    reward: 5000,
    offer: 'offer_escape',
    steps: [
      {
        type: 'GO_TO_LOCATION', at: PRINT_WORKS, radius: 7,
        text: 'Trip the back dock of the BNB print works',
        onStart: [
          { do: 'setTime', preset: 'night' },
          { do: 'spawnVehicle', tag: 'getaway_van', vehicle: 'van', at: CASH_CENTRE, color: '#4a4f55' },
        ],
        onDone: [
          { do: 'setWanted', level: 3, mode: 'atLeast', hold: 45 },
          { do: 'message', from: 'dispatch', text: 'All units: silent alarm, BNB print works. Suspect on foot. Three-star response authorised.' },
        ],
      },
      { type: 'STEAL_VEHICLE', tag: 'getaway_van', at: CASH_CENTRE, text: 'Grab the grey getaway van by the cash centre', protect: ['getaway_van'] },
      {
        type: 'SURVIVE_TIMER', seconds: 45, orWantedCleared: true, protect: ['getaway_van'],
        text: 'Survive the raid until Mira’s jammer kicks in — {time}',
        onDone: [
          { do: 'setWanted', level: 1, mode: 'atMost' },
          { do: 'message', from: 'mira', text: 'Jammer is live. Dispatch is blind — lose the last of them and come home.' },
        ],
      },
      { type: 'LOSE_WANTED_LEVEL', text: 'Lose the last patrols', protect: ['getaway_van'] },
      {
        type: 'DELIVER_VEHICLE', tag: 'getaway_van', at: SAFEHOUSE, radius: 7, maxWanted: 0, protect: ['getaway_van'],
        text: 'Park the van at the safehouse off {place}',
      },
    ],
    completeText: 'Forty-five seconds, three stars, zero arrests. Poligona is yours tonight. Don’t call this number again.',
    failText: 'The van never made it. Mira’s number is already disconnected.',
  },
];

export const QUEST_BY_ID: Record<string, QuestDef> = Object.fromEntries(QUESTS.map((q) => [q.id, q]));
