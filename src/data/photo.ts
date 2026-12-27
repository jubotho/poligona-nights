import type { ViewDef } from './views';

/**
 * Photo mode (C on a computer, the camera button on a phone): the HUD gives way, the
 * camera orbits the hero or their car, and the shutter takes a picture sharper than the
 * live view, which is seen flying into the player's album (`ALBUM`), and play goes on. The mode
 * itself is `game/PhotoMode.ts` (the view and the commands only: while it is open the
 * player is out of the action, as on the map), the camera the `orbit` rig
 * (`render/three/CameraRigs.ts`), the picture `render/Photos.ts`.
 */

const two = (n: number): string => String(n).padStart(2, '0');

/**
 * The lens while photo mode is open. The `orbit` rig reads only `up`: the height it
 * looks at, metres above the ground (a car: at least half its height); how far it
 * stands is `PHOTO.orbit`.
 */
const VIEW: ViewDef = {
  id: 'photo', label: 'Снимка', rig: 'orbit', fov: 55, drawDistance: 420,
  foot: { back: 0, up: 1.05, side: 0 }, car: { back: 0, up: 0.8, side: 0 },
};

export const PHOTO = {
  view: VIEW,
  orbit: {
    /** How near, where it starts and how far the camera goes round the hero, metres. */
    foot: { min: 1.3, start: 3.4, max: 14 },
    /** Round a car; a long vehicle at least these times its length. */
    car: { min: 2.8, start: 6.6, max: 26, perLength: { min: 0.7, start: 1.45, max: 4 } },
    /** How far down (negative: from above) and up the camera may look, radians; where it starts. */
    pitchMin: -1.35,
    pitchMax: 0.25,
    startPitch: -0.2,
    /** Radians per CSS pixel a mouse drags (a finger turns it as it turns the view: `TOUCH.look`). */
    mouse: 0.006,
    /** Never lower than this over the ground, metres. */
    clearance: 0.3,
  },
  /** A car must be slower than this (km/h) to open photo mode: the shared world does not stop for a picture. */
  maxSpeed: 6,
  /**
   * While photo mode is open Google's city is as detailed and the street as deep as at this
   * quality step (src/data/quality.ts; 0, the sharpest); the screen's own sharpness stays.
   */
  quality: 0,
  /**
   * The picture: its long side in pixels (the screen's shape), how many frames a fraction
   * of a pixel apart are averaged for smooth edges, and the most pixels it may have (a
   * phone's memory is small).
   */
  shot: {
    computer: { long: 3840, samples: 4, maxPixels: 12_000_000 },
    phone: { long: 2400, samples: 2, maxPixels: 4_000_000 },
    /** JPEG quality, 0..1. */
    jpeg: 0.92,
  },
  /** Written small in the picture's bottom-left corner; the attribution of Google's city goes bottom-right. */
  mark: 'poligona.net',
  /** The file a picture of the album is saved as (local time, when it was taken). */
  fileName: (d: Date): string =>
    `poligona-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.jpg`,
  /**
   * After a shot, in seconds: the white flash; the picture drawing in from the whole screen to a
   * print in the middle (`print`), held there (`hold`), then off to the album in the top-right
   * corner (`fly`), where its mark stays a moment (`land`). Photo mode leaves by itself then.
   */
  kept: { flash: 0.35, print: 0.4, hold: 0.55, fly: 0.45, land: 0.25 },
  /** The copy of a picture that is seen flying, and the one the album's grid shows: this wide or tall (px). */
  copy: { print: 1000, small: 480 },
};

/**
 * The player's own album (pause → АЛБУМ): every picture they take goes in, kept by the game
 * server for them alone (`server/album.ts`), looked through and saved from
 * `render/hud/AlbumPage.ts`. A full one takes no more until a picture is taken away.
 */
export const ALBUM = {
  /** The most pictures an album holds; a guest's, who is forgotten after a while, fewer. */
  max: 60,
  guestMax: 20,
  /** The largest picture the server takes, and its small copy (bytes). */
  maxBytes: 10 * 1024 * 1024,
  smallBytes: 300 * 1024,
  /** The server takes no picture in when its disk has less than this free (bytes): the city's tiles live there too. */
  keepFree: 5 * 1024 ** 3,
  /** From a guest already at less than this: anyone may be a guest, as often as they like. */
  guestKeepFree: 8 * 1024 ** 3,
  /** A picture's id: when it was taken (ms since 1970), then letters that make it its own. */
  id: /^\d{13}-[a-z0-9]{8}$/,
  /** Waits before a picture the server did not take is sent again (s), the last of them over and over. */
  retry: [2, 8, 30, 60],
  /** The JPEG quality of a small copy. */
  jpeg: 0.8,
  /** Small copies the page holds at once. */
  hold: 60,
};
