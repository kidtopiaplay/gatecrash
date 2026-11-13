// Where each Dab runs relative to the paper-hat leader. Shared by the sim (which Dabs are
// lined up behind a block) and the renderer (where to draw them), so what the kid sees is
// exactly what fires.

export interface Offset {
  /** Sideways, in road units. */
  x: number;
  /** Behind the leader, in road units (positive = further back). */
  back: number;
}

/** At most this many Dabs are simulated as individuals; past it the count carries the truth. */
export const MAX_VISIBLE = 300;
export const DAB_RADIUS = 0.32;
const SPACING = 0.5;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

const cache = new Map<string, Offset[]>();

export function visibleCount(count: number): number {
  return Math.max(1, Math.min(MAX_VISIBLE, count));
}

/**
 * A sunflower disc behind the leader, squeezed to `halfWidth` and stretched back to keep
 * its area — a narrow bridge turns the crowd into a column.
 */
export function formation(n: number, halfWidth: number): Offset[] {
  const hw = Math.round(halfWidth * 20) / 20;
  const key = `${n}:${hw}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const out: Offset[] = [{ x: 0, back: 0 }];
  const followers = n - 1;
  const radius = SPACING * Math.sqrt(Math.max(1, followers)) * 0.62 + 0.3;
  const sx = radius > hw ? hw / radius : 1;
  const sz = 1 / sx;
  for (let i = 0; i < followers; i++) {
    const r = SPACING * Math.sqrt(i + 0.5) * 0.62;
    const a = i * GOLDEN;
    out.push({ x: Math.cos(a) * r * sx, back: (radius + Math.sin(a) * r) * sz + 0.55 });
  }
  if (cache.size > 400) cache.clear();
  cache.set(key, out);
  return out;
}

/** Half the width the formation actually occupies. */
export function formationHalfWidth(n: number, halfWidth: number): number {
  let m = 0;
  for (const o of formation(n, halfWidth)) m = Math.max(m, Math.abs(o.x));
  return m + DAB_RADIUS;
}
