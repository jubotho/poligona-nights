/**
 * Our own trees in place of the photographed ones (`?trees=google` shows Google's,
 * `?trees=none` none at all).
 *
 * Google's photographed trees are solid from the crown down to the ground (the camera
 * plane only saw them from above). Round the player, every crown found in the aerial
 * photos (`public/imagery/canopy.json`) marks a tree; the tree itself is found in Google's
 * city as seen from above (whatever stands tall there, grown from the crown, never a
 * building), cut out, and drawn again with a trunk and a crown of leaves
 * (render/three/OwnTrees.ts, treeCut.ts, treeModels.ts). The ground under it comes from
 * the aerial photo round it (GroundPhoto.ts).
 */
export const OWN_TREES = {
  /** Most trees drawn at once, nearest first; farther crowns stay Google's. */
  max: 7000,
  /** Metres round each detected crown taken out of the aerial photo for the ground under the trees. */
  cutMargin: 1.7,
  /**
   * How a photographed tree is found in Google's city seen from above: it starts under a
   * crown from the photos where something stands `seed` metres tall, and grows over all
   * that stands taller than `grow`, at most `reach` texels (2 m each) from the crown.
   */
  find: { seed: 2.5, grow: 2, reach: 3 },
  /**
   * Where a photographed tree stands, what is cut: everything higher than this (metres)
   * over the ground. With the aerial photos the ground under the tree goes too (Google's
   * is the tree's dark underside) and ours, from the photo, takes its place; without
   * them the photographed street, grass and kerbs stay and ours only fills the holes.
   */
  cutAbove: { photo: -0.4, plain: 0.25 },
  /**
   * Metres round building footprints that are never cut. Google's buildings are hollow
   * shells: cut even a balcony off and you see through the whole block, so keep this
   * wider than balconies plus how far Google's walls stand off the OSM footprints.
   */
  wallGap: 2.5,
  /** Trunk: height = base + perRadius × crown radius; width likewise (metres). */
  trunk: { base: 1.7, perRadius: 0.45, width: 0.1, widthPerRadius: 0.03 },
  /** Crown height as a share of its width, lowest to highest. */
  crownTall: [0.85, 1.2] as [number, number],
  /** Leaf tints, one picked per tree. */
  leaves: ['#8a9670', '#7d8a63', '#949c74', '#76845c', '#8f9a6a', '#83876a'],
  bark: '#5b4b3d',
  /** Our ground where a photographed tree hid the real one, without aerial photos: earth, or street. */
  ground: { soil: '#6b6a52', street: '#5b5d60' },
};
