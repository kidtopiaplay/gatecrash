import { describe, expect, it } from 'vitest';
import {
  DIAL_MAX,
  WINDOW_MAX,
  WINDOW_MIN,
  WINDOW_START,
  allowedOps,
  newSkill,
  normalizeSkill,
  readingWindow,
  recordDecision,
  resumeSession,
  type Decision,
} from './dials.js';
import { fillOf, newPar, parOf, recordPick, starsOf } from './par.js';

const good: Decision = { better: true, spare: true, late: false };
const bad: Decision = { better: false, spare: true, late: false };

describe('dials (design §6d)', () => {
  it('early levels: three better picks in a row move a dial up', () => {
    const s = newSkill();
    expect(recordDecision(s, good, true)).toBeNull();
    expect(recordDecision(s, good, true)).toBeNull();
    expect(recordDecision(s, good, true)).toEqual({ dir: 'up', dial: 'ops' });
    expect(s.dials.ops).toBe(1);
    // The new operation's first appearance is owed a wide pair.
    expect(s.fresh).toBe('mul');
  });

  it('later: about eight decisions with at least seven better, with time to spare', () => {
    const s = newSkill();
    for (let i = 0; i < 7; i++) expect(recordDecision(s, good, false)).toBeNull();
    expect(recordDecision(s, good, false)?.dir).toBe('up');
    // Seven better but rushed is not enough.
    const t = newSkill();
    for (let i = 0; i < 8; i++) recordDecision(t, { better: true, spare: i < 6, late: false }, false);
    expect(t.dials.ops).toBe(0);
  });

  it('dials rise in turn and stop at their tops', () => {
    const s = newSkill();
    for (let i = 0; i < 200; i++) recordDecision(s, good, true);
    expect(s.dials).toEqual({ ops: DIAL_MAX.ops, range: DIAL_MAX.range, close: DIAL_MAX.close, choices: DIAL_MAX.choices });
    expect(s.window).toBeGreaterThanOrEqual(WINDOW_MIN);
  });

  it('down, silently: three worse in five step down the dial that rose last and widen the window', () => {
    const s = newSkill();
    for (let i = 0; i < 6; i++) recordDecision(s, good, true); // ops, then range
    expect(s.dials).toMatchObject({ ops: 1, range: 1 });
    const w = s.window;
    recordDecision(s, bad, false);
    recordDecision(s, good, false);
    recordDecision(s, bad, false);
    expect(recordDecision(s, bad, false)).toEqual({ dir: 'down', dial: 'range' });
    expect(s.dials).toMatchObject({ ops: 1, range: 0 });
    expect(s.window).toBeGreaterThan(w);
  });

  it('never goes below zero', () => {
    const s = newSkill();
    for (let i = 0; i < 30; i++) recordDecision(s, bad, false);
    expect(s.dials).toEqual({ ops: 0, range: 0, close: 0, choices: 0 });
    expect(s.window).toBeLessThanOrEqual(WINDOW_MAX);
  });

  it('late decisions lengthen the reading window; relaxed adds a second', () => {
    const s = newSkill();
    recordDecision(s, { better: true, spare: false, late: true }, false);
    expect(s.window).toBe(WINDOW_START + 0.25);
    expect(readingWindow(s, true)).toBe(readingWindow(s, false) + 1);
  });

  it('a returning kid resumes one notch down, restored after three good picks', () => {
    const s = newSkill();
    for (let i = 0; i < 6; i++) recordDecision(s, good, true);
    expect(s.dials).toMatchObject({ ops: 1, range: 1 });
    resumeSession(s);
    expect(s.dials).toMatchObject({ ops: 1, range: 0 });
    expect(s.owed).toBe('range');
    recordDecision(s, good, false);
    recordDecision(s, good, false);
    expect(recordDecision(s, good, false)).toEqual({ dir: 'up', dial: 'range' });
    expect(s.dials).toMatchObject({ ops: 1, range: 1 });
    expect(s.owed).toBeNull();
  });

  it('operations unlock in the order the design gives', () => {
    const kinds = (ops: number) =>
      allowedOps({ ops, range: 0, close: 0, choices: 0 })
        .filter((r) => r.kind === 'mul' || r.kind === 'div')
        .map((r) => `${r.kind}${r.min}-${r.max}`);
    expect(kinds(0)).toEqual([]);
    expect(kinds(1)).toEqual(['mul2-2']);
    expect(kinds(2)).toEqual(['mul2-5']);
    expect(kinds(3)).toEqual(['mul2-5', 'div2-2']);
    expect(kinds(4)).toEqual(['mul2-10', 'div2-5']);
    expect(kinds(5)).toEqual(['mul2-10', 'div2-10']);
  });

  it('normalizes anything from storage', () => {
    expect(normalizeSkill(null)).toEqual(newSkill());
    const s = normalizeSkill({ dials: { ops: 99, range: -3, close: 1.4 }, window: 100, raised: ['ops', 'nope'] });
    expect(s.dials).toEqual({ ops: 5, range: 0, close: 1, choices: 0 });
    expect(s.window).toBe(WINDOW_MAX);
    expect(s.raised).toEqual(['ops']);
  });
});

describe('par and stars (design §8)', () => {
  it('better picks: par equals the squad, full picture, three stars', () => {
    const p = newPar();
    recordPick(p, 10, 10);
    recordPick(p, 20, 20);
    expect(parOf(p, 18)).toBe(18);
    expect(fillOf(p)).toBe(1);
    expect(starsOf(p)).toBe(3);
  });

  it('a clear miss scales par and costs a star', () => {
    const p = newPar();
    recordPick(p, 6, 10); // 5 + 1 instead of 5 + 5
    expect(parOf(p, 6)).toBe(10);
    expect(fillOf(p)).toBeCloseTo(0.6);
    expect(starsOf(p)).toBe(2);
  });

  it('a near miss on a close pair is free', () => {
    const p = newPar();
    recordPick(p, 19, 20);
    expect(parOf(p, 19)).toBe(20);
    expect(starsOf(p)).toBe(3);
  });

  it('two clear misses: one star, but the road still counts', () => {
    const p = newPar();
    recordPick(p, 6, 10);
    recordPick(p, 8, 16);
    expect(starsOf(p)).toBe(1);
    expect(parOf(p, 8)).toBe(Math.round(8 * (10 / 6) * 2));
  });
});
