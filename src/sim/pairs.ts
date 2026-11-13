// The banner generator (design §6b). Every pair is generated as it rises, for the squad's
// exact count, inside the dials, under three constraints the tests enforce:
//
//   1. Exactly one better option, by at least the current closeness margin.
//   2. No rule of thumb works: "always ×", "the bigger numeral", "always +" and "always
//      left" each pick the better banner at most ~60% of the time at any dial setting.
//   3. Results stay in 1–999; − only below the count, ÷ only when it divides exactly.
//
// Constraint 2 is met by deciding, before sampling, which way each rule of thumb should
// fall this time (a coin per rule) and rejecting candidates that disagree. Over many
// pairs every rule then lands near a coin flip, whatever the count.

import { allowedOps, rangeCap, type Dials } from './dials.js';
import { apply, applyAll, MAX_COUNT, type Op, type OpKind } from './ops.js';
import type { Rng } from './rng.js';

/** Below this share of the limit, the better option always grows the count. */
export const GROW_BELOW = 0.5;

export type ChoiceShape = 'pair' | 'triple' | 'fork';

export interface Choice {
  shape: ChoiceShape;
  count: number;
  /** One op per banner, or two per road for a fork; left to right. */
  options: Op[][];
  results: number[];
  /** Index of the single better option. */
  best: number;
  /** True when this choice introduced a just-unlocked operation in a wide pair. */
  usedFresh: boolean;
  /** True when no candidate met every soft goal and the plain fallback was used. */
  fallback: boolean;
}

export interface ChoiceRequest {
  count: number;
  dials: Dials;
  shape: ChoiceShape;
  fresh?: OpKind | null;
}

/** Closeness band for the gap between the best and the runner-up, by dial step. */
export function closenessOk(best: number, second: number, step: number): boolean {
  if (best <= second) return false;
  const rel = (best - second) / best;
  if (step <= 0) return rel >= 0.4;
  if (step === 1) return rel >= 0.15 && rel <= 0.6;
  return best - second >= 1 && rel <= 0.2;
}

/** The highest result a choice may offer: the range cap, or "lose less" above it (§6d). */
export function countLimit(count: number, dials: Dials): number {
  const cap = rangeCap(dials);
  return Math.min(MAX_COUNT, count <= cap ? cap : count);
}

interface Pools {
  byKind: Map<OpKind, Op[]>;
  kinds: OpKind[];
}

function singlePools(count: number, dials: Dials, limit: number): Pools {
  const byKind = new Map<OpKind, Op[]>();
  for (const r of allowedOps(dials)) {
    const list = byKind.get(r.kind) ?? [];
    // Above the range cap the pairs are "which loses less", and that needs room to lose.
    const max = r.kind === 'sub' ? Math.max(r.max, Math.floor(count * 0.6)) : r.max;
    for (let n = r.min; n <= max; n++) {
      const op: Op = { kind: r.kind, n };
      const res = apply(count, op);
      if (res !== null && res <= limit && res !== count) list.push(op);
    }
    if (list.length) byKind.set(r.kind, list);
  }
  return { byKind, kinds: [...byKind.keys()] };
}

function randomOp(pools: Pools, rng: Rng, kind?: OpKind): Op | null {
  const k = kind ?? rng.pick(pools.kinds);
  const list = pools.byKind.get(k);
  if (!list || !list.length) return null;
  // Small operands are what a kid meets most; bias add/sub toward them without
  // excluding the large ones the range dial allows.
  if ((k === 'add' || k === 'sub') && list.length > 12 && rng.chance(0.5)) {
    return list[Math.floor(rng.next() * Math.min(list.length, 12))] ?? null;
  }
  return rng.pick(list);
}

function bestIndex(results: number[]): number {
  let bi = 0;
  for (let i = 1; i < results.length; i++) if (results[i]! > results[bi]!) bi = i;
  return bi;
}

function sortedDesc(results: number[]): number[] {
  return [...results].sort((a, b) => b - a);
}

/** The option a rule of thumb would pick, or -1 when the rule cannot tell them apart. */
export function heuristicPick(rule: 'mul' | 'add' | 'bigNumeral' | 'smallNumeral' | 'mulFirst', options: Op[][]): number {
  if (rule === 'bigNumeral' || rule === 'smallNumeral') {
    const ns = options.map((o) => Math.max(...o.map((op) => op.n)));
    const ext = rule === 'bigNumeral' ? Math.max(...ns) : Math.min(...ns);
    return ns.filter((n) => n === ext).length === 1 ? ns.indexOf(ext) : -1;
  }
  const kind: OpKind = rule === 'add' ? 'add' : 'mul';
  const has = options.map((o) => (rule === 'mulFirst' ? o[0]?.kind === kind : o.some((op) => op.kind === kind)));
  return has.filter(Boolean).length === 1 ? has.indexOf(true) : -1;
}

// The four rules the design names, plus their mirror images: a generator that beat
// "bigger numeral" by always rewarding the smaller one would just teach the other rule.
export type Rule = 'mul' | 'add' | 'bigNumeral' | 'smallNumeral' | 'mulFirst' | 'left' | 'right';
const RULES: readonly Rule[] = ['bigNumeral', 'smallNumeral', 'mul', 'add', 'left', 'right'];

/** A rule of thumb's pick, or -1 when it cannot tell the options apart (then it is a guess). */
export function blindPick(rule: Rule, options: Op[][]): number {
  if (rule === 'left') return 0;
  if (rule === 'right') return options.length - 1;
  return heuristicPick(rule, options);
}

/**
 * How often a rule of thumb picks the better banner, as an expectation: where the rule
 * cannot choose, a kid following it guesses, and a guess is right one time in k.
 */
export function ruleHit(rule: Rule, options: Op[][], best: number): number {
  const p = blindPick(rule, options);
  return p < 0 ? 1 / options.length : p === best ? 1 : 0;
}

function permutations(k: number): number[][] {
  return k === 3
    ? [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]
    : [[0, 1], [1, 0]];
}

function shuffleInPlace<T>(items: T[], rng: Rng): void {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
}

function sameOps(a: Op[], b: Op[]): boolean {
  return a.length === b.length && a.every((op, i) => op.kind === b[i]!.kind && op.n === b[i]!.n);
}

/** Generate one choice for exactly this count. Never throws; always meets constraints 1 and 3. */
export function generateChoice(req: ChoiceRequest, rng: Rng): Choice {
  const { count, dials, shape } = req;
  const limit = countLimit(count, dials);
  const pools = singlePools(count, dials, limit);
  const k = shape === 'triple' ? 3 : 2;
  const steps = shape === 'fork' ? 2 : 1;
  // A fork's second step draws from the pool of its intermediate count; cache per call.
  const stepPools = new Map<number, Pools>();
  const poolAt = (c: number): Pools => {
    let p = stepPools.get(c);
    if (!p) {
      p = singlePools(c, dials, MAX_COUNT);
      stepPools.set(c, p);
    }
    return p;
  };

  // The fresh operation's first appearance: wide, and it wins (§6d: at 10, ×2 or +1).
  const fresh = req.fresh && shape === 'pair' && pools.byKind.has(req.fresh) ? req.fresh : null;
  const closeStep = fresh ? 0 : dials.close;

  // One coin per rule of thumb, decided before sampling: does the rule pick the better
  // banner this time? Each comes up true one time in k. Candidates are then scored by how
  // many coins they agree with, so over many choices every rule (left included) lands
  // near a blind guess, whatever the count — and no single count can stall the search.
  const pr = 1 / k;
  const want: Record<Rule, boolean> = {
    bigNumeral: rng.chance(pr),
    mul: rng.chance(pr * 0.8),
    // "+ wins" is the one rule the arithmetic itself leans toward (within the cap a + beats
    // a − every time they meet), so its coin is weighted against it.
    add: rng.chance(pr * 0.6),
    mulFirst: rng.chance(pr),
    left: false,
    right: false,
    smallNumeral: false,
  };
  // The best banner sits in one place, so left and right cannot both be right; on a pair
  // the numeral rules mirror each other the same way.
  const at = Math.floor(rng.next() * k);
  want.left = at === 0;
  want.right = at === k - 1;
  want.smallNumeral = k === 2 ? !want.bigNumeral : rng.chance(pr);
  // A rule about × is only a rule once × can appear; before that it is just "left" again,
  // and counting it twice would make position outweigh the rules that matter.
  const hasMul = allowedOps(dials).some((r) => r.kind === 'mul');
  const rules: Rule[] = RULES.filter((r) => r !== 'mul' || hasMul);
  if (shape === 'fork' && hasMul) rules.push('mulFirst');
  // The additive rules drift furthest from a coin flip (a + usually beats a − within the
  // cap), so they weigh a little more.
  const weight = (r: Rule): number => (r === 'add' ? 3 : r === 'mul' ? 2 : r === 'left' || r === 'right' ? 1.5 : r === 'bigNumeral' ? 1.5 : r === 'smallNumeral' ? 0.75 : 1);
  const full = rules.reduce((sum, r) => sum + weight(r), 0);
  const perms = permutations(k);

  let bestScore = -1;
  let bestPick: { options: Op[][]; results: number[] } | null = null;
  let valid = 0;
  for (let attempt = 0; attempt < 500 && valid < 64 && bestScore < full; attempt++) {
    const options: Op[][] = [];
    const results: number[] = [];
    let ok = true;
    for (let i = 0; i < k && ok; i++) {
      const seq: Op[] = [];
      let c: number | null = count;
      for (let s = 0; s < steps && c !== null; s++) {
        let op: Op | null;
        if (fresh) op = randomOp(pools, rng, i === 0 ? fresh : rng.pick(['add', 'sub'] as const));
        else op = randomOp(s === 0 ? pools : poolAt(c), rng);
        if (!op) break;
        seq.push(op);
        c = apply(c, op);
      }
      const res = seq.length === steps ? applyAll(count, seq) : null;
      if (res === null || res > limit || options.some((o) => sameOps(o, seq)) || results.includes(res)) {
        ok = false;
        break;
      }
      options.push(seq);
      results.push(res);
    }
    if (!ok) continue;
    const sorted = sortedDesc(results);
    if (!closenessOk(sorted[0]!, sorted[1]!, closeStep)) continue;
    if (fresh && options[bestIndex(results)]![0]!.kind !== fresh) continue;
    // Well under the cap the better banner grows the squad; "which loses less" is for the
    // top of the range (§6d), not a squad of five.
    if (count <= limit * GROW_BELOW && sorted[0]! <= count) continue;
    valid++;

    // Try every arrangement, starting from a random one.
    const start = Math.floor(rng.next() * perms.length);
    for (let j = 0; j < perms.length; j++) {
      const order = perms[(start + j) % perms.length]!;
      const arranged = order.map((i) => options[i]!);
      const arrangedResults = order.map((i) => results[i]!);
      const bestAt = bestIndex(arrangedResults);
      const score = fresh
        ? full
        : rules.reduce((sum, rule) => {
            // A rule that cannot choose here is a guess: fine whichever way its coin fell.
            const p = blindPick(rule, arranged);
            return sum + (p < 0 || (p === bestAt) === want[rule] ? weight(rule) : 0);
          }, 0);
      if (score > bestScore) {
        bestScore = score;
        bestPick = { options: arranged, results: arrangedResults };
      }
    }
  }
  if (!bestPick) return fallbackChoice(count, dials, shape, rng);
  return {
    shape,
    count,
    options: bestPick.options,
    results: bestPick.results,
    best: bestIndex(bestPick.results),
    usedFresh: Boolean(fresh),
    fallback: false,
  };
}

/** Plain, always-valid choice for the rare count where sampling found nothing. */
function fallbackChoice(count: number, dials: Dials, shape: ChoiceShape, rng: Rng): Choice {
  const limit = countLimit(count, dials);
  const k = shape === 'triple' ? 3 : 2;
  const steps = shape === 'fork' ? 2 : 1;
  const options: Op[][] = [];
  const room = limit - count;
  for (let i = 0; i < k; i++) {
    const seq: Op[] = [];
    if (room >= k * steps) {
      // Grow by 1, 2, 3…: valid while there is room under the limit.
      for (let s = 0; s < steps; s++) seq.push({ kind: 'add', n: i + 1 });
    } else {
      for (let s = 0; s < steps; s++) seq.push({ kind: 'sub', n: i + 1 });
    }
    options.push(seq);
  }
  shuffleInPlace(options, rng);
  const results = options.map((o) => applyAll(count, o) ?? count);
  return { shape, count, options, results, best: bestIndex(results), usedFresh: false, fallback: true };
}
