import { M } from '../../core/math';
import type { AABB } from '../../core/math';
import { OWN_TREES } from '../../data/trees';
import type { Building, Road } from '../../world/OsmParser';
import type { Crown, WorldMap } from '../../world/WorldMap';
import type { ImageryLayer } from '../ImageryLayer';
import { makeCanvas } from './util';

/** Halvings of the fill pyramid: holes up to 2^LEVELS texels across are filled from round them. */
const LEVELS = 7;
/** Steps a leaning roof is taken out along, from its footprint to where the photo shows it. */
const LEAN_STEPS = 4;

/**
 * What the street and the grass under a photographed tree look like, for the ground laid
 * where the tree is cut out. With the baked aerial photos: the photo of the square round
 * the player with tree crowns and roofs (also where the photo shows them leaning) taken
 * out, every hole filled from the ground round it, coarser the further in. Without them:
 * earth, and street where an OSM road runs. Rows run from the south edge, like the
 * ground and cut-out maps.
 */
export class GroundPhoto {
  readonly canvas: HTMLCanvasElement;
  /** True when it is drawn from the aerial photo, not plain colours. */
  readonly photo: boolean;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly pyramid: CanvasRenderingContext2D[] = [];
  private tmpB: Building[] = [];
  private tmpR: Road[] = [];

  constructor(
    private readonly imagery: ImageryLayer | null,
    readonly texels: number,
  ) {
    this.photo = imagery !== null;
    this.canvas = makeCanvas(texels, texels);
    this.ctx = this.canvas.getContext('2d')!;
    if (this.photo) for (let k = 1, n = texels >> 1; k <= LEVELS && n >= 1; k++, n >>= 1) this.pyramid.push(makeCanvas(n, n).getContext('2d')!);
  }

  /**
   * Paints the square of `size` metres round (cx, cz), without the `crowns`. False while
   * photo tiles are still coming in: paint again a little later.
   */
  paint(world: WorldMap, crowns: Crown[], cx: number, cz: number, size: number): boolean {
    const c = this.ctx;
    const n = this.texels;
    const view: AABB = { minX: (cx - size / 2) * M, minY: (cz - size / 2) * M, maxX: (cx + size / 2) * M, maxY: (cz + size / 2) * M };
    const k = n / (size * M);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, n, n);
    // world px → texel; rows from the south edge
    c.setTransform(k, 0, 0, -k, -view.minX * k, view.maxY * k);
    if (!this.imagery) {
      this.plain(world, view);
      return true;
    }
    this.imagery.draw(c, view, k);
    const ready = this.imagery.settled(view, k);
    this.cutOut(world, crowns, view);
    this.fill();
    return ready;
  }

  /** Earth, and street where a road runs. */
  private plain(world: WorldMap, view: AABB): void {
    const c = this.ctx;
    c.fillStyle = OWN_TREES.ground.soil;
    c.fillRect(view.minX, view.minY, view.maxX - view.minX, view.maxY - view.minY);
    c.strokeStyle = OWN_TREES.ground.street;
    c.lineCap = c.lineJoin = 'round';
    for (const r of world.roadGrid.query(view.minX, view.minY, view.maxX, view.maxY, (this.tmpR.length = 0, this.tmpR))) {
      c.lineWidth = r.width;
      c.beginPath();
      r.pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
      c.stroke();
    }
  }

  /** What is not ground in the photo: crowns, roofs and the walls a roof leans over. */
  private cutOut(world: WorldMap, crowns: Crown[], view: AABB): void {
    const c = this.ctx;
    const grid = this.imagery!.grid;
    c.globalCompositeOperation = 'destination-out';
    c.beginPath();
    for (const t of crowns) {
      const r = (t.r + OWN_TREES.cutMargin) * M;
      c.moveTo(t.x + r, t.y);
      c.arc(t.x, t.y, r, 0, Math.PI * 2);
    }
    c.fill();
    c.lineWidth = 2 * M;
    c.lineJoin = 'round';
    for (const b of world.buildingGrid.query(view.minX, view.minY, view.maxX, view.maxY, (this.tmpB.length = 0, this.tmpB))) {
      for (let s = 0; s <= LEAN_STEPS; s++) {
        const dx = (grid.leanX * b.height * s) / LEAN_STEPS,
          dy = (grid.leanY * b.height * s) / LEAN_STEPS;
        c.beginPath();
        b.pts.forEach((p, i) => (i ? c.lineTo(p.x + dx, p.y + dy) : c.moveTo(p.x + dx, p.y + dy)));
        c.closePath();
        c.fill();
        c.stroke();
      }
    }
    c.globalCompositeOperation = 'source-over';
  }

  /** Fill the holes: halve again and again (each halving averages what is there), then lay every coarser level under the finer one. */
  private fill(): void {
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    let prev: CanvasRenderingContext2D = c;
    for (const p of this.pyramid) {
      const s = p.canvas.width;
      p.clearRect(0, 0, s, s);
      p.drawImage(prev.canvas, 0, 0, s, s);
      prev = p;
    }
    for (let i = this.pyramid.length - 1; i >= 0; i--) {
      const dst = i === 0 ? c : this.pyramid[i - 1]!;
      const s = dst.canvas.width;
      dst.globalCompositeOperation = 'destination-over';
      dst.drawImage(this.pyramid[i]!.canvas, 0, 0, s, s);
      dst.globalCompositeOperation = 'source-over';
    }
    // nothing at all round here (no photo yet): plain earth
    c.globalCompositeOperation = 'destination-over';
    c.fillStyle = OWN_TREES.ground.soil;
    c.fillRect(0, 0, this.texels, this.texels);
    c.globalCompositeOperation = 'source-over';
  }
}
