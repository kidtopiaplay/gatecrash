// One level, simulated: pure, seeded, fixed-step. The renderer, HUD and audio read its
// state and drain its events; nothing here knows about Three.js or the DOM (design §12).
//
// Road coordinates: `d` is distance along the road (forward is +d), `x` is sideways with
// 0 at the centre. The squad's paper-hat leader is at (leaderX, d).

import type { BlockLetter, LevelRow } from '../data/levels.js';
import { readingWindow, recordDecision, type DialChange, type Skill } from './dials.js';
import { DAB_RADIUS, formation, formationHalfWidth, visibleCount } from './formation.js';
import { applyAll, apply, MAX_COUNT, type Op } from './ops.js';
import { generateChoice, type Choice, type ChoiceShape } from './pairs.js';
import { fillOf, newPar, parOf, recordPick, starsOf, type ParTrack } from './par.js';
import { makeRng, mixSeed, type Rng } from './rng.js';

export const ROAD_HALF = 6;
export const BRIDGE_HALF = 1.7;
export const SPEED = 8;
export const RELAXED_SPEED = 6.4;
/** The approach is a breath: the road slows while a pair is read (§7). */
export const APPROACH_FACTOR = 0.85;
/** How far ahead of the squad's front the Dabs' paint reaches. */
export const FIRE_RANGE = 18;
/** Hits per second from each Dab lined up behind a block. */
export const FIRE_RATE = 1.1;
export const STEER_SPEED = 11;
export const FORK_GAP = 26;
export const FINALE_GAP = 34;
/** Seconds the squad spends painting the picture before the results card. */
export const FINALE_SECONDS = 4.4;
const BLOCK_SPACING = 15;
const STRETCH_LEAD = 11;
const FORMATION_HALF = 3.2;
const FORK_HALF = 1.9;
const BRIDGE_FORMATION_HALF = 0.85;

export type BlockKind = 'block' | 'pot';

export interface Block {
  id: number;
  kind: BlockKind;
  size: BlockLetter;
  d: number;
  x0: number;
  x: number;
  w: number;
  /** Sideways sway amplitude for Seaside's sliding blocks; 0 for a still one. */
  slide: number;
  phase: number;
  /** Paint hits still needed; 0 = finished. Unknown (blank) until its stretch resolves. */
  hp: number;
  max: number;
  resolved: boolean;
  state: 'live' | 'burst' | 'clipped' | 'passed';
  /** Dabs a finished pot releases. */
  gain: number;
  /** Dabs who hopped on to finish the job and stay sitting on it. */
  sitters: number;
  stretch: number;
}

export interface Gate {
  id: number;
  index: number;
  shape: ChoiceShape;
  d: number;
  /** For a fork, the second row of banners. */
  d2: number;
  riseD: number;
  rose: boolean;
  riseT: number;
  choice: Choice | null;
  /** Option the leader is currently in (live while approaching). */
  zone: number;
  zoneSince: number;
  zoneChanged: boolean;
  chosen: number;
  /** 0 before, 1 after the first row, 2 when fully crossed. */
  crossed: number;
}

export interface Bridge {
  d0: number;
  d1: number;
}

export type RunEvent =
  | { type: 'start' }
  | { type: 'pellet'; blockId: number; dab: number }
  | { type: 'hit'; blockId: number }
  | { type: 'burst'; blockId: number; x: number; d: number; kind: BlockKind; gain: number }
  | { type: 'contact'; blockId: number; lost: number }
  | { type: 'bonk'; blockId: number }
  | { type: 'resolve'; stretch: number }
  | { type: 'rise'; gateId: number }
  | { type: 'cross'; gateId: number; option: number; before: number; after: number; row: number }
  | {
      type: 'card';
      gateId: number;
      before: number;
      chosen: Op[];
      chosenResult: number;
      best: Op[];
      bestResult: number;
      better: boolean;
    }
  | { type: 'dial'; change: DialChange }
  | { type: 'finale' }
  | { type: 'done' };

export type Phase = 'intro' | 'run' | 'finale' | 'done';

export interface RunResult {
  final: number;
  par: number;
  fill: number;
  stars: 1 | 2 | 3;
  decisions: number;
  better: number;
}

export interface RunOptions {
  level: LevelRow;
  /** Mutated in place: decisions move the dials (the caller saves it). */
  skill: Skill;
  relaxed: boolean;
  /** Replays ask new questions: banners draw from the level seed mixed with this. */
  attempt: number;
  startCount?: number;
}

export class Run {
  readonly level: LevelRow;
  readonly skill: Skill;
  readonly relaxed: boolean;
  phase: Phase = 'intro';
  t = 0;
  d = 0;
  leaderX = 0;
  count: number;
  speed = 0;
  blocks: Block[] = [];
  gates: Gate[] = [];
  bridges: Bridge[] = [];
  finaleD = Infinity;
  finaleT = 0;
  result: RunResult | null = null;
  events: RunEvent[] = [];
  /** Steering from the keyboard, −1..1, held. */
  steerAxis = 0;
  /** Sideways road units from drags since the last step. */
  private dragDx = 0;
  private readonly blockRng: Rng;
  private readonly gateRng: Rng;
  /** Cosmetic draws only (which Dab a visible pellet leaves from). */
  private readonly fxRng: Rng;
  private readonly par: ParTrack = newPar();
  private nextId = 1;
  private stretches = 0;
  private pelletBudget = 0;
  /** The fork side the squad committed to, while inside a fork. */
  private forkSide: number | null = null;

  constructor(opts: RunOptions) {
    this.level = opts.level;
    this.skill = opts.skill;
    this.relaxed = opts.relaxed;
    this.count = opts.startCount ?? 5;
    this.blockRng = makeRng(opts.level.seed);
    this.gateRng = makeRng(mixSeed(opts.level.seed, opts.attempt + 1));
    this.fxRng = makeRng(mixSeed(opts.level.seed, 0xf00d));
    // Lay out the opening: stretch 0, gate 0, stretch 1.
    const s0End = this.placeStretch(STRETCH_LEAD + 4);
    this.resolveStretch(0);
    this.placeGate(0, s0End);
    if (this.level.gates > 1) this.placeStretch(this.gates[0]!.d2 + STRETCH_LEAD);
  }

  get maxSpeed(): number {
    return this.relaxed ? RELAXED_SPEED : SPEED;
  }

  get window(): number {
    return readingWindow(this.skill, this.relaxed);
  }

  get formationHalf(): number {
    if (this.bridgeAt(this.d)) return BRIDGE_FORMATION_HALF;
    if (this.forkSide !== null) return FORK_HALF;
    return FORMATION_HALF;
  }

  /** First input: off they go (§3). */
  begin(): void {
    if (this.phase !== 'intro') return;
    this.phase = 'run';
    this.events.push({ type: 'start' });
  }

  drag(dx: number): void {
    this.dragDx += dx;
  }

  // ---- layout -------------------------------------------------------------------------

  private placeStretch(startD: number): number {
    const rng = this.blockRng;
    const row = this.level;
    const index = this.stretches++;
    const isBridge = row.features.includes('bridges') && index > 0 && index % 2 === 1;
    // Level 1 opens with a single block (§3); after that two or three.
    const n = row.id === 1 && index === 0 ? 1 : rng.chance(0.5) ? 2 : 3;
    let d = startD;
    for (let i = 0; i < n; i++) {
      let size = rng.pick(row.blocks.split('')) as BlockLetter;
      if (isBridge && size === 'b') size = 'm';
      const pot = row.features.includes('pots') && !isBridge && rng.chance(0.3);
      if (pot) size = 'p';
      const w = size === 's' ? 2.0 : size === 'm' ? 2.6 : size === 'b' ? 3.4 : 2.2;
      const x0 = isBridge ? 0 : (rng.next() * 2 - 1) * (ROAD_HALF - w / 2 - 0.6);
      const slide = !isBridge && row.features.includes('sliders') && rng.chance(0.35) ? 1.6 + rng.next() * 1.4 : 0;
      this.blocks.push({
        id: this.nextId++,
        kind: pot ? 'pot' : 'block',
        size,
        d,
        x0,
        x: x0,
        w,
        slide,
        phase: rng.next() * Math.PI * 2,
        hp: 0,
        max: 0,
        resolved: false,
        state: 'live',
        gain: 0,
        sitters: 0,
        stretch: index,
      });
      d += BLOCK_SPACING;
    }
    const end = d - BLOCK_SPACING + 8;
    if (isBridge) this.bridges.push({ d0: startD - 8, d1: end });
    return end;
  }

  /** Pencil the numbers onto a stretch's blocks, sized to the squad that will meet them. */
  private resolveStretch(index: number): void {
    const n = this.count;
    for (const b of this.blocks) {
      if (b.stretch !== index || b.resolved) continue;
      const half = this.bridges.some((br) => b.d >= br.d0 && b.d <= br.d1) ? BRIDGE_FORMATION_HALF : FORMATION_HALF;
      const aligned = alignedFraction(n, half, b.w);
      // What a squad lined up the whole way could paint before reaching it.
      const potential = Math.max(1, aligned * n * FIRE_RATE * (FIRE_RANGE / this.maxSpeed));
      const share = b.size === 's' ? 0.3 : b.size === 'm' ? 0.62 : b.size === 'b' ? 1.5 : 0.45;
      const hp = Math.max(1, Math.round(potential * share + (b.size === 'b' ? 2 : 0)));
      b.hp = hp;
      b.max = hp;
      b.resolved = true;
      if (b.kind === 'pot') b.gain = Math.max(1, Math.min(MAX_COUNT - n, Math.round(n * 0.25)));
    }
    this.events.push({ type: 'resolve', stretch: index });
  }

  private placeGate(index: number, approachStart: number): void {
    const shape = this.gateShape();
    const riseDist = this.window * this.maxSpeed * APPROACH_FACTOR;
    const d = approachStart + riseDist + 3;
    this.gates.push({
      id: this.nextId++,
      index,
      shape,
      d,
      d2: shape === 'fork' ? d + FORK_GAP : d,
      riseD: d - riseDist,
      rose: false,
      riseT: 0,
      choice: null,
      zone: -1,
      zoneSince: 0,
      zoneChanged: false,
      chosen: -1,
      crossed: 0,
    });
  }

  private gateShape(): ChoiceShape {
    const c = this.skill.dials.choices;
    if (this.level.id <= 2 || c <= 0) return 'pair';
    const r = this.gateRng.next();
    if (c >= 2 && this.level.features.includes('forks') && r < 0.4) return 'fork';
    if (r > 0.7) return 'triple';
    return 'pair';
  }

  // ---- queries ------------------------------------------------------------------------

  bridgeAt(d: number): Bridge | null {
    return this.bridges.find((b) => d >= b.d0 && d <= b.d1) ?? null;
  }

  /** Which banner the leader is lined up with, for a gate's shape. */
  static zoneOf(shape: ChoiceShape, x: number): number {
    if (shape === 'triple') return x < -ROAD_HALF / 3 ? 0 : x < ROAD_HALF / 3 ? 1 : 2;
    return x < 0 ? 0 : 1;
  }

  /** The gate whose banners are up and not yet fully crossed. */
  get activeGate(): Gate | null {
    return this.gates.find((g) => g.rose && g.crossed < 2) ?? null;
  }

  get inApproach(): boolean {
    return this.activeGate !== null;
  }

  // ---- step ---------------------------------------------------------------------------

  step(dt: number): void {
    this.t += dt;
    if (this.phase === 'intro' || this.phase === 'done') {
      this.dragDx = 0;
      return;
    }
    if (this.phase === 'finale') {
      this.speed = Math.max(0, this.speed - this.maxSpeed * dt * 1.5);
      this.d = Math.min(this.finaleD, this.d + this.speed * dt);
      this.leaderX += (0 - this.leaderX) * Math.min(1, dt * 3);
      this.dragDx = 0;
      if (this.t - this.finaleT > FINALE_SECONDS) {
        this.phase = 'done';
        this.events.push({ type: 'done' });
      }
      return;
    }

    // Speed: full on paint stretches, a breath on the approach.
    const target = this.maxSpeed * (this.inApproach ? APPROACH_FACTOR : 1);
    this.speed += (target - this.speed) * Math.min(1, dt * 3);
    this.d += this.speed * dt;

    this.steer(dt);
    this.updateBlocks(dt);
    this.updateGates();

    if (this.d >= this.finaleD - 10) {
      this.phase = 'finale';
      this.finaleT = this.t;
      this.finish();
      this.events.push({ type: 'finale' });
    }
  }

  private steer(dt: number): void {
    let x = this.leaderX + this.steerAxis * STEER_SPEED * dt + this.dragDx;
    this.dragDx = 0;
    const n = visibleCount(this.count);
    const fw = formationHalfWidth(n, this.formationHalf);
    const bridge = this.bridgeAt(this.d);
    let lo = -ROAD_HALF + fw;
    let hi = ROAD_HALF - fw;
    if (bridge) {
      lo = -BRIDGE_HALF + fw;
      hi = BRIDGE_HALF - fw;
    }
    if (this.forkSide !== null) {
      if (this.forkSide === 0) hi = -0.5 - fw + DAB_RADIUS;
      else lo = 0.5 + fw - DAB_RADIUS;
    }
    if (lo > hi) lo = hi = (lo + hi) / 2;
    x = Math.max(lo, Math.min(hi, x));
    this.leaderX = x;
  }

  /** How many Dabs (true count, not visible) stand in a block's column. */
  alignedCount(b: Block): number {
    const n = visibleCount(this.count);
    const half = b.w / 2 + DAB_RADIUS * 0.5;
    let hits = 0;
    for (const o of formation(n, this.formationHalf)) {
      if (Math.abs(this.leaderX + o.x - b.x) <= half) hits++;
    }
    return Math.round((hits * this.count) / n);
  }

  private updateBlocks(dt: number): void {
    // Up to ~40 visible pellets a second, spread over the blocks being painted.
    this.pelletBudget = Math.min(3, this.pelletBudget + dt * 40);
    const n = visibleCount(this.count);
    const offsets = formation(n, this.formationHalf);
    for (const b of this.blocks) {
      if (b.slide) {
        b.x = b.x0 + Math.sin(this.t * 1.3 + b.phase) * b.slide;
        const lim = ROAD_HALF - b.w / 2 - 0.3;
        b.x = Math.max(-lim, Math.min(lim, b.x));
      }
      if (b.state !== 'live' || !b.resolved) continue;
      const ahead = b.d - this.d;
      if (ahead <= 0) {
        this.contact(b);
        continue;
      }
      if (ahead > FIRE_RANGE) continue;
      const aligned = this.alignedCount(b);
      if (aligned <= 0) continue;
      const before = Math.ceil(b.hp);
      b.hp = Math.max(0, b.hp - aligned * FIRE_RATE * dt);
      if (Math.ceil(b.hp) !== before) this.events.push({ type: 'hit', blockId: b.id });
      while (this.pelletBudget >= 1) {
        this.pelletBudget -= 1;
        // A random Dab from the column fires the pellet the kid sees.
        let dab = Math.floor(this.fxRng.next() * n);
        for (let tries = 0; tries < 6; tries++) {
          const o = offsets[dab]!;
          if (Math.abs(this.leaderX + o.x - b.x) <= b.w / 2) break;
          dab = Math.floor(this.fxRng.next() * n);
        }
        this.events.push({ type: 'pellet', blockId: b.id, dab });
      }
      if (b.hp <= 0) {
        b.state = 'burst';
        if (b.kind === 'pot') this.count = Math.min(MAX_COUNT, this.count + b.gain);
        this.events.push({ type: 'burst', blockId: b.id, x: b.x, d: b.d, kind: b.kind, gain: b.gain });
      }
    }
  }

  private contact(b: Block): void {
    if (b.kind === 'pot') {
      b.state = 'passed';
      return;
    }
    const aligned = this.alignedCount(b);
    const remaining = Math.ceil(b.hp);
    if (aligned <= 0 || remaining <= 0) {
      b.state = 'passed';
      return;
    }
    if (this.count <= 1) {
      // The leader always stays: a cartoon bonk, and the block skids aside (§8).
      b.state = 'clipped';
      this.events.push({ type: 'bonk', blockId: b.id });
      return;
    }
    // Those who reach it hop on to finish the job — never more than a third of the squad,
    // so one clipped block is a setback and not the end of the run.
    const lost = Math.min(remaining, aligned, Math.max(1, Math.ceil(this.count * 0.35)), this.count - 1);
    this.count -= lost;
    b.sitters = lost;
    b.hp = 0;
    b.state = 'clipped';
    this.events.push({ type: 'contact', blockId: b.id, lost });
  }

  private updateGates(): void {
    for (const g of this.gates) {
      if (g.crossed >= 2) continue;
      if (!g.rose && this.d >= g.riseD) {
        g.rose = true;
        g.riseT = this.t;
        g.choice = generateChoice(
          { count: this.count, dials: this.skill.dials, shape: g.shape, fresh: this.skill.fresh },
          makeRng(mixSeed(this.gateRng.int(0, 0x7fffffff), g.index)),
        );
        if (g.choice.usedFresh) this.skill.fresh = null;
        g.zone = Run.zoneOf(g.shape, this.leaderX);
        g.zoneSince = this.t;
        this.events.push({ type: 'rise', gateId: g.id });
      }
      if (!g.rose || !g.choice) continue;
      if (g.crossed === 0) {
        const z = Run.zoneOf(g.shape, this.leaderX);
        if (z !== g.zone) {
          g.zone = z;
          g.zoneSince = this.t;
          g.zoneChanged = true;
        }
        if (this.d >= g.d) this.crossFirst(g);
      } else if (g.crossed === 1 && this.d >= g.d2) {
        this.crossSecond(g);
      }
    }
  }

  private crossFirst(g: Gate): void {
    const choice = g.choice!;
    const option = g.zone;
    g.chosen = option;
    const ops = choice.options[option]!;
    const before = this.count;
    const after = apply(before, ops[0]!) ?? before;
    this.count = after;
    this.events.push({ type: 'cross', gateId: g.id, option, before, after, row: 0 });
    if (g.shape === 'fork') {
      g.crossed = 1;
      this.forkSide = option;
      return;
    }
    this.decide(g, before);
  }

  private crossSecond(g: Gate): void {
    const ops = g.choice!.options[g.chosen]!;
    const before = this.count;
    const after = apply(before, ops[1]!) ?? before;
    this.count = after;
    this.forkSide = null;
    this.events.push({ type: 'cross', gateId: g.id, option: g.chosen, before, after, row: 1 });
    this.decide(g, g.choice!.count);
  }

  private decide(g: Gate, before: number): void {
    const choice = g.choice!;
    g.crossed = 2;
    const chosenResult = applyAll(before, choice.options[g.chosen]!) ?? this.count;
    const bestResult = choice.results[choice.best]!;
    const better = g.chosen === choice.best;
    recordPick(this.par, chosenResult, bestResult);
    const settled = this.t - g.zoneSince;
    const change = recordDecision(
      this.skill,
      { better, spare: settled >= 0.8, late: g.zoneChanged && settled < 0.5 },
      this.level.id <= 2,
    );
    if (change) this.events.push({ type: 'dial', change });
    this.events.push({
      type: 'card',
      gateId: g.id,
      before,
      chosen: choice.options[g.chosen]!,
      chosenResult,
      best: choice.options[choice.best]!,
      bestResult,
      better,
    });

    // Lay out what comes after this gate, sized for the count the squad now has.
    const after = g.d2 + 4;
    const next = g.index + 1;
    if (next < this.level.gates) {
      this.resolveStretch(next);
      const end = this.blocks.filter((b) => b.stretch === next).reduce((m, b) => Math.max(m, b.d), after) + 8;
      this.placeGate(next, end);
      if (next + 1 < this.level.gates) this.placeStretch(this.gates[next]!.d2 + STRETCH_LEAD);
    } else {
      this.finaleD = after + FINALE_GAP;
    }
  }

  private finish(): void {
    const final = this.count;
    this.result = {
      final,
      par: parOf(this.par, final),
      fill: fillOf(this.par),
      stars: starsOf(this.par),
      decisions: this.par.decisions,
      better: this.par.better,
    };
  }

  /** Par so far: the squad better picks would have made. */
  get parNow(): number {
    return parOf(this.par, this.count);
  }

  drain(): RunEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }
}

/** Share of a squad lined up behind a block of width w when centred on it. */
export function alignedFraction(count: number, halfWidth: number, w: number): number {
  const n = visibleCount(count);
  let hits = 0;
  for (const o of formation(n, halfWidth)) if (Math.abs(o.x) <= w / 2 + DAB_RADIUS * 0.5) hits++;
  return hits / n;
}
