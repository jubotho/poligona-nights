import type { AnchorSpec } from '../world/WorldMap';
import type { QuestAction } from './quests';

/**
 * DIALOG REGISTRY — branching conversations. Each node is one pager screen; a node
 * with `choices` waits for the player ([1][2][3][4] or a click), otherwise it
 * continues to `next` (or ends). Effects run when a node is shown / a choice is taken.
 */
export type DialogEffect =
  | { type: 'startQuest'; quest: string }
  | { type: 'bonus'; quest: string; mult: number }
  | { type: 'intel'; at: AnchorSpec; label: string }
  | { type: 'cash'; amount: number }
  | { type: 'setFlag'; flag: string; value: string | number | boolean }
  | { type: 'action'; action: QuestAction }
  | { type: 'outcome'; value: string };

export interface DialogChoice {
  label: string;
  /** Colour cue in the UI. */
  tone: 'accept' | 'push' | 'ask' | 'decline';
  next?: string;
  effects?: DialogEffect[];
  /** Hide the choice once this flag is set (e.g. intel already asked). */
  hideIfFlag?: string;
}

export interface DialogNode {
  speaker: string;
  text: string;
  next?: string;
  choices?: DialogChoice[];
  effects?: DialogEffect[];
}

export interface DialogTree {
  id: string;
  start: string;
  nodes: Record<string, DialogNode>;
}

const rel = (u: number, v: number): AnchorSpec => ({ kind: 'rel', u, v, snap: 'yard' });
export const SMG_CACHE: AnchorSpec = { kind: 'road', name: 'Спас Капелков', t: 0.6, snap: 'yard', fallback: rel(0.2, 0.3) };
export const SHOTGUN_CACHE: AnchorSpec = { kind: 'road', name: 'Боян Дамянов', t: 0.35, snap: 'yard', fallback: rel(0.75, 0.6) };
export const ARMOR_CACHE: AnchorSpec = { kind: 'landmark', name: 'Мегапарк', snap: 'yard', fallback: rel(0.45, 0.75) };

export const DIALOGS: DialogTree[] = [
  // ------------------------------------------------------------ mission 1
  {
    id: 'offer_boost',
    start: 'a',
    nodes: {
      a: {
        speaker: 'vasko',
        text: 'You the one who drives like the tram is chasing him? Good. A red coupe is sitting in The Mall’s outdoor lot, right off Tsarigradsko. The owner is inside buying shoes he can’t afford.',
        next: 'b',
      },
      b: {
        speaker: 'vasko',
        text: 'Bring it to my yard behind Ivan Abadzhiev. The alarm calls the cops, so lose them first — I don’t open the gate for sirens.',
        choices: [
          { label: 'I’m in. Keep the gate oiled.', tone: 'accept', next: 'go' },
          { label: 'Tsarigradsko at rush hour? Add 25% hazard pay.', tone: 'push', next: 'haggle', hideIfFlag: 'boost_haggled' },
          { label: 'Any advice for losing the patrols?', tone: 'ask', next: 'intel', hideIfFlag: 'boost_intel' },
          { label: 'Not today, Vasko.', tone: 'decline', next: 'no' },
        ],
      },
      haggle: {
        speaker: 'vasko',
        text: 'Ha! He negotiates. Fine — twenty-five on top. But one scratch on my gate and the paint comes out of your cut.',
        effects: [{ type: 'bonus', quest: 'tsarigradsko_boost', mult: 1.25 }, { type: 'setFlag', flag: 'boost_haggled', value: true }],
        next: 'b',
      },
      intel: {
        speaker: 'vasko',
        text: 'Cops lose interest when they lose sight. Cut through the yards between the panelki — cruisers hate kerbs. And somebody left a little friend under the trees on Spas Kapelkov. I marked your map.',
        effects: [{ type: 'intel', at: SMG_CACHE, label: 'Weapon cache' }, { type: 'setFlag', flag: 'boost_intel', value: true }],
        next: 'b',
      },
      go: {
        speaker: 'vasko',
        text: 'Red coupe. The Mall lot. Go, before he finds his size.',
        effects: [{ type: 'startQuest', quest: 'tsarigradsko_boost' }, { type: 'outcome', value: 'accepted' }],
      },
      no: { speaker: 'vasko', text: 'Your loss. The phone rings again when you grow a spine.', effects: [{ type: 'outcome', value: 'declined' }] },
    },
  },
  // ------------------------------------------------------------ mission 2
  {
    id: 'offer_cab',
    start: 'a',
    nodes: {
      a: {
        speaker: 'rumi',
        text: 'Radio 91, Lelya Rumi speaking. Don’t ask how I got this number, moeto momche. One of my special fares needs a ride — Doncho, the courier, waiting at the Gabco post office.',
        next: 'b',
      },
      b: {
        speaker: 'rumi',
        text: 'It has to be a yellow cab — nobody looks twice at one in Sofia. Borrow one. Kiro’s boys want what Doncho carries and they will come for you. Keep him breathing, then drop him at Liguria.',
        choices: [
          { label: 'One yellow cab, coming up.', tone: 'accept', next: 'go' },
          { label: 'A cab, an ambush and a fare? That’s triple tariff.', tone: 'push', next: 'haggle', hideIfFlag: 'cab_haggled' },
          { label: 'Who exactly is coming for us?', tone: 'ask', next: 'intel', hideIfFlag: 'cab_intel' },
          { label: 'I don’t do taxis.', tone: 'decline', next: 'no' },
        ],
      },
      haggle: {
        speaker: 'rumi',
        text: 'Night tariff, then. Twenty-five percent. But the meter is running and I count every stotinka.',
        effects: [{ type: 'bonus', quest: 'yellow_cab_hustle', mult: 1.25 }, { type: 'setFlag', flag: 'cab_haggled', value: true }],
        next: 'b',
      },
      intel: {
        speaker: 'rumi',
        text: 'Two dark saloons, tinted glass. They ram first and shoot second. A parked taxi is a coffin — stay moving. And a pump-action fell off a truck behind Boyan Damyanov. It’s on your map now.',
        effects: [{ type: 'intel', at: SHOTGUN_CACHE, label: 'Shotgun' }, { type: 'setFlag', flag: 'cab_intel', value: true }],
        next: 'b',
      },
      go: {
        speaker: 'rumi',
        text: 'Good boy. There is always a cab idling by the McDonald’s. The driver is on his fourth coffee — he won’t miss it.',
        effects: [{ type: 'startQuest', quest: 'yellow_cab_hustle' }, { type: 'outcome', value: 'accepted' }],
      },
      no: { speaker: 'rumi', text: 'Then walk, like everybody else. Radio 91 out.', effects: [{ type: 'outcome', value: 'declined' }] },
    },
  },
  // ------------------------------------------------------------ mission 3
  {
    id: 'offer_shakedown',
    start: 'a',
    nodes: {
      a: {
        speaker: 'stoyan',
        text: 'Alo? Bai Stoyan, entrance B. I have watched this block since the concrete was wet. Kiro “Kyufteto” and his boys moved into the yards off Petar Protich.',
        next: 'b',
      },
      b: {
        speaker: 'stoyan',
        text: 'They are sitting on a stash that belongs to the block fund. I want it back. Talk to him first — Kiro loves his own voice. If words fail… I didn’t see anything. I never do.',
        choices: [
          { label: 'Consider it collected.', tone: 'accept', next: 'go' },
          { label: 'The block fund can afford more than that.', tone: 'push', next: 'haggle', hideIfFlag: 'shake_haggled' },
          { label: 'How many of them?', tone: 'ask', next: 'intel', hideIfFlag: 'shake_intel' },
          { label: 'Find another errand boy.', tone: 'decline', next: 'no' },
        ],
      },
      haggle: {
        speaker: 'stoyan',
        text: 'Eh, youth. All right — a quarter more, out of the elevator money. The elevator hasn’t worked since ’98 anyway.',
        effects: [{ type: 'bonus', quest: 'panelka_shakedown', mult: 1.25 }, { type: 'setFlag', flag: 'shake_haggled', value: true }],
        next: 'b',
      },
      intel: {
        speaker: 'stoyan',
        text: 'Five. Kiro, two with automatic toys, and two more who would rather be home. Talk nicely and the lazy ones may wander off. And keep the garages between you and them — they can’t shoot through concrete.',
        effects: [{ type: 'setFlag', flag: 'shake_intel', value: true }],
        next: 'b',
      },
      go: {
        speaker: 'stoyan',
        text: 'The yards off Petar Protich. I’ll be at my window. I’m always at my window.',
        effects: [{ type: 'startQuest', quest: 'panelka_shakedown' }, { type: 'outcome', value: 'accepted' }],
      },
      no: { speaker: 'stoyan', text: 'Hm. In my day we respected our elders.', effects: [{ type: 'outcome', value: 'declined' }] },
    },
  },
  {
    id: 'shakedown_confront',
    start: 'a',
    nodes: {
      a: {
        speaker: 'kiro',
        text: 'Well, well. Bai Stoyan sends a delivery boy. Are you lost, or just tired of living?',
        choices: [
          { label: 'The stash belongs to the block. Hand it over and everybody walks.', tone: 'accept', next: 'talk' },
          { label: 'I’m not here to talk.', tone: 'push', next: 'fight' },
          { label: 'Who is really backing you, Kiro?', tone: 'ask', next: 'backing', hideIfFlag: 'kiro_backing' },
        ],
      },
      backing: {
        speaker: 'kiro',
        text: 'Backing me? I AM the backing. …Fine. A friend at the district office who likes his envelopes thick. Here — a taste, so you know what you’re walking away from. Now choose.',
        effects: [{ type: 'cash', amount: 200 }, { type: 'setFlag', flag: 'kiro_backing', value: true }],
        next: 'a',
      },
      talk: {
        speaker: 'kiro',
        text: 'You know what? I respect a man who asks nicely. Boys — you two, go get banitsa. Fewer witnesses this way.',
        effects: [{ type: 'action', action: { do: 'dismiss', tag: 'kiro_muscle' } }],
        next: 'talk2',
      },
      talk2: {
        speaker: 'kiro',
        text: 'Now. Where were we? Ah, yes. The part where you don’t leave.',
        effects: [{ type: 'outcome', value: 'negotiated' }],
      },
      fight: {
        speaker: 'kiro',
        text: 'Finally — someone honest in this neighbourhood. BOYS!',
        effects: [{ type: 'bonus', quest: 'panelka_shakedown', mult: 1.2 }, { type: 'outcome', value: 'firefight' }],
      },
    },
  },
  // ------------------------------------------------------------ mission 4
  {
    id: 'offer_escape',
    start: 'a',
    nodes: {
      a: {
        speaker: 'mira',
        text: 'Don’t say my name. You know the BNB print works on Boyan Damyanov? Tonight the back dock runs on a backup circuit. Touch it and every patrol in Sofia lights up — three stars, minimum.',
        next: 'b',
      },
      b: {
        speaker: 'mira',
        text: 'A grey van waits by the cash centre, engine warm. Stay alive for forty-five seconds, then my jammer blinds dispatch and you melt away to the safehouse off Ambassador Pardew street. Simple.',
        choices: [
          { label: 'Simple. Start the clock.', tone: 'accept', next: 'go' },
          { label: '“Simple” costs extra.', tone: 'push', next: 'haggle', hideIfFlag: 'escape_haggled' },
          { label: 'What do I need to survive this?', tone: 'ask', next: 'intel', hideIfFlag: 'escape_intel' },
          { label: 'I like my freedom.', tone: 'decline', next: 'no' },
        ],
      },
      haggle: {
        speaker: 'mira',
        text: 'Twenty-five percent. Because I like your nerve — not because you asked.',
        effects: [{ type: 'bonus', quest: 'midnight_escape', mult: 1.25 }, { type: 'setFlag', flag: 'escape_haggled', value: true }],
        next: 'b',
      },
      intel: {
        speaker: 'mira',
        text: 'Armour, and something loud. I stashed a vest by the Megapark tower — check your map. And don’t fight them on Tsarigradsko: SWAT vans own the straight lines. Stay in the tight streets.',
        effects: [{ type: 'intel', at: ARMOR_CACHE, label: 'Body armour' }, { type: 'setFlag', flag: 'escape_intel', value: true }],
        next: 'b',
      },
      go: {
        speaker: 'mira',
        text: 'It’s midnight somewhere. Walk up to the print works dock when you’re ready — the moment you do, run.',
        effects: [{ type: 'startQuest', quest: 'midnight_escape' }, { type: 'outcome', value: 'accepted' }],
      },
      no: { speaker: 'mira', text: 'Smart. Boring, but smart.', effects: [{ type: 'outcome', value: 'declined' }] },
    },
  },
];

export const DIALOG_BY_ID: Record<string, DialogTree> = Object.fromEntries(DIALOGS.map((d) => [d.id, d]));
