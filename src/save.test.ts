import { describe, expect, it } from 'vitest';
import { newSkill } from './sim/dials.js';
import { SAVE_KEY, SaveSlot, browserStore, defaultSave, parseSave, recordLevel, unlockedUpTo, type Store } from './save.js';

function memStore(init?: string): Store & { body: string | null } {
  const s = {
    body: init ?? null,
    get: (k: string) => (k === SAVE_KEY ? s.body : null),
    set: (k: string, v: string) => {
      if (k === SAVE_KEY) s.body = v;
    },
  };
  return s;
}

describe('save (design §12)', () => {
  it('round-trips through the store under gatecrash:save', () => {
    const store = memStore();
    const a = new SaveSlot(store);
    recordLevel(a.data, 1, 3, 1, 18);
    a.data.skill.dials.ops = 2;
    a.data.settings.muted = true;
    a.write();
    expect(JSON.parse(store.body!).v).toBe(1);
    const b = new SaveSlot(store);
    expect(b.data.levels['1']).toEqual({ stars: 3, fill: 1, squad: 18 });
    expect(b.data.skill.dials.ops).toBe(2);
    expect(b.data.settings.muted).toBe(true);
  });

  it('empty, garbage and wrong-shaped saves fall back to a fresh one', () => {
    expect(parseSave(null).kind).toBe('empty');
    expect(parseSave('{nope').kind).toBe('corrupt');
    expect(parseSave('42').kind).toBe('corrupt');
    const odd = parseSave(JSON.stringify({ v: 1, levels: { 1: { stars: 9, fill: 7, squad: -4 }, 99: {} }, settings: { motion: 'disco' } }));
    expect(odd.data.levels).toEqual({ 1: { stars: 3, fill: 1, squad: 0 } });
    expect(odd.data.settings.motion).toBe('auto');
  });

  it('migrations run forward, one version at a time', () => {
    const migrations = {
      1: (o: Record<string, unknown>) => ({ ...o, visited: true }),
      2: (o: Record<string, unknown>) => ({ ...o, settings: { relaxed: true } }),
    };
    const res = parseSave(JSON.stringify({ v: 1, levels: {} }), migrations, 3);
    expect(res.kind).toBe('ok');
    expect(res.data.visited).toBe(true);
    expect(res.data.settings.relaxed).toBe(true);
    // A gap in the chain is not guessed across.
    expect(parseSave(JSON.stringify({ v: 0 }), migrations, 3).kind).toBe('corrupt');
  });

  it('a save from a newer build is never overwritten', () => {
    const store = memStore(JSON.stringify({ v: 99, secret: 'future' }));
    const slot = new SaveSlot(store);
    expect(slot.writable).toBe(false);
    slot.write();
    expect(JSON.parse(store.body!).secret).toBe('future');
  });

  it('keeps the best of every record and unlocks the next level with any stars', () => {
    const d = defaultSave();
    expect(unlockedUpTo(d)).toBe(1);
    recordLevel(d, 1, 1, 0.4, 9);
    recordLevel(d, 1, 3, 0.9, 7);
    expect(d.levels['1']).toEqual({ stars: 3, fill: 0.9, squad: 9 });
    expect(unlockedUpTo(d)).toBe(2);
    expect(d.skill).toEqual(newSkill());
  });

  it('a localStorage that throws (sandboxed frame) does not break the game', () => {
    const store = browserStore(() => {
      throw new Error('SecurityError');
    });
    const slot = new SaveSlot(store);
    expect(slot.data).toEqual(defaultSave());
    expect(() => slot.write()).not.toThrow();
  });
});
