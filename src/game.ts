// The game: screens, input, the fixed 60 Hz loop, saving. A first visit goes straight into
// level 1 with no menu; later visits open on the map, Enter to play (design §3).

import { Audio } from './audio.js';
import { LEVELS, levelById } from './data/levels.js';
import { opSigns, t } from './i18n/index.js';
import { View } from './render/view.js';
import { SaveSlot, recordLevel, unlockedUpTo, type Settings } from './save.js';
import { steerToward, targetX, type Policy } from './sim/autopilot.js';
import { resumeSession } from './sim/dials.js';
import { Run, type RunEvent } from './sim/run.js';
import { Ui, safeFocus } from './ui/ui.js';

type Screen = 'map' | 'play' | 'pause' | 'results' | 'settings';

const STEP = 1 / 60;

export class Game {
  readonly save = new SaveSlot();
  readonly audio = new Audio();
  readonly view: View;
  readonly ui: Ui;
  screen: Screen = 'map';
  run: Run | null = null;
  levelId = 1;
  private attempts = new Map<number, number>();
  private keys = { left: false, right: false };
  private pointer: { id: number; x: number } | null = null;
  private acc = 0;
  private last = 0;
  private settingsBack: Screen = 'map';
  private frameTimes: number[] = [];
  private slowSince = 0;
  private resultShown = false;
  private fillStep = 0;
  private reduceQuery: MediaQueryList | null = null;
  /** For the headless harness: drive the autopilot through real key events. */
  autopilot: Policy | null = null;
  fps = 60;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.view = new View(canvas);
    this.view.signs = opSigns();
    this.ui = new Ui({
      pause: () => this.pause(),
      resume: () => this.resume(),
      restart: () => this.startLevel(this.levelId),
      toMap: () => this.showMap(),
      play: (id) => this.startLevel(id),
      next: () => this.next(),
      toggleMute: () => this.toggleMute(),
      openSettings: () => this.openSettings(),
      closeSettings: () => this.closeSettings(),
      setRelaxed: (on) => this.updateSettings({ relaxed: on }),
      setMotion: (m) => this.updateSettings({ motion: m }),
    });
    this.view.onEvent = (e) => this.sound(e);
    try {
      this.reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reduceQuery.addEventListener?.('change', () => this.applyMotion());
    } catch {
      this.reduceQuery = null;
    }
    this.applyMotion();
    this.audio.setMuted(this.save.data.settings.muted);
    this.ui.setMuted(this.save.data.settings.muted);
    // A returning kid resumes one notch down (§6d).
    if (this.save.data.visited) resumeSession(this.save.data.skill);
    this.bindInput();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.screen === 'play') this.pause();
    });
  }

  boot(): void {
    if (this.save.data.visited) this.showMap();
    else this.startLevel(1);
    requestAnimationFrame((t) => this.loop(t));
  }

  get calm(): boolean {
    const m = this.save.data.settings.motion;
    if (m === 'reduced') return true;
    if (m === 'full') return false;
    return Boolean(this.reduceQuery?.matches);
  }

  private applyMotion(): void {
    this.view.calm = this.calm;
    document.documentElement.classList.toggle('calm', this.calm);
  }

  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.view.resize(w, h);
  }

  // ---- screens -------------------------------------------------------------------------

  startLevel(id: number): void {
    this.clearInput();
    this.levelId = id;
    const attempt = this.attempts.get(id) ?? 0;
    this.attempts.set(id, attempt + 1);
    const row = levelById(id);
    this.run = new Run({ level: row, skill: this.save.data.skill, relaxed: this.save.data.settings.relaxed, attempt });
    this.view.start(this.run);
    this.audio.setRegion(row.region);
    this.ui.closeOverlay();
    this.ui.showHud(true);
    this.ui.setLevel(row);
    this.ui.showHint(true);
    this.ui.hideCard();
    this.ui.shownCount = -1;
    this.screen = 'play';
    this.resultShown = false;
    this.fillStep = 0;
  }

  private next(): void {
    const id = Math.min(LEVELS.length, this.levelId + 1);
    if (this.levelId >= LEVELS.length) this.showMap();
    else this.startLevel(id);
  }

  showMap(): void {
    this.clearInput();
    this.screen = 'map';
    this.audio.music(false);
    this.ui.showHud(false);
    const unlocked = unlockedUpTo(this.save.data);
    const focus = this.save.data.levels[String(this.levelId)] && this.levelId < unlocked ? unlocked : Math.min(this.levelId, unlocked);
    this.ui.showMap(this.save.data, unlocked, this.save.data.visited ? Math.max(1, focus) : 1);
  }

  pause(): void {
    if (this.screen !== 'play') return;
    this.clearInput();
    this.screen = 'pause';
    this.audio.music(false);
    this.ui.showPause();
  }

  resume(): void {
    if (this.screen !== 'pause') return;
    this.ui.closeOverlay();
    this.screen = 'play';
    this.last = performance.now();
    if (this.run && this.run.phase !== 'intro') this.audio.music(true);
  }

  private openSettings(): void {
    this.settingsBack = this.screen === 'settings' ? this.settingsBack : this.screen;
    this.screen = 'settings';
    this.ui.showSettings(this.save.data.settings, this.save.data.skill, () => this.closeSettings());
  }

  private closeSettings(): void {
    const back = this.settingsBack;
    if (back === 'pause') {
      this.screen = 'play';
      this.pause();
    } else {
      this.showMap();
    }
  }

  private updateSettings(patch: Partial<Settings>): void {
    Object.assign(this.save.data.settings, patch);
    this.save.write();
    this.applyMotion();
    this.refreshSettings();
  }

  private refreshSettings(): void {
    if (this.screen !== 'settings') return;
    const label = document.activeElement?.getAttribute('aria-label');
    this.ui.showSettings(this.save.data.settings, this.save.data.skill, () => this.closeSettings());
    if (label) safeFocus(document.querySelector<HTMLElement>(`#settings button[aria-label="${CSS.escape(label)}"]`));
  }

  toggleMute(): void {
    const m = !this.save.data.settings.muted;
    this.save.data.settings.muted = m;
    this.save.write();
    this.audio.setMuted(m);
    this.ui.setMuted(m);
    this.refreshSettings();
  }

  // ---- input ---------------------------------------------------------------------------

  private clearInput(): void {
    this.keys.left = this.keys.right = false;
    if (this.pointer) {
      try {
        this.canvas.releasePointerCapture(this.pointer.id);
      } catch {
        // The browser may already have cancelled this pointer.
      }
      this.pointer = null;
    }
  }

  private firstInput(): void {
    this.audio.unlock();
    const run = this.run;
    if (this.screen === 'play' && run && run.phase === 'intro') {
      run.begin();
      this.ui.showHint(false);
      this.audio.music(true);
      if (!this.save.data.visited) {
        this.save.data.visited = true;
        this.save.write();
      }
    }
  }

  private bindInput(): void {
    window.addEventListener('keydown', (e) => {
      this.audio.unlock();
      const k = e.key;
      if (this.screen === 'play') {
        if (k === 'ArrowLeft' || k === 'a' || k === 'A') {
          this.keys.left = true;
          this.firstInput();
          e.preventDefault();
        } else if (k === 'ArrowRight' || k === 'd' || k === 'D') {
          this.keys.right = true;
          this.firstInput();
          e.preventDefault();
        } else if (k === 'Escape' || k === 'p' || k === 'P') {
          this.pause();
          e.preventDefault();
        } else if (k === 'm' || k === 'M') {
          this.toggleMute();
        } else if (k === 'r' || k === 'R') {
          this.startLevel(this.levelId);
        } else if (k === ' ' || k === 'Enter' || k === 'ArrowUp' || k === 'ArrowDown') {
          // Any key starts the run; space must not "click" the focused pause button.
          if (this.run?.phase === 'intro') {
            this.firstInput();
            e.preventDefault();
          }
        }
        return;
      }
      if (k === 'm' || k === 'M') {
        this.toggleMute();
        return;
      }
      if (k === 'Escape') {
        if (this.screen === 'pause') this.resume();
        else if (this.screen === 'settings') this.closeSettings();
        else if (this.screen === 'results') this.showMap();
        e.preventDefault();
        return;
      }
      if (this.screen === 'pause' && (k === 'p' || k === 'P')) {
        this.resume();
        return;
      }
      if (this.screen === 'results' && (k === 'r' || k === 'R')) {
        this.startLevel(this.levelId);
        return;
      }
      if (this.ui.keyDefault(e) || this.ui.navigate(e)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      const k = e.key;
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') this.keys.left = false;
      if (k === 'ArrowRight' || k === 'd' || k === 'D') this.keys.right = false;
    });
    window.addEventListener('blur', () => {
      this.clearInput();
    });
    // Drag anywhere: the squad follows the finger's RELATIVE motion, so a thumb never
    // covers it (§10).
    this.canvas.addEventListener('pointerdown', (e) => {
      this.audio.unlock();
      if (this.screen !== 'play') return;
      this.pointer = { id: e.pointerId, x: e.clientX };
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic pointers cannot always be captured */
      }
      this.firstInput();
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (this.screen !== 'play' || !this.pointer || e.pointerId !== this.pointer.id || !this.run) return;
      const dx = e.clientX - this.pointer.x;
      this.pointer.x = e.clientX;
      // A full-width swipe crosses the road and a bit more.
      this.run.drag((dx / Math.max(320, window.innerWidth)) * 15);
    });
    const end = (e: PointerEvent) => {
      if (this.pointer && e.pointerId === this.pointer.id) this.pointer = null;
    };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
    window.addEventListener('pointerdown', () => this.audio.unlock(), { capture: true });
  }

  // ---- loop ----------------------------------------------------------------------------

  private loop(now: number): void {
    requestAnimationFrame((t) => this.loop(t));
    const dt = Math.min(0.1, this.last ? (now - this.last) / 1000 : STEP);
    this.last = now;
    this.monitor(dt, now);
    if (this.screen === 'map') return;
    const run = this.run;
    if (!run) return;
    if (this.screen === 'play') {
      if (this.autopilot) {
        // Harness only: synthesize what the arrow keys would do; real key events still flow.
        const dir = steerToward(run, targetX(run, this.autopilot));
        this.keys.left = dir < 0;
        this.keys.right = dir > 0;
      }
      run.steerAxis = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
      this.acc += dt;
      let steps = 0;
      while (this.acc >= STEP && steps < 8) {
        run.step(STEP);
        this.acc -= STEP;
        steps++;
      }
      if (steps === 8) this.acc = 0;
    }
    const events = this.screen === 'play' ? run.drain() : [];
    const info = this.view.frame(this.screen === 'play' ? dt : 0, events);
    this.ui.setCount(run.count, info.labelX, info.labelY, run.inApproach);
    this.ui.count.classList.toggle('hidden', this.screen !== 'play' || run.phase === 'finale' || run.phase === 'done');
    this.audio.breathe(run.inApproach);
    if (run.phase === 'finale' && this.screen === 'play') {
      const t = run.t - run.finaleT;
      const step = Math.floor(t * 6);
      if (t > 0.8 && step > this.fillStep && t < 3.6) {
        this.fillStep = step;
        this.audio.fill(step);
      }
    }
    if (run.phase === 'done' && !this.resultShown && this.screen === 'play') this.finishLevel();
    this.view.render();
  }

  private finishLevel(): void {
    const run = this.run!;
    const r = run.result!;
    this.resultShown = true;
    recordLevel(this.save.data, this.levelId, r.stars, r.fill, r.final);
    this.save.data.visited = true;
    this.save.write();
    this.screen = 'results';
    this.audio.music(false);
    this.ui.hideCard();
    const rec = this.save.data.levels[String(this.levelId)]!;
    this.ui.showResults({ final: r.final, par: r.par, stars: r.stars, biggest: rec.squad, last: this.levelId >= LEVELS.length });
  }

  /** Step render scale 1.0 → 0.85 → 0.7 when frames run long (§12). */
  private monitor(dt: number, now: number): void {
    this.frameTimes.push(dt);
    if (this.frameTimes.length > 90) this.frameTimes.shift();
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.fps = 1 / Math.max(1e-3, avg);
    if (this.screen !== 'play' || this.frameTimes.length < 90) return;
    if (avg > 1 / 45) {
      if (!this.slowSince) this.slowSince = now;
      if (now - this.slowSince > 2000 && this.view.world.renderScale > 0.7) {
        this.view.world.renderScale = this.view.world.renderScale > 0.9 ? 0.85 : 0.7;
        this.view.world.applyPixelRatio();
        this.resize();
        this.slowSince = 0;
        this.frameTimes.length = 0;
      }
    } else {
      this.slowSince = 0;
    }
  }

  private sound(e: RunEvent): void {
    const a = this.audio;
    const run = this.run!;
    switch (e.type) {
      case 'pellet':
        a.pellet();
        break;
      case 'burst':
        if (e.kind === 'pot') a.pot();
        else a.burst(this.view.burstCount);
        break;
      case 'contact':
        a.thump();
        break;
      case 'bonk':
        a.bonk();
        break;
      case 'rise':
        a.ui();
        break;
      case 'cross':
        a.whoosh();
        for (let i = 0; i < 4; i++) setTimeout(() => a.blip(i), 120 + i * 70);
        break;
      case 'card': {
        const g = run.gates.find((x) => x.id === e.gateId);
        if (!g?.choice) break;
        if (e.better) a.chime();
        this.ui.showCard(g.choice.count, g.choice.options, g.choice.results, g.chosen, g.choice.best);
        this.save.write();
        break;
      }
      default:
        break;
    }
  }

  /** A read-only summary for the headless harness. */
  debug(): Record<string, unknown> {
    const run = this.run;
    const g = run?.activeGate;
    return {
      screen: this.screen,
      overlay: this.ui.open,
      level: this.levelId,
      phase: run?.phase ?? null,
      count: run?.count ?? null,
      leaderX: run?.leaderX ?? null,
      d: run?.d ?? null,
      fps: Math.round(this.fps),
      renderScale: this.view.world.renderScale,
      muted: this.save.data.settings.muted,
      gate: g?.choice
        ? { shape: g.shape, results: g.choice.results, best: g.choice.best, crossed: g.crossed, zone: Run.zoneOf(g.shape, run!.leaderX) }
        : null,
      target: run ? targetX(run, 'best') : null,
      result: run?.result ?? null,
      dials: this.save.data.skill.dials,
      lang: document.documentElement.lang,
      title: t('map.play'),
    };
  }
}
