import { describe, expect, it } from 'vitest';
import { DIAL_MAX, RANGE_CAP, type Dials } from './dials.js';
import { applyAll, MAX_COUNT, MIN_COUNT } from './ops.js';
import { closenessOk, countLimit, generateChoice, ruleHit, type ChoiceShape, type Rule } from './pairs.js';
import { makeRng, mixSeed } from './rng.js';

const N = 1500;

function sampleCount(rng: ReturnType<typeof makeRng>, dials: Dials): number {
  const cap = RANGE_CAP[dials.range]!;
  // Mostly inside the range, sometimes above it (after a step down), where pairs become
  // "which loses less".
  if (rng.chance(0.15)) return Math.min(MAX_COUNT, cap + rng.int(1, Math.max(1, Math.round(cap * 0.5))));
  return rng.int(1, cap);
}

interface Tally {
  hits: number;
  applicable: number;
}

function run(dials: Dials, shape: ChoiceShape, seed: number) {
  const rng = makeRng(seed);
  // The design's four rules of thumb (§6b), plus "always right" and "× first" on a fork.
  const names: Rule[] = ['mul', 'add', 'bigNumeral', 'left', 'right', 'mulFirst'];
  const rules = Object.fromEntries(names.map((n) => [n, { hits: 0, applicable: 0 }])) as Record<Rule, Tally>;
  let bandMisses = 0;
  let fallbacks = 0;
  for (let i = 0; i < N; i++) {
    const count = sampleCount(rng, dials);
    const c = generateChoice({ count, dials, shape }, makeRng(mixSeed(seed, i)));
    // Constraint 3: every result in 1–999, every step valid, and no option above the limit.
    const limit = countLimit(count, dials);
    c.options.forEach((o, j) => {
      const r = applyAll(count, o);
      expect(r).toBe(c.results[j]);
      expect(r).not.toBeNull();
      expect(r!).toBeGreaterThanOrEqual(MIN_COUNT);
      expect(r!).toBeLessThanOrEqual(Math.min(MAX_COUNT, limit));
    });
    // Constraint 1: exactly one better option.
    const sorted = [...c.results].sort((a, b) => b - a);
    expect(sorted[0]!).toBeGreaterThan(sorted[1]!);
    expect(c.results[c.best]).toBe(sorted[0]);
    if (!closenessOk(sorted[0]!, sorted[1]!, dials.close)) bandMisses++;
    if (c.fallback) fallbacks++;
    // Constraint 2: each rule as a whole strategy; where it cannot choose, it guesses.
    for (const rule of names) {
      rules[rule].applicable++;
      rules[rule].hits += ruleHit(rule, c.options, c.best);
    }
  }
  return { rules, bandMisses, fallbacks };
}

const settings: Dials[] = [];
for (let ops = 0; ops <= DIAL_MAX.ops; ops++)
  for (let range = 0; range <= DIAL_MAX.range; range++)
    for (let close = 0; close <= DIAL_MAX.close; close++) settings.push({ ops, range, close, choices: 0 });

describe('pair generator (design §6b)', () => {
  it.each(settings.map((d) => [`ops ${d.ops} range ${d.range} close ${d.close}`, d] as const))(
    'pairs at %s keep all three constraints',
    (_, dials) => {
      const { rules, bandMisses, fallbacks } = run(dials, 'pair', 1000 + dials.ops * 100 + dials.range * 10 + dials.close);
      for (const [name, t] of Object.entries(rules)) {
        const rate = t.hits / t.applicable;
        // "At most ~60%" (§6b): 0.6 plus sampling noise over 1500 pairs.
        expect(rate, `rule "${name}"`).toBeLessThanOrEqual(0.62);
      }
      expect(bandMisses / N).toBeLessThan(0.02);
      expect(fallbacks / N).toBeLessThan(0.02);
    },
  );

  it.each([
    ['triple', { ops: 2, range: 1, close: 0, choices: 1 }],
    ['triple', { ops: 4, range: 3, close: 1, choices: 1 }],
    ['triple', { ops: 5, range: 4, close: 2, choices: 1 }],
    ['fork', { ops: 2, range: 2, close: 0, choices: 2 }],
    ['fork', { ops: 4, range: 3, close: 1, choices: 2 }],
    ['fork', { ops: 5, range: 4, close: 2, choices: 2 }],
  ] as const)('%s at %o keeps all three constraints', (shape, dials) => {
    const { rules, bandMisses, fallbacks } = run({ ...dials }, shape, 77 + dials.ops);
    for (const [name, t] of Object.entries(rules)) {
      // With three banners, a blind rule lands near a third.
      expect(t.hits / t.applicable, `rule "${name}"`).toBeLessThanOrEqual(0.6);
    }
    expect(bandMisses / N).toBeLessThan(0.03);
    expect(fallbacks / N).toBeLessThan(0.03);
  });

  it('introduces a fresh operation in a wide pair it wins', () => {
    for (let i = 0; i < 300; i++) {
      const c = generateChoice({ count: 10, dials: { ops: 1, range: 0, close: 2, choices: 0 }, shape: 'pair', fresh: 'mul' }, makeRng(i));
      expect(c.usedFresh).toBe(true);
      expect(c.options[c.best]![0]!.kind).toBe('mul');
      const [a, b] = [...c.results].sort((x, y) => y - x);
      expect((a! - b!) / a!).toBeGreaterThanOrEqual(0.4);
    }
  });

  it('turns into "which loses less" above the range cap', () => {
    const dials = { ops: 3, range: 0, close: 1, choices: 0 };
    for (let i = 0; i < 300; i++) {
      const c = generateChoice({ count: 28, dials, shape: 'pair' }, makeRng(i));
      for (const r of c.results) expect(r).toBeLessThanOrEqual(28);
    }
  });

  it('is deterministic for a seed', () => {
    const d = { ops: 3, range: 2, close: 1, choices: 0 };
    expect(generateChoice({ count: 42, dials: d, shape: 'pair' }, makeRng(9))).toEqual(
      generateChoice({ count: 42, dials: d, shape: 'pair' }, makeRng(9)),
    );
  });
});

describe('growth below the cap', () => {
  it('well under the cap, the better banner grows the squad', () => {
    for (let ops = 0; ops <= 5; ops++)
      for (let i = 0; i < 400; i++) {
        const dials = { ops, range: 2, close: i % 3, choices: 0 };
        const count = 1 + (i % 50);
        const c = generateChoice({ count, dials, shape: 'pair' }, makeRng(i * 7 + ops));
        expect(c.results[c.best]!).toBeGreaterThan(count);
      }
  });
});
