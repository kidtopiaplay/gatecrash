// Everything drawn onto a 2D canvas at runtime: banner sheets, block faces, the giant
// pictures and their map thumbnails. Zero asset files (design §9): the numerals are the
// system font stack, drawn here.

import { GRID_H, GRID_W, filledCells, rasterize, type Picture, type Shape } from '../data/pictures.js';
import type { RegionId } from '../data/levels.js';
import { opSymbol, type Op, type OpSigns } from '../sim/ops.js';

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Helvetica Neue", Arial, sans-serif';
export const PAPER = '#fbf8f1';
export const PENCIL = '#4a4f63';
export const INK = '#2b2f40';

export interface RegionPalette {
  grass: string;
  road: string;
  accent: string;
  water: string;
  sky: string;
  /** Paint colors the Dabs splash on blocks and the ground. */
  paints: string[];
}

export const REGION_PALETTES: Record<RegionId, RegionPalette> = {
  meadow: { grass: '#8fd46a', road: '#f3e6c4', accent: '#ffd23f', water: '#7cc8f0', sky: '#eaf6ff', paints: ['#7ccf5a', '#ffd23f', '#ff9f43', '#ff8fc7', '#5ec8f2'] },
  seaside: { grass: '#f1d790', road: '#f6ecd2', accent: '#3fd0c0', water: '#55c1e9', sky: '#e6f8fb', paints: ['#3fd0c0', '#4fb3e8', '#f3d38b', '#ff9f43', '#ff8fc7'] },
  hills: { grass: '#f6b98a', road: '#f7e7d3', accent: '#ff9f43', water: '#7cc8f0', sky: '#fff1e4', paints: ['#ff9f43', '#ffcf5c', '#a78bfa', '#7ccf5a', '#ff6b6b'] },
  snow: { grass: '#cdeeff', road: '#f4f9fd', accent: '#7fb8ff', water: '#9ad8f5', sky: '#eef7ff', paints: ['#7fb8ff', '#a78bfa', '#3fd0c0', '#ff8fc7', '#ffd23f'] },
  sky: { grass: '#d9ccff', road: '#fbf3ff', accent: '#ff8fc7', water: '#b9e3ff', sky: '#f7f0ff', paints: ['#ff8fc7', '#a78bfa', '#ffd23f', '#5ec8f2', '#7ccf5a'] },
};

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  return g;
}

/** Fit a string into maxWidth at up to `size` px. */
function fitText(g: CanvasRenderingContext2D, text: string, size: number, maxWidth: number, weight = 800): void {
  let s = size;
  g.font = `${weight} ${s}px ${FONT}`;
  while (g.measureText(text).width > maxWidth && s > 10) {
    s -= 4;
    g.font = `${weight} ${s}px ${FONT}`;
  }
}

/**
 * A banner sheet. One shape per operation (§9): rounded + , pennant − , star-burst × ,
 * split ÷ — never colored good or bad. Ops differ by sign, shape and numeral, not hue.
 */
export function drawBanner(c: HTMLCanvasElement, ops: readonly Op[], signs: OpSigns, tint: string): void {
  const g = ctx2d(c);
  const W = c.width;
  const H = c.height;
  g.clearRect(0, 0, W, H);
  const kind = ops[0]!.kind;
  g.save();
  g.beginPath();
  const m = 10;
  if (kind === 'add') {
    roundRect(g, m, m, W - 2 * m, H - 2 * m, 46);
  } else if (kind === 'sub') {
    // Pennant: flat top, a notch cut into the bottom edge.
    g.moveTo(m, m);
    g.lineTo(W - m, m);
    g.lineTo(W - m, H - m);
    g.lineTo(W / 2, H - m - 34);
    g.lineTo(m, H - m);
    g.closePath();
  } else if (kind === 'mul') {
    // Star-burst: a zig-zag rim.
    const cx = W / 2;
    const cy = H / 2;
    const n = 22;
    for (let i = 0; i <= n * 2; i++) {
      const a = (i / (n * 2)) * Math.PI * 2;
      const r = i % 2 ? 0.86 : 1;
      const x = cx + Math.cos(a) * (W / 2 - m) * r;
      const y = cy + Math.sin(a) * (H / 2 - m) * r;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
  } else {
    // Split: two halves with a gap down the middle.
    roundRect(g, m, m, W / 2 - m - 8, H - 2 * m, 28);
    roundRect(g, W / 2 + 8, m, W / 2 - m - 8, H - 2 * m, 28);
  }
  g.fillStyle = PAPER;
  g.fill();
  // A soft wash of the region's accent at the edge: decoration only, the same on every banner.
  g.lineWidth = 14;
  g.strokeStyle = tint;
  g.globalAlpha = 0.55;
  g.stroke();
  g.globalAlpha = 1;
  g.lineWidth = 5;
  g.strokeStyle = PENCIL;
  g.stroke();
  g.restore();

  const text = ops.map((op) => `${opSymbol(op.kind, signs)}${op.n}`).join('  ');
  g.fillStyle = INK;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  fitText(g, text, Math.round(H * 0.62), W * 0.8, 900);
  g.fillText(text, W / 2, H / 2 + (kind === 'sub' ? -10 : 4));
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/**
 * A blank paper block being colored in: stripes of paint rise from the bottom as hits
 * land, the hits still needed written in pencil. `hp` null = not yet numbered.
 */
export function drawBlockFace(c: HTMLCanvasElement, hp: number | null, painted: number, paint: string): void {
  const g = ctx2d(c);
  const W = c.width;
  const H = c.height;
  g.fillStyle = PAPER;
  g.fillRect(0, 0, W, H);
  const stripes = 8;
  const filled = Math.floor(painted * stripes + 1e-6);
  for (let i = 0; i < filled; i++) {
    g.fillStyle = paint;
    g.globalAlpha = 0.85;
    const y = H - ((i + 1) * H) / stripes;
    g.fillRect(0, y + 2, W, H / stripes - 4);
  }
  g.globalAlpha = 1;
  g.strokeStyle = PENCIL;
  g.lineWidth = 6;
  g.strokeRect(3, 3, W - 6, H - 6);
  if (hp !== null) {
    g.fillStyle = INK;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const label = String(hp);
    fitText(g, label, Math.round(H * 0.5), W * 0.86, 900);
    g.lineWidth = 10;
    g.strokeStyle = PAPER;
    g.strokeText(label, W / 2, H / 2 + 4);
    g.fillText(label, W / 2, H / 2 + 4);
  } else {
    // Unnumbered: a faint pencil question of a block, still to come.
    g.strokeStyle = PENCIL;
    g.globalAlpha = 0.25;
    g.lineWidth = 3;
    for (let i = 1; i < 4; i++) {
      g.beginPath();
      g.moveTo((W * i) / 4, 12);
      g.lineTo((W * i) / 4 - 18, H - 12);
      g.stroke();
    }
    g.globalAlpha = 1;
  }
}

function shapePath(g: CanvasRenderingContext2D, s: Shape, W: number, H: number): void {
  const X = (x: number) => x * W;
  const Y = (y: number) => (1 - y) * H;
  g.beginPath();
  switch (s.t) {
    case 'circle':
      // Coordinates are normalized, so a circle on a 4:3 sheet is drawn as the grid sees it.
      g.ellipse(X(s.x), Y(s.y), s.r * W, s.r * H, 0, 0, Math.PI * 2);
      break;
    case 'ellipse':
      g.ellipse(X(s.x), Y(s.y), s.rx * W, s.ry * H, 0, 0, Math.PI * 2);
      break;
    case 'rect':
      g.rect(X(s.x), Y(s.y + s.h), s.w * W, s.h * H);
      break;
    case 'poly':
      s.pts.forEach(([x, y], i) => (i === 0 ? g.moveTo(X(x), Y(y)) : g.lineTo(X(x), Y(y))));
      g.closePath();
      break;
  }
}

/**
 * The giant picture: clean line art, with `share` of its cells painted bottom row first
 * (§8: the squad colors its share of par, the rest stays line art).
 */
export function drawPicture(c: HTMLCanvasElement, pic: Picture, share: number, opts: { grid?: boolean } = {}): void {
  const g = ctx2d(c);
  const W = c.width;
  const H = c.height;
  g.fillStyle = PAPER;
  g.fillRect(0, 0, W, H);
  const cells = cellCache(pic);
  const fill = filledCells(cells, share);
  const cw = W / GRID_W;
  const ch = H / GRID_H;
  for (const i of fill) {
    const col = i % GRID_W;
    const row = Math.floor(i / GRID_W);
    g.fillStyle = cells[i]!;
    g.fillRect(Math.floor(col * cw), Math.floor(H - (row + 1) * ch), Math.ceil(cw) + 1, Math.ceil(ch) + 1);
  }
  if (opts.grid) {
    g.strokeStyle = PENCIL;
    g.globalAlpha = 0.08;
    g.lineWidth = 1;
    for (let x = 1; x < GRID_W; x++) {
      g.beginPath();
      g.moveTo(x * cw, 0);
      g.lineTo(x * cw, H);
      g.stroke();
    }
    for (let y = 1; y < GRID_H; y++) {
      g.beginPath();
      g.moveTo(0, y * ch);
      g.lineTo(W, y * ch);
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  // Pencil outlines over everything: what is not painted is still a picture to color.
  g.strokeStyle = PENCIL;
  g.lineJoin = 'round';
  g.lineWidth = Math.max(1.5, W / 220);
  for (const s of pic.shapes) {
    shapePath(g, s, W, H);
    g.stroke();
  }
  g.strokeStyle = PENCIL;
  g.lineWidth = Math.max(2, W / 120);
  g.strokeRect(0, 0, W, H);
}

const cells = new Map<string, (string | null)[]>();
function cellCache(p: Picture): (string | null)[] {
  let c = cells.get(p.id);
  if (!c) {
    c = rasterize(p);
    cells.set(p.id, c);
  }
  return c;
}

