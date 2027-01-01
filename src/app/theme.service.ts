import { DOCUMENT } from '@angular/common';
import { computed, Inject, Injectable, signal } from '@angular/core';
import { sheetIsDark, SheetThemeChoice } from './sheet-theme';

export type ThemeChoice = 'light' | 'dark' | 'system';
export { SHEET_THEMES, sheetDarkClass, sheetDarkMode } from './sheet-theme';
export type { SheetDarkMode, SheetThemeChoice } from './sheet-theme';
const KEY = 'aotm:theme';
const SHEET_KEY = 'aotm:sheet-theme';

/**
 * Light or dark ("Bureau at night"): follows the system (prefers-color-scheme) unless the user
 * picks one, remembered in localStorage. Sets html[data-theme] to the theme in use; the tokens
 * in styles/_tokens.scss do the rest.
 *
 * Sheets have their own choice: Paper (light), Dark, or Same as the app (the default). A sheet
 * goes dark only if its system has a dark look (`sheetDark` in rules.json); see CharViewComponent.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly choice = signal<ThemeChoice>('system');
  readonly sheetChoice = signal<SheetThemeChoice>('app');
  /** The app's theme in use now (the choice, or the system's when the choice is "system"). */
  readonly appDark = signal(false);
  /** Whether sheets should be dark now. */
  readonly sheetDark = computed(() => sheetIsDark(this.sheetChoice(), this.appDark()));
  /** A theme reading support asks for (its cream or dark page), over the choice while it lasts. */
  readonly forced = signal<'light' | 'dark' | null>(null);
  private media?: MediaQueryList;

  constructor(@Inject(DOCUMENT) private document: Document) {
    let saved: string | null = null;
    let sheet: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
      sheet = localStorage.getItem(SHEET_KEY);
    } catch { /* private window */ }
    if (saved === 'light' || saved === 'dark') this.choice.set(saved);
    if (sheet === 'paper' || sheet === 'dark') this.sheetChoice.set(sheet);
    try {
      this.media = window.matchMedia('(prefers-color-scheme: dark)');
      this.media.addEventListener?.('change', () => this.apply());
    } catch { /* no matchMedia */ }
    this.apply();
  }

  /** The theme in use now. */
  get dark(): boolean {
    const f = this.forced();
    if (f) return f === 'dark';
    const c = this.choice();
    return c === 'dark' || (c === 'system' && !!this.media?.matches);
  }

  use(c: ThemeChoice) {
    this.choice.set(c);
    try {
      if (c === 'system') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, c);
    } catch { /* this visit only */ }
    this.apply();
  }

  /** Reading support's page (cream: light, dark: dark), or null to follow the choice again. Not remembered here. */
  force(f: 'light' | 'dark' | null) {
    if (this.forced() === f) return;
    this.forced.set(f);
    this.apply();
  }

  useSheet(c: SheetThemeChoice) {
    this.sheetChoice.set(c);
    try {
      if (c === 'app') localStorage.removeItem(SHEET_KEY);
      else localStorage.setItem(SHEET_KEY, c);
    } catch { /* this visit only */ }
  }

  private apply() {
    const dark = this.dark;
    this.appDark.set(dark);
    this.document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    this.document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#1f2129' : '#fffcf5');
  }
}
