import { describe, expect, it } from 'vitest';
import { EN } from './en.js';
import { TABLES, detectLang, setLang, t } from './index.js';

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('eight string tables (design §11)', () => {
  it('ships exactly the eight site languages', () => {
    expect(Object.keys(TABLES).sort()).toEqual(['de', 'en', 'es', 'fr', 'ko', 'no', 'pt', 'zh']);
  });

  it.each(Object.entries(TABLES))('%s has exactly the English keys, filled, with the same placeholders', (_, table) => {
    expect(Object.keys(table).sort()).toEqual(Object.keys(EN).sort());
    for (const [key, value] of Object.entries(table)) {
      expect(value.trim(), key).not.toBe('');
      expect(placeholders(value), key).toEqual(placeholders(EN[key as keyof typeof EN]));
    }
  });

  it('operator signs follow school notation', () => {
    const signs = Object.fromEntries(Object.entries(TABLES).map(([l, tb]) => [l, tb['op.mul'] + tb['op.div']]));
    expect(signs).toEqual({ en: '×÷', es: '×÷', pt: '×÷', ko: '×÷', zh: '×÷', de: '·:', no: '·:', fr: '×:' });
  });

  it('language: site key first, then the browser, then English', () => {
    expect(detectLang(() => 'de', ['es-ES'])).toBe('de');
    expect(detectLang(() => null, ['pt-BR', 'en'])).toBe('pt');
    expect(detectLang(() => null, ['nb-NO'])).toBe('no');
    expect(detectLang(() => 'xx', ['ja'])).toBe('en');
    expect(
      detectLang(() => {
        throw new Error('SecurityError');
      }, ['fr-CA']),
    ).toBe('fr');
  });

  it('fills placeholders', () => {
    setLang('es');
    expect(t('map.level', { n: 4 })).toBe('Nivel 4');
    setLang('en');
  });
});
