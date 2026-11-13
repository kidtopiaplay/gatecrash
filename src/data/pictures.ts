// The giant pictures at the end of each road (design §9, §B): a few shapes in code each,
// rasterized to a grid that the squad colors cell by cell. Coordinates are 0–1, x to the
// right and y UP; later shapes paint over earlier ones.

export type Shape =
  | { t: 'circle'; x: number; y: number; r: number; c: string }
  | { t: 'ellipse'; x: number; y: number; rx: number; ry: number; c: string }
  | { t: 'rect'; x: number; y: number; w: number; h: number; c: string }
  | { t: 'poly'; pts: [number, number][]; c: string };

export interface Picture {
  id: string;
  shapes: Shape[];
}

export const GRID_W = 32;
export const GRID_H = 24;

// Picture palette: bright paint, never dark (§9).
const P = {
  sky: '#8fd3ff',
  sea: '#4fb3e8',
  deep: '#2f8fd0',
  grass: '#7ccf5a',
  leaf: '#3fae5a',
  sun: '#ffd23f',
  orange: '#ff9f43',
  red: '#ff6b6b',
  pink: '#ff8fc7',
  purple: '#a78bfa',
  white: '#fdfdfd',
  sand: '#f3d38b',
  brown: '#c08552',
  gray: '#b8c2cc',
  ice: '#d6f1ff',
  teal: '#3fd0c0',
  navy: '#5a6fd6',
} as const;

const circle = (x: number, y: number, r: number, c: string): Shape => ({ t: 'circle', x, y, r, c });
const ellipse = (x: number, y: number, rx: number, ry: number, c: string): Shape => ({ t: 'ellipse', x, y, rx, ry, c });
const rect = (x: number, y: number, w: number, h: number, c: string): Shape => ({ t: 'rect', x, y, w, h, c });
const poly = (c: string, ...pts: [number, number][]): Shape => ({ t: 'poly', pts, c });

export const PICTURES: Picture[] = [
  // Meadow
  { id: 'whale', shapes: [rect(0, 0, 1, 0.22, P.sea), ellipse(0.46, 0.42, 0.32, 0.2, P.navy), poly(P.navy, [0.74, 0.44], [0.93, 0.62], [0.95, 0.36]), ellipse(0.42, 0.33, 0.2, 0.08, P.ice), circle(0.28, 0.48, 0.03, P.white), poly(P.teal, [0.42, 0.62], [0.36, 0.86], [0.48, 0.86])] },
  { id: 'sunflower', shapes: [rect(0, 0, 1, 0.16, P.grass), rect(0.47, 0.1, 0.06, 0.46, P.leaf), ellipse(0.38, 0.3, 0.1, 0.05, P.leaf), ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => circle(0.5 + Math.cos((i * Math.PI) / 4) * 0.16, 0.66 + Math.sin((i * Math.PI) / 4) * 0.16, 0.1, P.sun)), circle(0.5, 0.66, 0.12, P.brown)] },
  { id: 'tree', shapes: [rect(0, 0, 1, 0.18, P.grass), rect(0.44, 0.12, 0.12, 0.36, P.brown), circle(0.5, 0.62, 0.26, P.leaf), circle(0.32, 0.52, 0.15, P.leaf), circle(0.68, 0.52, 0.15, P.leaf), circle(0.42, 0.68, 0.04, P.red), circle(0.6, 0.6, 0.04, P.red), circle(0.5, 0.78, 0.04, P.red)] },
  { id: 'ladybug', shapes: [rect(0, 0, 1, 0.14, P.grass), circle(0.5, 0.46, 0.3, P.red), circle(0.5, 0.78, 0.13, P.navy), rect(0.485, 0.18, 0.03, 0.56, P.navy), circle(0.38, 0.5, 0.06, P.navy), circle(0.62, 0.5, 0.06, P.navy), circle(0.4, 0.32, 0.05, P.navy), circle(0.6, 0.32, 0.05, P.navy)] },
  { id: 'house', shapes: [rect(0, 0, 1, 0.14, P.grass), rect(0.24, 0.12, 0.52, 0.42, P.sand), poly(P.red, [0.18, 0.54], [0.5, 0.86], [0.82, 0.54]), rect(0.44, 0.12, 0.12, 0.22, P.brown), rect(0.29, 0.3, 0.1, 0.1, P.sky), rect(0.61, 0.3, 0.1, 0.1, P.sky), circle(0.86, 0.86, 0.08, P.sun)] },
  // Seaside
  { id: 'lighthouse', shapes: [rect(0, 0, 1, 0.18, P.sea), poly(P.sand, [0.2, 0.18], [0.8, 0.18], [0.7, 0.3], [0.3, 0.3]), poly(P.white, [0.4, 0.3], [0.6, 0.3], [0.56, 0.72], [0.44, 0.72]), rect(0.415, 0.42, 0.17, 0.08, P.red), rect(0.43, 0.58, 0.14, 0.07, P.red), rect(0.42, 0.72, 0.16, 0.09, P.sun), poly(P.red, [0.4, 0.81], [0.6, 0.81], [0.5, 0.92]), poly(P.sun, [0.6, 0.78], [0.95, 0.88], [0.95, 0.68])] },
  { id: 'sailboat', shapes: [rect(0, 0, 1, 0.22, P.sea), poly(P.brown, [0.18, 0.3], [0.82, 0.3], [0.7, 0.16], [0.3, 0.16]), rect(0.49, 0.3, 0.025, 0.56, P.brown), poly(P.white, [0.53, 0.34], [0.53, 0.84], [0.8, 0.34]), poly(P.orange, [0.47, 0.38], [0.47, 0.78], [0.26, 0.38]), circle(0.15, 0.82, 0.08, P.sun)] },
  { id: 'fish', shapes: [rect(0, 0, 1, 0.12, P.sand), ellipse(0.45, 0.5, 0.28, 0.2, P.orange), poly(P.orange, [0.7, 0.5], [0.9, 0.7], [0.9, 0.3]), poly(P.sun, [0.4, 0.66], [0.52, 0.78], [0.56, 0.62]), circle(0.28, 0.54, 0.04, P.white), rect(0.36, 0.32, 0.04, 0.36, P.white), rect(0.48, 0.31, 0.04, 0.38, P.white), circle(0.16, 0.8, 0.03, P.sky), circle(0.1, 0.9, 0.02, P.sky)] },
  { id: 'crab', shapes: [rect(0, 0, 1, 0.16, P.sand), ellipse(0.5, 0.38, 0.24, 0.15, P.red), circle(0.22, 0.6, 0.08, P.red), circle(0.78, 0.6, 0.08, P.red), rect(0.25, 0.42, 0.04, 0.14, P.red), rect(0.71, 0.42, 0.04, 0.14, P.red), circle(0.43, 0.56, 0.035, P.white), circle(0.57, 0.56, 0.035, P.white), rect(0.3, 0.16, 0.04, 0.12, P.red), rect(0.66, 0.16, 0.04, 0.12, P.red)] },
  { id: 'starfish', shapes: [rect(0, 0, 1, 0.2, P.sand), poly(P.orange, ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i): [number, number] => { const a = Math.PI / 2 + (i * Math.PI) / 5; const r = i % 2 ? 0.14 : 0.36; return [0.5 + Math.cos(a) * r * 0.75, 0.52 + Math.sin(a) * r]; })), circle(0.5, 0.52, 0.06, P.sun), circle(0.85, 0.12, 0.06, P.pink)] },
  // Hills
  { id: 'balloon', shapes: [rect(0, 0, 1, 0.12, P.grass), circle(0.5, 0.62, 0.26, P.red), poly(P.red, [0.3, 0.48], [0.7, 0.48], [0.56, 0.32], [0.44, 0.32]), rect(0.36, 0.56, 0.28, 0.08, P.sun), rect(0.43, 0.14, 0.14, 0.12, P.brown), rect(0.44, 0.26, 0.012, 0.07, P.brown), rect(0.548, 0.26, 0.012, 0.07, P.brown), circle(0.14, 0.86, 0.06, P.white), circle(0.2, 0.86, 0.07, P.white)] },
  { id: 'windmill', shapes: [rect(0, 0, 1, 0.18, P.grass), poly(P.sand, [0.4, 0.18], [0.6, 0.18], [0.56, 0.58], [0.44, 0.58]), poly(P.red, [0.42, 0.58], [0.58, 0.58], [0.5, 0.68]), rect(0.47, 0.18, 0.06, 0.12, P.brown), poly(P.white, [0.5, 0.62], [0.24, 0.88], [0.18, 0.82]), poly(P.white, [0.5, 0.62], [0.76, 0.36], [0.82, 0.42]), poly(P.white, [0.5, 0.62], [0.76, 0.88], [0.82, 0.82]), poly(P.white, [0.5, 0.62], [0.24, 0.36], [0.18, 0.42])] },
  { id: 'mountain', shapes: [rect(0, 0, 1, 0.15, P.grass), poly(P.purple, [0.0, 0.15], [0.36, 0.72], [0.7, 0.15]), poly(P.navy, [0.32, 0.15], [0.66, 0.6], [1.0, 0.15]), poly(P.white, [0.36, 0.72], [0.28, 0.6], [0.44, 0.6]), circle(0.84, 0.8, 0.1, P.sun)] },
  { id: 'castle', shapes: [rect(0, 0, 1, 0.12, P.grass), rect(0.2, 0.12, 0.6, 0.4, P.gray), rect(0.14, 0.12, 0.14, 0.56, P.gray), rect(0.72, 0.12, 0.14, 0.56, P.gray), poly(P.purple, [0.12, 0.68], [0.3, 0.68], [0.21, 0.86]), poly(P.purple, [0.7, 0.68], [0.88, 0.68], [0.79, 0.86]), rect(0.43, 0.12, 0.14, 0.2, P.brown), rect(0.49, 0.52, 0.02, 0.2, P.brown), poly(P.pink, [0.51, 0.72], [0.51, 0.64], [0.62, 0.68])] },
  { id: 'snail', shapes: [rect(0, 0, 1, 0.14, P.grass), ellipse(0.5, 0.2, 0.34, 0.07, P.sun), circle(0.54, 0.42, 0.22, P.orange), circle(0.54, 0.42, 0.12, P.sand), circle(0.54, 0.42, 0.05, P.orange), rect(0.2, 0.2, 0.06, 0.2, P.sun), circle(0.23, 0.42, 0.06, P.sun)] },
  // Snowfield
  { id: 'snowman', shapes: [rect(0, 0, 1, 0.16, P.ice), circle(0.5, 0.3, 0.2, P.white), circle(0.5, 0.6, 0.14, P.white), rect(0.38, 0.72, 0.24, 0.06, P.red), rect(0.42, 0.78, 0.16, 0.12, P.navy), poly(P.orange, [0.5, 0.6], [0.5, 0.64], [0.62, 0.6]), circle(0.5, 0.36, 0.025, P.navy), circle(0.5, 0.26, 0.025, P.navy), rect(0.6, 0.38, 0.22, 0.03, P.brown)] },
  { id: 'penguin', shapes: [rect(0, 0, 1, 0.14, P.ice), ellipse(0.5, 0.44, 0.2, 0.3, P.navy), ellipse(0.5, 0.4, 0.13, 0.22, P.white), circle(0.44, 0.62, 0.025, P.navy), circle(0.56, 0.62, 0.025, P.navy), poly(P.orange, [0.46, 0.56], [0.54, 0.56], [0.5, 0.5]), ellipse(0.42, 0.14, 0.07, 0.03, P.orange), ellipse(0.58, 0.14, 0.07, 0.03, P.orange)] },
  { id: 'igloo', shapes: [rect(0, 0, 1, 0.16, P.ice), ellipse(0.5, 0.16, 0.34, 0.36, P.white), rect(0.12, 0, 0.76, 0.16, P.ice), ellipse(0.5, 0.16, 0.1, 0.16, P.navy), rect(0.38, 0.16, 0.24, 0.02, P.sky), circle(0.84, 0.82, 0.06, P.sun), rect(0.4, 0, 0.2, 0.16, P.sky)] },
  { id: 'pine', shapes: [rect(0, 0, 1, 0.18, P.ice), rect(0.46, 0.1, 0.08, 0.12, P.brown), poly(P.leaf, [0.24, 0.22], [0.76, 0.22], [0.5, 0.52]), poly(P.leaf, [0.3, 0.42], [0.7, 0.42], [0.5, 0.7]), poly(P.leaf, [0.36, 0.6], [0.64, 0.6], [0.5, 0.86]), circle(0.5, 0.88, 0.04, P.sun), circle(0.4, 0.3, 0.03, P.red), circle(0.6, 0.48, 0.03, P.pink), circle(0.46, 0.64, 0.03, P.purple)] },
  { id: 'mitten', shapes: [rect(0, 0, 1, 0.1, P.ice), ellipse(0.52, 0.56, 0.18, 0.28, P.teal), ellipse(0.32, 0.5, 0.07, 0.13, P.teal), rect(0.34, 0.14, 0.36, 0.14, P.white), rect(0.36, 0.48, 0.32, 0.05, P.white), rect(0.36, 0.62, 0.32, 0.05, P.white)] },
  // Sky Road
  { id: 'rocket', shapes: [ellipse(0.5, 0.04, 0.6, 0.14, P.purple), ellipse(0.2, 0.14, 0.2, 0.08, P.white), ellipse(0.8, 0.14, 0.2, 0.08, P.white), ellipse(0.5, 0.5, 0.16, 0.34, P.white), poly(P.red, [0.4, 0.74], [0.6, 0.74], [0.5, 0.92]), poly(P.red, [0.38, 0.28], [0.26, 0.14], [0.4, 0.2]), poly(P.red, [0.62, 0.28], [0.74, 0.14], [0.6, 0.2]), circle(0.5, 0.56, 0.06, P.sky), poly(P.orange, [0.44, 0.18], [0.56, 0.18], [0.5, 0.04]), poly(P.sun, [0.47, 0.18], [0.53, 0.18], [0.5, 0.09]), circle(0.18, 0.8, 0.03, P.sun), circle(0.82, 0.62, 0.03, P.sun), circle(0.2, 0.34, 0.03, P.sun)] },
  { id: 'rainbow', shapes: [circle(0.5, 0.08, 0.46, P.red), circle(0.5, 0.08, 0.39, P.orange), circle(0.5, 0.08, 0.32, P.sun), circle(0.5, 0.08, 0.25, P.grass), circle(0.5, 0.08, 0.18, P.sky), circle(0.5, 0.08, 0.11, P.white), rect(0, 0, 1, 0.08, P.white), circle(0.12, 0.12, 0.1, P.white), circle(0.88, 0.12, 0.1, P.white)] },
  { id: 'kite', shapes: [rect(0, 0, 1, 0.16, P.grass), poly(P.pink, [0.5, 0.95], [0.82, 0.6], [0.5, 0.26], [0.18, 0.6]), poly(P.purple, [0.5, 0.95], [0.5, 0.26], [0.18, 0.6]), rect(0.495, 0.08, 0.01, 0.24, P.brown), poly(P.sun, [0.5, 0.24], [0.44, 0.2], [0.44, 0.28]), poly(P.teal, [0.5, 0.14], [0.56, 0.1], [0.56, 0.18]), circle(0.84, 0.84, 0.09, P.sun), ellipse(0.2, 0.2, 0.14, 0.06, P.white)] },
  { id: 'bird', shapes: [rect(0, 0, 1, 0.22, P.grass), ellipse(0.5, 0.48, 0.28, 0.21, P.sky), circle(0.7, 0.6, 0.12, P.sky), poly(P.sun, [0.8, 0.62], [0.9, 0.58], [0.8, 0.56]), circle(0.72, 0.64, 0.025, P.navy), poly(P.navy, [0.42, 0.56], [0.56, 0.56], [0.36, 0.8]), poly(P.sky, [0.28, 0.5], [0.12, 0.62], [0.14, 0.4]), ellipse(0.5, 0.4, 0.14, 0.07, P.white), rect(0.46, 0.22, 0.02, 0.1, P.orange), rect(0.54, 0.22, 0.02, 0.1, P.orange)] },
  { id: 'moon', shapes: [circle(0.46, 0.52, 0.3, P.sun), circle(0.6, 0.62, 0.26, P.navy), circle(0.82, 0.24, 0.04, P.sun), circle(0.18, 0.86, 0.035, P.sun), circle(0.86, 0.86, 0.03, P.sun), ellipse(0.5, 0.12, 0.4, 0.08, P.purple)] },
];

export function pictureById(id: string): Picture {
  const p = PICTURES.find((x) => x.id === id);
  if (!p) throw new Error(`unknown picture ${id}`);
  return p;
}

function covers(s: Shape, x: number, y: number): boolean {
  switch (s.t) {
    case 'circle':
      return (x - s.x) ** 2 + (y - s.y) ** 2 <= s.r * s.r;
    case 'ellipse':
      return ((x - s.x) / s.rx) ** 2 + ((y - s.y) / s.ry) ** 2 <= 1;
    case 'rect':
      return x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h;
    case 'poly': {
      let inside = false;
      const pts = s.pts;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i]!;
        const [xj, yj] = pts[j]!;
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    }
  }
}

/**
 * Rasterize to GRID_W × GRID_H cells, row 0 at the BOTTOM (the squad paints upward).
 * A cell is null when no shape covers it — it stays clean paper.
 */
export function rasterize(p: Picture): (string | null)[] {
  const out: (string | null)[] = [];
  for (let row = 0; row < GRID_H; row++) {
    for (let col = 0; col < GRID_W; col++) {
      const x = (col + 0.5) / GRID_W;
      const y = (row + 0.5) / GRID_H;
      let c: string | null = null;
      for (const s of p.shapes) if (covers(s, x, y)) c = s.c;
      out.push(c);
    }
  }
  return out;
}

/** The cells to color for a fill share, in painting order (bottom row first, left to right). */
export function filledCells(cells: (string | null)[], share: number): Set<number> {
  const covered: number[] = [];
  cells.forEach((c, i) => {
    if (c) covered.push(i);
  });
  const n = Math.round(Math.max(0, Math.min(1, share)) * covered.length);
  return new Set(covered.slice(0, n));
}
