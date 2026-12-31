import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { AfterViewInit, Component, ElementRef, HostListener, OnDestroy, ViewChild, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ConfigService } from '../config.service';
import { I18nService } from '../i18n/i18n.service';
import { TranslatePipe } from '../i18n/t.pipe';
import './plan-strings';
import { canLoad, loadMessage, PresetGroup, presetGroups, PresetRow, PresetSource, presetSources } from './shipyard-presets';

export interface ShipyardData {
  /** The iframe's title ("Shipyard: the deck plan of Kite"). */
  title: string;
  /** The `ship-drawing:open` message (ship-plan.ts openMessage). */
  open: any;
  /** Saves what the shipyard sends; answers null, or why it failed. `choose` asks about the portrait. */
  save?: (msg: any, choose: (mine: string, plan: string) => Promise<'keep' | 'plan'>) => Promise<string | null>;
}

/**
 * The shipyard (/shipyard/, a page of its own) in a dialog: it opens with the sheet, and its "Save
 * to the sheet" comes back here (postMessage, same origin only). Loaded when "Draw the ship" is
 * clicked, never in the first download. The page closes it itself (its own Close asks about unsaved
 * changes), so Escape and the backdrop don't.
 */
@Component({
  selector: 'app-shipyard-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, TranslatePipe],
  template: `
  <div class="yard-dlg">
    <form class="yard-presets" *ngIf="presetsShown" (submit)="$event.preventDefault(); loadPreset()" data-shipyard-presets>
      <label for="yard-preset">{{ 'plan.presetsLabel' | t }}</label>
      <select id="yard-preset" [(ngModel)]="presetId" name="preset" [attr.aria-describedby]="'yard-presets-hint'" data-shipyard-preset-pick>
        <option value="">{{ 'plan.presetsPick' | t }}</option>
        <optgroup *ngFor="let g of presetGroups" [label]="g.label">
          <option *ngFor="let p of g.presets" [value]="p.id">{{ p.name }}</option>
        </optgroup>
      </select>
      <button mat-stroked-button type="submit" [disabled]="!presetId || loading" data-shipyard-preset-load>{{ 'plan.presetsLoad' | t }}</button>
      <span class="yard-presets-said" role="status" aria-live="polite" data-shipyard-preset-said>{{ presetSaid }}</span>
      <span class="yard-presets-hint" id="yard-presets-hint">{{ 'plan.presetsHint' | t }}</span>
    </form>
    <iframe #frame [src]="url" [title]="data.title" data-shipyard-frame></iframe>
    <p class="yard-loading" *ngIf="!ready" role="status">{{ 'plan.loading' | t }}</p>
    <div class="yard-ask" *ngIf="asking" role="alertdialog" aria-modal="true" aria-labelledby="yard-ask-h" aria-describedby="yard-ask-p" data-shipyard-ask>
      <div class="yard-ask-card">
        <h2 id="yard-ask-h">{{ 'plan.portraitAsk' | t }}</h2>
        <p id="yard-ask-p">{{ 'plan.portraitHow' | t }}</p>
        <div class="yard-ask-pics">
          <figure><img [src]="pics.mine" [alt]="'plan.mine' | t"><figcaption>{{ 'plan.mine' | t }}</figcaption></figure>
          <figure><img [src]="pics.plan" [alt]="'plan.thePlan' | t"><figcaption>{{ 'plan.thePlan' | t }}</figcaption></figure>
        </div>
        <div class="yard-ask-row">
          <button mat-stroked-button type="button" (click)="answer('keep')" data-portrait-keep>{{ 'plan.keepMine' | t }}</button>
          <button mat-flat-button color="primary" type="button" (click)="answer('plan')" #usePlan data-portrait-plan>{{ 'plan.usePlan' | t }}</button>
        </div>
      </div>
    </div>
  </div>`,
  styles: [`
    :host { display: block; height: 100%; }
    .yard-dlg { position: relative; height: 100%; background: var(--paper); display: flex; flex-direction: column; }
    iframe { display: block; width: 100%; flex: 1; min-height: 0; border: 0; }
    .yard-presets { display: flex; align-items: center; gap: 6px 10px; flex-wrap: wrap; padding: 6px 12px; border-bottom: 1px solid var(--line); background: var(--paper-raised); color: var(--ink); font-size: 14px; }
    .yard-presets label { font-weight: 700; }
    .yard-presets select { flex: 0 1 320px; min-width: 0; min-height: 36px; padding: 2px 8px; border: 1px solid var(--line-strong); border-radius: 6px; background: var(--paper); color: var(--ink); font: inherit; }
    .yard-presets-said { color: var(--ink-2); font-size: 13px; }
    .yard-presets-hint { flex-basis: 100%; color: var(--ink-3); font-size: 12px; }
    @media (max-width: 600px) {
      .yard-presets { flex-wrap: wrap; padding: 4px 8px; }
      .yard-presets select { flex: 1 1 120px; }
      .yard-presets-said { flex-basis: 100%; }
      .yard-presets-said:empty, .yard-presets-hint { display: none; }
    }
    .yard-loading { position: absolute; inset: 40% 0 auto; text-align: center; color: var(--ink-2); margin: 0; }
    .yard-ask { position: absolute; inset: 0; display: grid; place-items: center; background: rgba(0, 0, 0, .45); padding: 16px; }
    .yard-ask-card { max-width: 440px; background: var(--paper-raised); color: var(--ink); border-radius: 10px; padding: 18px 20px; box-shadow: var(--shadow-lift); }
    .yard-ask-card h2 { margin: 0 0 6px; font: 700 19px var(--font-head); }
    .yard-ask-pics { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .yard-ask-pics figure { margin: 0; font-size: 13px; color: var(--ink-3); text-align: center; }
    .yard-ask-pics img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border: 1px solid var(--line); border-radius: 6px; background: var(--paper-sunk); }
    .yard-ask-row { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; margin-top: 12px; }
  `],
})
export class ShipyardDialog implements AfterViewInit, OnDestroy {
  readonly data = inject<ShipyardData>(MAT_DIALOG_DATA);
  private ref = inject(MatDialogRef<ShipyardDialog>);
  @ViewChild('frame') frame?: ElementRef<HTMLIFrameElement>;
  @ViewChild('usePlan', { read: ElementRef }) usePlan?: ElementRef<HTMLButtonElement>;
  readonly url: SafeResourceUrl;
  ready = false;
  asking = false;
  pics = { mine: '', plan: '' };
  private answered?: (a: 'keep' | 'plan') => void;
  private saved = false;
  // "My presets": only when the API has some for this account and the shipyard can load them
  private http = inject(HttpClient);
  private config = inject(ConfigService);
  private i18n = inject(I18nService);
  presetGroups: PresetGroup[] = [];
  presetId = '';
  presetSaid = '';
  loading = false;
  private canLoad = false;
  private pending?: PresetRow;
  private sources = presetSources(this.config.config.shipyardPresetsUrl, (p) => this.config.api(p));
  private source?: PresetSource;

  get presetsShown(): boolean { return this.canLoad && this.presetGroups.length > 0 && !!this.data.save && !this.data.open?.readOnly; }

  constructor(sanitizer: DomSanitizer) {
    const lang = this.data.open?.lang === 'it' ? 'it' : 'en';
    // a fixed same-origin address: nothing of the sheet goes in it
    this.url = sanitizer.bypassSecurityTrustResourceUrl(`/shipyard/?embed=1&lang=${lang}&theme=${this.data.open?.theme === 'dark' ? 'dark' : 'light'}`);
  }

  ngAfterViewInit() {
    this.frame?.nativeElement.focus();
    // asked once, when the shipyard opens to edit; any error (a 404 for most accounts) means none
    if (this.data.save && !this.data.open?.readOnly) this.askPresets(0);
  }

  /** The presets service first, then AOTM's API; the first with a list is where the files come from. */
  private askPresets(i: number) {
    const s = this.sources[i];
    if (!s) { this.presetGroups = []; return; }
    const headers = this.presetHeaders(s);
    if (!headers) { this.askPresets(i + 1); return; }
    this.http.get(s.list, { headers }).subscribe({
      next: (b) => {
        const g = presetGroups(b);
        if (!g.length) { this.askPresets(i + 1); return; }
        this.source = s;
        this.presetGroups = g;
      },
      error: () => this.askPresets(i + 1),
    });
  }

  /** AOTM's API gets its headers from the interceptor; the service gets the ID token here (none: not asked). */
  private presetHeaders(s: PresetSource): Record<string, string> | null {
    if (!s.bearer) return {};
    let token = '';
    try { token = localStorage.getItem('zitadel:id_token')?.replaceAll('"', '') || ''; } catch { /* no storage */ }
    return token ? { Authorization: `Bearer ${token}` } : null;
  }

  /** The chosen preset, from the API, into the shipyard (`ship-drawing:load`). */
  loadPreset() {
    const row = this.presetGroups.flatMap((g) => g.presets).find((p) => p.id === this.presetId);
    const src = this.source;
    const headers = src && this.presetHeaders(src);
    if (!row || !src || !headers || this.loading) return;
    this.loading = true;
    this.presetSaid = '';
    this.http.get(src.one(row.id), { headers }).subscribe({
      next: (file) => {
        const msg = loadMessage(file, row.name);
        if (!msg) { this.loading = false; this.presetSaid = this.i18n.t('plan.presetsFailed', { name: row.name, why: '?' }); return; }
        this.pending = row;
        this.post(msg);
      },
      error: (e) => { this.loading = false; this.presetSaid = this.i18n.t('plan.presetsFailed', { name: row.name, why: String(e?.status || '?') }); },
    });
  }

  private post(msg: any) {
    this.frame?.nativeElement.contentWindow?.postMessage(msg, location.origin);
  }

  @HostListener('window:message', ['$event'])
  async onMessage(ev: MessageEvent) {
    if (ev.origin !== location.origin || ev.source !== this.frame?.nativeElement.contentWindow) return;
    const m = ev.data;
    if (!m || typeof m !== 'object') return;
    if (m.type === 'ship-drawing:ready') {
      this.ready = true;
      this.canLoad = canLoad(m);
      this.post(this.data.open);
    } else if (m.type === 'ship-drawing:loaded') {
      const row = this.pending;
      this.loading = false;
      this.pending = undefined;
      if (row) this.presetSaid = m.ok ? this.i18n.t('plan.presetsLoaded', { name: row.name }) : this.i18n.t('plan.presetsFailed', { name: row.name, why: String(m.error || '?').slice(0, 80) });
    } else if (m.type === 'ship-drawing:cancel') {
      this.ref.close(this.saved);
    } else if (m.type === 'ship-drawing:save' && this.data.save) {
      let error: string | null;
      try {
        error = await this.data.save(m, (mine, plan) => this.choose(mine, plan));
      } catch (e: any) {
        error = String(e?.message || e || '?');
      }
      if (error) { this.post({ type: 'ship-drawing:error', message: error }); return; }
      this.saved = true;
      this.post({ type: 'ship-drawing:saved' });
      this.ref.close(true);
    }
  }

  private choose(mine: string, plan: string): Promise<'keep' | 'plan'> {
    this.pics = { mine, plan };
    this.asking = true;
    setTimeout(() => this.usePlan?.nativeElement.focus(), 0);
    return new Promise((res) => (this.answered = res));
  }

  answer(a: 'keep' | 'plan') {
    this.asking = false;
    this.answered?.(a);
    this.answered = undefined;
  }

  ngOnDestroy() {
    this.answered?.('keep');
  }
}
