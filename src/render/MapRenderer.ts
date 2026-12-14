import type { AABB } from '../core/math';
import type { TimePreset } from '../data/timeOfDay';
import type { Lamp, WorldMap } from '../world/WorldMap';
import type { ImageryLayer } from './ImageryLayer';
import { BuildingLayer } from './map2d/BuildingLayer';
import { GroundLayer } from './map2d/GroundLayer';
import type { MapContext } from './map2d/MapContext';
import { MapGeometry } from './map2d/MapGeometry';
import { PropsLayer } from './map2d/PropsLayer';
import { ShadowLayer } from './map2d/ShadowLayer';
import { TacticalLayer } from './map2d/TacticalLayer';
import type { TextureCache } from './TextureCache';

export { heightFactor } from './map2d/style';

/**
 * The static city in the top-down view, drawn in layers (`render/map2d/`):
 * ground and roads, shadows, trees and lamps, 2.5D buildings, and the flat
 * tactical map. This class only owns the layers and passes calls through.
 */
export class MapRenderer {
  private readonly ground: GroundLayer;
  private readonly shadows: ShadowLayer;
  private readonly props: PropsLayer;
  private readonly buildings: BuildingLayer;
  private readonly tactical: TacticalLayer;

  constructor(
    world: WorldMap,
    tex: TextureCache,
    /** Aerial photos of the district, when they have been baked: real ground and real rooftops. */
    readonly imagery: ImageryLayer | null = null,
  ) {
    const m: MapContext = { world, tex, imagery, geo: new MapGeometry(world), frame: { scale: 1 } };
    this.ground = new GroundLayer(m);
    this.shadows = new ShadowLayer(m);
    this.props = new PropsLayer(m);
    this.buildings = new BuildingLayer(m);
    this.tactical = new TacticalLayer(m);
  }

  /** How many roads / buildings the last frame actually drew (after culling). */
  get drawnRoads(): number {
    return this.ground.drawnRoads;
  }
  get drawnBuildings(): number {
    return this.buildings.drawnBuildings;
  }

  drawGround(ctx: CanvasRenderingContext2D, view: AABB, scale = 1): void {
    this.ground.drawGround(ctx, view, scale);
  }
  drawShadows(ctx: CanvasRenderingContext2D, view: AABB, preset: TimePreset): void {
    this.shadows.drawShadows(ctx, view, preset);
  }
  drawTrees(ctx: CanvasRenderingContext2D, view: AABB, camX: number, camY: number, focusX: number, focusY: number): void {
    this.props.drawTrees(ctx, view, camX, camY, focusX, focusY);
  }
  drawLamps(ctx: CanvasRenderingContext2D, view: AABB, camX: number, camY: number, lit: boolean): void {
    this.props.drawLamps(ctx, view, camX, camY, lit);
  }
  visibleLamps(view: AABB, out: Lamp[]): Lamp[] {
    return this.props.visibleLamps(view, out);
  }
  drawBuildings(ctx: CanvasRenderingContext2D, view: AABB, camX: number, camY: number, presetIndex: number, focusX: number, focusY: number): void {
    this.buildings.drawBuildings(ctx, view, camX, camY, presetIndex, focusX, focusY);
  }
  maskRoofs(l: CanvasRenderingContext2D, camX: number, camY: number, color: string): void {
    this.buildings.maskRoofs(l, camX, camY, color);
  }
  drawLitWindows(ctx: CanvasRenderingContext2D): void {
    this.buildings.drawLitWindows(ctx);
  }
  drawTactical(ctx: CanvasRenderingContext2D, view: AABB, scale: number, detailed: boolean): void {
    this.tactical.drawTactical(ctx, view, scale, detailed);
  }
}
