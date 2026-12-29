/**
 * THE PICTURE OF WHAT'S NEW (the owner: every new thing goes out with one, the day's five missions with one together; always in the game's
 * style and colours, never twice the same scene). Drawn by Gemini from words alone: `STYLE` is
 * the same every time, so all pictures are of one hand; the scene is new every time. No example
 * picture is ever given: the model copies its street and its pose, and all come out alike.
 */
import jpeg from 'jpeg-js';

const API = 'https://generativelanguage.googleapis.com/v1beta/models';
/** Who draws (about $0.134 a picture of 1K or 2K, December 2026), and who thinks up scenes and looks the picture over (a fraction of a cent). */
const MODELS = { draw: 'gemini-3-pro-image', think: 'gemini-3.8-flash' };
/** So many drawings are tried until one is right. */
const DRAWINGS = 3;
/** The heaviest picture Viber takes is 1 MB. */
const HEAVIEST = 950_000;

/** The one style of all pictures. Whoever changes a word here changes how the game looks to everyone who follows it. */
export const STYLE = `Draw the key art for a piece of news of a video game set in Sofia, Bulgaria. It must hit like the cover of a street-racing game: raw power, swagger, tension.
STYLE (always the same): premium graphic-novel cover illustration, bold confident black outlines, cel shading with rich painterly gradients, realistic proportions, hard cinematic light, razor-sharp detail in metal, glass, concrete and wet asphalt. Never cute, never a children's cartoon: no bulging eyes, no rubber faces.
PALETTE (always the same, at every hour and in every season): deep purple and violet in all shadows and dark masses, neon magenta light from one side and cyan from the other as razor-sharp rim light on every edge, blazing amber as the warm light, mirrored in paintwork, glass and wet or icy ground. Rich, contrasty, saturated, never pale, never natural postcard colours: grass, leaves and sky are pulled into the same purple, magenta, cyan and amber.
HOUR AND SEASON (as the scene says; they change the light and the weather, never the palette): at night the sky is near-black purple; at dawn it is violet with a cyan and pink horizon; by day it is a dramatic deep cyan and violet sky with towering clouds, and a hard low amber sun throws long violet shadows; at sunset it burns magenta and amber. Winter is snow, ice and breath in the air; spring is blossom and puddles; summer is heat haze and dust; autumn is rain and flying leaves. The hour and the season must be recognised at the first look.
SPIRIT (always the same): post-communist Sofia with an attitude. Towering weathered concrete panel blocks with glazed-in balconies, tangled wires, rows of garages, cracked asphalt. A nineties neighbourhood-boss air: leather jackets, tracksuits, gold chains, sunglasses at any hour, cold stares, folded arms. Nine tenths of the picture is pure cool and menace; one tenth is a dry, deadpan irony, a single absurd detail that everyone in the picture takes dead seriously and that is noticed only at the second look.
CARS (whenever the scene is in a street, a yard, a garage or a road; never forced into a scene where they have no business): the stars of the picture, big in the frame, several of them, looking like predators about to jump: slammed to the ground, brutally wide riveted arches, huge front splitters and intercoolers, vented bonnets, towering wings, deep-dish wheels with stretched tyres, blazing amber headlights, flames or glowing heat from the exhausts, tyre smoke, sparks, streaks of magenta and cyan sliding along the bodywork. Nineties and two-thousands coupes and heavy sedans of entirely invented design that match no real make or model, correctly drawn. The grille is one plain wide black mesh slot, never a split or twin grille; the nose, bonnet and wheel hubs are bare smooth metal with no badge, emblem or symbol.
HERO (when a young man is in the scene): about 20, slim and athletic, short brown hair brushed up at the front, thick eyebrows, sharp jaw, plain black hoodie with grey drawstrings, blue jeans, plain dark sneakers with no emblem; ice-cold confidence, a stare straight at the viewer or half a smirk.
COMPOSITION (new every time): explosive depth and diagonals, a camera on the asphalt or another extreme angle, wide lens, things breaking towards the viewer, one clear subject. Never the same street twice, and the hour and the season change from picture to picture.
For ages 13 and up: nobody is hurt or threatened, no blood, no weapons, no alcohol, no smoking, no drugs; nobody looks like a real person. Anatomy is right: two arms, two legs, five fingers. No text, letters, numbers, logos or watermark; signs, plates and packages are blank. Readable as a small thumbnail. Square, painted right to its edges: no frame, no border.
THE SCENE: `;

const IMAGINE = `You think up the scene of one picture that goes with a piece of news of a video game set in Sofia: post-communist, with the swagger of a street-racing cover, on the thin line between sarcasm and cool. In English, 70 to 120 words, plain sentences: the HOUR AND SEASON (one the news calls for, else unlike the ones used lately: dawn, midday, sunset or night, in snow, blossom, heat or rain), the PLACE (a particular, unusual one in or round Sofia, more often than not one where cars belong: they are what people love in these pictures), the CAMERA (an extreme angle), WHAT HAPPENS (the news shown so that it looks powerful and badass and is understood without words; the hero, a young man in a black hoodie, in the middle of it, ice-cold). Mean, low, wide tuned cars of invented design are in it whenever the place is a street, a yard, a garage or a road, and never forced in elsewhere. One single dry absurd detail, which everyone in the picture takes dead seriously; no slapstick, no funny faces. Nobody is hurt or threatened, no weapons, no alcohol, no smoking, no text in the picture, no real people, no car makes. If the news are a numbered list of missions, make ONE single scene of them all, not panels: one place with room for it, seen whole from above or from far, where every one of them goes on at once and runs into the next one, with the hero in command in the middle; then up to 160 words. Answer with the scene alone.`;

const LOOK = `Look at this picture made for a game's audience of 13 and up. Answer with JSON alone: {"bad": boolean, "badge": boolean, "why": string}. "bad" is true only if it shows blood, an injury, a weapon, nudity, alcohol or smoking, a clearly deformed person (an extra or missing arm, leg or head), or large readable words. "badge" is true if a car carries a maker's badge, emblem or letters on its nose, grille, bonnet or wheels, however small, or the split twin grille of a known make. "why" says in a few words what and where.`;

export interface Part {
  text?: string;
  thought?: boolean;
  inlineData?: { mimeType: string; data: string };
}

async function ask(key: string, model: string, parts: Part[], config: Record<string, unknown>, seconds: number): Promise<Part[]> {
  const res = await fetch(`${API}/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ contents: [{ parts }], generationConfig: config }),
    signal: AbortSignal.timeout(seconds * 1000),
  });
  if (!res.ok) throw new Error(`${model} answered ${res.status}`);
  const said = (await res.json()) as { candidates?: { content?: { parts?: Part[] } }[] };
  return (said.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought);
}

const words = (parts: Part[]): string => parts.map((p) => p.text ?? '').join('').trim();

/** A scene for `news`, unlike the `last` ones; the news themselves when nobody could think of one. */
export async function imagine(key: string, news: string, last: readonly string[]): Promise<string> {
  try {
    const text = `${IMAGINE}\n\nTHE NEWS:\n${news}\n\nUSED LATELY, so take another place, camera and joke:\n${last.map((s) => `- ${s}`).join('\n') || '- none'}`;
    return words(await ask(key, MODELS.think, [{ text }], {}, 60)) || news;
  } catch {
    return news;
  }
}

/** How a picture is drawn when it is not a piece of news (the story's: `scripts/art/`). */
export interface Drawing {
  /** The words before the scene (`STYLE`). */
  style: string;
  aspect: '1:1' | '16:9';
  /** What only shows what someone looks like: never a street or a pose, which the model would copy. */
  faces: Part[];
  /** A car that looks like a real make is no reason to draw it again. */
  makes?: boolean;
}

/** The picture of `scene`, a JPEG every place takes; throws when none came out right. */
export async function draw(key: string, scene: string, log: (line: string) => void = () => {}, as: Drawing = { style: STYLE, aspect: '1:1', faces: [] }): Promise<Buffer> {
  let why = '';
  let badged: Buffer | null = null;
  for (let n = 1; n <= DRAWINGS; n++) {
    try {
      const drawn = (await ask(key, MODELS.draw, [{ text: as.style + scene }, ...as.faces], { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: as.aspect, imageSize: '1K' } }, 90)).find((p) => p.inlineData)?.inlineData;
      if (!drawn) throw new Error('no picture came');
      const seen = await look(key, drawn);
      const picture = Buffer.from(drawn.data, 'base64');
      if (!seen.bad && (as.makes || !seen.badge)) return light(picture);
      if (!seen.bad) badged ??= picture;
      why = seen.why || 'not right';
    } catch (err) {
      why = err instanceof Error ? err.message : 'failed';
    }
    log(`picture, drawing ${n}: ${why}`);
  }
  // A small badge is worth another try, but not news without a picture.
  if (badged) return light(badged);
  throw new Error(`no picture: ${why}`);
}

/** What a picture shows. `bad`: it never goes out; `badge`: a car has a maker's badge. Neither when nobody could say. */
interface Seen {
  bad?: boolean;
  badge?: boolean;
  why?: string;
}

async function look(key: string, picture: { mimeType: string; data: string }): Promise<Seen> {
  try {
    return JSON.parse(words(await ask(key, MODELS.think, [{ text: LOOK }, { inlineData: picture }], { responseMimeType: 'application/json' }, 45))) as Seen;
  } catch {
    return {};
  }
}

/** The same picture, no heavier than every place takes. */
export function light(picture: Buffer, most = HEAVIEST): Buffer {
  let out = picture;
  for (let quality = 88; out.length > most && quality >= 40; quality -= 8) out = Buffer.from(jpeg.encode(jpeg.decode(picture, { maxMemoryUsageInMB: 512 }), quality).data);
  return out;
}
