/**
 * What the writers' room tells the model: the game, its players, what a job may do and in
 * which words, the people of the street, the kinds of places on the map. Made from the
 * game's own registries, in a fixed order, so the same game gives the same words (the
 * cached part of every request). The writer gets `WRITER`, the editor `EDITOR`; both get `GAME`.
 */
import { CHARACTERS } from '../../src/data/characters';
import type { CharacterDef } from '../../src/data/characters';
import { JOB_REACH, JOB_TEMPLATES } from '../../src/data/jobs';
import type { JobTemplate } from '../../src/data/jobs';
import { PLACE_KINDS } from '../../src/data/placeKinds';
import { QUEST_TUNING } from '../../src/data/quests';
import { VEHICLE_BY_ID } from '../../src/data/vehicles';
import { WRITERS } from './check';

/** The jobs written by hand that show the format best: a riddle, people asked, a car followed, a classic. */
const EXAMPLES = ['riddle_hunt', 'lost_cat', 'taxi_suitcase', 'sleeping_baby', 'food_craving'];

const streetPeople = (): CharacterDef[] => CHARACTERS.filter((c) => c.color === '#ffd23a');

/** The part every request shares, writer's and editor's. `counts`: places of each kind on the district's map. */
export function gameBrief(counts: Record<string, number>): string {
  const kinds = Object.entries(PLACE_KINDS)
    .filter(([id, k]) => !k.avoid && !WRITERS.noKinds.includes(id))
    .map(([id, k]) => ({ id, word: k.word, group: k.group, n: counts[id] ?? 0 }))
    .filter((k) => k.n > 0)
    .sort((a, b) => b.n - a.n || a.id.localeCompare(b.id));
  const people = streetPeople()
    .map((c) => `- ${c.id}: ${c.name} — ${c.role}`)
    .join('\n');
  const cars = WRITERS.vehicles.map((id) => `${id} (${VEHICLE_BY_ID[id]?.name ?? id})`).join(', ');
  const examples = EXAMPLES.map((id) => JOB_TEMPLATES.find((t) => t.id === id))
    .filter((t): t is JobTemplate => !!t)
    .map((t) => JSON.stringify(t, null, 1))
    .join('\n\n');
  const T = QUEST_TUNING;
  return `# Poligona Nights — the writers' room

You write small jobs for Poligona Nights, an open-world browser game played on the real streets of Sofia, Bulgaria: the blocks of кв. Полигона, Дружба, Младост, Изток and the city around them, as Google's photographed 3D city. The players are teenagers from 13 and adults, many of them living in these blocks: they must recognise their district and enjoy it. Several players share one world.

## The rules of the game (never break them)

- Fun, warm, a little cheeky, never sterile — and never violent to a person. Nobody is hurt, hit, threatened or chased by the player; no weapons, no blood, no crime done by the player (no stealing, no breaking in, no running from the police on purpose). Cars may race; people never fight.
- No alcohol, cigarettes, vapes, drugs, betting or gambling, no swearing, no romance beyond a shy smile, no politics, no religion mocked, no real people named.
- Real businesses are only ever met kindly or neutrally (the place a job sends you to is a real shop of the map): never say a real shop is bad, dirty, overpriced or rude.
- Every word the player reads is Bulgarian, the way people in Sofia speak today: natural, short, lively, with the odd diminutive and Sofia word (блок, вход, кварталът, маршрутка, баничка, боза, айрян, лютеница, кашкавал, пазара) — never stiff, never translated, no Latin letters at all (a brand is written as Bulgarians read it: Лидл, Билла, Кауфланд).
- A phone plays too: never name a key or a button ("натисни F"). Say what to do: "отвори фото режима", "качи се в кола".

## How a job is met

Someone stands on the street (where the job's \`giver.at\` kinds of places are) and waves. The player comes up and talks; the person asks (\`ask\`), the player answers \`yes\` or \`no\`; then the person says \`thanks\` or \`bye\`. Yes starts the job: one objective line at a time on screen (each step's \`text\`), a red arrow and a marker to where it is (except a hidden step), the time left when the job has one. Done: \`completeText\` and the pay (\`reward\`); failed (too late, lost, broken): \`failText\`.

The player can walk, run, jump, get into any car, drive it (cars, vans, motorbikes), take photos in photo mode, talk to people. Moving cars pass through people like ghosts.

## The template (JSON)

A template is filled in from the real map each time it is met: \`places\` names the places of the job by kind and distance (the real pharmacy, bus stop, playground nearest the right distance), then one variant is picked, and one line of every list.

- \`id\`: a-z, 0-9, _ ; \`weight\`: 1–3 (how often met); \`phases\` (any of sunrise, day, sunset, night) or \`hours: [from, to)\` when the job only fits some hours (a bakery's warm bread in the morning).
- \`giver\`: \`who\` — one or more \`{ "npc": "civilian" | "pensioner" | "tracksuit" | "cabbie", "character": "<id>" }\`; \`at\` — the kinds of places they stand at.
- \`places\`: name → either a mapped place \`{ "kinds": [...], "from": "<a place defined before it, or giver>", "min": m, "max": m, "snap": "curb" }\` (\`open: true\` for one that must be open at that hour, \`names\` for one whose name holds one of these, \`otherDistrict: true\` for one in another neighbourhood) or a spot round a place that is not itself on the map \`{ "around": "<place>", "min": m, "max": m, "snap": "open" }\`. No place is further than ${JOB_REACH} m from the one it is measured from. Snap: \`curb\` in front of a shop or a stop, \`open\` a clear spot in a yard or on a pavement, \`road\` on a street (where a car is put), \`none\` exactly there (the middle of a ring to search).
- \`items\` (optional): things the job is about, said as \`{item}\` (an item itself holds no \`{…}\`).
- \`title\`, \`tagline\`, \`thanks\`, \`bye\`, \`failText\`: lists of lines (one is picked); \`yes\`, \`no\`: the player's two answers (2–4 words, shown as they are: no \`{…}\`).
- \`reward\`: \`{ "base": 80–250, "perKm": 100–250 }\` — the pay is base plus perKm a kilometre of the way.
- \`variants\`: one to three ways the job can go: \`{ "weight", "ask": [...], "steps": [...], "completeText": [...], "pay"?: 1–2 for a harder one, "limit"?: { "base": s, "perKm": s }, "places"?: its own places }\`.

In any line \`{name}\` is the one who asks, \`{reward}\` the pay, \`{limit}\` the time allowed, \`{item}\` the thing, and \`{<place>}\` a place's name as the player reads it (\`{to}\` → аптека „Зора“). Of a place also \`{<place>.district}\` its neighbourhood, \`{<place>.closes}\` when it shuts tonight, \`{<place>.address}\` — said only when known, so give lines without them too — and, for riddles, \`{<place>.kind}\` what it is (детска площадка), \`{<place>.initial}\` the first letter of its name, \`{<place>.dir}\` which way it is (на североизток), \`{<place>.dist}\` how far, in metres, from the place it is measured from. In a step's \`text\` only: \`{place}\` the step's place and \`{time}\` the time left (the job's limit, the leg's, or a wait's seconds). A spot (\`around\`) has no name, kind or hours: of a spot only \`.district\`, \`.dir\`, \`.dist\`. \`{who}\` is only a message's \`from\`, never a line.

## The steps

Places are written \`$name\` (\`$giver\` where the person stands), people and cars the job puts on the street \`@name\` (\`@giver\` the person who asked). A step: \`{ "type", "text" (the objective line, under 70 characters), ... }\`, with \`onStart\` / \`onDone\` actions.

- GO_TO_LOCATION \`at\`, \`radius\` (5–12 m): get there.
- WAIT_AT \`at\`, \`radius\`, \`seconds\` (3–15): stay there, standing (a queue, the bread baking). Its text may show \`{time}\`.
- LOOK_AT \`at\`, \`radius\`, \`seconds\` (1–3): come near and look at it (a shop window, a lamp, a sign).
- PHOTO_OF \`at\`, \`radius\` (30–60: from how far a picture counts): photograph the place in photo mode; a picture that does not show it does not count. A shop, a church, a fountain, a school, a stop: anything with a face.
- VISIT_ALL \`stops\`: [2–5 places], \`radius\` (8–12): come to each, in any order (posters, flyers, prices in three shops, signatures). The marker shows the nearest still to do.
- TALK_TO_NPC \`tag\` (someone the job put on the street with \`spawnNpc\`, in this step's onStart or before), \`say\`: [what they say, one line is picked], \`speaker\`: their character id: walk up and talk. Good for witnesses, a chain of people who send you on.
- FIND_ITEM \`at\` (a spot, \`snap: none\`), \`radius\` (15–30: the ring to search), \`tag\`, with \`onStart: [{ "do": "spawnPickup", "tag", "pickup": "lost_item", "at": "$<a spot in the ring>" }]\`: something lost (keys, a cat, a ball, a phone) lies somewhere in the ring, always in the open: never in a tree or bushes.
- DELIVER_VEHICLE \`at\`, \`radius\` (7–10): bring the car \`tag\` there, or carry the person \`withNpc\` (\`{ "do": "follow", "tag": "@giver" }\` in onStart makes them come along and get in; \`{ "do": "dismiss", "tag": "@giver" }\` in onDone lets them go).
- FOLLOW \`tag\` (a car put on the street with spawnVehicle at a \`road\` spot), \`at\` (where it goes), \`radius\` (40–90), \`pace\` (0.6–1): its driver gets in and waits until the player comes near in a car (or on foot, with onFoot), then drives there by the streets; the player who takes that car fails the job; falling behind more than radius for ${T.follow.lose} s loses it. A taxi with a forgotten bag, the wedding car, the ice-cream van, a delivery van that took the wrong parcel.
- RACE \`tag\` (the rival's car), \`at\` (the finish), \`radius\` (10–16), \`pace\` (0.7–1): the rival's driver gets in; stand beside them, a count of ${T.race.count}, both go; the first at the finish wins (taking the rival's car fails the job).

Any step may also carry: \`onFoot: true\` (counts only on foot), \`by: ["van"]\` (only in these: car, van, truck, bike), \`maxKmh\` (30–50: no faster, or it fails after ${T.speeding.strikes} warnings — a sleeping baby, a cake, a goldfish in a bag), \`hidden: true\` with \`clues\` [1–3] (a GO_TO_LOCATION with no marker: the player is told only how warm they are, then a clue every ${T.hidden.clueEvery} s, then the marker), \`leg\`: \`{ "base": s, "perKm": s }\` (a time for this step alone), \`withNpc\`.

The actions a job may use: \`spawnNpc { tag, npc: civilian | pensioner | tracksuit | cabbie, character?, at }\`, \`spawnVehicle { tag, vehicle, at, color?: "#rrggbb", keys?: true }\` (vehicle one of ${cars}), \`spawnPickup { tag, pickup: "lost_item", at }\`, \`follow { tag }\`, \`dismiss { tag }\`, \`despawn { tag }\`, \`message { from: "{who}", text }\` (a message on the player's phone from the one who asked: a twist in the middle, "Ох, сбърках — не тази, а другата!"), \`intel { at, label }\` (marks a place on the map).

Numbers that work: on foot 150–700 m between places, by car 500–2500 m. A job takes one to five minutes. A limit (\`limit\` or a \`leg\`) only when the hurry is the fun, and then the text shows \`{time}\`.

## The people of the street

They have faces of their own. Use them, or bring new ones (\`characters\` in your answer): \`{ "id", "name" (as people are called: баба Мара, Пешо, кака Цвети, г-жа Илиева), "role" (who they are, in a few words: "Медицинска сестра · връща се от нощна"), "color": "#ffd23a", "portrait": { "skin", "hair", "hairStyle": short | slick | bald | long | bun | buzz | curly | quiff, "beard": none | stubble | full | mustache | goatee | vandyke, "glasses": none | shades | round | square, "hat": none | cap | beanie | flatcap | headset, "hatColor", "jacket", "shirt", "top"?: jacket | tee, "smile"?: 0–1, "blush"?: 0–1, "browTilt"?: -1–1 (below 0 friendly), "jaw": 0.85–1.2, "age": 0–1, "extras": [earring | chain | mole], "bg": ["#rrggbb", "#rrggbb"] } }\` (colours as #rrggbb). The npc of a giver gives their body: pensioner for the old, tracksuit for a lad of the block, civilian for anyone else.

${people}

## The kinds of places on the map (id, the word for it, how many in the district)

${kinds.map((k) => `${k.id} (${k.word}, ${k.group}): ${k.n}`).join('\n')}

A kind with few places in the district may be missing near the player: give a list of kinds that serve alike (["pharmacy", "clinic"]), or the job is never met there.

## Examples written by hand

${examples}
`;
}

/** The writer's part. */
export const WRITER = `# You are a writer

Write jobs that a 13-year-old would run to do and their parents would smile at: each one a small story of the street, about the real kind of place it is built on (what happens at a pharmacy, a bakery, a playground, a bus stop, a vet), with a person you would remember. What makes it good:

- **A different thing to do.** Not "go there and come back" again: hide the place in a riddle, ask a picture of it, send the player round several, make them ask people, search a ring, follow a car, race someone, carry someone slowly, on foot or only in a van. Combine two or three, with a twist in the middle (a message: the wrong shop, the cat moved, the bus left).
- **A reason that feels real** and a person with a voice of their own: a nurse back from a night shift, a boy who lost his football, a grandfather who wants the photo of the school he went to.
- **The place's own nature**: its hours (the bakery at dawn, the pharmacy on duty at night), its things (the fish shop, the hairdresser, the tyre shop), its neighbours.
- **Short lines**, each one worth reading: an ask of one or two sentences, a title of two or three words, a tagline that makes you smile.
- **Variety in your batch**: no two jobs of the same shape, the same person or the same joke; mix funny, touching, urgent and mysterious.

Answer with one JSON object and nothing else: \`{ "characters": [ new characters, if any ], "templates": [ { ...the template, "pitch": "one sentence in Bulgarian for the game's owner: why it is fun" } ] }\`.`;

/** The editor's part. */
export const EDITOR = `# You are the editor

The writer brought drafts; a program checked them against the game (its findings are given with each draft). For each draft, decide and fix:

- Every finding of the program must be fixed (or the draft dropped).
- The rules of the game: nothing violent to a person, nothing a game for 13 and up must not have, real businesses kindly, every word Bulgarian, no key named.
- Would a player know at every moment what to do from the objective line alone? Is it fun to do, not only to read? Does the place's kind matter to the story? Is the Bulgarian natural Sofia speech (fix calques, stiff or bookish words, a wrong ending or gender)? Are the numbers right (distances for on foot or by car, radii, a limit only when the hurry is the fun)?
- Is it different enough from the game's jobs (their titles are given) and from the others of the batch? Drop a weak or repeated one rather than keep it.

Keep the writer's voice and ideas; change what must be changed. Answer with one JSON object and nothing else: \`{ "characters": [ the new characters the kept templates use, fixed ], "templates": [ the kept templates, fixed, each with its "pitch" ], "verdicts": [ { "id", "keep": true | false, "score": 1–5 (5: a player will love it), "note": "one sentence in Bulgarian for the owner: what it is, what you changed or why you dropped it" } ] }\`, a verdict for every draft.`;

/** The writer's request for one kind of place. */
export function writerAsk(kind: string, count: number, taken: string[], nudge: string): string {
  const k = PLACE_KINDS[kind];
  return `Write ${count} job templates built on the kind of place "${kind}" (${k?.word ?? kind}): the giver stands at one, or the job sends the player to one, or both — and the job is about what such a place is.

${nudge}

Titles of the game's jobs already (do not repeat them, nor their ideas): ${taken.join(' · ')}`;
}

/** The editor's request when the writer's answer was not valid JSON: the answer as it came, to repair while editing. */
export function editorAskBroken(kind: string, raw: string, error: string, taken: string[]): string {
  return `The writer's drafts for the kind of place "${kind}" (${PLACE_KINDS[kind]?.word ?? kind}) came as broken JSON (${error}), so the program could not check them yet. The answer as it came:

${raw}

Repair the JSON while you edit: your answer must be valid JSON in the shape asked.

Titles of the game's jobs already: ${taken.join(' · ')}`;
}

/** The editor's request: the writer's drafts and what the program found in each. */
export function editorAsk(kind: string, drafts: unknown, findings: Record<string, string[]>, taken: string[]): string {
  return `The drafts for the kind of place "${kind}" (${PLACE_KINDS[kind]?.word ?? kind}):

${JSON.stringify(drafts, null, 1)}

What the program found (by template id; none: nothing found):
${JSON.stringify(findings, null, 1)}

Titles of the game's jobs already: ${taken.join(' · ')}`;
}
