/**
 * A place's photo for the game: its original (Google's or Commons', kept in raw/)
 * resized to each of `photoWidths`, WebP, as `photos/<placeId>-<n>-<width>.webp`, made
 * once by `cwebp` (libwebp-tools on the server). Served at `/photos/...`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { mkdir, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { PLACES_IMPORT } from '../../src/data/places';

/** Width and height of a JPEG, PNG or WebP, from its header; null when not one of them. */
export function imageSize(b: Buffer): { width: number; height: number } | null {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b.length > 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const kind = b.toString('ascii', 12, 16);
    if (kind === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    if (kind === 'VP8L') {
      const v = b.readUInt32LE(21);
      return { width: (v & 0x3fff) + 1, height: ((v >> 14) & 0x3fff) + 1 };
    }
    if (kind === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
    return null;
  }
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < b.length; ) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    const len = b.readUInt16BE(i + 2);
    // SOF0..SOF15 except DHT (C4), JPG (C8), DAC (CC)
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}

/** The served name of photo `n` of a place at a width. */
export const photoName = (placeId: string, n: number, width: number): string => `${placeId}-${n}-${width}.webp`;

/** The served name of a chain's logo (its brand's Wikidata item). */
export const logoName = (brand: string): string => `logo-${brand}-${PLACES_IMPORT.logoWidth}.webp`;

let cwebp: boolean | null = null;
function haveCwebp(): boolean {
  if (cwebp === null) {
    try {
      execFileSync('cwebp', ['-version'], { stdio: 'ignore' });
      cwebp = true;
    } catch {
      cwebp = false;
    }
  }
  return cwebp;
}

/**
 * Makes the sizes of one photo that are not there yet. Returns the original's size, or
 * null when the photo cannot be read (by us or by `cwebp`) or `cwebp` is missing.
 */
export async function resizePhoto(original: string, photosDir: string, placeId: string, n: number): Promise<{ width: number; height: number } | null> {
  if (!existsSync(original)) return null;
  const size = imageSize(readFileSync(original));
  if (!size) return null;
  await mkdir(photosDir, { recursive: true });
  for (const w of PLACES_IMPORT.photoWidths) {
    if (!(await webp(original, join(photosDir, photoName(placeId, n, w)), Math.min(w, size.width)))) return null;
  }
  return size;
}

/** A chain's logo at `logoWidth` (never wider than drawn), keeping its transparency. */
export async function resizeLogo(original: string, photosDir: string, brand: string): Promise<{ width: number; height: number } | null> {
  if (!existsSync(original)) return null;
  const size = imageSize(readFileSync(original));
  if (!size) return null;
  await mkdir(photosDir, { recursive: true });
  return (await webp(original, join(photosDir, logoName(brand)), Math.min(PLACES_IMPORT.logoWidth, size.width))) ? size : null;
}

/** `out` made from `original` at `width`, once; false when cwebp is missing or cannot read it (a CMYK JPEG). */
async function webp(original: string, out: string, width: number): Promise<boolean> {
  if (existsSync(out)) return true;
  if (!haveCwebp()) return false;
  const tmp = `${out}.part`;
  try {
    execFileSync('cwebp', ['-quiet', '-q', '78', '-mt', '-alpha_q', '100', '-resize', String(width), '0', '-metadata', 'none', original, '-o', tmp], { stdio: ['ignore', 'ignore', 'pipe'] });
  } catch {
    rmSync(tmp, { force: true });
    return false;
  }
  await rename(tmp, out);
  return true;
}
