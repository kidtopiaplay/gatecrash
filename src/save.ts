// The save: one small versioned object in localStorage (design §12). Every access is in
// try/catch — a sandboxed frame can throw on localStorage — and the game plays on without
// it. Migrations only ever go forward; a save from a newer build is left untouched.

import { LEVELS } from './data/levels.js';
import { newSkill, normalizeSkill, type Skill } from './sim/dials.js';

export const SAVE_KEY = 'gatecrash:save';
export const SAVE_VERSION = 1;

export interface LevelRecord {
  stars: number;
  /** Best share of the picture colored, 0–1. */
  fill: number;
  /** Biggest squad that reached the picture. */
  squad: number;
}

export type MotionSetting = 'auto' | 'reduced' | 'full';

export interface Settings {
  muted: boolean;
  relaxed: boolean;
  motion: MotionSetting;
}

export interface SaveData {
  v: number;
  levels: Record<string, LevelRecord>;
  skill: Skill;
  settings: Settings;
  /** Played at least once: later visits open on the map (§3). */
  visited: boolean;
}

export interface Store {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

/** `storage` is a function so that even touching `localStorage` happens inside the try. */
export function browserStore(storage: () => Pick<Storage, 'getItem' | 'setItem'> = () => localStorage): Store {
  return {
    get: (k) => {
      try {
        return storage().getItem(k);
      } catch {
        return null;
      }
    },
    set: (k, v) => {
      try {
        storage().setItem(k, v);
      } catch {
        // Storage full or blocked: progress lasts the session, nothing breaks.
      }
    },
  };
}

export function defaultSave(): SaveData {
  return {
    v: SAVE_VERSION,
    levels: {},
    skill: newSkill(),
    settings: { muted: false, relaxed: false, motion: 'auto' },
    visited: false,
  };
}

/**
 * Forward-only migrations: MIGRATIONS[n] turns a version-n object into version n+1.
 * Version 1 is the first shipped format, so the table is empty; the mechanism is tested
 * so the first real migration has somewhere to go.
 */
export const MIGRATIONS: Record<number, (old: Record<string, unknown>) => Record<string, unknown>> = {};

export type LoadResult = { kind: 'ok' | 'empty' | 'corrupt'; data: SaveData } | { kind: 'too-new'; data: SaveData };

export function parseSave(body: string | null, migrations = MIGRATIONS, current = SAVE_VERSION): LoadResult {
  if (!body) return { kind: 'empty', data: defaultSave() };
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return { kind: 'corrupt', data: defaultSave() };
  }
  if (!raw || typeof raw !== 'object') return { kind: 'corrupt', data: defaultSave() };
  let obj = raw as Record<string, unknown>;
  let v = typeof obj.v === 'number' ? obj.v : 0;
  if (v > current) return { kind: 'too-new', data: defaultSave() };
  while (v < current) {
    const step = migrations[v];
    if (!step) return { kind: 'corrupt', data: defaultSave() };
    obj = step(obj);
    v++;
  }
  return { kind: 'ok', data: normalize(obj) };
}

function normalize(obj: Record<string, unknown>): SaveData {
  const out = defaultSave();
  const levels = obj.levels;
  if (levels && typeof levels === 'object') {
    for (const row of LEVELS) {
      const r = (levels as Record<string, unknown>)[String(row.id)];
      if (!r || typeof r !== 'object') continue;
      const rec = r as Partial<LevelRecord>;
      out.levels[String(row.id)] = {
        stars: clampInt(rec.stars, 0, 3),
        fill: Math.max(0, Math.min(1, Number(rec.fill) || 0)),
        squad: clampInt(rec.squad, 0, 999),
      };
    }
  }
  out.skill = normalizeSkill(obj.skill);
  const s = (obj.settings ?? {}) as Partial<Settings>;
  out.settings = {
    muted: s.muted === true,
    relaxed: s.relaxed === true,
    motion: s.motion === 'reduced' || s.motion === 'full' ? s.motion : 'auto',
  };
  out.visited = obj.visited === true;
  return out;
}

function clampInt(v: unknown, lo: number, hi: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : lo;
  return Math.max(lo, Math.min(hi, n));
}

/** Highest level that can be played: the one after the furthest finished (§5). */
export function unlockedUpTo(data: SaveData): number {
  let max = 1;
  for (const row of LEVELS) if (data.levels[String(row.id)]) max = Math.max(max, row.id + 1);
  return Math.min(LEVELS.length, max);
}

/** Merge a finished run into the records: best stars, best fill, biggest squad. */
export function recordLevel(data: SaveData, id: number, stars: number, fill: number, squad: number): void {
  const prev = data.levels[String(id)];
  data.levels[String(id)] = {
    stars: Math.max(prev?.stars ?? 0, stars),
    fill: Math.max(prev?.fill ?? 0, fill),
    squad: Math.max(prev?.squad ?? 0, squad),
  };
}

export class SaveSlot {
  data: SaveData;
  /** False when the stored save is from a newer build: never overwrite it. */
  readonly writable: boolean;
  constructor(private readonly store: Store = browserStore()) {
    const res = parseSave(store.get(SAVE_KEY));
    this.data = res.data;
    this.writable = res.kind !== 'too-new';
  }
  write(): void {
    if (!this.writable) return;
    this.store.set(SAVE_KEY, JSON.stringify({ ...this.data, v: SAVE_VERSION }));
  }
}
