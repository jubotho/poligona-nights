import FILES from './artFiles.json';

/**
 * THE STORY'S PICTURES: painted covers, ends and faces, in the one style of the game's news.
 * A mission names its own (`cover`, `finale`), a character theirs (`art`). What each shows and
 * how it is drawn: `scripts/art/pieces.ts`, `npm run story-art`, which writes the list of files.
 */
export type ArtName = keyof typeof FILES;

/** Where the page loads a picture from; undefined for a name this page does not know (a newer server's). */
export const artSrc = (name: string): string | undefined => {
  const file = (FILES as Record<string, string>)[name];
  return file && `/art/${file}`;
};

export const ART = {
  /** A cover has the screen this long (s), an end hangs over the street as a card. */
  cover: 6.5,
  finale: 7,
  /** A press shuts a picture only after it was up this long (s): the one that ended the talk does not. */
  least: 0.6,
};
