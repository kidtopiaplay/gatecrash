// Strings. Language: the site's `kidtopia:lang` (read-only, it belongs to kidtopiaplay.com),
// then the browser, then English (design §11). No network, no machine translation: eight
// hand-written tables.

import { DE } from './de.js';
import { EN, type StringKey, type Table } from './en.js';
import { ES } from './es.js';
import { FR } from './fr.js';
import { KO } from './ko.js';
import { NO } from './no.js';
import { PT } from './pt.js';
import { ZH } from './zh.js';
import type { OpSigns } from '../sim/ops.js';

export type Lang = 'en' | 'es' | 'de' | 'pt' | 'fr' | 'no' | 'ko' | 'zh';
export type { StringKey };

export const TABLES: Record<Lang, Table> = { en: EN, es: ES, de: DE, pt: PT, fr: FR, no: NO, ko: KO, zh: ZH };
export const SITE_LANG_KEY = 'kidtopia:lang';

let current: Lang = 'en';

const ALIASES: Record<string, Lang> = { nb: 'no', nn: 'no' };

function asLang(code: string | null | undefined): Lang | null {
  if (!code) return null;
  const base = code.toLowerCase().split('-')[0] ?? '';
  if (base in TABLES) return base as Lang;
  return ALIASES[base] ?? null;
}

export function detectLang(
  read: () => string | null = () => localStorage.getItem(SITE_LANG_KEY),
  languages: readonly string[] = typeof navigator !== 'undefined' ? navigator.languages ?? [navigator.language] : [],
): Lang {
  try {
    const stored = asLang(read());
    if (stored) return stored;
  } catch {
    // A sandboxed frame can throw on localStorage; the browser's preference still works.
  }
  for (const l of languages) {
    const lang = asLang(l);
    if (lang) return lang;
  }
  return 'en';
}

export function setLang(lang: Lang): void {
  current = lang;
}

export function getLang(): Lang {
  return current;
}

export function t(key: StringKey, params?: Record<string, string | number>): string {
  const value = TABLES[current][key] ?? EN[key] ?? key;
  if (!params) return value;
  return value.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? `{${name}}`));
}

/** School notation for × and ÷ in the current language (§11). */
export function opSigns(): OpSigns {
  return { mul: t('op.mul'), div: t('op.div') };
}
