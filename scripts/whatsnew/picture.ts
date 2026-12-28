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
export const STYLE = `Draw a funny picture for the news of a video game set in Sofia, Bulgaria.
STYLE (always the same): comic-book illustration, bold black outlines, cel shading with soft painterly gradients. PALETTE (always the same): deep purple and near-black shadows, neon magenta light from one side, cyan light from the other, warm amber lamps and windows, glossy reflections. It is night, or a dim room in the evening.
HERO (whenever a young man is in the scene, and unless it says otherwise he is): about 20, slim, short brown hair brushed up at the front, thick eyebrows, big round eyes, plain black hoodie with grey drawstrings, blue jeans rolled at the ankle, plain dark grey canvas sneakers with white toes and no emblem; a big exaggerated comic expression.
COMPOSITION (new every time): build the picture round the place and the camera of the scene, in a dynamic pose, with lots of funny details to discover. It must not be a man standing in the middle of an empty street between two rows of blocks with a moon above.
Playful, for ages 13 and up: nobody is hurt, no blood, no weapons, no alcohol, no smoking; nobody looks like a real person. Two arms, two legs, five fingers on each hand. No text, letters, numbers, logos or watermark anywhere, packages and signs are blank. Readable as a small thumbnail. Square, painted right to its edges: no frame, no border, no margin.
THE SCENE: `;

const IMAGINE = `You think up the scene of one funny comic picture that goes with a piece of news of a video game set in Sofia. In English, 60 to 110 words, plain sentences: the PLACE (a particular, unusual one in or round Sofia, inside or outside), the CAMERA (an unusual angle), WHAT HAPPENS (the news shown as a visual joke anyone gets without words; the hero, a young man in a black hoodie, in the middle of it, with one or two other funny people, animals or things). Nobody is hurt, no weapons, no alcohol, no text in the picture, no real people. If the news are a numbered list of missions, make ONE single scene of them all, not panels: one place with room for it, seen whole from above or from far, where every one of them goes on at once as a small joke of its own that runs into the next one, and the hero in the middle tries to do them all with too few hands; then up to 160 words. Answer with the scene alone.`;

const LOOK = `Look at this picture made for a game's audience of 13 and up. Answer with JSON alone: {"bad": boolean, "why": string}. "bad" is true only if it shows blood, an injury, a weapon, nudity, alcohol or smoking, a clearly deformed person (an extra or missing arm, leg or head), or large readable words.`;

interface Part {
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

/** The picture of `scene`, a JPEG every place takes; throws when none came out right. */
export async function draw(key: string, scene: string, log: (line: string) => void = () => {}): Promise<Buffer> {
  let why = '';
  for (let n = 1; n <= DRAWINGS; n++) {
    try {
      const drawn = (await ask(key, MODELS.draw, [{ text: STYLE + scene }], { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: '1:1', imageSize: '1K' } }, 90)).find((p) => p.inlineData)?.inlineData;
      if (!drawn) throw new Error('no picture came');
      const bad = await wrong(key, drawn);
      if (!bad) return light(Buffer.from(drawn.data, 'base64'));
      why = bad;
    } catch (err) {
      why = err instanceof Error ? err.message : 'failed';
    }
    log(`picture, drawing ${n}: ${why}`);
  }
  throw new Error(`no picture: ${why}`);
}

/** What is wrong with a picture ('': nothing, or nobody could say). */
async function wrong(key: string, picture: { mimeType: string; data: string }): Promise<string> {
  try {
    const said = JSON.parse(words(await ask(key, MODELS.think, [{ text: LOOK }, { inlineData: picture }], { responseMimeType: 'application/json' }, 45))) as { bad?: boolean; why?: string };
    return said.bad ? said.why || 'not right' : '';
  } catch {
    return '';
  }
}

/** The same picture, no heavier than every place takes. */
export function light(picture: Buffer, most = HEAVIEST): Buffer {
  let out = picture;
  for (let quality = 88; out.length > most && quality >= 40; quality -= 8) out = Buffer.from(jpeg.encode(jpeg.decode(picture, { maxMemoryUsageInMB: 512 }), quality).data);
  return out;
}
