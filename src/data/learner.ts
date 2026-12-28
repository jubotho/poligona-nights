import type { LearnerDef } from './vehicles';

/**
 * THE DRIVING SCHOOL — how a learner drives (`learner` on a vehicle's entry, `systems/Learners.ts`):
 * never over 30 km/h, stalling when they pull away, and at once when someone blows a horn at them.
 */
export const LEARNER: LearnerDef = {
  speed: 8.3,
  slow: 4.5,
  stalls: 0.45,
  dead: [1.6, 3.5],
  hop: 0.9,
  horn: 16,
  calm: 14,
};
