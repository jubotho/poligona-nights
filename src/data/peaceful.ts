/**
 * What a mission nobody of us wrote may put on the street (one by the writers' room or of the
 * nightly paper): people and cars of an ordinary day, and one lost thing. Never police officers,
 * money or weapons of any kind.
 */
export const PEACEFUL = {
  npcs: ['civilian', 'pensioner', 'tracksuit', 'cabbie', 'courier', 'contact'],
  vehicles: ['taxi', 'octavia', 'corolla', 'golf', 'yaris', 'clio', 'duster', 'passat', 'tucson', 'sportage', 'qashqai', 'cclass', 'bmw3', 'a4', 'eclass', 'm4', 'mustang', 'gtr', 'p911', 'van', 'sprinter', 'transit', 'transporter'],
  /**
   * Vehicles that do or have something of their own (a crane, a water cannon, a siren, forty
   * seats), which the paper lends the player with the keys: a step is for one of them by `inVehicle`.
   */
  service: ['conecto', 'towtruck', 'firetruck', 'ambulance', 'police', 'dustcart', 'icecream', 'learner', 'weddingcar'],
  pickups: ['lost_item', 'letter', 'parcel'],
};
