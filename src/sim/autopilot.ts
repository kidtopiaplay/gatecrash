// Where a player following a policy would steer. Used by the tests to drive whole levels
// headless, and by the smoke harness to decide which real arrow key to hold.

import { ROAD_HALF, Run, type Block } from './run.js';

export type Policy = 'best' | 'worst' | 'left' | 'still';

/** The x the leader should head for right now. */
export function targetX(run: Run, policy: Policy): number {
  if (policy === 'still') return run.leaderX;
  const g = run.activeGate;
  if (g?.choice && g.crossed === 0) {
    const k = g.choice.options.length;
    let want = g.choice.best;
    if (policy === 'worst') {
      let lo = 0;
      g.choice.results.forEach((r, i) => {
        if (r < g.choice!.results[lo]!) lo = i;
      });
      want = lo;
    }
    if (policy === 'left') want = 0;
    if (g.shape === 'triple') return [-ROAD_HALF * 0.66, 0, ROAD_HALF * 0.66][want]!;
    return (want === 0 ? -1 : 1) * ROAD_HALF * 0.5 * (k === 2 ? 1 : 1);
  }
  // Paint: line up behind the nearest block worth painting; dodge the big ones.
  const ahead = run.blocks
    .filter((b) => b.state === 'live' && b.resolved && b.d > run.d && b.d - run.d < 26)
    .sort((a, b) => a.d - b.d);
  const next: Block | undefined = ahead[0];
  if (!next) return run.leaderX;
  if (next.size === 'b') {
    // Go around: the side with more room.
    return next.x > 0 ? -ROAD_HALF + 1 : ROAD_HALF - 1;
  }
  return next.x;
}

/** −1, 0 or 1: which arrow to hold to reach the target. */
export function steerToward(run: Run, x: number): number {
  const dx = x - run.leaderX;
  return Math.abs(dx) < 0.15 ? 0 : Math.sign(dx);
}
