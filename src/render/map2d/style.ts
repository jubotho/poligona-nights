import { M } from '../../core/math';
import type { Vec2 } from '../../core/math';
import type { AreaKind } from '../../world/OsmParser';
import type { TextureName } from '../TextureCache';

/** Shapes, constants and small helpers shared by the top-down map layers. */
export interface RoadGfx {
  path: Path2D;
  solid: Path2D | null;
  dashed: Path2D | null;
  edge: Path2D | null;
  patches: Path2D | null;
  manholes: Path2D | null;
  order: number;
}
export interface RoofDetail {
  kind: 'hvac' | 'skylight' | 'vent' | 'stair' | 'tank' | 'helipad' | 'solar';
  x: number; y: number; w: number; h: number; rot: number;
}
export interface BuildingGfx {
  path: Path2D;
  /** Parallax scale − 1: how far the roof slides away from the camera centre. */
  hf: number;
  wall: string;
  roof: string;
  rim: string;
  tex: 'roofNoise' | 'roofMetal' | 'roofTile';
  axis: number;
  normals: Float32Array;
  wallColors: (string[] | null)[];
  details: RoofDetail[];
  label: string;
  labelSize: number;
  glass: string;
  pitched: boolean;
}
export interface AreaGfx {
  path: Path2D;
  bays: Path2D | null;
}

export const SIDEWALK = 2.7 * M;
export const CANOPY_FASCIA = ['#d9342b', '#e0b81e', '#2f6fbd', '#d9342b', '#3a8f4c'];
export const MARK = 'rgba(238,234,222,0.8)';

/**
 * The ground where nothing is mapped: in a panel-block district that is the yard
 * between the blocks (trodden grass and earth), not bare dirt. Both views use it.
 */
export const BASE_GROUND: TextureName = 'yard';

export const AREA_STYLE: Record<AreaKind, { tex: TextureName; edge: string }> = {
  grass: { tex: 'grass', edge: 'rgba(24,44,18,0.4)' },
  park: { tex: 'park', edge: 'rgba(24,44,18,0.45)' },
  scrub: { tex: 'scrub', edge: '' },
  parking: { tex: 'lot', edge: 'rgba(206,202,190,0.55)' },
  residential: { tex: 'yard', edge: '' },
  commercial: { tex: 'concrete', edge: '' },
  industrial: { tex: 'concrete', edge: '' },
  military: { tex: 'yard', edge: '' },
  construction: { tex: 'dirt', edge: 'rgba(70,50,24,0.4)' },
  playground: { tex: 'rubber', edge: 'rgba(250,240,220,0.6)' },
  pitch: { tex: 'park', edge: 'rgba(245,245,235,0.8)' },
  water: { tex: 'water', edge: 'rgba(20,50,70,0.5)' },
  plaza: { tex: 'paving', edge: '' },
};

/** Parallax amount for a height in metres (saturates for towers). */
export const heightFactor = (metres: number): number => 0.62 * (1 - Math.exp(-metres / 75));

export function tracePoly(path: Path2D | CanvasRenderingContext2D, pts: readonly Vec2[], close: boolean): void {
  path.moveTo(pts[0]!.x, pts[0]!.y);
  for (let i = 1; i < pts.length; i++) path.lineTo(pts[i]!.x, pts[i]!.y);
  if (close) path.closePath();
}
