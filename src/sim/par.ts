// Par and stars (design §8). Par is the squad that better picks would have made: each
// worse pick scales it by how much smaller its result was, while blocks and pots count
// the same either way. Stars grade the choosing, not the steering.

/** Star thresholds, as a share of par (tuning values from §8). */
export const TWO_STARS = 0.55;
export const THREE_STARS = 0.95;
/** A worse pick at least this close to the better one is a near miss, and free (§8). */
export const NEAR_MISS = 0.9;

export interface ParTrack {
  /** Product of best / chosen over every decision: par = final × this. */
  factor: number;
  /** The same product with near misses forgiven; what the stars read. */
  starFactor: number;
  decisions: number;
  better: number;
}

export function newPar(): ParTrack {
  return { factor: 1, starFactor: 1, decisions: 0, better: 0 };
}

export function recordPick(p: ParTrack, chosen: number, best: number): void {
  p.decisions++;
  if (chosen >= best) {
    p.better++;
    return;
  }
  const ratio = best / chosen;
  p.factor *= ratio;
  if (chosen / best < NEAR_MISS) p.starFactor *= ratio;
}

export function parOf(p: ParTrack, final: number): number {
  return Math.max(final, Math.round(final * p.factor));
}

/** Share of the picture the squad colors: final / par, in (0, 1]. */
export function fillOf(p: ParTrack): number {
  return Math.min(1, 1 / p.factor);
}

export function starsOf(p: ParTrack): 1 | 2 | 3 {
  const share = 1 / p.starFactor;
  if (share >= THREE_STARS) return 3;
  if (share >= TWO_STARS) return 2;
  return 1;
}
