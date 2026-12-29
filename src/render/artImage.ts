import { artSrc } from '../data/art';
import { logoImage } from './logos';

/** A painted picture of the story (`src/data/art.ts`), once it has come from our server; null until then. Asking for it loads it. */
export function artImage(name: string): HTMLImageElement | null {
  const src = artSrc(name);
  return src ? logoImage(src) : null;
}
