import type { WorldMap } from '../../world/WorldMap';
import type { ImageryLayer } from '../ImageryLayer';
import type { TextureCache } from '../TextureCache';
import type { MapGeometry } from './MapGeometry';

/** What every top-down map layer shares: the world, its precomputed paths, textures and photos. */
export interface MapContext {
  readonly world: WorldMap;
  readonly geo: MapGeometry;
  readonly tex: TextureCache;
  /** Aerial photos of the district, when they have been baked. */
  readonly imagery: ImageryLayer | null;
  /** Per-frame state set by the ground layer and read by the others. */
  readonly frame: {
    /** Screen px per world px of the frame being drawn (picks the imagery level of detail). */
    scale: number;
  };
}
