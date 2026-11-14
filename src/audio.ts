// Web Audio only (design §9): a marimba-and-pluck loop, pellet ticks under a voice cap,
// a rising chord per block, the banner whoosh, count-roll blips, a two-note chime for the
// better pick, an arpeggio while the picture fills. Nothing descends to mean "wrong".
// The context starts on the first user gesture; mute is a master gain.

import type { RegionId } from './data/levels.js';

const ROOTS: Record<RegionId, number> = { meadow: 60, seaside: 62, hills: 65, snow: 57, sky: 64 };
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16];
// Two bars of eighths: scale degrees, -1 = rest.
const MELODY = [0, 2, 4, 2, 5, -1, 4, 2, 3, 4, 5, 7, 6, -1, 4, -1];
const BASS = [0, -1, 0, -1, 3, -1, 3, -1, 4, -1, 4, -1, 3, -1, 2, -1];

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

export class Audio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private noise: AudioBuffer | null = null;
  private muted = false;
  private region: RegionId = 'meadow';
  private step = 0;
  private nextTime = 0;
  private timer: number | null = null;
  private playing = false;
  private tickWindow: number[] = [];
  /** Visual twin for every sound (§D): the UI flashes the mute button when muted. */
  onSound: ((kind: string) => void) | null = null;

  /** Call from a user gesture. Safe to call repeatedly. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
      return;
    }
    const Ctor = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) as
      | typeof AudioContext
      | undefined;
    if (!Ctor) return;
    try {
      this.ctx = new Ctor();
    } catch {
      return;
    }
    const ctx = this.ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(comp);
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 5000;
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.32;
    this.musicBus.connect(this.filter);
    this.filter.connect(this.master);
    const len = ctx.sampleRate * 0.6;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    if (this.playing) this.startLoop();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.03);
  }

  setRegion(r: RegionId): void {
    this.region = r;
  }

  /** Start or stop the music loop. */
  music(on: boolean): void {
    this.playing = on;
    if (on) this.startLoop();
    else this.stopLoop();
  }

  /** The approach is a breath: music filtered down while a pair is read (§7). */
  breathe(on: boolean): void {
    if (!this.filter || !this.ctx) return;
    this.filter.frequency.setTargetAtTime(on ? 700 : 5000, this.ctx.currentTime, 0.25);
  }

  private startLoop(): void {
    if (!this.ctx || this.timer !== null) return;
    this.nextTime = this.ctx.currentTime + 0.05;
    this.timer = window.setInterval(() => this.schedule(), 40);
  }

  private stopLoop(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    const eighth = 60 / 104 / 2;
    while (this.nextTime < ctx.currentTime + 0.15) {
      const i = this.step % MELODY.length;
      const root = ROOTS[this.region];
      const m = MELODY[i]!;
      if (m >= 0) this.marimba(midi(root + 12 + PENTA[m % PENTA.length]!), this.nextTime, 0.22, this.musicBus);
      const b = BASS[i]!;
      if (b >= 0) this.pluck(midi(root - 12 + PENTA[b]!), this.nextTime, 0.3, this.musicBus);
      this.nextTime += eighth;
      this.step++;
    }
  }

  private marimba(freq: number, t: number, vol: number, out: AudioNode): void {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    g.connect(out);
    for (const [mult, amp] of [
      [1, 1],
      [4, 0.25],
    ] as const) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq * mult;
      const og = ctx.createGain();
      og.gain.value = amp;
      o.connect(og).connect(g);
      o.start(t);
      o.stop(t + 0.5);
    }
  }

  private pluck(freq: number, t: number, vol: number, out: AudioNode): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.3);
  }

  private tone(freq: number, dur: number, vol: number, type: OscillatorType = 'sine', delay = 0, glideTo?: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noiseBurst(dur: number, vol: number, from: number, to: number, q = 1.2): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + dur);
  }

  /** Pellet tick, capped at a few voices so a big squad is a patter, not a roar. */
  pellet(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tickWindow = this.tickWindow.filter((t) => now - t < 0.1);
    if (this.tickWindow.length >= 4) return;
    this.tickWindow.push(now);
    this.noiseBurst(0.04, 0.12, 3000 + Math.random() * 2000, 2500, 3);
  }

  /** A block bursts: a rising chord, pitched by how far along the level is. */
  burst(step: number): void {
    const root = ROOTS[this.region] + 12 + (step % 5) * 2;
    [0, 4, 7, 12].forEach((s, i) => this.tone(midi(root + s), 0.35, 0.16, 'triangle', i * 0.045));
    this.onSound?.('burst');
  }

  whoosh(): void {
    this.noiseBurst(0.45, 0.35, 600, 4000, 0.8);
    this.onSound?.('whoosh');
  }

  /** Two notes up: the better pick (§6c). A worse pick just sounds like a banner. */
  chime(): void {
    this.tone(midi(79), 0.35, 0.18, 'sine');
    this.tone(midi(84), 0.5, 0.18, 'sine', 0.12);
    this.onSound?.('chime');
  }

  blip(i: number): void {
    this.tone(midi(84 + (i % 5)), 0.06, 0.06, 'square');
  }

  /** A clipped block: a soft paper thump. */
  thump(): void {
    this.tone(160, 0.16, 0.25, 'sine');
    this.onSound?.('thump');
  }

  /** Squad of one meets a block: a cartoon boing — upward, never a "wrong" sound. */
  bonk(): void {
    this.tone(220, 0.35, 0.22, 'sine', 0, 660);
    this.onSound?.('bonk');
  }

  pot(): void {
    [0, 3, 7, 10].forEach((s, i) => this.tone(midi(72 + s), 0.18, 0.12, 'sine', i * 0.06, midi(74 + s)));
    this.onSound?.('pot');
  }

  /** The picture fills: an arpeggio climbing with it. */
  fill(step: number): void {
    const root = ROOTS[this.region] + 12;
    this.tone(midi(root + PENTA[step % PENTA.length]! + 12 * Math.floor(step / PENTA.length)), 0.25, 0.1, 'triangle');
  }

  ui(): void {
    this.tone(midi(88), 0.07, 0.08, 'sine');
  }
}
