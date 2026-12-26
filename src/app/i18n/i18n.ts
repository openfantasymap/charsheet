/**
 * The app's languages at run time (English, Italian): one bundle, switched without a reload.
 * The language follows the browser unless the user picks one (kept in localStorage).
 * Pure module (no Angular) so that plain logic such as live/messages.ts can translate too;
 * I18nService wraps it for components (signals, <html lang>, the page title).
 */
import { formatMessage, Params } from './format';
import { EN } from './en';
import { IT } from './it';

export type Lang = 'en' | 'it';
export const LANGS: { id: Lang; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'it', label: 'Italiano' },
];

const DICTS: Record<Lang, Record<string, string>> = { en: EN, it: IT };
const KEY = 'aotm:lang';
let current: Lang = 'en';
const listeners = new Set<(l: Lang) => void>();

/** The language the browser prefers, among ours (English otherwise). */
export function browserLang(): Lang {
  const prefs: readonly string[] = (typeof navigator !== 'undefined' && (navigator.languages?.length ? navigator.languages : [navigator.language])) || [];
  for (const p of prefs) {
    const base = String(p || '').toLowerCase().split('-')[0];
    if (base === 'it' || base === 'en') return base;
  }
  return 'en';
}

/** The user's own choice, if they made one ('' = follow the browser). */
export function savedLang(): Lang | '' {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'en' || v === 'it' ? v : '';
  } catch {
    return '';
  }
}

export function initLang(): Lang {
  current = savedLang() || browserLang();
  return current;
}

export function lang(): Lang {
  return current;
}

/** Sets the language; `remember` false clears the choice and follows the browser again. */
export function setLang(l: Lang | '', remember = true) {
  try {
    if (remember && l) localStorage.setItem(KEY, l);
    else localStorage.removeItem(KEY);
  } catch { /* private window: this visit only */ }
  current = l || browserLang();
  listeners.forEach((f) => f(current));
}

export function onLang(f: (l: Lang) => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

/** Translates `key` (ICU plurals/selects, {params}); a missing key falls back to English, then the key. */
export function t(key: string, params?: Params): string {
  const msg = DICTS[current][key] ?? EN[key];
  if (msg === undefined) return key;
  return formatMessage(msg, params, current);
}

/** Whether a key exists (for optional strings, e.g. per-system wording). */
export function has(key: string): boolean {
  return key in EN;
}

/** A date or time in the current language. */
export function formatDate(value: string | number | Date | null | undefined, style: 'date' | 'time' | 'datetime' = 'date'): string {
  if (value === null || value === undefined || value === '') return '';
  const d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return '';
  const opts: Intl.DateTimeFormatOptions =
    style === 'time' ? { hour: '2-digit', minute: '2-digit' }
      : style === 'datetime' ? { dateStyle: 'medium', timeStyle: 'short' }
        : { dateStyle: 'medium' };
  return new Intl.DateTimeFormat(current === 'it' ? 'it-IT' : 'en-GB', opts).format(d);
}

/**
 * Strings that ship with a lazily loaded part of the app (the GM's workshop and the library):
 * they join the dictionaries when that chunk loads, so the first bundle stays small. A key the
 * main dictionaries already have is kept as it is.
 */
export function addStrings(dicts: Record<Lang, Record<string, string>>): void {
  for (const l of Object.keys(DICTS) as Lang[]) {
    const into = DICTS[l];
    for (const [k, v] of Object.entries(dicts[l] || {})) if (!(k in into)) into[k] = v;
  }
}

/** Every key of both dictionaries, for the completeness test. */
export function dictionaries(): Record<Lang, Record<string, string>> {
  return DICTS;
}
