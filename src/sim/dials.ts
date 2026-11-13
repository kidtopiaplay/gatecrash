// The hidden skill state (design §6d): four dials, each moved on its own, plus the
// reading window. Nothing here is ever shown on a play screen.

import type { OpKind } from './ops.js';

export type DialName = 'ops' | 'range' | 'close' | 'choices';

export interface Dials {
  /** + and − → ×2 → ×2–5 → ÷2 → ×2–10 and ÷2–5 → ÷ to 10 */
  ops: number;
  /** counts kept within 20 → 50 → 100 → 250 → 999 */
  range: number;
  /** ≥ 40% apart → ≥ 15% → as close as 1 */
  close: number;
  /** pairs → some triples → two-step forks */
  choices: number;
}

export const DIAL_MAX: Record<DialName, number> = { ops: 5, range: 4, close: 2, choices: 2 };

/** The order in which a good streak raises dials, skipping any already at the top. */
export const RAISE_ORDER: readonly DialName[] = ['ops', 'range', 'close', 'choices'];

export const RANGE_CAP = [20, 50, 100, 250, 999] as const;
/** Largest + or − operand offered at each range step. */
export const ADD_MAX = [10, 25, 50, 120, 400] as const;

export interface OpRange {
  kind: OpKind;
  min: number;
  max: number;
}

/** What each step of the operations dial allows; add/sub limits come from the range dial. */
export function allowedOps(d: Dials): OpRange[] {
  const addMax = ADD_MAX[clampStep(d.range, 'range')] ?? 10;
  const out: OpRange[] = [
    { kind: 'add', min: 1, max: addMax },
    { kind: 'sub', min: 1, max: addMax },
  ];
  const s = clampStep(d.ops, 'ops');
  if (s === 1) out.push({ kind: 'mul', min: 2, max: 2 });
  if (s >= 2 && s <= 3) out.push({ kind: 'mul', min: 2, max: 5 });
  if (s >= 4) out.push({ kind: 'mul', min: 2, max: 10 });
  if (s === 3) out.push({ kind: 'div', min: 2, max: 2 });
  if (s === 4) out.push({ kind: 'div', min: 2, max: 5 });
  if (s === 5) out.push({ kind: 'div', min: 2, max: 10 });
  return out;
}

/** The operation a step of the ops dial introduces, for its first wide pair (§6d). */
export function newOpAt(step: number): OpKind | null {
  return step === 1 || step === 2 || step === 4 ? 'mul' : step === 3 || step === 5 ? 'div' : null;
}

export function rangeCap(d: Dials): number {
  return RANGE_CAP[clampStep(d.range, 'range')] ?? 20;
}

function clampStep(v: number, dial: DialName): number {
  return Math.max(0, Math.min(DIAL_MAX[dial], Math.round(v)));
}

// ---------------------------------------------------------------------------------------
// The tracker: how decisions move the dials and the reading window.

export const WINDOW_START = 4;
export const WINDOW_MIN = 2.5;
export const WINDOW_MAX = 6;
/** Relaxed pace adds this to every reading window (§6d). */
export const RELAXED_EXTRA = 1;

export interface Decision {
  better: boolean;
  /** Settled on the chosen banner with time to spare. */
  spare: boolean;
  /** Settled in the last half-second before crossing. */
  late: boolean;
}

export interface Skill {
  dials: Dials;
  /** Seconds from a banner rising to the squad crossing it, before Relaxed pace. */
  window: number;
  /** Decisions since the last dial change, newest last (kept to 8). */
  recent: Decision[];
  /** Dials in the order they were raised, so a step down undoes the newest first. */
  raised: DialName[];
  nextRaise: number;
  /** An operation that has just unlocked and has not yet had its wide first pair. */
  fresh: OpKind | null;
  /** A returning kid resumes one notch down; this is the notch, owed back after 3 good picks. */
  owed: DialName | null;
  owedGood: number;
  decisions: number;
}

export function newSkill(): Skill {
  return {
    dials: { ops: 0, range: 0, close: 0, choices: 0 },
    window: WINDOW_START,
    recent: [],
    raised: [],
    nextRaise: 0,
    fresh: null,
    owed: null,
    owedGood: 0,
    decisions: 0,
  };
}

export type DialChange = { dir: 'up' | 'down'; dial: DialName } | null;

function raise(s: Skill): DialName | null {
  for (let i = 0; i < RAISE_ORDER.length; i++) {
    const idx = (s.nextRaise + i) % RAISE_ORDER.length;
    const dial = RAISE_ORDER[idx]!;
    if (s.dials[dial] < DIAL_MAX[dial]) {
      s.dials[dial]++;
      s.raised.push(dial);
      s.nextRaise = (idx + 1) % RAISE_ORDER.length;
      if (dial === 'ops') s.fresh = newOpAt(s.dials.ops);
      return dial;
    }
  }
  return null;
}

function lower(s: Skill): DialName | null {
  const dial = s.raised.pop();
  if (!dial) return null;
  s.dials[dial] = Math.max(0, s.dials[dial] - 1);
  if (dial === 'ops') s.fresh = null;
  return dial;
}

/**
 * Record one banner decision. `early` is true in the first two levels, where three better
 * picks in a row are enough to move up (§6d), so a ten-year-old is past "+1 or +5" fast.
 */
export function recordDecision(s: Skill, d: Decision, early: boolean): DialChange {
  s.decisions++;
  s.recent.push(d);
  if (s.recent.length > 8) s.recent.shift();

  if (d.late) s.window = Math.min(WINDOW_MAX, s.window + 0.25);

  // A returning kid's notch comes back after three good picks.
  if (s.owed) {
    s.owedGood = d.better ? s.owedGood + 1 : 0;
    if (s.owedGood >= 3) {
      const dial = s.owed;
      s.owed = null;
      s.owedGood = 0;
      if (s.dials[dial] < DIAL_MAX[dial]) {
        s.dials[dial]++;
        s.raised.push(dial);
      }
      s.recent = [];
      return { dir: 'up', dial };
    }
  }

  // Down, silently: three worse picks in five.
  const last5 = s.recent.slice(-5);
  if (last5.filter((x) => !x.better).length >= 3) {
    s.recent = [];
    s.window = Math.min(WINDOW_MAX, s.window + 0.5);
    const dial = lower(s);
    return dial ? { dir: 'down', dial } : null;
  }

  // Up: ~8 decisions at a step, at least 7 better and made with time to spare.
  const up = early
    ? s.recent.length >= 3 && s.recent.slice(-3).every((x) => x.better)
    : s.recent.length >= 8 && s.recent.filter((x) => x.better && x.spare).length >= 7;
  if (up) {
    s.recent = [];
    const dial = raise(s);
    if (dial) {
      s.window = Math.max(WINDOW_MIN, s.window - 0.25);
      return { dir: 'up', dial };
    }
  }
  return null;
}

/** A new session: resume one notch down, owed back after three good picks (§6d). */
export function resumeSession(s: Skill): void {
  if (s.owed) return; // already owed from a session that ended before paying it back
  const dial = lower(s);
  if (dial) {
    s.owed = dial;
    s.owedGood = 0;
  }
}

/** Reading window in seconds, Relaxed pace included. */
export function readingWindow(s: Skill, relaxed: boolean): number {
  return Math.max(WINDOW_MIN, s.window) + (relaxed ? RELAXED_EXTRA : 0);
}

/** A copy safe to mutate (the save keeps the original). */
export function cloneSkill(s: Skill): Skill {
  return {
    ...s,
    dials: { ...s.dials },
    recent: s.recent.map((d) => ({ ...d })),
    raised: [...s.raised],
  };
}

/** Normalize anything loaded from storage into a valid Skill. */
export function normalizeSkill(raw: unknown): Skill {
  const base = newSkill();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<Skill>;
  const dials = (r.dials ?? {}) as Partial<Dials>;
  for (const k of RAISE_ORDER) {
    const v = dials[k];
    if (typeof v === 'number' && Number.isFinite(v)) base.dials[k] = clampStep(v, k);
  }
  if (typeof r.window === 'number' && Number.isFinite(r.window)) {
    base.window = Math.max(WINDOW_MIN, Math.min(WINDOW_MAX, r.window));
  }
  if (Array.isArray(r.raised)) {
    base.raised = r.raised.filter((d): d is DialName => RAISE_ORDER.includes(d as DialName));
  }
  if (typeof r.nextRaise === 'number') base.nextRaise = Math.abs(Math.round(r.nextRaise)) % RAISE_ORDER.length;
  if (r.owed && RAISE_ORDER.includes(r.owed)) base.owed = r.owed;
  if (typeof r.decisions === 'number') base.decisions = Math.max(0, Math.round(r.decisions));
  return base;
}
