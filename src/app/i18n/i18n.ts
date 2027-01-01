/**
 * The app's languages at run time (English, Italian), switched without a reload.
 * The language follows the browser unless the user picks one (kept in localStorage).
 * Pure module (no Angular) so that plain logic such as live/messages.ts can translate too;
 * I18nService wraps it for components (signals, <html lang>, the page title).
 * English ships in the first bundle (it is the fallback for every key); Italian loads on demand
 * (loadLang): before the first page when it is the language, or when the user switches to it.
 */
import { formatMessage, Params } from './format';
import { EN } from './en';

export type Lang = 'en' | 'it';
export const LANGS: { id: Lang; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'it', label: 'Italiano' },
];

const DICTS: Record<Lang, Record<string, string>> = { en: EN, it: {} };
const LOADERS: Record<Lang, () => Promise<Record<string, string>>> = {
  en: () => Promise.resolve(EN),
  it: () => import('./it').then((m) => m.IT),
};
const loaded: Record<Lang, boolean> = { en: true, it: false };
const loading: Partial<Record<Lang, Promise<void>>> = {};
const KEY = 'aotm:lang';
let current: Lang = 'en';
/** The language last asked for (a switch waits for its dictionary; a later one wins). */
let wanted: Lang = 'en';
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
  current = wanted = savedLang() || browserLang();
  return current;
}

/**
 * Loads a language's dictionary (once; the same promise for every caller). Its keys win over
 * strings a lazily loaded part added before (addStrings), as when they shipped together.
 */
export function loadLang(l: Lang): Promise<void> {
  if (loaded[l]) return Promise.resolve();
  return (loading[l] ??= LOADERS[l]().then((dict) => {
    Object.assign(DICTS[l], dict);
    loaded[l] = true;
  }));
}

/** Loads the language the app will start in (the user's choice, else the browser's). */
export function loadStartLang(): Promise<void> {
  return loadLang(savedLang() || browserLang()).catch(() => undefined);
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
  const next = (wanted = l || browserLang());
  const apply = () => {
    if (wanted !== next) return;
    current = next;
    listeners.forEach((f) => f(current));
  };
  if (loaded[next]) apply();
  else loadLang(next).then(apply, apply); // offline: English, the fallback of every key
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

/** Every key of both dictionaries, for the completeness test (after loadLang('it')). */
export function dictionaries(): Record<Lang, Record<string, string>> {
  return DICTS;
}
