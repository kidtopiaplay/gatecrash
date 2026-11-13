import { describe, expect, it } from 'vitest';
import { LEVELS, REGIONS } from './levels.js';
import { GRID_H, GRID_W, PICTURES, filledCells, pictureById, rasterize } from './pictures.js';

describe('content pipeline (design §B)', () => {
  it('25 levels, five regions of five, ids in order', () => {
    expect(LEVELS).toHaveLength(25);
    LEVELS.forEach((row, i) => {
      expect(row.id).toBe(i + 1);
      expect(row.region).toBe(REGIONS[Math.floor(i / 5)]);
      expect(row.gates).toBeGreaterThanOrEqual(3);
      expect(row.gates).toBeLessThanOrEqual(6);
      expect(row.blocks).toMatch(/^[smbp]+$/);
      expect(() => pictureById(row.picture)).not.toThrow();
    });
    expect(new Set(LEVELS.map((r) => r.picture)).size).toBe(25);
    expect(new Set(LEVELS.map((r) => r.seed)).size).toBe(25);
  });

  it('regions add road features, never arithmetic', () => {
    for (const row of LEVELS) {
      if (row.region === 'meadow') expect(row.features).toEqual([]);
      if (row.features.includes('forks')) expect(['snow', 'sky']).toContain(row.region);
    }
  });

  it.each(PICTURES.map((p) => [p.id, p] as const))('picture %s: 30–90%% covered, at least three colors', (_, p) => {
    const cells = rasterize(p);
    expect(cells).toHaveLength(GRID_W * GRID_H);
    const covered = cells.filter(Boolean).length / cells.length;
    expect(covered).toBeGreaterThanOrEqual(0.3);
    expect(covered).toBeLessThanOrEqual(0.9);
    expect(new Set(cells.filter(Boolean)).size).toBeGreaterThanOrEqual(3);
  });

  it('fills from the bottom row up, in proportion to the share', () => {
    const cells = rasterize(PICTURES[0]!);
    const total = cells.filter(Boolean).length;
    expect(filledCells(cells, 1).size).toBe(total);
    expect(filledCells(cells, 0).size).toBe(0);
    const half = [...filledCells(cells, 0.5)];
    expect(half.length).toBe(Math.round(total / 2));
    expect(Math.max(...half)).toBeLessThan(Math.min(...[...filledCells(cells, 1)].filter((i) => !half.includes(i))));
  });
});
