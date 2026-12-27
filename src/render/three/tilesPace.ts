import * as THREE from 'three';

/** What the pace needs of the tiles renderer. */
export interface PacedTiles {
  cameras: THREE.Camera[];
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

/** How often the tiles are gone through (`GOOGLE_3D.pace`). */
export interface PaceConfig {
  /** Passes a second at the most, while the view stands or moves straight on. */
  passes: number;
  /** A pass at once when the view has turned this far since the last one (degrees), or gone this far to a side or back (metres). */
  turn: number;
  aside: number;
}

/**
 * How often Google's tiles are gone through: a plugin of the tiles renderer, asked before each
 * `update()` whether this one is needed (`doTilesNeedUpdate`).
 *
 * A pass walks the tree of tiles to say which are shown and which are asked for: a tenth to a
 * quarter of a frame's work, every frame. But between two frames next to nothing changes in it:
 * - nothing at all while the view stands and no tile has come in: no pass;
 * - little while the view moves straight on (new tiles come in far ahead, in the haze): a pass
 *   a few times a second is the same picture;
 * - much when the view turns, backs or slides to a side: tiles that were out of sight come
 *   into it, and gone through late they would be a gap at the edge of the picture. So that
 *   is gone through at once.
 */
export class TilesPace {
  readonly name = 'TILES_PACE_PLUGIN';
  private tiles: PacedTiles | null = null;
  /** Something came in since the last pass: a tile, a tileset, another screen size. */
  private due = true;
  /** The next frame is a pass, whatever the pace. */
  private hurried = true;
  private last = -Infinity;
  /** The view the last pass was made for: where the camera was, where it looked, its up, its lens. */
  private readonly at = new THREE.Vector3();
  private readonly ahead = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly lens = new THREE.Matrix4();
  /** Where the renderer's other cameras were, as one number. */
  private others = 0;
  /** Passes made and frames passed over since the page opened. */
  readonly stats = { passes: 0, skipped: 0 };
  private readonly onDue = (): void => {
    this.due = true;
  };

  constructor(
    private readonly cfg: PaceConfig,
    private readonly now: () => number = () => performance.now(),
  ) {}

  init(tiles: PacedTiles): void {
    this.tiles = tiles;
    for (const type of EVENTS) tiles.addEventListener(type, this.onDue);
  }

  dispose(): void {
    for (const type of EVENTS) this.tiles?.removeEventListener(type, this.onDue);
  }

  /** A tile's content was read (in its own time): it is shown at the next pass. */
  preprocessNode(): void {
    this.due = true;
  }

  /** The next frame is a pass, whatever the pace: how sharp the city is drawn has changed. */
  hurry(): void {
    this.hurried = true;
  }

  doTilesNeedUpdate(): boolean {
    const camera = this.tiles?.cameras[0];
    if (!camera) return true;
    const e = camera.matrixWorld.elements;
    // the camera looks down its own -z; its up is its y
    const ax = -e[8]!,
      ay = -e[9]!,
      az = -e[10]!;
    const turned = Math.max(angle(this.ahead, ax, ay, az), angle(this.up, e[4]!, e[5]!, e[6]!));
    const dx = e[12]! - this.at.x,
      dy = e[13]! - this.at.y,
      dz = e[14]! - this.at.z;
    // the way gone straight on, the way the last pass looked, brings nothing in at the edges: the rest of it does
    const on = Math.max(0, dx * this.ahead.x + dy * this.ahead.y + dz * this.ahead.z);
    const aside = Math.hypot(dx - on * this.ahead.x, dy - on * this.ahead.y, dz - on * this.ahead.z);
    const relensed = !this.lens.equals(camera.projectionMatrix);
    // the other cameras (the one over the player that measures the ground) go where the player goes, in steps
    let others = 0;
    for (let i = 1; i < this.tiles!.cameras.length; i++) {
      const o = this.tiles!.cameras[i]!.matrixWorld.elements;
      others += o[12]! + o[13]! * 3 + o[14]! * 7;
    }
    if (others !== this.others) this.due = true;
    this.others = others;
    const now = this.now();
    const pass =
      this.hurried || relensed || turned > this.cfg.turn * DEG || aside > this.cfg.aside
        ? true
        : // a tenth early rather than a frame late: frames do not fall on the pace to the millisecond
          (this.due || turned > 0 || on > 0 || aside > 0) && now - this.last >= 900 / this.cfg.passes;
    if (!pass) {
      this.stats.skipped++;
      return false;
    }
    this.at.set(e[12]!, e[13]!, e[14]!);
    this.ahead.set(ax, ay, az);
    this.up.set(e[4]!, e[5]!, e[6]!);
    this.lens.copy(camera.projectionMatrix);
    this.last = now;
    this.due = this.hurried = false;
    this.stats.passes++;
    return true;
  }
}

/** What the tiles renderer tells when a pass has something new to show. */
const EVENTS = ['needs-update', 'add-camera', 'delete-camera', 'camera-resolution-change'];
const DEG = Math.PI / 180;

/** The angle (radians) between a direction kept and one given by its parts; both of length one, or nearly. */
function angle(a: THREE.Vector3, x: number, y: number, z: number): number {
  const dot = a.x * x + a.y * y + a.z * z;
  const len = Math.hypot(a.x, a.y, a.z) * Math.hypot(x, y, z);
  return len > 0 ? Math.acos(Math.min(1, Math.max(-1, dot / len))) : Math.PI;
}
