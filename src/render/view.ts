// Binds a Run to the picture on screen: reads the sim's state and events every frame and
// moves the pooled meshes. The sim never knows this file exists.

import { Vector3 } from 'three';
import { pictureById } from '../data/pictures.js';
import { formation, visibleCount } from '../sim/formation.js';
import type { OpSigns } from '../sim/ops.js';
import { FINALE_SECONDS, ROAD_HALF, Run, type Block, type Gate, type RunEvent } from '../sim/run.js';
import { Squad } from './squad.js';
import { BannerView, BlockView, Divider, Particles, PictureView } from './things.js';
import { World } from './world.js';

export interface FrameInfo {
  /** Where the count label goes, in CSS pixels. */
  labelX: number;
  labelY: number;
}

export class View {
  readonly world: World;
  readonly squad: Squad;
  private readonly particles: Particles;
  private readonly blockViews: BlockView[] = [];
  private readonly bannerViews: BannerView[] = [];
  private readonly divider: Divider;
  private readonly picture: PictureView;
  private run: Run | null = null;
  private shownCount = 0;
  private leaveQueue: { x: number; y: number; z: number }[] = [];
  private leaveMode: 'roadside' | 'block' = 'roadside';
  private leaveBlock: Block | null = null;
  private finaleK = 0;
  private bursts = 0;
  calm = false;
  signs: OpSigns = { mul: '×', div: '÷' };
  /** Sound hooks, set by the game. */
  onEvent: ((e: RunEvent) => void) | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.world = new World(canvas);
    const scene = this.world.scene;
    this.squad = new Squad(scene);
    this.particles = new Particles(scene);
    for (let i = 0; i < 10; i++) this.blockViews.push(new BlockView(scene));
    for (let i = 0; i < 8; i++) this.bannerViews.push(new BannerView(scene));
    this.divider = new Divider(scene);
    this.picture = new PictureView(scene);
  }

  start(run: Run): void {
    this.run = run;
    this.world.reset();
    this.world.setRegion(run.level.region);
    this.squad.reset(run.count, run.leaderX, run.d);
    this.shownCount = run.count;
    this.particles.clear();
    for (const b of this.blockViews) b.hide();
    for (const b of this.bannerViews) b.hide();
    this.divider.hide();
    this.picture.hide();
    this.finaleK = 0;
    this.bursts = 0;
    this.world.camera.position.set(0, 9, -run.d + 12);
  }

  /** Paint pellets and the like are cosmetic; the sim already counted every hit. */
  private handle(e: RunEvent): void {
    const run = this.run!;
    switch (e.type) {
      case 'pellet': {
        const b = run.blocks.find((x) => x.id === e.blockId);
        if (!b) break;
        const from = this.squad.dabPos(e.dab);
        this.particles.pellet(from, { x: b.x + (Math.random() - 0.5) * b.w * 0.7, y: 0.4 + Math.random() * 1.0, z: -b.d + 0.8 }, this.paintFor(b));
        break;
      }
      case 'burst': {
        const b = run.blocks.find((x) => x.id === e.blockId);
        this.bursts++;
        const paints = this.world.palette.paints;
        if (!this.calm) this.particles.burst(e.x, 1, -e.d, paints, 26);
        this.world.addSplat(e.x, e.d, 7.5, b ? this.paintFor(b) : paints[0]!);
        const view = this.blockViews.find((v) => v.blockId === e.blockId);
        if (view) view.burstT = 0;
        break;
      }
      case 'contact': {
        const b = run.blocks.find((x) => x.id === e.blockId) ?? null;
        this.leaveMode = 'block';
        this.leaveBlock = b;
        const view = this.blockViews.find((v) => v.blockId === e.blockId);
        if (view && b) view.skidDir = b.x >= run.leaderX ? 1 : -1;
        break;
      }
      case 'bonk': {
        const b = run.blocks.find((x) => x.id === e.blockId);
        if (b && !this.calm) this.particles.burst(run.leaderX, 1.4, -run.d, ['#ffd23f', '#ffffff'], 10);
        const view = this.blockViews.find((v) => v.blockId === e.blockId);
        if (view && b) view.skidDir = b.x >= run.leaderX ? 1 : -1;
        break;
      }
      case 'cross': {
        this.leaveMode = 'roadside';
        for (const v of this.bannerViews) {
          if (v.gateId !== e.gateId || v.row !== e.row) continue;
          v.fall = 0;
          v.torn = v.option === e.option;
          if (v.torn && !this.calm) {
            this.particles.burst(v.group.position.x, 3, v.group.position.z, ['#fbf8f1', '#f3e6c4', this.world.palette.accent], 30);
          }
        }
        if (!this.calm) this.world.bump(1);
        break;
      }
      default:
        break;
    }
    this.onEvent?.(e);
  }

  private paintFor(b: Block): string {
    const p = this.world.palette.paints;
    return p[b.id % p.length]!;
  }

  frame(dt: number, events: RunEvent[]): FrameInfo {
    const run = this.run!;
    for (const e of events) this.handle(e);
    this.squad.calm = this.calm;

    // Squad size: pop new Dabs, send leavers to the rail or onto the block they finished.
    if (run.count !== this.shownCount) {
      const b = this.leaveBlock;
      this.squad.resize(run.count, (i) => {
        if (this.leaveMode === 'block' && b) {
          return { x: b.x + ((i % 5) - 2) * 0.4 * Math.min(1, b.w / 2), y: 1.5 + Math.floor(i / 5) * 0.5, z: -b.d + ((i % 3) - 1) * 0.35 };
        }
        const side = i % 2 ? 1 : -1;
        return { x: side * (ROAD_HALF + 0.9 + (i % 4) * 0.45), y: 0, z: -run.d + 3 + Math.floor(i / 2) * 0.5 };
      });
      this.shownCount = run.count;
      this.leaveMode = 'roadside';
    }

    this.updateBlocks(dt);
    this.updateGates(dt);
    this.world.setBridges(run.bridges.filter((br) => br.d1 > run.d - 30).slice(0, 3));

    // The finale: the picture rises at the end of the road and fills with the squad's share.
    if (Number.isFinite(run.finaleD) && run.finaleD - run.d < 140) {
      if (!this.picture.group.visible) this.picture.show(pictureById(run.level.picture), -(run.finaleD + 4));
      if (run.phase === 'finale' || run.phase === 'done') {
        const t = run.t - run.finaleT;
        this.finaleK = Math.min(1, this.finaleK + dt / 1.2);
        const share = (run.result?.fill ?? 0) * Math.max(0, Math.min(1, (t - 0.8) / (FINALE_SECONDS - 1.6)));
        this.picture.draw(share);
      }
    }

    const mode = run.phase === 'intro' ? 'intro' : run.phase === 'run' ? 'run' : 'finale';
    this.squad.update(dt, run.leaderX, run.d, run.formationHalf, mode, -(run.finaleD + 4));
    this.particles.update(dt);
    const lift = run.inApproach ? 1.2 : 0;
    const offs = formation(visibleCount(run.count), run.formationHalf);
    let len = 0;
    for (const o of offs) len = Math.max(len, o.back);
    this.world.updateCamera(run.leaderX, run.d, lift, len, this.finaleK > 0 ? { d: run.finaleD + 4, k: smooth(this.finaleK) } : null, dt);

    // Count label: above the middle of the squad.
    const lead = this.squad.dabPos(0);
    const p = new Vector3(lead.x, 2.4, lead.z + 1.2).project(this.world.camera);
    return {
      labelX: ((p.x + 1) / 2) * this.world.width,
      labelY: ((1 - p.y) / 2) * this.world.height,
    };
  }

  private updateBlocks(dt: number): void {
    const run = this.run!;
    const near = run.blocks.filter((b) => b.d - run.d < 125 && b.d - run.d > -14);
    for (const v of this.blockViews) {
      if (v.blockId >= 0 && !near.some((b) => b.id === v.blockId)) v.hide();
    }
    for (const b of near) {
      let v = this.blockViews.find((x) => x.blockId === b.id);
      if (!v) {
        if (b.state === 'burst') continue;
        v = this.blockViews.find((x) => x.blockId < 0);
        if (!v) continue;
        v.show(b.id, b.kind, b.w, this.paintFor(b));
      }
      const painted = b.max > 0 ? 1 - b.hp / b.max : 0;
      v.redraw(b.resolved && b.state !== 'clipped' ? Math.ceil(b.hp) : b.state === 'clipped' ? null : null, b.state === 'clipped' ? 1 : painted);
      let x = b.x;
      if (b.state === 'clipped') {
        v.skid = Math.min(1, v.skid + dt * 2.5);
        x += v.skidDir * smooth(v.skid) * 2.2;
        v.group.rotation.y = v.skidDir * smooth(v.skid) * 0.5;
      }
      v.group.position.set(x, 0, -b.d);
      if (v.burstT >= 0) {
        v.burstT += dt * 3.2;
        const s = v.burstT < 0.3 ? 1 + v.burstT : Math.max(0, 1.3 - (v.burstT - 0.3) * 2);
        v.group.scale.setScalar(s);
        if (v.burstT > 1) v.hide();
      }
    }
  }

  private bannerLayout(g: Gate): { x: number; width: number }[] {
    if (g.shape === 'triple') return [-4, 0, 4].map((x) => ({ x, width: 3.7 }));
    return [-3, 3].map((x) => ({ x, width: 5.4 }));
  }

  private updateGates(dt: number): void {
    const run = this.run!;
    let fork: Gate | null = null;
    for (const g of run.gates) {
      if (!g.rose || !g.choice) continue;
      if (g.shape === 'fork' && g.crossed < 2) fork = g;
      const rows = g.shape === 'fork' ? 2 : 1;
      const layout = this.bannerLayout(g);
      for (let row = 0; row < rows; row++) {
        for (let opt = 0; opt < g.choice.options.length; opt++) {
          let v = this.bannerViews.find((b) => b.gateId === g.id && b.option === opt && b.row === row);
          if (!v) {
            if (run.d - (row ? g.d2 : g.d) > 6) continue;
            v = this.bannerViews.find((b) => b.gateId < 0);
            if (!v) continue;
            const ops = g.shape === 'fork' ? [g.choice.options[opt]![row]!] : g.choice.options[opt]!;
            const l = layout[opt]!;
            v.show(g.id, opt, row, ops, this.signs, this.world.palette.accent, l.x, -(row ? g.d2 : g.d), g.shape === 'fork' ? 5 : l.width);
          }
          const leaderZone = Run.zoneOf(g.shape, run.leaderX);
          const glow = row === 0 ? g.crossed === 0 && leaderZone === opt : g.crossed === 1 && g.chosen === opt;
          v.update(dt, glow, this.calm);
          if (run.d - (row ? g.d2 : g.d) > 14) v.hide();
        }
      }
    }
    if (fork) {
      this.divider.show(fork.d - 1, fork.d2 + 3);
      this.world.setFork(fork.d - 1, fork.d2 + 3);
    } else {
      this.divider.hide();
      this.world.setFork(0, 0);
    }
  }

  get burstCount(): number {
    return this.bursts;
  }

  resize(w: number, h: number): void {
    this.world.resize(w, h);
  }

  render(): void {
    this.world.render();
  }
}

function smooth(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}
