import { DOCUMENT } from '@angular/common';
import { Inject, Injectable, signal } from '@angular/core';

export type ThemeChoice = 'light' | 'dark' | 'system';
const KEY = 'aotm:theme';

/**
 * Light or dark ("Bureau at night"): follows the system (prefers-color-scheme) unless the user
 * picks one, remembered in localStorage. Sets html[data-theme] to the theme in use; the tokens
 * in styles/_tokens.scss do the rest. Sheets keep their own light skins either way.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly choice = signal<ThemeChoice>('system');
  private media?: MediaQueryList;

  constructor(@Inject(DOCUMENT) private document: Document) {
    let saved: string | null = null;
    try { saved = localStorage.getItem(KEY); } catch { /* private window */ }
    if (saved === 'light' || saved === 'dark') this.choice.set(saved);
    try {
      this.media = window.matchMedia('(prefers-color-scheme: dark)');
      this.media.addEventListener?.('change', () => this.apply());
    } catch { /* no matchMedia */ }
    this.apply();
  }

  /** The theme in use now. */
  get dark(): boolean {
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

  private apply() {
    const dark = this.dark;
    this.document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    this.document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#1f2129' : '#fffcf5');
  }
}
