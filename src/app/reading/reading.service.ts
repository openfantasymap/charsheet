import { DOCUMENT } from '@angular/common';
import { Inject, Injectable, Injector, signal } from '@angular/core';
import { ConfigService } from '../config.service';
import { ThemeService } from '../theme.service';
import { forcedTheme, parseReading, READING_DEFAULTS, READING_KEY, readingAvailable, readingDom, ReadingSettings, serializeReading } from './reading';

const CSS_ID = 'aotm-reading-css';
const CSS_HREF = '/assets/reading/reading.css';

/**
 * Reading support: the reader's settings on this device (localStorage; AOTM's API keeps no user
 * preferences, so they are not synced between devices), applied to <html>. The stylesheet and its
 * fonts load the first time the mode is on or its settings open; the settings dialog and the
 * reading ruler are chunks of their own. A server can hide it all (env.json `readingMode: "off"`).
 */
@Injectable({ providedIn: 'root' })
export class ReadingService {
  readonly settings = signal<ReadingSettings>(READING_DEFAULTS);
  /** Whether this server offers it (the controls show only then). */
  readonly available: boolean;
  /** Whether the reader ever saved settings here (the first switch-on opens them). */
  private saved = false;
  private ruler?: { stop(): void };

  constructor(@Inject(DOCUMENT) private document: Document, config: ConfigService, private theme: ThemeService, private injector: Injector) {
    this.available = readingAvailable(config.config);
    let raw: string | null = null;
    try { raw = localStorage.getItem(READING_KEY); } catch { /* private window */ }
    this.saved = raw !== null;
    if (this.available) this.settings.set(parseReading(raw));
    this.apply();
  }

  get on(): boolean {
    return this.available && this.settings().on;
  }

  /** Changes some settings, keeps them on this device, applies them now. */
  update(patch: Partial<ReadingSettings>) {
    if (!this.available) return;
    this.settings.set({ ...this.settings(), ...patch });
    try { localStorage.setItem(READING_KEY, serializeReading(this.settings())); this.saved = true; } catch { /* this visit only */ }
    this.apply();
  }

  /** The quick switch: on or off; the very first time on, the settings open so the reader sees the choices. */
  toggle() {
    const first = !this.saved && !this.settings().on;
    this.update({ on: !this.settings().on });
    if (first) void this.openSettings();
  }

  /** Opens the settings (a chunk of its own, with its words). */
  async openSettings() {
    if (!this.available) return;
    this.loadCss();
    const [{ MatDialog }, { ReadingSettingsDialog }] = await Promise.all([import('@angular/material/dialog'), import('./reading-settings.dialog')]);
    this.injector.get(MatDialog).open(ReadingSettingsDialog, { autoFocus: 'first-tabbable', maxWidth: '96vw', width: '560px', maxHeight: '92vh', ariaLabelledBy: 'rm-title', panelClass: 'rm-panel' });
  }

  private loadCss() {
    if (this.document.getElementById(CSS_ID)) return;
    const l = this.document.createElement('link');
    l.id = CSS_ID;
    l.rel = 'stylesheet';
    l.href = CSS_HREF;
    this.document.head.appendChild(l);
  }

  private apply() {
    const s = this.available ? this.settings() : { ...this.settings(), on: false };
    const dom = readingDom(s);
    const html = this.document.documentElement;
    if (dom.on) this.loadCss();
    html.classList.toggle('aotm-reading', dom.on);
    for (const [k, v] of Object.entries(dom.attrs)) v === null ? html.removeAttribute(k) : html.setAttribute(k, v);
    for (const [k, v] of Object.entries(dom.vars)) v === null ? html.style.removeProperty(k) : html.style.setProperty(k, v);
    this.theme.force(forcedTheme(s));
    if (dom.on && s.ruler) {
      if (!this.ruler) import('./reading-ruler').then((m) => { if (this.on && this.settings().ruler && !this.ruler) this.ruler = m.startRuler(this.document); });
    } else {
      this.ruler?.stop();
      this.ruler = undefined;
    }
  }
}
