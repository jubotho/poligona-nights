/**
 * Wikimedia Commons: a photo for a place whose OSM tags name one (`wikimedia_commons`,
 * an `image` on Commons, or the place's own `wikidata` item with an image), and the logo
 * of a chain (`brand:wikidata`, its item's logo). Each answer and each file is kept in
 * `raw/commons/`.
 */
import { createHash } from 'node:crypto';
import { PLACES_IMPORT } from '../../src/data/places';
import { Refused, type Calls } from './calls';
import { USER_AGENT } from './osm';
import { imageSize } from './photos';

const COMMONS = 'https://commons.wikimedia.org/w/api.php';
const WIKIDATA = 'https://www.wikidata.org/wiki/Special:EntityData';

/** The Commons file a place's tags name, as `File:…`, or null. */
export function commonsFileOf(tags: Record<string, string>): string | null {
  const c = tags.wikimedia_commons?.trim();
  if (c?.startsWith('File:')) return c;
  const img = tags.image?.trim();
  if (img) {
    const m = /commons\.wikimedia\.org\/wiki\/(File:[^?#]+)/.exec(img) ?? /upload\.wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/?#]+)/.exec(img);
    if (m) return m[1].startsWith('File:') ? decodeURIComponent(m[1]) : `File:${decodeURIComponent(m[1])}`;
    if (img.startsWith('File:')) return img;
  }
  return null;
}

/** A file name for a Commons title: its Latin letters and a hash, so Cyrillic titles do not collide. */
const safe = (s: string): string => `${s.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80)}-${createHash('sha1').update(s).digest('hex').slice(0, 10)}`;

export interface CommonsPhoto {
  file: string;
  width: number;
  height: number;
  author: string;
  source: 'commons';
}

export class Commons {
  constructor(private readonly calls: Calls) {}

  private ask(url: string): (f: typeof fetch) => Promise<Response> {
    return (f) => f(url, { headers: { 'User-Agent': USER_AGENT } });
  }

  /** The image (P18) or the logo (P154) of a Wikidata item, as `File:…`. */
  async wikidataImage(q: string, property: 'P18' | 'P154' = 'P18'): Promise<string | null> {
    if (!/^Q\d+$/.test(q)) return null;
    try {
      const d = await this.calls.json<{ entities: Record<string, { claims?: Record<string, { mainsnak?: { datavalue?: { value?: string } } }[]> }> }>(
        `commons/wikidata/${q}.json`,
        'commons',
        undefined,
        this.ask(`${WIKIDATA}/${q}.json`),
      );
      const v = d && Object.values(d.entities)[0]?.claims?.[property]?.[0]?.mainsnak?.datavalue?.value;
      return v ? `File:${v}` : null;
    } catch (e) {
      if (e instanceof Refused) return null;
      throw e;
    }
  }

  /**
   * The file, at `width` at most (`photoOriginalWidth`), kept in raw/: its name there, size
   * and author. A drawing (SVG, as logos are) comes as Commons draws it, a PNG.
   */
  async photo(fileTitle: string, width: number = PLACES_IMPORT.photoOriginalWidth): Promise<CommonsPhoto | null> {
    const key = safe(fileTitle.replace(/^File:/, '')) + (width === PLACES_IMPORT.photoOriginalWidth ? '' : `-w${width}`);
    const url = `${COMMONS}?action=query&format=json&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=${width}&titles=${encodeURIComponent(fileTitle)}`;
    let info;
    try {
      info = await this.calls.json<{
        query?: { pages?: Record<string, { imageinfo?: { thumburl?: string; thumbwidth?: number; thumbheight?: number; mime?: string; extmetadata?: Record<string, { value?: string }> }[] }> };
      }>(`commons/info/${key}.json`, 'commons', undefined, this.ask(url));
    } catch (e) {
      if (e instanceof Refused) return null;
      throw e;
    }
    const ii = info && Object.values(info.query?.pages ?? {})[0]?.imageinfo?.[0];
    if (!ii?.thumburl || !/^image\/(jpeg|png|webp|svg\+xml)$/.test(ii.mime ?? '')) return null;
    const ext = ii.mime === 'image/png' || ii.mime === 'image/svg+xml' ? 'png' : ii.mime === 'image/webp' ? 'webp' : 'jpg';
    const file = `commons/files/${key}.${ext}`;
    if (!this.calls.has(file)) {
      const bytes = await this.calls.get(file, 'commons', undefined, this.ask(ii.thumburl), { valid: (b) => imageSize(b) !== null });
      if (!bytes) return null;
    }
    const artist = (ii.extmetadata?.Artist?.value ?? '').replace(/<[^>]+>/g, '').trim();
    const licence = (ii.extmetadata?.LicenseShortName?.value ?? '').trim();
    return { file, width: ii.thumbwidth ?? 0, height: ii.thumbheight ?? 0, author: [artist, licence, 'Wikimedia Commons'].filter(Boolean).join(', '), source: 'commons' };
  }
}
