/**
 * Our own trees in place of the photographed ones (`?trees=google` shows Google's,
 * `?trees=none` none at all).
 *
 * Google's photographed trees are solid from the crown down to the ground (the camera
 * plane only saw them from above). With this switch, every crown found in the aerial
 * photos round the player (`public/imagery/canopy.json`) is cut out of Google's city and
 * drawn again as a tree with a trunk and a crown of leaves
 * (render/three/OwnTrees.ts, treeModels.ts).
 */
export const OWN_TREES = {
  /** Most trees drawn at once, nearest first; farther crowns stay Google's. */
  max: 7000,
  /** Metres round each detected crown where the photographed city is cut. */
  cutMargin: 1.7,
  /**
   * Only what stands higher than this (metres) above the real ground is cut: the
   * photographed street, grass and kerbs stay. Our own ground shows only where the
   * photographed tree hid it.
   */
  cutAbove: 0.25,
  /** Metres round building footprints that are never cut: walls stay whole. */
  wallGap: 1,
  /** Trunk: height = base + perRadius × crown radius; width likewise (metres). */
  trunk: { base: 1.7, perRadius: 0.45, width: 0.1, widthPerRadius: 0.03 },
  /** Crown height as a share of its width, lowest to highest. */
  crownTall: [0.85, 1.2] as [number, number],
  /** Leaf tints, one picked per tree. */
  leaves: ['#8a9670', '#7d8a63', '#949c74', '#76845c', '#8f9a6a', '#83876a'],
  bark: '#5b4b3d',
  /** Our ground where a photographed tree hid the real one: earth and grass, or street. */
  ground: { soil: '#6b6a52', street: '#5b5d60' },
};
