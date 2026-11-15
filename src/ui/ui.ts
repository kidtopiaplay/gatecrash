// The DOM layer: HUD, the count over the squad, the sum card, and the menus (map, pause,
// results, settings). Every control is a real <button>: touch, mouse and keyboard all work,
// and arrow keys move focus inside whichever menu is open.

import { LEVELS, REGIONS, type LevelRow } from '../data/levels.js';
import { pictureById } from '../data/pictures.js';
import { opSigns, t, type StringKey } from '../i18n/index.js';
import { RANGE_CAP, type Skill } from '../sim/dials.js';
import { sumText, type Op } from '../sim/ops.js';
import { drawPicture, makeCanvas } from '../render/paint.js';
import type { SaveData, Settings } from '../save.js';

type Child = Node | string | null | false;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | boolean | ((e: Event) => void)> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false) el.setAttribute(k, v);
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

function svg(markup: string): SVGElement {
  const wrap = document.createElement('div');
  wrap.innerHTML = markup.trim();
  return wrap.firstElementChild as SVGElement;
}

const ICONS = {
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.5" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1.5" fill="currentColor"/></svg>',
  sound: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
  muted: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  gear: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" fill="#ffd23f" stroke="#4a4f63" stroke-width="1.4" stroke-linejoin="round"/></svg>',
  starEmpty: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" fill="#fbf8f1" stroke="#4a4f63" stroke-width="1.4" stroke-linejoin="round" opacity="0.7"/></svg>',
  hat: '<svg class="hat" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 19L12 3l9 16z" fill="#fff" stroke="#4a4f63" stroke-width="1.8" stroke-linejoin="round"/><path d="M7.5 11l9 0" stroke="#4a4f63" stroke-width="1.2"/></svg>',
  hand: '<svg class="hand" viewBox="0 0 64 64" aria-hidden="true"><path d="M26 30V10a5 5 0 0 1 10 0v16l12 3a6 6 0 0 1 4.6 6.8L50 52a8 8 0 0 1-8 7H30a8 8 0 0 1-6.3-3L13 42a5 5 0 0 1 7-7l6 5z" fill="#fff" stroke="#4a4f63" stroke-width="3" stroke-linejoin="round"/></svg>',
  lock: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
};

function stars(n: number): HTMLElement {
  const wrap = h('span', { class: 'stars', role: 'img', 'aria-label': t('results.stars', { n }) });
  for (let i = 0; i < 3; i++) wrap.append(svg(i < n ? ICONS.star : ICONS.starEmpty));
  return wrap;
}

/**
 * Focus without tripping the frame's permissions policy. Inside the site's sandboxed
 * iframe, focus() with no user activation is refused and logged as a console error, so it
 * is only called when the page is top-level or the user has just acted; otherwise the
 * button becomes the menu's default and the first key press lands on it (see Ui.keyDefault).
 */
export function safeFocus(el: HTMLElement | null | undefined): boolean {
  if (!el) return false;
  const activation = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
  let top = true;
  try {
    top = window.top === window;
  } catch {
    top = false;
  }
  if (top || !activation || activation.isActive) {
    el.focus();
    return true;
  }
  return false;
}

/** Arrow keys move focus among the buttons of the open menu (keyboard-only Chromebooks). */
export function arrowNav(container: HTMLElement, e: KeyboardEvent): boolean {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return false;
  const items = [...container.querySelectorAll<HTMLElement>('button:not([disabled])')].filter((b) => b.offsetParent !== null);
  if (!items.length) return false;
  const i = items.indexOf(document.activeElement as HTMLElement);
  if (i < 0) {
    const def = container.querySelector<HTMLElement>('[data-default]') ?? items[0]!;
    def.focus();
    return true;
  }
  const cur = items[i]!.getBoundingClientRect();
  const forward = e.key === 'ArrowRight' || e.key === 'ArrowDown';
  const vertical = e.key === 'ArrowUp' || e.key === 'ArrowDown';
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const it of items) {
    if (it === items[i]) continue;
    const r = it.getBoundingClientRect();
    const dx = r.left + r.width / 2 - (cur.left + cur.width / 2);
    const dy = r.top + r.height / 2 - (cur.top + cur.height / 2);
    const main = vertical ? dy : dx;
    const cross = vertical ? dx : dy;
    if (forward ? main <= 4 : main >= -4) continue;
    const score = Math.abs(main) + Math.abs(cross) * 2.5;
    if (score < bestScore) {
      bestScore = score;
      best = it;
    }
  }
  if (!best) best = items[(i + (forward ? 1 : -1) + items.length) % items.length]!;
  best.focus();
  best.scrollIntoView?.({ block: 'nearest' });
  return true;
}

export interface UiHandlers {
  pause(): void;
  resume(): void;
  restart(): void;
  toMap(): void;
  play(level: number): void;
  next(): void;
  toggleMute(): void;
  openSettings(): void;
  closeSettings(): void;
  setRelaxed(on: boolean): void;
  setMotion(m: Settings['motion']): void;
}

export class Ui {
  readonly root: HTMLElement;
  private readonly hud: HTMLElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly levelPill: HTMLElement;
  readonly count: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly card: HTMLElement;
  private cardTimer = 0;
  private overlay: HTMLElement | null = null;
  private overlayName: string | null = null;
  shownCount = 0;

  constructor(private readonly handlers: UiHandlers) {
    this.root = h('div', { class: 'layer', id: 'ui' });
    this.muteBtn = h('button', { class: 'btn round corner right', type: 'button', 'aria-label': t('hud.sound'), onclick: () => handlers.toggleMute() });
    this.levelPill = h('div', { class: 'pill glass' });
    this.hud = h(
      'div',
      { id: 'hud', class: 'layer' },
      h('button', { class: 'btn round corner left', type: 'button', 'aria-label': t('hud.pause'), onclick: () => handlers.pause() }, svg(ICONS.pause)),
      this.levelPill,
      this.muteBtn,
    );
    this.count = h('div', { id: 'count', 'aria-live': 'polite' });
    this.hint = h('div', { id: 'hint' }, svg(ICONS.hand), h('div', { class: 'text glass' }, t('hud.start')));
    this.card = h('div', { id: 'card', class: 'glass out', 'aria-live': 'polite' });
    this.root.append(this.hud, this.count, this.hint, this.card);
    document.body.append(this.root);
    this.setMuted(false);
  }

  setMuted(m: boolean): void {
    this.muteBtn.replaceChildren(svg(m ? ICONS.muted : ICONS.sound));
    this.muteBtn.setAttribute('aria-pressed', String(!m));
  }

  showHud(on: boolean): void {
    this.hud.classList.toggle('hidden', !on);
    this.count.classList.toggle('hidden', !on);
    if (!on) {
      this.hint.classList.add('hidden');
      this.card.classList.add('out');
    }
  }

  setLevel(row: LevelRow): void {
    this.levelPill.textContent = t('map.level', { n: row.id });
  }

  showHint(on: boolean): void {
    this.hint.classList.toggle('hidden', !on);
  }

  setCount(n: number, x: number, y: number, big: boolean): void {
    if (n !== this.shownCount) {
      this.shownCount = n;
      this.count.textContent = String(n);
    }
    this.count.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
    this.count.classList.toggle('big', big);
  }

  /**
   * The card after a banner (§6c): two sums, the better one on top. The kid's own pick
   * wears the paper hat; when it was the smaller one, the better sum shimmers softly. On a
   * better pick the second line names the runner-up (§3). No red, no X.
   */
  showCard(before: number, options: Op[][], results: number[], chosen: number, best: number): void {
    const signs = opSigns();
    const top = h('div', { class: `sum${chosen === best ? '' : ' shimmer'}` }, sumText(before, options[best]!, signs));
    let second = chosen;
    if (chosen === best) {
      second = -1;
      results.forEach((r, i) => {
        if (i !== best && (second < 0 || r > results[second]!)) second = i;
      });
    }
    const low = h('div', { class: 'sum small' }, sumText(before, options[second]!, signs));
    if (chosen === best) top.prepend(svg(ICONS.hat));
    else low.prepend(svg(ICONS.hat));
    this.card.replaceChildren(top, low);
    this.card.classList.remove('out');
    window.clearTimeout(this.cardTimer);
    this.cardTimer = window.setTimeout(() => this.card.classList.add('out'), 2300);
  }

  hideCard(): void {
    this.card.classList.add('out');
  }

  // ---- overlays ------------------------------------------------------------------------

  get open(): string | null {
    return this.overlayName;
  }

  closeOverlay(): void {
    this.overlay?.remove();
    this.overlay = null;
    this.overlayName = null;
  }

  private mount(name: string, el: HTMLElement, focus?: HTMLElement | null): void {
    this.closeOverlay();
    this.overlay = el;
    this.overlayName = name;
    document.body.append(el);
    const target = focus ?? el.querySelector<HTMLElement>('button');
    target?.setAttribute('data-default', '');
    safeFocus(target);
  }

  /**
   * Enter or Space with nothing focused (focus was refused in a sandboxed frame): press the
   * menu's default button, so keyboard play never depends on focus() having worked.
   */
  keyDefault(e: KeyboardEvent): boolean {
    if (!this.overlay || (e.key !== 'Enter' && e.key !== ' ')) return false;
    const active = document.activeElement;
    if (active && active !== document.body && this.overlay.contains(active)) return false;
    const def = this.overlay.querySelector<HTMLElement>('[data-default]');
    if (!def) return false;
    def.click();
    return true;
  }

  /** Arrow-key focus movement for the open overlay. */
  navigate(e: KeyboardEvent): boolean {
    return this.overlay ? arrowNav(this.overlay, e) : false;
  }

  showPause(): void {
    const H = this.handlers;
    const resume = h('button', { class: 'btn primary', type: 'button', onclick: () => H.resume() }, t('pause.resume'));
    const el = h(
      'div',
      { class: 'overlay', id: 'pause', role: 'dialog', 'aria-label': t('pause.title') },
      h(
        'div',
        { class: 'panel glass' },
        h('h2', {}, t('pause.title')),
        resume,
        h(
          'div',
          { class: 'row' },
          h('button', { class: 'btn', type: 'button', onclick: () => H.restart() }, t('pause.restart')),
          h('button', { class: 'btn', type: 'button', onclick: () => H.toMap() }, t('pause.map')),
          h('button', { class: 'btn round', type: 'button', 'aria-label': t('map.settings'), onclick: () => H.openSettings() }, svg(ICONS.gear)),
        ),
      ),
    );
    this.mount('pause', el, resume);
  }

  showResults(opts: { final: number; par: number; stars: number; biggest: number; last: boolean }): void {
    const H = this.handlers;
    const next = opts.last
      ? null
      : h('button', { class: 'btn primary', type: 'button', onclick: () => H.next() }, t('results.next'), h('span', { class: 'arrow', 'aria-hidden': 'true' }, '▶'));
    const map = h('button', { class: 'btn', type: 'button', onclick: () => H.toMap() }, t('results.map'));
    const el = h(
      'div',
      { class: 'overlay', id: 'results', role: 'dialog' },
      h(
        'div',
        { class: 'panel glass' },
        opts.last ? h('h2', {}, t('results.end')) : null,
        h('div', { class: 'score' }, `${opts.final} / ${opts.par}`),
        stars(opts.stars),
        h('div', { class: 'record' }, t('results.biggest', { n: opts.biggest })),
        h('div', { class: 'row' }, next, h('button', { class: 'btn', type: 'button', onclick: () => H.restart() }, t('results.again')), map),
      ),
    );
    this.mount('results', el, next ?? map);
  }

  showMap(save: SaveData, unlocked: number, focusLevel: number): void {
    const H = this.handlers;
    const gear = h('button', { class: 'btn round', type: 'button', 'aria-label': t('map.settings'), onclick: () => H.openSettings() }, svg(ICONS.gear));
    const el = h('div', { id: 'map', role: 'main' }, h('header', { class: 'glass' }, h('h1', {}, 'Gatecrash'), gear));
    let focusEl: HTMLElement | null = null;
    for (const region of REGIONS) {
      el.append(h('div', { class: 'region' }, t(`region.${region}` as StringKey)));
      const grid = h('div', { class: 'nodes' });
      for (const row of LEVELS.filter((r) => r.region === region)) {
        const rec = save.levels[String(row.id)];
        const locked = row.id > unlocked;
        const canvas = makeCanvas(160, 120);
        drawPicture(canvas, pictureById(row.picture), rec?.fill ?? 0);
        const label = locked ? `${t('map.level', { n: row.id })} — ${t('map.locked')}` : t('map.level', { n: row.id });
        const node = h(
          'button',
          {
            class: `node${locked ? ' locked' : ''}${row.id === unlocked && !rec ? ' next' : ''}`,
            type: 'button',
            'aria-label': label,
            'aria-disabled': locked ? 'true' : 'false',
            'data-level': String(row.id),
            onclick: () => {
              if (!locked) H.play(row.id);
            },
          },
          canvas,
          h('span', { class: 'meta' }, h('span', {}, String(row.id)), locked ? svg(ICONS.lock) : stars(rec?.stars ?? 0)),
        );
        if (row.id === focusLevel) focusEl = node;
        grid.append(node);
      }
      el.append(grid);
    }
    this.mount('map', el, focusEl);
    (focusEl as HTMLElement | null)?.scrollIntoView?.({ block: 'center' });
  }

  showSettings(settings: Settings, skill: Skill, back: () => void): void {
    const H = this.handlers;
    const toggle = (on: boolean, label: string, onclick: () => void) =>
      h('button', { class: 'btn', type: 'button', 'aria-pressed': String(on), 'aria-label': label, onclick }, on ? t('settings.on') : t('settings.off'));
    const motionLabel = settings.motion === 'auto' ? t('settings.auto') : settings.motion === 'reduced' ? t('settings.on') : t('settings.off');
    const nextMotion: Record<Settings['motion'], Settings['motion']> = { auto: 'reduced', reduced: 'full', full: 'auto' };
    const signs = opSigns();
    const skillText = t('settings.practising', {
      skill: t(`skill.ops${skill.dials.ops}` as StringKey, { mul: signs.mul, div: signs.div }),
      range: t('skill.range', { n: RANGE_CAP[skill.dials.range] ?? 20 }),
    });
    const backBtn = h('button', { class: 'btn primary', type: 'button', onclick: () => back() }, t('common.back'));
    const el = h(
      'div',
      { class: 'overlay', id: 'settings', role: 'dialog', 'aria-label': t('settings.title') },
      h(
        'div',
        { class: 'panel glass' },
        h('h2', {}, t('settings.title')),
        h('div', { class: 'setting' }, h('div', {}, h('div', { class: 'label' }, t('settings.sound'))), toggle(!settings.muted, t('settings.sound'), () => H.toggleMute())),
        h(
          'div',
          { class: 'setting' },
          h('div', {}, h('div', { class: 'label' }, t('settings.relaxed')), h('div', { class: 'hint' }, t('settings.relaxedHint'))),
          toggle(settings.relaxed, t('settings.relaxed'), () => H.setRelaxed(!settings.relaxed)),
        ),
        h(
          'div',
          { class: 'setting' },
          h('div', {}, h('div', { class: 'label' }, t('settings.motion')), h('div', { class: 'hint' }, t('settings.motionHint'))),
          h('button', { class: 'btn', type: 'button', 'aria-label': t('settings.motion'), onclick: () => H.setMotion(nextMotion[settings.motion]) }, motionLabel),
        ),
        h('div', { class: 'grownups' }, h('b', {}, t('settings.grownups')), skillText),
        backBtn,
      ),
    );
    this.mount('settings', el, backBtn);
  }
}
